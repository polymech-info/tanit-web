/**
 * Build clipboard text without using JSON.stringify on the original graph.
 * Default JSON.stringify invokes value.toJSON() when present, which often drops
 * nested fields (OpenAI-style responses, axios-like objects, etc.). We walk
 * own-enumerable properties only and clone into plain JSON data first.
 */
export function serializeForClipboard(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  const t = typeof value;
  if (t === "string") return value as string;
  if (t === "number" || t === "boolean") return String(value);
  if (t === "bigint") return (value as bigint).toString();
  if (t === "symbol") return String(value);
  if (t === "function") return String(value);

  const seen = new WeakSet<object>();

  function cloneForJson(v: unknown): unknown {
    if (v === null) return v;
    if (typeof v === "bigint") return v.toString();
    if (typeof v !== "object") return v;
    if (v instanceof Date) return v.toISOString();
    if (ArrayBuffer.isView(v)) {
      try {
        return Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      } catch {
        return "[Binary]";
      }
    }
    if (v instanceof Error) {
      const o: Record<string, unknown> = {
        name: v.name,
        message: v.message,
        stack: v.stack,
      };
      const c = (v as Error & { cause?: unknown }).cause;
      if (c !== undefined) o.cause = cloneForJson(c);
      return o;
    }
    if (Array.isArray(v)) {
      if (seen.has(v)) return "[Circular]";
      seen.add(v);
      return v.map(cloneForJson);
    }
    if (seen.has(v)) return "[Circular]";
    seen.add(v);
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(v)) {
      try {
        out[key] = cloneForJson((v as Record<string, unknown>)[key]);
      } catch {
        out[key] = "[Unserializable]";
      }
    }
    return out;
  }

  const cloned = cloneForJson(value);
  if (typeof cloned === "string") return cloned;
  return JSON.stringify(cloned, null, 2);
}

/** Parse JSON strings (including MCP text payloads) so the tree shows structure. */
export function coerceJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    ) {
      try {
        return coerceJsonValue(JSON.parse(trimmed), depth + 1);
      } catch {
        return value;
      }
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => coerceJsonValue(item, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      out[key] = coerceJsonValue(child, depth + 1);
    }
    return out;
  }
  return value;
}
