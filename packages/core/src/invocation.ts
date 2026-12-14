import { getToolAvailability } from './availability'
import { emitWebMCPKitEvent } from './events'
import { requestToolConfirmation } from './confirmation'
import type {
  ConfirmationEventDetail,
  ToolContext,
  ToolInvocationErrorCode,
  ToolInvocationResult,
  ToolInvocationStages,
  WebMCPTool
} from './interfaces/tool'
import { formatJsonValueValidationError, validateJsonValue } from './schema'
import { ToolExecutionError } from './tool-execution-error'

const textEncoder = new TextEncoder()

export interface ToolInvocationPipelineOptions {
  invocationId?: string
  parentInvocationId?: string
  isCurrent?: () => boolean
  input: unknown
  signal?: AbortSignal
  source: ToolContext['source']
  startedAt?: number
  requireConfirmation?: { reason: string }
}

export function createInvocationId(): string {
  return `invocation_${Date.now()}_${Math.random().toString(16).slice(2)}`
}

export function measureJsonBytes(value: unknown): number {
  if (value === undefined) return 0
  try {
    const json = JSON.stringify(value)
    return typeof json === 'string' ? textEncoder.encode(json).byteLength : 0
  } catch {
    return 0
  }
}

export async function invokeToolPipeline<TInput, TOutput>(
  tool: WebMCPTool<TInput, TOutput>,
  options: ToolInvocationPipelineOptions
): Promise<ToolInvocationResult<TOutput>> {
  const id = options.invocationId ?? createInvocationId()
  // Copy before any subscriber runs, so neither listeners nor the caller can change the invocation.
  const input = copyJsonInput(options.input)
  const inputBytes = input.valid ? measureJsonBytes(input.value) : 0
  emitWebMCPKitEvent({
    type: 'invoked',
    toolName: tool.name,
    timestamp: Date.now(),
    detail: {
      id,
      invocationId: id,
      ...(options.parentInvocationId !== undefined
        ? { parentInvocationId: options.parentInvocationId }
        : {}),
      toolName: tool.name,
      input: input.valid ? structuredClone(input.value) : undefined,
      inputBytes,
      source: options.source
    }
  })
  const result = await executePipeline(tool, options, id, input, inputBytes)
  emitWebMCPKitEvent({
    type:
      result.status === 'success'
        ? 'succeeded'
        : result.status === 'blocked' || result.status === 'unavailable'
          ? 'blocked'
          : 'failed',
    toolName: tool.name,
    timestamp: Date.now(),
    detail: copyResultForEvent(result)
  })
  return result
}

// Listeners get a deep copy, so redacting or changing it cannot change the caller's validated result.
// Output that cannot be cloned, such as FormData, is left out of the event.
function copyResultForEvent<TOutput>(result: ToolInvocationResult<TOutput>) {
  const { output, details, ...fields } = result
  const rest = { ...fields, ...(details ? { details: structuredClone(details) } : {}) }
  if (output === undefined) return { ...rest }
  try {
    return { ...rest, output: structuredClone(output) }
  } catch {
    return { ...rest }
  }
}

