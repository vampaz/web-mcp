import {
  getCurrentInstance,
  getCurrentScope,
  isReactive,
  isRef,
  onMounted,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type ShallowRef
} from 'vue'

import {
  listTools,
  subscribeWebMCPKitEvents,
  type RegisteredTool,
  type WebMCPTool
} from '@vampaz/webmcp-kit'
import {
  createToolRegistrationHandle,
  createToolsRegistrationHandle
} from '../../core/src/tool-registration'

import type {
  UseWebMCPToolOptions,
  UseWebMCPToolResult,
  UseWebMCPToolsResult
} from './interfaces/webmcp-tool'

export type {
  UseWebMCPToolOptions,
  UseWebMCPToolResult,
  UseWebMCPToolsResult
} from './interfaces/webmcp-tool'

/** Registers one tool for the component lifetime and returns a handle with unregister and getRegistration. */
export function useWebMCPTool<TInput = Record<string, unknown>, TOutput = unknown>(
  tool: WebMCPTool<TInput, TOutput>,
  options: UseWebMCPToolOptions = {}
): UseWebMCPToolResult<TInput, TOutput> {
  return bindRegistration(createToolRegistrationHandle(tool), options, tool, function getTools() {
    return [tool]
  })
}

/** Registers the tools as one atomic set for the current component or effect scope. */
export function useWebMCPTools(
  tools: readonly WebMCPTool[],
  options: UseWebMCPToolOptions = {}
): UseWebMCPToolsResult {
  return bindRegistration(
    createToolsRegistrationHandle(tools),
    options,
    tools,
    function getTools() {
      return tools
    }
  )
}

/** Returns a shallow ref of currently registered tools, updated on registry changes. */
export function useWebMCPToolsList(): Readonly<ShallowRef<readonly RegisteredTool[]>> {
  const tools = shallowRef<readonly RegisteredTool[]>(listTools())
  const unsubscribe = subscribeWebMCPKitEvents(function onRegistryEvent(event) {
    if (event.type === 'registered' || event.type === 'unregistered') {
      tools.value = listTools()
    }
  })
  if (getCurrentScope()) {
    onScopeDispose(unsubscribe)
  }
  return tools
}

function bindRegistration<
  THandle extends { sync: (available: boolean) => void; unregister: () => void }
>(
  handle: THandle,
  options: UseWebMCPToolOptions,
  source: unknown,
  getTools: () => readonly unknown[]
): THandle {
  const component = getCurrentInstance()
  let mounted = component ? component.isMounted : typeof window !== 'undefined'

  function available() {
    return options.when === undefined || toValue(options.when)
  }

  function sync() {
    handle.sync(mounted && available())
  }

  const needsDeepWatch =
    isReactive(source) ||
    isRef(source) ||
    getTools().some(function isReactiveItem(item) {
      if (isReactive(item) || isRef(item)) return true
      if (!item || typeof item !== 'object') return false
      return Object.keys(item).some(function isReactiveField(key) {
        const value = Object.getOwnPropertyDescriptor(item, key)?.value
        return isReactive(value) || isRef(value)
      })
    })

  const stopTools = needsDeepWatch
    ? watch(
        function readTools() {
          return getTools().map(function mapTool(tool) {
            return tool as WebMCPTool
          })
        },
        function resync() {
          handle.unregister()
          sync()
        },
        { immediate: true, deep: true }
      )
    : undefined

  if (component && !mounted)
    onMounted(function mount() {
      mounted = true
      sync()
    })
  const stop = watch(available, sync, { immediate: true })
  onScopeDispose(function disposeWebMCPTool() {
    stop()
    stopTools?.()
    handle.unregister()
  })
  return handle
}
