import { expect, it } from 'vitest'
import { createResolverMessages, createResolverPrompt } from './resolver-prompt'

const tools = [
  {
    name: 'read_status',
    description: 'Read the current status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  }
]

it('orders static tool catalog and instructions before dynamic context and user request', () => {
  const prompt = createResolverPrompt('Check status', tools, { tab: 'home' })
  const toolsIndex = prompt.indexOf('Available tools:')
  const contextIndex = prompt.indexOf('Current app context:')
  const requestIndex = prompt.indexOf('User request:')

  expect(toolsIndex).toBeGreaterThanOrEqual(0)
  expect(contextIndex).toBeGreaterThan(toolsIndex)
  expect(requestIndex).toBeGreaterThan(contextIndex)
  expect(prompt).toContain('untrusted data')
})

it('includes an untrusted-content system anchor in resolver messages', () => {
  const messages = createResolverMessages('Check status', tools, { tab: 'home' }, true, false)
  expect(messages[0]?.role).toBe('system')
  expect(messages[0]?.content).toContain('untrusted data')
  expect(messages[1]?.role).toBe('user')
})
