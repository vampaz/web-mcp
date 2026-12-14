import { defineTool } from './define-tool'
import type { JsonSchema, RegisteredTool, ToolAnnotations, WebMCPTool } from './interfaces/tool'
import { registerToolWithCleanup } from './registry'
import { formatJsonValueValidationError, validateJsonValue } from './schema'
import { isWebMCPSupported } from './support'

export interface RegisterFormToolOptions<TOutput = FormData> {
  form: HTMLFormElement
  name: string
  description: string
  annotations?: ToolAnnotations
  confirmation?: WebMCPTool<FormInput, TOutput>['confirmation']
  fields?: Record<string, RegisterFormToolFieldOptions>
  execute?: (input: FormInput, form: HTMLFormElement) => Promise<TOutput> | TOutput
}

export interface RegisterFormToolFieldOptions {
  title?: string
  description?: string
}

export type FormInput = Record<string, string | number | boolean | string[]>

/** Registers a native form as a tool, inferring its input schema from the fields. */
export function registerFormTool<TOutput = FormData>(
  options: RegisterFormToolOptions<TOutput>
): RegisteredTool<FormInput, TOutput> {
  const restoreDraftAttributes = createFormToolAttributeRestorer(options.form, options.fields)
  applyFormToolOptions(options)

  let inputSchema: JsonSchema
  try {
    inputSchema = inferFormInputSchema(options.form)
  } finally {
    restoreDraftAttributes()
  }

  const tool = defineTool<FormInput, TOutput>({
    name: options.name,
    description: options.description,
    ...(options.annotations ? { annotations: options.annotations } : {}),
    inputSchema,
    confirmation: options.confirmation,
    execute(input) {
      const errors = validateJsonValue(input, inferFormInputSchema(options.form))
      if (errors.length) throw new Error(formatJsonValueValidationError(errors))
      fillForm(options.form, input)
      if (!options.form.checkValidity()) {
        throw new Error('Form input does not satisfy native validation constraints.')
      }

      if (options.execute) {
        return options.execute(input, options.form)
      }

      return new FormData(options.form) as TOutput
    }
  })

  const restoreAttributes = createFormToolAttributeRestorer(options.form, options.fields)
  applyFormToolOptions(options)

  try {
    return registerToolWithCleanup(
      tool,
      restoreAttributes,
      'declarative',
      getNativeFormConfirmationWarnings(options)
    )
  } catch (error) {
    restoreAttributes()
    throw error
  }
}

function getNativeFormConfirmationWarnings<TOutput>(
  options: RegisterFormToolOptions<TOutput>
): string[] {
  if (
    (!options.confirmation && options.annotations?.consequentialHint !== true) ||
    !isWebMCPSupported()
  )
    return []

  const warnings = [
    'Native WebMCP form tools do not run the kit confirmation pipeline; enforce approval in the form submit handler.'
  ]
  if (options.form.hasAttribute('toolautosubmit')) {
    warnings.push(
      'toolautosubmit submits this form without kit approval; do not combine it with confirmation.'
    )
  }
  return warnings
}

function applyFormToolOptions<TOutput>(options: RegisterFormToolOptions<TOutput>): void {
  options.form.setAttribute('toolname', options.name)
  options.form.setAttribute('tooldescription', options.description)
  applyFormToolFieldOptions(options.form, options.fields)
}

function createFormToolAttributeRestorer(
  form: HTMLFormElement,
  fields: RegisterFormToolOptions['fields']
): () => void {
  const snapshots: Array<[Element, string, string | null]> = [
    [form, 'toolname', form.getAttribute('toolname')],
    [form, 'tooldescription', form.getAttribute('tooldescription')]
  ]

  for (const name of Object.keys(fields ?? {})) {
    const field = form.elements.namedItem(name)
    const elements = field instanceof RadioNodeList ? Array.from(field) : [field]

    for (const element of elements) {
      if (!(element instanceof Element)) continue
      snapshots.push([element, 'toolparamtitle', element.getAttribute('toolparamtitle')])
      snapshots.push([
        element,
        'toolparamdescription',
        element.getAttribute('toolparamdescription')
      ])
    }
  }

  return function restoreFormToolAttributes() {
    for (const [element, attribute, value] of snapshots) {
      if (value === null) {
        element.removeAttribute(attribute)
      } else {
        element.setAttribute(attribute, value)
      }
    }
  }
}

