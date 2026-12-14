import { createStateMachine } from './state-machine'
import { createDeferred } from './deferred'
import type {
  PaidAccessSession,
  HostedSessionRequest,
  HostedSessionState,
  HostedSessionEvent
} from './interfaces/hosted-session-state'
import { transitionHostedSession } from './hosted-session-state'
import type {
  ResolverContext,
  ResolverModelLimits,
  ResolverProviderKind,
  ResolverRunOptions,
  ToolResolution,
  ToolResolver,
  WebMCPTool
} from './interfaces/tool'
import type {
  WebMCPCommandInputResolverModelOption,
  WebMCPCommandInputResolverOption
} from './interfaces/command-input'
import { createToolResolutionSchema, validateToolResolution } from './resolution-validation'
import { createResponseError } from './resolver-error'
import { serializeResolverRequest } from './resolver-request'
import { knownOpenAIModelLimits, validateModelLimits } from './resolver-model-limits'

export interface HostedOpenAIResolverOptions {
  accessKey?: string
  baseUrl?: string
  browserChallengeSiteKey?: string
  detail?: string
  endpoint?: string
  model: string
  modelLimits?: ResolverModelLimits
  name?: string
  provider?: ResolverProviderKind
  sessionEndpoint?: string
}

interface ResolvedHostedOpenAIResolverOptions extends HostedOpenAIResolverOptions {
  endpoint: string
  sessionEndpoint: string
}

interface BrowserChallengeTokenInput {
  model: string
  serviceId: string
}

type BrowserChallengeTokenProvider = (
  input: BrowserChallengeTokenInput
) => Promise<string | undefined> | string | undefined

declare global {
  interface Window {
    turnstile?: TurnstileApi
    webmcpCreateTurnstileToken?: BrowserChallengeTokenProvider
  }
}

interface TurnstileApi {
  execute: (widgetId: string) => void
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  remove?: (widgetId: string) => void
  reset: (widgetId: string) => void
}

interface TurnstileRenderOptions {
  'error-callback': () => void
  'expired-callback': () => void
  callback: (token: string) => void
  execution: 'execute'
  sitekey: string
  size: 'invisible'
}

const hostedOpenAIResolverServiceId = 'hosted-openai-resolver'
const turnstileScriptSrc = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const sessionRefreshSkewMs = 30 * 1000
const sessionRequestTimeoutMs = 60 * 1000
const challengeScriptTimeoutMs = 15 * 1000
const defaultResolverEndpointPath = '/api/webmcp/resolve'
const defaultSessionEndpointPath = '/api/webmcp/session'
let turnstileScriptPromise: Promise<void> | undefined

