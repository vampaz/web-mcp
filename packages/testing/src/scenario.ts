import {
  getErrorMessage,
  invokeTool,
  registerTools,
  setConfirmationHandler,
  subscribeWebMCPKitEvents,
  type ConfirmationEventDetail,
  type RegisteredTools,
  type ResolverContext,
  type ToolInvocationResult,
  type ToolResolution
} from '@vampaz/webmcp-kit'
import { getConfirmationHandler } from '../../core/src/confirmation'
import { listAvailableTools } from '../../core/src/registry'
import { isJsonSubset, stringifyStable } from './evals'
import type {
  WebMCPScenario,
  WebMCPScenarioApprovalRecord,
  WebMCPScenarioExpectedApproval,
  WebMCPScenarioExpectedCall,
  WebMCPScenarioRecordedCall,
  WebMCPScenarioResult,
  WebMCPScenarioRunState
} from './interfaces/scenario'
import { createScriptedResolver, ScriptedResolverError } from './scripted-resolver'

export type {
  WebMCPScenario,
  WebMCPScenarioApprovalRecord,
  WebMCPScenarioExpectedApproval,
  WebMCPScenarioExpectedCall,
  WebMCPScenarioRecordedCall,
  WebMCPScenarioResult,
  WebMCPScenarioRunState
} from './interfaces/scenario'

/** Runs an end-to-end scripted tool scenario against registered tools and verifies assertions. */
export async function runWebMCPScenario(scenario: WebMCPScenario): Promise<WebMCPScenarioResult> {
  const maxSteps = scenario.maxSteps ?? Math.max(scenario.steps.length + 2, 12)
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new Error('maxSteps must be a positive integer.')
  }

  const startedAt = performance.now()
  const errors: string[] = []
  const calls: WebMCPScenarioRecordedCall[] = []
  const approvals: WebMCPScenarioApprovalRecord[] = []
  const activeInvocationIds = new Set<string>()
  const confirmationState = new Map<string, { requested: boolean; approved?: boolean }>()

  const registered: RegisteredTools | undefined = scenario.tools?.length
    ? registerTools(scenario.tools)
    : undefined
  const previousConfirmationHandler = getConfirmationHandler()
  const disposeConfirmation = setConfirmationHandler(async function handleConfirmation(request) {
    const isScenarioInvocation =
      request.invocationId !== undefined && activeInvocationIds.has(request.invocationId)
    if (!isScenarioInvocation) {
      return previousConfirmationHandler
        ? (await previousConfirmationHandler(request)) === true
        : false
    }
    const approved = scenario.onConfirmation
      ? (await scenario.onConfirmation(request)) === true
      : false
    approvals.push({
      toolName: request.tool.name,
      input: request.input,
      reason: request.reason,
      approved
    })
    return approved
  })
  const unsubscribeEvents = subscribeWebMCPKitEvents(function trackConfirmations(event) {
    if (event.type !== 'confirmation-requested' && event.type !== 'confirmation-settled') return
    const detail = event.detail as ConfirmationEventDetail
    const id = detail.invocationId ?? detail.id
    if (!id || !activeInvocationIds.has(id)) return
    const existing = confirmationState.get(id) ?? { requested: false }
    if (event.type === 'confirmation-requested') {
      existing.requested = true
    } else {
      existing.requested = true
      existing.approved = detail.approved
    }
    confirmationState.set(id, existing)
  })

  let outcome: WebMCPScenarioRunState['outcome'] = 'limit_reached'
  let finalResolution: ToolResolution | undefined

  try {
    const resolver = createScriptedResolver({
      name: scenario.name,
      steps: scenario.steps
    })

    async function invokeStep(toolName: string, input: Record<string, unknown>) {
      const id = `scenario_${crypto.randomUUID()}`
      activeInvocationIds.add(id)
      try {
        const result: ToolInvocationResult = await invokeTool({
          id,
          toolName,
          input,
          source: 'resolver'
        })
        const confirmation = confirmationState.get(id)
        calls.push({
          toolName,
          input,
          result,
          confirmationRequested: confirmation?.requested ?? false,
          ...(confirmation?.approved !== undefined
            ? { confirmationApproved: confirmation.approved }
            : {})
        })
        return result
      } finally {
        activeInvocationIds.delete(id)
      }
    }

    for (let stepIndex = 0; stepIndex < maxSteps; stepIndex += 1) {
      const baseContext: ResolverContext =
        typeof scenario.context === 'function' ? await scenario.context() : (scenario.context ?? {})
      const availableTools = listAvailableTools().map(function toTool(entry) {
        return entry.tool
      })

      let resolution: ToolResolution
      try {
        resolution = await resolver.resolve(scenario.prompt, availableTools, {
          ...baseContext,
          completedActions: calls.map(function summarize(call) {
            return {
              toolName: call.toolName,
              input: call.input,
              status: call.result.status,
              code: call.result.code,
              output: call.result.output,
              error: call.result.error
            }
          })
        })
      } catch (error) {
        if (
          error instanceof ScriptedResolverError &&
          error.message === 'The scripted resolver has no response left.' &&
          calls.length > 0
        ) {
          outcome = 'completed'
          break
        }
        outcome = 'error'
        errors.push(getErrorMessage(error))
        break
      }

      finalResolution = resolution

      if (resolution.toolName === 'agent_reply' || resolution.toolName === 'pi_reply') {
        outcome = 'completed'
        break
      }
      if (resolution.toolName === 'needs_clarification') {
        outcome = 'needs_clarification'
        break
      }
      if (resolution.toolName === 'no_tools_match') {
        outcome = 'no_tools_match'
        break
      }
      if (resolution.toolName === 'tool_sequence') {
        for (const step of resolution.steps ?? []) {
          const result = await invokeStep(step.toolName, step.input)
          if (result.status !== 'success') break
        }
        continue
      }

      await invokeStep(resolution.toolName, resolution.input)
    }

    const runState: WebMCPScenarioRunState = {
      outcome,
      calls,
      approvals,
      ...(finalResolution ? { finalResolution } : {}),
      durationMs: Math.round(performance.now() - startedAt)
    }

    verifyScenarioAssertions(scenario, runState, errors)

    if (scenario.verifyState) {
      try {
        await scenario.verifyState(runState)
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error))
      }
    }

    return {
      ...runState,
      name: scenario.name,
      prompt: scenario.prompt,
      passed: errors.length === 0,
      errors
    }
  } finally {
    disposeConfirmation()
    unsubscribeEvents()
    registered?.unregister()
  }
}

