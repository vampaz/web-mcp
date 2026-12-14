import type { RegisterToolOptions, ToolAnnotations, WebMCPTool } from './interfaces/tool'
import { invokeToolPipeline } from './invocation'
import { getWebMCPModelContext } from './support'

interface NativeRegistrationHandle {
  unregister?: () => void
  dispose?: () => void
}

export interface NativeToolRegistration {
  ready: Promise<boolean>
  unregister?: () => void
  warnings: string[]
}

export function registerNativeTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: WebMCPTool<TInput, TOutput>,
  options?: RegisterToolOptions
): NativeToolRegistration | undefined {
  const modelContext = getWebMCPModelContext()
  const registerTool = modelContext?.registerTool
  if (!registerTool) return undefined

  const abortController = new AbortController()
  let active = true
  const annotations = buildNativeAnnotations(tool)

  try {
    const returnedHandle = registerTool.call(
      modelContext,
      {
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        outputSchema: tool.outputSchema
          ? {
              anyOf: [
                tool.outputSchema,
                {
                  type: 'object',
                  properties: { isError: { const: true } },
                  required: ['isError', 'status', 'code', 'error']
                }
              ]
            }
          : undefined,
        annotations,
        async execute(input: TInput, executeOptions?: { signal?: AbortSignal }) {
          const result = await invokeToolPipeline(tool, {
            input,
            signal: executeOptions?.signal,
            isCurrent() {
              return active
            },
            source: 'native'
          })
          if (result.status !== 'success') {
            return { ...result, isError: true }
          }

          return result.output
        }
      },
      {
        signal: abortController.signal,
        ...(options?.exposedTo ? { exposedTo: [...options.exposedTo] } : {})
      }
    ) as NativeRegistrationHandle | Promise<NativeRegistrationHandle | undefined> | undefined
    let handle = isPromiseLike(returnedHandle) ? undefined : returnedHandle
    const ready = isPromiseLike(returnedHandle)
      ? Promise.resolve(returnedHandle)
          .then(function storeNativeHandle(resolvedHandle) {
            handle = resolvedHandle
            if (!active) unregisterNativeHandle(handle)
            return true
          })
          .catch(function handleNativeRegistrationFailure(error) {
            if (!active) return false
            console.warn('[WebMCP Kit] Native registration failed; using fallback registry.', error)
            return false
          })
      : Promise.resolve(true)

    return {
      ready,
      unregister() {
        active = false
        unregisterNativeHandle(handle)
        abortController.abort()
      },
      warnings: []
    }
  } catch (error) {
    console.warn('[WebMCP Kit] Native registration failed; using fallback registry.', error)
    return undefined
  }
}

function unregisterNativeHandle(handle: NativeRegistrationHandle | undefined): void {
  if (handle?.unregister) {
    handle.unregister()
  } else {
    handle?.dispose?.()
  }
}

function isPromiseLike(value: unknown): value is PromiseLike<NativeRegistrationHandle | undefined> {
  return Boolean(value && typeof (value as PromiseLike<unknown>).then === 'function')
}

function buildNativeAnnotations<TInput, TOutput>(
  tool: WebMCPTool<TInput, TOutput>
): ToolAnnotations | undefined {
  const result: ToolAnnotations = {}
  if (tool.annotations) {
    for (const [key, value] of Object.entries(tool.annotations)) {
      if (value === false) continue
      if (value !== undefined) result[key] = value
    }
  }
  if (tool.confirmation && tool.annotations?.consequentialHint === undefined) {
    result.consequentialHint = true
  }
  return Object.keys(result).length > 0 ? result : undefined
}
