import { createStateMachine } from '../../core/src/state-machine'
import type { ChatOperationState, ChatOperationEvent } from './interfaces/chat-state'
import { transitionChatOperation } from './chat-state'
import type { LauncherUnreadEvent, LauncherUnreadState } from './unread-state'
import { transitionLauncherUnread } from './unread-state'
import type { PiController, PiSnapshot } from '@vampaz/webmcp-kit/pi'
import type {
  ChatStatus,
  WebMCPChatApprovalRequest,
  WebMCPChatElement,
  WebMCPChatLabels,
  WebMCPChatOptions
} from './interfaces/chat'
import { activityText, retryBlockedSinceLastUser, statusText, updateTranscript } from './render'
import { createLabels } from './labels'
import { ChatApproval } from './approval'
import { chatStyles, popupStyles } from './styles'
import { ChatPopup } from './popup'
import { icon } from './icon'
import { ChatSettings } from './settings'
import { ChatModelPicker } from './model-picker'

let instanceCount = 0
const defaultMessageLimit = 16000

/** Registers the <webmcp-chat> custom element once. Call it in browser code. */
export function defineWebMCPChat(): void {
  if (typeof customElements === 'undefined' || customElements.get('webmcp-chat')) return
  class ChatElement extends HTMLElement implements WebMCPChatElement {
    static get observedAttributes() {
      return ['mode', 'theme', 'placement', 'heading', 'placeholder']
    }
    private options?: WebMCPChatOptions
    private labels: WebMCPChatLabels = createLabels()
    private unsubscribe?: () => void
    private snapshot: PiSnapshot = { state: 'loading', messages: [] }
    private readonly operation = createStateMachine<ChatOperationState, ChatOperationEvent>(
      { kind: 'idle', revision: 0 },
      transitionChatOperation
    )

    private get sending() {
      return this.operation.state.kind === 'sending'
    }
    private get clearing() {
      return this.operation.state.kind === 'clearing'
    }
    private initiallyScrolled = false
    private latestId?: string
    private latestText?: string
    private activity = ''
    private statusNotice?: ChatStatus
    private panelNoticeText?: string
    private unread = false
    private readonly launcherUnread = createStateMachine<LauncherUnreadState, LauncherUnreadEvent>(
      'initial',
      transitionLauncherUnread
    )
    private readonly focusTrackers = new Set<() => boolean>()
    private readonly coarsePointer = matchMedia('(pointer: coarse)')
    private readonly root = this.attachShadow({ mode: 'open' })
    private readonly resizeObserver = new ResizeObserver(() => {
      if (!this.initiallyScrolled) this.update()
      else {
        if (this.snapshot.messages.length > 0 && this.nearEnd()) this.scrollToEnd()
        this.updateJump()
      }
    })
    private readonly instanceId = `webmcp-chat-${++instanceCount}`
    private readonly status: HTMLParagraphElement
    private readonly statusText: HTMLSpanElement
    private readonly panelNotice: HTMLDivElement
    private readonly panelNoticeSlot: HTMLSlotElement
    private readonly panelNoticeMessage: HTMLSpanElement
    private readonly transcript: HTMLDivElement
    private readonly log: HTMLDivElement
    private readonly list: HTMLOListElement
    private readonly empty: HTMLDivElement
    private readonly emptyText: HTMLParagraphElement
    private readonly working: HTMLParagraphElement
    private readonly workingText: HTMLSpanElement
    private readonly announcer: HTMLParagraphElement
    private readonly heading: HTMLHeadingElement
    private readonly messageLabel: HTMLLabelElement
    private readonly input: HTMLTextAreaElement
    private readonly sendButton: HTMLButtonElement
    private readonly stopButton: HTMLButtonElement
    private readonly stopText: HTMLSpanElement
    private readonly clearButton: HTMLButtonElement
    private readonly editButton: HTMLButtonElement
    private readonly retryButton: HTMLButtonElement
    private readonly suggestions: HTMLDivElement
    private readonly hint: HTMLParagraphElement
    private readonly limit: HTMLParagraphElement
    private readonly jumpButton: HTMLButtonElement
    private readonly popup: ChatPopup
    private readonly approval: ChatApproval
    private settings?: ChatSettings
    private picker?: ChatModelPicker

    constructor() {
      super()
      const id = this.instanceId
      this.root.innerHTML = `<style>${chatStyles}${popupStyles}</style>
        <div class="presentation">
        <section class="panel" part="panel" id="${id}-panel" aria-labelledby="${id}-title">
          <header part="header">
            <div class="identity"><slot name="identity"><span class="assistant-mark">${icon('M5 5h14v11H10l-5 4V5M9 9h6M9 12h4')}</span></slot><h2 id="${id}-title" part="title"></h2></div>
            <div class="header-actions"><slot name="header-actions"></slot><button class="icon-button" type="button" data-clear part="new-chat">${icon('M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M18.4 3.6a2 2 0 0 1 2.9 2.9L13 14.8l-3.8 1 1-3.8z')}</button></div>
          </header>
          <div class="conversation">
            <div class="panel-notice" part="notice" aria-live="polite" hidden><slot name="notice"><span></span></slot></div>
            <div class="transcript" part="transcript" tabindex="0" role="region"><div data-empty><slot name="empty"><p></p></slot></div><div class="suggestions"></div><div role="log"><ol></ol><p class="working" hidden aria-hidden="true"><span class="working-dots"><span></span><span></span><span></span></span><span class="working-text"></span></p></div><div class="approval-slot"></div></div>
            <p class="visually-hidden" aria-live="polite" data-activity></p>
            <button type="button" class="jump-latest" part="jump-latest" hidden></button>
          </div>
          <form class="composer" part="composer">
            <slot name="before-composer"></slot>
            <div class="message-box">
              <label class="visually-hidden" for="${id}-message"></label>
              <textarea id="${id}-message" part="textarea" rows="2" enterkeyhint="send"></textarea>
              <div class="composer-bar"><div class="composer-tools"></div><div class="actions"><button type="button" class="icon-button" data-stop part="stop">${icon('M7 7h10v10H7z')}<span class="visually-hidden"></span></button><button class="send icon-button" type="submit" part="send">${icon('M12 19V5M6 11l6-6 6 6')}</button></div></div>
            </div>
            <div class="composer-meta"><slot name="composer-meta"></slot><p class="status" part="status" role="status" aria-live="polite">${icon('M12 8v5M12 16h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0')}<span></span></p><button type="button" data-edit-last hidden></button><button type="button" data-retry-last hidden></button><p class="hint" id="${id}-hint"></p></div>
            <p class="limit" id="${id}-limit" hidden></p>
            <slot name="footer"></slot>
          </form>
        </section>
        </div>`
      this.heading = this.root.querySelector('h2')!
      this.status = this.root.querySelector('.status')!
      this.statusText = this.root.querySelector('.status span')!
      this.panelNotice = this.root.querySelector('.panel-notice')!
      this.panelNoticeSlot = this.root.querySelector('slot[name=notice]')!
      this.panelNoticeMessage = this.root.querySelector('.panel-notice span')!
      this.transcript = this.root.querySelector('.transcript')!
      this.log = this.root.querySelector('[role=log]')!
      this.list = this.root.querySelector('ol')!
      this.empty = this.root.querySelector('[data-empty]')!
      this.emptyText = this.root.querySelector('[data-empty] p')!
      this.working = this.root.querySelector('.working')!
      this.workingText = this.root.querySelector('.working-text')!
      this.announcer = this.root.querySelector('[data-activity]')!
      this.messageLabel = this.root.querySelector('label')!
      this.input = this.root.querySelector('textarea')!
      this.sendButton = this.root.querySelector('[type=submit]')!
      this.stopButton = this.root.querySelector('[data-stop]')!
      this.stopText = this.root.querySelector('[data-stop] span')!
      this.clearButton = this.root.querySelector('[data-clear]')!
      this.editButton = this.root.querySelector('[data-edit-last]')!
      this.retryButton = this.root.querySelector('[data-retry-last]')!
      this.suggestions = this.root.querySelector('.suggestions')!
      this.hint = this.root.querySelector('.hint')!
      this.limit = this.root.querySelector('.limit')!
      this.jumpButton = this.root.querySelector('.jump-latest')!
      this.root.querySelector('.panel')!.addEventListener('keydown', (event) => {
        this.picker?.handleKeydown(event as KeyboardEvent)
        this.settings?.handleKeydown(event as KeyboardEvent)
      })
      const identity = this.root.querySelector<HTMLSlotElement>('slot[name=identity]')!
      identity.addEventListener('slotchange', () => {
        // Slotted identity replaces the visible title; the heading still names the panel.
        this.heading.classList.toggle('visually-hidden', identity.assignedNodes().length > 0)
      })
      const empty = this.root.querySelector<HTMLSlotElement>('slot[name=empty]')!
      empty.addEventListener('slotchange', () => {
        // Application empty states own their layout; the default text stays centred.
        this.empty.toggleAttribute('data-custom', empty.assignedNodes().length > 0)
      })
      this.panelNoticeSlot.addEventListener('slotchange', () => {
        this.applyPanelNotice()
      })
      this.list.addEventListener('click', (event) => {
        const button = (event.target as Element).closest('[data-copy]')
        if (button) void this.copyReply(button.closest('li')!.dataset.id)
      })
      this.popup = new ChatPopup(
        this,
        this.root.querySelector('.presentation')!,
        this.root.querySelector('section')!,
        this.heading.id
      )
      this.approval = new ChatApproval(this.root.querySelector('.approval-slot')!, {
        getLabels: () => this.labels,
        getToolLabel: () => this.options?.toolLabel,
        onOpen: () => {
          this.picker?.close(false)
          this.settings?.setOpen(false)
          if (this.popup.isPopup && !this.popup.isOpen) this.popup.setOpen(true)
        },
        onResolve: (_approved, fromUser) => {
          if (fromUser && this.isConnected) this.input.focus({ preventScroll: true })
        }
      })
      this.root.querySelector('.composer')!.addEventListener('submit', (event) => {
        event.preventDefault()
        void this.send()
      })
      this.input.addEventListener('input', () => this.updateComposer())
      this.input.addEventListener('keydown', (event) => {
        // Touch keyboards keep Enter for new lines; the Send button submits.
        if (
          event.key === 'Enter' &&
          !event.shiftKey &&
          !event.isComposing &&
          !this.coarsePointer.matches
        ) {
          event.preventDefault()
          void this.send()
        }
      })
      this.stopButton.addEventListener('click', () => {
        void this.perform('stop')
      })
      this.clearButton.addEventListener('click', () => {
        this.clearButton.focus()
        void this.perform('clear')
      })
      this.editButton.addEventListener('click', () => {
        const text = this.lastUserText()
        if (text === undefined) return
        this.setDraft(text)
        this.input.focus()
        this.input.setSelectionRange(text.length, text.length)
      })
      this.retryButton.addEventListener('click', () => {
        const text = this.lastUserText()
        if (text === undefined) return
        this.input.value = text
        this.input.focus()
        this.updateComposer()
        void this.send()
      })
      this.addEventListener('webmcp-chat-toggle', (event) => {
        if (!(event as CustomEvent<{ open: boolean }>).detail.open) return
        this.launcherUnread.send('opened')
        this.popup.setUnread(false)
      })
      this.transcript.addEventListener('scroll', () => this.updateJump())
      this.jumpButton.addEventListener('click', () => {
        this.scrollToEnd()
        this.transcript.focus({ preventScroll: true })
        this.updateJump()
      })
      this.applyLabels()
      this.update()
    }

    connectedCallback() {
      this.popup.connect()
      this.resizeObserver.observe(this.transcript)
      this.connect()
    }
    attributeChangedCallback() {
      this.applyStaticOptions()
    }
    disconnectedCallback() {
      this.popup.disconnect()
      queueMicrotask(() => {
        if (this.isConnected) return
        this.picker?.close(false)
        this.approval.cancel()
        this.operation.send({ type: 'reset' }, () => {
          this.resizeObserver.disconnect()
          for (const finish of this.focusTrackers) finish()
          this.unsubscribe?.()
          this.unsubscribe = undefined
        })
      })
    }

    get controller(): PiController | undefined {
      return this.options?.controller
    }
    set controller(controller: PiController | undefined) {
      this.configure({ ...this.options, controller })
    }
    get notice(): string | undefined {
      return this.panelNoticeText
    }
    set notice(notice: string | undefined) {
      this.panelNoticeText = notice
      if (this.options) this.options = { ...this.options, notice }
      this.applyPanelNotice()
    }

    open() {
      this.popup.setOpen(true)
    }
    close() {
      this.popup.setOpen(false)
    }
    toggle() {
      this.popup.toggle()
    }
    focusComposer() {
      this.picker?.close(false)
      this.settings?.setOpen(false)
      if (this.dataset.mode === 'popup' && !this.popup.isOpen) this.popup.setOpen(true)
      else this.input.focus()
    }
    openSettings() {
      if (!this.settings) return
      this.picker?.close(false)
      if (this.dataset.mode === 'popup' && !this.popup.isOpen) this.popup.setOpen(true)
      this.settings.setOpen(true, true)
    }
    openModelPicker() {
      if (!this.picker) return
      this.settings?.setOpen(false)
      if (this.dataset.mode === 'popup' && !this.popup.isOpen) this.popup.setOpen(true)
      this.picker.open()
    }
    setDraft(text: string) {
      this.input.value = text
      this.updateComposer()
    }
    requestApproval(request: WebMCPChatApprovalRequest): Promise<boolean> {
      if (!this.isConnected) return Promise.resolve(false)
      return this.approval.request(request)
    }

    configure(options: WebMCPChatOptions = {}) {
      const previousController = this.options?.controller
      const nextController = options.controller
      if (previousController !== nextController) {
        if (previousController) {
          this.input.value = ''
          this.approval.cancel()
          this.statusNotice = undefined
          this.unread = false
          this.launcherUnread.send('reset')
          this.popup.setUnread(false)
          for (const finish of this.focusTrackers) finish()
        }
        this.list.replaceChildren()
        this.transcript.scrollTop = 0
        this.snapshot = nextController
          ? nextController.getSnapshot()
          : { state: 'idle', messages: [] }
        this.initiallyScrolled = false
        this.latestId = this.latestText = undefined
        this.operation.send({ type: 'reset' })
      } else if (!nextController) {
        this.snapshot = { state: 'idle', messages: [] }
      }
      this.unsubscribe?.()
      this.unsubscribe = undefined
      this.options = { ...options }
      this.panelNoticeText = options.notice
      this.labels = createLabels(options.labels, options.locale)
      this.applyStaticOptions()
      this.applyLabels()
      this.applyPanelNotice()
      if (options.settings) {
        const panel = this.root.querySelector<HTMLElement>('.panel')!
        this.settings ??= new ChatSettings(panel)
        this.settings.configure(options.settings, this.labels)
        this.picker ??= new ChatModelPicker(panel, (open) => {
          this.dispatchEvent(
            new CustomEvent('webmcp-chat-model-picker-toggle', {
              detail: { open },
              bubbles: true,
              composed: true
            })
          )
        })
        this.picker.configure(options.settings, this.labels)
      } else {
        this.picker?.destroy()
        this.picker = undefined
        this.settings?.destroy()
        this.settings = undefined
      }
      this.emptyText.textContent =
        options.emptyState ?? 'Ask a question or choose a suggestion to start.'
      this.suggestions.replaceChildren()
      for (const prompt of options.suggestedPrompts ?? []) {
        const button = document.createElement('button')
        button.type = 'button'
        button.setAttribute('part', 'suggestion')
        button.textContent = prompt
        button.addEventListener('click', () => {
          if (this.options?.suggestionAction === 'send' && this.options.controller) {
            this.input.value = prompt
            this.input.focus()
            this.updateComposer()
            void this.send()
            return
          }
          this.setDraft(prompt)
          this.input.focus()
        })
        this.suggestions.append(button)
      }
      if (this.isConnected) this.connect()
      this.update()
    }

    private applyLabels() {
      const labels = this.labels
      this.clearButton.setAttribute('aria-label', labels.newChat)
      this.clearButton.title = labels.newChat
      this.sendButton.setAttribute('aria-label', labels.send)
      this.sendButton.title = labels.send
      this.stopText.textContent = labels.stop
      this.transcript.setAttribute('aria-label', labels.conversation)
      this.log.setAttribute('aria-label', labels.conversation)
      this.messageLabel.textContent = labels.message
      this.hint.textContent = labels.hint
      this.editButton.textContent = labels.editLastMessage
      this.retryButton.textContent = labels.retry
    }

    private applyStaticOptions() {
      if (!this.options) return
      const mode = this.options.mode ?? this.attributeValue('mode')
      const theme = this.options.theme ?? this.attributeValue('theme')
      const placement = this.options.placement ?? this.attributeValue('placement')
      this.dataset.theme =
        theme === 'dark' || theme === 'auto' ? theme : theme === 'light' ? 'light' : 'light'
      const heading = this.options.title ?? this.attributeValue('heading') ?? 'Assistant'
      this.heading.textContent = heading
      this.input.placeholder =
        this.options.placeholder ?? this.attributeValue('placeholder') ?? 'Ask the assistant'
      this.popup.configure(
        mode === 'popup' ? 'popup' : 'inline',
        heading,
        this.labels,
        placement === 'start' ? 'start' : 'end',
        this.options.persistKey
      )
      this.popup.setUnread(
        this.launcherUnread.state === 'unread' && this.popup.isPopup && !this.popup.isOpen
      )
    }

    private attributeValue(name: string): string | undefined {
      return this.getAttribute(name)?.trim() || undefined
    }

    private applyPanelNotice() {
      const text = this.panelNoticeText?.trim() ?? ''
      this.panelNoticeMessage.textContent = text
      const hasSlotted = this.panelNoticeSlot
        .assignedNodes()
        .some((node) => Boolean(node.textContent?.trim()) || node.nodeType === Node.ELEMENT_NODE)
      this.panelNotice.hidden = !text && !hasSlotted
    }

    private connect() {
      this.unsubscribe?.()
      if (this.options?.controller)
        this.unsubscribe = this.options.controller.subscribe((snapshot) => this.update(snapshot))
    }

    private update(snapshot = this.snapshot) {
      const previousSnapshot = this.snapshot
      const stateChanged = snapshot.state !== this.snapshot.state
      const cleared = this.snapshot.messages.length > 0 && snapshot.messages.length === 0
      const nearEnd = this.snapshot.messages.length === 0 || this.nearEnd()
      this.snapshot = snapshot
      this.updateLauncherUnread(previousSnapshot, snapshot)
      const latest = snapshot.messages.at(-1)
      if ((latest?.id !== this.latestId || latest?.text !== this.latestText) && !nearEnd)
        this.unread = true
      this.latestId = latest?.id
      this.latestText = latest?.text
      const changed = updateTranscript(
        this.list,
        snapshot.messages,
        this.options?.assistantLabel ?? 'Assistant',
        this.labels,
        this.options?.renderMessage,
        {
          toolLabel: this.options?.toolLabel,
          toolDetails: this.options?.toolDetails
        }
      )
      const working = this.isWorking()
      const activity = working
        ? activityText(snapshot.activity, this.labels, this.options?.toolLabel)
        : ''
      const kind = working ? (snapshot.activity?.kind ?? 'resolving') : ''
      const indicatorChanged = this.working.hidden === working || activity !== this.activity
      // Operation notices describe the conversation they followed; drop them once it changes.
      if (stateChanged || changed || indicatorChanged) this.statusNotice = undefined
      this.empty.hidden = snapshot.messages.length > 0 || working
      if (this.working.hidden === working) {
        this.working.hidden = !working
      }
      if (this.working.dataset.kind !== kind) this.working.dataset.kind = kind
      if (activity !== this.activity) {
        this.activity = activity
        this.workingText.textContent = activity
        this.announcer.textContent = activity
      }
      const busy = String(this.isBusy())
      if (this.list.getAttribute('aria-busy') !== busy) this.list.setAttribute('aria-busy', busy)
      this.updateStatus()
      this.updateComposer()
      if (cleared) this.transcript.scrollTop = 0
      if (
        this.isConnected &&
        (!this.initiallyScrolled || ((changed || indicatorChanged) && nearEnd))
      ) {
        if (snapshot.messages.length > 0) this.scrollToEnd()
        this.initiallyScrolled = snapshot.state !== 'loading' && this.transcript.clientHeight > 0
      }
      this.updateJump()
    }

    private updateStatus() {
      const status: ChatStatus = this.clearing
        ? { text: this.labels.status.startingNewChat }
        : (this.statusNotice ??
          (this.isWorking() && !this.snapshot.error
            ? { text: '' }
            : statusText(this.snapshot, this.labels)))
      if (this.statusText.textContent !== status.text) this.statusText.textContent = status.text
      if (status.tone) this.status.dataset.tone = status.tone
      else delete this.status.dataset.tone
    }

    private showNotice(text: string, tone?: ChatStatus['tone']) {
      this.statusNotice = { text, tone }
      this.updateStatus()
    }

    private async copyReply(id: string | undefined) {
      const message = this.snapshot.messages.find((item) => item.id === id)
      if (!message) return
      try {
        await navigator.clipboard.writeText(message.text)
        this.showNotice(this.labels.copied)
      } catch {
        this.showNotice(this.labels.copyFailed, 'error')
      }
    }

    private updateComposer() {
      const snapshot = this.snapshot
      const length = this.input.value.length
      const max = this.options?.maxMessageLength ?? defaultMessageLimit
      const busy = this.isBusy()
      const hasController = Boolean(this.options?.controller)
      const disabled = !this.options || this.options.disabled || snapshot.state === 'closed'
      const tooLong = length > max
      const coarse = this.coarsePointer.matches
      this.suggestions.hidden = snapshot.messages.length > 0 || length > 0 || busy
      this.input.disabled = Boolean(disabled || this.clearing || snapshot.state === 'loading')
      this.input.setAttribute('aria-invalid', String(tooLong))
      this.limit.hidden = length < max * 0.9
      if (!this.limit.hidden)
        this.limit.textContent = tooLong
          ? this.labels.tooLong(length, max)
          : this.labels.characterCount(length, max)
      // Describe only visible help, so screen readers skip the hidden limit and touch hint.
      const describedBy = [coarse ? '' : this.hint.id, this.limit.hidden ? '' : this.limit.id]
        .filter(Boolean)
        .join(' ')
      if ((this.input.getAttribute('aria-describedby') ?? '') !== describedBy) {
        if (describedBy) this.input.setAttribute('aria-describedby', describedBy)
        else this.input.removeAttribute('aria-describedby')
      }
      const enterKey = coarse ? 'enter' : 'send'
      if (this.input.getAttribute('enterkeyhint') !== enterKey)
        this.input.setAttribute('enterkeyhint', enterKey)
      this.sendButton.disabled = Boolean(
        !hasController || disabled || busy || tooLong || !this.input.value.trim()
      )
      this.stopButton.disabled = Boolean(!hasController || disabled || snapshot.state !== 'running')
      this.stopButton.hidden = !['running', 'stopping'].includes(snapshot.state)
      // Stop takes the Send position while a turn runs.
      this.sendButton.hidden = !this.stopButton.hidden
      this.clearButton.disabled = Boolean(
        !hasController ||
        disabled ||
        busy ||
        (!snapshot.messages.length && !length && !['error', 'interrupted'].includes(snapshot.state))
      )
      this.editButton.hidden = !this.turnFailed() || length > 0 || this.lastUserText() === undefined
      this.editButton.disabled = Boolean(!hasController || disabled || this.clearing)
      this.retryButton.hidden = !this.canRetry()
      this.retryButton.disabled = Boolean(!hasController || disabled || this.clearing)
      for (const button of this.suggestions.querySelectorAll('button'))
        button.disabled = Boolean(disabled || busy)
    }

    private updateLauncherUnread(previous: PiSnapshot, next: PiSnapshot) {
      if (this.launcherUnread.state === 'initial' && next.state !== 'loading')
        this.launcherUnread.send('baseline')
      else if (this.launcherUnread.state === 'read' && this.popup.isPopup && !this.popup.isOpen) {
        const previousAssistant = new Set(
          previous.messages
            .filter(function assistant(message) {
              return message.role === 'assistant'
            })
            .map(function id(message) {
              return message.id
            })
        )
        const newAssistant = next.messages.some(function assistant(message) {
          return message.role === 'assistant' && !previousAssistant.has(message.id)
        })
        const wasWorking = previous.state === 'running' || previous.state === 'stopping'
        const ended = wasWorking && !['running', 'stopping'].includes(next.state)
        if (newAssistant || ended) this.launcherUnread.send('arrived')
      }
      this.popup.setUnread(
        this.launcherUnread.state === 'unread' && this.popup.isPopup && !this.popup.isOpen
      )
    }

    private isWorking() {
      const state = this.snapshot.state
      if (state === 'running' || state === 'stopping') return true
      if (state === 'interrupted' || state === 'error' || state === 'closed') return false
      return this.sending
    }

    private isBusy() {
      return (
        this.sending ||
        this.clearing ||
        ['running', 'stopping', 'loading'].includes(this.snapshot.state)
      )
    }

    private turnFailed() {
      const { state, error, messages } = this.snapshot
      if (this.isWorking()) return false
      return (
        state === 'interrupted' ||
        state === 'error' ||
        (state === 'idle' && Boolean(error || messages.at(-1)?.failed))
      )
    }

    private canRetry() {
      const { error, messages } = this.snapshot
      if (!this.turnFailed() || this.input.value.length > 0) return false
      if (error?.actionMayHaveRun || error?.code === 'action_denied') return false
      let lastUser = -1
      for (let index = messages.length - 1; index >= 0; index--)
        if (messages[index].role === 'user') {
          lastUser = index
          break
        }
      if (lastUser < 0) return false
      return !retryBlockedSinceLastUser(messages)
    }

    private lastUserText() {
      const messages = this.snapshot.messages
      for (let index = messages.length - 1; index >= 0; index--)
        if (messages[index].role === 'user') return messages[index].text
      return undefined
    }

    private nearEnd() {
      return (
        this.transcript.scrollHeight - this.transcript.scrollTop - this.transcript.clientHeight < 64
      )
    }

    private scrollToEnd() {
      this.transcript.scrollTop = this.transcript.scrollHeight
    }

    private updateJump() {
      const nearEnd = this.nearEnd()
      if (nearEnd) this.unread = false
      this.jumpButton.hidden = nearEnd || this.snapshot.messages.length === 0
      const text = this.unread ? this.labels.newMessages : this.labels.jumpToLatest
      if (this.jumpButton.textContent !== text) this.jumpButton.textContent = text
    }

    private async send() {
      const controller = this.options?.controller
      if (!controller || this.sendButton.disabled) return
      const draft = this.input.value
      const text = draft.trim()
      const revision = this.operation.state.revision
      const previousMessages = new Set(
        this.snapshot.messages.map(function id(message) {
          return message.id
        })
      )
      const finishFocus = this.trackFocus()
      const focusComposer = this.root.activeElement === this.sendButton
      let errorText: string | undefined
      let failed = false
      const request = this.operation.act({ type: 'send' }, () => {
        this.input.value = ''
        this.statusNotice = undefined
        this.update()
        if (focusComposer) this.input.focus()
        this.dispatchEvent(
          new CustomEvent('webmcp-chat-send', { detail: { text }, bubbles: true, composed: true })
        )
        try {
          return controller.send(text)
        } catch (error) {
          return Promise.reject(error)
        }
      })
      if (!request.accepted) {
        finishFocus()
        return
      }
      try {
        const outcome = await request.value
        errorText = outcome.error?.message
        failed = outcome.status !== 'completed'
      } catch (error) {
        failed = true
        if (revision === this.operation.state.revision)
          errorText = error instanceof Error ? error.message : 'The message could not be sent.'
      } finally {
        const restoreFocus = finishFocus()
        if (revision === this.operation.state.revision) {
          this.operation.send({
            type: 'settle',
            operation: 'sending',
            revision
          })
          const recorded = this.snapshot.messages.some(function sent(message) {
            return (
              message.role === 'user' && message.text === text && !previousMessages.has(message.id)
            )
          })
          if (failed && !recorded && !this.input.value) this.input.value = draft
          this.update()
          if (errorText && !this.snapshot.error) this.showNotice(errorText, 'error')
          if (restoreFocus && this.isConnected) this.input.focus()
        }
      }
    }

    private trackFocus() {
      const controls = new Set<EventTarget>([
        this.input,
        this.sendButton,
        this.stopButton,
        this.clearButton
      ])
      let retained = this.root.activeElement !== null && controls.has(this.root.activeElement)
      const document = this.ownerDocument
      const root = this.root
      const trackers = this.focusTrackers
      function moved(event: Event) {
        if (!controls.has(event.composedPath()[0])) retained = false
      }
      document.addEventListener('focusin', moved, true)
      document.addEventListener('pointerdown', moved, true)
      root.addEventListener('focusin', moved)
      function finish() {
        document.removeEventListener('focusin', moved, true)
        document.removeEventListener('pointerdown', moved, true)
        root.removeEventListener('focusin', moved)
        trackers.delete(finish)
        return retained
      }
      trackers.add(finish)
      return finish
    }

    private async perform(action: 'stop' | 'clear') {
      const controller = this.options?.controller
      if (!controller || (action === 'clear' && this.clearButton.disabled)) return
      const revision = this.operation.state.revision
      const finishFocus = this.trackFocus()
      let errorText: string | undefined
      const request =
        action === 'clear'
          ? this.operation.act({ type: 'clear' }, () => {
              this.statusNotice = undefined
              this.update()
              try {
                return controller.clear()
              } catch (error) {
                return Promise.reject(error)
              }
            })
          : undefined
      if (request && !request.accepted) {
        finishFocus()
        return
      }
      if (action === 'stop') this.update()
      try {
        if (request?.accepted) await request.value
        else await controller.stop()
      } catch (error) {
        errorText = (error instanceof Error && error.message) || 'The operation failed.'
      } finally {
        const restoreFocus = finishFocus()
        if (revision === this.operation.state.revision) {
          if (action === 'clear')
            this.operation.send({
              type: 'settle',
              operation: 'clearing',
              revision
            })
          if (action === 'clear' && !errorText) this.input.value = ''
          this.update()
          if (errorText) this.showNotice(errorText, 'error')
          else if (action === 'clear') this.showNotice(this.labels.status.newChatStarted)
          if (restoreFocus && this.isConnected) this.input.focus()
        }
      }
    }
  }
  customElements.define('webmcp-chat', ChatElement)
}
