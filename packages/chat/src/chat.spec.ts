import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PiController, PiSnapshot, PiTurnOutcome } from '@vampaz/webmcp-kit/pi'
import { defineWebMCPChat } from './chat'
import type { WebMCPChatElement } from './interfaces/chat'

defineWebMCPChat()
let coarsePointer = false
beforeEach(function layout() {
  coarsePointer = false
  vi.stubGlobal(
    'ResizeObserver',
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    }
  )
  vi.stubGlobal('matchMedia', function matchMedia(query: string) {
    return {
      get matches() {
        return query === '(pointer: coarse)' && coarsePointer
      }
    }
  })
})
afterEach(function cleanup() {
  document.body.replaceChildren()
  localStorage.clear()
  vi.unstubAllGlobals()
})

function controller() {
  let snapshot: PiSnapshot = { state: 'idle', messages: [] }
  const listeners = new Set<(value: PiSnapshot) => void>()
  const api: PiController = {
    getSnapshot() {
      return snapshot
    },
    subscribe(listener) {
      listeners.add(listener)
      listener(snapshot)
      return function remove() {
        listeners.delete(listener)
      }
    },
    send: vi.fn(async function send() {
      return { status: 'completed' as const }
    }),
    stop: vi.fn(async function stop() {}),
    clear: vi.fn(async function clear() {}),
    refresh: vi.fn(async function refresh() {}),
    destroy: vi.fn(async function destroy() {})
  }
  return {
    api,
    listeners,
    publish(next: PiSnapshot) {
      snapshot = next
      for (const listener of listeners) listener(next)
    }
  }
}
function mount(api: PiController) {
  const element = document.createElement('webmcp-chat') as WebMCPChatElement
  element.configure({
    controller: api,
    title: 'Test assistant',
    suggestedPrompts: ['Read the counter']
  })
  document.body.append(element)
  const presentation = element.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  presentation.showPopover = vi.fn()
  presentation.hidePopover = vi.fn()
  return element
}

it('switches presentation without replacing the controller, transcript, or draft', function popup() {
  const fixture = controller()
  const element = mount(fixture.api)
  fixture.publish({
    state: 'idle',
    messages: [{ id: 'a', role: 'assistant', text: 'Saved reply' }]
  })
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Unsent question'
  const message = element.shadowRoot!.querySelector('li')!
  element.configure({ controller: fixture.api, mode: 'popup', title: 'Ask this page' })
  const launcher = element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!
  const panel = element.shadowRoot!.querySelector('section')!
  expect(panel.getAttribute('role')).toBe('dialog')
  expect(panel.hidden).toBe(true)
  expect(launcher.getAttribute('aria-label')).toBe('Open Ask this page')
  launcher.click()
  expect(panel.hidden).toBe(false)
  expect(element.shadowRoot!.activeElement).toBe(input)
  panel.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })
  )
  expect(panel.hidden).toBe(false)
  panel.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  )
  expect(panel.hidden).toBe(true)
  expect(element.shadowRoot!.activeElement).toBe(launcher)
  launcher.click()
  element.configure({ controller: fixture.api, mode: 'inline' })
  expect(panel.hidden).toBe(false)
  expect(panel.hasAttribute('role')).toBe(false)
  expect(launcher.hidden).toBe(true)
  expect(input.value).toBe('Unsent question')
  expect(element.shadowRoot!.querySelector('li')).toBe(message)
  expect(fixture.listeners.size).toBe(1)
  expect(fixture.api.stop).not.toHaveBeenCalled()
  expect(fixture.api.destroy).not.toHaveBeenCalled()
})

it('removes popup observers and listeners on disconnect and reconnects closed', async function lifecycle() {
  const fixture = controller()
  const element = mount(fixture.api)
  const presentation = element.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  const remove = vi.spyOn(window, 'removeEventListener')
  element.configure({ controller: fixture.api, mode: 'popup' })
  element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!.click()
  element.remove()
  expect(presentation.hidePopover).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(presentation.hidePopover).toHaveBeenCalledOnce()
  expect(remove).toHaveBeenCalledWith('resize', expect.any(Function))
  expect(fixture.listeners.size).toBe(0)
  document.body.append(element)
  expect(presentation.showPopover).toHaveBeenCalledTimes(2)
  expect(element.shadowRoot!.querySelector('section')!.hidden).toBe(true)
  expect(element.shadowRoot!.querySelector('.launcher')!.getAttribute('aria-expanded')).toBe(
    'false'
  )
  expect(fixture.listeners.size).toBe(1)
  remove.mockRestore()
})

it('uses a fake controller with no Pi runtime and keeps model text inert', function test() {
  const fixture = controller()
  const element = mount(fixture.api)
  fixture.publish({
    state: 'idle',
    messages: [{ id: 'a', role: 'assistant', text: '<img src=x onerror=alert(1)>' }]
  })
  expect(element.shadowRoot!.querySelector('img')).toBeNull()
  expect(element.shadowRoot!.querySelector('ol')!.textContent).toContain('<img')
  expect(element.shadowRoot!.textContent).not.toMatch(/API key|Provider settings|Model settings/)
  expect(fixture.api.destroy).not.toHaveBeenCalled()
})

it('sends on Enter, keeps Shift+Enter, and ignores composition', async function test() {
  const fixture = controller()
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Hello'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, cancelable: true })
  )
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, cancelable: true })
  )
  expect(fixture.api.send).not.toHaveBeenCalled()
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  expect(fixture.api.send).toHaveBeenCalledWith('Hello')
  await Promise.resolve()
})

it('disconnects subscriptions and replaces controllers without destroying either', async function test() {
  const first = controller()
  const second = controller()
  const element = mount(first.api)
  first.publish({
    state: 'idle',
    messages: [{ id: 'shared', role: 'assistant', text: 'Previous account message' }]
  })
  second.publish({
    state: 'idle',
    messages: [{ id: 'shared', role: 'tool', toolName: 'read', text: 'New account result' }]
  })
  element.shadowRoot!.querySelector('textarea')!.value = 'Previous account draft'
  expect(first.listeners.size).toBe(1)
  element.configure({ controller: second.api, title: 'Replacement', disabled: true })
  expect(first.listeners.size).toBe(0)
  expect(element.shadowRoot!.querySelector('textarea')!.value).toBe('')
  expect(element.shadowRoot!.querySelector('details')!.open).toBe(false)
  expect(element.shadowRoot!.textContent).not.toContain('Previous account message')
  expect(second.listeners.size).toBe(1)
  expect(element.shadowRoot!.querySelector('textarea')!.disabled).toBe(true)
  element.remove()
  await Promise.resolve()
  expect(second.listeners.size).toBe(0)
  document.body.append(element)
  expect(second.listeners.size).toBe(1)
  expect(first.api.destroy).not.toHaveBeenCalled()
})

it('keeps a rejected controller operation visible after rendering settles', async function test() {
  const fixture = controller()
  vi.mocked(fixture.api.send).mockRejectedValueOnce(new Error('Controller request failed'))
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Hello'
  input.dispatchEvent(new Event('input'))
  element
    .shadowRoot!.querySelector('form')!
    .dispatchEvent(new Event('submit', { cancelable: true }))
  await vi.waitFor(function visible() {
    expect(element.shadowRoot!.querySelector('[role=status]')!.textContent).toBe(
      'Controller request failed'
    )
    expect(input.value).toBe('Hello')
  })
})

