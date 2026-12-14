import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearToolsForTest, invokeTool, listTools } from './registry'
import {
  handleDeclarativeFormSubmit,
  inferFormInputSchema,
  registerFormTool,
  type WebMCPSubmitEvent
} from './forms'

interface DocumentWithModelContext extends Document {
  modelContext?: {
    registerTool?: ReturnType<typeof vi.fn>
  }
}

interface NavigatorWithModelContext extends Navigator {
  modelContext?: {
    registerTool?: ReturnType<typeof vi.fn>
  }
}

describe('form helpers', () => {
  beforeEach(() => {
    clearToolsForTest()
    document.body.innerHTML = ''
    delete (document as DocumentWithModelContext).modelContext
    delete (navigator as NavigatorWithModelContext).modelContext
  })

  afterEach(() => {
    clearToolsForTest()
    document.body.innerHTML = ''
    delete (document as DocumentWithModelContext).modelContext
    delete (navigator as NavigatorWithModelContext).modelContext
  })

  it('rejects duplicate tool names and restores the rejected form attributes', () => {
    const first = document.createElement('form')
    const second = document.createElement('form')
    second.setAttribute('tooldescription', 'Original form')
    const registration = registerFormTool({
      form: first,
      name: 'submit_form',
      description: 'Submit the first form.'
    })
    expect(() =>
      registerFormTool({
        form: second,
        name: 'submit_form',
        description: 'Submit the second form.'
      })
    ).toThrow('already registered')
    expect(listTools()).toEqual([registration])
    expect(second.getAttribute('toolname')).toBeNull()
    expect(second.getAttribute('tooldescription')).toBe('Original form')
    expect(first.getAttribute('toolname')).toBe('submit_form')
    registration.unregister()
    expect(first.getAttribute('toolname')).toBeNull()
  })

  it('infers schema from named form fields', () => {
    document.body.innerHTML = `
      <form>
        <label>Subject <input name="subject" required /></label>
        <label>Priority <input name="priority" type="number" /></label>
        <button type="submit">Submit</button>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    expect(inferFormInputSchema(form)).toEqual({
      type: 'object',
      properties: {
        subject: {
          type: 'string',
          description: 'Subject'
        },
        priority: {
          type: 'number',
          description: 'Priority'
        }
      },
      required: ['subject'],
      additionalProperties: false,
      'x-webmcp-source': 'form'
    })
  })

  it('registers and invokes a form-backed tool', async () => {
    document.body.innerHTML = `
      <form>
        <input name="subject" />
        <textarea name="body"></textarea>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    registerFormTool({
      form,
      name: 'create_support_ticket',
      description: 'Create a support ticket from the current form fields.',
      execute(input) {
        return {
          subject: input.subject,
          body: input.body
        }
      }
    })

    const result = await invokeTool({
      toolName: 'create_support_ticket',
      input: {
        subject: 'Billing',
        body: 'Cannot access invoices.'
      }
    })

    expect(form.getAttribute('toolname')).toBe('create_support_ticket')
    expect(result.output).toEqual({
      subject: 'Billing',
      body: 'Cannot access invoices.'
    })
  })

  it('uses native declarative form registration without registering the same tool imperatively', () => {
    const registerNativeTool = vi.fn()
    ;(document as DocumentWithModelContext).modelContext = {
      registerTool: registerNativeTool
    }
    document.body.innerHTML = `
      <form>
        <input name="subject" />
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    const registration = registerFormTool({
      form,
      name: 'create_support_ticket',
      description: 'Create a support ticket from the visible support form.'
    })

    expect(form.getAttribute('toolname')).toBe('create_support_ticket')
    expect(registration.mode).toBe('native-and-fallback')
    expect(registerNativeTool).not.toHaveBeenCalled()
  })

  it('removes declarative attributes when a form tool is unregistered', () => {
    document.body.innerHTML = `
      <form data-existing="true">
        <label>Email <input name="email" type="email" /></label>
      </form>
    `

    const form = document.querySelector('form')
    const email = document.querySelector('input')
    if (!form || !email) throw new Error('Expected test form.')

    const registration = registerFormTool({
      form,
      name: 'send_support_reply',
      description: 'Send a support reply to the visible customer email address.',
      fields: {
        email: {
          title: 'Customer email',
          description: 'Email address that receives the support reply.'
        }
      }
    })

    registration.unregister()

    expect(form.hasAttribute('toolname')).toBe(false)
    expect(form.hasAttribute('tooldescription')).toBe(false)
    expect(email.hasAttribute('toolparamtitle')).toBe(false)
    expect(email.hasAttribute('toolparamdescription')).toBe(false)
    expect(form.getAttribute('data-existing')).toBe('true')
  })

  it('keeps an existing form tool when a replacement definition is invalid', () => {
    document.body.innerHTML = `
      <form>
        <label>Subject <input name="subject" /></label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    const existing = registerFormTool({
      form,
      name: 'create_support_ticket',
      description: 'Create a support ticket from the visible support form.'
    })

    expect(function registerInvalidReplacement() {
      registerFormTool({
        form,
        name: 'create_support_ticket',
        description: ''
      })
    }).toThrow('Tool "create_support_ticket" must include a description.')

    expect(listTools()).toEqual([existing])
    expect(form.getAttribute('toolname')).toBe('create_support_ticket')
    expect(form.getAttribute('tooldescription')).toBe(
      'Create a support ticket from the visible support form.'
    )
  })

  it('passes numeric form input through to custom execute handlers', async () => {
    document.body.innerHTML = `
      <form>
        <label>Amount <input name="amount" type="number" /></label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    registerFormTool({
      form,
      name: 'create_invoice',
      description: 'Create an invoice from the visible form fields.',
      execute(input) {
        return {
          amount: input.amount
        }
      }
    })

    await expect(
      invokeTool({
        toolName: 'create_invoice',
        input: {
          amount: 42
        }
      })
    ).resolves.toMatchObject({
      status: 'success',
      output: {
        amount: 42
      }
    })
  })

  it('warns on risky form-backed tools', () => {
    document.body.innerHTML = `
      <form>
        <input name="email" />
        <input name="password" type="password" />
        <textarea name="body" data-tool-description="Support request details"></textarea>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    const registration = registerFormTool({
      form,
      name: 'submit_account_request',
      description: 'Submit the account request form for review by the support team.'
    })

    expect(registration.warnings).toContain('Form field "email" needs a specific tool description.')
    expect(registration.warnings).toContain(
      'Form field "email" is exposed without validation constraints.'
    )
    expect(registration.warnings).toContain(
      'Sensitive form field "password" should require explicit confirmation or be excluded.'
    )
  })

  it('warns when native WebMCP cannot enforce a form confirmation', () => {
    ;(document as DocumentWithModelContext).modelContext = { registerTool: vi.fn() }
    document.body.innerHTML = `
      <form>
        <label>Note <input name="note" /></label>
      </form>
    `
    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    const registration = registerFormTool({
      form,
      name: 'save_note',
      description: 'Save the note from the current form for the signed-in user.',
      confirmation: { reason: 'Save this note?' }
    })

    expect(registration.warnings).toContain(
      'Native WebMCP form tools do not run the kit confirmation pipeline; enforce approval in the form submit handler.'
    )
    expect(registration.warnings).not.toContain(
      'toolautosubmit submits this form without kit approval; do not combine it with confirmation.'
    )
  })

  it('adds a second warning when a native confirmed form uses toolautosubmit', () => {
    ;(document as DocumentWithModelContext).modelContext = { registerTool: vi.fn() }
    document.body.innerHTML = `
      <form toolautosubmit>
        <label>Note <input name="note" /></label>
      </form>
    `
    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    const registration = registerFormTool({
      form,
      name: 'save_note',
      description: 'Save the note from the current form for the signed-in user.',
      confirmation: { reason: 'Save this note?' }
    })

    expect(registration.warnings).toContain(
      'Native WebMCP form tools do not run the kit confirmation pipeline; enforce approval in the form submit handler.'
    )
    expect(registration.warnings).toContain(
      'toolautosubmit submits this form without kit approval; do not combine it with confirmation.'
    )
  })

  it('does not warn about native form confirmation without native WebMCP', () => {
    document.body.innerHTML = `
      <form>
        <label>Note <input name="note" /></label>
      </form>
    `
    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    const registration = registerFormTool({
      form,
      name: 'save_note',
      description: 'Save the note from the current form for the signed-in user.',
      confirmation: { reason: 'Save this note?' }
    })

    expect(registration.warnings).not.toContain(
      'Native WebMCP form tools do not run the kit confirmation pipeline; enforce approval in the form submit handler.'
    )
  })

  it('infers checkbox fields and official tool parameter description overrides', () => {
    document.body.innerHTML = `
      <form>
        <input name="acceptedTerms" type="checkbox" toolparamdescription="Whether the user accepted the terms." />
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    expect(inferFormInputSchema(form).properties?.acceptedTerms).toEqual({
      type: 'boolean',
      description: 'Whether the user accepted the terms.'
    })
  })

  it('keeps data-tool-description as a compatibility fallback', () => {
    document.body.innerHTML = `
      <form>
        <textarea name="body" data-tool-description="Support request details"></textarea>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    expect(inferFormInputSchema(form).properties?.body).toEqual({
      type: 'string',
      description: 'Support request details'
    })
  })

  it('applies explicit field metadata as official declarative attributes', () => {
    document.body.innerHTML = `
      <form>
        <input name="email" type="email" />
      </form>
    `

    const form = document.querySelector('form')
    const email = document.querySelector('input[name="email"]')
    if (!form || !email) throw new Error('Expected test form.')

    registerFormTool({
      form,
      name: 'send_support_reply',
      description: 'Send a support reply to the visible customer email address.',
      fields: {
        email: {
          title: 'Customer email',
          description: 'Email address that receives the support reply.'
        }
      }
    })

    expect(email.getAttribute('toolparamtitle')).toBe('Customer email')
    expect(email.getAttribute('toolparamdescription')).toBe(
      'Email address that receives the support reply.'
    )
    expect(inferFormInputSchema(form).properties?.email).toEqual({
      type: 'string',
      format: 'email',
      description: 'Email address that receives the support reply.'
    })
  })

  it('infers richer schemas from email, date, time, and select fields', () => {
    document.body.innerHTML = `
      <form>
        <label>Email <input name="email" type="email" required /></label>
        <label>Date <input name="date" type="date" /></label>
        <label>Time <input name="time" type="time" /></label>
        <label>Status
          <select name="status">
            <option value="">Choose</option>
            <option value="new">New</option>
            <option value="resolved">Resolved</option>
          </select>
        </label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    expect(inferFormInputSchema(form)).toEqual({
      type: 'object',
      properties: {
        email: {
          type: 'string',
          format: 'email',
          description: 'Email'
        },
        date: {
          type: 'string',
          format: 'date',
          description: 'Date'
        },
        time: {
          type: 'string',
          pattern: '^\\d{2}:\\d{2}$',
          description: 'Time'
        },
        status: {
          type: 'string',
          description: 'Status',
          enum: ['', 'new', 'resolved']
        }
      },
      required: ['email'],
      additionalProperties: false,
      'x-webmcp-source': 'form'
    })
  })

  it('infers native constraints and multi-select fields', () => {
    document.body.innerHTML = `
      <form>
        <label>Subject <input name="subject" minlength="4" maxlength="40" pattern="[A-Za-z ]+" /></label>
        <label>Amount <input name="amount" type="number" min="1" max="500" /></label>
        <label>Tags
          <select name="tags" multiple required>
            <option value="billing">Billing</option>
            <option value="access">Access</option>
          </select>
        </label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    expect(inferFormInputSchema(form)).toEqual({
      type: 'object',
      properties: {
        subject: {
          type: 'string',
          minLength: 4,
          maxLength: 40,
          pattern: '^(?:[A-Za-z ]+)$',
          description: 'Subject'
        },
        amount: {
          type: 'number',
          minimum: 1,
          maximum: 500,
          description: 'Amount'
        },
        tags: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['billing', 'access']
          },
          minItems: 1,
          description: 'Tags'
        }
      },
      required: ['tags'],
      additionalProperties: false,
      'x-webmcp-source': 'form'
    })
  })

  it('ignores invalid native number constraints instead of creating invalid schemas', () => {
    document.body.innerHTML = `
      <form>
        <label>Amount <input name="amount" type="number" min="not-a-number" max="Infinity" /></label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    expect(inferFormInputSchema(form).properties?.amount).toEqual({
      type: 'number',
      description: 'Amount'
    })
  })

  it('fills radio groups through RadioNodeList fields', async () => {
    document.body.innerHTML = `
      <form>
        <label>Low <input name="priority" type="radio" value="low" /></label>
        <label>High <input name="priority" type="radio" value="high" /></label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    registerFormTool({
      form,
      name: 'set_ticket_priority',
      description: 'Set the support ticket priority from the current form fields.'
    })

    await invokeTool({
      toolName: 'set_ticket_priority',
      input: {
        priority: 'high'
      }
    })

    const priority = form.elements.namedItem('priority')
    expect(priority).toBeInstanceOf(RadioNodeList)
    expect((priority as RadioNodeList).value).toBe('high')
  })

  it('exposes only editable fields and keeps prototype-named fields as own properties', async function test() {
    document.body.innerHTML = `<form>
      <input name="locked" value="original" readonly required>
      <input name="disabled" disabled required>
      <fieldset disabled><input name="nested" required></fieldset>
      <input name="token" type="hidden" value="private">
      <input name="attachment" type="file">
      <input name="reset" type="reset">
      <input name="__proto__" value="safe">
      <select name="status"><option value="">None</option><option value="active">Active</option>
        <optgroup disabled><option value="blocked">Blocked</option></optgroup></select>
    </form>`
    const form = document.querySelector('form')!
    const schema = inferFormInputSchema(form)
    expect(Object.keys(schema.properties!)).toEqual(['__proto__', 'status'])
    expect(schema.required).toEqual([])
    expect(schema.properties?.status).toMatchObject({ enum: ['', 'active'] })
    registerFormTool({ form, name: 'set_fields', description: 'Set the editable form fields.' })
    expect(
      await invokeTool({ toolName: 'set_fields', input: { locked: 'changed' } })
    ).toMatchObject({ code: 'invalid_input' })
    expect(await invokeTool({ toolName: 'set_fields', input: { status: '' } })).toMatchObject({
      status: 'success'
    })
    form.querySelector('select')!.disabled = true
    expect(await invokeTool({ toolName: 'set_fields', input: { status: 'active' } })).toMatchObject(
      { status: 'error' }
    )
    expect(form.querySelector('select')!.value).toBe('')
  })

  it('fills checkbox groups and validates full HTML patterns before changing fields', async function test() {
    document.body.innerHTML = `<form>
      <input name="code" pattern="[A-Z]+" value="OLD">
      <input name="tags" type="checkbox" value="a" checked>
      <input name="tags" type="checkbox" value="b">
    </form>`
    const form = document.querySelector('form')!
    registerFormTool({ form, name: 'set_fields', description: 'Set the editable form fields.' })
    expect(
      await invokeTool({ toolName: 'set_fields', input: { code: 'ABC123', tags: ['b'] } })
    ).toMatchObject({ code: 'invalid_input' })
    expect(form.querySelector('input')!.value).toBe('OLD')
    const result = await invokeTool<FormData>({
      toolName: 'set_fields',
      input: { code: 'NEW', tags: ['b'] }
    })
    expect(result.status).toBe('success')
    expect(result.output?.getAll('tags')).toEqual(['b'])
  })

  it('blocks form execution when native validity fails after filling', async () => {
    document.body.innerHTML = `
      <form>
        <label>Email <input name="email" type="email" required /></label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    registerFormTool({
      form,
      name: 'send_support_reply',
      description: 'Send a support reply to the visible customer email address.',
      execute(input) {
        return input
      }
    })

    await expect(
      invokeTool({
        toolName: 'send_support_reply',
        input: {
          email: 'not-an-email'
        }
      })
    ).resolves.toMatchObject({
      status: 'error',
      code: 'invalid_input',
      error: 'input validation failed: /email expected email format, got "not-an-email".'
    })
  })

  it('dispatches input and change events when filling fields', async () => {
    const events: string[] = []
    document.body.innerHTML = `
      <form>
        <input name="subject" />
        <textarea name="body"></textarea>
        <input name="accepted" type="checkbox" />
        <label>Low <input name="priority" type="radio" value="low" /></label>
        <label>High <input name="priority" type="radio" value="high" /></label>
      </form>
    `

    const form = document.querySelector('form')
    if (!form) throw new Error('Expected test form.')

    form.addEventListener('input', function handleInput(event) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        events.push(`input:${event.target.name}`)
      }
    })
    form.addEventListener('change', function handleChange(event) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        events.push(`change:${event.target.name}`)
      }
    })

    registerFormTool({
      form,
      name: 'update_support_ticket',
      description: 'Update the support ticket form fields.'
    })

    await invokeTool({
      toolName: 'update_support_ticket',
      input: {
        subject: 'Billing',
        body: 'Cannot access invoices.',
        accepted: true,
        priority: 'high'
      }
    })

    expect(events).toEqual([
      'input:subject',
      'change:subject',
      'input:body',
      'change:body',
      'input:accepted',
      'change:accepted',
      'input:priority',
      'change:priority'
    ])
  })

  it('infers annotations, fieldset/aria descriptions, descriptive select options, and extended input types', () => {
    document.body.innerHTML = `
      <form>
        <fieldset toolparamdescription="Preferred seating area">
          <label><input type="radio" name="seating" value="indoor" /> Indoor</label>
          <label><input type="radio" name="seating" value="patio" /> Patio</label>
        </fieldset>
        <input name="notes" aria-description="Dietary restrictions or allergies" />
        <label>When <input name="when" type="datetime-local" /></label>
        <label>Site <input name="site" type="url" /></label>
        <label>Phone <input name="phone" type="tel" /></label>
        <label>Rating <input name="rating" type="range" min="1" max="5" /></label>
        <label>Country
          <select name="country">
            <option value="US">United States</option>
            <option value="CA">Canada</option>
          </select>
        </label>
      </form>
    `
    const form = document.querySelector('form')!
    const schema = inferFormInputSchema(form)

    expect(schema.properties?.seating).toEqual({
      type: 'string',
      description: 'Preferred seating area',
      enum: ['indoor', 'patio']
    })
    expect(schema.properties?.notes).toEqual({
      type: 'string',
      description: 'Dietary restrictions or allergies'
    })
    expect(schema.properties?.when).toEqual({
      type: 'string',
      format: 'date-time',
      description: 'When'
    })
    expect(schema.properties?.site).toEqual({
      type: 'string',
      format: 'uri',
      description: 'Site'
    })
    expect(schema.properties?.phone).toEqual({
      type: 'string',
      pattern: '^\\+?[0-9\\s().-]{3,32}$',
      maxLength: 32,
      description: 'Phone'
    })
    expect(schema.properties?.rating).toEqual({
      type: 'number',
      minimum: 1,
      maximum: 5,
      description: 'Rating'
    })
    expect(schema.properties?.country).toEqual({
      type: 'string',
      description: 'Country',
      enum: ['US', 'CA'],
      anyOf: [
        { const: 'US', title: 'United States' },
        { const: 'CA', title: 'Canada' }
      ]
    })

    const registration = registerFormTool({
      form,
      name: 'reserve_table',
      description: 'Reserve a table using the visible form fields.',
      annotations: { consequentialHint: true }
    })
    expect(registration.tool.annotations).toEqual({ consequentialHint: true })
  })

  it('responds with structured field errors and results for declarative agent submits', async () => {
    document.body.innerHTML = `
      <form>
        <input name="party_size" type="number" min="1" value="0" />
        <input name="email" type="email" value="a@b.com" />
      </form>
    `
    const form = document.querySelector('form')!
    const respondWith = vi.fn()
    let submitPromise!: Promise<unknown>
    form.addEventListener('submit', function onSubmit(event) {
      const submitEvent = Object.assign(event, {
        agentInvoked: true,
        respondWith(promise: Promise<unknown>) {
          respondWith(promise)
        }
      }) as WebMCPSubmitEvent
      submitPromise = handleDeclarativeFormSubmit({
        event: submitEvent,
        onSubmit() {
          return { saved: true }
        }
      })
    })

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(respondWith).toHaveBeenCalledOnce()
    const agentResponse = await respondWith.mock.calls[0]![0]
    expect(agentResponse).toEqual([
      expect.objectContaining({
        field: 'party_size',
        value: '0'
      })
    ])
    await expect(submitPromise).resolves.toMatchObject({
      agentInvoked: true,
      errors: [expect.objectContaining({ field: 'party_size' })]
    })

    form.querySelector<HTMLInputElement>('input[name="party_size"]')!.value = '4'
    respondWith.mockClear()
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(respondWith).toHaveBeenCalledOnce()
    await expect(respondWith.mock.calls[0]![0]).resolves.toEqual({ saved: true })
  })

  it('surfaces submitError instead of result and settles validate/onValidationError exceptions', async () => {
    document.body.innerHTML = `<form><input name="note" value="ok" /></form>`
    const form = document.querySelector('form')!
    const respondWith = vi.fn()
    let submitPromise!: Promise<unknown>
    let mode: 'submit-throws' | 'validate-throws' | 'on-error-throws' = 'submit-throws'

    form.addEventListener('submit', function onSubmit(event) {
      const submitEvent = Object.assign(event, {
        agentInvoked: true,
        respondWith(promise: Promise<unknown>) {
          respondWith(promise)
        }
      }) as WebMCPSubmitEvent
      submitPromise = handleDeclarativeFormSubmit({
        event: submitEvent,
        validate() {
          if (mode === 'validate-throws') throw new Error('validate boom')
          if (mode === 'on-error-throws') return [{ field: 'note', message: 'bad note' }]
          return []
        },
        onValidationError() {
          if (mode === 'on-error-throws') throw new Error('onValidationError boom')
        },
        onSubmit() {
          throw new Error('submit boom')
        }
      })
    })

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await expect(respondWith.mock.calls[0]![0]).resolves.toEqual({
      error: 'submit boom',
      code: 'SUBMIT_FAILED',
      retryable: true
    })
    await expect(submitPromise).resolves.toEqual({
      agentInvoked: true,
      submitError: { error: 'submit boom', code: 'SUBMIT_FAILED', retryable: true }
    })

    mode = 'validate-throws'
    respondWith.mockClear()
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await expect(submitPromise).resolves.toEqual({
      agentInvoked: true,
      submitError: { error: 'validate boom', code: 'SUBMIT_FAILED', retryable: true }
    })

    mode = 'on-error-throws'
    respondWith.mockClear()
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await expect(submitPromise).resolves.toEqual({
      agentInvoked: true,
      submitError: { error: 'onValidationError boom', code: 'SUBMIT_FAILED', retryable: true }
    })
  })

  it('warns when native WebMCP cannot enforce consequentialHint form approvals', () => {
    ;(document as DocumentWithModelContext).modelContext = { registerTool: vi.fn() }
    document.body.innerHTML = `<form toolautosubmit><label>Note <input name="note" /></label></form>`
    const form = document.querySelector('form')!

    const registration = registerFormTool({
      form,
      name: 'delete_note',
      description: 'Delete the note from the current form for the signed-in user.',
      annotations: { consequentialHint: true }
    })

    expect(registration.warnings).toContain(
      'Native WebMCP form tools do not run the kit confirmation pipeline; enforce approval in the form submit handler.'
    )
    expect(registration.warnings).toContain(
      'toolautosubmit submits this form without kit approval; do not combine it with confirmation.'
    )
  })
})
