import { afterEach, describe, expect, it, vi } from 'vitest'

import type { WebMCPTool } from './interfaces/tool'
import { createHostedOpenAIResolver } from './hosted-openai-resolver'

const paidAccessKey = 'wmcp_pk_test_access123_secret123secret456'

describe('createHostedOpenAIResolver', function describeHostedOpenAIResolver() {
  afterEach(function cleanup() {
    delete window.turnstile
    delete window.webmcpCreateTurnstileToken
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('mints a session before resolving and never sends the publishable license to the spend endpoint', async function testSessionFlow() {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          token: 'wmcp_session.test.signature',
          tokenType: 'Bearer'
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          confidence: 0.91,
          input: { ids: ['item_8'] },
          reason: 'Selected water.',
          toolName: 'select_items'
        })
      )
    vi.stubGlobal('fetch', fetch)

    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      endpoint: '/api/webmcp/resolve',
      model: 'gpt-5.4-mini',
      sessionEndpoint: '/api/webmcp/session'
    })
    const tool = {
      ...createSelectItemsTool(),
      annotations: { readOnlyHint: false, destructiveHint: false },
      outputSchema: { type: 'object' }
    }
    const resolution = await resolver.resolve('Select water', [tool], {})
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body)).tools[0]).toMatchObject({
      annotations: tool.annotations,
      outputSchema: tool.outputSchema
    })

    expect(resolution.toolName).toBe('select_items')
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      '/api/webmcp/session',
      expect.objectContaining({
        method: 'POST'
      })
    )
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      '/api/webmcp/resolve',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer wmcp_session.test.signature'
        }),
        method: 'POST'
      })
    )

    const resolutionRequest = fetch.mock.calls[1]?.[1] as RequestInit
    expect(JSON.stringify(resolutionRequest)).not.toContain(paidAccessKey)
  })

  it('keeps a shared session request alive when one caller cancels', async function sharedCancellation() {
    let finish!: (response: Response) => void
    let sessionSignal: AbortSignal | undefined
    const session = new Promise<Response>(function pending(resolve) {
      finish = resolve
    })
    const fetch = vi.fn(async function hosted(url: string, init: RequestInit) {
      if (url.endsWith('/session')) {
        sessionSignal = init.signal as AbortSignal
        return session
      }
      return Response.json({
        toolName: 'select_items',
        input: { ids: ['item_8'] },
        confidence: 1,
        reason: 'Selected'
      })
    })
    vi.stubGlobal('fetch', fetch)
    const resolver = createHostedOpenAIResolver({ accessKey: paidAccessKey, model: 'test-model' })
    const controller = new AbortController()
    const first = resolver.resolve(
      'Select water',
      [createSelectItemsTool()],
      {},
      { signal: controller.signal }
    )
    const second = resolver.resolve('Select water', [createSelectItemsTool()], {})
    await vi.waitFor(() => expect(sessionSignal).toBeDefined())
    controller.abort()
    await expect(first).rejects.toThrow()
    expect(sessionSignal!.aborted).toBe(false)
    finish(Response.json({ token: 'shared-session', tokenType: 'Bearer' }))
    expect((await second).toolName).toBe('select_items')
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/session'))).toHaveLength(1)
  })

  it('starts a fresh session after all callers cancel and ignores a late old session', async function lastCancellation() {
    let finish!: (response: Response) => void
    let sessions = 0
    const old = new Promise<Response>(function pending(resolve) {
      finish = resolve
    })
    const tokens: string[] = []
    const fetch = vi.fn(async function hosted(url: string, init: RequestInit) {
      if (url.endsWith('/session'))
        return ++sessions === 1 ? old : Response.json({ token: 'new-session' })
      tokens.push((init.headers as Record<string, string>).Authorization)
      return Response.json({
        toolName: 'select_items',
        input: { ids: ['item_8'] },
        confidence: 1,
        reason: 'Selected'
      })
    })
    vi.stubGlobal('fetch', fetch)
    const resolver = createHostedOpenAIResolver({ accessKey: paidAccessKey, model: 'test-model' })
    const controller = new AbortController()
    const first = resolver.resolve(
      'Select water',
      [createSelectItemsTool()],
      {},
      { signal: controller.signal }
    )
    await vi.waitFor(() => expect(sessions).toBe(1))
    controller.abort()
    await expect(first).rejects.toThrow()
    await resolver.resolve('Select water', [createSelectItemsTool()], {})
    const late = Response.json({ token: 'old-session' })
    finish(late)
    await vi.waitFor(() => expect(late.bodyUsed).toBe(true))
    await resolver.resolve('Select water', [createSelectItemsTool()], {})
    expect(sessions).toBe(2)
    expect(tokens).toEqual(['Bearer new-session', 'Bearer new-session'])
  })

  it('caches fresh sessions for later resolutions', async function testSessionCache() {
    const fetch = vi.fn(async function fetchHostedResolver(url: string) {
      if (url === '/api/webmcp/session') {
        return Response.json({
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          token: 'wmcp_session.test.signature',
          tokenType: 'Bearer'
        })
      }

      return Response.json({
        confidence: 0.91,
        input: { ids: ['item_8'] },
        reason: 'Selected water.',
        toolName: 'select_items'
      })
    })
    vi.stubGlobal('fetch', fetch)

    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      endpoint: '/api/webmcp/resolve',
      model: 'gpt-5.4-mini',
      sessionEndpoint: '/api/webmcp/session'
    })

    await resolver.resolve('Select water', [createSelectItemsTool()], {})
    await resolver.resolve('Select water again', [createSelectItemsTool()], {})

    expect(
      fetch.mock.calls.filter(function filterSessionCall(call) {
        return call[0] === '/api/webmcp/session'
      })
    ).toHaveLength(1)
  })

  it('redacts key-like text from hosted provider errors', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'session' }))
      .mockResolvedValueOnce(
        Response.json(
          { error: 'Invalid credential Bearer sk-hosted-secret-1234567890' },
          { status: 400 }
        )
      )
    vi.stubGlobal('fetch', fetch)
    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      endpoint: '/api/webmcp/resolve',
      model: 'gpt-5.4-mini',
      sessionEndpoint: '/api/webmcp/session'
    })

    const failure = await resolver
      .resolve('Select', [createSelectItemsTool()])
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toContain('Hosted OpenAI returned 400')
    expect((failure as Error).message).toContain('[redacted]')
    expect((failure as Error).message).not.toContain('sk-hosted-secret')
  })

  it('reuses sessions without expiresAt and renews after an authentication failure', async () => {
    let expired = false
    const challenge = vi.fn(async () => 'challenge')
    window.webmcpCreateTurnstileToken = challenge
    const fetch = vi.fn(async function respond(url: string) {
      if (url === '/api/webmcp/session') return Response.json({ token: 'session' })
      if (expired) return Response.json({ error: 'Expired' }, { status: 401 })
      return Response.json({
        toolName: 'select_items',
        input: { ids: ['item_8'] },
        confidence: 1,
        reason: 'Select'
      })
    })
    vi.stubGlobal('fetch', fetch)
    const resolver = createHostedOpenAIResolver({ model: 'fixture', accessKey: paidAccessKey })
    await resolver.resolve('Select', [createSelectItemsTool()])
    await resolver.resolve('Select again', [createSelectItemsTool()])
    expect(challenge).toHaveBeenCalledOnce()
    expired = true
    await expect(resolver.resolve('Select', [createSelectItemsTool()])).rejects.toThrow()
    expired = false
    await resolver.resolve('Select', [createSelectItemsTool()])
    expect(challenge).toHaveBeenCalledTimes(2)
  })

  it('passes browser challenge tokens when a provider is registered', async function testChallengeToken() {
    const createToken = vi.fn(async () => 'turnstile-token')
    window.webmcpCreateTurnstileToken = createToken
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          token: 'wmcp_session.test.signature',
          tokenType: 'Bearer'
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          confidence: 0.91,
          input: { ids: ['item_8'] },
          reason: 'Selected water.',
          toolName: 'select_items'
        })
      )
    vi.stubGlobal('fetch', fetch)

    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      endpoint: '/api/webmcp/resolve',
      model: 'gpt-5.4-mini',
      sessionEndpoint: '/api/webmcp/session'
    })
    await resolver.resolve('Select water', [createSelectItemsTool()], {})

    const sessionRequest = fetch.mock.calls[0]?.[1] as RequestInit
    expect(createToken).toHaveBeenCalledWith({
      model: 'gpt-5.4-mini',
      serviceId: 'hosted-openai-resolver'
    })
    expect(JSON.parse(String(sessionRequest.body))).toMatchObject({
      turnstileToken: 'turnstile-token'
    })
  })

  it('creates invisible Turnstile tokens when a site key is configured', async function testTurnstileSiteKey() {
    let renderOptions: { callback: (token: string) => void } | undefined
    window.turnstile = {
      execute: vi.fn(function executeTurnstile() {
        renderOptions?.callback('turnstile-token')
      }),
      render: vi.fn(function renderTurnstile(_container, options) {
        renderOptions = options
        return 'turnstile-widget'
      }),
      remove: vi.fn(),
      reset: vi.fn()
    }
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          token: 'wmcp_session.test.signature',
          tokenType: 'Bearer'
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          confidence: 0.91,
          input: { ids: ['item_8'] },
          reason: 'Selected water.',
          toolName: 'select_items'
        })
      )
    vi.stubGlobal('fetch', fetch)

    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      browserChallengeSiteKey: 'turnstile-site-key',
      endpoint: '/api/webmcp/resolve',
      model: 'gpt-5.4-mini',
      sessionEndpoint: '/api/webmcp/session'
    })
    await resolver.resolve('Select water', [createSelectItemsTool()], {})

    const sessionRequest = fetch.mock.calls[0]?.[1] as RequestInit
    expect(window.turnstile.render).toHaveBeenCalledWith(
      expect.any(HTMLDivElement),
      expect.objectContaining({
        execution: 'execute',
        sitekey: 'turnstile-site-key',
        size: 'invisible'
      })
    )
    expect(window.turnstile.execute).toHaveBeenCalledWith('turnstile-widget')
    expect(JSON.parse(String(sessionRequest.body))).toMatchObject({
      turnstileToken: 'turnstile-token'
    })
  })

  it('allows another challenge-script request after a failed load', async function test() {
    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      browserChallengeSiteKey: 'site-key',
      model: 'test-model'
    })
    const pending = resolver.resolve('Select water', [createSelectItemsTool()], {})
    const rejected = expect(pending).rejects.toThrow('script failed to load')
    await vi.waitFor(function scriptReady() {
      expect(document.querySelector('script[src*="turnstile"]')).not.toBeNull()
    })
    const first = document.querySelector('script[src*="turnstile"]')!
    first.dispatchEvent(new Event('error'))
    await rejected
    expect(first.isConnected).toBe(false)
    const retry = resolver.resolve('Select water', [createSelectItemsTool()], {})
    const retryRejected = expect(retry).rejects.toThrow('script failed to load')
    await vi.waitFor(function scriptReady() {
      expect(document.querySelector('script[src*="turnstile"]')).not.toBeNull()
    })
    const second = document.querySelector('script[src*="turnstile"]')!
    expect(second).not.toBe(first)
    second.dispatchEvent(new Event('error'))
    await retryRejected
  })

  it('cancels pending browser challenges and removes the widget', async function test() {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    window.turnstile = {
      render: vi.fn(function render() {
        return 'pending-widget'
      }),
      execute: vi.fn(),
      remove: vi.fn(),
      reset: vi.fn()
    }
    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      browserChallengeSiteKey: 'site-key',
      model: 'test-model'
    })
    const controller = new AbortController()
    const pending = resolver.resolve(
      'Select water',
      [createSelectItemsTool()],
      {},
      { signal: controller.signal }
    )
    const rejected = expect(pending).rejects.toThrow()
    await vi.waitFor(function challengeStarted() {
      expect(window.turnstile!.execute).toHaveBeenCalled()
    })
    const container = vi.mocked(window.turnstile.render).mock.calls[0]![0]
    controller.abort()
    await rejected
    expect(window.turnstile.remove).toHaveBeenCalledWith('pending-widget')
    expect(container.isConnected).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })
})

