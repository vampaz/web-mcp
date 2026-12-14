# Complete API reference

Generated from every entry in `package.json#exports`. Run `npm run docs:api` after API changes; `npm run docs:api:check` rejects a stale reference. This process reads TypeScript and does not build the library.

Start with the [integration guide](./integration.md) for a working application, the [architecture](./architecture.md) for ownership and lifecycle, and [API behavior](./api-behavior.md) for defaults, errors, and usage. Signatures below are the complete public exports, including overloads and type fields. Referenced framework and Zod types come from their optional peers. Supporting types at the end describe signatures but are not package-root imports.

- [`@vampaz/webmcp-kit`](#vampazwebmcp-kit)

- [`@vampaz/webmcp-kit/devtools`](#vampazwebmcp-kitdevtools)

- [`@vampaz/webmcp-kit/mcp-bridge`](#vampazwebmcp-kitmcp-bridge)

- [`@vampaz/webmcp-kit/page-bridge`](#vampazwebmcp-kitpage-bridge)

- [`@vampaz/webmcp-kit/react`](#vampazwebmcp-kitreact)

- [`@vampaz/webmcp-kit/svelte`](#vampazwebmcp-kitsvelte)

- [`@vampaz/webmcp-kit/testing`](#vampazwebmcp-kittesting)

- [`@vampaz/webmcp-kit/testing/playwright`](#vampazwebmcp-kittestingplaywright)

- [`@vampaz/webmcp-kit/vue`](#vampazwebmcp-kitvue)

- [`@vampaz/webmcp-kit/zod`](#vampazwebmcp-kitzod)

- [`@vampaz/webmcp-kit/pi`](#vampazwebmcp-kitpi)

- [`@vampaz/webmcp-kit/chat`](#vampazwebmcp-kitchat)

- [`@vampaz/webmcp-kit/chat/markdown`](#vampazwebmcp-kitchatmarkdown)

- [`@vampaz/webmcp-kit/assistant`](#vampazwebmcp-kitassistant)

- [`@vampaz/webmcp-kit/server`](#vampazwebmcp-kitserver)

- [`@vampaz/webmcp-kit/command-input`](#vampazwebmcp-kitcommand-input)

- [`@vampaz/webmcp-kit/hosted`](#vampazwebmcp-kithosted)

## @vampaz/webmcp-kit

### ArrayParamOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
export interface ArrayParamOptions {
  description?: string
  maxItems?: number
  minItems?: number
}
```

### ConfirmationEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

Detail of `confirmation-requested` and `confirmation-settled` events.

```ts
export interface ConfirmationEventDetail {
  id: string
  invocationId?: string
  parentInvocationId?: string
  toolName: string
  source: ToolContext['source']
  /** Set on `confirmation-settled`. */
  approved?: boolean
}
```

### ConfirmationHandler

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export type ConfirmationHandler = (request: ConfirmationRequest) => boolean | Promise<boolean>
```

### ConfirmationRequest

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### ConfirmationTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ConfirmationTool {
  name: string
  description: string
  inputSchema: JsonSchema
  confirmation?: ToolConfirmation
}
```

### DeclarativeFormFieldError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
export interface DeclarativeFormFieldError {
  field: string
  value?: unknown
  message: string
}
```

### DefineServerToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/server-tool.ts).

```ts
export interface DefineServerToolOptions<TInput = Record<string, unknown>, TOutput = unknown>
  extends Omit<WebMCPTool<TInput, TOutput>, 'execute'>, ServerToolEndpointOptions {}
```

### DiagnoseResolverContextOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/diagnostics.ts).

```ts
export interface DiagnoseResolverContextOptions {
  context: ResolverContext
  tools?: readonly Pick<WebMCPTool, 'name' | 'inputSchema'>[]
  lastOutput?: unknown
  maxContextBytes?: number
  maxOutputBytes?: number
  maxCollectionLength?: number
  warn?: boolean
}
```

### FormInput

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
export type FormInput = Record<string, string | number | boolean | string[]>
```

### HandleDeclarativeFormSubmitOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
export interface HandleDeclarativeFormSubmitOptions<TResult = unknown> {
  event: WebMCPSubmitEvent
  validate?: (
    formData: FormData,
    form: HTMLFormElement
  ) => DeclarativeFormFieldError[] | Promise<DeclarativeFormFieldError[]>
  onSubmit?: (formData: FormData, form: HTMLFormElement) => TResult | Promise<TResult>
  onValidationError?: (errors: DeclarativeFormFieldError[], form: HTMLFormElement) => void
  preventDefault?: boolean
}
```

### HandleDeclarativeFormSubmitResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
export interface HandleDeclarativeFormSubmitResult<TResult = unknown> {
  agentInvoked: boolean
  errors?: DeclarativeFormFieldError[]
  result?: TResult
  submitError?: {
    error: string
    code: string
    retryable: boolean
  }
}
```

### InferToolInput

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

Derives the TypeScript input type from a JSON Schema literal, covering the
schema subset validated by validateJsonSchema(): object/properties/required,
string, number, integer, boolean, null, array/items, anyOf, oneOf, const,
and enum.

Wide schemas (values not written as literals in source) fall back to
Record<string, unknown>, matching the historical defineTool() default.

```ts
export type InferToolInput<TSchema extends JsonSchema> = UnknownToRecord<
  InferJsonSchemaType<TSchema>
>
```

### IntegrationDiagnostic

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface IntegrationDiagnostic {
  id: string
  severity: 'info' | 'warning' | 'error'
  title: string
  detail: string
  action: string
  toolName?: string
}
```

### IntegrationHealthOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/diagnostics.ts).

```ts
export interface IntegrationHealthOptions {
  resolver?: ToolResolver
}
```

### IntegrationHealthReport

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface IntegrationHealthReport {
  status: 'ready' | 'warning' | 'error'
  summary: string
  supportLabel: string
  nativeWebMCP: boolean
  toolCount: number
  diagnostics: IntegrationDiagnostic[]
}
```

### InvokedEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface InvokedEventDetail {
  id: string
  invocationId: string
  parentInvocationId?: string
  toolName: string
  input?: unknown
  inputBytes?: number
  source: ToolContext['source']
}
```

### JsonSchema

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### LmStudioModelOption

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/model.ts).

```ts
export interface LmStudioModelOption {
  model: string
  label: string
  loaded: boolean
}
```

### NumberParamOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
export interface NumberParamOptions {
  description?: string
  maximum?: number
  minimum?: number
}
```

### ObjectInputSchemaOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
export interface ObjectInputSchemaOptions<TRequired extends readonly string[] = readonly string[]> {
  additionalProperties?: boolean | JsonSchema
  required?: TRequired
}
```

### OpenAIFunctionTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/openai.ts).

```ts
export interface OpenAIFunctionTool {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: JsonSchema
  }
}
```

### PaginateItemsOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/pagination.ts).

```ts
export interface PaginateItemsOptions {
  cursor?: string
  pageSize?: number
  maxPageSize?: number
}
```

### PaginatedResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/pagination.ts).

```ts
export interface PaginatedResult<T> {
  items: T[]
  totalCount: number
  pageSize: number
  hasMore: boolean
  nextCursor?: string
}
```

### RegisterFormToolFieldOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
export interface RegisterFormToolFieldOptions {
  title?: string
  description?: string
}
```

### RegisterFormToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
export interface RegisterFormToolOptions<TOutput = FormData> {
  form: HTMLFormElement
  name: string
  description: string
  annotations?: ToolAnnotations
  confirmation?: WebMCPTool<FormInput, TOutput>['confirmation']
  fields?: Record<string, RegisterFormToolFieldOptions>
  execute?: (input: FormInput, form: HTMLFormElement) => Promise<TOutput> | TOutput
}
```

### RegisterToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface RegisterToolOptions {
  exposedTo?: string[]
}
```

### RegisteredEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface RegisteredEventDetail {
  mode: RegisteredTool['mode']
  warnings: string[]
}
```

### RegisteredTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface RegisteredTool<TInput = Record<string, unknown>, TOutput = unknown> {
  tool: WebMCPTool<TInput, TOutput>
  mode: 'native-and-fallback' | 'fallback'
  warnings: string[]
  ready: Promise<void>
  unregister: () => void
}
```

### RegisteredTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface RegisteredTools {
  registrations: RegisteredTool[]
  unregister: () => void
}
```

### RegistrySnapshot

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface RegistrySnapshot {
  supportLabel: string
  nativeWebMCP: boolean
  toolCount: number
  tools: RegisteredTool[]
}
```

### RemoteResolverConfig

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### ResolverAuth

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export type ResolverAuth =
  | { mode: 'none' }
  | { mode: 'server'; endpoint: string }
  | { mode: 'user-key'; apiKey?: string; storageKey?: string }
```

### ResolverContext

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ResolverContext {
  [key: string]: unknown
}
```

### ResolverContextDiagnostic

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/diagnostics.ts).

```ts
export interface ResolverContextDiagnostic {
  id: 'large-context' | 'large-output' | 'unpaginated-context-dataset'
  message: string
}
```

### ResolverError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-error.ts).

A provider failure with a stable code, so callers need not parse provider prose.

```ts
declare class ResolverError extends Error {
  readonly code: ResolverErrorCode
  readonly status?: number
  constructor(message: string, code: ResolverErrorCode, status?: number)
}
```

### ResolverErrorCode

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-error.ts).

```ts
export type ResolverErrorCode = 'context_overflow' | 'provider_failed'
```

### ResolverModelLimits

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ResolverModelLimits {
  /** Actual context window, including input and output tokens. */
  contextWindow: number
  maxInputTokens?: number
  maxOutputTokens?: number
}
```

### ResolverOutcomeToolName

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
export type ResolverOutcomeToolName = (typeof resolverOutcomeToolNames)[number]
```

### ResolverPromptTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-prompt.ts).

```ts
export interface ResolverPromptTool {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
}
```

### ResolverProviderConfig

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export type ResolverProviderConfig =
  | { provider: 'auto' }
  | { provider: 'chrome-built-in' }
  | { provider: 'local' }
  | RemoteResolverConfig
```

### ResolverProviderKind

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export type ResolverProviderKind =
  | 'auto'
  | 'chrome-built-in'
  | 'local'
  | 'openai'
  | 'openrouter'
  | 'openai-compatible'
  | 'cloudflare-binding'
```

### ResolverRequest

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ResolverRequest {
  message: string
  tools: WebMCPTool[]
  context: ResolverContext
}
```

### ResolverRunOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ResolverRunOptions {
  signal?: AbortSignal
  singleStep?: boolean
  /** Summarize history through the offered tool, without action selection or resolver outcomes. */
  purpose?: 'summary'
  /** Maximum UTF-8 bytes in the serialized resolver request, including prompt/schema overhead. */
  maxRequestBytes?: number
}
```

### ResolverToolCatalogEntry

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-prompt.ts).

Serializable tool fields shared by browser and server resolver requests.

```ts
export type ResolverToolCatalogEntry = ResolverPromptTool
```

### RevisionValidationResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/pagination.ts).

```ts
export interface RevisionValidationResult {
  valid: boolean
  reason?: string
  currentRevision: string | number
}
```

### SchemaTypedServerToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/server-tool.ts).

```ts
export type SchemaTypedServerToolOptions<TSchema extends JsonSchema, TOutput = unknown> = Omit<
  SchemaTypedWebMCPTool<TSchema, TOutput>,
  'execute'
> &
  ServerToolEndpointOptions
```

### SchemaTypedWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/define-tool.ts).

```ts
export type SchemaTypedWebMCPTool<TSchema extends JsonSchema, TOutput = unknown> = Omit<
  WebMCPTool<InferToolInput<TSchema>, TOutput>,
  'inputSchema' | 'execute' | 'guard'
> & {
  inputSchema: TSchema
  execute: (
    input: NoInfer<InferToolInput<TSchema>>,
    context: import('./interfaces/tool').ToolContext
  ) => TOutput | Promise<TOutput>
  guard?: (input: NoInfer<InferToolInput<TSchema>>) => boolean | string | Promise<boolean | string>
}
```

### ServerToolEndpointOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/server-tool.ts).

```ts
export interface ServerToolEndpointOptions {
  endpoint: string | URL
  fetch?: ServerToolFetch
  headers?: Record<string, string>
}
```

### ServerToolFetch

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/server-tool.ts).

```ts
export type ServerToolFetch = (input: string | URL, init?: RequestInit) => Promise<Response>
```

### StringParamOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
export interface StringParamOptions {
  description?: string
  maxLength?: number
  minLength?: number
  pattern?: string
}
```

### ToolAnnotations

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolAnnotations {
  readOnlyHint?: boolean
  untrustedContentHint?: boolean
  consequentialHint?: boolean
  debugging?: boolean
  [key: string]: unknown
}
```

### ToolCatalog

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/catalog.ts).

```ts
export interface ToolCatalog {
  title: string
  tools: ToolCatalogEntry[]
}
```

### ToolCatalogEntry

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/catalog.ts).

```ts
export interface ToolCatalogEntry {
  name: string
  description: string
  mode: RegisteredTool['mode']
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  confirmation?: { reason: string }
  examples: unknown[]
  warnings: string[]
  available: boolean
  unavailableReason?: string
}
```

### ToolCatalogOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/catalog.ts).

```ts
export interface ToolCatalogOptions {
  title?: string
}
```

### ToolConfirmation

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolConfirmation {
  reason: string
  handler?: ConfirmationHandler
}
```

### ToolContext

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolContext {
  source: 'native' | 'fallback' | 'devtools' | 'resolver' | 'pi' | 'mcp-bridge' | 'page-bridge'
  signal?: AbortSignal
}
```

### ToolExecutionError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/tool-execution-error.ts).

An application failure whose JSON details must reach the agent, including partial results.

```ts
declare class ToolExecutionError extends Error {
  readonly code: ToolInvocationErrorCode
  readonly details?: Record<string, unknown>
  constructor(code: ToolInvocationErrorCode, message: string, details?: Record<string, unknown>)
}
```

### ToolInvocation

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolInvocation<TInput = Record<string, unknown>> {
  id?: string
  parentInvocationId?: string
  toolName: string
  input: TInput
  source?: ToolContext['source']
  signal?: AbortSignal
  requireConfirmation?: { reason: string }
}
```

### ToolInvocationErrorCode

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### ToolInvocationResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### ToolInvocationStageStatus

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export type ToolInvocationStageStatus = 'passed' | 'failed' | 'denied' | 'skipped'
```

### ToolInvocationStages

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolInvocationStages {
  schema: ToolInvocationStageStatus
  guard: ToolInvocationStageStatus
  confirmation: ToolInvocationStageStatus
  execute: ToolInvocationStageStatus
  outputSchema: ToolInvocationStageStatus
}
```

### ToolLintIssue

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/quality.ts).

```ts
export interface ToolLintIssue {
  id: string
  message: string
}
```

### ToolResolution

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolResolution {
  toolName: string
  input: Record<string, unknown>
  confidence: number
  reason: string
  steps?: ToolResolutionStep[]
}
```

### ToolResolutionStep

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolResolutionStep {
  toolName: string
  input: Record<string, unknown>
  confidence: number
  reason: string
}
```

### ToolResolutionValidationError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

A resolver returned a resolution that does not match the offered tools or the resolution contract.

```ts
declare class ToolResolutionValidationError extends Error {
  constructor(message: string)
}
```

### ToolResolutionValidationOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
export interface ToolResolutionValidationOptions {
  messageStyle?: 'provider' | 'server'
  singleStep?: boolean
  purpose?: ResolverRunOptions['purpose']
}
```

### ToolResolutionValidationTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
export interface ToolResolutionValidationTool {
  name?: string
  inputSchema?: JsonSchema
}
```

### ToolResolver

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### ToolScopeResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
export interface ToolScopeResult {
  available: boolean
  reason?: string
}
```

### ToolTraceEntry

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/trace-store.ts).

```ts
export interface ToolTraceEntry {
  invocationId: string
  parentInvocationId?: string
  toolName: string
  source?: ToolContext['source']
  startedAt: number
  endedAt?: number
  durationMs?: number
  status: 'running' | ToolInvocationResult['status']
  code?: ToolInvocationErrorCode
  confirmation?: 'requested' | 'approved' | 'denied'
  stages: ToolInvocationStages
  inputBytes: number
  outputBytes: number
  error?: string
  details?: Record<string, unknown>
  children: ToolTraceEntry[]
}
```

### ToolTraceMetrics

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/trace-store.ts).

```ts
export interface ToolTraceMetrics {
  totalInvocations: number
  completedInvocations: number
  totalInputBytes: number
  totalOutputBytes: number
  averageDurationMs: number
}
```

### ToolTraceStore

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/trace-store.ts).

```ts
export interface ToolTraceStore {
  getEntries(): readonly ToolTraceEntry[]
  getRoots(): readonly ToolTraceEntry[]
  getEntry(invocationId: string): ToolTraceEntry | undefined
  getMetrics(): ToolTraceMetrics
  subscribe(listener: () => void): () => void
  clear(): void
  destroy(): void
}
```

### ToolTraceStoreOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/trace-store.ts).

```ts
export interface ToolTraceStoreOptions {
  maxEntries?: number
}
```

### WebMCPKitError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/kit-error.ts).

A definition, registration, or configuration failure with a stable code.

```ts
declare class WebMCPKitError extends Error {
  readonly code: WebMCPKitErrorCode
  constructor(code: WebMCPKitErrorCode, message: string)
}
```

### WebMCPKitErrorCode

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/kit-error.ts).

```ts
export type WebMCPKitErrorCode = 'duplicate_tool' | 'invalid_definition' | 'invalid_configuration'
```

### WebMCPKitEvent

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### WebMCPSubmitEvent

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
export interface WebMCPSubmitEvent extends SubmitEvent {
  agentInvoked?: boolean
  respondWith?: (response: Promise<unknown>) => void
}
```

### WebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/tool.ts).

```ts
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
```

### arrayParam

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
declare function arrayParam<const TItems extends JsonSchema>(
  items: TItems,
  options?: ArrayParamOptions
): { description?: string; maxItems?: number; minItems?: number; type: 'array'; items: TItems }
```

### assertWebMCPIntegration

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/diagnostics.ts).

```ts
declare function assertWebMCPIntegration(
  options?: IntegrationHealthOptions
): IntegrationHealthReport
```

### booleanParam

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
declare function booleanParam(description?: string): {
  description?: string | undefined
  type: 'boolean'
}
```

### createPaginationSchemaProperties

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/pagination.ts).

Returns standard `cursor` and `pageSize` JSON Schema properties for paginated tools.

```ts
declare function createPaginationSchemaProperties(options?: { maxPageSize?: number }): {
  cursor: { type: 'string'; description: string; maxLength: number }
  pageSize: { type: 'integer'; description: string; minimum: number; maximum: number }
}
```

### createResolver

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver.ts).

Creates a resolver for local, Chrome AI, or remote/server model access.

```ts
declare function createResolver(config?: ResolverProviderConfig): Promise<ToolResolver>
```

### createResolverMessages

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-prompt.ts).

```ts
declare function createResolverMessages(
  message: string,
  tools: ResolverPromptTool[],
  context: ResolverContext,
  singleStep?: boolean,
  structured?: boolean,
  purpose?: ResolverRunOptions['purpose']
): { role: string; content: string }[]
```

### createResolverPrompt

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-prompt.ts).

```ts
declare function createResolverPrompt(
  message: string,
  tools: ResolverPromptTool[],
  context: ResolverContext,
  singleStep?: boolean,
  structured?: boolean,
  purpose?: ResolverRunOptions['purpose'],
  schemaSupplied?: boolean
): string
```

### createResolverToolCatalog

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-prompt.ts).

```ts
declare function createResolverToolCatalog(tools: ResolverPromptTool[]): ResolverToolCatalogEntry[]
```

### createStructuredToolResolutionSchema

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
declare function createStructuredToolResolutionSchema(
  tools: ToolResolutionValidationTool[],
  purpose?: ResolverRunOptions['purpose']
): JsonSchema
```

### createToolCatalog

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/catalog.ts).

```ts
declare function createToolCatalog(
  registrations: CatalogRegistration[],
  options?: ToolCatalogOptions
): ToolCatalog
```

### createToolResolutionSchema

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
declare function createToolResolutionSchema(
  tools: ToolResolutionValidationTool[],
  singleStep?: boolean,
  purpose?: ResolverRunOptions['purpose']
): JsonSchema
```

### createToolTraceStore

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/trace-store.ts).

Creates a headless trace store that tracks tool invocations, stages, parent-child links, and byte metrics.

```ts
declare function createToolTraceStore(options?: ToolTraceStoreOptions): ToolTraceStore
```

### defineServerTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/server-tool.ts).

Defines a tool whose execute call posts to an application server endpoint.

```ts
declare function defineServerTool<const TSchema extends JsonSchema, TOutput = unknown>(
  options: SchemaTypedServerToolOptions<TSchema, TOutput>
): WebMCPTool<InferToolInput<TSchema>, TOutput>
declare function defineServerTool<TInput = Record<string, unknown>, TOutput = unknown>(
  options: DefineServerToolOptions<TInput, TOutput>
): WebMCPTool<TInput, TOutput>
```

### defineTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/define-tool.ts).

Defines a tool, validates its schema and handler, and infers the execute input type. Omit inputSchema for a strict empty object.

```ts
declare function defineTool<const TSchema extends JsonSchema, TOutput = unknown>(
  tool: SchemaTypedWebMCPTool<TSchema, TOutput>
): WebMCPTool<InferToolInput<TSchema>, TOutput>
declare function defineTool<TOutput = unknown>(
  tool: Omit<WebMCPTool<Record<string, unknown>, TOutput>, 'inputSchema' | 'execute' | 'guard'> & {
    inputSchema?: never
    execute: (
      input: NoInfer<Record<string, unknown>>,
      context: import('./interfaces/tool').ToolContext
    ) => TOutput | Promise<TOutput>
    guard?: (
      input: NoInfer<Record<string, unknown>>
    ) => boolean | string | Promise<boolean | string>
  }
): WebMCPTool<Record<string, unknown>, TOutput>
declare function defineTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: Omit<WebMCPTool<NoInfer<TInput>, TOutput>, 'execute' | 'guard'> & {
    execute: (
      input: NoInfer<TInput>,
      context: import('./interfaces/tool').ToolContext
    ) => TOutput | Promise<TOutput>
    guard?: (input: NoInfer<TInput>) => boolean | string | Promise<boolean | string>
  }
): WebMCPTool<TInput, TOutput>
```

### diagnoseResolverContext

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/diagnostics.ts).

Checks resolver context and tool output sizes and returns actionable diagnostics.

```ts
declare function diagnoseResolverContext(
  options: DiagnoseResolverContextOptions
): ResolverContextDiagnostic[]
```

### enumParam

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
declare function enumParam<const TValue extends string | number | boolean>(
  values: readonly TValue[],
  description?: string
): {
  description?: string | undefined
  enum: TValue[]
  type?: string | readonly string[] | undefined
}
```

### formatJsonValueValidationError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema.ts).

```ts
declare function formatJsonValueValidationError(
  errors: string[],
  subject?: 'input' | 'output'
): string
```

### formatOpenAITool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/openai.ts).

```ts
declare function formatOpenAITool(tool: WebMCPTool): OpenAIFunctionTool
```

### formatOpenAITools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/openai.ts).

```ts
declare function formatOpenAITools(tools: readonly WebMCPTool[]): OpenAIFunctionTool[]
```

### formatToolCatalogMarkdown

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/catalog.ts).

```ts
declare function formatToolCatalogMarkdown(catalog: ToolCatalog): string
```

### getErrorMessage

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/confirmation.ts).

```ts
declare function getErrorMessage(error: unknown): string
```

### getIntegrationHealthReport

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/diagnostics.ts).

```ts
declare function getIntegrationHealthReport(
  options?: IntegrationHealthOptions
): IntegrationHealthReport
```

### getRegistrySnapshot

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

```ts
declare function getRegistrySnapshot(): RegistrySnapshot
```

### getSupportLabel

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/support.ts).

```ts
declare function getSupportLabel(): string
```

### getTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

Returns the current registration for a tool name, if any.

```ts
declare function getTool(name: string): RegisteredTool | undefined
```

### handleDeclarativeFormSubmit

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

Handles a declarative `<form toolname>` submit event, validating inputs and resolving
structured field errors or submission payloads through `event.respondWith()` for agents.

```ts
declare function handleDeclarativeFormSubmit<TResult = unknown>(
  options: HandleDeclarativeFormSubmitOptions<TResult>
): Promise<HandleDeclarativeFormSubmitResult<TResult>>
```

### inferFormInputSchema

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

```ts
declare function inferFormInputSchema(form: HTMLFormElement): JsonSchema
```

### integerParam

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
declare function integerParam(options?: NumberParamOptions): {
  description?: string
  maximum?: number
  minimum?: number
  type: 'integer'
}
```

### invokeTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

Invokes a registered tool through validation, approval, guards, and execution. Invalid input returns a result instead of rejecting.

```ts
declare function invokeTool<TOutput = unknown>(
  invocation: ToolInvocation
): Promise<ToolInvocationResult<TOutput>>
```

### isResolverError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-error.ts).

```ts
declare function isResolverError(value: unknown): value is ResolverError
```

### isResolverOutcomeToolName

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
declare function isResolverOutcomeToolName(toolName: string): toolName is ResolverOutcomeToolName
```

### isToolExecutionError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/tool-execution-error.ts).

```ts
declare function isToolExecutionError(value: unknown): value is ToolExecutionError
```

### isWebMCPKitError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/kit-error.ts).

```ts
declare function isWebMCPKitError(value: unknown): value is WebMCPKitError
```

### isWebMCPSupported

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/support.ts).

```ts
declare function isWebMCPSupported(): boolean
```

### lintTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/quality.ts).

```ts
declare function lintTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: WebMCPTool<TInput, TOutput>
): ToolLintIssue[]
```

### listLmStudioModels

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/lm-studio-models.ts).

Lists LM Studio chat models without sending application credentials.

```ts
declare function listLmStudioModels(
  serverUrl?: string,
  signal?: AbortSignal
): Promise<LmStudioModelOption[]>
```

### listTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

Returns all current registrations, including tools that are temporarily unavailable.

```ts
declare function listTools(): RegisteredTool[]
```

### normalizeJsonText

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolver-json.ts).

```ts
declare function normalizeJsonText(value: string, source?: string): string
```

### numberParam

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
declare function numberParam(options?: NumberParamOptions): {
  description?: string
  maximum?: number
  minimum?: number
  type: 'number'
}
```

### objectInputSchema

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
declare function objectInputSchema<
  const TProperties extends Record<string, JsonSchema>,
  const TRequired extends readonly (keyof TProperties & string)[]
>(
  properties: TProperties,
  options: ObjectInputSchemaOptions<TRequired> & { required: TRequired }
): {
  type: 'object'
  properties: TProperties
  required: TRequired
  additionalProperties: boolean | JsonSchema
}
declare function objectInputSchema<const TProperties extends Record<string, JsonSchema>>(
  properties: TProperties,
  options?: ObjectInputSchemaOptions<readonly (keyof TProperties & string)[]>
): {
  type: 'object'
  properties: TProperties
  required?: readonly (keyof TProperties & string)[]
  additionalProperties: boolean | JsonSchema
}
```

### paginateItems

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/pagination.ts).

Slices a collection into a bounded page with an opaque offset cursor.

```ts
declare function paginateItems<T>(
  items: readonly T[],
  options?: PaginateItemsOptions
): PaginatedResult<T>
```

### registerFormTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/forms.ts).

Registers a native form as a tool, inferring its input schema from the fields.

```ts
declare function registerFormTool<TOutput = FormData>(
  options: RegisterFormToolOptions<TOutput>
): RegisteredTool<FormInput, TOutput>
```

### registerTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

Registers one tool and returns its registration handle.

```ts
declare function registerTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: WebMCPTool<TInput, TOutput>,
  options?: RegisterToolOptions
): RegisteredTool<TInput, TOutput>
```

### registerTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

Registers every tool or none; one disposer unregisters the whole set.

```ts
declare function registerTools(
  tools: readonly WebMCPTool[],
  options?: RegisterToolOptions
): RegisteredTools
```

### resolverOutcomeToolNames

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
declare const resolverOutcomeToolNames: readonly ['needs_clarification', 'no_tools_match']
```

### setConfirmationHandler

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/confirmation.ts).

Installs the application approval handler and returns a disposer. Passing undefined clears installed handlers.

```ts
declare function setConfirmationHandler(handler: ConfirmationHandler | undefined): () => void
```

### stringParam

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema-builders.ts).

