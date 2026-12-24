import { installPolyMechHostApi } from "@pm/shared/web/hostBridge";

import {
  mergePinnedLaunchSrcPaths,
  setPinnedLaunchSrcPaths,
} from "./launchSrcPins";
import { dedupePaths, normalizePath, resolveToAbsolutePath } from "./pathUtils";
import { usePmChatStore } from "./pmChatStore";

function splitSrcToken(raw: string): string[] {
  return raw
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Launch cwd from argv (`SYSTEM_CONTEXT.launch.cwd`). */
export function getLaunchCwd(): string {
  try {
    return normalizePath(String(installPolyMechHostApi().args().cwd || ""));
  } catch {
    return "";
  }
}

/** CLI / host repeatable `--src` values (empty when absent). */
export function readLaunchSrcFromArgs(): string[] {
  try {
    const api = installPolyMechHostApi();
    const raw = api.args().options["src"];
    const cwd = getLaunchCwd();
    const tokens: string[] = [];
    if (typeof raw === "string") tokens.push(raw);
    else if (Array.isArray(raw)) tokens.push(...raw.map(String));
    else if (raw != null && raw !== true && raw !== false) tokens.push(String(raw));

    const paths: string[] = [];
    for (const token of tokens) {
      for (const part of splitSrcToken(token)) {
        paths.push(resolveToAbsolutePath(part, cwd));
      }
    }
    return dedupePaths(paths, [cwd]);
  } catch {
    return [];
  }
}

export function hasLaunchSrcFromArgs(): boolean {
  return readLaunchSrcFromArgs().length > 0;
}

/** True when argv carries launch context that should not restore the last saved session. */
export function shouldStartFreshChatSessionFromArgs(): boolean {
  return hasLaunchSrcFromArgs();
}

/** Pin `--src` from argv before host setStatus can arrive (main.tsx / composer mount). */
export function primeLaunchSrcPinsFromArgs(): void {
  setPinnedLaunchSrcPaths(readLaunchSrcFromArgs());
}

/** Seed chat selection / film strip from CLI `--src` (merge, do not wipe transcript artifacts). */
export function applyLaunchSrcToContext(): void {
  const launchPaths = readLaunchSrcFromArgs();
  if (!launchPaths.length) return;

  setPinnedLaunchSrcPaths(launchPaths);
  const store = usePmChatStore.getState();
  if (store.explorerSelection.some((p) => p.trim()) || store.selection.some((p) => p.trim()))
    return;
  const bases = [store.folder, getLaunchCwd()].filter((x) => x.length > 0);
  const merged = mergePinnedLaunchSrcPaths([], bases);
  store.setStatus({
    selection: merged,
    explorer_selection: merged,
    context_extra: store.contextExtraPaths,
  });
}
