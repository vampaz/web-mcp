import { defineTool, registerTool, type ToolResolution } from '@vampaz/webmcp-kit'
import { createPiHarness, createRegistryToolHost } from '@vampaz/webmcp-kit/pi'
import { createDemoProviders } from '../providers'

const projects = {
  Alder: [
    { title: 'Review estimates', due: '2026-11-24', status: 'open' },
    { title: 'File report', due: '2026-12-01', status: 'open' },
    { title: 'Approve plans', due: '2026-11-20', status: 'done' }
  ],
  Cedar: [
    { title: 'Check wiring', due: '2026-11-29', status: 'open' },
    { title: 'Order tiles', due: '2026-11-30', status: 'open' },
    { title: 'Inspect roof', due: '2026-12-05', status: 'open' }
  ],
  Maple: [
    { title: 'Confirm survey', due: '2026-11-28', status: 'done' },
    { title: 'Book delivery', due: '2026-12-01', status: 'open' }
  ]
}

const questions = {
  overdue:
    'Which project has the most overdue tasks on 2026-12-01? Count open tasks due strictly before that date. Reply with just the winning project name, a colon, and its count.',
  control: 'How many projects are there? Reply with just the number.'
}

export async function openProjectFixture(options: { model: string; codeMode?: false }) {
  const reads: string[] = []
  const list = registerTool(
    defineTool({
      name: 'list_projects',
      description: 'List all project names as {projects: string[]}. Use to discover projects.',
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute() {
        reads.push('list_projects')
        return { projects: Object.keys(projects) }
      }
    })
  )
  const tasks = registerTool(
    defineTool({
      name: 'read_project_tasks',
      description:
        'Read all tasks for one project as {project, tasks: [{title, due, status}]}. Due dates are YYYY-MM-DD. Status is open or done.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        type: 'object',
        properties: { project: { type: 'string', description: 'Name returned by list_projects.' } },
        required: ['project'],
        additionalProperties: false
      },
      execute({ project }) {
        reads.push(`read_project_tasks:${project}`)
        if (!Object.hasOwn(projects, project)) throw new Error('Choose a listed project name.')
        return { project, tasks: projects[project as keyof typeof projects] }
      }
    })
  )
  try {
    const provider = createDemoProviders(false).find(({ id }) => id === 'lm-studio')!
    const resolver = await provider.create(options.model)
    const actions: Pick<ToolResolution, 'toolName' | 'input'>[] = []
    const controller = await createPiHarness({
      session: {
        namespace: 'project-benchmark',
        ownerId: 'fixture',
        conversationId: crypto.randomUUID()
      },
      resolver: {
        ...resolver,
        async resolve(...args) {
          const action = await resolver.resolve(...args)
          actions.push({ toolName: action.toolName, input: action.input })
          return action
        }
      },
      host: createRegistryToolHost(undefined, {
        include: ({ name }) => name === 'list_projects' || name === 'read_project_tasks'
      }),
      ...(options.codeMode === false ? { codeMode: false } : {})
    })
    return {
      controller,
      reads,
      actions,
      async dispose() {
        try {
          await controller.clear()
        } finally {
          list.unregister()
          tasks.unregister()
          await controller.destroy()
          resolver.dispose?.()
        }
      }
    }
  } catch (error) {
    list.unregister()
    tasks.unregister()
    throw error
  }
}

export async function runProjectTurn(options: {
  question: keyof typeof questions
  model: string
  codeMode?: false
}) {
  const { controller, reads, actions, dispose } = await openProjectFixture(options)
  try {
    const start = performance.now()
    const outcome = await controller.send(questions[options.question])
    const elapsedMs = performance.now() - start
    const { messages } = controller.getSnapshot()
    const answer = messages.filter(({ role }) => role === 'assistant').at(-1)?.text
    const programSucceeded = messages.some(
      (message) => message.toolName === 'pi_execute' && message.status === 'success'
    )
    return { answer, elapsedMs, outcome, reads, actions, programSucceeded }
  } finally {
    await dispose()
  }
}
