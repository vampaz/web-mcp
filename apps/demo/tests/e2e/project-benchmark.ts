import { expect, test, type Page } from '@playwright/test'
import type { runProjectTurn } from '../../src/fixtures/overdue-projects'

type TurnOptions = Parameters<typeof runProjectTurn>[0]
type Sample = Awaited<ReturnType<typeof runProjectTurn>> & {
  pageState: 'cold' | 'warm'
  correct: boolean
  requests: number
  requestBytes: number
}

const program = `const list = await call('list_projects', {});
let winner = '';
let highest = -1;
for (const project of list.projects) {
  const page = await call('read_project_tasks', {project: project});
  let count = 0;
  for (const task of page.tasks) {
    if (task.status === 'open' && task.due < '2026-12-01') {
      count = count + 1;
    }
  }
  if (count > highest) {
    winner = project;
    highest = count;
  }
}
return {project: winner, count: highest};`

interface ToolOutput {
  projects?: string[]
  project?: string
  tasks?: { due: string; status: string }[]
  count?: number
}

// Script only the model's choices. Derive answers from the same resolver-visible
// tool results a real model receives, never from the fixture's source data.
async function scriptProjectModel(page: Page, question: TurnOptions['question']) {
  await page.route('**/__lmstudio/api/v1/models', (route) =>
    route.fulfill({ json: { models: [] } })
  )
  await page.route('**/__lmstudio/v1/chat/completions', async function choose(route) {
    const prompt: string = route.request().postDataJSON().messages[1].content
    const context = JSON.parse(prompt.split('Current app context:\n')[1]!.split('\n\n')[0]!)
    const tools: { name: string }[] = JSON.parse(
      prompt.split('Available tools:\n')[1]!.split('\n\n')[0]!
    )
    const outputs: ToolOutput[] = context.piConversation
      .filter((entry: { role: string }) => entry.role === 'toolResult')
      .map((entry: { result: { output: ToolOutput } }) => entry.result.output)

    function nextAction() {
      if (!outputs.length) {
        if (question === 'overdue' && tools.some(({ name }) => name === 'pi_execute'))
          return { toolName: 'pi_execute', input: { code: program } }
        return { toolName: 'list_projects', input: {} }
      }
      const first = outputs[0]
      if (!first)
        return { toolName: 'pi_reply', input: { text: 'No successful tool output was returned.' } }
      if (first.projects) {
        if (question === 'control')
          return { toolName: 'pi_reply', input: { text: String(first.projects.length) } }
        const next = first.projects.find(
          (project) => !outputs.some((out) => out.project === project)
        )
        if (next) return { toolName: 'read_project_tasks', input: { project: next } }
      }
      const counts = first.projects
        ? outputs.slice(1).map(({ project, tasks }) => ({
            project,
            count: tasks!.filter(({ due, status }) => status === 'open' && due < '2026-12-01')
              .length
          }))
        : [{ project: first.project, count: first.count! }]
      const winner = counts.sort((left, right) => right.count - left.count)[0]!
      return { toolName: 'pi_reply', input: { text: `${winner.project}: ${winner.count}` } }
    }
    const action = { ...nextAction(), confidence: 1, reason: 'Project benchmark' }
    await route.fulfill({
      json: { choices: [{ message: { content: JSON.stringify({ action }) } }] }
    })
  })
}

function median(values: number[]) {
  values.sort((a, b) => a - b)
  const middle = Math.floor(values.length / 2)
  return values.length % 2 ? values[middle]! : (values[middle - 1]! + values[middle]!) / 2
}