export function createHostedOpenAIResolver(rawOptions: HostedOpenAIResolverOptions): ToolResolver {
  if (rawOptions.modelLimits) validateModelLimits(rawOptions.modelLimits)
  const options = resolveHostedOpenAIResolverOptions(rawOptions)
  const resolverName = options.name ?? 'Hosted OpenAI'
  const provider = options.provider ?? 'openai'
  if (!options.accessKey) {
    return {
      available: false,
      detail:
        options.detail ??
        `${resolverName} needs a WebMCP publishable key. Other local and app-owned resolvers remain available.`,
      name: resolverName,
      status: 'needs-key',
      async resolve() {
        throw new Error(`${resolverName} needs a WebMCP publishable key.`)
      }
    }
  }

  const sessionMachine = createStateMachine<HostedSessionState, HostedSessionEvent>(
    { kind: 'empty' },
    transitionHostedSession
  )

  function acquireSession(): HostedSessionRequest {
    const task = createDeferred<PaidAccessSession>()
    const request: HostedSessionRequest = {
      controller: new AbortController(),
      promise: task.promise
    }
    if (
      !sessionMachine.send({ type: 'acquire', request }, function acquire() {
        task.resolve(
          Promise.resolve()
            .then(function requestSession() {
              return requestPaidAccessSession(
                options,
                AbortSignal.any([
                  request.controller.signal,
                  AbortSignal.timeout(sessionRequestTimeoutMs)
                ])
              )
            })
            .then(function store(session) {
              sessionMachine.send({ type: 'resolve', request, session })
              return session
            })
            .finally(function settle() {
              sessionMachine.send({ type: 'reject', request })
            })
        )
      })
    )
      task.reject(new Error('Session acquisition is already active.'))
    request.promise.catch(function observed() {})
    return request
  }

  async function getSession(signal?: AbortSignal): Promise<PaidAccessSession> {
    signal?.throwIfAborted()
    const current = sessionMachine.state
    if (current.kind === 'ready' && isPaidAccessSessionFresh(current.session))
      return current.session
    const request = current.kind === 'acquiring' ? current.request : acquireSession()
    sessionMachine.send({ type: 'join', request })
    try {
      return await waitForChallenge(request.promise, signal)
    } finally {
      sessionMachine.send(
        { type: 'leave', request, cancelled: signal?.aborted === true },
        function release({ state }) {
          if (state.kind === 'empty') request.controller.abort(signal?.reason)
        }
      )
    }
  }

  return {
    capabilities: { conversation: true },
    async getModelLimits(signal) {
      signal?.throwIfAborted()
      return options.modelLimits
        ? { ...options.modelLimits }
        : knownOpenAIModelLimits(options.model)
    },
    available: true,
    detail: options.detail ?? 'Hosted OpenAI will resolve through the WebMCP paid endpoint.',
    name: resolverName,
    status: 'ready',
    async resolve(
      message: string,
      tools: WebMCPTool[],
      context: ResolverContext = {},
      runOptions?: ResolverRunOptions
    ) {
      runOptions?.signal?.throwIfAborted()
      const body = serializeResolverRequest(
        {
          context,
          message,
          model: options.model,
          provider,
          responseSchema: createToolResolutionSchema(
            tools,
            runOptions?.singleStep,
            runOptions?.purpose
          ),
          ...(runOptions?.singleStep || runOptions?.purpose === 'summary'
            ? { singleStep: true }
            : {}),
          ...(runOptions?.purpose ? { purpose: runOptions.purpose } : {}),
          tools: createHostedToolCatalog(tools)
        },
        runOptions?.maxRequestBytes
      )
      const session = await getSession(runOptions?.signal)
      const response = await requestHostedResolution({
        body,
        options,
        signal: runOptions?.signal,
        token: session.token
      })

      // Only invalidate the session this request used; another request may already hold a newer one.
      if (response.status === 401 || response.status === 403) {
        sessionMachine.send({ type: 'invalidate', session })
      }

      if (!response.ok) {
        throw await createResponseError(resolverName, response)
      }

      const resolution = (await response.json()) as ToolResolution
      runOptions?.signal?.throwIfAborted()
      validateToolResolution(resolution, tools, runOptions)
      return resolution
    }
  }
}

export interface HostedOpenAIResolverOptionConfig {
  accessKey?: string
  baseUrl?: string
  browserChallengeSiteKey?: string
  detail?: string
  endpoint?: string
  id?: string
  label?: string
  model?: string
  modelOptions?: WebMCPCommandInputResolverModelOption[]
  name?: string
  provider?: ResolverProviderKind
  sessionEndpoint?: string
}