function createSelectItemsTool(): WebMCPTool {
  return {
    description: 'Select checklist items.',
    async execute() {
      return {}
    },
    inputSchema: {
      additionalProperties: false,
      properties: {
        ids: {
          items: {
            type: 'string'
          },
          type: 'array'
        }
      },
      required: ['ids'],
      type: 'object'
    },
    name: 'select_items'
  }
}

describe('hosted endpoint resolution', function describeHostedEndpointResolution() {
  afterEach(function cleanup() {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('derives resolution and session endpoints from a base URL', async function testBaseUrlDerivation() {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          token: 'wmcp_session.test.signature',
          tokenType: 'Bearer'
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          confidence: 0.91,
          input: { ids: ['item_8'] },
          reason: 'Selected water.',
          toolName: 'select_items'
        })
      )
    vi.stubGlobal('fetch', fetch)

    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      baseUrl: 'https://webmcp.example/',
      model: 'gpt-5.4-mini'
    })
    await resolver.resolve('Select water', [createSelectItemsTool()], {})

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://webmcp.example/api/webmcp/session',
      expect.objectContaining({ method: 'POST' })
    )
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      'https://webmcp.example/api/webmcp/resolve',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('defaults to same-origin endpoints without a base URL', function testDefaultEndpoints() {
    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      model: 'gpt-5.4-mini'
    })

    expect(resolver.status).toBe('ready')
  })

  it('supports optional name, detail, and provider overrides', async function testOverrides() {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          token: 'wmcp_session.test.signature',
          tokenType: 'Bearer'
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          confidence: 0.91,
          input: { ids: ['item_8'] },
          reason: 'Selected water.',
          toolName: 'select_items'
        })
      )
    vi.stubGlobal('fetch', fetch)

    const resolver = createHostedOpenAIResolver({
      accessKey: paidAccessKey,
      baseUrl: 'https://webmcp.example',
      model: 'openrouter/auto',
      name: 'Hosted OpenRouter',
      detail: 'Custom hosted endpoint.',
      provider: 'openrouter'
    })
    expect(resolver.name).toBe('Hosted OpenRouter')
    expect(resolver.detail).toBe('Custom hosted endpoint.')
    await resolver.resolve('Select water', [createSelectItemsTool()], {})

    const resolveBody = JSON.parse(String(fetch.mock.calls[1]![1]?.body)) as { provider: string }
    expect(resolveBody.provider).toBe('openrouter')
  })
})
