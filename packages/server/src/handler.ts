import type { ToolResolution } from '@vampaz/webmcp-kit'
import { raceAbort } from '../../core/src/abort'
import { createResolverMessages } from '../../core/src/resolver-prompt'
import {
  createStructuredToolResolutionSchema,
  createToolResolutionSchema,
  validateToolResolution
} from '../../core/src/resolution-validation'
import { normalizeJsonText } from '../../core/src/resolver-json'
import { validateJsonValue } from '../../core/src/schema'
import type {
  ResolverEndpointRequest,
  ResolverHandler,
  ResolverHandlerOptions,
  ResolverProviderSettings,
  ResolverReasoningEffort,
  ResolverResponseError,
  ResolverResponseFormat,
  ServerResolverProvider
} from './interfaces/handler'
import { readResolverRequest, ResolverRequestError } from './request'

const DEFAULT_MAX_BODY_BYTES = 1024 * 1024
const providers: readonly ServerResolverProvider[] = ['openai', 'openrouter', 'openai-compatible']
const responseFormats = ['json_object', 'json_schema', 'text'] as const
const reasoningEfforts = ['none', 'low', 'medium', 'high'] as const

interface NormalizedProviderConfig {
  provider: ServerResolverProvider
  upstreamUrl: string
  apiKey: string
  model?: string
  responseFormat?: ResolverResponseFormat
  responseFormatFallback?: ResolverResponseFormat
  maxTokens?: number
  maxCompletionTokens?: number
  temperature?: number
  reasoningEffort?: ResolverReasoningEffort
  extraHeaders?: Record<string, string>
  timeoutMs?: number
}

interface ResolverConfig extends ResolverHandlerOptions {
  staticProvider?: NormalizedProviderConfig
  models: Set<string>
  maxBodyBytes: number
}

/**
 * Creates a web-standard resolver endpoint for `createResolver({ auth: { mode: 'server' } })`.
 * The application owns the upstream URL, key, provider, model allowlist, and authorization.
 */
export function createResolverHandler(options: ResolverHandlerOptions): ResolverHandler {
  const config = normalizeOptions(options)

  return async function resolverHandler(request: Request): Promise<Response> {
    try {
      if (request.method !== 'POST') return errorResponse('Method not allowed.', 405, 'POST')
      const payload = await readResolverRequest(request, config.maxBodyBytes)
      if (request.signal.aborted) return cancelled()
      const decision = await authorize(config, request, payload)
      if (decision === 'cancelled' || request.signal.aborted) return cancelled()
      if (decision instanceof Response) return decision
      if (decision !== 'allowed') return errorResponse('The request is not authorized.', 403)
      // Only authorized callers learn whether a model is outside the allowlist.
      if (!config.models.has(payload.model))
        return errorResponse('The requested model is not allowed.', 403)
      const providerConfig = await resolveProviderConfig(config, request, payload)
      if (request.signal.aborted) return cancelled()
      return await resolveUpstream(config, providerConfig, payload, request.signal)
    } catch (error) {
      if (error instanceof ResolverRequestError) return errorResponse(error.message, error.status)
      if (request.signal.aborted) return cancelled()
      return errorResponse('The resolver request failed.', 500)
    }
  }
}

type AuthorizationDecision = 'allowed' | 'denied' | 'cancelled' | Response

async function authorize(
  config: ResolverConfig,
  request: Request,
  payload: ResolverEndpointRequest
): Promise<AuthorizationDecision> {
  if (request.signal.aborted) return 'cancelled'
  try {
    const decision = await raceAbort(
      Promise.resolve(config.authorize(request, copyPayload(payload))),
      request.signal,
      'The request was cancelled.'
    )
    if (request.signal.aborted) return 'cancelled'
    if (decision instanceof Response) return decision
    return decision === true ? 'allowed' : 'denied'
  } catch {
    return request.signal.aborted ? 'cancelled' : 'denied'
  }
}

async function resolveProviderConfig(
  config: ResolverConfig,
  request: Request,
  payload: ResolverEndpointRequest
): Promise<NormalizedProviderConfig> {
  if (!config.resolveProvider) return config.staticProvider!
  const resolved = await raceAbort(
    Promise.resolve(config.resolveProvider(request, copyPayload(payload))),
    request.signal,
    'The request was cancelled.'
  )
  return normalizeProviderSettings({
    responseFormat: config.responseFormat,
    responseFormatFallback: config.responseFormatFallback,
    maxTokens: config.maxTokens,
    maxCompletionTokens: config.maxCompletionTokens,
    temperature: config.temperature,
    reasoningEffort: config.reasoningEffort,
    extraHeaders: config.extraHeaders,
    timeoutMs: config.timeoutMs,
    ...resolved
  })
}

