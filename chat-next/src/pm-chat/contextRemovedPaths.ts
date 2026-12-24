/** Paths the user explicitly removed from chat context — do not re-seed from pins or host. */

import { pathKey } from "./pathUtils";

const removedContextPathKeys = new Set<string>();

export function markContextPathRemoved(path: string): void {
  const key = pathKey(path);
  if (!key) return;
  removedContextPathKeys.add(key);
}

export function unmarkContextPathRemoved(path: string): void {
  const key = pathKey(path);
  if (key) removedContextPathKeys.delete(key);
}

export function isContextPathRemoved(path: string): boolean {
  const key = pathKey(path);
  return key.length > 0 && removedContextPathKeys.has(key);
}

export function filterRemovedContextPaths(paths: readonly string[]): string[] {
  if (!removedContextPathKeys.size) return [...paths];
  return paths.filter((p) => !isContextPathRemoved(p));
}

export function clearRemovedContextPaths(): void {
  removedContextPathKeys.clear();
}