```ts
declare function stringParam(options?: StringParamOptions): {
  description?: string
  maxLength?: number
  minLength?: number
  pattern?: string
  type: 'string'
}
```

### subscribeWebMCPKitEvents

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/events.ts).

Subscribes to registry and invocation events and returns an unsubscribe function.

```ts
declare function subscribeWebMCPKitEvents(listener: Listener): () => void
```

### toolResolutionSchema

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
declare const toolResolutionSchema: {
  type: string
  properties: {
    toolName: { type: string }
    input: { type: string }
    confidence: { type: string }
    reason: { type: string }
    steps: {
      type: string
      items: {
        type: string
        properties: {
          toolName: { type: string }
          input: { type: string }
          confidence: { type: string }
          reason: { type: string }
        }
        required: string[]
        additionalProperties: false
      }
      maxItems: number
    }
  }
  required: string[]
  additionalProperties: false
}
```

### unregisterTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

Unregisters the named tool and reports whether it was registered.

```ts
declare function unregisterTool(name: string): boolean
```

### validateJsonSchema

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema.ts).

```ts
declare function validateJsonSchema(schema: JsonSchema, path?: string): string[]
```

### validateJsonValue

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/schema.ts).

```ts
declare function validateJsonValue(value: unknown, schema: JsonSchema, path?: string): string[]
```

### validateRevision

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/pagination.ts).

Checks an optimistic concurrency revision token against the current state revision.

```ts
declare function validateRevision(
  currentRevision: string | number,
  providedRevision: string | number | undefined
): RevisionValidationResult
```

### validateToolResolution

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/resolution-validation.ts).

```ts
declare function validateToolResolution(
  resolution: unknown,
  tools: ToolResolutionValidationTool[],
  options?: ToolResolutionValidationOptions
): void
```

## @vampaz/webmcp-kit/devtools

### DevtoolsOverlay

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/devtools/src/devtools.ts).

```ts
export interface DevtoolsOverlay {
  refresh: () => void
  destroy: () => void
}
```

### MountDevtoolsOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/devtools/src/devtools.ts).

The overlay renders in its own shadow root. Set `--wmk-devtools-accent` on any ancestor
(for example `:root`) to change its accent colour.

```ts
export interface MountDevtoolsOptions {
  container?: HTMLElement
  initiallyOpen?: boolean
  placement?: 'fixed' | 'inline'
  /** Corner for fixed placement, in logical (writing-direction aware) terms. Default `bottom-end`. */
  position?: 'bottom-end' | 'bottom-start' | 'top-end' | 'top-start'
  /** Color theme. Defaults to `dark`; `auto` follows `prefers-color-scheme`. */
  theme?: 'auto' | 'light' | 'dark'
}
```

### mountDevtoolsOverlay

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/devtools/src/devtools.ts).

Mounts the development tool inspector and returns a refresh/destroy handle.

```ts
declare function mountDevtoolsOverlay(options?: MountDevtoolsOptions): DevtoolsOverlay
```

## @vampaz/webmcp-kit/mcp-bridge

### MCPBridge

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/mcp-bridge/src/index.ts).

```ts
export interface MCPBridge {
  listTools: () => MCPBridgeTool[]
  callTool: (name: string, input: Record<string, unknown>) => Promise<ToolInvocationResult>
  handleRequest: (request: MCPBridgeRequest) => Promise<MCPBridgeResponse>
}
```

### MCPBridgeRequest

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/mcp-bridge/src/index.ts).

```ts
export interface MCPBridgeRequest {
  jsonrpc: '2.0'
  id?: string | number | null
  method: 'tools/list' | 'tools/call'
  params?: Record<string, unknown>
}
```

### MCPBridgeResponse

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/mcp-bridge/src/index.ts).

```ts
export interface MCPBridgeResponse {
  jsonrpc: '2.0'
  id?: string | number | null
  result?: unknown
  error?: {
    code: number
    message: string
  }
}
```

### MCPBridgeTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/mcp-bridge/src/index.ts).

```ts
export interface MCPBridgeTool {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
}
```

### createLocalMCPBridge

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/mcp-bridge/src/index.ts).

```ts
declare function createLocalMCPBridge(): MCPBridge
```

## @vampaz/webmcp-kit/page-bridge

### PAGE_BRIDGE_PROTOCOL

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

Protocol identifier shared by every page-bridge message. Senders and receivers
ignore messages carrying any other protocol string, so incompatible versions
can coexist on the same page.

```ts
declare const PAGE_BRIDGE_PROTOCOL: 'webmcp-kit-bridge/v1'
```

### PageBridgeCatalog

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

```ts
export interface PageBridgeCatalog {
  revision: string
  tools: PageBridgeTool[]
}
```

### PageBridgeHandle

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

```ts
export interface PageBridgeHandle {
  uninstall(): void
}
```

### PageBridgeMessage

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

```ts
export type PageBridgeMessage = PageBridgeReply | PageBridgeToolsChanged
```

### PageBridgeReply

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

```ts
export type PageBridgeReply =
  | {
      protocol: typeof PAGE_BRIDGE_PROTOCOL
      kind: 'catalog-reply'
      requestId: string
      catalog: PageBridgeCatalog
    }
  | {
      protocol: typeof PAGE_BRIDGE_PROTOCOL
      kind: 'invoke-reply'
      requestId: string
      status: 'result'
      output: unknown
    }
  | {
      protocol: typeof PAGE_BRIDGE_PROTOCOL
      kind: 'invoke-reply'
      requestId: string
      status: 'error'
      error: string
      toolStatus?: 'error' | 'blocked' | 'unavailable'
      code?: ToolInvocationResult['code']
      details?: unknown
    }
  | { protocol: typeof PAGE_BRIDGE_PROTOCOL; kind: 'cancel-reply'; requestId: string }
