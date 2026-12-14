import type {
  ConfirmationRequest,
  ResolverContext,
  ToolInvocationErrorCode,
  ToolInvocationResult,
  ToolInvocationStages,
  ToolResolution,
  WebMCPTool
} from '@vampaz/webmcp-kit'
import type { ScriptedResolverStep } from '../scripted-resolver'

export interface WebMCPScenarioExpectedCall {
  toolName: string
  inputSubset?: Record<string, unknown>
  status?: ToolInvocationResult['status']
  code?: ToolInvocationErrorCode
  stages?: Partial<ToolInvocationStages>
  confirmation?: 'requested' | 'approved' | 'denied' | 'none'
}

export interface WebMCPScenarioExpectedApproval {
  toolName: string
  approved?: boolean
  reason?: string
}

export interface WebMCPScenario {
  name: string
  prompt: string
  /** Optional tools to register temporarily for this scenario; existing registered tools remain active. */
  tools?: readonly WebMCPTool[]
  /** Static or dynamic context passed to the scripted resolver on each step. */
  context?: ResolverContext | (() => ResolverContext | Promise<ResolverContext>)
  /** Scripted resolver steps executed via `createScriptedResolver`. */
  steps: readonly ScriptedResolverStep[]
  /** Optional confirmation handler for tools requiring approval; defaults to rejecting. */
  onConfirmation?: (request: ConfirmationRequest) => boolean | Promise<boolean>
  /** Maximum resolver iterations before stopping; defaults to `Math.max(steps.length + 2, 12)`. */
  maxSteps?: number
  /** Expected tool invocations in execution order. */
  expectedCalls?: readonly WebMCPScenarioExpectedCall[]
  /** Expected confirmation requests in order. */
  expectedApprovals?: readonly (string | WebMCPScenarioExpectedApproval)[]
  /** Expected final scenario outcome. */
  expectedOutcome?: WebMCPScenarioRunState['outcome']
  /** Optional final application-state assertion run after scenario execution. */
  verifyState?: (result: WebMCPScenarioRunState) => void | Promise<void>
}

export interface WebMCPScenarioRecordedCall {
  toolName: string
  input: Record<string, unknown>
  result: ToolInvocationResult
  confirmationRequested: boolean
  confirmationApproved?: boolean
}

export interface WebMCPScenarioApprovalRecord {
  toolName: string
  input: unknown
  reason: string
  approved: boolean
}

export interface WebMCPScenarioRunState {
  outcome: 'completed' | 'needs_clarification' | 'no_tools_match' | 'error' | 'limit_reached'
  calls: readonly WebMCPScenarioRecordedCall[]
  approvals: readonly WebMCPScenarioApprovalRecord[]
  finalResolution?: ToolResolution
  durationMs: number
}

export interface WebMCPScenarioResult extends WebMCPScenarioRunState {
  name: string
  prompt: string
  passed: boolean
  errors: string[]
}