export function projectBenchmarks(source: 'scripted' | 'lmstudio') {
  for (const question of ['overdue', 'control'] as const) {
    for (const mode of ['codeMode=false', 'default'] as const) {
      test(`project benchmark: ${source} ${question} ${mode}`, async function benchmark({
        page
      }, info) {
        if (source === 'lmstudio') test.slow()
        let model = 'scripted-project-model'
        if (source === 'scripted') {
          await page.route(/\/$/, async function enforceCsp(route) {
            const response = await route.fetch()
            await route.fulfill({
              response,
              headers: { ...response.headers(), 'content-security-policy': "script-src 'self'" }
            })
          })
          await scriptProjectModel(page, question)
        } else {
          const config = await page.request.get('/__demo-config')
          model = (await config.json()).modelId
          expect(model).toBeTruthy()
        }
        const document = await page.goto('/')
        if (source === 'scripted')
          expect(document?.headers()['content-security-policy']).toBe("script-src 'self'")
        const requestSizes: number[] = []
        page.on('request', function measure(request) {
          if (
            request.method() === 'POST' &&
            request.url().endsWith('/__lmstudio/v1/chat/completions')
          )
            requestSizes.push(request.postDataBuffer()!.byteLength)
        })
        const samples: Sample[] = []
        // Cold = first send in this browser page. Warm = three more sends in
        // fresh conversations on that page. Model preflight already loaded the weights.
        for (let index = 0; index < 4; index++) {
          const offset = requestSizes.length
          const result = await page.evaluate(
            async function run(options: TurnOptions) {
              const fixture: typeof import('../../src/fixtures/overdue-projects') =
                // @ts-expect-error Vite serves this test fixture from the lab source.
                await import('/src/fixtures/overdue-projects.ts')
              return fixture.runProjectTurn(options)
            },
            { question, model, ...(mode === 'codeMode=false' ? { codeMode: false as const } : {}) }
          )
          const sizes = requestSizes.slice(offset)
          const expected = question === 'overdue' ? /^Cedar\s*:\s*2\.?$/i : /^3\.?$/
          samples.push({
            ...result,
            correct:
              result.outcome.status === 'completed' && expected.test(result.answer?.trim() ?? ''),
            pageState: index === 0 ? 'cold' : 'warm',
            requests: sizes.length,
            requestBytes: sizes.reduce((sum, size) => sum + size, 0)
          })
        }
        const report = {
          source,
          model,
          question,
          mode,
          samples,
          summary: ['cold', 'warm'].map(function summarize(pageState) {
            const runs = samples.filter((sample) => sample.pageState === pageState)
            return {
              pageState,
              runs: runs.length,
              correct: runs.filter(({ correct }) => correct).length,
              programRuns: runs.filter(({ programSucceeded }) => programSucceeded).length,
              medianRequests: median(runs.map(({ requests }) => requests)),
              medianRequestBytes: median(runs.map(({ requestBytes }) => requestBytes)),
              medianElapsedMs: median(runs.map(({ elapsedMs }) => elapsedMs))
            }
          })
        }
        await info.attach('project-benchmark.json', {
          body: JSON.stringify(report, null, 2),
          contentType: 'application/json'
        })
        console.log(model, question, mode, JSON.stringify(report.summary))
        for (const sample of samples) {
          expect(sample.correct, JSON.stringify(sample)).toBe(true)
          expect(sample.requestBytes).toBeGreaterThan(0)
          const reads =
            question === 'control'
              ? ['list_projects']
              : [
                  'list_projects',
                  'read_project_tasks:Alder',
                  'read_project_tasks:Cedar',
                  'read_project_tasks:Maple'
                ]
          expect([...sample.reads].sort()).toEqual(reads)
          const usesCode = question === 'overdue' && mode === 'default'
          const actions = sample.actions.map(({ toolName }) => toolName)
          expect(sample.programSucceeded).toBe(usesCode)
          expect(actions.includes('pi_execute')).toBe(usesCode)
          if (usesCode) {
            expect(actions).not.toContain('list_projects')
            expect(actions).not.toContain('read_project_tasks')
          }
          if (source === 'scripted') expect(sample.requests).toBe(usesCode ? 2 : reads.length + 1)
        }
      })
    }
  }
}