```

### PageBridgeRequest

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

```ts
export type PageBridgeRequest =
  | { protocol: typeof PAGE_BRIDGE_PROTOCOL; kind: 'discover'; requestId: string }
  | {
      protocol: typeof PAGE_BRIDGE_PROTOCOL
      kind: 'invoke'
      requestId: string
      name: string
      input: Record<string, unknown>
      requireApproval?: boolean
    }
  | { protocol: typeof PAGE_BRIDGE_PROTOCOL; kind: 'cancel'; requestId: string }
```

### PageBridgeTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

```ts
export interface PageBridgeTool {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations?: ToolAnnotations
}
```

### PageBridgeToolsChanged

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

Unsolicited notice that the registry changed; carries the new catalog revision.

```ts
export interface PageBridgeToolsChanged {
  protocol: typeof PAGE_BRIDGE_PROTOCOL
  kind: 'tools-changed'
  revision: string
}
```

### installPageBridge

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/page-bridge.ts).

Installs the versioned `window.postMessage` bridge for the fallback registry.

Any script running in the page can message this bridge. That carries no extra
trust: such a script could already call the page's own code directly. Sites
that do not want this surface simply never call `installPageBridge`.

```ts
declare function installPageBridge(): PageBridgeHandle
```

## @vampaz/webmcp-kit/react

### UseWebMCPToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/react/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolOptions {
  when?: boolean
}
```

### UseWebMCPToolResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/react/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolResult<TInput = Record<string, unknown>, TOutput = unknown> {
  unregister: () => void
  getRegistration: () => RegisteredTool<TInput, TOutput> | undefined
}
```

### UseWebMCPToolsResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/react/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolsResult {
  unregister: () => void
  getRegistrations: () => RegisteredTool[]
}
```

### useWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/react/src/index.ts).

Registers one tool for the component lifetime and returns a stable handle with unregister and getRegistration.

```ts
declare function useWebMCPTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: WebMCPTool<TInput, TOutput>,
  options?: UseWebMCPToolOptions
): UseWebMCPToolResult<TInput, TOutput>
```

### useWebMCPTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/react/src/index.ts).

Registers the tools as one atomic set with the same stability rules as `useWebMCPTool`.

```ts
declare function useWebMCPTools(
  tools: readonly WebMCPTool[],
  options?: UseWebMCPToolOptions
): UseWebMCPToolsResult
```

## @vampaz/webmcp-kit/svelte

### UseWebMCPToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/svelte/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolOptions {
  when?: boolean | Readable<boolean>
}
```

### UseWebMCPToolResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/svelte/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolResult<TInput = Record<string, unknown>, TOutput = unknown> {
  unregister: () => void
  getRegistration: () => RegisteredTool<TInput, TOutput> | undefined
}
```

### UseWebMCPToolsResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/svelte/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolsResult {
  unregister: () => void
  getRegistrations: () => RegisteredTool[]
}
```

### useWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/svelte/src/index.ts).

Registers one tool while the component is mounted and returns a handle with unregister and getRegistration.

```ts
declare function useWebMCPTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: WebMCPTool<TInput, TOutput>,
  options?: UseWebMCPToolOptions
): UseWebMCPToolResult<TInput, TOutput>
```

### useWebMCPTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/svelte/src/index.ts).

Registers the tools as one atomic set while the component is mounted.

```ts
declare function useWebMCPTools(
  tools: readonly WebMCPTool[],
  options?: UseWebMCPToolOptions
): UseWebMCPToolsResult
```

## @vampaz/webmcp-kit/testing

### ScriptedResolverCall

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scripted-resolver.ts).

```ts
export interface ScriptedResolverCall {
  message: string
  context: ResolverContext
  options?: ResolverRunOptions
}
```

### ScriptedResolverError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scripted-resolver.ts).

A deterministic scripted response, cancellation, or exhaustion failure.

```ts
declare class ScriptedResolverError extends Error {
  constructor(message: string)
}
```

### ScriptedResolverMatch

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scripted-resolver.ts).

```ts
export type ScriptedResolverMatch = string | RegExp | ((call: ScriptedResolverCall) => boolean)
```

### ScriptedResolverOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scripted-resolver.ts).

```ts
export interface ScriptedResolverOptions {
  name?: string
  detail?: string
  steps?: readonly ScriptedResolverStep[]
  /** Handles calls after no scripted step matches. Without it, exhaustion throws. */
  fallback?: (call: ScriptedResolverCall) => ToolResolution | Promise<ToolResolution>
}
```

### ScriptedResolverResolution

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scripted-resolver.ts).

```ts
export type ScriptedResolverResolution =
  | ToolResolution
  | ((call: ScriptedResolverCall) => ToolResolution | Promise<ToolResolution>)
```

### ScriptedResolverStep

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scripted-resolver.ts).

```ts
export interface ScriptedResolverStep {
  /** Defaults to every message. A string matches the full message exactly. */
  match?: ScriptedResolverMatch
  /** Calls this step handles before it is exhausted. Defaults to 1. */
  times?: number
  /** Keep this step available for every matching call. Do not combine with times. */
  repeat?: boolean
  resolution?: ScriptedResolverResolution
  error?: Error | string
  /** Wait for the call's AbortSignal, then reject with a cancellation error. */
  waitForAbort?: boolean
}
```

### TestBridgeSnapshot

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/test-bridge.ts).

```ts
export interface TestBridgeSnapshot extends Omit<RegistrySnapshot, 'tools'> {
  tools: TestBridgeTool[]
}
```

### TestBridgeTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/test-bridge.ts).

```ts
export interface TestBridgeTool {
  name: string
  description: string
  inputSchema: RegisteredTool['tool']['inputSchema']
  outputSchema?: RegisteredTool['tool']['outputSchema']
  confirmation?: { reason: string }
  mode: RegisteredTool['mode']
  warnings: string[]
  available: boolean
  unavailableReason?: string
}
```

### WebMCPKitTestBridge

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/test-bridge.ts).

```ts
export interface WebMCPKitTestBridge {
  getRegistrySnapshot: () => TestBridgeSnapshot
  listTools: () => TestBridgeTool[]
  invokeTool: <TOutput = unknown>(
    invocation: ToolInvocation
  ) => Promise<ToolInvocationResult<TOutput>>
}
```

### WebMCPResolverEvalCase

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export type WebMCPResolverEvalCase = WebMCPResolverEvalCaseBase &
  (
    | {
        expectedToolName: string
        expectedOutcome?: never
      }
    | {
        expectedToolName?: never
        expectedOutcome: WebMCPResolverOutcome
      }
  )
```

### WebMCPResolverEvalCaseBase

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export interface WebMCPResolverEvalCaseBase {
  name: string
  message: string
  context?: ResolverContext
  expectedInput?: Record<string, unknown>
  expectedInputSubset?: Record<string, unknown>
  expectedSteps?: WebMCPResolverEvalStepExpectation[]
}
```

### WebMCPResolverEvalCaseSummary

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export interface WebMCPResolverEvalCaseSummary {
  name: string
  runs: number
  passes: number
  passRate: number
  passed: boolean
  averageDurationMs: number
  results: WebMCPResolverEvalResult[]
}
```

### WebMCPResolverEvalResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export interface WebMCPResolverEvalResult {
  name: string
  passed: boolean
  message: string
  durationMs: number
  resolution?: ToolResolution
  errors: string[]
}
```

### WebMCPResolverEvalStepExpectation

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export interface WebMCPResolverEvalStepExpectation {
  toolName: string
  inputSubset?: Record<string, unknown>
}
```

### WebMCPResolverEvalSuiteOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export interface WebMCPResolverEvalSuiteOptions {
  minimumPassRate?: number
  runsPerCase?: number
}
```

### WebMCPResolverEvalSuiteResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export interface WebMCPResolverEvalSuiteResult {
  resolverName: string
  passed: boolean
  minimumPassRate: number
  runsPerCase: number
  caseResults: WebMCPResolverEvalCaseSummary[]
}
```

### WebMCPResolverOutcome

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/evals.ts).

```ts
export type WebMCPResolverOutcome = 'needs_clarification' | 'no_tools_match'
```

### WebMCPScenario

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/scenario.ts).

```ts
export interface WebMCPScenario {
  name: string
  prompt: string
  /** Optional tools to register temporarily for this scenario; existing registered tools remain active. */
  tools?: readonly WebMCPTool[]
  /** Static or dynamic context passed to the scripted resolver on each step. */
  context?: ResolverContext | (() => ResolverContext | Promise<ResolverContext>)
  /** Scripted resolver steps executed via `createScriptedResolver`. */
  steps: readonly ScriptedResolverStep[]
  /** Optional confirmation handler for tools requiring approval; defaults to rejecting. */
  onConfirmation?: (request: ConfirmationRequest) => boolean | Promise<boolean>
  /** Maximum resolver iterations before stopping; defaults to `Math.max(steps.length + 2, 12)`. */
  maxSteps?: number
  /** Expected tool invocations in execution order. */
  expectedCalls?: readonly WebMCPScenarioExpectedCall[]
  /** Expected confirmation requests in order. */
  expectedApprovals?: readonly (string | WebMCPScenarioExpectedApproval)[]
  /** Expected final scenario outcome. */
  expectedOutcome?: WebMCPScenarioRunState['outcome']
  /** Optional final application-state assertion run after scenario execution. */
  verifyState?: (result: WebMCPScenarioRunState) => void | Promise<void>
}
```

### WebMCPScenarioApprovalRecord

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/scenario.ts).

```ts
export interface WebMCPScenarioApprovalRecord {
  toolName: string
  input: unknown
  reason: string
  approved: boolean
}
```

### WebMCPScenarioExpectedApproval

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/scenario.ts).

```ts
export interface WebMCPScenarioExpectedApproval {
  toolName: string
  approved?: boolean
  reason?: string
}
```

### WebMCPScenarioExpectedCall

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/scenario.ts).

```ts
export interface WebMCPScenarioExpectedCall {
  toolName: string
  inputSubset?: Record<string, unknown>
  status?: ToolInvocationResult['status']
  code?: ToolInvocationErrorCode
  stages?: Partial<ToolInvocationStages>
  confirmation?: 'requested' | 'approved' | 'denied' | 'none'
}
```

### WebMCPScenarioRecordedCall

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/scenario.ts).

```ts
export interface WebMCPScenarioRecordedCall {
  toolName: string
  input: Record<string, unknown>
  result: ToolInvocationResult
  confirmationRequested: boolean
  confirmationApproved?: boolean
}
```

### WebMCPScenarioResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/scenario.ts).

```ts
export interface WebMCPScenarioResult extends WebMCPScenarioRunState {
  name: string
  prompt: string
  passed: boolean
  errors: string[]
}
```

### WebMCPScenarioRunState

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/scenario.ts).

```ts
export interface WebMCPScenarioRunState {
  outcome: 'completed' | 'needs_clarification' | 'no_tools_match' | 'error' | 'limit_reached'
  calls: readonly WebMCPScenarioRecordedCall[]
  approvals: readonly WebMCPScenarioApprovalRecord[]
  finalResolution?: ToolResolution
  durationMs: number
}
```

### clearToolsForTest

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/registry.ts).

```ts
declare function clearToolsForTest(): void
```

### createScriptedResolver

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scripted-resolver.ts).

Builds a deterministic resolver for tests and local fixtures. Scripts are consumed in order.
The helper does not validate resolutions; the normal Pi or command-input path still does.

```ts
declare function createScriptedResolver(options?: ScriptedResolverOptions): ToolResolver
```

### getWebMCPRegistrySnapshot

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function getWebMCPRegistrySnapshot(page: WebMCPTestingPage): Promise<TestBridgeSnapshot>
```

### installWebMCPKitTestBridge

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/test-bridge.ts).

Installs the browser test bridge on the target window and returns an uninstall function.

```ts
declare function installWebMCPKitTestBridge(target?: Window): () => void
```

### invokeWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function invokeWebMCPTool<TOutput = unknown>(
  page: WebMCPTestingPage,
  invocation: ToolInvocation
): Promise<ToolInvocationResult<TOutput>>
```

### listWebMCPTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function listWebMCPTools(page: WebMCPTestingPage): Promise<TestBridgeTool[]>
```

### runWebMCPResolverEvalCase

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/evals.ts).

```ts
declare function runWebMCPResolverEvalCase(
  resolver: ToolResolver,
  tools: readonly WebMCPTool[],
  testCase: WebMCPResolverEvalCase
): Promise<WebMCPResolverEvalResult>
```

### runWebMCPResolverEvalSuite

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/evals.ts).

```ts
declare function runWebMCPResolverEvalSuite(
  resolver: ToolResolver,
  tools: readonly WebMCPTool[],
  testCases: readonly WebMCPResolverEvalCase[],
  options?: WebMCPResolverEvalSuiteOptions
): Promise<WebMCPResolverEvalSuiteResult>
```

### runWebMCPResolverEvals

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/evals.ts).

```ts
declare function runWebMCPResolverEvals(
  resolver: ToolResolver,
  tools: readonly WebMCPTool[],
  testCases: readonly WebMCPResolverEvalCase[]
): Promise<WebMCPResolverEvalResult[]>
```

### runWebMCPScenario

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/scenario.ts).

Runs an end-to-end scripted tool scenario against registered tools and verifies assertions.

```ts
declare function runWebMCPScenario(scenario: WebMCPScenario): Promise<WebMCPScenarioResult>
```

### waitForWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function waitForWebMCPTool(
  page: WebMCPTestingPage,
  toolName: string
): Promise<TestBridgeTool>
```

## @vampaz/webmcp-kit/testing/playwright

### NativeAgentEvaluation

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/native-agent.ts).

```ts
export interface NativeAgentEvaluation {
  outcome:
    | 'replied'
    | 'tool_error'
    | 'limit_reached'
    | 'needs_clarification'
    | 'no_tools_match'
    | 'resolver_error'
  reply?: string
  steps: NativeAgentStep[]
  toolCalls: number
  repeatedCalls: number
  catalogBytes: number
  resultBytes: number
  resolverInputBytes: number
  resolverErrors: string[]
}
```

### NativeAgentOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/native-agent.ts).

```ts
export interface NativeAgentOptions {
  resolver: ToolResolver
  message: string
  maxToolCalls?: number
}
```

### NativeAgentStep

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/native-agent.ts).

```ts
export interface NativeAgentStep {
  toolName: string
  input: Record<string, unknown>
  result: unknown
}
```

### NativeAgentTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/interfaces/native-agent.ts).

```ts
export interface NativeAgentTool {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations?: ToolAnnotations
  outputSchema?: JsonSchema
}
```

### WebMCPTestingPage

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
export interface WebMCPTestingPage {
  evaluate<TResult>(pageFunction: () => TResult | Promise<TResult>): Promise<TResult>
  evaluate<TArg, TResult>(
    pageFunction: (arg: TArg) => TResult | Promise<TResult>,
    arg: TArg
  ): Promise<TResult>
  waitForFunction<TArg>(
    pageFunction: (arg: TArg) => unknown,
    arg: TArg
  ): Promise<{
    jsonValue(): Promise<unknown>
  }>
}
```

### getWebMCPRegistrySnapshot

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function getWebMCPRegistrySnapshot(page: WebMCPTestingPage): Promise<TestBridgeSnapshot>
```

### invokeWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function invokeWebMCPTool<TOutput = unknown>(
  page: WebMCPTestingPage,
  invocation: ToolInvocation
): Promise<ToolInvocationResult<TOutput>>
```

### listWebMCPTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function listWebMCPTools(page: WebMCPTestingPage): Promise<TestBridgeTool[]>
```

### runNativeWebMCPAgent

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/native-agent.ts).

Runs through browser discovery and execution only, without the Kit bridge or private page context.

```ts
declare function runNativeWebMCPAgent(
  page: WebMCPTestingPage,
  options: NativeAgentOptions
): Promise<NativeAgentEvaluation>
```

### waitForWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/testing/src/playwright.ts).

```ts
declare function waitForWebMCPTool(
  page: WebMCPTestingPage,
  toolName: string
): Promise<TestBridgeTool>
```

## @vampaz/webmcp-kit/vue

### UseWebMCPToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/vue/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolOptions {
  when?: MaybeRefOrGetter<boolean>
}
```

### UseWebMCPToolResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/vue/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolResult<TInput = Record<string, unknown>, TOutput = unknown> {
  unregister: () => void
  getRegistration: () => RegisteredTool<TInput, TOutput> | undefined
}
```

### UseWebMCPToolsResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/vue/src/interfaces/webmcp-tool.ts).

```ts
export interface UseWebMCPToolsResult {
  unregister: () => void
  getRegistrations: () => RegisteredTool[]
}
```

### useWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/vue/src/index.ts).

Registers one tool for the component lifetime and returns a handle with unregister and getRegistration.

```ts
declare function useWebMCPTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: WebMCPTool<TInput, TOutput>,
  options?: UseWebMCPToolOptions
): UseWebMCPToolResult<TInput, TOutput>
```

### useWebMCPTools

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/vue/src/index.ts).

Registers the tools as one atomic set for the current component or effect scope.

```ts
declare function useWebMCPTools(
  tools: readonly WebMCPTool[],
  options?: UseWebMCPToolOptions
): UseWebMCPToolsResult
```

### useWebMCPToolsList

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/vue/src/index.ts).

Returns a shallow ref of currently registered tools, updated on registry changes.

```ts
declare function useWebMCPToolsList(): Readonly<ShallowRef<readonly RegisteredTool[]>>
```

## @vampaz/webmcp-kit/zod

### DefineZodToolOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/zod/src/interfaces/zod-tool.ts).

```ts
export interface DefineZodToolOptions<TSchema extends z.ZodType, TOutput = unknown> {
  name: string
  description: string
  schema: TSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
  confirmation?: ToolConfirmation
  /** Raw input examples, as resolvers send them before Zod parsing. */
  examples?: Array<z.input<TSchema>>
  scope?: () => ToolScopeResult
  guard?: (input: z.infer<TSchema>) => boolean | string | Promise<boolean | string>
  execute: (input: z.infer<TSchema>, context: ToolContext) => Promise<TOutput> | TOutput
}
```

### ZodWebMCPTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/zod/src/interfaces/zod-tool.ts).

```ts
export type ZodWebMCPTool<TSchema extends z.ZodType, TOutput = unknown> = WebMCPTool<
  z.infer<TSchema>,
  TOutput
>
```

### defineZodTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/zod/src/index.ts).

Defines a tool from a Zod schema, converting it to JSON Schema for WebMCP.

```ts
declare function defineZodTool<TSchema extends z.ZodType, TOutput = unknown>(
  options: DefineZodToolOptions<TSchema, TOutput>
): ZodWebMCPTool<TSchema, TOutput>
```

## @vampaz/webmcp-kit/pi

### PiActivity

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export type PiActivity =
  | { kind: 'resolving' }
  | { kind: 'compacting' }
  | { kind: 'tool'; toolName: string; phase: 'approval' | 'running' }
```

### PiController

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiController {
  getSnapshot(): PiSnapshot
  subscribe(listener: (snapshot: PiSnapshot) => void): () => void
  send(text: string): Promise<PiTurnOutcome>
  stop(): Promise<void>
  clear(): Promise<void>
  /** Reloads saved history, for example after another tab finished a turn. */
  refresh(): Promise<void>
  /** Replaces the active resolver between turns without closing conversation storage. */
  setResolver?(resolver: ToolResolver): void
  destroy(): Promise<void>
}
```

### PiConversationOwner

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/conversations.ts).

```ts
export type PiConversationOwner = Pick<PiSession, 'namespace' | 'ownerId'>
```

### PiDiagnostics

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiDiagnostics {
  contextBytes: number
  requestBytes?: number
  warnings: readonly ResolverContextDiagnostic[]
}
```

### PiError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiError {
  code: PiErrorCode
  message: string
  /** Narrows codes such as `limit_reached` and `storage_failed` to a specific remedy. */
  reason?: PiErrorReason
  /** True when an application action was invoked during the failed turn and may have run. */
  actionMayHaveRun?: boolean
}
```

### PiErrorCode

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export type PiErrorCode =
  | 'unsupported'
  | 'configuration'
  | 'storage_failed'
  | 'provider_failed'
  | 'stale_document'
  | 'action_denied'
  | 'tool_failed'
  | 'limit_reached'
  | 'conversation_busy'
```

### PiErrorReason

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export type PiErrorReason =
  | 'tool_calls'
  | 'no_progress'
  | 'request_bytes'
  | 'history_bytes'
  | 'tool_result_bytes'
  | 'storage_quota'
  | 'context_overflow'
  | 'timeout'
```

### PiFailure

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/errors.ts).

```ts
declare class PiFailure extends Error {
  readonly reason?: PiErrorReason
  readonly actionMayHaveRun?: boolean
  readonly code: PiErrorCode
  constructor(
    code: PiErrorCode,
    message: string,
    details?: { reason?: PiErrorReason; actionMayHaveRun?: boolean }
  )
}
```

### PiHarnessOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiHarnessOptions {
  session: PiSession
  resolver: ToolResolver
  context?: () => ResolverContext | Promise<ResolverContext>
  host?: PiToolHost
  /** Allow Pi to combine read-only tools in a program. Defaults to true. */
  codeMode?: boolean
  /** Persistence backend: `'indexeddb'` (default) or ephemeral `'memory'`. */
  storage?: PiStorageMode
  limits?: PiLimits
  /** Called when pending application approval UI must close. */
  onCancel?: () => void
}
```

### PiHistoryUsage

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiHistoryUsage {
  historyBytes: number
  maxHistoryBytes: number
}
```

### PiLimits

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/session.ts).

```ts
export interface PiLimits {
  /** 1–50; default 12. */
  maxToolCalls?: number
  /** UTF-8 bytes in the durable commit log; default 8 MiB. */
  maxHistoryBytes?: number
  /** UTF-8 bytes per resolver request; default four bytes per model context token, or 128 KiB if unknown. */
  maxRequestBytes?: number
  /** Milliseconds per resolver request; 1,000–600,000, default 120,000. */
  requestTimeoutMs?: number
  /** Override the resolver's actual context window; unknown capacity does not trigger proactive summaries. */
  contextTokens?: number
  /** Characters per user message; 1–100,000, default 16,000. */
  maxMessageChars?: number
}
```

### PiMessage

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiMessage {
  id: string
  role: 'user' | 'assistant' | 'tool'
  text: string
  toolName?: string
  failed?: boolean
  /** Tool messages: the validated input the model chose. */
  input?: Record<string, unknown>
  /** Tool messages: `unknown` when an interruption hid whether the action ran. */
  status?: PiToolStatus
  /** Tool messages: stable invocation outcome code, including `confirmation_denied`. */
  code?: ToolInvocationErrorCode
  /** Tool messages: application output, or a structured failure when partial-result details exist. */
  output?: unknown
  /** True when the tool output originated from an untrusted content source. */
  untrusted?: boolean
  /** Execution metrics for Code Mode (`pi_execute`) tool calls. */
  programSummary?: PiReadProgramSummary
}
```

### PiReadProgramSummary

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export interface PiReadProgramSummary {
  programId: string
  nestedReads: number
  processedRecords: number
  intermediateBytes: number
  resultBytes: number
  durationMs: number
  blockedMutations: number
}
```

### PiRuntimeOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiRuntimeOptions {
  session: PiSession
  resolver: ToolResolver
  host: PiToolHost
  /** Allow Pi to combine read-only tools in a program. Defaults to true. */
  codeMode?: boolean
  /** Persistence backend: `'indexeddb'` (default) or ephemeral `'memory'`. */
  storage?: PiStorageMode
  limits?: PiLimits
}
```

### PiSession

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/session.ts).

```ts
export interface PiSession {
  namespace: string
  ownerId: string
  conversationId: string
}
```

### PiSnapshot

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiSnapshot {
  state: PiState
  messages: readonly PiMessage[]
  error?: PiError
  /** What a running turn is doing now; absent outside `running` and `stopping`. */
  activity?: PiActivity
  /** Durable log size, so a UI can warn before the history limit. */
  usage?: PiHistoryUsage
  /** Context-efficiency metrics and diagnostics from the active or latest turn. */
  diagnostics?: PiDiagnostics
}
```

### PiState

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export type PiState =
  | 'loading'
  | 'idle'
  | 'running'
  | 'stopping'
  | 'interrupted'
  | 'error'
  | 'closed'
```

### PiStorageMode

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export type PiStorageMode = 'indexeddb' | 'memory'
```

### PiToolCatalog

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export interface PiToolCatalog {
  revision: string
  tools: PiToolDescription[]
}
```

### PiToolDescription

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export interface PiToolDescription {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
}
```

### PiToolHost

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export interface PiToolHost {
  discover(signal: AbortSignal): Promise<PiToolCatalog>
  context(signal: AbortSignal): Promise<ResolverContext>
  invoke(
    call: {
      name: string
      input: Record<string, unknown>
      revision: string
      /** Adds approval for this call after untrusted content entered the turn or for consequential tools. */
      requireApproval?: boolean
      /** Optional approval reason override when `requireApproval` is set. */
      approvalReason?: string
      /** Optional parent invocation ID (e.g. a Code Mode program) for trace grouping. */
      parentInvocationId?: string
    },
    signal: AbortSignal,
    /** Optional progress for UI activity; hosts without approval phases may ignore it. */
    progress?: (phase: PiToolPhase) => void
  ): Promise<ToolInvocationResult>
}
```

### PiToolPhase

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export type PiToolPhase = 'approval' | 'running'
```

### PiToolStatus

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export type PiToolStatus = 'success' | 'error' | 'blocked' | 'unavailable' | 'unknown'
```

### PiTurnOutcome

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/controller.ts).

```ts
export interface PiTurnOutcome {
  status: 'completed' | 'interrupted' | 'error'
  error?: PiError
}
```

### RegistryToolHostOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export interface RegistryToolHostOptions {
  /** Limits discovery and invocation to tools intended for this agent. */
  include?(tool: WebMCPTool): boolean
}
```

### RunPiReadProgramOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export interface RunPiReadProgramOptions {
  host?: PiToolHost
  /** Limits discovery and invocation when using the default registry tool host. */
  include?: RegistryToolHostOptions['include']
  signal?: AbortSignal
  parentInvocationId?: string
}
```

### RunPiReadProgramResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/interfaces/host.ts).

```ts
export interface RunPiReadProgramResult {
  result: ToolInvocationResult
  summary: PiReadProgramSummary
}
```

### createPiHarness

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/connection.ts).

Creates a persistent Pi controller for a session and resolver. Requires a secure browser context, IndexedDB, and Web Locks.

```ts
declare function createPiHarness(options: PiHarnessOptions): Promise<PiController>
```

### createPiRuntime

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/runtime.ts).

Creates a Pi controller in the current browser context with an explicit tool host.

```ts
declare function createPiRuntime(options: PiRuntimeOptions): Promise<PiController>
```

### createRegistryToolHost

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/tool-host.ts).

Creates the default Pi tool host backed by the page's tool registry.

```ts
declare function createRegistryToolHost(
  context?: () => ResolverContext | Promise<ResolverContext>,
  options?: RegistryToolHostOptions
): PiToolHost
```

### deletePiConversations

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/conversations.ts).

Deletes every stored conversation for one account partition. Destroy that account's controllers
first; a conversation with an active operation is left in place and reported as busy.

```ts
declare function deletePiConversations(owner: PiConversationOwner): Promise<void>
```

### isPiError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/errors.ts).

```ts
declare function isPiError(value: unknown): value is PiError
```

### listPiConversations

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/conversations.ts).

Lists stored conversation IDs for one account partition, for example before sign-out.

```ts
declare function listPiConversations(owner: PiConversationOwner): Promise<string[]>
```

### runPiReadProgram

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/pi/src/index.ts).

Runs a read-only Pi Code Mode program deterministically without a language model.

```ts
declare function runPiReadProgram(
  code: string,
  options?: RunPiReadProgramOptions
): Promise<RunPiReadProgramResult>
```

## @vampaz/webmcp-kit/chat

### WebMCPChatApprovalRequest

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/chat.ts).

```ts
export interface WebMCPChatApprovalRequest {
  toolName: string
  input: unknown
  reason: string
  signal?: AbortSignal
}
```

### WebMCPChatElement

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/chat.ts).

```ts
export interface WebMCPChatElement extends HTMLElement {
  configure(options: WebMCPChatOptions): void
  get controller(): PiController | undefined
  set controller(controller: PiController | undefined)
  get notice(): string | undefined
  set notice(notice: string | undefined)
  open(): void
  close(): void
  toggle(): void
  focusComposer(): void
  setDraft(text: string): void
  /** Opens the settings view. No effect without `settings`. */
  openSettings(): void
  /** Opens the composer model picker. No effect without `settings`. */
  openModelPicker(): void
  /** Shows an approval card and resolves with the user's decision. Application-owned. */
  requestApproval(request: WebMCPChatApprovalRequest): Promise<boolean>
}
```

### WebMCPChatLabels

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/chat.ts).

```ts
export interface WebMCPChatLabels {
  user: string
  newChat: string
  settings: string
  closeSettings: string
  /** @deprecated Unused; settings show labeled controls without an introduction. */
  settingsIntro: string
  /** @deprecated Unused; models are chosen from the composer model picker. */
  conversationModel: string
  /** @deprecated Unused; models are chosen from the composer model picker. */
  provider: string
  /** Accessible name of the model list. */
  model: string
  confirmations: string
  confirmationsHint: string
  send: string
  stop: string
  message: string
  conversation: string
  working: string
  thinking: string
  compacting: string
  hint: string
  jumpToLatest: string
  newMessages: string
  closeChat: string
  moveChat: string
  resizeChat: string
  moveInstructions: string
  resizeInstructions: string
  editLastMessage: string
  /** @deprecated Unused; New chat starts immediately without confirmation. */
  confirmClear: string
  /** @deprecated Unused; New chat starts immediately without confirmation. */
  confirmClearAction: string
  /** @deprecated Unused; New chat starts immediately without confirmation. */
  cancel: string
  tool: string
  approvalTitle: string
  approve: string
  deny: string
  toolInput: string
  toolOutput: string
  toolResult: string
  responseFailedDetails: string
  responseFailedExplanation: string
  /** Copy button under assistant replies. */
  copyReply: string
  copied: string
  copyFailed: string
  /** Visible outcome beside a failed tool call. */
  toolStatusFailed: string
  /** Visible outcome beside a declined tool call. */
  toolStatusDeclined: string
  /** Visible outcome beside a tool call whose result is unknown. */
  toolStatusUnknown: string
  /** Resends the last user message after a failed turn. */
  retry: string
  searchModels: string
  noModelsMatch: string
  status: WebMCPChatStatusLabels
  openChat(title: string): string
  openChatUnread(title: string): string
  /** Heading of a block of consecutive tool calls. */
  toolsUsed(count: number): string
  /** Accessible name of the composer model button; must contain the visible model label. */
  chooseModel(model: string): string
  characterCount(count: number, max: number): string
  tooLong(count: number, max: number): string
  toolFailed(name: string): string
  toolDeclined(name: string): string
  toolUnknown(name: string): string
  runningTool(name: string): string
  awaitingApproval(name: string): string
  responseFailed(assistantLabel: string): string
}
```

### WebMCPChatModelOption

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/settings.ts).

```ts
export interface WebMCPChatModelOption {
  model: string
  label: string
  /** Secondary line in the model picker, such as the context size. */
  detail?: string
  /** Short tag beside the option, such as `Experimental`. */
  badge?: string
}
```

### WebMCPChatOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/chat.ts).

```ts
export interface WebMCPChatOptions {
  controller?: PiController
  mode?: 'inline' | 'popup'
  /** Popup launcher side in the inline direction; defaults to `end`. */
  placement?: 'end' | 'start'
  /** Defaults to `light`; `auto` follows the user's color scheme. */
  theme?: 'auto' | 'light' | 'dark'
  title?: string
  assistantLabel?: string
  placeholder?: string
  emptyState?: string
  /** Optional status or progress banner displayed inside the chat panel (e.g. model download progress). */
  notice?: string
  suggestedPrompts?: readonly string[]
  /** Defaults to `draft`; `send` submits a suggestion as soon as it is clicked. */
  suggestionAction?: 'draft' | 'send'
  /** Opt-in localStorage key suffix for popup open state, launcher position and panel size. */
  persistKey?: string
  /** Display name for a tool in rows and activity text. */
  toolLabel?: (toolName: string) => string
  /** Defaults to `full`; `hidden` removes the argument preview and row expansion. */
  toolDetails?: 'full' | 'hidden'
  disabled?: boolean
  /** Optional provider, model and approval controls. The application owns their behavior. */
  settings?: WebMCPChatSettings
  labels?: Partial<WebMCPChatLabels>
  /** Locale for number formatting in the default labels. */
  locale?: string
  /** Characters per message; defaults to 16,000. */
  maxMessageLength?: number
  /**
   * Renders a user or assistant message body into `target` when its text changes.
   * Return `true` to skip the default plain-text rendering.
   * Message text is untrusted user and model output: sanitize anything inserted as HTML.
   */
  renderMessage?: (message: PiMessage, target: HTMLElement) => boolean | void
}
```

### WebMCPChatProvider

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/settings.ts).

```ts
export interface WebMCPChatProvider {
  id: string
  label: string
  /** Short note beside the provider heading in the model picker. */
  description?: string
  /** Secondary line for a provider offered without models. */
  detail?: string
  /** Short tag for a provider offered without models. */
  badge?: string
  icon?: WebMCPChatProviderIcon
  /** Shows a loading indicator for this provider group instead of a selectable option when `models` is empty. */
  loading?: boolean
  /** Message rendered inside this provider group when `models` is empty and `showGroupWhenEmpty` or `loading` is set. */
  emptyLabel?: string
  /** Keeps the provider group visible with its empty state instead of collapsing to a single provider option. */
  showGroupWhenEmpty?: boolean
  models: readonly WebMCPChatModelOption[]
}
```

### WebMCPChatProviderIcon

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/settings.ts).

```ts
export type WebMCPChatProviderIcon = 'cloud' | 'route' | 'server' | 'chip'
```

### WebMCPChatSettings

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/settings.ts).

```ts
export interface WebMCPChatSettings {
  providers: readonly WebMCPChatProvider[]
  providerId: string
  model?: string
  detail?: string
  error?: string
  /** Disable changes while the application is switching providers or running a turn. */
  disabled?: boolean
  /** Called when the user opens the composer model picker. */
  onModelPickerOpen?: () => void
  /**
   * Called when the user picks a model. `model` is absent for a provider offered without models.
   */
  onChange(providerId: string, model?: string): void
  /** Omit when the application does not offer an approval preference. */
  confirmations?: {
    enabled: boolean
    onChange(enabled: boolean): void
  }
}
```

### WebMCPChatStatusLabels

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/interfaces/chat.ts).

```ts
export interface WebMCPChatStatusLabels {
  loading: string
  interrupted: string
  error: string
  providerFailed: string
  declined: string
  historyNearlyFull: string
  closed: string
  lastFailed: string
  newChatStarted: string
  startingNewChat: string
}
```

### defineWebMCPChat

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/chat.ts).

Registers the <webmcp-chat> custom element once. Call it in browser code.

```ts
declare function defineWebMCPChat(): void
```

## @vampaz/webmcp-kit/chat/markdown

### renderMarkdown

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/chat/src/markdown.ts).

Safe, dependency-free Markdown for `renderMessage`. Inserts DOM nodes and text only.

```ts
declare function renderMarkdown(text: string, target: HTMLElement): void
```

## @vampaz/webmcp-kit/assistant

### DialogApproval

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/assistant/src/interfaces/assistant.ts).

```ts
export interface DialogApproval {
  confirm(request: ConfirmationRequest): Promise<boolean>
  cancel(): void
}
```

### MountAssistantOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/assistant/src/interfaces/assistant.ts).

```ts
export interface MountAssistantOptions {
  container?: HTMLElement
  element?: WebMCPChatElement
  session: PiSession
  resolver: ToolResolver
  context?: () => ResolverContext | Promise<ResolverContext>
  /** Allow Pi to combine read-only tools in a program. Defaults to true. */
  codeMode?: boolean
  limits?: PiLimits
  onCancel?: () => void
  /** Render assistant replies as safe Markdown using `@vampaz/webmcp-kit/chat/markdown`. */
  markdown?: boolean
  /** Chat options except the controller, which the assistant creates. */
  chat?: Omit<WebMCPChatOptions, 'controller'>
}
```

### MountedAssistant

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/assistant/src/interfaces/assistant.ts).

```ts
export interface MountedAssistant {
  /** Resolves after mounting or a late teardown; rejects after cleanup if initialization fails. */
  ready: Promise<void>
  /**
   * Removes the element and destroys the controller. Waits for pending initialization and
   * any late controller cleanup. Repeated calls return the same promise; cleanup failure rejects it.
   */
  destroy(): Promise<void>
  /** Updates the resolver used by the assistant controller. */
  setResolver(resolver: ToolResolver): void
  /** Reconfigures the mounted chat element options while keeping the assistant controller. */
  configureChat(options: Partial<Omit<WebMCPChatOptions, 'controller'>>): void
  readonly element: WebMCPChatElement | undefined
  readonly controller: PiController | undefined
}
```

### createDialogApproval

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/assistant/src/dialog-approval.ts).

Builds the approval callback for the dialog markup in the integration guide.
The dialog needs `[data-approval-text]` and a method="dialog" form whose buttons
use value="deny" and value="approve".

```ts
declare function createDialogApproval(dialog: HTMLDialogElement): DialogApproval
```

### mountAssistant

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/assistant/src/mount.ts).

Creates the Pi harness and chat element for an application that owns its tools and resolver.
The returned controller and element are undefined until `ready` resolves.

```ts
declare function mountAssistant(options: MountAssistantOptions): MountedAssistant
```

## @vampaz/webmcp-kit/server

### ResolverAuthorize

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
export type ResolverAuthorize = (
  request: Request,
  payload: ResolverEndpointRequest
) => boolean | Response | Promise<boolean | Response>
```

### ResolverEndpointRequest

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

Request body sent by `createResolver({ auth: { mode: 'server' } })`.

```ts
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
```

### ResolverEndpointTool

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

Tool fields in the existing browser-to-server resolver wire format.

```ts
export interface ResolverEndpointTool {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
}
```

### ResolverHandler

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

Web-standard resolver endpoint handler.

```ts
export type ResolverHandler = (request: Request) => Promise<Response>
```

### ResolverHandlerOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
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
```

### ResolverHandlerResult

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
export type ResolverHandlerResult = ToolResolution | ResolverResponseError
```

### ResolverProviderSettings

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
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
```

### ResolverReasoningEffort

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
export type ResolverReasoningEffort = 'none' | 'low' | 'medium' | 'high'
```

