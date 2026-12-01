import { Parser, type AnyNode, type VariableDeclaration } from 'acorn'
import { abortable, PiFailure } from './errors'

type Json = string | number | boolean | null | Json[] | JsonObject
type JsonObject = { [key: string]: Json }
type Scope = { [name: string]: { value: Json; mutable: boolean } | undefined }
type Read = { name: string; input: JsonObject }
// A read is the only host capability. An empty yield gives the browser a turn.
type Steps<T> = Generator<Read | undefined, T, Json>

const maxSourceLength = 8_192
const maxSteps = 32_768
const maxDepth = 48
const maxJsonNodes = 8_192
const maxTransferBytes = 128 * 1024
const maxResultBytes = 16 * 1024
const maxAllocatedBytes = 1024 * 1024
const timeoutMs = 30_000
const sliceMs = 16

// Acorn normally constructs a native RegExp while reading a regex token. This
// subset has no regex values, so reject the token before its pattern is compiled.
class ProgramParser extends Parser {
  readRegexp(): never {
    return invalid('regular expression literals are unsupported')
  }
}

function parseProgram(source: string) {
  try {
    return ProgramParser.parse(source, {
      ecmaVersion: 2022,
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true
    })
  } catch (error) {
    if (error instanceof SyntaxError) invalid(error.message)
    if (error instanceof RangeError) limit('syntax nesting limit exceeded')
    throw error
  }
}

export class PiProgramInputError extends PiFailure {
  constructor(message: string) {
    super('tool_failed', `Pi program: ${message}`)
  }
}

function invalid(message: string): never {
  throw new PiProgramInputError(message)
}

function limit(message: string): never {
  throw new PiFailure('limit_reached', `Pi program: ${message}`)
}

function reserved(key: string) {
  return key === '__proto__' || key === 'constructor' || key === 'prototype'
}

function keyOf(value: unknown): string {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) invalid('invalid JSON field name')
  const key = String(value)
  if (reserved(key)) invalid('reserved field name')
  return key
}

function finite(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) invalid('expected a finite number')
  return value
}

function binding(declaration: VariableDeclaration) {
  const [variable] = declaration.declarations
  if (
    declaration.kind === 'var' ||
    declaration.declarations.length !== 1 ||
    variable.id.type !== 'Identifier' ||
    variable.id.name === 'call'
  )
    invalid('use a single const or let binding')
  return { name: variable.id.name, mutable: declaration.kind === 'let', init: variable.init }
}

function unsupportedData(message: string): never {
  throw new PiFailure('tool_failed', `Unsupported Pi tool output: ${message}`)
}

function checkDataPrototype(proto: object) {
  if (proto === Object.prototype || Array.isArray(proto)) return
  const ctor = Object.getOwnPropertyDescriptor(proto, 'constructor')
  if (ctor && !('value' in ctor)) unsupportedData('expected a data-only object')
  // Recognize a foreign Object.prototype without calling its constructor.
  if (
    Object.getPrototypeOf(proto) === null &&
    typeof ctor?.value === 'function' &&
    Function.prototype.toString.call(ctor.value) === Function.prototype.toString.call(Object)
  )
    return
  if (Reflect.ownKeys(proto).some((key) => key !== 'constructor'))
    unsupportedData('expected a data-only object')
}

// Inspect descriptors rather than calling application serializers, which may redact fields.
function hasDateSerializer(item: object) {
  let current: object | null = item
  for (let depth = 0; current !== null; depth++) {
    if (depth > maxDepth) limit('JSON structure limit exceeded')
    const serializer = Object.getOwnPropertyDescriptor(current, 'toJSON')
    if (serializer && (!('value' in serializer) || typeof serializer.value === 'function')) {
      // Foreign realms have a distinct intrinsic. Only accept the built-in serializer;
      // the Date brand is checked by getTime before reading its value.
      if (
        depth === 1 &&
        typeof serializer.value === 'function' &&
        /^function\s+toJSON\s*\(\s*\)\s*\{\s*\[native code\]\s*\}$/.test(
          Function.prototype.toString.call(serializer.value)
        )
      )
        return true
      unsupportedData('custom toJSON is unsupported')
    }
    if (current !== item) checkDataPrototype(current)
    current = Object.getPrototypeOf(current)
  }
  return false
}

