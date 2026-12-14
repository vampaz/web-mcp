import type { RunPiReadProgramOptions, RunPiReadProgramResult } from './interfaces/host'

export { createPiRuntime } from './runtime'
export { createPiHarness } from './connection'
export { createRegistryToolHost } from './tool-host'

/** Runs a read-only Pi Code Mode program deterministically without a language model. */
export async function runPiReadProgram(
  code: string,
  options: RunPiReadProgramOptions = {}
): Promise<RunPiReadProgramResult> {
  const { executeStandaloneReadProgram } = await import('./code-mode')
  return executeStandaloneReadProgram(code, options)
}
export {
  deletePiConversations,
  listPiConversations,
  type PiConversationOwner
} from './conversations'
export { isPiError, PiFailure } from './errors'
export type * from './interfaces/controller'
export type * from './interfaces/session'
export type * from './interfaces/host'
