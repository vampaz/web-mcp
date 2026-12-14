import { afterEach, expect, it, vi } from 'vitest'
import {
  defineTool,
  invokeTool,
  listTools,
  registerTool,
  setConfirmationHandler
} from '@vampaz/webmcp-kit'
import { clearToolsForTest, runWebMCPScenario } from './index'

afterEach(() => {
  clearToolsForTest()
  setConfirmationHandler(undefined)
})

it('executes scripted multi-step scenarios with approvals and verifies final app state', async () => {
  let stock = 10
  const scenarioResult = await runWebMCPScenario({
    name: 'Restock after checking inventory',
    prompt: 'Check stock and add 5 units.',
    tools: [
      defineTool({
        name: 'read_stock',
        description: 'Read current stock.',
        annotations: { readOnlyHint: true },
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        execute() {
          return { stock }
        }
      }),
      defineTool({
        name: 'add_stock',
        description: 'Add stock.',
        annotations: { consequentialHint: true },
        confirmation: { reason: 'Confirm adding stock?' },
        inputSchema: {
          type: 'object',
          properties: { amount: { type: 'integer', minimum: 1 } },
          required: ['amount'],
          additionalProperties: false
        },
        execute({ amount }) {
          stock += amount
          return { stock }
        }
      })
    ],
    steps: [
      { resolution: { toolName: 'read_stock', input: {}, confidence: 1, reason: 'Check stock' } },
      {
        resolution: {
          toolName: 'add_stock',
          input: { amount: 5 },
          confidence: 1,
          reason: 'Add 5 units'
        }
      },
      {
        resolution: {
          toolName: 'agent_reply',
          input: { text: 'Stock updated to 15.' },
          confidence: 1,
          reason: 'Done'
        }
      }
    ],
    onConfirmation: () => true,
    expectedOutcome: 'completed',
    expectedCalls: [
      {
        toolName: 'read_stock',
        status: 'success',
        confirmation: 'none',
        stages: { schema: 'passed', confirmation: 'skipped', execute: 'passed' }
      },
      {
        toolName: 'add_stock',
        inputSubset: { amount: 5 },
        status: 'success',
        confirmation: 'approved',
        stages: { schema: 'passed', confirmation: 'passed', execute: 'passed' }
      }
    ],
    expectedApprovals: [{ toolName: 'add_stock', approved: true, reason: 'Confirm adding stock?' }],
    verifyState() {
      expect(stock).toBe(15)
    }
  })

  expect(scenarioResult.passed).toBe(true)
  expect(scenarioResult.errors).toEqual([])
})

it('verifies schema, guard, and confirmation denial outcomes in scenarios', async () => {
  let deleted = false
  const result = await runWebMCPScenario({
    name: 'Guard, schema, and denial stages',
    prompt: 'Exercise boundary checks.',
    tools: [
      defineTool({
        name: 'delete_order',
        description: 'Delete order.',
        inputSchema: {
          type: 'object',
          properties: { id: { type: 'string', minLength: 1 } },
          required: ['id'],
          additionalProperties: false
        },
        guard({ id }) {
          return id === 'locked' ? 'Locked order cannot be deleted.' : true
        },
        confirmation: { reason: 'Delete order?' },
        execute() {
          deleted = true
          return { deleted: true }
        }
      })
    ],
    steps: [
      { resolution: { toolName: 'delete_order', input: { id: '' }, confidence: 1, reason: 'Bad' } },
      {
        resolution: {
          toolName: 'delete_order',
          input: { id: 'locked' },
          confidence: 1,
          reason: 'Locked'
        }
      },
      {
        resolution: {
          toolName: 'delete_order',
          input: { id: 'ord-1' },
          confidence: 1,
          reason: 'Valid'
        }
      }
    ],
    onConfirmation: () => false,
    expectedOutcome: 'completed',
    expectedCalls: [
      {
        toolName: 'delete_order',
        status: 'error',
        code: 'invalid_input',
        stages: { schema: 'failed', guard: 'skipped', confirmation: 'skipped' }
      },
      {
        toolName: 'delete_order',
        status: 'blocked',
        code: 'guard_blocked',
        stages: { schema: 'passed', guard: 'denied', confirmation: 'skipped' }
      },
      {
        toolName: 'delete_order',
        status: 'blocked',
        code: 'confirmation_denied',
        confirmation: 'denied',
        stages: { schema: 'passed', guard: 'passed', confirmation: 'denied', execute: 'skipped' }
      }
    ],
    expectedApprovals: [{ toolName: 'delete_order', approved: false }],
    verifyState() {
      expect(deleted).toBe(false)
    }
  })

  expect(result.passed).toBe(true)
  expect(result.errors).toEqual([])
})

