import { displayString, getPathValue, type WebRuntimeContext } from "./context";

const TOKEN_RE = /\$\{([^}]+)\}/g;

export function interpolateString(input: string, context: WebRuntimeContext, maxPasses = 1): string {
  if (!input.includes("${")) return input;
  let current = input;
  const seen = new Set<string>();
  for (let pass = 0; pass < Math.max(1, maxPasses); pass += 1) {
    const next = current.replace(TOKEN_RE, (match, rawKey) => {
      const key = String(rawKey || "").trim();
      const value = getPathValue(context, key);
      return value === undefined ? match : displayString(value);
    });
    if (next === current || !next.includes("${")) return next;
    if (seen.has(next)) return input;
    seen.add(current);
    current = next;
  }
  return current;
}