it('restores a rejected draft but does not duplicate a message already recorded', async function test() {
  const fixture = controller()
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  const error = {
    code: 'conversation_busy' as const,
    message: 'Another tab is using this conversation.'
  }
  vi.mocked(fixture.api.send).mockImplementationOnce(async function reject() {
    fixture.publish({ state: 'error', messages: [], error })
    return { status: 'error', error }
  })
  input.value = '  Keep this draft  '
  input.dispatchEvent(new Event('input'))
  element.shadowRoot!.querySelector<HTMLButtonElement>('[type=submit]')!.click()
  await vi.waitFor(function restored() {
    expect(input.value).toBe('  Keep this draft  ')
  })
  vi.mocked(fixture.api.send).mockImplementationOnce(async function accepted() {
    fixture.publish({
      state: 'error',
      messages: [{ id: 'new', role: 'user', text: 'Keep this draft' }],
      error
    })
    return { status: 'error', error }
  })
  element.shadowRoot!.querySelector<HTMLButtonElement>('[type=submit]')!.click()
  await Promise.resolve()
  expect(input.value).toBe('')
})

it.each(['new draft', 'new controller'])(
  'preserves a %s when an old send rejects',
  async function test(change) {
    const fixture = controller()
    let reject!: (error: Error) => void
    vi.mocked(fixture.api.send).mockReturnValueOnce(
      new Promise(function pending(_resolve, fail) {
        reject = fail
      })
    )
    const element = mount(fixture.api)
    const input = element.shadowRoot!.querySelector('textarea')!
    input.value = 'Old draft'
    input.dispatchEvent(new Event('input'))
    element.shadowRoot!.querySelector<HTMLButtonElement>('[type=submit]')!.click()
    if (change === 'new controller') element.configure({ controller: controller().api })
    input.value = 'New draft'
    reject(new Error('Old request failed'))
    await Promise.resolve()
    expect(input.value).toBe('New draft')
  }
)

it.each(['composer', 'outside', 'transcript'])(
  'respects focus in the %s when an answer finishes',
  async function test(target) {
    const fixture = controller()
    let complete!: (outcome: PiTurnOutcome) => void
    vi.mocked(fixture.api.send).mockImplementationOnce(function pending() {
      fixture.publish({ state: 'running', messages: [{ id: 'sent', role: 'user', text: 'Hello' }] })
      return new Promise(function wait(resolve) {
        complete = resolve
      })
    })
    const element = mount(fixture.api)
    const input = element.shadowRoot!.querySelector('textarea')!
    const outside = document.createElement('input')
    document.body.append(outside)
    input.value = 'Hello'
    input.dispatchEvent(new Event('input'))
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
    expect(element.shadowRoot!.activeElement).toBe(input)
    const destination =
      target === 'outside'
        ? outside
        : element.shadowRoot!.querySelector<HTMLElement>('.transcript')!
    if (target !== 'composer') destination.focus()
    fixture.publish({ state: 'idle', messages: fixture.api.getSnapshot().messages })
    complete({ status: 'completed' })
    await Promise.resolve()
    expect(target === 'outside' ? document.activeElement : element.shadowRoot!.activeElement).toBe(
      target === 'composer' ? input : destination
    )
  }
)

it('does not steal focus when a pending clear finishes', async function test() {
  const fixture = controller()
  let complete!: () => void
  vi.mocked(fixture.api.clear).mockReturnValueOnce(
    new Promise(function pending(resolve) {
      complete = resolve
    })
  )
  fixture.publish({ state: 'idle', messages: [{ id: 'a', role: 'user', text: 'Hello' }] })
  const element = mount(fixture.api)
  const outside = document.createElement('input')
  document.body.append(outside)
  const clear = element.shadowRoot!.querySelector<HTMLButtonElement>('[data-clear]')!
  clear.focus()
  clear.click()
  outside.focus()
  complete()
  await Promise.resolve()
  expect(document.activeElement).toBe(outside)
})

it('gives instances distinct control IDs and exposes stop and clear states', function test() {
  const fixture = controller()
  const first = mount(fixture.api)
  const second = mount(fixture.api)
  expect(first.shadowRoot!.querySelector('textarea')!.id).not.toBe(
    second.shadowRoot!.querySelector('textarea')!.id
  )
  fixture.publish({ state: 'running', messages: [{ id: 'a', role: 'user', text: 'Wait' }] })
  expect(first.shadowRoot!.querySelector<HTMLButtonElement>('[data-stop]')!.disabled).toBe(false)
  expect(first.shadowRoot!.querySelector<HTMLButtonElement>('[data-clear]')!.disabled).toBe(true)
  first.shadowRoot!.querySelector<HTMLButtonElement>('[data-stop]')!.click()
  expect(fixture.api.stop).toHaveBeenCalledTimes(1)
})

it('allows clearing an unreadable conversation even when no messages could load', function test() {
  const fixture = controller()
  const element = mount(fixture.api)
  fixture.publish({
    state: 'error',
    messages: [],
    error: { code: 'limit_reached', message: 'Start a new chat before continuing.' }
  })
  const clear = element.shadowRoot!.querySelector<HTMLButtonElement>('[data-clear]')!
  expect(clear.disabled).toBe(false)
  clear.click()
  expect(fixture.api.clear).toHaveBeenCalledTimes(1)
})

it.each([0, 100])(
  'updates drafts without rereading or mutating a transcript of %i messages',
  function drafting(count) {
    const fixture = controller()
    const messages: PiSnapshot['messages'] = Array.from({ length: count }, function message(_, id) {
      return { id: String(id), role: 'assistant', text: `Saved reply ${id}` }
    })
    fixture.publish({ state: 'idle', messages })
    const element = mount(fixture.api)
    const input = element.shadowRoot!.querySelector('textarea')!
    const send = element.shadowRoot!.querySelector<HTMLButtonElement>('[type=submit]')!
    const read = vi.spyOn(fixture.api, 'getSnapshot')
    const observer = new MutationObserver(function changed() {})
    observer.observe(element.shadowRoot!.querySelector('ol')!, {
      subtree: true,
      attributes: true,
      childList: true,
      characterData: true
    })

    function draft(text: string) {
      read.mockClear()
      observer.takeRecords()
      input.value = text
      input.dispatchEvent(new Event('input'))
      expect(read).not.toHaveBeenCalled()
      expect(observer.takeRecords()).toEqual([])
    }

    draft('Next question')
    expect(send.disabled).toBe(false)
    fixture.publish({ state: 'running', messages })
    draft('Draft while waiting')
    expect(send.disabled).toBe(true)
    fixture.publish({ state: 'idle', messages })
    draft('Ready to send')
    expect(send.disabled).toBe(false)
    draft(' ')
    expect(send.disabled).toBe(true)
    observer.disconnect()
    read.mockRestore()
  }
)

