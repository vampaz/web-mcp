import type { ToolInvocationResult } from '@vampaz/webmcp-kit'
import { PiFailure } from './errors'
import type { PiToolDescription } from './interfaces/host'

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

export async function executeReadProgram(
  code: string,
  tools: PiToolDescription[],
  signal: AbortSignal,
  invoke: (
    name: string,
    input: Record<string, unknown>,
    signal: AbortSignal
  ) => Promise<ToolInvocationResult>,
  record: (
    tool: PiToolDescription,
    input: Record<string, unknown>,
    result: ToolInvocationResult
  ) => void
): Promise<ToolInvocationResult> {
  const { copyPiValue, PiProgramInputError, runPiProgram } = await import('./code-runner')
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
    if (name === piExecuteTool.name || (tool && tool.annotations?.readOnlyHint !== true))
      throw new PiFailure(
        'tool_failed',
        'The program requested a tool that is not available for reads.'
      )
    if (!tool) throw new PiProgramInputError('unknown tool name; choose an offered read-only tool')
    // The host can normalize its copy of the input; keep what the program actually requested.
    const result = await invoke(name, structuredClone(input), programSignal)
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
    record(tool, input, { ...result, output })
    return output
  }
  try {
    const output = await runPiProgram(code, read, signal)
    return { toolName: piExecuteTool.name, status: 'success', output, durationMs: 0 }
  } catch (error) {
    if (error instanceof StoppedRead) return error.result
    if (error instanceof PiProgramInputError)
      return {
        toolName: piExecuteTool.name,
        status: 'blocked',
        code: 'invalid_input',
        error: error.message,
        durationMs: 0
      }
    throw error
  }
}
