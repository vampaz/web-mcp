import { createSSRApp, defineComponent, nextTick, onMounted, reactive, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { clearToolsForTest } from '@vampaz/webmcp-kit/testing'
import {
  defineTool,
  invokeTool,
  listTools,
  registerTool,
  type WebMCPTool
} from '@vampaz/webmcp-kit'

import { useWebMCPTool, useWebMCPTools, useWebMCPToolsList } from './index'
import { renderToString } from 'vue/server-renderer'
import { mountWithDeps } from './test-utils/mount-with-deps'

describe('useWebMCPTool', () => {
  beforeEach(() => {
    clearToolsForTest()
  })

  afterEach(() => {
    clearToolsForTest()
  })

  it('registers a tool for the component scope and unregisters on unmount', () => {
    const component = defineComponent({
      setup() {
        useWebMCPTool(
          defineTool({
            name: 'create_ticket',
            description: 'Create a support ticket from the current Vue screen.',
            inputSchema: {
              type: 'object',
              properties: {
                subject: { type: 'string' }
              },
              required: ['subject'],
              additionalProperties: false
            },
            execute(input) {
              return input
            }
          })
        )

        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)

    expect(
      listTools().map(function getToolName(registration) {
        return registration.tool.name
      })
    ).toEqual(['create_ticket'])

    wrapper.unmount()

    expect(listTools()).toEqual([])
  })

  it('registers when called from an already mounted component effect scope', () => {
    const component = defineComponent({
      setup() {
        onMounted(function mounted() {
          useWebMCPTool(
            defineTool({
              name: 'read_mounted',
              description: 'Read the mounted application state.',
              inputSchema: { type: 'object', properties: {} },
              execute() {
                return 1
              }
            })
          )
        })
        return function render() {
          return null
        }
      }
    })
    const wrapper = mountWithDeps(component)
    expect(listTools().map((registration) => registration.tool.name)).toEqual(['read_mounted'])
    wrapper.unmount()
    expect(listTools()).toEqual([])
  })

  it('does not register component tools during SSR', async () => {
    const component = defineComponent({
      setup() {
        useWebMCPTool(
          defineTool({
            name: 'read_value',
            description: 'Read the current value.',
            inputSchema: { type: 'object', properties: {} },
            execute() {
              return 1
            }
          })
        )
        return function render() {
          return null
        }
      }
    })
    await renderToString(createSSRApp(component))
    await renderToString(createSSRApp(component))
    expect(listTools()).toEqual([])
  })

  it('reacts to a dynamic when option', async () => {
    const available = ref(false)
    const component = defineComponent({
      setup() {
        useWebMCPTool(
          defineTool({
            name: 'create_ticket',
            description: 'Create a support ticket from the current Vue screen.',
            inputSchema: {
              type: 'object',
              properties: {
                subject: { type: 'string' }
              },
              required: ['subject'],
              additionalProperties: false
            },
            execute(input) {
              return input
            }
          }),
          {
            when: available
          }
        )

        return function render() {
          return null
        }
      }
    })

    mountWithDeps(component)

    expect(listTools()).toEqual([])

    available.value = true
    await nextTick()

    expect(listTools()).toHaveLength(1)
    await expect(
      invokeTool({
        toolName: 'create_ticket',
        input: { subject: 'Billing' }
      })
    ).resolves.toMatchObject({
      status: 'success',
      output: { subject: 'Billing' }
    })

    available.value = false
    await nextTick()

    expect(listTools()).toEqual([])
  })
})

describe('useWebMCPTools', () => {
  beforeEach(() => {
    clearToolsForTest()
  })

  afterEach(() => {
    clearToolsForTest()
  })

  function createTool(name: string) {
    return defineTool({
      name,
      description: `Run ${name} from the current Vue screen.`,
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute() {
        return name
      }
    })
  }

  function getToolNames() {
    return listTools().map((registration) => registration.tool.name)
  }

  it('registers the tool set on mount and unregisters it on unmount', () => {
    let handle!: ReturnType<typeof useWebMCPTools>
    const component = defineComponent({
      setup() {
        handle = useWebMCPTools([createTool('read_cart'), createTool('clear_cart')])
        expect(handle.getRegistrations()).toEqual([])
        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)
    expect(getToolNames()).toEqual(['read_cart', 'clear_cart'])
    expect(handle.getRegistrations().map((registration) => registration.tool.name)).toEqual([
      'read_cart',
      'clear_cart'
    ])

    wrapper.unmount()
    expect(listTools()).toEqual([])
    expect(handle.getRegistrations()).toEqual([])
  })

  it('does not register the tool set during SSR', async () => {
    const component = defineComponent({
      setup() {
        useWebMCPTools([createTool('read_cart')])
        return function render() {
          return null
        }
      }
    })
    await renderToString(createSSRApp(component))
    expect(listTools()).toEqual([])
  })

  it('reacts to a getter when option', async () => {
    const available = ref(false)
    const component = defineComponent({
      setup() {
        useWebMCPTools([createTool('read_cart'), createTool('clear_cart')], {
          when: () => available.value
        })
        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)
    expect(listTools()).toEqual([])

    available.value = true
    await nextTick()
    expect(getToolNames()).toEqual(['read_cart', 'clear_cart'])
    await expect(invokeTool({ toolName: 'clear_cart', input: {} })).resolves.toMatchObject({
      status: 'success',
      output: 'clear_cart'
    })

    available.value = false
    await nextTick()
    expect(listTools()).toEqual([])
    wrapper.unmount()
  })

  it('unregisters stale tool registrations when a watched tool is renamed', async () => {
    const tools = reactive<WebMCPTool[]>([
      {
        name: 'read_old',
        description: 'Read the screen state before the rename.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        execute() {
          return 'read_old'
        }
      }
    ])
    const component = defineComponent({
      setup() {
        useWebMCPTools(tools)
        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)
    expect(getToolNames()).toEqual(['read_old'])

    tools[0].name = 'read_new'
    await nextTick()
    expect(getToolNames()).toEqual(['read_new'])
    await expect(invokeTool({ toolName: 'read_old', input: {} })).resolves.toMatchObject({
      status: 'error',
      code: 'not_registered'
    })
    await expect(invokeTool({ toolName: 'read_new', input: {} })).resolves.toMatchObject({
      status: 'success',
      output: 'read_old'
    })

    wrapper.unmount()
    expect(listTools()).toEqual([])
  })

  it('re-registers watched tools when a tool callback changes', async () => {
    const tools = reactive<WebMCPTool[]>([
      {
        name: 'read_cart',
        description: 'Read the current cart.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        execute() {
          return 'first'
        }
      }
    ])
    const component = defineComponent({
      setup() {
        useWebMCPTools(tools)
        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)
    await expect(invokeTool({ toolName: 'read_cart', input: {} })).resolves.toMatchObject({
      status: 'success',
      output: 'first'
    })

    tools[0] = { ...tools[0], guard: () => false }
    await nextTick()
    await expect(invokeTool({ toolName: 'read_cart', input: {} })).resolves.toMatchObject({
      status: 'blocked',
      code: 'guard_blocked'
    })

    wrapper.unmount()
    expect(listTools()).toEqual([])
  })

  it('unregisters stale single tool registrations when the tool is renamed', async () => {
    const tool = reactive<WebMCPTool>({
      name: 'read_single',
      description: 'Read the screen state.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute() {
        return 'read_single'
      }
    })
    const component = defineComponent({
      setup() {
        useWebMCPTool(tool)
        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)
    expect(getToolNames()).toEqual(['read_single'])

    tool.name = 'read_single_new'
    await nextTick()
    expect(getToolNames()).toEqual(['read_single_new'])
    await expect(invokeTool({ toolName: 'read_single_new', input: {} })).resolves.toMatchObject({
      status: 'success',
      output: 'read_single'
    })

    wrapper.unmount()
    expect(listTools()).toEqual([])
  })

  it('registers no tool from the set when one name is already registered', async () => {
    const existing = registerTool(createTool('clear_cart'))
    const available = ref(false)
    const errors: unknown[] = []
    const component = defineComponent({
      setup() {
        useWebMCPTools([createTool('read_cart'), createTool('clear_cart')], { when: available })
        return function render() {
          return null
        }
      }
    })
    const wrapper = mountWithDeps(component, {
      global: {
        config: {
          errorHandler(error) {
            errors.push(error)
          }
        }
      }
    })

    available.value = true
    await nextTick()

    expect(errors).toHaveLength(1)
    expect(String(errors[0])).toContain('"clear_cart" is already registered')
    expect(listTools()).toEqual([existing])
    wrapper.unmount()
    expect(listTools()).toEqual([existing])
  })
})

describe('useWebMCPToolsList', () => {
  beforeEach(() => {
    clearToolsForTest()
  })

  afterEach(() => {
    clearToolsForTest()
  })

  it('tracks registered and unregistered tools reactively', async () => {
    let toolsList!: ReturnType<typeof useWebMCPToolsList>
    const component = defineComponent({
      setup() {
        toolsList = useWebMCPToolsList()
        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)
    expect(toolsList.value).toEqual([])

    const registration = registerTool(
      defineTool({
        name: 'read_item',
        description: 'Read an item from the list.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        execute() {
          return {}
        }
      })
    )
    await nextTick()
    expect(toolsList.value.map((r) => r.tool.name)).toEqual(['read_item'])

    registration.unregister()
    await nextTick()
    expect(toolsList.value).toEqual([])

    wrapper.unmount()
  })

  it('avoids deep-walking static tool schemas on mount', () => {
    let getterReads = 0
    function makeTool(name: string) {
      const tool = defineTool({
        name,
        description: 'Read static tool state.',
        inputSchema: {
          type: 'object',
          properties: {
            get nested() {
              getterReads += 1
              return { type: 'string', description: 'Nested field' }
            }
          },
          additionalProperties: false
        },
        execute() {
          return {}
        }
      })
      Object.defineProperty(tool, 'examples', {
        enumerable: true,
        get() {
          getterReads += 1
          return undefined
        }
      })
      return tool
    }

    getterReads = 0
    const direct = registerTool(makeTool('read_direct'))
    const directReads = getterReads
    direct.unregister()

    getterReads = 0
    const staticTool = makeTool('read_static')
    const component = defineComponent({
      setup() {
        useWebMCPTool(staticTool)
        return function render() {
          return null
        }
      }
    })
    const wrapper = mountWithDeps(component)
    expect(getterReads).toBe(directReads)
    wrapper.unmount()
  })

  it('tracks reactive nested tool properties', async () => {
    const schema = reactive({
      type: 'object',
      properties: { title: { type: 'string' } },
      required: [] as string[],
      additionalProperties: false
    })
    const tool = defineTool({
      name: 'save_nested',
      description: 'Save with a reactive nested schema.',
      inputSchema: schema,
      execute(input) {
        return input
      }
    })

    const component = defineComponent({
      setup() {
        useWebMCPTool(tool)
        return function render() {
          return null
        }
      }
    })

    const wrapper = mountWithDeps(component)
    await expect(invokeTool({ toolName: 'save_nested', input: {} })).resolves.toMatchObject({
      status: 'success'
    })

    schema.required.push('title')
    await nextTick()
    await expect(invokeTool({ toolName: 'save_nested', input: {} })).resolves.toMatchObject({
      status: 'error',
      code: 'invalid_input'
    })

    wrapper.unmount()
  })
})