it('hides suggestions while drafting and retains oversized input with an explanation', function test() {
  const fixture = controller()
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  const suggestions = element.shadowRoot!.querySelector<HTMLElement>('.suggestions')!
  expect(suggestions.hidden).toBe(false)
  suggestions.querySelector('button')!.click()
  expect(input.value).toBe('Read the counter')
  expect(suggestions.hidden).toBe(true)
  expect(element.shadowRoot!.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(
    false
  )
  input.value = 'My unfinished request'
  input.dispatchEvent(new Event('input'))
  expect(suggestions.hidden).toBe(true)
  expect(input.hasAttribute('maxlength')).toBe(false)
  input.value = 'x'.repeat(16050)
  input.dispatchEvent(new Event('input'))
  expect(input.value).toHaveLength(16050)
  expect(input.getAttribute('aria-invalid')).toBe('true')
  expect(element.shadowRoot!.querySelector('.limit')!.textContent).toContain('Shorten your message')
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  expect(fixture.api.send).not.toHaveBeenCalled()
  input.value = ''
  input.dispatchEvent(new Event('input'))
  expect(suggestions.hidden).toBe(false)
  expect(input.getAttribute('aria-invalid')).toBe('false')
})

it('keeps the composer usable without submitting a second turn while waiting', async function test() {
  const fixture = controller()
  let complete!: (outcome: PiTurnOutcome) => void
  vi.mocked(fixture.api.send).mockReturnValueOnce(
    new Promise(function pending(resolve) {
      complete = resolve
    })
  )
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'First message'
  input.dispatchEvent(new Event('input'))
  input.focus()
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  expect(input.disabled).toBe(false)
  expect(element.shadowRoot!.activeElement).toBe(input)
  expect(element.shadowRoot!.querySelector('[role=status]')!.textContent).toBe('')
  expect(element.shadowRoot!.querySelector<HTMLElement>('.working')!.hidden).toBe(false)
  expect(element.shadowRoot!.querySelector<HTMLElement>('.suggestions')!.hidden).toBe(true)
  element.configure({ controller: fixture.api, title: 'Updated title' })
  input.value = 'Follow-up draft'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  expect(fixture.api.send).toHaveBeenCalledTimes(1)
  complete({ status: 'completed' })
  await Promise.resolve()
  expect(input.value).toBe('Follow-up draft')
  expect(element.shadowRoot!.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(
    false
  )
})

it('sends a suggestion immediately when configured', function test() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({
    controller: fixture.api,
    suggestedPrompts: ['Read the counter'],
    suggestionAction: 'send'
  })
  const root = element.shadowRoot!
  const input = root.querySelector('textarea')!
  const suggestion = root.querySelector<HTMLButtonElement>('.suggestions button')!
  suggestion.focus()
  suggestion.click()

  expect(fixture.api.send).toHaveBeenCalledTimes(1)
  expect(fixture.api.send).toHaveBeenCalledWith('Read the counter')
  expect(input.value).toBe('')
  expect(root.activeElement).toBe(input)
})

it('keeps suggestions outside message announcements when the draft is cleared', function announcements() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const log = root.querySelector('[role=log]')!
  const suggestion = root.querySelector<HTMLButtonElement>('.suggestions button')!
  expect(log.contains(suggestion)).toBe(false)
  suggestion.click()
  expect(root.querySelector('textarea')!.value).toBe('Read the counter')
  element.setDraft('')
  expect(root.querySelector<HTMLElement>('.suggestions')!.hidden).toBe(false)
  expect(log.contains(suggestion)).toBe(false)
  fixture.publish({
    state: 'idle',
    messages: [{ id: 'reply', role: 'assistant', text: 'Counter: 7' }]
  })
  expect(log.textContent).toContain('Counter: 7')
  expect(log.getAttribute('aria-label')).toBe('Conversation')
})

it('shows the working indicator in the transcript instead of the status region', async function test() {
  const fixture = controller()
  let complete!: (outcome: PiTurnOutcome) => void
  vi.mocked(fixture.api.send).mockReturnValueOnce(
    new Promise(function pending(resolve) {
      complete = resolve
    })
  )
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  const working = element.shadowRoot!.querySelector<HTMLElement>('.working')!
  const status = element.shadowRoot!.querySelector('[role=status]')!
  expect(working.hidden).toBe(true)
  input.value = 'Hello'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  expect(working.hidden).toBe(false)
  expect(working.closest('ol')).toBeNull()
  expect(status.textContent).toBe('')
  fixture.publish({ state: 'running', messages: [{ id: 'sent', role: 'user', text: 'Hello' }] })
  expect(working.hidden).toBe(false)
  expect(status.textContent).toBe('')
  expect(element.shadowRoot!.querySelector('ol')!.textContent).not.toContain('Working')
  fixture.publish({ state: 'stopping', messages: [{ id: 'sent', role: 'user', text: 'Hello' }] })
  expect(working.hidden).toBe(false)
  fixture.publish({ state: 'idle', messages: fixture.api.getSnapshot().messages })
  complete({ status: 'completed' })
  await Promise.resolve()
  expect(working.hidden).toBe(true)
  expect(status.textContent).toBe('')
  expect(status.hasAttribute('data-tone')).toBe(false)
})

it('hides the working indicator when a turn ends before send settles', async function test() {
  const fixture = controller()
  let complete!: (outcome: PiTurnOutcome) => void
  vi.mocked(fixture.api.send).mockReturnValueOnce(
    new Promise(function pending(resolve) {
      complete = resolve
    })
  )
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Hello'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  expect(element.shadowRoot!.querySelector<HTMLElement>('.working')!.hidden).toBe(false)
  fixture.publish({ state: 'interrupted', messages: [] })
  expect(element.shadowRoot!.querySelector<HTMLElement>('.working')!.hidden).toBe(true)
  expect(element.shadowRoot!.querySelector('[role=status]')!.textContent).toContain('interrupted')
  complete({ status: 'interrupted' })
  await Promise.resolve()
})

it('does not change a new controller when a previous chat reset finishes', async function staleReset() {
  const first = controller()
  let complete!: () => void
  vi.mocked(first.api.clear).mockReturnValueOnce(
    new Promise(function pending(resolve) {
      complete = resolve
    })
  )
  first.publish({ state: 'idle', messages: [{ id: 'a', role: 'user', text: 'Keep me' }] })
  const element = mount(first.api)
  element.shadowRoot!.querySelector<HTMLButtonElement>('[data-clear]')!.click()
  const second = controller()
  element.configure({ controller: second.api })
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Draft in the new controller'
  complete()
  await Promise.resolve()
  expect(input.value).toBe('Draft in the new controller')
  expect(first.api.clear).toHaveBeenCalledOnce()
  expect(second.api.clear).not.toHaveBeenCalled()
})

it('starts an empty new chat without confirmation and resets its draft only after persistence succeeds', async function newChat() {
  const fixture = controller()
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Unsent draft'
  input.dispatchEvent(new Event('input'))
  const button = element.shadowRoot!.querySelector<HTMLButtonElement>('[data-clear]')!
  expect(button.getAttribute('aria-label')).toBe('New chat')
  expect(button.disabled).toBe(false)
  expect(element.shadowRoot!.querySelector('dialog')).toBeNull()
  let complete!: () => void
  vi.mocked(fixture.api.clear).mockReturnValueOnce(
    new Promise(function pending(resolve) {
      complete = resolve
    })
  )
  button.click()
  expect(fixture.api.clear).toHaveBeenCalledOnce()
  expect(input.value).toBe('Unsent draft')
  expect(input.disabled).toBe(true)
  expect(button.disabled).toBe(true)
  complete()
  await Promise.resolve()
  expect(input.value).toBe('')
  expect(input.disabled).toBe(false)
  expect(element.shadowRoot!.querySelector('[role=status]')!.textContent).toBe('New chat started.')
  expect(element.shadowRoot!.activeElement).toBe(input)
})

it('keeps history and the draft when starting a new chat fails', async function failedReset() {
  const fixture = controller()
  fixture.publish({ state: 'idle', messages: [{ id: 'a', role: 'user', text: 'Saved message' }] })
  vi.mocked(fixture.api.clear).mockRejectedValueOnce(new Error('Storage is unavailable'))
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Keep this draft'
  element.shadowRoot!.querySelector<HTMLButtonElement>('[data-clear]')!.click()
  await Promise.resolve()
  expect(input.value).toBe('Keep this draft')
  expect(input.disabled).toBe(false)
  expect(element.shadowRoot!.querySelector('ol')!.textContent).toContain('Saved message')
  const status = element.shadowRoot!.querySelector<HTMLElement>('[role=status]')!
  expect(status.textContent).toBe('Storage is unavailable')
  expect(status.dataset.tone).toBe('error')
  input.value = 'Keep this draft, edited'
  input.dispatchEvent(new Event('input'))
  expect(status.textContent).toBe('Storage is unavailable')
})