export function createHostedOpenAIResolverOption(
  config: HostedOpenAIResolverOptionConfig
): WebMCPCommandInputResolverOption {
  return {
    id: config.id ?? 'hosted-openai',
    label: config.label ?? 'Hosted OpenAI',
    modelOptions: config.modelOptions,
    createResolver(options) {
      const model = options?.model ?? config.model ?? config.modelOptions?.[0]?.model
      if (!model) {
        throw new Error(
          'Hosted OpenAI resolver option needs a model: pass "model" or a non-empty "modelOptions".'
        )
      }

      return createHostedOpenAIResolver({
        accessKey: config.accessKey,
        baseUrl: config.baseUrl,
        browserChallengeSiteKey: config.browserChallengeSiteKey,
        ...(config.detail !== undefined ? { detail: config.detail } : {}),
        endpoint: config.endpoint,
        model,
        ...(config.name !== undefined ? { name: config.name } : {}),
        ...(config.provider !== undefined ? { provider: config.provider } : {}),
        sessionEndpoint: config.sessionEndpoint
      })
    }
  }
}

function resolveHostedOpenAIResolverOptions(
  options: HostedOpenAIResolverOptions
): ResolvedHostedOpenAIResolverOptions {
  return {
    ...options,
    endpoint: resolveHostedEndpoint(options.baseUrl, options.endpoint, defaultResolverEndpointPath),
    sessionEndpoint: resolveHostedEndpoint(
      options.baseUrl,
      options.sessionEndpoint,
      defaultSessionEndpointPath
    )
  }
}

function resolveHostedEndpoint(
  baseUrl: string | undefined,
  explicitEndpoint: string | undefined,
  defaultPath: string
): string {
  if (explicitEndpoint) return explicitEndpoint
  if (!baseUrl) return defaultPath

  return `${baseUrl.replace(/\/+$/, '')}${defaultPath}`
}

async function requestHostedResolution(input: {
  body: string
  options: ResolvedHostedOpenAIResolverOptions
  signal?: AbortSignal
  token: string
}): Promise<Response> {
  return fetch(input.options.endpoint, {
    body: input.body,
    headers: {
      Authorization: `Bearer ${input.token}`,
      'Content-Type': 'application/json'
    },
    method: 'POST',
    signal: input.signal
  })
}

async function requestPaidAccessSession(
  options: ResolvedHostedOpenAIResolverOptions,
  signal: AbortSignal
): Promise<PaidAccessSession> {
  const turnstileToken = await getBrowserChallengeToken(options, signal)
  const response = await fetch(options.sessionEndpoint, {
    body: JSON.stringify({
      accessKey: options.accessKey,
      model: options.model,
      serviceId: hostedOpenAIResolverServiceId,
      turnstileToken
    }),
    headers: {
      'Content-Type': 'application/json'
    },
    method: 'POST',
    signal
  })

  if (!response.ok) {
    throw await createResponseError('Hosted OpenAI session', response)
  }

  return parsePaidAccessSession(await response.json())
}

function parsePaidAccessSession(value: unknown): PaidAccessSession {
  const session = value as Partial<PaidAccessSession> | null
  if (!session || typeof session.token !== 'string' || !session.token)
    throw new Error('Hosted OpenAI session response did not include a token.')
  // An unreadable expiry is treated like a missing one: reuse until the endpoint rejects the token.
  const expiresAt =
    typeof session.expiresAt === 'string' && !Number.isNaN(Date.parse(session.expiresAt))
      ? session.expiresAt
      : undefined
  return { token: session.token, tokenType: 'Bearer', ...(expiresAt ? { expiresAt } : {}) }
}

async function getBrowserChallengeToken(
  options: HostedOpenAIResolverOptions,
  signal?: AbortSignal
): Promise<string | undefined> {
  if (typeof window === 'undefined') return undefined
  const providedToken = await waitForChallenge(
    Promise.resolve(
      window.webmcpCreateTurnstileToken?.({
        model: options.model,
        serviceId: hostedOpenAIResolverServiceId
      })
    ),
    signal
  )
  if (providedToken) return providedToken

  const siteKey = options.browserChallengeSiteKey ?? getTurnstileSiteKey()
  if (!siteKey) return undefined

  return createTurnstileToken(siteKey, signal)
}