### ResolverResponseError

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
export interface ResolverResponseError {
  error: string
}
```

### ResolverResponseFormat

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
export type ResolverResponseFormat = 'json_object' | 'json_schema' | 'text'
```

### ResolverRetryInfo

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
export interface ResolverRetryInfo {
  attempt: number
  reason: 'response_format_fallback'
  status: number
  model: string
  provider: ServerResolverProvider
  fromResponseFormat: ResolverResponseFormat
  toResponseFormat: ResolverResponseFormat
}
```

### ResolverUsageInfo

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

```ts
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
```

### ServerResolverProvider

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/interfaces/handler.ts).

Providers that the server handler can forward to an OpenAI-compatible endpoint.

```ts
export type ServerResolverProvider = 'openai' | 'openrouter' | 'openai-compatible'
```

### createResolverHandler

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/server/src/handler.ts).

Creates a web-standard resolver endpoint for `createResolver({ auth: { mode: 'server' } })`.
The application owns the upstream URL, key, provider, model allowlist, and authorization.

```ts
declare function createResolverHandler(options: ResolverHandlerOptions): ResolverHandler
```

## @vampaz/webmcp-kit/command-input

### InitWebMCPOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/init.ts).

```ts
export interface InitWebMCPOptions {
  buttonLabel?: string
  confirmationHandler?: ConfirmationHandler
  context?: ResolverContext | (() => ResolverContext)
  /** Shows the floating panel launcher. Default `true` for an element created by `initWebMCP()`. */
  launcher?: boolean
  placeholder?: string
  resolver?: ToolResolver
  target?: string | WebMCPCommandInputElement
  tools?: readonly WebMCPTool[]
}
```

### WebMCPCommandErrorEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandErrorEventDetail {
  error: string
  message: string
}
```

### WebMCPCommandInputConfigureOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export type WebMCPCommandInputConfigureOptions = {
  buttonLabel?: string
  context?: ResolverContext | (() => ResolverContext)
  disabled?: boolean
  floating?: boolean
  initialModel?: string
  initialResolverOptionId?: string
  /** Visible label and accessible name of the command field. Default `Command`. */
  label?: string
  /** Replaces the custom visible strings; omitted keys use the defaults. */
  labels?: Partial<WebMCPCommandInputLabels>
  /** Shows a launcher button that toggles the floating panel. */
  launcher?: boolean
  placeholder?: string
  settingsOpen?: boolean
} & (
  | { resolver?: ToolResolver; resolverOptions?: never }
  | { resolver?: never; resolverOptions?: WebMCPCommandInputResolverOption[] }
)
```

### WebMCPCommandInputElement

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandInputElement extends HTMLElement {
  buttonLabel?: string
  context?: ResolverContext | (() => ResolverContext)
  disabled: boolean
  floating: boolean
  label: string
  get labels(): WebMCPCommandInputLabels
  set labels(value: Partial<WebMCPCommandInputLabels> | undefined)
  launcher: boolean
  panelOpen: boolean
  placeholder: string
  resolver?: ToolResolver
  resolverOptions?: WebMCPCommandInputResolverOption[]
  closePanel(): void
  configure(options: WebMCPCommandInputConfigureOptions): void
  openPanel(): void
  /**
   * Failure results use `code: 'cancelled'` after Stop, Escape, or an aborted signal, and
   * `code: 'resolver_failed'` when creating the resolver or resolving the command fails.
   */
  run(
    message?: string,
    options?: WebMCPCommandInputRunOptions
  ): Promise<ToolInvocationResult | undefined>
  togglePanel(): void
}
```

### WebMCPCommandInputLabels

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

Visible text used by `<webmcp-command-input>`. Every key has an English default.

```ts
export interface WebMCPCommandInputLabels {
  /** Accessible name of the command form. Default `WebMCP command input`. */
  form: string
  /** Idle text of the submit button. `buttonLabel` overrides it. Default `Run`. */
  run: string
  /** Text of the button while a command runs. Default `Stop`. */
  stop: string
  /** Text of the floating panel launcher. Default `Commands`. */
  launcher: string
  /** Summary of the resolver options disclosure. Default `Options`. */
  options: string
  /** Label of the provider select. Default `Provider`. */
  provider: string
  /** Label of the model select. Default `Model`. */
  model: string
  /** Summary of the slotted diagnostics disclosure. Default `Developer diagnostics`. */
  diagnostics: string
  /** Status before the resolver reports its own detail. Default `Resolver is waiting for a command.` */
  idle: string
  /** Status while the resolver is prepared. Default `Preparing...`. */
  preparing: string
  /** Status while the resolver selects a tool. Default `Resolving...`. */
  resolving: string
  /** Status while a tool runs; `{tool}` is replaced with the tool name. Default `Running {tool}.` */
  executing: string
  /** Status after the user or a signal stops a command. Default `Command was cancelled.` */
  cancelled: string
}
```

### WebMCPCommandInputPhase

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export type WebMCPCommandInputPhase =
  | 'idle'
  | 'preparing'
  | 'resolving'
  | 'executing'
  | 'completed'
  | 'failed'
```

### WebMCPCommandInputResolverCreateOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandInputResolverCreateOptions {
  model?: string
  modelOption?: WebMCPCommandInputResolverModelOption
}
```

### WebMCPCommandInputResolverModelOption

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandInputResolverModelOption {
  label: string
  model: string
}
```

### WebMCPCommandInputResolverOption

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandInputResolverOption {
  createResolver: (
    options?: WebMCPCommandInputResolverCreateOptions
  ) => Promise<ToolResolver> | ToolResolver
  id: string
  label: string
  modelOptions?: WebMCPCommandInputResolverModelOption[]
}
```

### WebMCPCommandPanelToggleEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandPanelToggleEventDetail {
  open: boolean
}
```

### WebMCPCommandResolutionEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandResolutionEventDetail {
  message: string
  resolution: ToolResolution
  resolver: ToolResolver
}
```

### WebMCPCommandResolverEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandResolverEventDetail {
  resolver: ToolResolver
}
```

### WebMCPCommandResultEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandResultEventDetail {
  message: string
  resolution: ToolResolution
  result: ToolInvocationResult
}
```

### WebMCPCommandStepEventDetail

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandStepEventDetail {
  message: string
  phase: 'started' | 'completed'
  resolution: ToolResolution
  result?: ToolInvocationResult
  step: ToolResolutionStep
  stepCount: number
  stepIndex: number
}
```

### WebMCPInitHandle

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/init.ts).

```ts
export interface WebMCPInitHandle {
  element: WebMCPCommandInputElement
  resolver?: ToolResolver
  registrations: RegisteredTool[]
  destroy: () => void
}
```

### defineWebMCPCommandInput

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/command-input.ts).

Registers the <webmcp-command-input> custom element once.

```ts
declare function defineWebMCPCommandInput(tagName?: string): CommandInputConstructor
```

### initWebMCP

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/init.ts).

Initializes a command input, registers optional tools, and returns a teardown handle.

```ts
declare function initWebMCP(options?: InitWebMCPOptions): WebMCPInitHandle
```

## @vampaz/webmcp-kit/hosted

### HostedOpenAIResolverOptionConfig

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/hosted-openai-resolver.ts).

```ts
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
```

### HostedOpenAIResolverOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/hosted-openai-resolver.ts).

```ts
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
```

### createHostedOpenAIResolver

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/hosted-openai-resolver.ts).

```ts
declare function createHostedOpenAIResolver(rawOptions: HostedOpenAIResolverOptions): ToolResolver
```

### createHostedOpenAIResolverOption

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/hosted-openai-resolver.ts).

```ts
declare function createHostedOpenAIResolverOption(
  config: HostedOpenAIResolverOptionConfig
): WebMCPCommandInputResolverOption
```

## Supporting types

These types are referenced by exported contracts. Use the owning public type to access them; do not import internal source paths.

### UnknownToRecord

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type UnknownToRecord<T> = [unknown] extends [T] ? Record<string, unknown> : T
```

### InferJsonSchemaType

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type InferJsonSchemaType<S> = S extends { const: infer C }
  ? C
  : S extends { enum: readonly (infer E)[] }
    ? E
    : S extends { anyOf: readonly (infer A)[] }
      ? InferJsonSchemaType<A>
      : S extends { oneOf: readonly (infer O)[] }
        ? InferJsonSchemaType<O>
        : S extends { type: infer T }
          ? T extends readonly string[]
            ? InferNamedType<T[number], S>
            : InferNamedType<T, S>
          : unknown
```

### CatalogRegistration

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/adapters/catalog.ts).

```ts
interface CatalogRegistration {
  tool: {
    name: string
    description: string
    inputSchema: JsonSchema
    outputSchema?: JsonSchema
    confirmation?: ToolConfirmation
    examples?: unknown[]
    scope?: () => ToolScopeResult
  }
  mode: RegisteredTool['mode']
  warnings: string[]
}
```

### Listener

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/events.ts).

```ts
type Listener = (event: WebMCPKitEvent) => void
```

### WebMCPCommandInputRunOptions

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/command-input.ts).

```ts
export interface WebMCPCommandInputRunOptions {
  signal?: AbortSignal
}
```

### CommandInputConstructor

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/command-input.ts).

```ts
type CommandInputConstructor = CustomElementConstructor & {
  observedAttributes: string[]
}
```

### InferNamedType

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type InferNamedType<T, S> = T extends 'string'
  ? string
  : T extends 'number' | 'integer'
    ? number
    : T extends 'boolean'
      ? boolean
      : T extends 'null'
        ? null
        : T extends 'array'
          ? InferArrayType<S>
          : T extends 'object'
            ? InferObjectType<S>
            : unknown
```

### InferArrayType

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type InferArrayType<S> = S extends { items: infer I } ? InferJsonSchemaType<I>[] : unknown[]
```

### InferObjectType

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type InferObjectType<S> = S extends { properties: infer P }
  ? Simplify<
      { [K in RequiredPropertyKeys<S, P>]: InferJsonSchemaType<P[K]> } & {
        [K in OptionalPropertyKeys<S, P>]?: InferJsonSchemaType<P[K]>
      }
    >
  : Record<string, unknown>
```

### Simplify

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type Simplify<T> = { [K in keyof T]: T[K] } & {}
```

### RequiredPropertyKeys

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type RequiredPropertyKeys<S, P> = S extends { required: readonly (infer R)[] }
  ? Extract<keyof P, R>
  : never
```

### OptionalPropertyKeys

[Source in the repository](https://github.com/vampaz/web-mcp/blob/master/packages/core/src/interfaces/schema-inference.ts).

```ts
type OptionalPropertyKeys<S, P> = Exclude<keyof P, RequiredPropertyKeys<S, P>>
```