it.each(['inline', 'popup'] as const)(
  'starts a new chat immediately with existing history in %s mode',
  async function immediateNewChat(mode) {
    const fixture = controller()
    fixture.publish({ state: 'idle', messages: [{ id: 'a', role: 'user', text: 'Saved message' }] })
    vi.mocked(fixture.api.clear).mockImplementationOnce(async function clear() {
      fixture.publish({ state: 'idle', messages: [] })
    })
    const element = mount(fixture.api)
    element.configure({ controller: fixture.api, mode })
    if (mode === 'popup') element.open()
    element.setDraft('Unsent draft')
    const root = element.shadowRoot!
    root.querySelector<HTMLButtonElement>('[data-clear]')!.click()
    expect(fixture.api.clear).toHaveBeenCalledOnce()
    expect(root.querySelector('[data-confirm-clear]')).toBeNull()
    expect(root.querySelector('[data-cancel-clear]')).toBeNull()
    await Promise.resolve()
    expect(root.querySelector('ol')!.children).toHaveLength(0)
    expect(root.querySelector('textarea')!.value).toBe('')
    expect(root.querySelector('[role=status]')!.textContent).toBe('New chat started.')
    expect(root.activeElement).toBe(root.querySelector('textarea'))
    expect(root.querySelector('section')!.hidden).toBe(false)
    fixture.publish({ state: 'idle', messages: [{ id: 'b', role: 'user', text: 'Another tab' }] })
    expect(root.querySelector('[role=status]')!.textContent).toBe('')
  }
)

it('shows errors with an error tone and stays quiet after a successful turn', function tone() {
  const fixture = controller()
  const element = mount(fixture.api)
  const status = element.shadowRoot!.querySelector<HTMLElement>('[role=status]')!
  expect(status.textContent).toBe('')
  fixture.publish({
    state: 'error',
    messages: [],
    error: { code: 'provider_failed', message: 'Provider failed' }
  })
  expect(status.textContent).toBe('The model could not be reached. Try again.')
  expect(status.dataset.tone).toBe('error')
  fixture.publish({ state: 'interrupted', messages: [] })
  expect(status.textContent).toContain('interrupted')
  expect(status.hasAttribute('data-tone')).toBe(false)
  fixture.publish({ state: 'idle', messages: [{ id: 'a', role: 'assistant', text: 'Done' }] })
  expect(status.textContent).toBe('')
  expect(status.hasAttribute('data-tone')).toBe(false)
})

it.each([{ state: 'interrupted' as const }, { state: 'idle' as const, failed: true }])(
  'offers to edit the last message after a $state turn without resending',
  function edit(case_) {
    const fixture = controller()
    const element = mount(fixture.api)
    const root = element.shadowRoot!
    const input = root.querySelector('textarea')!
    const edit = root.querySelector<HTMLButtonElement>('[data-edit-last]')!
    fixture.publish({
      state: 'idle',
      messages: [
        { id: 'q', role: 'user', text: 'Set the counter to 7' },
        { id: 'a', role: 'assistant', text: 'Done' }
      ]
    })
    expect(edit.hidden).toBe(true)
    fixture.publish({
      state: case_.state,
      messages: [
        { id: 'q', role: 'user', text: 'Set the counter to 7' },
        { id: 'a', role: 'assistant', text: 'Done' },
        { id: 'q2', role: 'user', text: 'Now set it to 9' },
        { id: 'a2', role: 'assistant', text: 'HTTP 503', failed: case_.failed }
      ]
    })
    expect(edit.hidden).toBe(false)
    expect(edit.textContent).toBe('Edit last message')
    edit.click()
    expect(input.value).toBe('Now set it to 9')
    expect(root.activeElement).toBe(input)
    expect(edit.hidden).toBe(true)
    expect(fixture.api.send).not.toHaveBeenCalled()
  }
)

it('offers retry after a failed turn and resends the last message once', async function retry() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const input = root.querySelector('textarea')!
  const retry = root.querySelector<HTMLButtonElement>('[data-retry-last]')!
  fixture.publish({
    state: 'idle',
    messages: [
      { id: 'q', role: 'user', text: 'Set the counter to 9' },
      { id: 'a', role: 'assistant', text: 'HTTP 503', failed: true }
    ],
    error: { code: 'provider_failed', message: 'Provider failed' }
  })

  expect(retry.hidden).toBe(false)
  expect(retry.textContent).toBe('Try again')
  retry.click()

  expect(fixture.api.send).toHaveBeenCalledTimes(1)
  expect(fixture.api.send).toHaveBeenCalledWith('Set the counter to 9')
  expect(input.value).toBe('')
  await Promise.resolve()
  expect(fixture.api.send).toHaveBeenCalledTimes(1)
})

it('focuses the composer for a keyboard retry and preserves outside focus while pending', async function retryFocus() {
  const fixture = controller()
  let complete!: (outcome: PiTurnOutcome) => void
  vi.mocked(fixture.api.send).mockImplementationOnce(function pending() {
    return new Promise(function wait(resolve) {
      complete = resolve
    })
  })
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const input = root.querySelector('textarea')!
  const retry = root.querySelector<HTMLButtonElement>('[data-retry-last]')!
  fixture.publish({
    state: 'idle',
    messages: [
      { id: 'q', role: 'user', text: 'Set the counter to 9' },
      { id: 'a', role: 'assistant', text: 'HTTP 503', failed: true }
    ],
    error: { code: 'provider_failed', message: 'Provider failed' }
  })

  retry.focus()
  retry.click()
  expect(root.activeElement).toBe(input)
  expect(fixture.api.send).toHaveBeenCalledTimes(1)
  expect(fixture.api.send).toHaveBeenCalledWith('Set the counter to 9')

  const outside = document.createElement('input')
  document.body.append(outside)
  outside.focus()
  complete({ status: 'completed' })
  await Promise.resolve()
  expect(document.activeElement).toBe(outside)
})

it.each([
  [
    'a declined action',
    {
      state: 'idle' as const,
      messages: [
        { id: 'q', role: 'user' as const, text: 'Set the counter to 9' },
        {
          id: 't',
          role: 'tool' as const,
          toolName: 'set_counter',
          text: 'Change the counter?',
          status: 'blocked' as const,
          code: 'confirmation_denied' as const,
          failed: true
        }
      ],
      error: { code: 'action_denied' as const, message: 'Change the counter?' }
    }
  ],
  [
    'an unknown outcome',
    {
      state: 'idle' as const,
      messages: [
        { id: 'q', role: 'user' as const, text: 'Set the counter to 9' },
        {
          id: 't',
          role: 'tool' as const,
          toolName: 'set_counter',
          text: 'Outcome unknown',
          status: 'unknown' as const,
          failed: true
        }
      ],
      error: { code: 'tool_failed' as const, message: 'The action may have run.' }
    }
  ],
  [
    'an action that may have run',
    {
      state: 'idle' as const,
      messages: [
        { id: 'q', role: 'user' as const, text: 'Set the counter to 9' },
        { id: 'a', role: 'assistant' as const, text: 'HTTP 503', failed: true }
      ],
      error: {
        code: 'tool_failed' as const,
        message: 'The action may have run. Check application state.',
        actionMayHaveRun: true
      }
    }
  ],
  [
    'a completed action',
    {
      state: 'idle' as const,
      messages: [
        { id: 'q', role: 'user' as const, text: 'Set the counter to 9' },
        {
          id: 't',
          role: 'tool' as const,
          toolName: 'set_counter',
          text: '9',
          status: 'success' as const
        },
        { id: 'a', role: 'assistant' as const, text: 'HTTP 503', failed: true }
      ],
      error: { code: 'provider_failed' as const, message: 'Provider failed' }
    }
  ],
  [
    'a failed action',
    {
      state: 'idle' as const,
      messages: [
        { id: 'q', role: 'user' as const, text: 'Set the counter to 9' },
        {
          id: 't',
          role: 'tool' as const,
          toolName: 'set_counter',
          text: 'The action failed.',
          status: 'error' as const,
          failed: true
        },
        { id: 'a', role: 'assistant' as const, text: 'HTTP 503', failed: true }
      ],
      error: { code: 'provider_failed' as const, message: 'Provider failed' }
    }
  ]
])('does not offer retry after %s', function noRetry(_label, snapshot) {
  const fixture = controller()
  const element = mount(fixture.api)
  const retry = element.shadowRoot!.querySelector<HTMLButtonElement>('[data-retry-last]')!

  fixture.publish(snapshot)

  expect(retry.hidden).toBe(true)
})

