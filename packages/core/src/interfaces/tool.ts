export interface JsonSchema {
  type?: string | readonly string[]
  properties?: Record<string, JsonSchema>
  required?: readonly string[]
  items?: JsonSchema
  prefixItems?: readonly JsonSchema[]
  anyOf?: readonly JsonSchema[]
  oneOf?: readonly JsonSchema[]
  allOf?: readonly JsonSchema[]
  not?: JsonSchema
  enum?: readonly unknown[]
  const?: unknown
  title?: string
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number
  exclusiveMaximum?: number
  multipleOf?: number
  minItems?: number
  maxItems?: number
  uniqueItems?: boolean
  minProperties?: number
  maxProperties?: number
  propertyNames?: JsonSchema
  minLength?: number
  maxLength?: number
  pattern?: string
  format?: string
  description?: string
  additionalProperties?: boolean | JsonSchema
  [key: string]: unknown
}

export interface ToolScopeResult {
  available: boolean
  reason?: string
}

export interface ConfirmationTool {
  name: string
  description: string
  inputSchema: JsonSchema
  confirmation?: ToolConfirmation
}

export interface ConfirmationRequest {
  tool: ConfirmationTool
  input: unknown
  reason: string
  signal?: AbortSignal
  source?: ToolContext['source']
  invocationId?: string
  /** True when the caller added the confirmation requirement, not only the tool. */
  callerRequired?: boolean
}

export type ConfirmationHandler = (request: ConfirmationRequest) => boolean | Promise<boolean>

export interface ToolConfirmation {
  reason: string
  handler?: ConfirmationHandler
}

export interface ToolAnnotations {
  readOnlyHint?: boolean
  untrustedContentHint?: boolean
  consequentialHint?: boolean
  debugging?: boolean
  [key: string]: unknown
}

export interface RegisterToolOptions {
  exposedTo?: string[]
}

export interface ToolContext {
  source: 'native' | 'fallback' | 'devtools' | 'resolver' | 'pi' | 'mcp-bridge' | 'page-bridge'
  signal?: AbortSignal
}

export interface WebMCPTool<TInput = Record<string, unknown>, TOutput = unknown> {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
  confirmation?: ToolConfirmation
  examples?: TInput[]
  scope?: () => ToolScopeResult
  parseInput?(input: unknown): TInput | Promise<TInput>
  guard?(input: TInput): boolean | string | Promise<boolean | string>
  execute(input: TInput, context: ToolContext): Promise<TOutput> | TOutput
}

export interface RegisteredTool<TInput = Record<string, unknown>, TOutput = unknown> {
  tool: WebMCPTool<TInput, TOutput>
  mode: 'native-and-fallback' | 'fallback'
  warnings: string[]
  ready: Promise<void>
  unregister: () => void
}

export interface RegistrySnapshot {
  supportLabel: string
  nativeWebMCP: boolean
  toolCount: number
  tools: RegisteredTool[]
}

export interface IntegrationDiagnostic {
  id: string
  severity: 'info' | 'warning' | 'error'
  title: string
  detail: string
  action: string
  toolName?: string
}

export interface IntegrationHealthReport {
  status: 'ready' | 'warning' | 'error'
  summary: string
  supportLabel: string
  nativeWebMCP: boolean
  toolCount: number
  diagnostics: IntegrationDiagnostic[]
}

export interface ToolInvocation<TInput = Record<string, unknown>> {
  id?: string
  parentInvocationId?: string
  toolName: string
  input: TInput
  source?: ToolContext['source']
  signal?: AbortSignal
  requireConfirmation?: { reason: string }
}

export type ToolInvocationErrorCode =
  | 'cancelled'
  | 'tool_changed'
  | 'confirmation_denied'
  | 'confirmation_failed'
  | 'execution_failed'
  | 'guard_blocked'
  | 'guard_failed'
  | 'invalid_input'
  | 'invalid_output'
  | 'not_registered'
  | 'resolver_failed'
  | 'scope_failed'
  | 'scope_unavailable'

export interface RegisteredTools {
  registrations: RegisteredTool[]
  unregister: () => void
}

export type ToolInvocationStageStatus = 'passed' | 'failed' | 'denied' | 'skipped'

export interface ToolInvocationStages {
  schema: ToolInvocationStageStatus
  guard: ToolInvocationStageStatus
  confirmation: ToolInvocationStageStatus
  execute: ToolInvocationStageStatus
  outputSchema: ToolInvocationStageStatus
}