function dateValue(item: object): string | null {
  if (
    Object.hasOwn(item, 'toJSON') ||
    Object.hasOwn(item, 'valueOf') ||
    Object.hasOwn(item, 'toISOString') ||
    Object.hasOwn(item, Symbol.toPrimitive)
  )
    unsupportedData('custom Date conversion is unsupported')
  try {
    return Number.isFinite(Date.prototype.getTime.call(item))
      ? Date.prototype.toISOString.call(item)
      : null
  } catch {
    return unsupportedData('expected a Date')
  }
}

// Never invoke getters/toJSON or stringify a graph before bounding its expanded size.
function copyJson(value: unknown, byteLimit: number, charge?: (bytes: number) => void): Json {
  let remaining = byteLimit
  let nodes = 0
  function spend(bytes: number) {
    remaining -= bytes
    if (remaining < 0) limit('JSON transfer limit exceeded')
  }
  function stringBytes(text: string) {
    spend(2 + text.length) // Quotes and at least one UTF-8 byte per UTF-16 code unit.
    for (const char of text) {
      const code = char.codePointAt(0)!
      if (code < 32) spend([8, 9, 10, 12, 13].includes(code) ? 1 : 5)
      else if (char === '"' || char === '\\') spend(1)
      else if (code >= 0xd800 && code <= 0xdfff) spend(5) // A lone surrogate becomes \uXXXX.
      else if (code >= 0x800) spend(2) // Three bytes for a BMP unit, four for a pair.
      else if (code >= 0x80) spend(1)
    }
  }
  function countNode(depth: number) {
    if (++nodes > maxJsonNodes || depth > maxDepth) limit('JSON structure limit exceeded')
  }
  function copy(item: unknown, depth: number): Json {
    countNode(depth)
    if (item === undefined || (typeof item === 'number' && !Number.isFinite(item))) item = null
    if (item !== null && typeof item === 'object' && hasDateSerializer(item)) item = dateValue(item)
    if (typeof item === 'string') {
      stringBytes(item)
      return item
    }
    if (item === null || typeof item === 'boolean' || typeof item === 'number') {
      spend(String(item).length)
      return item
    }
    if (!item || typeof item !== 'object') unsupportedData('expected JSON data')
    spend(2)
    if (Array.isArray(item)) {
      if (item.length > maxJsonNodes - nodes) limit('JSON structure limit exceeded')
      const array: Json[] = []
      for (let i = 0; i < item.length; i++) {
        if (i) spend(1)
        const entry = Object.getOwnPropertyDescriptor(item, i)
        if (entry && !('value' in entry)) unsupportedData('expected a JSON data property')
        array.push(copy(entry?.value, depth + 1))
      }
      return array
    }
    const object: JsonObject = Object.create(null)
    const keys = Reflect.ownKeys(item)
    if (keys.length > maxJsonNodes - nodes) limit('JSON structure limit exceeded')
    for (const key of keys) {
      const property = Object.getOwnPropertyDescriptor(item, key)!
      if (!('value' in property)) unsupportedData('expected a JSON data property')
      if (typeof key === 'string') stringBytes(key)
      if (typeof key !== 'string' || !property.enumerable || property.value === undefined) {
        countNode(depth + 1)
        continue
      }
      if (reserved(key)) unsupportedData('reserved field name')
      spend(2) // Colon and comma (conservative for the first key).
      object[key] = copy(property.value, depth + 1)
    }
    return object
  }
  const result = copy(value, 0)
  charge?.(byteLimit - remaining)
  return result
}

/** Snapshot an application read before fingerprinting it or giving it to the program. */
export function copyPiValue(value: unknown): Json {
  return copyJson(value, maxTransferBytes)
}