it('hides retry while the composer holds a draft', function retryDraft() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const input = root.querySelector('textarea')!
  const retry = root.querySelector<HTMLButtonElement>('[data-retry-last]')!
  input.value = 'Keep this draft'
  input.dispatchEvent(new Event('input'))
  fixture.publish({
    state: 'idle',
    messages: [
      { id: 'q', role: 'user', text: 'Set the counter to 9' },
      { id: 'a', role: 'assistant', text: 'HTTP 503', failed: true }
    ],
    error: { code: 'provider_failed', message: 'Provider failed' }
  })

  expect(retry.hidden).toBe(true)
})

it('renders and announces activity changes once', function activity() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const working = root.querySelector<HTMLElement>('.working')!
  const announcer = root.querySelector<HTMLElement>('[data-activity]')!
  const messages = [{ id: 'q', role: 'user' as const, text: 'Set the counter' }]
  const announcements: string[] = []
  const observer = new MutationObserver(function changed() {})
  observer.observe(announcer, { childList: true, characterData: true, subtree: true })
  function publish(snapshot: PiSnapshot) {
    fixture.publish(snapshot)
    if (observer.takeRecords().length) announcements.push(announcer.textContent!)
  }
  publish({ state: 'running', messages, activity: { kind: 'resolving' } })
  expect(working.textContent).toBe('Thinking…')
  expect(working.getAttribute('aria-hidden')).toBe('true')
  publish({ state: 'running', messages, activity: { kind: 'resolving' } })
  publish({
    state: 'running',
    messages,
    activity: { kind: 'tool', toolName: 'set_counter', phase: 'approval' }
  })
  publish({
    state: 'running',
    messages,
    activity: { kind: 'tool', toolName: 'set_counter', phase: 'running' }
  })
  publish({ state: 'running', messages, activity: { kind: 'compacting' } })
  publish({ state: 'idle', messages })
  observer.disconnect()
  expect(announcements).toEqual([
    'Thinking…',
    'Waiting for your approval: set_counter',
    'Running set_counter…',
    'Summarizing earlier conversation…',
    ''
  ])
  expect(working.hidden).toBe(true)
})

it('uses subscribed snapshots without rereading the controller', function snapshots() {
  const fixture = controller()
  mount(fixture.api)
  const read = vi.spyOn(fixture.api, 'getSnapshot')
  fixture.publish({ state: 'running', messages: [{ id: 'q', role: 'user', text: 'Hi' }] })
  fixture.publish({
    state: 'idle',
    messages: [
      { id: 'q', role: 'user', text: 'Hi' },
      { id: 'a', role: 'assistant', text: 'Hello' }
    ]
  })
  expect(read).not.toHaveBeenCalled()
  read.mockRestore()
})

it('exposes popup controls, draft helpers, and events', async function api() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const input = root.querySelector('textarea')!
  const toggles: boolean[] = []
  const sent: string[] = []
  document.addEventListener('webmcp-chat-toggle', function toggled(event) {
    toggles.push((event as CustomEvent<{ open: boolean }>).detail.open)
  })
  document.addEventListener('webmcp-chat-send', function sentText(event) {
    sent.push((event as CustomEvent<{ text: string }>).detail.text)
  })
  element.open()
  expect(toggles).toEqual([])
  element.configure({ controller: fixture.api, mode: 'popup' })
  const panel = root.querySelector('section')!
  element.open()
  expect(panel.hidden).toBe(false)
  expect(root.activeElement).toBe(input)
  element.open()
  element.toggle()
  expect(panel.hidden).toBe(true)
  element.focusComposer()
  expect(panel.hidden).toBe(false)
  expect(root.activeElement).toBe(input)
  element.close()
  expect(toggles).toEqual([true, false, true, false])
  element.setDraft('Drafted by the page')
  expect(input.value).toBe('Drafted by the page')
  expect(root.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(false)
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(sent).toEqual(['Drafted by the page'])
  expect(fixture.api.send).toHaveBeenCalledWith('Drafted by the page')
  await Promise.resolve()
  const next = controller()
  element.controller = next.api
  expect(element.controller).toBe(next.api)
  expect(fixture.listeners.size).toBe(0)
  expect(next.listeners.size).toBe(1)
  expect(panel.getAttribute('role')).toBe('dialog')
})

it('keeps an open popup open when the element moves in the document', async function move() {
  const fixture = controller()
  const element = mount(fixture.api)
  const presentation = element.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  element.configure({ controller: fixture.api, mode: 'popup' })
  element.open()
  const target = document.createElement('div')
  document.body.append(target)
  target.append(element)
  await Promise.resolve()
  expect(presentation.hidePopover).not.toHaveBeenCalled()
  expect(presentation.showPopover).toHaveBeenCalledTimes(2)
  expect(element.shadowRoot!.querySelector('section')!.hidden).toBe(false)
  expect(element.shadowRoot!.querySelector('.launcher')!.getAttribute('aria-expanded')).toBe('true')
  expect(fixture.listeners.size).toBe(1)
})

it('marks the launcher unread for a reply while closed and clears it on open', function unread() {
  const fixture = controller()
  const history = [{ id: 'a', role: 'assistant' as const, text: 'Saved answer' }]
  fixture.publish({ state: 'idle', messages: history })
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup', title: 'Helper' })
  const launcher = element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!

  expect(launcher.hasAttribute('data-unread')).toBe(false)
  expect(launcher.getAttribute('aria-label')).toBe('Open Helper')

  fixture.publish({
    state: 'running',
    messages: [...history, { id: 'q', role: 'user', text: 'New question' }]
  })
  fixture.publish({
    state: 'idle',
    messages: [
      ...history,
      { id: 'q', role: 'user', text: 'New question' },
      { id: 'a2', role: 'assistant', text: 'New answer' }
    ]
  })
  expect(launcher.hasAttribute('data-unread')).toBe(true)
  expect(launcher.getAttribute('aria-label')).toBe('Open Helper, new reply')

  fixture.publish({ state: 'idle', messages: [...history] })
  expect(launcher.hasAttribute('data-unread')).toBe(true)

  launcher.click()
  expect(launcher.hasAttribute('data-unread')).toBe(false)
  expect(launcher.getAttribute('aria-label')).toBe('Open Helper')
})

it('marks a new closed assistant message after an empty baseline', function emptyBaseline() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup', title: 'Helper' })
  const launcher = element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!

  fixture.publish({
    state: 'idle',
    messages: [{ id: 'a', role: 'assistant', text: 'Unexpected reply' }]
  })

  expect(launcher.hasAttribute('data-unread')).toBe(true)
})