async function executePipeline<TInput, TOutput>(
  tool: WebMCPTool<TInput, TOutput>,
  options: ToolInvocationPipelineOptions,
  id: string,
  copied: JsonInputCopy,
  inputBytes: number
): Promise<ToolInvocationResult<TOutput>> {
  const startedAt = options.startedAt ?? performance.now()
  const stages: ToolInvocationStages = {
    schema: 'skipped',
    guard: 'skipped',
    confirmation: 'skipped',
    execute: 'skipped',
    outputSchema: 'skipped'
  }

  function finish(
    status: ToolInvocationResult['status'],
    output?: TOutput,
    error?: string,
    code?: ToolInvocationErrorCode,
    outputBytes = 0
  ): ToolInvocationResult<TOutput> {
    return createInvocationResult<TOutput>(tool.name, status, startedAt, output, error, code, id, {
      parentInvocationId: options.parentInvocationId,
      source: options.source,
      stages: { ...stages },
      inputBytes,
      outputBytes
    })
  }

  if (!copied.valid) {
    stages.schema = 'failed'
    return finish(
      'error',
      undefined,
      'Tool input must be JSON data: plain objects, arrays, strings, finite numbers, booleans, or null.',
      'invalid_input'
    )
  }
  let input: unknown = copied.value
  const inputValidationErrors = validateJsonValue(input, tool.inputSchema)
  if (inputValidationErrors.length > 0) {
    stages.schema = 'failed'
    return finish(
      'error',
      undefined,
      formatJsonValueValidationError(inputValidationErrors),
      'invalid_input'
    )
  }
  if (!tool.parseInput) {
    stages.schema = 'passed'
  }

  const schema = JSON.stringify(tool.inputSchema)

  // Rechecks run after each asynchronous boundary; the first check runs before any await.
  function checkAvailability(): ToolInvocationResult<TOutput> | undefined {
    if (options.signal?.aborted) {
      return finish('error', undefined, 'Tool invocation was cancelled.', 'cancelled')
    }
    if (options.isCurrent?.() === false || JSON.stringify(tool.inputSchema) !== schema) {
      return finish(
        'unavailable',
        undefined,
        'The tool changed. Start a new request.',
        'tool_changed'
      )
    }
    const availability = getToolAvailability(tool)
    if (!availability.available) {
      return finish(
        availability.failed ? 'error' : 'unavailable',
        undefined,
        availability.reason ?? 'Tool is not available in the current state.',
        availability.failed ? 'scope_failed' : 'scope_unavailable'
      )
    }
  }

  const initialFailure = checkAvailability()
  if (initialFailure) return initialFailure

  if (tool.parseInput) {
    try {
      input = await waitForInvocation(Promise.resolve(tool.parseInput(input)), options.signal)
      stages.schema = 'passed'
    } catch (error) {
      if (options.signal?.aborted) return checkAvailability()!
      stages.schema = 'failed'
      return finish(
        'error',
        undefined,
        error instanceof Error ? error.message : 'Tool input parsing failed.',
        'invalid_input'
      )
    }
    const parsingFailure = checkAvailability()
    if (parsingFailure) return parsingFailure
  }

  const typedInput = input as TInput
  async function runGuard(): Promise<ToolInvocationResult<TOutput> | undefined> {
    if (!tool.guard) return undefined
    try {
      const guardResult = await waitForInvocation(
        Promise.resolve(tool.guard(copyForObserver(typedInput) as TInput)),
        options.signal
      )
      if (guardResult !== true) {
        stages.guard = 'denied'
        return finish(
          'blocked',
          undefined,
          typeof guardResult === 'string' ? guardResult : 'Tool guard blocked invocation.',
          'guard_blocked'
        )
      }
      stages.guard = 'passed'
    } catch (error) {
      if (options.signal?.aborted) return checkAvailability()!
      stages.guard = 'failed'
      return finish(
        'error',
        undefined,
        error instanceof Error ? error.message : 'Tool guard failed.',
        'guard_failed'
      )
    }
    return checkAvailability()
  }

  if (tool.guard) {
    const preGuardFailure = await runGuard()
    if (preGuardFailure) return preGuardFailure
  }

  const requiresConfirmation = Boolean(
    tool.confirmation || options.requireConfirmation || tool.annotations?.consequentialHint === true
  )
  const confirmationReason =
    tool.confirmation?.reason ??
    options.requireConfirmation?.reason ??
    (tool.annotations?.consequentialHint === true
      ? 'This action makes a significant change.'
      : undefined)
  if (requiresConfirmation) {
    const confirmation: ConfirmationEventDetail = {
      id,
      invocationId: id,
      ...(options.parentInvocationId !== undefined
        ? { parentInvocationId: options.parentInvocationId }
        : {}),
      toolName: tool.name,
      source: options.source
    }
    emitWebMCPKitEvent({
      type: 'confirmation-requested',
      toolName: tool.name,
      timestamp: Date.now(),
      detail: confirmation
    })
    let approved = false
    try {
      approved = await waitForInvocation(
        requestToolConfirmation(tool, copyForObserver(input), {
          signal: options.signal,
          source: options.source,
          invocationId: id,
          reason: confirmationReason,
          callerRequired: Boolean(options.requireConfirmation)
        }),
        options.signal
      )
    } catch (error) {
      if (options.signal?.aborted) return checkAvailability()!
      stages.confirmation = 'failed'
      return finish(
        'error',
        undefined,
        error instanceof Error ? error.message : 'Confirmation handler failed.',
        'confirmation_failed'
      )
    } finally {
      emitWebMCPKitEvent({
        type: 'confirmation-settled',
        toolName: tool.name,
        timestamp: Date.now(),
        detail: { ...confirmation, approved }
      })
    }

    if (options.signal?.aborted) return checkAvailability()!
    stages.confirmation = approved ? 'passed' : 'denied'

    const approvalFailure = checkAvailability()
    if (approvalFailure) return approvalFailure

    if (!approved) {
      return finish('blocked', undefined, confirmationReason, 'confirmation_denied')
    }
  }

  if (requiresConfirmation && tool.guard) {
    const postGuardFailure = await runGuard()
    if (postGuardFailure) return postGuardFailure
  }

  let output: TOutput
  try {
    output = await tool.execute(typedInput, {
      source: options.source,
      ...(options.signal ? { signal: options.signal } : {})
    })
  } catch (error) {
    if (options.signal?.aborted) return checkAvailability()!
    stages.execute = 'failed'
    const result = finish(
      'error',
      undefined,
      error instanceof Error ? error.message : 'Tool invocation failed.',
      error instanceof ToolExecutionError ? error.code : 'execution_failed'
    )
    if (error instanceof ToolExecutionError && error.details) {
      const details = copyJsonInput(error.details)
      if (details.valid) result.details = details.value as Record<string, unknown>
    }
    return result
  }
  stages.execute = 'passed'
  const outputBytes = measureJsonBytes(output)
  if (tool.outputSchema) {
    let outputValidationErrors: string[]
    try {
      outputValidationErrors = validateJsonValue(output, tool.outputSchema)
    } catch {
      outputValidationErrors = ['Tool output must be JSON data.']
    }
    if (outputValidationErrors.length > 0) {
      stages.outputSchema = 'failed'
      return finish(
        'error',
        undefined,
        formatJsonValueValidationError(outputValidationErrors, 'output'),
        'invalid_output',
        outputBytes
      )
    }
    stages.outputSchema = 'passed'
  }
  return finish('success', output, undefined, undefined, outputBytes)
}