/** Interprets a bounded JavaScript subset over private JSON data; never evaluates source in the page. */
export async function runPiProgram(
  source: string,
  call: (name: string, input: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>,
  signal: AbortSignal
): Promise<unknown> {
  signal.throwIfAborted()
  if (typeof source !== 'string' || source.length > maxSourceLength) limit('source limit exceeded')
  const deadline = AbortSignal.timeout(timeoutMs)
  const stop = AbortSignal.any([signal, deadline])
  const endTime = performance.now() + timeoutMs
  let sliceEnd = performance.now() + sliceMs
  let steps = 0
  let allocated = 0

  function checkStop() {
    signal.throwIfAborted()
    if (deadline.aborted || performance.now() >= endTime) limit('time limit exceeded')
  }

  function wait<T>(pending: Promise<T>) {
    return abortable(pending, stop).catch(function interrupted(error) {
      checkStop()
      throw error
    })
  }

  function charge(bytes: number) {
    allocated += bytes
    if (allocated > maxAllocatedBytes) limit('allocation limit exceeded')
  }

  function* checkpoint(depth: number): Steps<void> {
    if (depth > maxDepth) limit('nesting limit exceeded')
    if (++steps > maxSteps) limit('step limit exceeded')
    // Sample elapsed time cheaply. The step cap also yields with a coarse page clock.
    if (steps % 256 === 0 && (steps % 4096 === 0 || performance.now() >= sliceEnd)) {
      yield undefined
      sliceEnd = performance.now() + sliceMs
    }
  }

  function binary(operator: string, left: Json, right: Json): Json {
    if (operator === '===') return left === right
    if (operator === '!==') return left !== right
    if (operator === '+' && typeof left === 'string' && typeof right === 'string') {
      charge(2 * (left.length + right.length))
      return left + right
    }
    if (['<', '<=', '>', '>='].includes(operator)) {
      if (
        !(typeof left === 'string' && typeof right === 'string') &&
        !(typeof left === 'number' && typeof right === 'number')
      )
        invalid('compare two strings or two numbers')
      switch (operator) {
        case '<':
          return left < right
        case '<=':
          return left <= right
        case '>':
          return left > right
        default:
          return left >= right
      }
    }
    const a = finite(left)
    const b = finite(right)
    switch (operator) {
      case '+':
        return finite(a + b)
      case '-':
        return finite(a - b)
      case '*':
        return finite(a * b)
      case '/':
        return finite(a / b)
      case '%':
        return finite(a % b)
      default:
        return invalid('unsupported operator')
    }
  }

  function* expression(node: AnyNode, scope: Scope, depth: number): Steps<Json> {
    yield* checkpoint(depth)
    function evaluate(child: AnyNode) {
      return expression(child, scope, depth + 1)
    }
    switch (node.type) {
      case 'Literal': {
        const value = node.value
        if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
        return finite(value)
      }
      case 'Identifier': {
        const local = scope[node.name]
        if (!local) invalid('unknown binding')
        return local.value
      }
      case 'ArrayExpression': {
        const array: Json[] = []
        for (const child of node.elements) {
          if (!child) invalid('sparse arrays are unsupported')
          array.push(yield* evaluate(child))
        }
        return array
      }
      case 'ObjectExpression': {
        const object: JsonObject = Object.create(null)
        for (const prop of node.properties) {
          if (prop.type !== 'Property' || prop.kind !== 'init' || prop.computed || prop.method)
            invalid('expected a JSON object field')
          const key = prop.key
          if (key.type !== 'Identifier' && key.type !== 'Literal') invalid('invalid object key')
          object[keyOf(key.type === 'Identifier' ? key.name : key.value)] = yield* evaluate(
            prop.value
          )
        }
        return object
      }
      case 'MemberExpression': {
        const object = yield* evaluate(node.object)
        const key = keyOf(
          !node.computed && node.property.type === 'Identifier'
            ? node.property.name
            : yield* evaluate(node.property)
        )
        if (typeof object === 'string' && key === 'length') return object.length
        if (object === null || typeof object !== 'object') invalid('expected an object or array')
        if (!Object.hasOwn(object, key)) return null
        return (object as JsonObject)[key]
      }
      case 'AwaitExpression': {
        const read = node.argument
        if (
          read.type !== 'CallExpression' ||
          read.callee.type !== 'Identifier' ||
          read.callee.name !== 'call' ||
          read.arguments.length !== 2
        )
          invalid('use await call(name, input)')
        const name = yield* evaluate(read.arguments[0])
        const input = yield* evaluate(read.arguments[1])
        if (typeof name !== 'string' || !name || name.length > 256) invalid('expected a tool name')
        if (input === null || typeof input !== 'object' || Array.isArray(input))
          invalid('expected a tool input object')
        return yield { name, input: copyJson(input, maxTransferBytes, charge) as JsonObject }
      }
      case 'UnaryExpression': {
        const value = yield* evaluate(node.argument)
        if (node.operator === '!') return !value
        if (node.operator === '-') return -finite(value)
        return invalid('unsupported unary operator')
      }
      case 'LogicalExpression': {
        const left = yield* evaluate(node.left)
        if (node.operator === '&&' && !left) return left
        if (node.operator === '||' && left) return left
        if (node.operator === '??' && left !== null) return left
        return yield* evaluate(node.right)
      }
      case 'ConditionalExpression':
        return yield* evaluate((yield* evaluate(node.test)) ? node.consequent : node.alternate)
      case 'BinaryExpression':
        return binary(node.operator, yield* evaluate(node.left), yield* evaluate(node.right))
      case 'AssignmentExpression':
      case 'UpdateExpression': {
        const id = node.type === 'AssignmentExpression' ? node.left : node.argument
        const local = id.type === 'Identifier' && scope[id.name]
        if (!local || !local.mutable) invalid('only local let bindings can be assigned')
        const before = local.value
        if (node.type === 'UpdateExpression') {
          local.value = finite(finite(before) + (node.operator === '++' ? 1 : -1))
          return node.prefix ? local.value : before
        }
        const right = yield* evaluate(node.right)
        local.value =
          node.operator === '=' ? right : binary(node.operator.slice(0, -1), before, right)
        return local.value
      }
      default:
        return invalid(`unsupported expression: ${node.type}`)
    }
  }

  function* statement(node: AnyNode, scope: Scope, depth: number): Steps<Json | undefined> {
    yield* checkpoint(depth)
    switch (node.type) {
      case 'Program':
      case 'BlockStatement': {
        const block: Scope = Object.create(scope)
        // A lexical declaration hides its outer binding even before initialization.
        for (const child of node.body)
          if (child.type === 'VariableDeclaration') block[binding(child).name] = undefined
        for (const child of node.body) {
          const result = yield* statement(child, block, depth + 1)
          if (result !== undefined) return result
        }
        return
      }
      case 'EmptyStatement':
        return
      case 'ReturnStatement':
        if (!node.argument) invalid('return a JSON value')
        return yield* expression(node.argument, scope, depth + 1)
      case 'VariableDeclaration': {
        const { name, mutable, init } = binding(node)
        if (!init) invalid('initialize local bindings')
        scope[name] = { mutable, value: yield* expression(init, scope, depth + 1) }
        return
      }
      case 'ExpressionStatement':
        yield* expression(node.expression, scope, depth + 1)
        return
      case 'IfStatement': {
        const branch = (yield* expression(node.test, scope, depth + 1))
          ? node.consequent
          : node.alternate
        if (branch) return yield* statement(branch, scope, depth + 1)
        return
      }
      case 'ForOfStatement': {
        if (node.await || node.left.type !== 'VariableDeclaration')
          invalid('use for (const item of array)')
        const { name, mutable } = binding(node.left)
        const loop: Scope = Object.create(scope)
        loop[name] = undefined
        const array = yield* expression(node.right, loop, depth + 1)
        if (!Array.isArray(array)) invalid('for-of requires an array')
        for (const value of array) {
          loop[name] = { mutable, value }
          const result = yield* statement(node.body, loop, depth + 1)
          if (result !== undefined) return result
        }
        return
      }
      default:
        return invalid(`unsupported statement: ${node.type}`)
    }
  }

  const program = statement(parseProgram(source), Object.create(null), 0)
  let reply: Json = null
  while (true) {
    checkStop()
    const step = program.next(reply)
    checkStop()
    if (step.done) {
      if (step.value === undefined) invalid('return a JSON value')
      return copyJson(step.value, maxResultBytes, charge)
    }
    if (step.value === undefined) {
      const resume =
        typeof globalThis.scheduler?.yield === 'function'
          ? globalThis.scheduler.yield()
          : new Promise<void>((resolve) => setTimeout(resolve, 0))
      await wait(resume)
    } else {
      const { name, input } = step.value
      const value = await wait(call(name, input, stop))
      checkStop()
      reply = copyJson(value, maxTransferBytes, charge)
    }
  }
}
