import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { createDeferred } from '../../core/src/deferred'
import { copyPiValue, PiProgramInputError, runPiProgram } from './code-runner'

function run(source: string, call: Parameters<typeof runPiProgram>[1] = vi.fn()) {
  return runPiProgram(source, call, new AbortController().signal)
}

describe('Pi program runner', () => {
  it('aggregates dependent reads in order and returns only the summary', async () => {
    const call = vi.fn(async (name: string, input: Record<string, unknown>) => {
      if (name === 'list') return { projects: [{ id: 'a' }, { id: 'b' }] }
      return input.id === 'a'
        ? [
            { open: true, due: '2026-11-18' },
            { open: false, due: '2026-10-10' }
          ]
        : [
            { open: true, due: '2026-11-17' },
            { open: true, due: '2026-11-30' }
          ]
    })
    const result = await run(
      `
      const projects = (await call('list', {})).projects;
      let winner = null;
      for (const project of projects) {
        const tasks = await call('read', {id: project.id});
        let count = 0;
        for (const task of tasks) {
          if (task.open && task.due < '2026-12-01') count++;
        }
        if (!winner || count > winner.count) winner = {id: project.id, count};
      }
      return winner;
    `,
      call
    )
    expect(result).toEqual({ id: 'b', count: 2 })
    expect(call.mock.calls.map(([name, input]) => [name, input])).toEqual([
      ['list', {}],
      ['read', { id: 'a' }],
      ['read', { id: 'b' }]
    ])
  })

  it('preserves local scopes, early returns, and short-circuit evaluation', async () => {
    const call = vi.fn()
    const result = await run(
      `
      let name = 'outer';
      for (const entry of [{name: 'inner'}]) {
        const name = entry.name;
        if (false && await call('unused', {})) return null;
        if (entry.name === name) return [name, entry.absent ?? 'missing', [1,2].length];
        else return null;
      }
      return name;
    `,
      call
    )
    expect(result).toEqual(['inner', 'missing', 2])
    expect(call).not.toHaveBeenCalled()
  })

  it.each([
    [
      'numeric operators',
      'let n = -2; n += 5; return [(n * 8 / 2) % 5, --n, n++, n - 2];',
      [2, 2, 2, 1]
    ],
    [
      'comparisons',
      'return [3 >= 3, 3 <= 2, 1 !== 2, 1 === 1, "b" > "a"];',
      [true, false, true, true, true]
    ],
    ['field and index reads', `return [{"x": [8]}['x'][0], "abc".length, [1].map];`, [8, 3, null]],
    ['conditional', 'if (false) return 1; else return (1 || 2) ? "a" + "b" : null;', 'ab']
  ] as const)('supports %s', async (_title, body, expected) => {
    await expect(run(body)).resolves.toEqual(expected)
  })

  it.each([
    ['return document;', 'unknown binding'],
    ['return this;', 'unsupported expression: ThisExpression'],
    ['return fetch("about:blank");', 'unsupported expression: CallExpression'],
    ['return [].map(x => x);', 'unsupported expression: CallExpression'],
    ['return import("module");', 'unsupported expression: ImportExpression'],
    ['return ({}).constructor;', 'reserved field name'],
    ['return await call("read", {prototype: 1});', 'reserved field name'],
    ['return {["x"]: true};', 'expected a JSON object field'],
    ['return 1 / 0;', 'expected a finite number'],
    ['return "ok" < 4;', 'compare two strings or two numbers'],
    ['return /unused/;', 'regular expression literals are unsupported'],
    ['return 2n;', 'expected a finite number'],
    ['return (', 'Unexpected token'],
    ['const n = 1; { return n; const n = 2; }', 'unknown binding'],
    ['const rows = []; for (const rows of rows) {} return true;', 'unknown binding'],
    ['while (true) {}', 'unsupported statement: WhileStatement'],
    ['const read = call; return read;', 'unknown binding'],
    ['const a = [1]; a[0] = 2; return a;', 'only local let bindings can be assigned'],
    ['const n = 1; n++; return n;', 'only local let bindings can be assigned'],
    ['return await call("list", []);', 'expected a tool input object'],
    ['return await call("list");', 'use await call(name, input)'],
    ['return;', 'return a JSON value'],
    ['let value = 2;', 'return a JSON value'],
    ['for (const value of {}) return value;', 'for-of requires an array']
  ])('rejects unsupported program %s', async (source, reason) => {
    const call = vi.fn()
    const program = run(source, call)
    await expect(program).rejects.toBeInstanceOf(PiProgramInputError)
    await expect(program).rejects.toThrow(`Pi program: ${reason}`)
    expect(call).not.toHaveBeenCalled()
  })

  it('does not expose read results by reference to other calls', async () => {
    const response = { project: { id: 1 } }
    const call = vi.fn(async (name: string, input: Record<string, unknown>) => {
      if (name === 'first') return response
      const project = input.project as { id: number }
      project.id = 3
      response.project.id = 7
      return null
    })
    await expect(
      run(`const x = await call('first', {}); await call('second', x); return x;`, call)
    ).resolves.toEqual({ project: { id: 1 } })
  })

  it('distinguishes unsupported host fields from invalid program input', async () => {
    const call = vi.fn().mockResolvedValue({ constructor: 'widget' })
    const program = run(`const row = await call('read', {}); return await call('next', row);`, call)
    await expect(program).rejects.not.toBeInstanceOf(PiProgramInputError)
    await expect(program).rejects.toMatchObject({
      code: 'tool_failed',
      message: expect.stringContaining('reserved field name')
    })
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('propagates host denials unchanged without another read', async () => {
    const denied = new Error('denied')
    const call = vi.fn().mockRejectedValue(denied)
    await expect(run(`await call('one', {}); await call('two', {});`, call)).rejects.toBe(denied)
    expect(call).toHaveBeenCalledTimes(1)
    const program = run(`try { await call('one', {}); } catch {} return true;`, call)
    await expect(program).rejects.toBeInstanceOf(PiProgramInputError)
    await expect(program).rejects.toThrow('unsupported statement: TryStatement')
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('checks cancellation before entry and while awaiting an uncooperative read', async () => {
    const stop = new AbortController()
    const read = createDeferred<string>()
    const call = vi.fn().mockReturnValue(read.promise)
    const source = `await call('first', {}); return await call('later', {});`
    const program = runPiProgram(source, call, stop.signal)
    expect(call).toHaveBeenCalledTimes(1)
    stop.abort()
    await expect(program).rejects.toBe(stop.signal.reason)
    read.resolve('late')
    await expect(runPiProgram(source, call, stop.signal)).rejects.toBe(stop.signal.reason)
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('ends a pending read when the runner deadline expires', async () => {
    const deadline = new AbortController()
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal)
    try {
      const read = createDeferred<null>()
      const call = vi.fn().mockReturnValue(read.promise)
      const program = run(`await call('first', {}); return await call('later', {});`, call)
      expect(timeout).toHaveBeenCalledWith(30_000)
      const readSignal: AbortSignal = call.mock.calls[0]![2]
      expect(readSignal.aborted).toBe(false)
      deadline.abort()
      await expect(program).rejects.toThrow('time limit')
      expect(readSignal.aborted).toBe(true)
      read.resolve(null)
      expect(call).toHaveBeenCalledTimes(1)
    } finally {
      timeout.mockRestore()
    }
  })

  it('yields to a page cancellation during nested loops with no reads', async () => {
    const stop = new AbortController()
    const call = vi.fn()
    const source = `
      const rows = [${Array(80).fill(0)}];
      for (const a of rows) for (const b of rows) for (const c of rows) {}
      return await call('later', {});
    `
    const reason = new Error('cancelled')
    setTimeout(() => stop.abort(reason), 0)
    await expect(runPiProgram(source, call, stop.signal)).rejects.toBe(reason)
    expect(call).not.toHaveBeenCalled()
  })

  it('prefers the browser scheduler when yielding', async () => {
    const stop = new AbortController()
    const reason = new Error('stopped on yield')
    const yieldToPage = vi.fn(async () => stop.abort(reason))
    vi.stubGlobal('scheduler', { yield: yieldToPage })
    try {
      const source = `const rows = [${Array(80).fill(0)}]; for (const x of rows) for (const y of rows) for (const z of rows) {}`
      await expect(runPiProgram(source, vi.fn(), stop.signal)).rejects.toBe(reason)
      expect(yieldToPage).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('avoids timer wakes for fast loops on the fallback path', async () => {
    vi.stubGlobal('scheduler', undefined)
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    const timer = vi.spyOn(globalThis, 'setTimeout')
    try {
      await expect(run(`for (const x of [${Array(400).fill(0)}]) {} return true;`)).resolves.toBe(
        true
      )
      expect(timer.mock.calls.filter(([, delay]) => delay === 0)).toHaveLength(0)
    } finally {
      timer.mockRestore()
      clock.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('bounds total nested iterations even when their bodies are empty', async () => {
    const call = vi.fn()
    await expect(
      run(
        `
      const rows = [${Array(36).fill(0)}];
      for (const x of rows) for (const y of rows) for (const z of rows) {}
      return await call('later', {});
    `,
        call
      )
    ).rejects.toThrow('step limit')
    expect(call).not.toHaveBeenCalled()
  })

  it('bounds source, execution nesting, string amplification and the expanded final value', async () => {
    await expect(run(' '.repeat(8193))).rejects.toThrow('source limit')
    await expect(run(`return ${'['.repeat(60)}1${']'.repeat(60)};`)).rejects.toThrow(
      'nesting limit'
    )
    const iterations = Array(25).fill(0)
    await expect(
      run(`let s = 'x'; for (const n of [${iterations}]) s = s + s; return s;`)
    ).rejects.toThrow('allocation limit')
    await expect(
      run(`let a = []; for (const n of [${iterations}]) a = [a,a]; return a;`)
    ).rejects.toThrow('limit')
    const call = vi.fn().mockResolvedValue('x'.repeat(16 * 1024))
    await expect(run(`const x = await call('data', {}); return x;`, call)).rejects.toThrow(
      'transfer limit'
    )
  })
})

describe('bounded Pi JSON snapshots', () => {
  it('copies independent plain data without invoking accessors or conversion methods', () => {
    const getter = vi.fn()
    expect(() =>
      copyPiValue(Object.defineProperty({}, 'field', { enumerable: true, get: getter }))
    ).toThrow('data property')
    expect(() => copyPiValue({ toJSON: getter })).toThrow('toJSON')
    expect(getter).not.toHaveBeenCalled()
    const data = { value: [null, true, 0, 'hello'] }
    const copy = copyPiValue(data)
    data.value.length = 0
    expect(copy).toEqual({ value: [null, true, 0, 'hello'] })
    expect(Object.getPrototypeOf(copy)).toBeNull()
    expect(copyPiValue(structuredClone({ rows: [1] }))).toEqual({ rows: [1] })
  })

  it('normalizes missing fields, array holes, nonfinite numbers and dates', async () => {
    class Row {
      time = new Date(0)
      empty = undefined
    }
    const values: unknown[] = [undefined, NaN, Infinity, -Infinity, new Date(NaN)]
    values.length++
    const row = {
      absent: undefined,
      row: new Row(),
      values,
      foreign: runInNewContext('new Date(0)')
    }
    const iso = '1970-01-01T00:00:00.000Z'
    const expected = { row: { time: iso }, values: Array(6).fill(null), foreign: iso }
    const snapshot = copyPiValue(row)
    expect(snapshot).toEqual(expected)
    expect(Object.hasOwn(snapshot as object, 'absent')).toBe(false)
    expect(Object.getPrototypeOf((snapshot as typeof expected).row)).toBeNull()
    expect(Object.hasOwn((snapshot as typeof expected).row, 'empty')).toBe(false)
    await expect(
      run(`return await call('read', {});`, vi.fn().mockResolvedValue(row))
    ).resolves.toEqual(expected)
  })

  it('rejects inherited and nonenumerable serializers without calling them', () => {
    const convert = vi.fn()
    class Row {
      value = 1
      toJSON() {
        return convert()
      }
    }
    const accessor = Object.create(Object.defineProperty({}, 'toJSON', { get: convert }))
    const date = Object.defineProperty(new Date(0), 'toJSON', { value: convert })
    const array = Object.defineProperty([1], 'toJSON', { value: convert })
    for (const item of [new Row(), accessor, date, array]) {
      expect(() => copyPiValue(item)).toThrow('toJSON')
    }
    expect(convert).not.toHaveBeenCalled()
  })

  it('rejects custom Date conversion hooks without exposing the original time', () => {
    const convert = vi.fn()
    const date = Object.defineProperty(new Date(0), 'toISOString', { get: convert })
    expect(() => copyPiValue(date)).toThrow('custom Date conversion')
    expect(convert).not.toHaveBeenCalled()
  })

  it('rejects class accessors without exposing backing fields', () => {
    const getter = vi.fn()
    class Row {
      value = 1
      get label() {
        return getter()
      }
    }
    expect(() => copyPiValue(new Row())).toThrow('data-only object')
    const hiddenGetter = Object.defineProperty({ value: 1 }, 'label', { get: getter })
    expect(() => copyPiValue(hiddenGetter)).toThrow('data property')
    expect(getter).not.toHaveBeenCalled()
  })

  it('bounds omitted fields and sparse entries', () => {
    const row = Object.fromEntries(Array.from({ length: 8192 }, (_, index) => [index, undefined]))
    expect(() => copyPiValue(row)).toThrow('structure limit')
    const sparse: unknown[] = []
    sparse.length = 8192
    expect(() => copyPiValue(sparse)).toThrow('structure limit')
    expect(() => copyPiValue({ ['x'.repeat(128 * 1024)]: undefined })).toThrow('transfer limit')
  })

  it('charges escaped string values at their serialized UTF-8 width', () => {
    const text = '"\\\0\b\t\n\f\rñ水🙂\ud800'
    const bytes = new TextEncoder().encode(JSON.stringify(text)).length
    const atLimit = text + 'x'.repeat(128 * 1024 - bytes)
    expect(copyPiValue(atLimit)).toBe(atLimit)
    expect(() => copyPiValue(atLimit + 'x')).toThrow('transfer limit')
  })

  it('bounds cycles, repeated references, wide arrays, and escaped UTF-8 transfer bytes', () => {
    const cycle = { child: {} }
    cycle.child = cycle
    expect(() => copyPiValue(cycle)).toThrow('structure limit')
    let shared: unknown = 1
    for (let n = 0; n < 20; n++) shared = { left: shared, right: shared }
    expect(() => copyPiValue(shared)).toThrow('structure limit')
    expect(() => copyPiValue(Array(8192).fill(true))).toThrow('structure limit')
    expect(() => copyPiValue('\0'.repeat(25_000))).toThrow('transfer limit')
    expect(() => copyPiValue('🙂'.repeat(32_768))).toThrow('transfer limit')
  })
})
