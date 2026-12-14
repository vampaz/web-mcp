import { subscribeWebMCPKitEvents } from './events'
import type {
  ToolContext,
  ToolInvocationErrorCode,
  ToolInvocationResult,
  ToolInvocationStages,
  WebMCPKitEvent
} from './interfaces/tool'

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

export interface ToolTraceMetrics {
  totalInvocations: number
  completedInvocations: number
  totalInputBytes: number
  totalOutputBytes: number
  averageDurationMs: number
}

export interface ToolTraceStoreOptions {
  maxEntries?: number
}

export interface ToolTraceStore {
  getEntries(): readonly ToolTraceEntry[]
  getRoots(): readonly ToolTraceEntry[]
  getEntry(invocationId: string): ToolTraceEntry | undefined
  getMetrics(): ToolTraceMetrics
  subscribe(listener: () => void): () => void
  clear(): void
  destroy(): void
}

function emptyStages(): ToolInvocationStages {
  return {
    schema: 'skipped',
    guard: 'skipped',
    confirmation: 'skipped',
    execute: 'skipped',
    outputSchema: 'skipped'
  }
}

/** Creates a headless trace store that tracks tool invocations, stages, parent-child links, and byte metrics. */
export function createToolTraceStore(options: ToolTraceStoreOptions = {}): ToolTraceStore {
  const maxEntries = Math.max(1, Math.floor(options.maxEntries ?? 100))
  const entries: ToolTraceEntry[] = []
  const byId = new Map<string, ToolTraceEntry>()
  const listeners = new Set<() => void>()

  function notify() {
    for (const listener of listeners) {
      try {
        listener()
      } catch {
        // Trace listeners must not break event handling.
      }
    }
  }

  function addEntry(entry: ToolTraceEntry) {
    entries.push(entry)
    byId.set(entry.invocationId, entry)
    if (entry.parentInvocationId) {
      const parent = byId.get(entry.parentInvocationId)
      if (parent) parent.children.push(entry)
    }
    while (entries.length > maxEntries) {
      const removed = entries.shift()!
      byId.delete(removed.invocationId)
      if (removed.parentInvocationId) {
        const parent = byId.get(removed.parentInvocationId)
        if (parent) {
          parent.children = parent.children.filter(function keep(child) {
            return child.invocationId !== removed.invocationId
          })
        }
      }
    }
  }

  function handleEvent(event: WebMCPKitEvent) {
    if (event.type === 'invoked') {
      const detail = event.detail
      const invocationId = detail.invocationId ?? detail.id
      if (byId.has(invocationId)) return
      addEntry({
        invocationId,
        ...(detail.parentInvocationId !== undefined
          ? { parentInvocationId: detail.parentInvocationId }
          : {}),
        toolName: event.toolName,
        source: detail.source,
        startedAt: event.timestamp,
        status: 'running',
        stages: emptyStages(),
        inputBytes: detail.inputBytes ?? 0,
        outputBytes: 0,
        children: []
      })
      notify()
      return
    }

    if (event.type === 'confirmation-requested' || event.type === 'confirmation-settled') {
      const detail = event.detail
      const entry = byId.get(detail.invocationId ?? detail.id)
      if (!entry) return
      entry.confirmation =
        event.type === 'confirmation-requested'
          ? 'requested'
          : detail.approved
            ? 'approved'
            : 'denied'
      notify()
      return
    }

    if (event.type === 'succeeded' || event.type === 'failed' || event.type === 'blocked') {
      const result = event.detail
      const invocationId = result.invocationId
      let entry = invocationId ? byId.get(invocationId) : undefined
      if (!entry && invocationId) {
        entry = {
          invocationId,
          ...(result.parentInvocationId !== undefined
            ? { parentInvocationId: result.parentInvocationId }
            : {}),
          toolName: event.toolName,
          source: result.source,
          startedAt: event.timestamp,
          status: result.status,
          stages: result.stages ?? emptyStages(),
          inputBytes: result.inputBytes ?? 0,
          outputBytes: result.outputBytes ?? 0,
          ...(result.details ? { details: structuredClone(result.details) } : {}),
          children: []
        }
        addEntry(entry)
      }
      if (!entry) return
      entry.status = result.status
      entry.code = result.code
      entry.endedAt = event.timestamp
      entry.durationMs = result.durationMs
      if (result.stages) entry.stages = { ...result.stages }
      if (result.inputBytes !== undefined) entry.inputBytes = result.inputBytes
      if (result.outputBytes !== undefined) entry.outputBytes = result.outputBytes
      if (result.source) entry.source = result.source
      if (result.details) entry.details = structuredClone(result.details)
      entry.error = result.error
      notify()
    }
  }

  const unsubscribe = subscribeWebMCPKitEvents(handleEvent)

  return {
    getEntries() {
      return [...entries]
    },
    getRoots() {
      return entries.filter(function isRoot(entry) {
        return !entry.parentInvocationId || !byId.has(entry.parentInvocationId)
      })
    },
    getEntry(invocationId) {
      return byId.get(invocationId)
    },
    getMetrics() {
      let totalInputBytes = 0
      let totalOutputBytes = 0
      let durationSum = 0
      let completedInvocations = 0
      for (const entry of entries) {
        totalInputBytes += entry.inputBytes
        totalOutputBytes += entry.outputBytes
        if (entry.durationMs !== undefined) {
          durationSum += entry.durationMs
          completedInvocations += 1
        }
      }
      return {
        totalInvocations: entries.length,
        completedInvocations,
        totalInputBytes,
        totalOutputBytes,
        averageDurationMs:
          completedInvocations > 0 ? Math.round(durationSum / completedInvocations) : 0
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return function remove() {
        listeners.delete(listener)
      }
    },
    clear() {
      entries.length = 0
      byId.clear()
      notify()
    },
    destroy() {
      unsubscribe()
      listeners.clear()
      entries.length = 0
      byId.clear()
    }
  }
}
