import { getErrorMessage, type ToolInvocationResult } from '@vampaz/webmcp-kit'
import { emitWebMCPKitEvent } from '../../core/src/events'
import { measureJsonBytes } from '../../core/src/invocation'
import { PiFailure } from './errors'
import type {
  PiReadProgramSummary,
  PiToolDescription,
  RunPiReadProgramOptions,
  RunPiReadProgramResult
} from './interfaces/host'
import { createRegistryToolHost } from './tool-host'

export const piExecuteTool: PiToolDescription = {
  name: 'pi_execute',
  annotations: { readOnlyHint: true },
  description:
    'Combine several reads into one answer. Use await call(name, input) with offered readOnlyHint tools and their input schemas. Each call returns its output directly. Loop over arrays with for...of; functions, array methods and browser APIs are unavailable. For a single read use its tool directly. Return a small JSON result.',
  inputSchema: {
    type: 'object',
    properties: {
      code: {
        type: 'string',
        minLength: 1,
        maxLength: 8192,
        description: 'Program body. Use const/let, for...of, if, arithmetic and return. No globals.'
      }
    },
    required: ['code'],
    additionalProperties: false
  }
}

export function piOfferedTools(tools: PiToolDescription[], enabled: boolean) {
  if (!enabled) return tools
  if (tools.some((tool) => tool.name === piExecuteTool.name))
    throw new PiFailure('configuration', 'Code mode reserves the tool name pi_execute.')
  return tools.some((tool) => tool.annotations?.readOnlyHint === true)
    ? [...tools, piExecuteTool]
    : tools
}

// Unwind the program on the first failed read. Pi handles the status just like a direct call.
class StoppedRead extends Error {
  constructor(readonly result: ToolInvocationResult) {
    super(result.error)
  }
}

export interface ExecuteReadProgramOptions {
  programId?: string
  parentInvocationId?: string
  catchFailures?: boolean
}

export interface ExecuteReadProgramOutcome {
  result: ToolInvocationResult
  summary: PiReadProgramSummary
  untrusted: boolean
}

function countProcessedRecords(output: unknown): number {
  if (output === null || output === undefined) return 0
  if (Array.isArray(output)) return output.length
  if (typeof output === 'object') {
    let arrayTotal = 0
    let foundArray = false
    for (const value of Object.values(output as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        foundArray = true
        arrayTotal += value.length
      }
    }
    return foundArray ? arrayTotal : 1
  }
  return 1
}