function isPaidAccessSessionFresh(session: PaidAccessSession): boolean {
  if (!session.expiresAt) return true
  return Date.parse(session.expiresAt) - sessionRefreshSkewMs > Date.now()
}

async function createTurnstileToken(siteKey: string, signal?: AbortSignal): Promise<string> {
  await waitForChallenge(loadTurnstileScript(), signal)
  signal?.throwIfAborted()

  return new Promise(function createToken(resolve, reject) {
    const container = document.createElement('div')
    container.hidden = true
    document.body.append(container)

    let widgetId = ''
    const timeout = setTimeout(function expire() {
      cleanup()
      reject(new Error('Browser challenge timed out.'))
    }, sessionRequestTimeoutMs)
    function cleanup() {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      if (widgetId) window.turnstile?.remove?.(widgetId)
      container.remove()
    }
    function abort() {
      cleanup()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })

    try {
      widgetId =
        window.turnstile?.render(container, {
          'error-callback': function handleError() {
            cleanup()
            reject(new Error('Browser challenge failed.'))
          },
          'expired-callback': function handleExpired() {
            cleanup()
            reject(new Error('Browser challenge expired.'))
          },
          callback: function handleToken(token) {
            cleanup()
            resolve(token)
          },
          execution: 'execute',
          sitekey: siteKey,
          size: 'invisible'
        }) ?? ''

      if (!widgetId) {
        cleanup()
        reject(new Error('Browser challenge is unavailable.'))
        return
      }

      window.turnstile?.execute(widgetId)
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}

function waitForChallenge<T>(pending: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return pending
  return new Promise(function wait(resolve, reject) {
    function abort() {
      reject(signal!.reason)
    }
    signal!.addEventListener('abort', abort, { once: true })
    pending.then(resolve, reject).finally(function cleanup() {
      signal!.removeEventListener('abort', abort)
    })
    if (signal!.aborted) abort()
  })
}

function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  if (turnstileScriptPromise) return turnstileScriptPromise

  turnstileScriptPromise = new Promise(function loadScript(resolve, reject) {
    // A tag added earlier may have failed before these listeners existed, so loading is bounded.
    const timeout = setTimeout(function expire() {
      turnstileScriptPromise = undefined
      reject(new Error('Browser challenge script did not load.'))
    }, challengeScriptTimeoutMs)
    const settle = {
      resolve() {
        clearTimeout(timeout)
        resolve()
      },
      reject(error: Error) {
        clearTimeout(timeout)
        reject(error)
      }
    }
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${turnstileScriptSrc}"]`
    )
    if (existingScript) {
      existingScript.addEventListener('load', function handleLoad() {
        settle.resolve()
      })
      existingScript.addEventListener('error', function handleError() {
        existingScript.remove()
        turnstileScriptPromise = undefined
        settle.reject(new Error('Browser challenge script failed to load.'))
      })
      return
    }

    const script = document.createElement('script')
    script.async = true
    script.defer = true
    script.src = turnstileScriptSrc
    script.addEventListener('load', function handleLoad() {
      settle.resolve()
    })
    script.addEventListener('error', function handleError() {
      script.remove()
      turnstileScriptPromise = undefined
      settle.reject(new Error('Browser challenge script failed to load.'))
    })
    document.head.append(script)
  })

  return turnstileScriptPromise
}

function getTurnstileSiteKey(): string {
  if (typeof document === 'undefined') return ''

  return (
    document.querySelector<HTMLMetaElement>('meta[name="webmcp-turnstile-site-key"]')?.content ?? ''
  )
}

function createHostedToolCatalog(tools: WebMCPTool[]) {
  return tools.map(function mapTool(tool) {
    return {
      description: tool.description,
      inputSchema: tool.inputSchema,
      ...(tool.outputSchema ? { outputSchema: tool.outputSchema } : {}),
      ...(tool.annotations ? { annotations: tool.annotations } : {}),
      name: tool.name
    }
  })
}