function copyPayload(payload: ResolverEndpointRequest): ResolverEndpointRequest {
  return JSON.parse(JSON.stringify(payload)) as ResolverEndpointRequest
}

async function resolveUpstream(
  config: ResolverConfig,
  providerConfig: NormalizedProviderConfig,
  payload: ResolverEndpointRequest,
  signal: AbortSignal
): Promise<Response> {
  if (signal.aborted) return cancelled()
  const primaryFormat: ResolverResponseFormat = providerConfig.responseFormat ?? 'json_object'
  const fallbackFormat = providerConfig.responseFormatFallback
  const startedAt = performance.now()

  const firstAttempt = await fetchUpstreamAttempt(providerConfig, payload, primaryFormat, signal)
  if ('earlyResponse' in firstAttempt) return firstAttempt.earlyResponse

  let activeAttempt = firstAttempt
  let activeFormat = primaryFormat
  let response = firstAttempt.response
  if (
    !response.ok &&
    (response.status === 400 || response.status === 422) &&
    fallbackFormat &&
    fallbackFormat !== primaryFormat
  ) {
    await cancelResponseBody(response)
    await invokeHook(config.onRetry, {
      attempt: 1,
      reason: 'response_format_fallback',
      status: response.status,
      model: providerConfig.model ?? payload.model,
      provider: providerConfig.provider,
      fromResponseFormat: primaryFormat,
      toResponseFormat: fallbackFormat
    })
    activeFormat = fallbackFormat
    const retryAttempt = await fetchUpstreamAttempt(providerConfig, payload, fallbackFormat, signal)
    if ('earlyResponse' in retryAttempt) return retryAttempt.earlyResponse
    activeAttempt = retryAttempt
    response = retryAttempt.response
  }

  if (!response.ok) {
    await cancelResponseBody(response)
    return providerFailed(response.status)
  }

  let payloadBody: unknown
  try {
    payloadBody = await response.json()
  } catch {
    if (signal.aborted) return cancelled()
    if (activeAttempt.timeoutSignal?.aborted) return providerTimedOut()
    return invalidProviderResponse()
  }

  const usage = readUsage(payloadBody)
  await invokeHook(config.onUsage, {
    model: providerConfig.model ?? payload.model,
    provider: providerConfig.provider,
    durationMs: Math.round(performance.now() - startedAt),
    responseFormat: activeFormat,
    ...(usage ? { usage } : {})
  })

  let content: string
  try {
    content = readProviderContent(payloadBody)
  } catch {
    return invalidProviderResponse()
  }

  let resolution: unknown
  try {
    resolution = JSON.parse(normalizeJsonText(content, 'The model provider'))
  } catch {
    return invalidResolution()
  }

  const singleStep = payload.singleStep === true || payload.purpose === 'summary'
  const structured = activeFormat === 'json_schema'
  const wrapped = structured && singleStep
  if (wrapped) {
    const action = isRecord(resolution) ? resolution.action : undefined
    if (!isValidResolution(action, payload, true)) return invalidResolution()
    if (validateJsonValue(resolution, activeAttempt.responseSchema).length > 0)
      return invalidResolution()
    if (signal.aborted) return cancelled()
    return resolutionResponse(action as ToolResolution)
  }

  if (!isValidResolution(resolution, payload, singleStep)) return invalidResolution()
  if (signal.aborted) return cancelled()
  return resolutionResponse(resolution as ToolResolution)
}

async function fetchUpstreamAttempt(
  providerConfig: NormalizedProviderConfig,
  payload: ResolverEndpointRequest,
  format: ResolverResponseFormat,
  signal: AbortSignal
): Promise<
  | {
      response: Response
      responseSchema: ReturnType<typeof createToolResolutionSchema>
      timeoutSignal?: AbortSignal
    }
  | { earlyResponse: Response }
