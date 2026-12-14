import type {
  JsonSchema,
  ResolverContext,
  ToolAnnotations,
  ToolInvocationResult,
  WebMCPTool
} from '@vampaz/webmcp-kit'

export interface PiToolDescription {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations?: ToolAnnotations
}

export interface RegistryToolHostOptions {
  /** Limits discovery and invocation to tools intended for this agent. */
  include?(tool: WebMCPTool): boolean
}

export interface PiToolCatalog {
  revision: string
  tools: PiToolDescription[]
}

export type PiToolPhase = 'approval' | 'running'

export interface PiReadProgramSummary {
  programId: string
  nestedReads: number
  processedRecords: number
  intermediateBytes: number
  resultBytes: number
  durationMs: number
  blockedMutations: number
}

export interface RunPiReadProgramOptions {
  host?: PiToolHost
  /** Limits discovery and invocation when using the default registry tool host. */
  include?: RegistryToolHostOptions['include']
  signal?: AbortSignal
  parentInvocationId?: string
}

export interface RunPiReadProgramResult {
  result: ToolInvocationResult
  summary: PiReadProgramSummary
}

export interface PiToolHost {
  discover(signal: AbortSignal): Promise<PiToolCatalog>
  context(signal: AbortSignal): Promise<ResolverContext>
  invoke(
    call: {
      name: string
      input: Record<string, unknown>
      revision: string
      /** Adds approval for this call after untrusted content entered the turn or for consequential tools. */
      requireApproval?: boolean
      /** Optional approval reason override when `requireApproval` is set. */
      approvalReason?: string
      /** Optional parent invocation ID (e.g. a Code Mode program) for trace grouping. */
      parentInvocationId?: string
    },
    signal: AbortSignal,
    /** Optional progress for UI activity; hosts without approval phases may ignore it. */
    progress?: (phase: PiToolPhase) => void
  ): Promise<ToolInvocationResult>
}
