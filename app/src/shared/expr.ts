// A function of x, as a board's plot writes it: parsed safely (no eval). The agent checks every
// curve with the same grammar before sending it (agent/src/tujie_agent/pipeline/expr.py).
//   expr  := term (("+" | "-") term)*
//   term  := unary (("*" | "/") unary | unary)*      2x, 3(x+1), x sin(x): implicit times
//   unary := ("-" | "+") unary | power
//   power := atom ("^" unary)?                       -x^2 is -(x^2)
//   atom  := number | x | pi | e | name "(" expr ")" | "(" expr ")" | "|" expr "|"

export type Fn = (x: number) => number;

const FUNCTIONS: Record<string, Fn> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  sqrt: Math.sqrt,
  abs: Math.abs,
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };
const TOKEN = /\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z]+)|(\*\*|[-+*/^()|]))/y;
const MAX_LENGTH = 80;

function tokens(text: string): string[] {
  const out: string[] = [];
  const source = text.trim();
  let at = 0;
  while (at < source.length) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(source);
    if (!match) throw new Error(`cannot read ${source.slice(at)}`);
    const token = match[1] ?? match[2] ?? match[3]!;
    out.push(token === "**" ? "^" : token);
    at = TOKEN.lastIndex;
  }
  return out;
}

const startsAtom = (t: string | undefined): boolean => t !== undefined && (t === "(" || /^[\w.]/.test(t));

/** `text` as a function of x; throws if it is not one. */
export function parseExpr(text: string): Fn {
  if (!text || text.length > MAX_LENGTH) throw new Error("empty or too long");
  const list = tokens(text);
  let at = 0;
  const peek = () => list[at];
  const take = (expected?: string): string => {
    const token = list[at];
    if (token === undefined || (expected !== undefined && token !== expected))
      throw new Error(`expected ${expected ?? "more"}, got ${token}`);
    at++;
    return token;
  };

  const expr = (): Fn => {
    let left = term();
    while (peek() === "+" || peek() === "-") {
      const op = take();
      const a = left;
      const b = term();
      left = op === "+" ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return left;
  };
  const term = (): Fn => {
    let left = unary();
    for (;;) {
      const token = peek();
      const a = left;
      if (token === "*" || token === "/") {
        take();
        const b = unary();
        left = token === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (startsAtom(token)) {
        const b = unary();
        left = (x) => a(x) * b(x);
      } else return left;
    }
  };
  const unary = (): Fn => {
    if (peek() === "-") {
      take();
      const inner = unary();
      return (x) => -inner(x);
    }
    if (peek() === "+") {
      take();
      return unary();
    }
    return power();
  };
  const power = (): Fn => {
    const base = atom();
    if (peek() === "^") {
      take();
      const exponent = unary();
      return (x) => Math.pow(base(x), exponent(x));
    }
    return base;
  };
  const atom = (): Fn => {
    const token = take();
    if (/^[\d.]/.test(token)) {
      const value = Number(token);
      return () => value;
    }
    if (token === "x") return (x) => x;
    if (Object.hasOwn(CONSTANTS, token)) {
      const value = CONSTANTS[token]!;
      return () => value;
    }
    if (Object.hasOwn(FUNCTIONS, token)) {
      const fn = FUNCTIONS[token]!;
      take("(");
      const inner = expr();
      take(")");
      return (x) => fn(inner(x));
    }
    if (token === "(") {
      const inner = expr();
      take(")");
      return inner;
    }
    if (token === "|") {
      const inner = expr();
      take("|");
      return (x) => Math.abs(inner(x));
    }
    throw new Error(`unknown name ${token}`);
  };

  const fn = expr();
  if (at < list.length) throw new Error(`unexpected ${peek()}`);
  return fn;
}

/** fn(x), or null where it is undefined (a log of a negative, a division by zero, ...). */
export function sampleExpr(fn: Fn, x: number): number | null {
  const y = fn(x);
  return Number.isFinite(y) ? y : null;
}