> {
  if (signal.aborted) return { earlyResponse: cancelled() }
  const singleStep = payload.singleStep === true || payload.purpose === 'summary'
  const structured = format === 'json_schema'
  const wrapped = structured && singleStep
  const responseSchema = wrapped
    ? createStructuredToolResolutionSchema(payload.tools, payload.purpose)
    : createToolResolutionSchema(payload.tools, singleStep, payload.purpose)
  const model = providerConfig.model ?? payload.model
  const body = {
    model,
    messages: createResolverMessages(
      payload.message,
      payload.tools,
      payload.context,
      singleStep,
      structured,
      payload.purpose
    ),
    response_format: structured
      ? {
          type: 'json_schema',
          json_schema: {
            name: 'webmcp_resolution',
            schema: responseSchema
          }
        }
      : { type: format },
    ...(providerConfig.temperature !== undefined
      ? { temperature: providerConfig.temperature }
      : {}),
    ...(providerConfig.maxTokens !== undefined ? { max_tokens: providerConfig.maxTokens } : {}),
    ...(providerConfig.maxCompletionTokens !== undefined
      ? { max_completion_tokens: providerConfig.maxCompletionTokens }
      : {}),
    ...(providerConfig.reasoningEffort !== undefined
      ? { reasoning_effort: providerConfig.reasoningEffort }
      : {})
  }

  const headers = new Headers(providerConfig.extraHeaders)
  if (providerConfig.provider === 'openrouter' && !headers.has('X-Title')) {
    headers.set('X-Title', 'WebMCP Kit')
  }
  headers.set('Content-Type', 'application/json')
  headers.set('Authorization', `Bearer ${providerConfig.apiKey}`)
  const timeoutSignal =
    providerConfig.timeoutMs !== undefined
      ? AbortSignal.timeout(providerConfig.timeoutMs)
      : undefined
  const fetchSignal = timeoutSignal ? AbortSignal.any([signal, timeoutSignal]) : signal

  try {
    const response = await fetch(providerConfig.upstreamUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: fetchSignal,
      redirect: 'error'
    })
    return { response, responseSchema, timeoutSignal }
  } catch {
    if (signal.aborted) return { earlyResponse: cancelled() }
    if (timeoutSignal?.aborted) return { earlyResponse: providerTimedOut() }
    return { earlyResponse: providerFailed() }
  }
}

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel()
  } catch {
    // The response body is already closed.
  }
}

async function invokeHook<T>(
  hook: ((arg: T) => void | Promise<void>) | undefined,
  arg: T
): Promise<void> {
  if (!hook) return
  try {
    await hook(arg)
  } catch {
    // Telemetry and retry hooks must not fail the resolver response.
  }
}

function readUsage(payload: unknown) {
  if (!isRecord(payload) || !isRecord(payload.usage)) return undefined
  const raw = payload.usage
  return {
    ...(typeof raw.prompt_tokens === 'number' ? { promptTokens: raw.prompt_tokens } : {}),
    ...(typeof raw.completion_tokens === 'number'
      ? { completionTokens: raw.completion_tokens }
      : {}),
    ...(typeof raw.total_tokens === 'number' ? { totalTokens: raw.total_tokens } : {}),
    raw
  }
}

function isValidResolution(
  resolution: unknown,
  payload: ResolverEndpointRequest,
  singleStep: boolean
): boolean {
  try {
    validateToolResolution(resolution, payload.tools, {
      singleStep,
      ...(payload.purpose ? { purpose: payload.purpose } : {}),
      messageStyle: 'server'
    })
    return true
  } catch {
    return false
  }
}

function readProviderContent(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.choices) || payload.choices.length === 0)
    throw new Error('invalid choices')
  const choice = payload.choices[0]
  if (!isRecord(choice)) throw new Error('invalid choice')
  if (choice.finish_reason === 'length') throw new Error('output limit')
  if (!isRecord(choice.message) || typeof choice.message.content !== 'string')
    throw new Error('missing content')
  if (!choice.message.content.trim()) throw new Error('empty content')
  return choice.message.content
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolutionResponse(resolution: ToolResolution): Response {
  return jsonResponse(resolution, 200)
}

function providerFailed(status?: number): Response {
  return errorResponse(
    status === undefined
      ? 'The model provider request failed.'
      : `The model provider returned ${status}.`,
    502
  )
}

function providerTimedOut(): Response {
  return errorResponse('The model provider request timed out.', 504)
}

function invalidProviderResponse(): Response {
  return errorResponse('The model provider returned an invalid response.', 502)
}

function invalidResolution(): Response {
  return errorResponse('The model provider returned an invalid resolution.', 502)
}

function cancelled(): Response {
  return errorResponse('The request was cancelled.', 499)
}

function errorResponse(message: string, status: number, allow?: string): Response {
  const headers = responseHeaders()
  if (allow) headers.set('Allow', allow)
  return new Response(JSON.stringify({ error: message } satisfies ResolverResponseError), {
    status,
    headers
  })
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders() })
}

function responseHeaders(): Headers {
  return new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
}

