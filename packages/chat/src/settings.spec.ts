import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PiController, PiSnapshot } from '@vampaz/webmcp-kit/pi'
import { defineWebMCPChat } from './chat'
import type { WebMCPChatSettings } from './interfaces/settings'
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

function settings(): WebMCPChatSettings {
  return {
    providers: [
      { id: 'first', label: 'First provider', models: [{ model: 'one', label: 'Model one' }] },
      {
        id: 'second',
        label: 'Second provider',
        models: [
          { model: 'two', label: 'Model two' },
          { model: 'three', label: 'Model three' }
        ]
      },
      { id: 'built-in', label: 'Built-in', models: [] }
    ],
    providerId: 'first',
    model: 'one',
    onChange: vi.fn(),
    confirmations: { enabled: true, onChange: vi.fn() }
  }
}

it('adds settings only when configured and preserves the draft and transcript', function () {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  expect(root.querySelector('[part="settings-button"]')).toBeNull()
  const content = document.createElement('p')
  content.slot = 'settings'
  content.textContent = 'Application diagnostics'
  element.append(content)
  fixture.publish({
    state: 'idle',
    messages: [{ id: 'reply', role: 'assistant', text: 'Saved reply' }]
  })
  const message = root.querySelector('li')
  element.setDraft('Unsent question')
  element.configure({ controller: fixture.api, settings: settings() })
  const button = root.querySelector<HTMLButtonElement>('[part="settings-button"]')!
  const region = root.querySelector<HTMLElement>('[part="settings"]')!
  expect(region.hidden).toBe(true)
  expect(button.getAttribute('aria-controls')).toBe(region.id)
  button.click()
  expect(region.hidden).toBe(false)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(root.querySelector<HTMLElement>('.composer')!.hidden).toBe(true)
  expect(root.querySelector<HTMLSlotElement>('slot[name="settings"]')!.assignedElements()).toEqual([
    content
  ])
  root.querySelector<HTMLButtonElement>('[data-settings-close]')!.click()
  expect(root.activeElement).toBe(button)
  expect(root.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('Unsent question')
  expect(root.querySelector('li')).toBe(message)
  expect(fixture.api.clear).not.toHaveBeenCalled()
  expect(fixture.api.stop).not.toHaveBeenCalled()
  button.click()
  element.configure({ controller: fixture.api })
  expect(root.querySelector('[part="settings"]')).toBeNull()
  expect(root.querySelector<HTMLElement>('.composer')!.hidden).toBe(false)
  expect(root.activeElement).toBe(root.querySelector('textarea'))
})

function picker(root: ShadowRoot) {
  return {
    button: root.querySelector<HTMLButtonElement>('[part="model-button"]')!,
    popover: root.querySelector<HTMLElement>('[part="model-picker"]')!,
    listbox: root.querySelector<HTMLElement>('[role="listbox"]')!,
    options: Array.from(root.querySelectorAll<HTMLElement>('[role="option"]'))
  }
}

it('chooses models from the composer without owning resolver or approval behavior', function () {
  const fixture = controller()
  const element = mount(fixture.api)
  const options = settings()
  element.configure({ controller: fixture.api, settings: options })
  const root = element.shadowRoot!
  const { button, popover, listbox, options: choices } = picker(root)
  expect(button.closest('.composer-tools')).not.toBeNull()
  expect(button.getAttribute('aria-label')).toBe('Model: Model one')
  expect(button.textContent).toBe('Model one')
  expect(choices.map((option) => option.textContent)).toEqual([
    'Model one',
    'Model two',
    'Model three',
    'Built-in'
  ])
  expect(choices[0].getAttribute('aria-selected')).toBe('true')
  expect(root.querySelectorAll('[role="group"]').length).toBe(3)
  button.click()
  expect(popover.hidden).toBe(false)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(root.activeElement).toBe(listbox)
  expect(listbox.getAttribute('aria-activedescendant')).toBe(choices[0].id)
  listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))
  listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))
  expect(listbox.getAttribute('aria-activedescendant')).toBe(choices[2].id)
  listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
  expect(options.onChange).toHaveBeenCalledWith('second', 'three')
  expect(popover.hidden).toBe(true)
  expect(root.activeElement).toBe(button)
  button.click()
  choices[3].click()
  expect(options.onChange).toHaveBeenLastCalledWith('built-in', undefined)
  button.click()
  choices[0].click()
  expect(options.onChange).toHaveBeenCalledTimes(2)
  root.querySelector<HTMLButtonElement>('[part="settings-button"]')!.click()
  const checkbox = root.querySelector<HTMLInputElement>('[type="checkbox"]')!
  checkbox.click()
  expect(options.confirmations!.onChange).toHaveBeenCalledWith(false)
  expect(fixture.api.send).not.toHaveBeenCalled()
  element.configure({
    controller: fixture.api,
    settings: { ...options, providerId: 'built-in', model: undefined, confirmations: undefined }
  })
  expect(picker(root).button.textContent).toBe('Built-in')
  expect(root.querySelector<HTMLElement>('.settings-approval-card')!.hidden).toBe(true)
})

