/**
 * Safe arithmetic engine for the Compute page.
 *
 * A small tokenizer + recursive-descent parser (no eval). Supports + - * / %
 * ^ (right-associative), parentheses, unary signs, postfix factorial,
 * constants (pi, e, tau, phi), the variable x (for equation solving), and
 * common functions (sqrt, sin, cos, tan, asin, acos, atan, ln, log, log10,
 * exp, abs, ceil, floor, round, cbrt). Implicit multiplication such as
 * "2pi" or "3(4+1)" also works.
 */

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const FUNCTIONS: Record<string, (v: number) => number> = {
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  exp: Math.exp,
  abs: Math.abs,
  ceil: Math.ceil,
  floor: Math.floor,
  round: Math.round,
  cbrt: Math.cbrt,
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
  phi: (1 + Math.sqrt(5)) / 2,
};

export type AngleMode = 'deg' | 'rad';

/** Functions whose argument is an angle (converted in degree mode). */
const ANGLE_INPUT_FUNCTIONS = new Set(['sin', 'cos', 'tan']);
/** Functions that return an angle (converted back in degree mode). */
const ANGLE_OUTPUT_FUNCTIONS = new Set(['asin', 'acos', 'atan']);

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let dots = 0;
      while (j < input.length && /[0-9.]/.test(input[j])) {
        if (input[j] === '.') dots += 1;
        j += 1;
      }
      const raw = input.slice(i, j);
      if (dots > 1 || raw === '.') throw new Error(`Invalid number "${raw}"`);
      tokens.push({ type: 'number', value: Number(raw) });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < input.length && /[a-zA-Z0-9_]/.test(input[j])) j += 1;
      tokens.push({ type: 'ident', value: input.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if (ch === '(') tokens.push({ type: 'lparen' });
    else if (ch === ')') tokens.push({ type: 'rparen' });
    else if (ch === ',') tokens.push({ type: 'comma' });
    else if ('+-*/%^!×÷π'.includes(ch)) {
      const map: Record<string, string> = { '×': '*', '÷': '/', 'π': 'pi' };
      if (map[ch] === 'pi') tokens.push({ type: 'ident', value: 'pi' });
      else tokens.push({ type: 'op', value: map[ch] ?? ch });
    } else {
      throw new Error(`Unexpected character "${ch}"`);
    }
    i += 1;
  }
  return tokens;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) {
    throw new Error('Factorial needs a whole number between 0 and 170');
  }
  let result = 1;
  for (let k = 2; k <= n; k += 1) result *= k;
  return result;
}

class Parser {
  private pos = 0;

  constructor(
    private tokens: Token[],
    private xValue: number | undefined,
    private angleMode: AngleMode = 'rad'
  ) {}

  parse(): number {
    if (this.tokens.length === 0) throw new Error('Expression is empty');
    const value = this.parseExpr();
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing input — check brackets and operators');
    }
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private next(): Token | undefined {
    const t = this.tokens[this.pos];
    this.pos += 1;
    return t;
  }