export async function executeReadProgram(
  code: string,
  tools: PiToolDescription[],
  signal: AbortSignal,
  invoke: (
    name: string,
    input: Record<string, unknown>,
    signal: AbortSignal,
    parentInvocationId: string
  ) => Promise<ToolInvocationResult>,
  record: (
    tool: PiToolDescription,
    input: Record<string, unknown>,
    result: ToolInvocationResult
  ) => void,
  options: ExecuteReadProgramOptions = {}
): Promise<ExecuteReadProgramOutcome> {
  const { copyPiValue, PiProgramInputError, runPiProgram } = await import('./code-runner')
  const startedAt = performance.now()
  const programId = options.programId ?? `pi_program_${crypto.randomUUID()}`
  const inputBytes = measureJsonBytes({ code })
  let nestedReads = 0
  let processedRecords = 0
  let intermediateBytes = 0
  let blockedMutations = 0
  let untrusted = false

  emitWebMCPKitEvent({
    type: 'invoked',
    toolName: piExecuteTool.name,
    timestamp: Date.now(),
    detail: {
      id: programId,
      invocationId: programId,
      ...(options.parentInvocationId !== undefined
        ? { parentInvocationId: options.parentInvocationId }
        : {}),
      toolName: piExecuteTool.name,
      input: { code },
      inputBytes,
      source: 'pi'
    }
  })

  function buildSummary(result: ToolInvocationResult): PiReadProgramSummary {
    const durationMs = Math.round(performance.now() - startedAt)
    const resultBytes =
      result.status === 'success' && result.output !== undefined
        ? measureJsonBytes(result.output)
        : 0
    return {
      programId,
      nestedReads,
      processedRecords,
      intermediateBytes,
      resultBytes,
      durationMs,
      blockedMutations
    }
  }

  function finalize(result: ToolInvocationResult): ExecuteReadProgramOutcome {
    const summary = buildSummary(result)
    const finalResult: ToolInvocationResult = {
      ...result,
      invocationId: programId,
      ...(options.parentInvocationId !== undefined
        ? { parentInvocationId: options.parentInvocationId }
        : {}),
      source: 'pi',
      inputBytes,
      outputBytes: summary.resultBytes,
      durationMs: summary.durationMs
    }
    emitWebMCPKitEvent({
      type:
        finalResult.status === 'success'
          ? 'succeeded'
          : finalResult.status === 'blocked' || finalResult.status === 'unavailable'
            ? 'blocked'
            : 'failed',
      toolName: piExecuteTool.name,
      timestamp: Date.now(),
      detail: {
        ...finalResult,
        details: {
          ...finalResult.details,
          programSummary: summary
        }
      }
    })
    return { result: finalResult, summary, untrusted }
  }

  function snapshot(name: string, value: unknown) {
    try {
      return copyPiValue(value)
    } catch (error) {
      if (error instanceof PiFailure && error.code === 'limit_reached') throw error
      throw new PiFailure('tool_failed', `${name} returned data that a Pi program cannot read.`)
    }
  }

  async function read(name: string, input: Record<string, unknown>, programSignal: AbortSignal) {
    const tool = tools.find((item) => item.name === name)
    if (name === piExecuteTool.name || (tool && tool.annotations?.readOnlyHint !== true)) {
      blockedMutations++
      throw new PiFailure(
        'tool_failed',
        'The program requested a tool that is not available for reads.'
      )
    }
    if (!tool) throw new PiProgramInputError('unknown tool name; choose an offered read-only tool')
    nestedReads++
    // The host can normalize its copy of the input; keep what the program actually requested.
    const result = await invoke(name, structuredClone(input), programSignal, programId)
    if (
      tool.annotations?.untrustedContentHint === true &&
      (result.status === 'success' || Boolean(result.error))
    ) {
      untrusted = true
    }
    if (result.status !== 'success') {
      const failure: ToolInvocationResult = {
        toolName: piExecuteTool.name,
        status: result.status,
        code: result.code,
        error: result.error
          ? `${name}: ${result.error}`
          : `${name} did not complete (${result.code ?? result.status}).`,
        durationMs: 0
      }
      if (result.details) {
        try {
          const details = copyPiValue(result.details)
          if (details && typeof details === 'object' && !Array.isArray(details))
            failure.details = details
        } catch {
          // Optional diagnostics must not replace the host's denial or guard reason.
        }
      }
      throw new StoppedRead(failure)
    }
    const output = snapshot(name, result.output ?? null)
    intermediateBytes += measureJsonBytes(output)
    processedRecords += countProcessedRecords(output)
    record(tool, input, { ...result, output })
    return output
  }
  try {
    const output = await runPiProgram(code, read, signal)
    return finalize({ toolName: piExecuteTool.name, status: 'success', output, durationMs: 0 })
  } catch (error) {
    if (error instanceof StoppedRead) return finalize(error.result)
    if (error instanceof PiProgramInputError)
      return finalize({
        toolName: piExecuteTool.name,
        status: 'blocked',
        code: 'invalid_input',
        error: error.message,
        durationMs: 0
      })
    const failureResult: ToolInvocationResult =
      blockedMutations > 0
        ? {
            toolName: piExecuteTool.name,
            status: 'blocked',
            code: 'guard_blocked',
            error: getErrorMessage(error),
            durationMs: 0
          }
        : {
            toolName: piExecuteTool.name,
            status: 'error',
            code: signal.aborted ? 'cancelled' : 'execution_failed',
            error: getErrorMessage(error),
            durationMs: 0
          }
    const finalized = finalize(failureResult)
    if (options.catchFailures) return finalized
    throw error
  }
}

/** Runs a read-only Pi Code Mode program deterministically without a language model. */
export async function executeStandaloneReadProgram(
  code: string,
  options: RunPiReadProgramOptions = {}
): Promise<RunPiReadProgramResult> {
  const signal = options.signal ?? new AbortController().signal
  const programId = `pi_program_${crypto.randomUUID()}`
  const host =
    options.host ??
    createRegistryToolHost(undefined, options.include ? { include: options.include } : {})
  try {
    signal.throwIfAborted()
    const catalog = await host.discover(signal)
    const { result, summary } = await executeReadProgram(
      code,
      catalog.tools,
      signal,
      function invoke(name, args, programSignal, parentInvocationId) {
        return host.invoke(
          { name, input: args, revision: catalog.revision, parentInvocationId },
          programSignal
        )
      },
      function noop() {},
      {
        programId,
        parentInvocationId: options.parentInvocationId,
        catchFailures: true
      }
    )
    return { result, summary }
  } catch (error) {
    const inputBytes = measureJsonBytes({ code })
    const summary: PiReadProgramSummary = {
      programId,
      nestedReads: 0,
      processedRecords: 0,
      intermediateBytes: 0,
      resultBytes: 0,
      durationMs: 0,
      blockedMutations: 0
    }
    const result: ToolInvocationResult = {
      invocationId: programId,
      ...(options.parentInvocationId !== undefined
        ? { parentInvocationId: options.parentInvocationId }
        : {}),
      toolName: piExecuteTool.name,
      status: 'error',
      code: signal.aborted ? 'cancelled' : 'execution_failed',
      error: getErrorMessage(error),
      durationMs: 0,
      source: 'pi',
      inputBytes,
      outputBytes: 0
    }
    return { result, summary }
  }
}
