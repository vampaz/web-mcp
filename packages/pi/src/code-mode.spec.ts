import { afterEach, expect, it, vi } from 'vitest'
import { createToolTraceStore, registerTool } from '@vampaz/webmcp-kit'
import { clearToolsForTest } from '../../core/src/registry'
import { runPiReadProgram } from './index'

afterEach(() => {
  clearToolsForTest()
})

it('runs standalone Code Mode programs, returns summary metrics, and groups child reads in trace store', async () => {
  const store = createToolTraceStore()
  registerTool({
    name: 'read_page',
    description: 'Read a page of records.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: { page: { type: 'integer' } },
      required: ['page'],
      additionalProperties: false
    },
    execute({ page }) {
      return {
        items:
          page === 1
            ? [
                { name: 'a', stock: 4 },
                { name: 'b', stock: 6 }
              ]
            : [{ name: 'c', stock: 5 }]
      }
    }
  })

  const { result, summary } = await runPiReadProgram(
    `const p1 = await call('read_page', { page: 1 });
     const p2 = await call('read_page', { page: 2 });
     let total = 0;
     for (const item of p1.items) { total = total + item.stock; }
     for (const item of p2.items) { total = total + item.stock; }
     return total;`,
    { include: (tool) => tool.name === 'read_page' }
  )

  expect(result).toMatchObject({
    toolName: 'pi_execute',
    status: 'success',
    output: 15,
    invocationId: summary.programId
  })
  expect(summary).toMatchObject({
    programId: expect.stringMatching(/^pi_program_/),
    nestedReads: 2,
    processedRecords: 3,
    blockedMutations: 0
  })
  expect(summary.intermediateBytes).toBeGreaterThan(summary.resultBytes)
  expect(summary.resultBytes).toBeGreaterThan(0)
  expect(summary.durationMs).toBeGreaterThanOrEqual(0)

  const root = store.getEntry(summary.programId)
  expect(root).toMatchObject({
    invocationId: summary.programId,
    toolName: 'pi_execute',
    status: 'success',
    details: { programSummary: summary }
  })
  expect(root?.children).toHaveLength(2)
  expect(root?.children.map((child) => child.toolName)).toEqual(['read_page', 'read_page'])
  store.destroy()
})

it('blocks mutation attempts inside standalone Code Mode and reports blockedMutations', async () => {
  const store = createToolTraceStore()
  const mutate = vi.fn(() => ({ deleted: true }))
  registerTool({
    name: 'delete_item',
    description: 'Delete an item.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    execute: mutate
  })

  const { result, summary } = await runPiReadProgram(`return await call('delete_item', {});`)

  expect(mutate).not.toHaveBeenCalled()
  expect(result).toMatchObject({
    toolName: 'pi_execute',
    status: 'blocked',
    code: 'guard_blocked'
  })
  expect(summary.blockedMutations).toBe(1)
  expect(summary.nestedReads).toBe(0)
  expect(store.getEntry(summary.programId)).toMatchObject({
    status: 'blocked',
    code: 'guard_blocked',
    details: { programSummary: summary }
  })
  store.destroy()
})
