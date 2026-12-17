import { parse, parseExpressionAt } from 'acorn';

/**
 * Runs the calculations of an `<app>` block: a `<script>` of `const`
 * declarations and the `{…}` expressions in its markup.
 *
 * Model code is never handed to `eval` or `Function`. It is parsed with acorn
 * and walked by a small interpreter that only knows a JavaScript subset: no
 * assignment, loops, `new`, `this` or classes, no globals besides a few pure
 * helpers, and property access limited to plain data and an allowlist of
 * methods. Every run has a step budget, so a runaway calculation stops instead
 * of freezing the page.
 */

export type AppValue = unknown;
export type AppScope = ReadonlyMap<string, AppValue>;

export class AppError extends Error {}

const MAX_STEPS = 200_000;
const MAX_DEPTH = 64;
const MAX_LIST = 1_000;
const MAX_STRING = 10_000;

/** A `const` whose initialiser failed; reading it fails with the same reason. */
class Failed {
  constructor(readonly error: Error) {}
}

type Budget = { steps: number; depth: number };

// acorn's ESTree nodes, walked by `type`; the interpreter checks every shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = any;

// Names that reach into the prototype chain or the function machinery.
const BLOCKED_KEYS = new Set([
  'constructor',
  '__proto__',
  'prototype',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
  'caller',
  'callee',
  'arguments',
]);

const ARRAY_METHODS = new Set([
  'map',
  'filter',
  'reduce',
  'slice',
  'concat',
  'join',
  'includes',
  'indexOf',
  'find',
  'findIndex',
  'some',
  'every',
  'at',
  'flat',
  'toSorted',
  'toReversed',
]);

const STRING_METHODS = new Set([
  'toUpperCase',
  'toLowerCase',
  'trim',
  'slice',
  'padStart',
  'padEnd',
  'includes',
  'startsWith',
  'endsWith',
  'split',
  'replace',
  'replaceAll',
  'repeat',
  'at',
  'indexOf',
]);

const NUMBER_METHODS = new Set([
  'toFixed',
  'toLocaleString',
  'toPrecision',
  'toString',
]);

function limitList<T>(list: T[]): T[] {
  if (list.length > MAX_LIST) {
    throw new AppError(`a list may hold at most ${MAX_LIST} items`);
  }
  return list;
}

function limitString(text: string): string {
  if (text.length > MAX_STRING) {
    throw new AppError(`a text may be at most ${MAX_STRING} characters`);
  }
  return text;
}

const toNumber = (value: unknown) => Number(value);

const MATH: Record<string, unknown> = Object.freeze({
  ...Object.fromEntries(
    (
      [
        'abs',
        'ceil',
        'floor',
        'round',
        'trunc',
        'sign',
        'sqrt',
        'cbrt',
        'exp',
        'log',
        'log10',
        'log2',
        'pow',
        'min',
        'max',
        'sin',
        'cos',
        'tan',
        'atan',
        'atan2',
        'hypot',
      ] as const
    ).map((name) => [name, Math[name]]),
  ),
  PI: Math.PI,
  E: Math.E,
});

/** Globals the model may use. All are pure; none returns host objects. */
const GLOBALS: ReadonlyMap<string, AppValue> = new Map<string, AppValue>([
  ['Math', MATH],
  [
    'Number',
    Object.assign((value: unknown) => toNumber(value), {
      isFinite: Number.isFinite,
      isInteger: Number.isInteger,
      isNaN: Number.isNaN,
      parseFloat: Number.parseFloat,
      parseInt: Number.parseInt,
    }),
  ],
  ['String', (value: unknown) => limitString(String(value))],
  ['Boolean', (value: unknown) => Boolean(value)],
  [
    'Array',
    {
      isArray: Array.isArray,
      from: (
        source: unknown,
        map?: (item: unknown, index: number) => unknown,
      ) => {
        const length =
          source && typeof source === 'object' && 'length' in source
            ? Number((source as { length: unknown }).length)
            : NaN;
        if (Array.isArray(source)) {
          return limitList(map ? source.map(map) : [...source]);
        }
        if (!Number.isInteger(length) || length < 0) {
          throw new AppError('Array.from needs a list or { length: n }');
        }
        limitList({ length } as unknown[]);
        return Array.from({ length }, (_, index) =>
          map ? map(undefined, index) : undefined,
        );
      },
    },
  ],
  [
    'Object',
    {
      keys: (value: object) => Object.keys(value),
      values: (value: object) => Object.values(value),
      entries: (value: object) => Object.entries(value),
    },
  ],
  [
    'JSON',
    {
      stringify: (value: unknown, _replacer?: unknown, space?: number) =>
        limitString(JSON.stringify(value, null, space) ?? ''),
    },
  ],
  ['parseFloat', Number.parseFloat],
  ['parseInt', Number.parseInt],
  ['isFinite', Number.isFinite],
  ['isNaN', Number.isNaN],
  ['Infinity', Infinity],
  ['NaN', NaN],
  ['undefined', undefined],
]);

