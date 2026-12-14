import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import { gzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { artifact, run, verifyArtifact } from './fixtures'

// Gzip bytes of each entry's chunk graph: `eager` follows static imports, `total` adds lazy chunks.
// Reviewed 0.5.0 graph sizes after the schema/approval, chat, command-input and devtools additions:
// root 22,642; chat 12,404; command-input 27,065; devtools 30,263; hosted 8,331; mcp-bridge 23,453;
// pi 25,749 eager / 144,094 total; react 23,340; svelte 23,287; testing 24,907; vue 23,348; zod 22,979.
// New ceilings add 10% rounded up to 100 bytes. Preserve existing ceilings that already fit.
// Raise a ceiling only after reviewing the artifact's size increase and import graph.
// 0.6.0 chat: 13,707 bytes with the optional settings UI; no runtime dependencies added.
// Give that reviewed graph the same 10% headroom, rounded up to 100 bytes.
// 0.8.5 chat: 15,212 bytes after adding the themed settings select chevrons; no dependencies added.
// 0.9.0 chat: 20,093 bytes with the composer model picker, grouped tool rows and refined styles;
// no dependencies added.
// 0.8.3 explicit lifecycle machines share transition/deferred chunks and add no dependencies.
// Reviewed eager bytes: root 25,467; mcp-bridge 26,280; react 26,165; svelte 26,112;
// vue 26,173; zod 25,804; pi 29,428; command-input 29,838; hosted 9,630.
// Pi total is 149,727 bytes. Raise only exceeded ceilings with the same 10% policy above.
// Phase 5 default-schema, coded-error, and lint-ID growth reviews these graphs:
// root 28,171; mcp-bridge 29,117; react 28,876; svelte 28,816; vue 28,942; zod 28,508;
// pi 32,181 eager / 152,531 total. New ceilings add 10%, rounded up to 100.
const budgets: Record<string, { eager: number; total: number }> = {
  // Phase 1A/1B core trace-store, pagination, diagnostics, invocation stages, and scenario additions:
  // reviewed graphs: root 32,164; devtools 40,704; mcp-bridge 33,110; page-bridge 14,160;
  // react 32,868; svelte 32,809; testing 38,525; testing/playwright 34,479; vue 33,107; zod 32,501;
  // pi 36,986 eager; assistant 62,983 eager; server 11,570; command-input 33,744.
  '.': { eager: 35_400, total: 35_400 },
  // 0.9.x chat approval card, unread/persistence state, tool labels and Markdown styles:
  // reviewed graph 23,536 bytes (20,093 at 0.9.0). New ceiling adds 10%, rounded up to 100.
  './chat': { eager: 25_900, total: 25_900 },
  // Dependency-free Markdown entry: reviewed graph 1,154 bytes after the linear inline parser.
  './chat/markdown': { eager: 1_300, total: 1_300 },
  // Pi code mode: 57,729 eager / 220,333 total. Only the eager ceiling needs to rise (62,983).
  './assistant': { eager: 69_300, total: 242_400 },
  // New /server entry shares the pure resolver prompt, schema validation, and abort chunks.
  // Phase 1A prompt/schema updates raise the measured graph to 11,570 bytes; 10% policy applies.
  './server': { eager: 12_800, total: 12_800 },
  './command-input': { eager: 37_200, total: 37_200 },
  // Phase 1–2 shared core invocation, validation and security growth raises the reviewed
  // devtools graph to 40,704; 10% policy applies.
  './devtools': { eager: 44_800, total: 44_800 },
  './hosted': { eager: 10_600, total: 10_600 },
  // 0.9.0 page bridge shares the registry and invocation pipeline: 11,264 bytes.
  // Phase 1–2 shared core invocation/security growth raises the reviewed graph to 14,160;
  // 10% policy applies. The page bridge has no chat dependency.
  './page-bridge': { eager: 15_600, total: 15_600 },
  './mcp-bridge': { eager: 36_500, total: 36_500 },
  // Pi code mode: 36,986 eager / 202,114 total; total ceiling (214,800) still fits.
  './pi': { eager: 40_700, total: 214_800 },
  './react': { eager: 36_200, total: 36_200 },
  './svelte': { eager: 36_100, total: 36_100 },
  // 0.8.0 shares the native runner through the Playwright helper entry: 27,418 bytes.
  // Phase 1A/1B testing scenario & core growth raises the reviewed graph to 38,525;
  // 10% policy applies.
  './testing': { eager: 42_400, total: 42_400 },
  // 0.8.0 native journey runner adds shared resolution/schema validation: 25,596 bytes.
  // Phase 1A/1B core growth raises the reviewed graph to 34,479; 10% policy applies.
  // This Node-side testing entry has no effect on application entry budgets.
  './testing/playwright': { eager: 38_000, total: 38_000 },
  './vue': { eager: 36_500, total: 36_500 },
  './zod': { eager: 35_800, total: 35_800 }
}

it('keeps the CDN bundle within its gzip budget', async function cdnBundleSize() {
  await verifyArtifact()
  const { stdout: code } = await run('tar', ['-xOf', artifact, 'package/dist/cdn/webmcp-kit.js'], {
    maxBuffer: 8 * 1024 * 1024
  })
  const bytes = gzipSync(Buffer.from(code)).byteLength
  // The single-file CDN includes the code-mode runner: 223,826 bytes gzipped.
  expect(bytes).toBeLessThanOrEqual(246_300)
})

it('keeps each entry chunk graph within its gzip budget', async function bundleSize() {
  await verifyArtifact()
  const directory = await mkdtemp(join(tmpdir(), 'webmcp-bundle-size-'))
  try {
    await run('tar', ['-xzf', artifact, '-C', directory])
    const root = join(directory, 'package')
    const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
      name: string
      exports: Record<string, string | { default: string }>
    }
    const files = new Map<string, string>()
    for (const [path, value] of Object.entries(manifest.exports))
      if (typeof value !== 'string') files.set(path, posix.normalize(value.default))
    const sizes = new Map<string, number>()
    const imports = new Map<string, { eager: string[]; lazy: string[] }>()

    async function chunkImports(file: string) {
      const cached = imports.get(file)
      if (cached) return cached
      const code = await readFile(join(root, file), 'utf8')
      sizes.set(file, gzipSync(code).length)
      const found = { eager: [] as string[], lazy: [] as string[] }
      for (const match of code.matchAll(/\b(from\s*|import\s*\(\s*|import\s*)(['"])([^'"]+)\2/g)) {
        const specifier = match[3]
        const target =
          specifier.startsWith('./') || specifier.startsWith('../')
            ? posix.join(posix.dirname(file), specifier)
            : specifier === manifest.name || specifier.startsWith(`${manifest.name}/`)
              ? files.get(`.${specifier.slice(manifest.name.length)}`)
              : undefined
        if (target) (match[1].includes('(') ? found.lazy : found.eager).push(target)
      }
      imports.set(file, found)
      return found
    }

    async function graphSize(entry: string, lazy: boolean) {
      const seen = new Set<string>()
      const pending = [entry]
      while (pending.length) {
        const file = pending.pop()!
        if (seen.has(file)) continue
        seen.add(file)
        const found = await chunkImports(file)
        pending.push(...found.eager, ...(lazy ? found.lazy : []))
      }
      let total = 0
      for (const file of seen) total += sizes.get(file)!
      return total
    }

    const measured: Record<string, { eager: number; total: number }> = {}
    for (const [path, file] of files)
      measured[path] = { eager: await graphSize(file, false), total: await graphSize(file, true) }
    expect(Object.keys(measured).sort()).toEqual(Object.keys(budgets).sort())
    const exceeded = Object.entries(measured).flatMap(function overBudget([path, size]) {
      const budget = budgets[path]
      return size.eager > budget.eager || size.total > budget.total
        ? [`${path}: eager ${size.eager}/${budget.eager}, total ${size.total}/${budget.total}`]
        : []
    })
    expect(exceeded).toEqual([])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