function validateProviderTuning(settings: Partial<ResolverProviderSettings>): void {
  if (settings.responseFormat !== undefined && !responseFormats.includes(settings.responseFormat))
    throw new Error('responseFormat must be json_object, json_schema, or text.')
  if (
    settings.responseFormatFallback !== undefined &&
    !responseFormats.includes(settings.responseFormatFallback)
  )
    throw new Error('responseFormatFallback must be json_object, json_schema, or text.')
  if (
    settings.maxTokens !== undefined &&
    (!Number.isSafeInteger(settings.maxTokens) ||
      settings.maxTokens < 1 ||
      settings.maxTokens > 65536)
  )
    throw new Error('maxTokens must be an integer between 1 and 65536.')
  if (
    settings.maxCompletionTokens !== undefined &&
    (!Number.isSafeInteger(settings.maxCompletionTokens) ||
      settings.maxCompletionTokens < 1 ||
      settings.maxCompletionTokens > 131072)
  )
    throw new Error('maxCompletionTokens must be an integer between 1 and 131072.')
  if (
    settings.temperature !== undefined &&
    (!Number.isFinite(settings.temperature) || settings.temperature < 0 || settings.temperature > 2)
  )
    throw new Error('temperature must be between 0 and 2.')
  if (
    settings.reasoningEffort !== undefined &&
    !reasoningEfforts.includes(settings.reasoningEffort)
  )
    throw new Error('reasoningEffort must be none, low, medium, or high.')
  if (
    settings.timeoutMs !== undefined &&
    (!Number.isSafeInteger(settings.timeoutMs) || settings.timeoutMs < 1)
  )
    throw new Error('timeoutMs must be a positive safe integer.')
  if (settings.extraHeaders !== undefined) {
    if (!isRecord(settings.extraHeaders)) throw new Error('extraHeaders must be an object.')
    for (const value of Object.values(settings.extraHeaders)) {
      if (typeof value !== 'string') throw new Error('extraHeaders values must be strings.')
    }
  }
}

function normalizeProviderSettings(settings: ResolverProviderSettings): NormalizedProviderConfig {
  if (!settings.provider || !providers.includes(settings.provider))
    throw new Error('provider must be openai, openrouter, or openai-compatible.')
  if (typeof settings.apiKey !== 'string' || !settings.apiKey.trim())
    throw new Error('apiKey must be a nonempty string.')
  if (
    settings.model !== undefined &&
    (typeof settings.model !== 'string' || !settings.model.trim())
  )
    throw new Error('model must be a nonempty string.')
  validateProviderTuning(settings)
  const model = settings.model?.trim()
  return {
    provider: settings.provider,
    upstreamUrl: createUpstreamUrl(settings.baseUrl),
    apiKey: settings.apiKey,
    ...(model !== undefined ? { model } : {}),
    ...(settings.responseFormat !== undefined ? { responseFormat: settings.responseFormat } : {}),
    ...(settings.responseFormatFallback !== undefined
      ? { responseFormatFallback: settings.responseFormatFallback }
      : {}),
    ...(settings.maxTokens !== undefined ? { maxTokens: settings.maxTokens } : {}),
    ...(settings.maxCompletionTokens !== undefined
      ? { maxCompletionTokens: settings.maxCompletionTokens }
      : {}),
    ...(settings.temperature !== undefined ? { temperature: settings.temperature } : {}),
    ...(settings.reasoningEffort !== undefined
      ? { reasoningEffort: settings.reasoningEffort }
      : {}),
    ...(settings.extraHeaders ? { extraHeaders: { ...settings.extraHeaders } } : {}),
    ...(settings.timeoutMs !== undefined ? { timeoutMs: settings.timeoutMs } : {})
  }
}

function normalizeOptions(options: ResolverHandlerOptions): ResolverConfig {
  if (!Array.isArray(options.allowedModels) || options.allowedModels.length === 0)
    throw new Error('allowedModels must contain at least one model.')
  for (const model of options.allowedModels) {
    if (typeof model !== 'string' || !model.trim())
      throw new Error('allowedModels must contain nonempty strings.')
  }
  if (typeof options.authorize !== 'function') throw new Error('authorize must be a function.')
  if (options.resolveProvider !== undefined && typeof options.resolveProvider !== 'function')
    throw new Error('resolveProvider must be a function.')
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1)
    throw new Error('maxBodyBytes must be a positive safe integer.')
  validateProviderTuning(options)

  const staticProvider = options.resolveProvider
    ? undefined
    : normalizeProviderSettings({
        provider: options.provider as ServerResolverProvider,
        baseUrl: options.baseUrl as string,
        apiKey: options.apiKey as string,
        responseFormat: options.responseFormat,
        responseFormatFallback: options.responseFormatFallback,
        maxTokens: options.maxTokens,
        maxCompletionTokens: options.maxCompletionTokens,
        temperature: options.temperature,
        reasoningEffort: options.reasoningEffort,
        extraHeaders: options.extraHeaders,
        timeoutMs: options.timeoutMs
      })

  return {
    ...options,
    ...(staticProvider ? { staticProvider } : {}),
    models: new Set(options.allowedModels),
    maxBodyBytes
  }
}

function createUpstreamUrl(baseUrl: string): string {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new Error('baseUrl must be an absolute URL.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error('baseUrl must use http: or https:.')
  if (url.username || url.password) throw new Error('baseUrl must not include credentials.')
  url.hash = ''
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/chat/completions`
  return url.toString()
}