function verifyScenarioAssertions(
  scenario: WebMCPScenario,
  state: WebMCPScenarioRunState,
  errors: string[]
): void {
  if (scenario.expectedOutcome !== undefined && state.outcome !== scenario.expectedOutcome) {
    errors.push(
      `Expected outcome "${scenario.expectedOutcome}" but scenario ended with "${state.outcome}".`
    )
  }

  if (scenario.expectedCalls) {
    if (state.calls.length !== scenario.expectedCalls.length) {
      errors.push(
        `Expected ${scenario.expectedCalls.length} tool call(s) but recorded ${state.calls.length}.`
      )
    }
    scenario.expectedCalls.forEach(function checkCall(expected, index) {
      const actual = state.calls[index]
      if (!actual) return
      verifyExpectedCall(expected, actual, index, errors)
    })
  }

  if (scenario.expectedApprovals) {
    if (state.approvals.length !== scenario.expectedApprovals.length) {
      errors.push(
        `Expected ${scenario.expectedApprovals.length} approval request(s) but recorded ${state.approvals.length}.`
      )
    }
    scenario.expectedApprovals.forEach(function checkApproval(expected, index) {
      const actual = state.approvals[index]
      if (!actual) return
      verifyExpectedApproval(expected, actual, index, errors)
    })
  }
}

function verifyExpectedCall(
  expected: WebMCPScenarioExpectedCall,
  actual: WebMCPScenarioRecordedCall,
  index: number,
  errors: string[]
): void {
  if (actual.toolName !== expected.toolName) {
    errors.push(
      `Expected call ${index + 1} toolName "${expected.toolName}" but got "${actual.toolName}".`
    )
  }
  if (expected.inputSubset && !isJsonSubset(actual.input, expected.inputSubset)) {
    errors.push(
      `Expected call ${index + 1} input to include ${stringifyStable(expected.inputSubset)} but got ${stringifyStable(actual.input)}.`
    )
  }
  if (expected.status !== undefined && actual.result.status !== expected.status) {
    errors.push(
      `Expected call ${index + 1} status "${expected.status}" but got "${actual.result.status}".`
    )
  }
  if (expected.code !== undefined && actual.result.code !== expected.code) {
    errors.push(
      `Expected call ${index + 1} code "${expected.code}" but got "${actual.result.code ?? 'undefined'}".`
    )
  }
  if (expected.stages) {
    for (const [stage, expectedStageStatus] of Object.entries(expected.stages)) {
      const actualStageStatus = actual.result.stages?.[stage as keyof typeof actual.result.stages]
      if (actualStageStatus !== expectedStageStatus) {
        errors.push(
          `Expected call ${index + 1} stage "${stage}" to be "${expectedStageStatus}" but got "${actualStageStatus ?? 'undefined'}".`
        )
      }
    }
  }
  if (expected.confirmation !== undefined) {
    const actualConfirmation = !actual.confirmationRequested
      ? 'none'
      : actual.confirmationApproved === true
        ? 'approved'
        : actual.confirmationApproved === false
          ? 'denied'
          : 'requested'
    if (
      expected.confirmation === 'requested'
        ? !actual.confirmationRequested
        : actualConfirmation !== expected.confirmation
    ) {
      errors.push(
        `Expected call ${index + 1} confirmation "${expected.confirmation}" but got "${actualConfirmation}".`
      )
    }
  }
}

function verifyExpectedApproval(
  expected: string | WebMCPScenarioExpectedApproval,
  actual: WebMCPScenarioApprovalRecord,
  index: number,
  errors: string[]
): void {
  const normalized: WebMCPScenarioExpectedApproval =
    typeof expected === 'string' ? { toolName: expected } : expected
  if (actual.toolName !== normalized.toolName) {
    errors.push(
      `Expected approval ${index + 1} toolName "${normalized.toolName}" but got "${actual.toolName}".`
    )
  }
  if (normalized.approved !== undefined && actual.approved !== normalized.approved) {
    errors.push(
      `Expected approval ${index + 1} approved=${normalized.approved} but got ${actual.approved}.`
    )
  }
  if (normalized.reason !== undefined && actual.reason !== normalized.reason) {
    errors.push(
      `Expected approval ${index + 1} reason "${normalized.reason}" but got "${actual.reason}".`
    )
  }
}