type JsonInputCopy = { valid: true; value: unknown } | { valid: false }

/**
 * Approval handlers and guards get a copy so they cannot change what executes.
 * A parser output keeps its original reference when cloning would lose its
 * prototype (class instances, null-prototype objects) or fails outright.
 */
function copyForObserver(value: unknown): unknown {
  try {
    const copy = structuredClone(value)
    return preservesCloneSemantics(value, copy, new WeakSet()) ? copy : value
  } catch {
    return value
  }
}

function preservesCloneSemantics(
  original: unknown,
  copy: unknown,
  visited: WeakSet<object>
): boolean {
  if (original === null || typeof original !== 'object') return Object.is(original, copy)
  if (copy === null || typeof copy !== 'object') return false
  if (visited.has(original)) return true
  visited.add(original)
  if (Object.getPrototypeOf(original) !== Object.getPrototypeOf(copy)) return false
  if (original instanceof Map) return sameMapContents(original, copy, visited)
  if (original instanceof Set) return sameSetContents(original, copy, visited)
  if (original instanceof Date)
    return copy instanceof Date && Object.is(original.getTime(), copy.getTime())
  if (original instanceof RegExp)
    return (
      copy instanceof RegExp && original.source === copy.source && original.flags === copy.flags
    )
  if (Array.isArray(original) && (!Array.isArray(copy) || original.length !== copy.length))
    return false
  return sameOwnProperties(original, copy, visited)
}

function sameMapContents(
  original: Map<unknown, unknown>,
  copy: unknown,
  visited: WeakSet<object>
): boolean {
  if (!(copy instanceof Map) || original.size !== copy.size) return false
  const copyEntries = copy.entries()
  for (const [key, value] of original) {
    const entry = copyEntries.next()
    if (entry.done) return false
    if (!preservesCloneSemantics(key, entry.value[0], visited)) return false
    if (!preservesCloneSemantics(value, entry.value[1], visited)) return false
  }
  return true
}