it('acknowledges unread when persistence restores an open popup without stealing focus', function restored() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup', title: 'Helper' })
  const launcher = element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!
  fixture.publish({ state: 'running', messages: [{ id: 'q', role: 'user', text: 'Hi' }] })
  fixture.publish({
    state: 'idle',
    messages: [
      { id: 'q', role: 'user', text: 'Hi' },
      { id: 'a', role: 'assistant', text: 'Hello' }
    ]
  })
  expect(launcher.hasAttribute('data-unread')).toBe(true)

  const outside = document.createElement('input')
  document.body.append(outside)
  outside.focus()
  localStorage.setItem('webmcp-chat:restore', JSON.stringify({ open: true }))
  element.configure({
    controller: fixture.api,
    mode: 'popup',
    title: 'Helper',
    persistKey: 'restore'
  })
  expect(element.shadowRoot!.querySelector('section')!.hidden).toBe(false)
  expect(launcher.hasAttribute('data-unread')).toBe(false)
  expect(document.activeElement).toBe(outside)

  launcher.click()
  expect(launcher.hasAttribute('data-unread')).toBe(false)
})

it('marks the launcher unread when a closed turn ends without an assistant reply', function ended() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup', title: 'Helper' })
  const launcher = element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!
  const messages = [{ id: 'q', role: 'user' as const, text: 'Act now' }]

  fixture.publish({ state: 'running', messages })
  fixture.publish({ state: 'interrupted', messages })

  expect(launcher.hasAttribute('data-unread')).toBe(true)
})

it('shows no launcher unread state in inline mode', function inlineUnread() {
  const fixture = controller()
  const element = mount(fixture.api)
  const launcher = element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!
  fixture.publish({ state: 'running', messages: [{ id: 'q', role: 'user', text: 'Hi' }] })
  fixture.publish({
    state: 'idle',
    messages: [{ id: 'a', role: 'assistant', text: 'Hello' }]
  })
  expect(launcher.hasAttribute('data-unread')).toBe(false)
})

it('persists and restores only popup open state, position and size', async function persisted() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({
    controller: fixture.api,
    mode: 'popup',
    title: 'Helper',
    persistKey: 'demo'
  })
  const root = element.shadowRoot!
  const launcher = root.querySelector<HTMLButtonElement>('.launcher')!
  const resize = root.querySelector<HTMLButtonElement>('[data-resize]')!
  const input = root.querySelector('textarea')!
  input.value = 'Private draft'
  input.dispatchEvent(new Event('input'))

  launcher.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }))
  resize.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }))
  launcher.click()
  await Promise.resolve()
  await Promise.resolve()

  const raw = localStorage.getItem('webmcp-chat:demo')
  expect(raw).toBeTruthy()
  const stored = JSON.parse(raw!) as Record<string, unknown>
  expect(Object.keys(stored).sort()).toEqual(['open', 'panel', 'position'])
  expect(stored.open).toBe(true)
  expect(stored.position).toEqual({ x: expect.any(Number), y: expect.any(Number) })
  expect(stored.panel).toMatchObject({
    width: expect.any(String),
    height: expect.any(String),
    expanded: false
  })
  expect(raw).not.toContain('Private draft')

  element.remove()
  const nextFixture = controller()
  const next = document.createElement('webmcp-chat') as WebMCPChatElement
  next.configure({
    controller: nextFixture.api,
    mode: 'popup',
    title: 'Helper',
    persistKey: 'demo'
  })
  const presentation = next.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  presentation.showPopover = vi.fn()
  presentation.hidePopover = vi.fn()
  document.body.append(next)
  await Promise.resolve()
  const panel = next.shadowRoot!.querySelector<HTMLElement>('section')!
  expect(panel.hidden).toBe(false)
  expect(next.shadowRoot!.querySelector('.launcher')!.getAttribute('aria-expanded')).toBe('true')
  expect(panel.style.width).toBe((JSON.parse(raw!).panel as { width: string }).width)
})

it('restores default popup corner anchoring after a wider viewport', async function anchored() {
  vi.stubGlobal('innerWidth', 600)
  vi.stubGlobal('innerHeight', 600)
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({
    controller: fixture.api,
    mode: 'popup',
    title: 'Helper',
    persistKey: 'anchor'
  })
  element.open()
  await Promise.resolve()
  await Promise.resolve()
  const raw = localStorage.getItem('webmcp-chat:anchor')
  expect(raw).toBeTruthy()
  expect(JSON.parse(raw!)).not.toHaveProperty('position')
  element.remove()

  vi.stubGlobal('innerWidth', 1200)
  vi.stubGlobal('innerHeight', 900)
  const next = document.createElement('webmcp-chat') as WebMCPChatElement
  next.configure({
    controller: controller().api,
    mode: 'popup',
    title: 'Helper',
    persistKey: 'anchor'
  })
  const presentation = next.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  presentation.showPopover = vi.fn()
  presentation.hidePopover = vi.fn()
  document.body.append(next)
  await Promise.resolve()

  const launcher = next.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!
  expect(parseFloat(launcher.style.left)).toBeGreaterThan(1199)
  expect(parseFloat(launcher.style.top)).toBeGreaterThan(899)
})

it('clamps a restored dragged popup position to the current viewport', async function clamped() {
  vi.stubGlobal('innerWidth', 800)
  vi.stubGlobal('innerHeight', 600)
  localStorage.setItem(
    'webmcp-chat:drag',
    JSON.stringify({ open: false, position: { x: 5000, y: 5000 } })
  )
  const next = document.createElement('webmcp-chat') as WebMCPChatElement
  next.configure({
    controller: controller().api,
    mode: 'popup',
    title: 'Helper',
    persistKey: 'drag'
  })
  const presentation = next.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  presentation.showPopover = vi.fn()
  presentation.hidePopover = vi.fn()
  document.body.append(next)
  await Promise.resolve()

  const launcher = next.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!
  expect(parseFloat(launcher.style.left)).toBeGreaterThan(799)
  expect(parseFloat(launcher.style.top)).toBeGreaterThan(599)
})

it('ignores malformed or blocked popup storage', async function blockedStorage() {
  localStorage.setItem('webmcp-chat:bad', '{not json')
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({
    controller: fixture.api,
    mode: 'popup',
    title: 'Helper',
    persistKey: 'bad'
  })
  expect(element.shadowRoot!.querySelector('section')!.hidden).toBe(true)

  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function deny() {
    throw new Error('blocked')
  })
  const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function deny() {
    throw new Error('blocked')
  })
  try {
    const next = document.createElement('webmcp-chat') as WebMCPChatElement
    next.configure({
      controller: controller().api,
      mode: 'popup',
      title: 'Helper',
      persistKey: 'blocked'
    })
    const presentation = next.shadowRoot!.querySelector<HTMLElement>('.presentation')!
    presentation.showPopover = vi.fn()
    presentation.hidePopover = vi.fn()
    document.body.append(next)
    next.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!.click()
    await Promise.resolve()
    expect(next.shadowRoot!.querySelector('section')!.hidden).toBe(false)
  } finally {
    setItem.mockRestore()
    getItem.mockRestore()
  }
})

