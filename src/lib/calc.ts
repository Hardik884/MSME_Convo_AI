// Exact arithmetic for AI answers. Language models make small maths slips, so the AI writes each
// calculation as {{= expression}} and this file works out the number.
//
// Supported: numbers (1,20,000 and 2.5 are fine; write them without commas inside functions), + - * / ^ %, brackets, and
//   emi(principal, annual_rate_percent, months)  monthly loan instalment
//   round(x) or round(x, decimals), min(a, b, …), max(a, b, …)

const CALC = /\{\{=([^{}]*)\}\}/g;
const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  emi: (p, rate, months) => {
    const r = rate / 12 / 100;
    return r === 0 ? p / months : (p * r * (1 + r) ** months) / ((1 + r) ** months - 1);
  },
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  min: Math.min,
  max: Math.max,
};

/** Works out an expression such as "200 * 30 - 1,500". Throws on anything else. */
export function evaluate(expression: string): number {
  // A comma inside a number only counts as digit grouping (1,20,000 or 120,000); otherwise it
  // separates function arguments.
  const tokens = expression.match(/\d{1,3}(?:(?:,\d{2})*,\d{3}|(?:,\d{3})+)(?:\.\d+)?(?!\d)|\d+(?:\.\d+)?|\.\d+|[a-z]+|[-+*/^%(),]|\S/gi) ?? [];
  let i = 0;
  const peek = () => tokens[i];
  const take = (expected?: string) => {
    const t = tokens[i++];
    if (t === undefined || (expected && t !== expected)) throw new Error(`Expected ${expected ?? "a value"}`);
    return t;
  };

  // sum := product (("+" | "-") product)*
  const sum = (): number => {
    let v = product();
    while (peek() === "+" || peek() === "-") v = take() === "+" ? v + product() : v - product();
    return v;
  };
  // product := power (("*" | "/" | "%") power)*
  const product = (): number => {
    let v = power();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = take();
      const r = power();
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  };
  // power := unary ("^" power)?
  const power = (): number => {
    const v = unary();
    return peek() === "^" ? (take(), v ** power()) : v;
  };
  const unary = (): number => (peek() === "-" ? (take(), -unary()) : peek() === "+" ? (take(), unary()) : atom());
  const atom = (): number => {
    const t = take();
    if (t === "(") {
      const v = sum();
      take(")");
      return v;
    }
    if (/^[\d.]/.test(t)) return Number(t.replace(/,/g, ""));
    const fn = FUNCTIONS[t.toLowerCase()];
    if (!fn) throw new Error(`Unknown word "${t}"`);
    take("(");
    const args = [sum()];
    while (peek() === ",") {
      take();
      args.push(sum());
    }
    take(")");
    return fn(...args);
  };

  const value = sum();
  if (i < tokens.length) throw new Error(`Unexpected "${tokens[i]}"`);
  if (!Number.isFinite(value)) throw new Error("Not a finite number");
  return value;
}

/** Indian digit grouping (1,23,456.5) with at most 2 decimals. */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

/** Replaces every {{= …}} with its result. A broken one shows as "[check: …]" so nobody trusts it. */
export function fillCalculations(text: string): string {
  return text.replace(CALC, (_, expr: string) => {
    try {
      return formatNumber(evaluate(expr));
    } catch {
      return `[check: ${expr.trim()}]`;
    }
  });
}

/** For streaming: fills finished calculations and hides one that is still arriving. */
export function fillStreamingCalculations(text: string): string {
  const open = text.lastIndexOf("{{");
  const visible = open >= 0 && text.indexOf("}}", open) < 0 ? text.slice(0, open) : text.replace(/\{$/, "");
  return fillCalculations(visible);
}
