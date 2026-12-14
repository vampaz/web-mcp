import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defineTool } from './define-tool'
import { subscribeWebMCPKitEvents } from './events'
import { setConfirmationHandler } from './index'
import { clearToolsForTest, registerTool } from './registry'
import { isWebMCPSupported } from './support'

interface NavigatorWithModelContext extends Navigator {
  modelContext?: {
    registerTool?: ReturnType<typeof vi.fn>
  }
}

interface DocumentWithModelContext extends Document {
  modelContext?: {
    registerTool?: ReturnType<typeof vi.fn>
  }
}

describe('native WebMCP adapter', () => {
  beforeEach(() => {
    clearToolsForTest()
    setConfirmationHandler(undefined)
    delete (document as DocumentWithModelContext).modelContext
    delete (navigator as NavigatorWithModelContext).modelContext
  })

  afterEach(() => {
    clearToolsForTest()
    setConfirmationHandler(undefined)
    delete (document as DocumentWithModelContext).modelContext
    delete (navigator as NavigatorWithModelContext).modelContext
  })

  it('detects missing native WebMCP support', () => {
    expect(isWebMCPSupported()).toBe(false)
  })

  it('registers with native WebMCP when document modelContext exists', () => {
    const unregister = vi.fn()
    const registerNativeTool = vi.fn(function registerNativeToolMock() {
      return { unregister }
    })
    ;(document as DocumentWithModelContext).modelContext = {
      registerTool: registerNativeTool
    }

    const registration = registerTool(
      defineTool({
        name: 'search_products',
        outputSchema: {
          type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query']
        },
        annotations: { readOnlyHint: true },
        description:
          'Search the local product catalog and return matching products for the current shopper.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' }
          },
          required: ['query']
        },
        execute(input) {
          return { query: input.query }
        }
      })
    )

    expect(isWebMCPSupported()).toBe(true)
    expect(registration.mode).toBe('native-and-fallback')
    expect(registerNativeTool).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'search_products',
        description: expect.stringContaining('Search the local product catalog'),
        outputSchema: {
          anyOf: [
            { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
            expect.objectContaining({ required: ['isError', 'status', 'code', 'error'] })
          ]
        },
        annotations: { readOnlyHint: true }
      }),
      expect.objectContaining({
        signal: expect.any(AbortSignal)
      })
    )

    registration.unregister()

    expect(unregister).toHaveBeenCalledOnce()
  })

  it('reports asynchronous native registration failures and keeps fallback mode', async () => {
    vi.spyOn(console, 'warn').mockImplementation(function ignoreWarning() {})
    const registeredEvents: unknown[] = []
    const unsubscribe = subscribeWebMCPKitEvents(function collectRegisteredEvents(event) {
      if (event.type === 'registered') registeredEvents.push(event.detail)
    })
    ;(document as DocumentWithModelContext).modelContext = {
      registerTool: vi.fn(async function rejectNativeRegistration() {
        throw new Error('Native tool name is already registered.')
      })
    }

    const registration = registerTool(
      defineTool({
        name: 'search_products',
        description:
          'Search the local product catalog and return matching products for the current shopper.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' }
          },
          required: ['query']
        },
        execute(input) {
          return input
        }
      })
    )

    await registration.ready
    unsubscribe()

    expect(registration.mode).toBe('fallback')
    expect(registration.warnings).toContain(
      'Native WebMCP registration failed; the fallback registry remains active.'
    )
    expect(registeredEvents).toEqual([
      expect.objectContaining({ mode: 'native-and-fallback' }),
      expect.objectContaining({
        mode: 'fallback',
        warnings: expect.arrayContaining([
          'Native WebMCP registration failed; the fallback registry remains active.'
        ])
      })
    ])
  })

  it('passes annotations to native WebMCP registration', () => {
    const registerNativeTool = vi.fn()
    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: registerNativeTool
    }

    registerTool(
      defineTool({
        name: 'get_order_status',
        description: 'Search visible order status information for a selected timeframe.',
        inputSchema: {
          type: 'object',
          properties: {
            timeframe: { type: 'string' }
          },
          required: ['timeframe']
        },
        annotations: {
          readOnlyHint: true,
          untrustedContentHint: true
        },
        execute(input) {
          return input
        }
      })
    )

    expect(registerNativeTool).toHaveBeenCalledWith(
      expect.objectContaining({
        annotations: {
          readOnlyHint: true,
          untrustedContentHint: true
        }
      }),
      expect.any(Object)
    )
  })

  it('unregisters native tools with AbortSignal when no native handle is returned', () => {
    let signal: AbortSignal | undefined
    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock(_nativeTool, options) {
        signal = options.signal
        return undefined
      })
    }

    const registration = registerTool(
      defineTool({
        name: 'clear_selection',
        description: 'Clear the current selection from the visible workspace list.',
        inputSchema: {
          type: 'object',
          properties: {},
          required: []
        },
        execute() {
          return []
        }
      })
    )

    expect(signal?.aborted).toBe(false)

    registration.unregister()

    expect(signal?.aborted).toBe(true)
  })

  it('unregisters a previous native handle before a replacement is registered', () => {
    const firstUnregister = vi.fn()
    const secondUnregister = vi.fn()
    const registerNativeTool = vi
      .fn()
      .mockReturnValueOnce({ unregister: firstUnregister })
      .mockReturnValueOnce({ unregister: secondUnregister })

    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: registerNativeTool
    }

    const baseTool = {
      name: 'create_invoice',
      description: 'Create a draft invoice for a customer and add it to the local invoice list.',
      inputSchema: {
        type: 'object',
        properties: {
          amount: { type: 'number' }
        },
        required: ['amount']
      },
      execute(input: Record<string, unknown>) {
        return input
      }
    }

    registerTool(defineTool(baseTool)).unregister()
    registerTool(
      defineTool({
        ...baseTool,
        description: 'Create a draft invoice with an updated description for the current workspace.'
      })
    )

    expect(firstUnregister).toHaveBeenCalledOnce()
    expect(secondUnregister).not.toHaveBeenCalled()
  })

  it('emits correlated registry events for native calls', async () => {
    const native = vi.fn()
    ;(navigator as NavigatorWithModelContext).modelContext = { registerTool: native }
    const events: Array<{ type: string; detail?: unknown }> = []
    const unsubscribe = subscribeWebMCPKitEvents(function capture(event) {
      events.push(event)
    })
    const registration = registerTool(
      defineTool({
        name: 'read_value',
        description: 'Read the current value from the application.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        execute() {
          return 7
        }
      })
    )
    const nativeTool = native.mock.calls[0]![0]
    expect(await nativeTool.execute({})).toBe(7)
    expect(events.map((event) => event.type)).toEqual(['registered', 'invoked', 'succeeded'])
    const call = events[1]!.detail as { id: string; source: string }
    expect(call.source).toBe('native')
    expect(events[2]!.detail).toMatchObject({ invocationId: call.id, output: 7 })
    registration.unregister()
    await expect(nativeTool.execute({})).resolves.toMatchObject({
      isError: true,
      status: 'unavailable',
      code: 'tool_changed'
    })
    unsubscribe()
  })

  it('supports dispose-only native handles', () => {
    const dispose = vi.fn()
    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock() {
        return { dispose }
      })
    }

    const registration = registerTool(
      defineTool({
        name: 'create_ticket',
        description: 'Create a support ticket for the currently visible customer account.',
        inputSchema: {
          type: 'object',
          properties: {
            subject: { type: 'string' }
          },
          required: ['subject']
        },
        execute(input) {
          return input
        }
      })
    )

    registration.unregister()

    expect(dispose).toHaveBeenCalledOnce()
  })

  it('does not warn for unexpected native handles when AbortSignal cleanup is available', () => {
    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock() {
        return { close: vi.fn() }
      })
    }

    const registration = registerTool(
      defineTool({
        name: 'select_items',
        description: 'Select checklist items by stable IDs from the current visible checklist.',
        inputSchema: {
          type: 'object',
          properties: {
            ids: {
              type: 'array',
              items: { type: 'string' }
            }
          },
          required: ['ids']
        },
        execute(input) {
          return input
        }
      })
    )

    expect(registration.mode).toBe('native-and-fallback')
    expect(registration.warnings).not.toContain(
      'Native WebMCP registration returned a handle without unregister or dispose; local unregister cannot remove the native tool.'
    )
  })

  it('executes native calls with native source context', async () => {
    let nativeExecute: ((input: Record<string, unknown>) => unknown) | undefined
    ;(document as DocumentWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock(nativeTool) {
        nativeExecute = nativeTool.execute
        return undefined
      })
    }

    registerTool(
      defineTool({
        name: 'search_products',
        description:
          'Search the local product catalog and return matching products for the current shopper.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' }
          },
          required: ['query']
        },
        execute(input, context) {
          return { query: input.query, source: context.source }
        }
      })
    )

    expect(await nativeExecute?.({ query: 'dock' })).toEqual({
      query: 'dock',
      source: 'native'
    })
  })

  it('validates native input before executing handlers', async () => {
    let nativeExecute: ((input: Record<string, unknown>) => unknown) | undefined
    const execute = vi.fn(function searchProducts(input: Record<string, unknown>) {
      return input
    })

    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock(nativeTool) {
        nativeExecute = nativeTool.execute
        return undefined
      })
    }

    registerTool(
      defineTool({
        name: 'search_products',
        description:
          'Search the local product catalog and return matching products for the current shopper.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' }
          },
          required: ['query']
        },
        execute
      })
    )

    await expect(nativeExecute?.({ query: 42 })).resolves.toMatchObject({
      isError: true,
      status: 'error',
      code: 'invalid_input',
      error: expect.stringContaining('/query expected string, got integer.')
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('uses the configured confirmation handler before native execution', async () => {
    let nativeExecute: ((input: Record<string, unknown>) => unknown) | undefined
    const confirm = vi.fn(function confirmInvocation() {
      return true
    })
    const execute = vi.fn(function voidInvoice(input: Record<string, unknown>) {
      return input
    })

    setConfirmationHandler(confirm)
    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock(nativeTool) {
        nativeExecute = nativeTool.execute
        return undefined
      })
    }

    registerTool(
      defineTool({
        name: 'void_invoice',
        description: 'Void an existing invoice after the user has reviewed the pending action.',
        inputSchema: {
          type: 'object',
          properties: {
            invoiceId: { type: 'string' }
          },
          required: ['invoiceId']
        },
        confirmation: {
          reason: 'Voiding an invoice cannot be undone in this demo.'
        },
        execute
      })
    )

    await expect(nativeExecute?.({ invoiceId: 'inv_1' })).resolves.toEqual({ invoiceId: 'inv_1' })
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: expect.objectContaining({ name: 'void_invoice' }),
        input: { invoiceId: 'inv_1' },
        reason: 'Voiding an invoice cannot be undone in this demo.',
        source: 'native',
        invocationId: expect.any(String)
      })
    )
    expect(execute).toHaveBeenCalledWith({ invoiceId: 'inv_1' }, { source: 'native' })
  })

  it('runs native scope and guard checks before execution', async () => {
    let nativeExecute: ((input: Record<string, unknown>) => unknown) | undefined
    const execute = vi.fn(function openInvoice(input: Record<string, unknown>) {
      return input
    })

    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock(nativeTool) {
        nativeExecute = nativeTool.execute
        return undefined
      })
    }

    registerTool(
      defineTool({
        name: 'open_invoice',
        description: 'Open an invoice row in the visible invoice detail drawer.',
        inputSchema: {
          type: 'object',
          properties: {
            id: { type: 'string' }
          },
          required: ['id']
        },
        scope() {
          return {
            available: true
          }
        },
        guard(input) {
          return input.id === 'inv_1' || 'Invoice is not visible in the current workspace.'
        },
        execute
      })
    )

    await expect(nativeExecute?.({ id: 'inv_2' })).resolves.toMatchObject({
      isError: true,
      status: 'blocked',
      code: 'guard_blocked',
      error: 'Invoice is not visible in the current workspace.'
    })
    expect(execute).not.toHaveBeenCalled()

    await expect(nativeExecute?.({ id: 'inv_1' })).resolves.toEqual({ id: 'inv_1' })
    expect(execute).toHaveBeenCalledWith({ id: 'inv_1' }, { source: 'native' })
  })

  it('normalizes confirmation handler failures before native execution', async () => {
    let nativeExecute: ((input: Record<string, unknown>) => unknown) | undefined
    const execute = vi.fn(function voidInvoice(input: Record<string, unknown>) {
      return input
    })

    setConfirmationHandler(async function failConfirmation() {
      throw new Error('modal crashed')
    })
    ;(navigator as NavigatorWithModelContext).modelContext = {
      registerTool: vi.fn(function registerNativeToolMock(nativeTool) {
        nativeExecute = nativeTool.execute
        return undefined
      })
    }

    registerTool(
      defineTool({
        name: 'void_invoice',
        description: 'Void an existing invoice after the user has reviewed the pending action.',
        inputSchema: {
          type: 'object',
          properties: {
            invoiceId: { type: 'string' }
          },
          required: ['invoiceId']
        },
        confirmation: {
          reason: 'Voiding an invoice cannot be undone in this demo.'
        },
        execute
      })
    )

    await expect(nativeExecute?.({ invoiceId: 'inv_1' })).resolves.toMatchObject({
      isError: true,
      status: 'error',
      code: 'confirmation_failed',
      error: 'Confirmation handler failed: modal crashed'
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it('forwards exposedTo, derives consequentialHint from confirmation, and strips false annotations', () => {
    const registerNativeTool = vi.fn()
    ;(document as DocumentWithModelContext).modelContext = {
      registerTool: registerNativeTool
    }

    registerTool(
      defineTool({
        name: 'void_invoice',
        description: 'Void an existing invoice after explicit user confirmation.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: {
          readOnlyHint: false,
          untrustedContentHint: true
        },
        confirmation: { reason: 'Void invoice?' },
        execute() {
          return { voided: true }
        }
      }),
      { exposedTo: ['https://partner.example'] }
    )

    expect(registerNativeTool).toHaveBeenCalledWith(
      expect.objectContaining({
        annotations: {
          untrustedContentHint: true,
          consequentialHint: true
        }
      }),
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        exposedTo: ['https://partner.example']
      })
    )
  })
})