it('uses observed attributes as defaults and configure overrides them', function attributes() {
  const element = document.createElement('webmcp-chat') as WebMCPChatElement
  element.setAttribute('mode', 'popup')
  element.setAttribute('theme', 'dark')
  element.setAttribute('placement', 'start')
  element.setAttribute('heading', 'Helper')
  element.setAttribute('placeholder', 'Ask helper')
  element.setAttribute('title', 'Tooltip only')
  const fixture = controller()
  element.controller = fixture.api
  const presentation = element.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  presentation.showPopover = vi.fn()
  presentation.hidePopover = vi.fn()
  document.body.append(element)

  const root = element.shadowRoot!
  expect(element.dataset.mode).toBe('popup')
  expect(element.dataset.theme).toBe('dark')
  expect(root.querySelector('h2')!.textContent).toBe('Helper')
  expect(root.querySelector('textarea')!.placeholder).toBe('Ask helper')
  expect(root.querySelector('.launcher')!.getAttribute('aria-label')).toBe('Open Helper')

  element.setAttribute('heading', 'Page helper')
  element.setAttribute('theme', 'light')
  expect(root.querySelector('h2')!.textContent).toBe('Page helper')
  expect(element.dataset.theme).toBe('light')

  element.configure({
    controller: fixture.api,
    mode: 'inline',
    theme: 'auto',
    placement: 'end',
    title: 'Configured',
    placeholder: 'Configured ask'
  })
  element.setAttribute('heading', 'Ignored')
  element.setAttribute('theme', 'dark')
  element.setAttribute('mode', 'popup')
  element.setAttribute('placeholder', 'Ignored ask')
  expect(element.dataset.mode).toBe('inline')
  expect(element.dataset.theme).toBe('auto')
  expect(root.querySelector('h2')!.textContent).toBe('Configured')
  expect(root.querySelector('textarea')!.placeholder).toBe('Configured ask')

  element.remove()
  document.body.append(element)
  expect(element.dataset.mode).toBe('inline')
  expect(root.querySelector('h2')!.textContent).toBe('Configured')
})

it('shows application-requested approval and opens a closed popup', async function approvalCard() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup', title: 'Helper' })
  const panel = element.shadowRoot!.querySelector<HTMLElement>('section')!
  expect(panel.hidden).toBe(true)

  const pending = element.requestApproval({
    toolName: 'set_counter',
    input: { value: 7 },
    reason: 'Change the counter?'
  })
  expect(panel.hidden).toBe(false)
  const card = element.shadowRoot!.querySelector<HTMLElement>('.approval-card')!
  expect(card.textContent).toContain('Change the counter?')
  expect(card.textContent).toContain('set_counter')
  expect(card.textContent).toContain('{"value":7}')
  const [deny, approve] = Array.from(card.querySelectorAll('button'))
  expect(element.shadowRoot!.activeElement).toBe(deny)
  approve!.click()
  await expect(pending).resolves.toBe(true)
  expect(element.shadowRoot!.querySelector('.approval-card')).toBeNull()
})

it('denies replaced approval cards and resolves false on disconnect', async function approvalLifecycle() {
  const fixture = controller()
  const element = mount(fixture.api)
  const first = element.requestApproval({
    toolName: 'set_counter',
    input: { value: 1 },
    reason: 'First?'
  })
  const second = element.requestApproval({
    toolName: 'set_counter',
    input: { value: 2 },
    reason: 'Second?'
  })
  await expect(first).resolves.toBe(false)
  expect(element.shadowRoot!.querySelector('.approval-card')!.textContent).toContain('Second?')

  element.remove()
  await Promise.resolve()
  await expect(second).resolves.toBe(false)
  expect(element.shadowRoot!.querySelector('.approval-card')).toBeNull()
})

it('closes settings and the model picker before showing approval', async function approvalOverlays() {
  const fixture = controller()
  const element = document.createElement('webmcp-chat') as WebMCPChatElement
  element.configure({
    controller: fixture.api,
    settings: {
      providers: [{ id: 'p', label: 'Provider', models: [{ model: 'm', label: 'Model' }] }],
      providerId: 'p',
      model: 'm',
      onChange() {}
    }
  })
  const presentation = element.shadowRoot!.querySelector<HTMLElement>('.presentation')!
  presentation.showPopover = vi.fn()
  presentation.hidePopover = vi.fn()
  document.body.append(element)
  const root = element.shadowRoot!

  element.openSettings()
  expect(root.querySelector<HTMLElement>('.settings-panel')!.hidden).toBe(false)
  const first = element.requestApproval({
    toolName: 'set_counter',
    input: { value: 1 },
    reason: 'Settings approval?'
  })
  expect(root.querySelector<HTMLElement>('.settings-panel')!.hidden).toBe(true)
  const card = root.querySelector('.approval-card')!
  expect(root.activeElement).toBe(card.querySelector('button'))
  card.querySelectorAll('button')[0]!.click()
  await expect(first).resolves.toBe(false)

  element.openModelPicker()
  expect(root.querySelector<HTMLElement>('.model-picker')!.hidden).toBe(false)
  const second = element.requestApproval({
    toolName: 'set_counter',
    input: { value: 2 },
    reason: 'Picker approval?'
  })
  expect(root.querySelector<HTMLElement>('.model-picker')!.hidden).toBe(true)
  expect(root.activeElement).toBe(root.querySelector('.approval-card button'))
  root.querySelectorAll<HTMLButtonElement>('.approval-card button')[1]!.click()
  await expect(second).resolves.toBe(true)
})

it('does not request approval on a disconnected element', async function disconnectedApproval() {
  const fixture = controller()
  const element = document.createElement('webmcp-chat') as WebMCPChatElement
  element.configure({ controller: fixture.api })
  await expect(
    element.requestApproval({ toolName: 'save', input: {}, reason: 'Save?' })
  ).resolves.toBe(false)
})

it('inserts new lines with Enter on touch pointers and describes only visible help', function touch() {
  coarsePointer = true
  const fixture = controller()
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Hello'
  input.dispatchEvent(new Event('input'))
  const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })
  input.dispatchEvent(enter)
  expect(enter.defaultPrevented).toBe(false)
  expect(fixture.api.send).not.toHaveBeenCalled()
  expect(input.getAttribute('enterkeyhint')).toBe('enter')
  expect(input.hasAttribute('aria-describedby')).toBe(false)
  coarsePointer = false
  input.value = 'x'.repeat(15000)
  input.dispatchEvent(new Event('input'))
  const hint = element.shadowRoot!.querySelector('.hint')!.id
  const limit = element.shadowRoot!.querySelector('.limit')!
  expect(input.getAttribute('enterkeyhint')).toBe('send')
  expect(input.getAttribute('aria-describedby')).toBe(`${hint} ${limit.id}`)
  input.value = 'short'
  input.dispatchEvent(new Event('input'))
  expect(input.getAttribute('aria-describedby')).toBe(hint)
})

it('applies labels, locale formatting, message limits, theme, and parts', function labels() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({
    controller: fixture.api,
    labels: {
      newChat: 'Nova conversa',
      send: 'Enviar',
      characterCount(count, max) {
        return `${count}/${max}`
      }
    },
    locale: 'de-DE',
    maxMessageLength: 20,
    theme: 'dark'
  })
  const root = element.shadowRoot!
  const input = root.querySelector('textarea')!
  expect(root.querySelector('[data-clear]')!.getAttribute('aria-label')).toBe('Nova conversa')
  expect(root.querySelector('[type=submit]')!.getAttribute('aria-label')).toBe('Enviar')
  input.value = 'x'.repeat(19)
  input.dispatchEvent(new Event('input'))
  expect(root.querySelector('.limit')!.textContent).toBe('19/20')
  input.value = 'x'.repeat(21)
  input.dispatchEvent(new Event('input'))
  expect(root.querySelector('.limit')!.textContent).toContain('21 / 20 characters')
  expect(root.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(true)
  element.configure({ controller: fixture.api, locale: 'de-DE', suggestedPrompts: ['Read'] })
  input.value = 'x'.repeat(15000)
  input.dispatchEvent(new Event('input'))
  expect(root.querySelector('.limit')!.textContent).toBe('15.000 / 16.000 characters')
  expect(element.dataset.theme).toBe('light')
  const parts = [
    'panel',
    'header',
    'title',
    'launcher',
    'transcript',
    'composer',
    'textarea',
    'send',
    'stop',
    'new-chat',
    'suggestion',
    'status',
    'jump-latest'
  ]
  expect(
    parts.filter(function missing(part) {
      return !root.querySelector(`[part~="${part}"]`)
    })
  ).toEqual([])
  expect(
    ['identity', 'header-actions', 'before-composer', 'composer-meta', 'footer', 'empty'].filter(
      function missing(slot) {
        return !root.querySelector(`slot[name="${slot}"]`)
      }
    )
  ).toEqual([])
})