it('closes the picker on Escape before other Escape handlers and searches long lists', function () {
  const fixture = controller()
  const element = mount(fixture.api)
  const options = settings()
  const many = Array.from({ length: 9 }, (_, index) => ({
    model: `m${index}`,
    label: `Model ${index}`,
    detail: index === 4 ? 'Large context' : undefined
  }))
  element.configure({
    controller: fixture.api,
    mode: 'popup',
    settings: { ...options, providers: [{ id: 'many', label: 'Many', models: many }] }
  })
  element.open()
  const root = element.shadowRoot!
  const { button, popover } = picker(root)
  button.click()
  const search = root.querySelector<HTMLInputElement>('.model-search input')!
  expect(root.activeElement).toBe(search)
  search.value = 'large'
  search.dispatchEvent(new Event('input'))
  const visible = picker(root).options.filter((option) => !option.hidden)
  expect(visible.map((option) => option.textContent)).toEqual(['Model 4Large context'])
  expect(search.getAttribute('aria-activedescendant')).toBe(visible[0].id)
  search.value = 'nothing'
  search.dispatchEvent(new Event('input'))
  expect(root.querySelector<HTMLElement>('.model-empty')!.hidden).toBe(false)
  search.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  )
  expect(popover.hidden).toBe(true)
  expect(root.querySelector<HTMLElement>('.panel')!.hidden).toBe(false)
  expect(root.activeElement).toBe(button)
})

it('disables changes while busy and renders labels and errors as text', function () {
  const fixture = controller()
  const element = mount(fixture.api)
  const options = settings()
  element.configure({
    controller: fixture.api,
    settings: { ...options, disabled: true, error: '<img src=x onerror=alert(1)>' },
    labels: { settings: 'Definições', closeSettings: 'Fechar definições' }
  })
  const root = element.shadowRoot!
  const button = root.querySelector<HTMLButtonElement>('[part="settings-button"]')!
  expect(button.getAttribute('aria-label')).toBe('Definições')
  expect(button.disabled).toBe(false)
  button.click()
  expect(root.querySelector<HTMLFieldSetElement>('.settings-approval-card')!.disabled).toBe(true)
  const models = picker(root)
  expect(models.button.disabled).toBe(true)
  element.openModelPicker()
  expect(models.popover.hidden).toBe(true)
  models.options[1].click()
  expect(options.onChange).not.toHaveBeenCalled()
  expect(root.querySelector('.settings-error')!.textContent).toContain('<img')
  expect(root.querySelector('img')).toBeNull()
})

it('opens settings and the picker from the application', function () {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, settings: settings() })
  const root = element.shadowRoot!
  element.openSettings()
  expect(root.querySelector<HTMLElement>('[part="settings"]')!.hidden).toBe(false)
  expect(root.activeElement).toBe(root.querySelector('[data-settings-close]'))
  element.openModelPicker()
  expect(root.querySelector<HTMLElement>('[part="settings"]')!.hidden).toBe(true)
  expect(picker(root).popover.hidden).toBe(false)
})

it('closes settings before a popup on Escape and restores focus when reopened', function () {
  const fixture = controller()
  const element = mount(fixture.api)
  element.configure({ controller: fixture.api, mode: 'popup', settings: settings() })
  element.open()
  const root = element.shadowRoot!
  const button = root.querySelector<HTMLButtonElement>('[part="settings-button"]')!
  const close = root.querySelector<HTMLButtonElement>('[data-settings-close]')!
  button.click()
  close.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })
  )
  expect(button.getAttribute('aria-expanded')).toBe('true')
  close.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  )
  expect(root.querySelector<HTMLElement>('.panel')!.hidden).toBe(false)
  expect(root.activeElement).toBe(button)
  button.click()
  element.close()
  element.open()
  expect(root.activeElement).toBe(close)
  element.focusComposer()
  expect(button.getAttribute('aria-expanded')).toBe('false')
  expect(root.activeElement).toBe(root.querySelector('textarea'))
})