  private parseExpr(): number {
    let value = this.parseTerm();
    for (;;) {
      const t = this.peek();
      if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
        this.next();
        const rhs = this.parseTerm();
        value = t.value === '+' ? value + rhs : value - rhs;
      } else {
        return value;
      }
    }
  }

  private startsFactor(t: Token | undefined): boolean {
    return !!t && (t.type === 'number' || t.type === 'ident' || t.type === 'lparen');
  }

  private parseTerm(): number {
    let value = this.parseFactor();
    for (;;) {
      const t = this.peek();
      if (t?.type === 'op' && (t.value === '*' || t.value === '/' || t.value === '%')) {
        this.next();
        const rhs = this.parseFactor();
        if (t.value === '*') value *= rhs;
        else if (t.value === '/') {
          if (rhs === 0) throw new Error('Division by zero');
          value /= rhs;
        } else {
          if (rhs === 0) throw new Error('Modulo by zero');
          value %= rhs;
        }
      } else if (this.startsFactor(t)) {
        // Implicit multiplication: 2pi, 3(4+1), 2sin(x)
        value *= this.parseFactor();
      } else {
        return value;
      }
    }
  }

  private parseFactor(): number {
    const t = this.peek();
    if (t?.type === 'op' && (t.value === '-' || t.value === '+')) {
      this.next();
      const inner = this.parseFactor();
      return t.value === '-' ? -inner : inner;
    }
    return this.parsePower();
  }

  private parsePower(): number {
    const base = this.parsePostfix();
    const t = this.peek();
    if (t?.type === 'op' && t.value === '^') {
      this.next();
      const exponent = this.parseFactor();
      return Math.pow(base, exponent);
    }
    return base;
  }

  private parsePostfix(): number {
    let value = this.parsePrimary();
    for (;;) {
      const t = this.peek();
      if (t?.type === 'op' && t.value === '!') {
        this.next();
        value = factorial(value);
      } else {
        return value;
      }
    }
  }

  private parsePrimary(): number {
    const t = this.next();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.type === 'number') return t.value;
    if (t.type === 'lparen') {
      const value = this.parseExpr();
      const closing = this.next();
      if (closing?.type !== 'rparen') throw new Error('Missing closing parenthesis');
      return value;
    }
    if (t.type === 'ident') {
      const name = t.value;
      if (name === 'x') {
        if (this.xValue === undefined) throw new Error('Use Solve mode for equations with x');
        return this.xValue;
      }
      if (name in CONSTANTS) {
        // Allow a constant to be followed by a call-like bracket only as multiplication (handled in term).
        return CONSTANTS[name];
      }
      const fn = FUNCTIONS[name];
      if (fn) {
        const open = this.next();
        if (open?.type !== 'lparen') throw new Error(`Function ${name} needs brackets, e.g. ${name}(4)`);
        const arg = this.parseExpr();
        // Discard any extra comma-separated args (functions here take one arg).
        while (this.peek()?.type === 'comma') {
          this.next();
          this.parseExpr();
        }
        const close = this.next();
        if (close?.type !== 'rparen') throw new Error(`Missing closing parenthesis after ${name}(...)`);
        const radians = this.angleMode === 'deg' && ANGLE_INPUT_FUNCTIONS.has(name);
        const out = fn(radians ? (arg * Math.PI) / 180 : arg);
        if (Number.isNaN(out)) throw new Error(`${name}(${arg}) is not a real number`);
        return this.angleMode === 'deg' && ANGLE_OUTPUT_FUNCTIONS.has(name) ? (out * 180) / Math.PI : out;
      }
      throw new Error(`Unknown name "${name}"`);
    }
    throw new Error('Unexpected token — check your operators');
  }
}

export function evaluateExpression(
  input: string,
  xValue?: number,
  options?: { angle?: AngleMode }
): number {
  const value = new Parser(tokenize(input), xValue, options?.angle ?? 'rad').parse();
  if (!Number.isFinite(value)) throw new Error('Result is not finite (overflow or invalid operation)');
  return value;
}

/** Solve `left = right` for x by scanning + bisection. Returns up to 5 roots. */
export function solveForX(input: string): number[] {
  const parts = input.split('=');
  if (parts.length !== 2) throw new Error('Write an equation with one "=", e.g. x^2 - 5x + 6 = 0');
  const [left, right] = parts.map((p) => p.trim());
  if (!left || !right) throw new Error('Both sides of the equation are needed');
  if (!/\bx\b/.test(input)) throw new Error('The equation must contain x');

  const f = (x: number) => evaluateExpression(left, x) - evaluateExpression(right, x);
  const roots: number[] = [];
  const addRoot = (x: number) => {
    if (roots.some((r) => Math.abs(r - x) < 1e-6)) return;
    if (roots.length < 5) roots.push(x);
  };

  const LO = -1000;
  const HI = 1000;
  const STEPS = 4000;
  let prevX = LO;
  let prevF: number;
  try {
    prevF = f(LO);
  } catch {
    throw new Error('Could not evaluate this equation somewhere in the search range');
  }
  if (prevF === 0) addRoot(LO);

  for (let s = 1; s <= STEPS; s += 1) {
    const x = LO + ((HI - LO) * s) / STEPS;
    let fx: number;
    try {
      fx = f(x);
    } catch {
      prevX = x;
      continue;
    }
    if (fx === 0) {
      addRoot(x);
    } else if (Number.isFinite(prevF) && Number.isFinite(fx) && prevF * fx < 0) {
      let a = prevX;
      let b = x;
      let fa = prevF;
      for (let iter = 0; iter < 80; iter += 1) {
        const mid = (a + b) / 2;
        let fm: number;
        try {
          fm = f(mid);
        } catch {
          break;
        }
        if (fm === 0 || Math.abs(b - a) < 1e-12) {
          a = mid;
          b = mid;
          break;
        }
        if (fa * fm < 0) {
          b = mid;
        } else {
          a = mid;
          fa = fm;
        }
      }
      addRoot((a + b) / 2);
    }
    prevX = x;
    prevF = fx;
  }
  return roots;
}

export function formatNumber(value: number): string {
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  return String(Number(value.toPrecision(12)));
}
