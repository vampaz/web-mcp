import type { ConfirmationRequest, ResolverContext, ToolResolver } from '@vampaz/webmcp-kit'
import type { PiController, PiLimits, PiSession } from '@vampaz/webmcp-kit/pi'
import type { WebMCPChatElement, WebMCPChatOptions } from '@vampaz/webmcp-kit/chat'

export interface MountAssistantOptions {
  container?: HTMLElement
  element?: WebMCPChatElement
  session: PiSession
  resolver: ToolResolver
  context?: () => ResolverContext | Promise<ResolverContext>
  /** Allow Pi to combine read-only tools in a program. Defaults to true. */
  codeMode?: boolean
  limits?: PiLimits
  onCancel?: () => void
  /** Render assistant replies as safe Markdown using `@vampaz/webmcp-kit/chat/markdown`. */
  markdown?: boolean
  /** Chat options except the controller, which the assistant creates. */
  chat?: Omit<WebMCPChatOptions, 'controller'>
}

export interface MountedAssistant {
  /** Resolves after mounting or a late teardown; rejects after cleanup if initialization fails. */
  ready: Promise<void>
  /**
   * Removes the element and destroys the controller. Waits for pending initialization and
   * any late controller cleanup. Repeated calls return the same promise; cleanup failure rejects it.
   */
  destroy(): Promise<void>
  /** Updates the resolver used by the assistant controller. */
  setResolver(resolver: ToolResolver): void
  /** Reconfigures the mounted chat element options while keeping the assistant controller. */
  configureChat(options: Partial<Omit<WebMCPChatOptions, 'controller'>>): void
  readonly element: WebMCPChatElement | undefined
  readonly controller: PiController | undefined
}

export interface DialogApproval {
  confirm(request: ConfirmationRequest): Promise<boolean>
  cancel(): void
}