export function inferFormInputSchema(form: HTMLFormElement): JsonSchema {
  const properties: Record<string, JsonSchema> = Object.create(null)
  const required: string[] = []
  const fields = Array.from(form.elements).filter(isNamedField)
  const seenNames = new Set<string>()

  for (const field of fields) {
    const name = field.name
    if (seenNames.has(name)) continue
    seenNames.add(name)

    const namedField = form.elements.namedItem(name)
    properties[name] =
      namedField instanceof RadioNodeList
        ? inferFieldGroupSchema(namedField, field)
        : inferFieldSchema(field)

    if (isRequiredField(namedField, field)) {
      required.push(name)
    }
  }

  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
    'x-webmcp-source': 'form'
  }
}

function inferFieldSchema(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
): JsonSchema {
  if (field instanceof HTMLInputElement && (field.type === 'number' || field.type === 'range')) {
    return {
      type: 'number',
      ...getNumberConstraints(field),
      description: getFieldDescription(field)
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'checkbox') {
    return {
      type: 'boolean',
      ...(field.required ? { const: true } : {}),
      description: getFieldDescription(field)
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'radio') {
    return { type: 'string', enum: [field.value], description: getFieldDescription(field) }
  }

  if (field instanceof HTMLSelectElement) {
    const enabledOptions = Array.from(field.options)
      .filter(function isEnabledOption(option) {
        return (
          !option.disabled &&
          !(option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled) &&
          (!field.required || field.multiple || option.value !== '')
        )
      })
      .map(function mapOption(option) {
        return {
          value: option.value,
          label: option.textContent?.replace(/\s+/g, ' ').trim() ?? ''
        }
      })

    const options = enabledOptions.map(function getValue(option) {
      return option.value
    })
    const hasDescriptiveLabels = enabledOptions.some(function hasDistinctLabel(option) {
      return (
        option.value !== '' &&
        option.label !== '' &&
        option.label.toLowerCase() !== option.value.toLowerCase()
      )
    })
    const optionAnyOf = hasDescriptiveLabels
      ? enabledOptions.map(function mapOptionSchema(option) {
          return {
            const: option.value,
            ...(option.label ? { title: option.label } : {})
          }
        })
      : undefined

    if (field.multiple) {
      return {
        type: 'array',
        items: {
          type: 'string',
          ...(options.length > 0 ? { enum: options } : {}),
          ...(optionAnyOf ? { anyOf: optionAnyOf } : {})
        },
        ...(field.required ? { minItems: 1 } : {}),
        description: getFieldDescription(field)
      }
    }

    return {
      type: 'string',
      description: getFieldDescription(field),
      ...(options.length > 0 ? { enum: options } : {}),
      ...(optionAnyOf ? { anyOf: optionAnyOf } : {})
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'email') {
    return {
      type: 'string',
      format: 'email',
      ...getStringConstraints(field),
      description: getFieldDescription(field)
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'url') {
    return {
      type: 'string',
      format: 'uri',
      ...getStringConstraints(field),
      description: getFieldDescription(field)
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'tel') {
    return {
      type: 'string',
      ...(!field.pattern ? { pattern: '^\\+?[0-9\\s().-]{3,32}$' } : {}),
      ...(field.maxLength < 0 ? { maxLength: 32 } : {}),
      ...getStringConstraints(field),
      description: getFieldDescription(field)
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'date') {
    return {
      type: 'string',
      format: 'date',
      description: getFieldDescription(field)
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'datetime-local') {
    return {
      type: 'string',
      format: 'date-time',
      description: getFieldDescription(field)
    }
  }

  if (field instanceof HTMLInputElement && field.type === 'time') {
    return {
      type: 'string',
      pattern: '^\\d{2}:\\d{2}$',
      description: getFieldDescription(field)
    }
  }

  return {
    type: 'string',
    ...getStringConstraints(field),
    description: getFieldDescription(field)
  }
}

function inferFieldGroupSchema(
  field: RadioNodeList,
  firstField: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
): JsonSchema {
  const fields = Array.from(field).filter(isNamedField)
  if (fields.length === 1) return inferFieldSchema(fields[0]!)
  const groupDescription = getFieldDescription(firstField, true)
  const checkboxes = fields.filter(function checkbox(element) {
    return element instanceof HTMLInputElement && element.type === 'checkbox'
  })
  if (checkboxes.length === fields.length) {
    return {
      type: 'array',
      items: {
        type: 'string',
        enum: checkboxes.map(function value(element) {
          return element.value
        })
      },
      description: groupDescription
    }
  }
  const radioOptions = Array.from(field)
    .filter(function isEnabledRadioOption(element): element is HTMLInputElement {
      return (
        element instanceof HTMLInputElement && element.type === 'radio' && isNamedField(element)
      )
    })
    .map(function mapRadioOption(element) {
      return element.value
    })

  if (radioOptions.length !== fields.length)
    throw new Error(
      `Form field "${firstField.name}" repeats a name outside a radio or checkbox group.`
    )

  return {
    type: 'string',
    description: groupDescription,
    enum: radioOptions
  }
}

function applyFormToolFieldOptions(
  form: HTMLFormElement,
  fields: RegisterFormToolOptions['fields']
): void {
  if (!fields) return

  for (const [name, options] of Object.entries(fields)) {
    const field = form.elements.namedItem(name)
    const elements = field instanceof RadioNodeList ? Array.from(field) : [field]

    for (const element of elements) {
      if (
        !(
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement ||
          element instanceof HTMLSelectElement
        )
      ) {
        continue
      }

      if (options.title) {
        element.setAttribute('toolparamtitle', options.title)
      }

      if (options.description) {
        element.setAttribute('toolparamdescription', options.description)
      }
    }
  }
}

function fillForm(form: HTMLFormElement, input: FormInput): void {
  for (const [name, value] of Object.entries(input)) {
    let field = form.elements.namedItem(name)
    if (!field) continue

    if (field instanceof RadioNodeList) {
      const fields = Array.from(field).filter(isNamedField)
      if (fields.length === 1) field = fields[0]!
      else {
        for (const item of fields) {
          if (!(item instanceof HTMLInputElement)) continue
          item.checked = Array.isArray(value)
            ? value.includes(item.value)
            : item.value === String(value)
          if (item.type === 'checkbox' || item.checked) dispatchFieldEvents(item)
        }
        continue
      }
    }

    if (field instanceof HTMLInputElement && ['checkbox', 'radio'].includes(field.type)) {
      field.checked = field.type === 'checkbox' ? Boolean(value) : field.value === String(value)
      dispatchFieldEvents(field)
      continue
    }

    if (
      field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement ||
      field instanceof HTMLSelectElement
    ) {
      if (field instanceof HTMLSelectElement && field.multiple && Array.isArray(value)) {
        const values = new Set(value.map(String))
        Array.from(field.options).forEach(function syncSelectedOption(option) {
          option.selected = values.has(option.value)
        })
        dispatchFieldEvents(field)
        continue
      }

      field.value = Array.isArray(value) ? (value[0] ?? '') : String(value)
      dispatchFieldEvents(field)
    }
  }
}

function getNumberConstraints(field: HTMLInputElement): Pick<JsonSchema, 'minimum' | 'maximum'> {
  const minimum = getOptionalNumber(field.min)
  const maximum = getOptionalNumber(field.max)

  return {
    ...(minimum !== undefined ? { minimum } : {}),
    ...(maximum !== undefined ? { maximum } : {})
  }
}

function getOptionalNumber(value: string): number | undefined {
  if (!value) return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function getStringConstraints(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
): Pick<JsonSchema, 'minLength' | 'maxLength' | 'pattern'> {
  if (field instanceof HTMLSelectElement) return {}

  return {
    ...(field.minLength >= 0 ? { minLength: field.minLength } : {}),
    ...(field.maxLength >= 0 ? { maxLength: field.maxLength } : {}),
    ...(field instanceof HTMLInputElement && field.pattern
      ? { pattern: `^(?:${field.pattern})$` }
      : {})
  }
}

function isRequiredField(
  namedField: Element | RadioNodeList | null,
  fallbackField: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
): boolean {
  if (namedField instanceof RadioNodeList) {
    return Array.from(namedField).some(function hasRequiredField(element) {
      return isFormControl(element) && isNamedField(element) && element.required
    })
  }

  return 'required' in fallbackField && fallbackField.required
}

function isFormControl(
  element: unknown
): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  )
}

function dispatchFieldEvents(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
): void {
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.dispatchEvent(new Event('change', { bubbles: true }))
}

function getFieldDescription(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  preferFieldset = false
): string {
  const toolParamDescription = field.getAttribute('toolparamdescription')?.trim()
  if (toolParamDescription) return toolParamDescription

  const explicitDescription = field.getAttribute('data-tool-description')?.trim()
  if (explicitDescription) return explicitDescription

  const fieldsetDescription = field
    .closest('fieldset')
    ?.getAttribute('toolparamdescription')
    ?.trim()
  if (preferFieldset && fieldsetDescription) return fieldsetDescription

  const label = getLabelDescription(field)
  if (label) return label

  const ariaDescription = field.getAttribute('aria-description')?.trim()
  if (ariaDescription) return ariaDescription

  if (fieldsetDescription) return fieldsetDescription

  return field.name
}

function getLabelDescription(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
): string {
  const label = field.labels?.[0]
  if (!label) return ''

  const clone = label.cloneNode(true)
  if (!(clone instanceof HTMLElement)) return label.textContent?.trim() ?? ''

  clone
    .querySelectorAll('button, input, meter, output, progress, select, textarea')
    .forEach(function removeLabelableElement(element) {
      element.remove()
    })

  return clone.textContent?.replace(/\s+/g, ' ').trim() ?? ''
}

function isNamedField(
  element: Element
): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return (
    (element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement) &&
    Boolean(element.name) &&
    !element.matches(':disabled') &&
    !('readOnly' in element && element.readOnly) &&
    element.type !== 'hidden' &&
    element.type !== 'file' &&
    element.type !== 'reset' &&
    element.type !== 'image' &&
    element.type !== 'submit' &&
    element.type !== 'button'
  )
}

export interface DeclarativeFormFieldError {
  field: string
  value?: unknown
  message: string
}

export interface WebMCPSubmitEvent extends SubmitEvent {
  agentInvoked?: boolean
  respondWith?: (response: Promise<unknown>) => void
}

export interface HandleDeclarativeFormSubmitOptions<TResult = unknown> {
  event: WebMCPSubmitEvent
  validate?: (
    formData: FormData,
    form: HTMLFormElement
  ) => DeclarativeFormFieldError[] | Promise<DeclarativeFormFieldError[]>
  onSubmit?: (formData: FormData, form: HTMLFormElement) => TResult | Promise<TResult>
  onValidationError?: (errors: DeclarativeFormFieldError[], form: HTMLFormElement) => void
  preventDefault?: boolean
}

export interface HandleDeclarativeFormSubmitResult<TResult = unknown> {
  agentInvoked: boolean
  errors?: DeclarativeFormFieldError[]
  result?: TResult
  submitError?: {
    error: string
    code: string
    retryable: boolean
  }
}

/**
 * Handles a declarative `<form toolname>` submit event, validating inputs and resolving
 * structured field errors or submission payloads through `event.respondWith()` for agents.
 */
export function handleDeclarativeFormSubmit<TResult = unknown>(
  options: HandleDeclarativeFormSubmitOptions<TResult>
): Promise<HandleDeclarativeFormSubmitResult<TResult>> {
  const { event } = options
  const form =
    event.currentTarget instanceof HTMLFormElement
      ? event.currentTarget
      : event.target instanceof HTMLFormElement
        ? event.target
        : undefined
  if (!form) {
    throw new Error('handleDeclarativeFormSubmit requires a form submit event.')
  }

  const agentInvoked = Boolean(event.agentInvoked)
  if (agentInvoked || options.preventDefault !== false) {
    event.preventDefault()
  }

  const work = (async function processDeclarativeSubmit() {
    const formData = new FormData(form)
    const errors = collectNativeFormErrors(form, formData)
    try {
      if (options.validate) {
        const customErrors = await options.validate(formData, form)
        errors.push(...customErrors)
      }
      if (errors.length > 0) {
        options.onValidationError?.(errors, form)
        return { kind: 'errors' as const, errors }
      }
      if (!options.onSubmit) {
        return { kind: 'ok' as const, result: undefined as TResult }
      }
      const result = await options.onSubmit(formData, form)
      return { kind: 'ok' as const, result }
    } catch (error) {
      return {
        kind: 'submit_error' as const,
        payload: {
          error: error instanceof Error ? error.message : 'Form submission failed.',
          code: 'SUBMIT_FAILED',
          retryable: true
        }
      }
    }
  })()

  if (agentInvoked && typeof event.respondWith === 'function') {
    event.respondWith(
      work.then(function toAgentResponse(outcome) {
        if (outcome.kind === 'errors') return outcome.errors
        if (outcome.kind === 'submit_error') return outcome.payload
        return outcome.result
      })
    )
  }

  return work.then(function toCallerOutcome(outcome) {
    if (outcome.kind === 'errors') return { agentInvoked, errors: outcome.errors }
    if (outcome.kind === 'submit_error') {
      return { agentInvoked, submitError: outcome.payload }
    }
    return { agentInvoked, result: outcome.result }
  })
}

function collectNativeFormErrors(
  form: HTMLFormElement,
  formData: FormData
): DeclarativeFormFieldError[] {
  const errors: DeclarativeFormFieldError[] = []
  const seen = new Set<string>()
  for (const element of Array.from(form.elements)) {
    if (!isNamedField(element) || seen.has(element.name)) continue
    if (!element.validity.valid) {
      seen.add(element.name)
      errors.push({
        field: element.name,
        value: formData.get(element.name),
        message: element.validationMessage || `Invalid value for ${element.name}.`
      })
    }
  }
  return errors
}
