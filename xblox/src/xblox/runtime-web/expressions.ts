import { getPathValue, type WebRuntimeContext } from "./context";

type Token =
  | { type: "number"; value: number }
  | { type: "string"; value: string }
  | { type: "identifier"; value: string }
  | { type: "operator"; value: string }
  | { type: "paren"; value: "(" | ")" }
  | { type: "eof" };

const expressionCache = new Map<string, Token[]>();

function tokenize(expression: string): Token[] {
  const cached = expressionCache.get(expression);
  if (cached) return cached;
  const tokens: Token[] = [];
  let i = 0;
  while (i < expression.length) {
    const ch = expression[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ type: "paren", value: ch });
      i += 1;
      continue;
    }
    const two = expression.slice(i, i + 2);
    const three = expression.slice(i, i + 3);
    if (three === "===" || three === "!==") {
      tokens.push({ type: "operator", value: three });
      i += 3;
      continue;
    }
    if (["==", "!=", ">=", "<=", "&&", "||"].includes(two)) {
      tokens.push({ type: "operator", value: two });
      i += 2;
      continue;
    }
    if ("+-*/%><!".includes(ch)) {
      tokens.push({ type: "operator", value: ch });
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let value = "";
      i += 1;
      while (i < expression.length && expression[i] !== quote) {
        if (expression[i] === "\\" && i + 1 < expression.length) {
          value += expression[i + 1];
          i += 2;
        } else {
          value += expression[i];
          i += 1;
        }
      }
      if (expression[i] !== quote) throw new Error("unterminated string literal");
      i += 1;
      tokens.push({ type: "string", value });
      continue;
    }
    const numberMatch = expression.slice(i).match(/^\d+(?:\.\d+)?/);
    if (numberMatch) {
      tokens.push({ type: "number", value: Number(numberMatch[0]) });
      i += numberMatch[0].length;
      continue;
    }
    const identifierMatch = expression.slice(i).match(/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[(?:-?\d+|"[^"]*"|'[^']*')\])*/);
    if (identifierMatch) {
      tokens.push({ type: "identifier", value: identifierMatch[0] });
      i += identifierMatch[0].length;
      continue;
    }
    throw new Error(`unexpected token "${ch}"`);
  }
  tokens.push({ type: "eof" });
  expressionCache.set(expression, tokens);
  return tokens;
}

function truthy(value: unknown): boolean {
  if (typeof value === "number") return Math.abs(value) > 1e-12;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.length > 0 && value !== "false" && value !== "0";
  return value != null;
}

function numeric(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number(value ?? 0);
}

class Parser {
  private index = 0;
  constructor(private readonly tokens: Token[], private readonly context: WebRuntimeContext) {}

  parse(): unknown {
    const value = this.or();
    if (this.peek().type !== "eof") throw new Error("trailing expression input");
    return value;
  }

  private peek(): Token {
    return this.tokens[this.index] ?? { type: "eof" };
  }

  private takeOperator(...ops: string[]): string | null {
    const token = this.peek();
    if (token.type === "operator" && ops.includes(token.value)) {
      this.index += 1;
      return token.value;
    }
    return null;
  }

  private takeParen(value: "(" | ")"): boolean {
    const token = this.peek();
    if (token.type === "paren" && token.value === value) {
      this.index += 1;
      return true;
    }
    return false;
  }

  private or(): unknown {
    let left = this.and();
    while (this.takeOperator("||")) left = truthy(left) || truthy(this.and());
    return left;
  }

  private and(): unknown {
    let left = this.compare();
    while (this.takeOperator("&&")) left = truthy(left) && truthy(this.compare());
    return left;
  }

  private compare(): unknown {
    let left = this.add();
    for (;;) {
      const op = this.takeOperator("==", "===", "!=", "!==", ">", ">=", "<", "<=");
      if (!op) return left;
      const right = this.add();
      if (op === "==" || op === "===") left = left === right || String(left) === String(right);
      else if (op === "!=" || op === "!==") left = !(left === right || String(left) === String(right));
      else if (op === ">") left = numeric(left) > numeric(right);
      else if (op === ">=") left = numeric(left) >= numeric(right);
      else if (op === "<") left = numeric(left) < numeric(right);
      else left = numeric(left) <= numeric(right);
    }
  }

  private add(): unknown {
    let left = this.multiply();
    for (;;) {
      const op = this.takeOperator("+", "-");
      if (!op) return left;
      const right = this.multiply();
      left = op === "+" ? numeric(left) + numeric(right) : numeric(left) - numeric(right);
    }
  }

  private multiply(): unknown {
    let left = this.unary();
    for (;;) {
      const op = this.takeOperator("*", "/", "%");
      if (!op) return left;
      const right = this.unary();
      if (op === "*") left = numeric(left) * numeric(right);
      else if (op === "/") left = numeric(left) / numeric(right);
      else left = numeric(left) % numeric(right);
    }
  }

  private unary(): unknown {
    const op = this.takeOperator("+", "-", "!");
    if (!op) return this.primary();
    const value = this.unary();
    if (op === "-") return -numeric(value);
    if (op === "+") return numeric(value);
    return !truthy(value);
  }

  private primary(): unknown {
    const token = this.peek();
    this.index += 1;
    if (token.type === "number" || token.type === "string") return token.value;
    if (token.type === "identifier") {
      if (token.value === "true") return true;
      if (token.value === "false") return false;
      if (token.value === "null") return null;
      const value = getPathValue(this.context, token.value);
      return value === undefined ? token.value : value;
    }
    if (token.type === "paren" && token.value === "(") {
      const value = this.or();
      if (!this.takeParen(")")) throw new Error("missing closing parenthesis");
      return value;
    }
    throw new Error("expected expression value");
  }
}

export function evaluateExpression(expression: string, context: WebRuntimeContext): unknown {
  return new Parser(tokenize(expression.trim()), context).parse();
}

export function evaluateNumber(expression: string, context: WebRuntimeContext): number {
  const value = evaluateExpression(expression, context);
  const result = numeric(value);
  if (!Number.isFinite(result)) throw new Error(`expression did not evaluate to a finite number: ${expression}`);
  return result;
}

export function conditionTruthy(expression: string, context: WebRuntimeContext): boolean {
  if (!expression.trim()) return false;
  return truthy(evaluateExpression(expression, context));
}

export function compareValues(left: unknown, comparator: string, right: unknown): boolean {
  switch (comparator) {
    case "===":
    case "==":
      return left === right || String(left) === String(right);
    case "!==":
    case "!=":
      return !(left === right || String(left) === String(right));
    case ">":
      return numeric(left) > numeric(right);
    case ">=":
      return numeric(left) >= numeric(right);
    case "<":
      return numeric(left) < numeric(right);
    case "<=":
      return numeric(left) <= numeric(right);
    default:
      return false;
  }
}
