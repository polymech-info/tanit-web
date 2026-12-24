/** Pinned CLI `--src` paths — survive host setStatus updates that send empty explorer selection. */

import { filterRemovedContextPaths } from "./contextRemovedPaths";
import { dedupePaths, pathKey, resolveToAbsolutePath } from "./pathUtils";

let pinnedLaunchSrcPaths: string[] = [];

export function setPinnedLaunchSrcPaths(paths: string[]): void {
  pinnedLaunchSrcPaths = dedupePaths(filterRemovedContextPaths(paths));
}

export function getPinnedLaunchSrcPaths(): string[] {
  return pinnedLaunchSrcPaths;
}

export function clearPinnedLaunchSrcPaths(): void {
  pinnedLaunchSrcPaths = [];
}

export function unpinLaunchSrcPath(path: string, bases: readonly string[] = []): void {
  const key = pathKey(path, bases);
  if (!key) return;
  pinnedLaunchSrcPaths = pinnedLaunchSrcPaths.filter((x) => pathKey(x, bases) !== key);
}

export function hasPinnedLaunchSrcPaths(): boolean {
  return pinnedLaunchSrcPaths.length > 0;
}

/** Prepend pinned launch `--src` paths to a host/context path list. */
export function mergePinnedLaunchSrcPaths(
  current: string[],
  bases: readonly string[] = [],
): string[] {
  const resolved = filterRemovedContextPaths(
    current.map((p) => resolveToAbsolutePath(p, ...bases)),
  );
  if (!pinnedLaunchSrcPaths.length) return dedupePaths(resolved, bases);
  return dedupePaths([...pinnedLaunchSrcPaths, ...resolved], bases);
}