it('dispatches model picker toggle events, invokes onModelPickerOpen, and renders loading or empty groups without fake options', function asyncProviderDiscovery() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const toggles: boolean[] = []
  element.addEventListener('webmcp-chat-model-picker-toggle', (event) => {
    toggles.push((event as CustomEvent<{ open: boolean }>).detail.open)
  })
  const onModelPickerOpen = vi.fn(() => {
    // Synchronous or async update works without Shadow DOM observers.
  })

  element.configure({
    controller: fixture.api,
    settings: {
      providers: [
        {
          id: 'local',
          label: 'Local WebLLM',
          loading: true,
          emptyLabel: 'Checking cached models…',
          models: []
        },
        {
          id: 'empty-provider',
          label: 'Custom Server',
          showGroupWhenEmpty: true,
          emptyLabel: 'No models found.',
          models: []
        }
      ],
      providerId: 'local',
      onChange: vi.fn(),
      onModelPickerOpen
    }
  })

  const { button, popover, options } = picker(root)
  expect(options).toEqual([])
  const groups = Array.from(root.querySelectorAll<HTMLElement>('[role="group"]'))
  expect(groups).toHaveLength(2)
  expect(groups[0]?.getAttribute('aria-busy')).toBe('true')
  expect(groups[0]?.querySelector('.model-group')?.classList.contains('visually-hidden')).toBe(
    false
  )
  expect(groups[0]?.querySelector('.model-group-empty')?.textContent).toBe(
    'Checking cached models…'
  )
  expect(groups[1]?.querySelector('.model-group-empty')?.textContent).toBe('No models found.')

  button.click()
  expect(popover.hidden).toBe(false)
  expect(onModelPickerOpen).toHaveBeenCalledOnce()
  expect(toggles).toEqual([true])
  expect(groups[0]?.hidden).toBe(false)
  expect(groups[1]?.hidden).toBe(false)
  expect(root.querySelector<HTMLElement>('.model-empty')!.hidden).toBe(true)

  element.configure({
    controller: fixture.api,
    settings: {
      providers: [
        {
          id: 'local',
          label: 'Local WebLLM',
          loading: false,
          models: [{ model: 'qwen', label: 'Qwen 2.5' }]
        }
      ],
      providerId: 'local',
      model: 'qwen',
      onChange: vi.fn(),
      onModelPickerOpen
    }
  })
  expect(picker(root).options).toHaveLength(1)

  button.click()
  expect(popover.hidden).toBe(true)
  expect(toggles).toEqual([true, false])
})

it('closes the picker on onModelPickerOpen errors, guards disconnected opens, and closes on element disconnect', async function pickerLifecycleAndErrors() {
  const fixture = controller()
  const element = mount(fixture.api)
  const root = element.shadowRoot!
  const toggles: boolean[] = []
  element.addEventListener('webmcp-chat-model-picker-toggle', (event) => {
    toggles.push((event as CustomEvent<{ open: boolean }>).detail.open)
  })

  const baseSettings = settings()
  element.configure({
    controller: fixture.api,
    settings: {
      ...baseSettings,
      onModelPickerOpen() {
        throw new Error('discovery failed')
      }
    }
  })

  const { button, popover } = picker(root)
  expect(function openWithFailure() {
    element.openModelPicker()
  }).toThrow('discovery failed')
  expect(popover.hidden).toBe(true)
  expect(button.getAttribute('aria-expanded')).toBe('false')
  expect(toggles).toEqual([false])

  toggles.length = 0
  element.configure({
    controller: fixture.api,
    settings: {
      ...baseSettings,
      onModelPickerOpen() {
        element.configure({
          controller: fixture.api,
          settings: { ...baseSettings, disabled: true }
        })
      }
    }
  })
  element.openModelPicker()
  expect(popover.hidden).toBe(true)
  expect(toggles).toEqual([false])

  toggles.length = 0
  element.configure({ controller: fixture.api, settings: baseSettings })
  element.openModelPicker()
  expect(popover.hidden).toBe(false)
  expect(toggles).toEqual([true])

  element.remove()
  await Promise.resolve()
  expect(popover.hidden).toBe(true)
  expect(button.getAttribute('aria-expanded')).toBe('false')
  expect(toggles).toEqual([true, false])
})