it('lets slotted identity replace the visible title but keeps the panel name', async function identity() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, title: 'Ask this page' })
  const root = element.shadowRoot!
  const heading = root.querySelector('h2')!
  expect(heading.classList.contains('visually-hidden')).toBe(false)
  const site = document.createElement('span')
  site.slot = 'identity'
  site.textContent = 'example.com'
  element.append(site)
  await new Promise((resolve) => setTimeout(resolve))
  expect(heading.classList.contains('visually-hidden')).toBe(true)
  expect(root.querySelector('section')!.getAttribute('aria-labelledby')).toBe(heading.id)
  expect(heading.textContent).toBe('Ask this page')
})

it('shows Stop in place of Send while a turn runs', function stopPlacement() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const send = root.querySelector<HTMLButtonElement>('[type=submit]')!
  const stop = root.querySelector<HTMLButtonElement>('[data-stop]')!
  expect([send.hidden, stop.hidden]).toEqual([false, true])
  fixture.publish({ state: 'running', messages: [] })
  expect([send.hidden, stop.hidden]).toEqual([true, false])
  expect(stop.textContent).toBe('Stop')
})

it('lets a custom renderer own message bodies', function customRenderer() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({
    controller: fixture.api,
    renderMessage(message, target) {
      const emphasis = document.createElement('em')
      emphasis.textContent = message.text.toUpperCase()
      target.replaceChildren(emphasis)
      return true
    }
  })
  fixture.publish({ state: 'idle', messages: [{ id: 'a', role: 'assistant', text: 'hello' }] })
  expect(element.shadowRoot!.querySelector('li em')!.textContent).toBe('HELLO')
})

it('places composer-meta slot content at the start of the send hint row', function composerMetaSlot() {
  const fixture = controller()
  const element = mount(fixture.api)
  const note = document.createElement('p')
  note.slot = 'composer-meta'
  note.textContent = 'OpenAI · my-model'
  element.append(note)
  element.configure({ controller: fixture.api })
  const slot = element.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="composer-meta"]')!
  expect(slot.assignedElements()).toEqual([note])
  expect(slot.parentElement!.className).toBe('composer-meta')
  expect(
    // Slotted content precedes the status and hint, so it renders on the row's start edge.
    slot.parentElement!.firstElementChild
  ).toBe(slot)
})

it.each([
  { direction: 'ltr', grow: 'ArrowRight', shrink: 'ArrowLeft' },
  { direction: 'rtl', grow: 'ArrowLeft', shrink: 'ArrowRight' }
])('resizes the popup toward the inline end in $direction', function rtl(case_) {
  const fixture = controller()
  const element = mount(fixture.api)
  element.style.direction = case_.direction
  element.configure({ controller: fixture.api, mode: 'popup' })
  element.open()
  const panel = element.shadowRoot!.querySelector('section')!
  const resize = element.shadowRoot!.querySelector<HTMLButtonElement>('[data-resize]')!
  resize.dispatchEvent(new KeyboardEvent('keydown', { key: case_.grow, cancelable: true }))
  expect(panel.style.width).toBe('10px')
  resize.dispatchEvent(new KeyboardEvent('keydown', { key: case_.shrink, cancelable: true }))
  expect(panel.style.width).toBe('0px')
})

it('describes only the move and resize controls with popup instructions', function instructions() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup', title: 'Helper' })
  const root = element.shadowRoot!
  const launcher = root.querySelector('.launcher')!
  expect(launcher.getAttribute('aria-label')).toBe('Open Helper')
  expect(launcher.hasAttribute('aria-describedby')).toBe(false)
  element.open()
  expect(launcher.getAttribute('aria-label')).toBe('Open Helper')
  expect(launcher.getAttribute('aria-expanded')).toBe('true')
  for (const name of ['Move chat', 'Resize chat']) {
    const control = root.querySelector(`[aria-label="${name}"]`)!
    const help = root.getElementById(control.getAttribute('aria-describedby')!)!
    expect(help.textContent).toMatch(/arrow keys/i)
  }
})

it('returns focus to the launcher when the user closes even if the click did not focus', function closeFocus() {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup' })
  const launcher = element.shadowRoot!.querySelector<HTMLButtonElement>('.launcher')!
  const close = element.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Close chat"]')!
  launcher.click()
  // WebKit does not focus a clicked button, so focus is outside the chat when Close runs.
  ;(element.shadowRoot!.activeElement as HTMLElement | null)?.blur()
  close.click()
  expect(element.shadowRoot!.activeElement).toBe(launcher)

  launcher.click()
  ;(element.shadowRoot!.activeElement as HTMLElement | null)?.blur()
  const outside = document.createElement('button')
  document.body.append(outside)
  outside.focus()
  element.close()
  expect(document.activeElement).toBe(outside)
  outside.remove()
})

it('keeps an in-flight draft and error restoration when the element moves', async function movingSend() {
  const fixture = controller()
  let complete!: (outcome: PiTurnOutcome) => void
  vi.mocked(fixture.api.send).mockReturnValueOnce(
    new Promise(function pending(resolve) {
      complete = resolve
    })
  )
  const element = mount(fixture.api)
  const input = element.shadowRoot!.querySelector('textarea')!
  input.value = 'Keep this request'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  const destination = document.createElement('div')
  document.body.append(destination)
  destination.append(element)
  complete({ status: 'error', error: { code: 'provider_failed', message: 'Send failed' } })
  await Promise.resolve()
  expect(input.value).toBe('Keep this request')
  expect(element.shadowRoot!.querySelector('[role=status]')!.textContent).toBe('Send failed')
})

it('supports optional controller, preserves draft and UI state when attaching later, and displays panel notice', function optionalControllerAndNotice() {
  const element = document.createElement('webmcp-chat') as WebMCPChatElement
  element.configure({
    title: 'Connecting chat',
    notice: 'Downloading local model… 40%',
    suggestedPrompts: ['Check inventory']
  })
  document.body.append(element)
  const root = element.shadowRoot!
  const presentation = root.querySelector<HTMLElement>('.presentation')!
  presentation.showPopover = vi.fn()
  presentation.hidePopover = vi.fn()
  const panelNotice = root.querySelector<HTMLElement>('[part="notice"]')!
  const input = root.querySelector<HTMLTextAreaElement>('textarea')!
  const send = root.querySelector<HTMLButtonElement>('[type=submit]')!

  expect(panelNotice.hidden).toBe(false)
  expect(panelNotice.textContent).toBe('Downloading local model… 40%')
  expect(input.disabled).toBe(false)
  expect(send.disabled).toBe(true)

  element.setDraft('Unsent before controller ready')
  expect(input.value).toBe('Unsent before controller ready')

  const fixture = controller()
  element.configure({
    controller: fixture.api,
    title: 'Connecting chat',
    notice: 'Ready'
  })
  expect(input.value).toBe('Unsent before controller ready')
  expect(send.disabled).toBe(false)
  expect(panelNotice.textContent).toBe('Ready')

  element.notice = undefined
  expect(panelNotice.hidden).toBe(true)
  element.configure({ controller: fixture.api, mode: 'popup', notice: 'Syncing…' })
  expect(panelNotice.hidden).toBe(false)
  expect(panelNotice.textContent).toBe('Syncing…')
})