it('reports assertion and verifyState failures in result.errors', async () => {
  const result = await runWebMCPScenario({
    name: 'Failing assertions',
    prompt: 'Clarify',
    steps: [
      {
        resolution: {
          toolName: 'needs_clarification',
          input: {},
          confidence: 0,
          reason: 'Which order?'
        }
      }
    ],
    expectedOutcome: 'completed',
    verifyState() {
      throw new Error('App state did not match.')
    }
  })

  expect(result.passed).toBe(false)
  expect(result.outcome).toBe('needs_clarification')
  expect(result.errors).toEqual([
    'Expected outcome "completed" but scenario ended with "needs_clarification".',
    'App state did not match.'
  ])
})

it('validates maxSteps before registering scenario tools or confirmation handlers', async () => {
  const appHandler = vi.fn(() => true)
  setConfirmationHandler(appHandler)

  await expect(
    runWebMCPScenario({
      name: 'Invalid maxSteps',
      prompt: 'Fail early',
      maxSteps: 0,
      tools: [
        defineTool({
          name: 'temp_tool',
          description: 'Temporary tool.',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
          execute: () => ({})
        })
      ],
      steps: []
    })
  ).rejects.toThrow('maxSteps must be a positive integer.')

  expect(listTools()).toEqual([])
})

it('delegates non-scenario confirmations without recording them and stops tool_sequence on failure', async () => {
  const outsideExecute = vi.fn(() => 'outside-ok')
  registerTool(
    defineTool({
      name: 'outside_tool',
      description: 'External app tool.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      confirmation: { reason: 'Outside confirmation?' },
      execute: outsideExecute
    })
  )
  const previousConfirm = vi.fn(() => true)
  setConfirmationHandler(previousConfirm)

  let outsidePromise: Promise<unknown> | undefined
  const thirdExecute = vi.fn(() => 'should-not-run')
  const scenarioResult = await runWebMCPScenario({
    name: 'Scoped confirmation and sequence break',
    prompt: 'Run sequence.',
    tools: [
      defineTool({
        name: 'step_one',
        description: 'Step one triggers an external tool.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        confirmation: { reason: 'Approve step one?' },
        async execute() {
          outsidePromise = invokeTool({ toolName: 'outside_tool', input: {} })
          await outsidePromise
          return { ok: true }
        }
      }),
      defineTool({
        name: 'step_two_blocked',
        description: 'Step two is blocked by guard.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        guard: () => 'Blocked by guard.',
        execute: () => ({ ok: true })
      }),
      defineTool({
        name: 'step_three',
        description: 'Step three should not run.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        execute: thirdExecute
      })
    ],
    steps: [
      {
        resolution: {
          toolName: 'tool_sequence',
          input: {},
          confidence: 1,
          reason: 'Execute steps',
          steps: [
            { toolName: 'step_one', input: {}, confidence: 1, reason: 'First' },
            { toolName: 'step_two_blocked', input: {}, confidence: 1, reason: 'Second' },
            { toolName: 'step_three', input: {}, confidence: 1, reason: 'Third' }
          ]
        }
      },
      {
        resolution: {
          toolName: 'agent_reply',
          input: { text: 'Stopped at blocked step.' },
          confidence: 1,
          reason: 'Done'
        }
      }
    ],
    onConfirmation: () => true,
    expectedOutcome: 'completed',
    expectedCalls: [
      { toolName: 'step_one', status: 'success', confirmation: 'approved' },
      { toolName: 'step_two_blocked', status: 'blocked', code: 'guard_blocked' }
    ],
    expectedApprovals: [{ toolName: 'step_one', approved: true }]
  })

  expect(scenarioResult.passed).toBe(true)
  expect(previousConfirm).toHaveBeenCalledOnce()
  expect(outsideExecute).toHaveBeenCalledOnce()
  expect(thirdExecute).not.toHaveBeenCalled()
})