export interface ToolInvocationResult<TOutput = unknown> {
  invocationId?: string
  parentInvocationId?: string
  toolName: string
  status: 'success' | 'error' | 'blocked' | 'unavailable'
  code?: ToolInvocationErrorCode
  output?: TOutput
  error?: string
  details?: Record<string, unknown>
  durationMs: number
  source?: ToolContext['source']
  stages?: ToolInvocationStages
  inputBytes?: number
  outputBytes?: number
}

export interface ToolResolution {
  toolName: string
  input: Record<string, unknown>
  confidence: number
  reason: string
  steps?: ToolResolutionStep[]
}

export interface ToolResolutionStep {
  toolName: string
  input: Record<string, unknown>
  confidence: number
  reason: string
}

export interface ResolverContext {
  [key: string]: unknown
}

export type ResolverProviderKind =
  | 'auto'
  | 'chrome-built-in'
  | 'local'
  | 'openai'
  | 'openrouter'
  | 'openai-compatible'
  | 'cloudflare-binding'

export type ResolverAuth =
  | { mode: 'none' }
  | { mode: 'server'; endpoint: string }
  | { mode: 'user-key'; apiKey?: string; storageKey?: string }

export type ResolverProviderConfig =
  | { provider: 'auto' }
  | { provider: 'chrome-built-in' }
  | { provider: 'local' }
  | RemoteResolverConfig

export interface RemoteResolverConfig {
  provider: 'openai' | 'openrouter' | 'openai-compatible' | 'cloudflare-binding'
  model?: string
  baseUrl?: string
  auth?: ResolverAuth
  responseFormat?: 'json_object' | 'json_schema' | 'text'
  maxTokens?: number
  temperature?: number
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high'
  /** Provider-reported limits for a model not covered by built-in discovery. */
  modelLimits?: ResolverModelLimits
}

export interface ResolverModelLimits {
  /** Actual context window, including input and output tokens. */
  contextWindow: number
  maxInputTokens?: number
  maxOutputTokens?: number
}

export interface ResolverRequest {
  message: string
  tools: WebMCPTool[]
  context: ResolverContext
}

export interface ResolverRunOptions {
  signal?: AbortSignal
  singleStep?: boolean
  /** Summarize history through the offered tool, without action selection or resolver outcomes. */
  purpose?: 'summary'
  /** Maximum UTF-8 bytes in the serialized resolver request, including prompt/schema overhead. */
  maxRequestBytes?: number
}

export interface ToolResolver {
  capabilities?: { conversation: boolean }
  /** Resolve the selected model's limits; undefined means its capacity is unknown. */
  getModelLimits?: (signal?: AbortSignal) => Promise<ResolverModelLimits | undefined>
  subscribeStatus?: (
    listener: (status: ToolResolver['status'], detail: string) => void
  ) => () => void
  name: string
  available: boolean
  status: 'ready' | 'downloadable' | 'downloading' | 'unavailable' | 'fallback' | 'needs-key'
  detail: string
  resolve: (
    message: string,
    tools: WebMCPTool[],
    context?: ResolverContext,
    options?: ResolverRunOptions
  ) => Promise<ToolResolution>
  dispose?: () => void
}

export interface RegisteredEventDetail {
  mode: RegisteredTool['mode']
  warnings: string[]
}

export interface InvokedEventDetail {
  id: string
  invocationId: string
  parentInvocationId?: string
  toolName: string
  input?: unknown
  inputBytes?: number
  source: ToolContext['source']
}

/** Detail of `confirmation-requested` and `confirmation-settled` events. */
export interface ConfirmationEventDetail {
  id: string
  invocationId?: string
  parentInvocationId?: string
  toolName: string
  source: ToolContext['source']
  /** Set on `confirmation-settled`. */
  approved?: boolean
}

export type WebMCPKitEvent =
  | { type: 'registered'; toolName: string; timestamp: number; detail?: RegisteredEventDetail }
  | { type: 'unregistered'; toolName: string; timestamp: number; detail?: undefined }
  | { type: 'invoked'; toolName: string; timestamp: number; detail: InvokedEventDetail }
  | {
      type: 'confirmation-requested'
      toolName: string
      timestamp: number
      detail: ConfirmationEventDetail
    }
  | {
      type: 'confirmation-settled'
      toolName: string
      timestamp: number
      detail: ConfirmationEventDetail & { approved: boolean }
    }
  | {
      type: 'succeeded' | 'failed' | 'blocked'
      toolName: string
      timestamp: number
      detail: ToolInvocationResult
    }
