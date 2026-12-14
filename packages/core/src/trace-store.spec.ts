import { afterEach, expect, it, vi } from 'vitest'
import { setConfirmationHandler } from './confirmation'
import { defineTool } from './define-tool'
import { clearToolsForTest, invokeTool, registerTool } from './registry'
import { createToolTraceStore } from './trace-store'

afterEach(() => {
  clearToolsForTest()
  setConfirmationHandler(undefined)
})

it('tracks invocations, stages, parent-child grouping, and byte metrics', async () => {
  setConfirmationHandler(() => true)
  const store = createToolTraceStore()
  const onChange = vi.fn()
  const unsub = store.subscribe(onChange)

  registerTool(
    defineTool({
      name: 'child_read',
      description: 'Read a child item.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
        additionalProperties: false
      },
      execute(input) {
        return { id: input.id, ok: true }
      }
    })
  )

  registerTool(
    defineTool({
      name: 'parent_sync',
      description: 'Sync parent item after confirmation.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      confirmation: { reason: 'Sync now?' },
      async execute() {
        return invokeTool({
          id: 'child_1',
          parentInvocationId: 'parent_1',
          toolName: 'child_read',
          input: { id: 'item_1' },
          source: 'pi'
        })
      }
    })
  )

  await invokeTool({
    id: 'parent_1',
    toolName: 'parent_sync',
    input: {},
    source: 'pi'
  })

  const parent = store.getEntry('parent_1')
  const child = store.getEntry('child_1')

  expect(parent).toMatchObject({
    invocationId: 'parent_1',
    toolName: 'parent_sync',
    status: 'success',
    confirmation: 'approved',
    stages: {
      schema: 'passed',
      guard: 'skipped',
      confirmation: 'passed',
      execute: 'passed',
      outputSchema: 'skipped'
    }
  })
  expect(parent?.children).toEqual([child])
  expect(child).toMatchObject({
    invocationId: 'child_1',
    parentInvocationId: 'parent_1',
    status: 'success'
  })
  expect(store.getRoots()).toEqual([parent])

  const metrics = store.getMetrics()
  expect(metrics.totalInvocations).toBe(2)
  expect(metrics.completedInvocations).toBe(2)
  expect(metrics.totalInputBytes).toBeGreaterThan(0)
  expect(metrics.totalOutputBytes).toBeGreaterThan(0)
  expect(onChange).toHaveBeenCalled()

  unsub()
  store.clear()
  expect(store.getEntries()).toEqual([])
  store.destroy()
})

it('preserves result details on trace entries', async () => {
  const store = createToolTraceStore()
  registerTool(
    defineTool({
      name: 'failing_detail_tool',
      description: 'Fail with details.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      guard() {
        return 'Blocked for test'
      },
      execute() {
        return {}
      }
    })
  )
  await invokeTool({ id: 'guard_1', toolName: 'failing_detail_tool', input: {}, source: 'pi' })
  expect(store.getEntry('guard_1')).toMatchObject({
    status: 'blocked',
    code: 'guard_blocked'
  })
  store.destroy()
})
