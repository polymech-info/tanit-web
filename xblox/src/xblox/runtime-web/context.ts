export type WebRuntimeContext = Record<string, unknown>;

const PATH_TOKEN_RE = /[^.[\]]+|\[(?:(-?\d+)|"([^"]*)"|'([^']*)')\]/g;

export function cloneJson<T>(value: T): T {
  if (value == null) return value;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

export function pathParts(path: string): Array<string | number> {
  const parts: Array<string | number> = [];
  const normalized = path.trim().replace(/^this\./, "");
  for (const match of normalized.matchAll(PATH_TOKEN_RE)) {
    if (match[1] !== undefined) parts.push(Number(match[1]));
    else parts.push(match[2] ?? match[3] ?? match[0]);
  }
  return parts.filter((part) => part !== "");
}

export function getPathValue(source: unknown, path: string): unknown {
  if (!path) return source;
  let current = source;
  for (const part of pathParts(path)) {
    if (current == null) return undefined;
    if (typeof part === "number") {
      if (!Array.isArray(current)) return undefined;
      current = current[part];
    } else {
      if (typeof current !== "object") return undefined;
      current = (current as Record<string, unknown>)[part];
    }
  }
  return current;
}

export function setPathValue(target: WebRuntimeContext, path: string, value: unknown) {
  const parts = pathParts(path);
  if (!parts.length) return;
  let current: Record<string, unknown> | unknown[] = target;
  for (let i = 0; i + 1 < parts.length; i += 1) {
    const part = parts[i];
    const nextPart = parts[i + 1];
    if (typeof part === "number") {
      if (!Array.isArray(current)) return;
      if (current[part] == null || typeof current[part] !== "object") {
        current[part] = typeof nextPart === "number" ? [] : {};
      }
      current = current[part] as Record<string, unknown> | unknown[];
    } else {
      if (!current || typeof current !== "object") return;
      const record = current as Record<string, unknown>;
      if (record[part] == null || typeof record[part] !== "object") {
        record[part] = typeof nextPart === "number" ? [] : {};
      }
      current = record[part] as Record<string, unknown> | unknown[];
    }
  }
  const last = parts[parts.length - 1];
  if (typeof last === "number") {
    if (Array.isArray(current)) current[last] = value;
  } else if (current && typeof current === "object") {
    (current as Record<string, unknown>)[last] = value;
  }
}

export function displayString(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