const GLOBAL_HELPERS = new Set(
  [...GLOBALS.values()].filter((value) => value && typeof value === 'object'),
);

function isPlainData(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readProperty(target: unknown, key: unknown): AppValue {
  const name = typeof key === 'number' ? key : String(key);
  if (typeof name === 'string' && BLOCKED_KEYS.has(name)) {
    throw new AppError(`"${name}" is not available`);
  }
  if (target === null || target === undefined) {
    throw new AppError(`cannot read "${String(name)}" of ${target}`);
  }
  if (Array.isArray(target) || typeof target === 'string') {
    if (name === 'length') return target.length;
    if (typeof name === 'number' || /^\d+$/.test(name)) {
      return target[Number(name)];
    }
    throw new AppError(`"${name}" is not available here`);
  }
  if (isPlainData(target) || GLOBAL_HELPERS.has(target)) {
    return Object.prototype.hasOwnProperty.call(target, name)
      ? (target as Record<string | number, unknown>)[name]
      : undefined;
  }
  if (typeof target === 'function' && GLOBALS.get('Number') === target) {
    return Object.prototype.hasOwnProperty.call(target, name)
      ? (target as unknown as Record<string, unknown>)[name]
      : undefined;
  }
  throw new AppError(`"${String(name)}" is not available here`);
}

function callMethod(target: unknown, name: string, args: unknown[]): AppValue {
  if (BLOCKED_KEYS.has(name)) throw new AppError(`"${name}" is not available`);
  if (Array.isArray(target) && ARRAY_METHODS.has(name)) {
    const result = (target as any)[name](...args);
    return Array.isArray(result) ? limitList(result) : result;
  }
  if (typeof target === 'string' && STRING_METHODS.has(name)) {
    if (
      (name === 'replace' || name === 'replaceAll') &&
      typeof args[1] !== 'string'
    ) {
      throw new AppError(`${name} needs a text replacement`);
    }
    // Checked before the string is built, not after.
    const size =
      name === 'repeat'
        ? (target as string).length * Number(args[0])
        : name === 'padStart' || name === 'padEnd'
          ? Number(args[0])
          : 0;
    if (size > MAX_STRING) {
      throw new AppError(`a text may be at most ${MAX_STRING} characters`);
    }
    const result = (target as any)[name](...args);
    if (typeof result === 'string') return limitString(result);
    return Array.isArray(result) ? limitList(result) : result;
  }
  if (typeof target === 'number' && NUMBER_METHODS.has(name)) {
    return (target as any)[name](...args);
  }
  const member = readProperty(target, name);
  if (typeof member !== 'function') {
    throw new AppError(`"${name}" is not a function`);
  }
  return member(...args);
}

class Scope {
  constructor(
    readonly values: Map<string, AppValue>,
    private readonly parent: Scope | null,
  ) {}

  static root(values: ReadonlyMap<string, AppValue>): Scope {
    return new Scope(new Map(values), null);
  }

  child(): Scope {
    return new Scope(new Map(), this);
  }

  has(name: string): boolean {
    return this.values.has(name) || Boolean(this.parent?.has(name));
  }

  get(name: string): AppValue {
    if (this.values.has(name)) {
      const value = this.values.get(name);
      if (value instanceof Failed) throw value.error;
      return value;
    }
    if (this.parent) return this.parent.get(name);
    if (GLOBALS.has(name)) return GLOBALS.get(name);
    throw new AppError(`"${name}" is not defined`);
  }

  declare(name: string, value: AppValue): void {
    if (this.values.has(name)) {
      throw new AppError(`"${name}" is already defined`);
    }
    this.values.set(name, value);
  }
}

function tick(budget: Budget) {
  budget.steps += 1;
  if (budget.steps > MAX_STEPS) {
    throw new AppError('the calculation takes too many steps');
  }
}

function bindPattern(
  pattern: AnyNode,
  value: AppValue,
  scope: Scope,
  budget: Budget,
) {
  switch (pattern.type) {
    case 'Identifier':
      scope.declare(pattern.name, value);
      return;
    case 'AssignmentPattern':
      bindPattern(
        pattern.left,
        value === undefined ? evaluate(pattern.right, scope, budget) : value,
        scope,
        budget,
      );
      return;
    case 'ObjectPattern':
      for (const property of pattern.properties) {
        if (property.type !== 'Property' || property.computed) {
          throw new AppError('only simple object destructuring is supported');
        }
        bindPattern(
          property.value,
          readProperty(value, property.key.name ?? property.key.value),
          scope,
          budget,
        );
      }
      return;
    case 'ArrayPattern':
      pattern.elements.forEach((element: AnyNode | null, index: number) => {
        if (element)
          bindPattern(element, readProperty(value, index), scope, budget);
      });
      return;
    default:
      throw new AppError(`${pattern.type} is not supported`);
  }
}

function makeFunction(node: AnyNode, scope: Scope, budget: Budget) {
  return (...args: unknown[]) => {
    budget.depth += 1;
    try {
      if (budget.depth > MAX_DEPTH) {
        throw new AppError('functions call each other too deeply');
      }
      const local = scope.child();
      node.params.forEach((param: AnyNode, index: number) =>
        bindPattern(param, args[index], local, budget),
      );
      if (node.body.type !== 'BlockStatement') {
        return evaluate(node.body, local, budget);
      }
      const result = runStatements(node.body.body, local, budget);
      return result.returned ? result.value : undefined;
    } finally {
      budget.depth -= 1;
    }
  };
}

type StatementResult = { returned: boolean; value?: AppValue };

function runStatements(
  statements: AnyNode[],
  scope: Scope,
  budget: Budget,
): StatementResult {
  for (const statement of statements) {
    tick(budget);
    switch (statement.type) {
      case 'VariableDeclaration':
        if (statement.kind !== 'const') {
          throw new AppError(`use const instead of ${statement.kind}`);
        }
        for (const declaration of statement.declarations) {
          bindPattern(
            declaration.id,
            declaration.init
              ? evaluate(declaration.init, scope, budget)
              : undefined,
            scope,
            budget,
          );
        }
        break;
      case 'ReturnStatement':
        return {
          returned: true,
          value: statement.argument
            ? evaluate(statement.argument, scope, budget)
            : undefined,
        };
      case 'IfStatement': {
        const branch = evaluate(statement.test, scope, budget)
          ? statement.consequent
          : statement.alternate;
        if (branch) {
          const result = runStatements(
            branch.type === 'BlockStatement' ? branch.body : [branch],
            scope.child(),
            budget,
          );
          if (result.returned) return result;
        }
        break;
      }
      case 'ExpressionStatement':
        evaluate(statement.expression, scope, budget);
        break;
      case 'EmptyStatement':
        break;
      default:
        throw new AppError(`${statement.type} is not supported`);
    }
  }
  return { returned: false };
}

const BINARY: Record<string, (a: any, b: any) => unknown> = {
  '+': (a, b) =>
    typeof a === 'string' || typeof b === 'string'
      ? limitString(String(a) + String(b))
      : a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '%': (a, b) => a % b,
  '**': (a, b) => a ** b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '==': (a, b) => a == b,
  '!=': (a, b) => a != b,
  '===': (a, b) => a === b,
  '!==': (a, b) => a !== b,
};

function evaluateCall(node: AnyNode, scope: Scope, budget: Budget): AppValue {
  const args: unknown[] = [];
  for (const argument of node.arguments) {
    if (argument.type === 'SpreadElement') {
      const spread = evaluate(argument.argument, scope, budget);
      if (!Array.isArray(spread))
        throw new AppError('only lists can be spread');
      args.push(...spread);
    } else {
      args.push(evaluate(argument, scope, budget));
    }
  }
  const callee = node.callee;
  if (callee.type === 'MemberExpression') {
    const target = evaluate(callee.object, scope, budget);
    if ((target === null || target === undefined) && callee.optional) {
      return undefined;
    }
    const name = callee.computed
      ? String(evaluate(callee.property, scope, budget))
      : callee.property.name;
    return callMethod(target, name, args);
  }
  const fn = evaluate(callee, scope, budget);
  if (typeof fn !== 'function') {
    if ((fn === null || fn === undefined) && node.optional) return undefined;
    throw new AppError('only functions can be called');
  }
  return fn(...args);
}

function evaluate(node: AnyNode, scope: Scope, budget: Budget): AppValue {
  tick(budget);
  switch (node.type) {
    case 'Literal':
      if (node.regex)
        throw new AppError('regular expressions are not supported');
      return node.value;
    case 'Identifier':
      return scope.get(node.name);
    case 'TemplateLiteral': {
      let text = '';
      node.quasis.forEach((quasi: AnyNode, index: number) => {
        text += quasi.value.cooked ?? '';
        if (index < node.expressions.length) {
          text += String(evaluate(node.expressions[index], scope, budget));
        }
      });
      return limitString(text);
    }
    case 'ArrayExpression': {
      const items: unknown[] = [];
      for (const element of node.elements) {
        if (!element) items.push(undefined);
        else if (element.type === 'SpreadElement') {
          const spread = evaluate(element.argument, scope, budget);
          if (!Array.isArray(spread))
            throw new AppError('only lists can be spread');
          items.push(...spread);
        } else items.push(evaluate(element, scope, budget));
      }
      return limitList(items);
    }
    case 'ObjectExpression': {
      const result: Record<string, unknown> = {};
      for (const property of node.properties) {
        if (property.type === 'SpreadElement') {
          const spread = evaluate(property.argument, scope, budget);
          if (!isPlainData(spread))
            throw new AppError('only objects can be spread here');
          Object.assign(result, spread);
          continue;
        }
        if (property.kind !== 'init' || property.method) {
          throw new AppError('getters, setters and methods are not supported');
        }
        const key = property.computed
          ? String(evaluate(property.key, scope, budget))
          : (property.key.name ?? String(property.key.value));
        if (BLOCKED_KEYS.has(key))
          throw new AppError(`"${key}" is not available`);
        result[key] = evaluate(property.value, scope, budget);
      }
      return result;
    }
    case 'UnaryExpression': {
      if (
        node.operator === 'typeof' &&
        node.argument.type === 'Identifier' &&
        !scope.has(node.argument.name) &&
        !GLOBALS.has(node.argument.name)
      ) {
        return 'undefined';
      }
      const value = evaluate(node.argument, scope, budget) as any;
      switch (node.operator) {
        case '-':
          return -value;
        case '+':
          return +value;
        case '!':
          return !value;
        case 'typeof':
          return typeof value;
        default:
          throw new AppError(`${node.operator} is not supported`);
      }
    }
    case 'BinaryExpression': {
      const operation = BINARY[node.operator];
      if (!operation) throw new AppError(`${node.operator} is not supported`);
      return operation(
        evaluate(node.left, scope, budget),
        evaluate(node.right, scope, budget),
      );
    }
    case 'LogicalExpression': {
      const left = evaluate(node.left, scope, budget);
      if (node.operator === '&&')
        return left ? evaluate(node.right, scope, budget) : left;
      if (node.operator === '||')
        return left ? left : evaluate(node.right, scope, budget);
      return left ?? evaluate(node.right, scope, budget);
    }
    case 'ConditionalExpression':
      return evaluate(node.test, scope, budget)
        ? evaluate(node.consequent, scope, budget)
        : evaluate(node.alternate, scope, budget);
    case 'ChainExpression':
      return evaluate(node.expression, scope, budget);
    case 'MemberExpression': {
      const target = evaluate(node.object, scope, budget);
      if ((target === null || target === undefined) && node.optional) {
        return undefined;
      }
      const key = node.computed
        ? evaluate(node.property, scope, budget)
        : node.property.name;
      return readProperty(target, key);
    }
    case 'CallExpression':
      return evaluateCall(node, scope, budget);
    case 'ArrowFunctionExpression':
      if (node.async || node.generator) {
        throw new AppError('async functions are not supported');
      }
      return makeFunction(node, scope, budget);
    case 'ParenthesizedExpression':
      return evaluate(node.expression, scope, budget);
    default:
      throw new AppError(`${node.type} is not supported`);
  }
}

export type AppProgram = {
  /** The `const` declarations of the script, in order. */
  declarations: { names: string[]; node: AnyNode }[];
  error: AppError | null;
};

/** Parses a `<script>`; only top-level `const` declarations are allowed. */
export function compileAppScript(source: string): AppProgram {
  let program: AnyNode;
  try {
    program = parse(source, {
      ecmaVersion: 2022,
      sourceType: 'script',
    }) as AnyNode;
  } catch (error) {
    return {
      declarations: [],
      error: new AppError(`script: ${(error as Error).message}`),
    };
  }
  const declarations: AppProgram['declarations'] = [];
  for (const statement of program.body) {
    if (statement.type === 'EmptyStatement') continue;
    if (
      statement.type !== 'VariableDeclaration' ||
      statement.kind !== 'const'
    ) {
      return {
        declarations,
        error: new AppError('a script may only contain const declarations'),
      };
    }
    for (const declaration of statement.declarations) {
      declarations.push({
        names: patternNames(declaration.id),
        node: declaration,
      });
    }
  }
  return { declarations, error: null };
}

function patternNames(pattern: AnyNode): string[] {
  switch (pattern.type) {
    case 'Identifier':
      return [pattern.name];
    case 'AssignmentPattern':
      return patternNames(pattern.left);
    case 'ObjectPattern':
      return pattern.properties.flatMap((property: AnyNode) =>
        patternNames(property.value ?? property.argument),
      );
    case 'ArrayPattern':
      return pattern.elements.flatMap((element: AnyNode | null) =>
        element ? patternNames(element) : [],
      );
    default:
      return [];
  }
}

export type AppRun = { scope: AppScope; errors: AppError[] };

/**
 * Runs a compiled script against the current state. A failing declaration
 * does not stop the rest: its names fail when read, everything else works.
 */
export function runAppProgram(
  program: AppProgram,
  state: Record<string, AppValue>,
): AppRun {
  const scope = Scope.root(new Map(Object.entries(state)));
  const errors: AppError[] = [];
  const budget: Budget = { steps: 0, depth: 0 };
  for (const { names, node } of program.declarations) {
    const local = scope.child();
    try {
      bindPattern(
        node.id,
        node.init ? evaluate(node.init, scope, budget) : undefined,
        local,
        budget,
      );
      for (const name of names) scope.declare(name, local.get(name));
    } catch (error) {
      const failure =
        error instanceof AppError
          ? error
          : new AppError((error as Error).message);
      errors.push(failure);
      for (const name of names) {
        if (!scope.has(name)) scope.declare(name, new Failed(failure));
      }
    }
  }
  return { scope: scope.values, errors };
}

const expressionCache = new Map<string, AnyNode | AppError>();

function parseExpression(code: string): AnyNode {
  let cached = expressionCache.get(code);
  if (!cached) {
    try {
      const node = parseExpressionAt(code, 0, { ecmaVersion: 2022 }) as AnyNode;
      cached =
        code.slice(node.end).trim() === ''
          ? node
          : new AppError(`unexpected text after expression: ${code}`);
    } catch (error) {
      cached = new AppError(`${(error as Error).message} in {${code}}`);
    }
    if (expressionCache.size > 2_000) expressionCache.clear();
    expressionCache.set(code, cached);
  }
  if (cached instanceof AppError) throw cached;
  return cached;
}

/** Evaluates one `{…}` expression; throws an AppError when it fails. */
export function evaluateAppExpression(
  code: string,
  scope: AppScope,
  locals: Record<string, AppValue> = {},
): AppValue {
  const root = Scope.root(scope);
  const local = root.child();
  for (const [name, value] of Object.entries(locals))
    local.declare(name, value);
  try {
    return evaluate(parseExpression(code), local, { steps: 0, depth: 0 });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError((error as Error).message);
  }
}
