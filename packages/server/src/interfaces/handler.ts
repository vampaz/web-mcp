import type {
  JsonSchema,
  ResolverContext,
  ResolverProviderKind,
  ToolAnnotations,
  ToolResolution
} from '@vampaz/webmcp-kit'

/** Providers that the server handler can forward to an OpenAI-compatible endpoint. */
export type ServerResolverProvider = 'openai' | 'openrouter' | 'openai-compatible'

export type ResolverResponseFormat = 'json_object' | 'json_schema' | 'text'
export type ResolverReasoningEffort = 'none' | 'low' | 'medium' | 'high'

/** Tool fields in the existing browser-to-server resolver wire format. */
export interface ResolverEndpointTool {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
}

/** Request body sent by `createResolver({ auth: { mode: 'server' } })`. */
export interface ResolverEndpointRequest {
  provider: ResolverProviderKind
  model: string
  message: string
  tools: ResolverEndpointTool[]
  context: ResolverContext
  /**
   * Wire metadata from the browser. The handler validates its shape but rebuilds the upstream
   * response schema from the tools, `singleStep`, and `purpose`; it never applies client constraints.
   */
  responseSchema: JsonSchema
  singleStep?: true
  purpose?: 'summary'
}

export type ResolverAuthorize = (
  request: Request,
  payload: ResolverEndpointRequest
) => boolean | Response | Promise<boolean | Response>

export interface ResolverProviderSettings {
  provider: ServerResolverProvider
  /** Application-owned upstream base URL. The handler appends `/chat/completions`. */
  baseUrl: string
  /** Server-side provider key. It is never returned or logged by the handler. */
  apiKey: string
  /** Optional upstream model ID override when mapping an allowed client model name. */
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

export interface ResolverUsageInfo {
  model: string
  provider: ServerResolverProvider
  durationMs: number
  responseFormat: ResolverResponseFormat
  usage?: {
    promptTokens?: number
    completionTokens?: number
    totalTokens?: number
    raw: Record<string, unknown>
  }
}

export interface ResolverRetryInfo {
  attempt: number
  reason: 'response_format_fallback'
  status: number
  model: string
  provider: ServerResolverProvider
  fromResponseFormat: ResolverResponseFormat
  toResponseFormat: ResolverResponseFormat
}

export interface ResolverHandlerOptions {
  provider?: ServerResolverProvider
  /** Application-owned upstream base URL. The handler appends `/chat/completions`. */
  baseUrl?: string
  /** Server-side provider key. It is never returned or logged by the handler. */
  apiKey?: string
  /** Optional per-request provider resolution (overrides static provider/baseUrl/apiKey). */
  resolveProvider?: (
    request: Request,
    payload: ResolverEndpointRequest
  ) => ResolverProviderSettings | Promise<ResolverProviderSettings>
  allowedModels: readonly string[]
  /** Defaults to 1 MiB. Enforced by reading the stream, not `Content-Length`. */
  maxBodyBytes?: number
  /** Required. Return `true` to allow, `false` for 403, or a `Response` to short-circuit. */
  authorize: ResolverAuthorize
  responseFormat?: ResolverResponseFormat
  responseFormatFallback?: ResolverResponseFormat
  maxTokens?: number
  maxCompletionTokens?: number
  temperature?: number
  reasoningEffort?: ResolverReasoningEffort
  extraHeaders?: Record<string, string>
  timeoutMs?: number
  onUsage?: (info: ResolverUsageInfo) => void | Promise<void>
  onRetry?: (info: ResolverRetryInfo) => void | Promise<void>
}

/** Web-standard resolver endpoint handler. */
export type ResolverHandler = (request: Request) => Promise<Response>

export interface ResolverResponseError {
  error: string
}

export type ResolverHandlerResult = ToolResolution | ResolverResponseError