function sameSetContents(original: Set<unknown>, copy: unknown, visited: WeakSet<object>): boolean {
  if (!(copy instanceof Set) || original.size !== copy.size) return false
  const copyValues = copy.values()
  for (const value of original) {
    const entry = copyValues.next()
    if (entry.done) return false
    if (!preservesCloneSemantics(value, entry.value, visited)) return false
  }
  return true
}

function sameOwnProperties(original: object, copy: object, visited: WeakSet<object>): boolean {
  const keys = Object.keys(original)
  if (keys.length !== Object.keys(copy).length) return false
  for (const key of keys) {
    if (!Object.hasOwn(copy, key)) return false
    const originalValue = (original as Record<string, unknown>)[key]
    const copyValue = (copy as Record<string, unknown>)[key]
    if (!preservesCloneSemantics(originalValue, copyValue, visited)) return false
  }
  return true
}

/** Deep-copies plain JSON data and rejects everything else (BigInt, cycles, Map, Date, class instances). */
function copyJsonInput(value: unknown): JsonInputCopy {
  const ancestors = new Set<object>()
  function copy(current: unknown): unknown {
    if (current === null || typeof current === 'string' || typeof current === 'boolean')
      return current
    if (typeof current === 'number') {
      if (Number.isFinite(current)) return current
      throw new TypeError('non-finite number')
    }
    if (typeof current !== 'object') throw new TypeError('unsupported value')
    if (ancestors.has(current)) throw new TypeError('cycle')
    ancestors.add(current)
    try {
      if (Array.isArray(current)) {
        const result: unknown[] = []
        for (let index = 0; index < current.length; index++) {
          if (!Object.hasOwn(current, index)) throw new TypeError('sparse array')
          result.push(copy(current[index]))
        }
        return result
      }
      const prototype = Object.getPrototypeOf(current)
      if (prototype !== Object.prototype && prototype !== null)
        throw new TypeError('not a plain object')
      const result: Record<string, unknown> = {}
      for (const [key, entry] of Object.entries(current)) {
        // Define, never assign: an untrusted "__proto__" key must stay an own, validated property.
        if (entry !== undefined)
          Object.defineProperty(result, key, {
            value: copy(entry),
            enumerable: true,
            writable: true,
            configurable: true
          })
      }
      return result
    } finally {
      ancestors.delete(current)
    }
  }
  if (value === undefined) return { valid: true, value }
  try {
    return { valid: true, value: copy(value) }
  } catch {
    return { valid: false }
  }
}

export interface InvocationResultMeta {
  parentInvocationId?: string
  source?: ToolContext['source']
  stages?: ToolInvocationStages
  inputBytes?: number
  outputBytes?: number
}

export function createInvocationResult<TOutput>(
  toolName: string,
  status: ToolInvocationResult['status'],
  startedAt: number,
  output?: TOutput,
  error?: string,
  code?: ToolInvocationErrorCode,
  invocationId?: string,
  meta?: InvocationResultMeta
): ToolInvocationResult<TOutput> {
  return {
    toolName,
    status,
    code,
    output,
    error,
    durationMs: Math.round(performance.now() - startedAt),
    ...(invocationId === undefined ? {} : { invocationId }),
    ...(meta?.parentInvocationId === undefined
      ? {}
      : { parentInvocationId: meta.parentInvocationId }),
    ...(meta?.source === undefined ? {} : { source: meta.source }),
    ...(meta?.stages === undefined ? {} : { stages: meta.stages }),
    ...(meta?.inputBytes === undefined ? {} : { inputBytes: meta.inputBytes }),
    ...(meta?.outputBytes === undefined ? {} : { outputBytes: meta.outputBytes })
  }
}

function waitForInvocation<T>(pending: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return pending
  return new Promise(function wait(resolve, reject) {
    function abort() {
      reject(new Error('Tool invocation was cancelled.'))
    }
    signal.addEventListener('abort', abort, { once: true })
    pending.then(resolve, reject).finally(function cleanup() {
      signal.removeEventListener('abort', abort)
    })
    if (signal.aborted) abort()
  })
}
