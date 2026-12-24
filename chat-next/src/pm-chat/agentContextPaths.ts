/**
 * Canonical agent context paths — filmstrip + composer @-collect pills.
 * Snapshot at send time; the host must not re-read explorer selection mid-run.
 */

import { collectEntityDescription, type SearchCollectedEntity } from "@pm/shared/search/searchCollect";
import { parseCollectPlainText } from "@pm/shared/search/searchCollectPlainText";

import { filterRemovedContextPaths } from "./contextRemovedPaths";
import { getLaunchCwd } from "./launchContext";
import { dedupePaths, resolveToAbsolutePath } from "./pathUtils";

export type AgentContextSnapshot = {
  readonly contextPaths: readonly string[];
  readonly folder: string;
};

export function agentContextPathBases(folder: string): string[] {
  // Host folder first so relative explorer paths stay under the open tree.
  // Launch cwd is only a fallback (and the sole base for --src pins).
  return [folder, getLaunchCwd()].filter((x) => x.length > 0);
}

function pathFromCollectedEntity(entity: SearchCollectedEntity, bases: readonly string[]): string {
  const raw = (entity.hit?.path || collectEntityDescription(entity) || "").trim();
  if (!raw) return "";
  return resolveToAbsolutePath(raw, ...bases);
}

/** Paths referenced by `@[kind:label](path)` pills in the composer plain text. */
export function collectPathsFromComposerPlainText(
  plainText: string,
  folder: string,
): string[] {
  const bases = agentContextPathBases(folder);
  const paths: string[] = [];
  for (const seg of parseCollectPlainText(String(plainText || ""))) {
    if (seg.type !== "pill") continue;
    if (seg.entity.kind === "element") continue;
    const p = pathFromCollectedEntity(seg.entity, bases);
    if (p) paths.push(p);
  }
  return paths;
}

/** Filmstrip + optional composer @-collect paths (not generated artifacts). */
export function getAgentContextPaths(input: {
  explorerSelection: readonly string[];
  contextExtraPaths: readonly string[];
  folder: string;
  /** Wire-format composer text (`@[kind:label](path)` tokens). */
  composerPlainText?: string;
  /** Pinned filmstrip stills — stay in the bag even if Explorer selection changes. */
  lockedFilmstripPaths?: readonly string[];
}): string[] {
  const bases = agentContextPathBases(input.folder);
  const fromComposer = input.composerPlainText
    ? collectPathsFromComposerPlainText(input.composerPlainText, input.folder)
    : [];
  const raw = [
    ...input.explorerSelection,
    ...input.contextExtraPaths,
    ...(input.lockedFilmstripPaths ?? []),
    ...fromComposer,
  ];
  const resolved = raw.map((p) => resolveToAbsolutePath(p, ...bases));
  return dedupePaths(filterRemovedContextPaths(resolved), bases);
}

/** Immutable snapshot for one agent run (survives live filmstrip edits). */
export function snapshotAgentContext(input: {
  explorerSelection: readonly string[];
  contextExtraPaths: readonly string[];
  folder: string;
  composerPlainText?: string;
  lockedFilmstripPaths?: readonly string[];
}): AgentContextSnapshot {
  const contextPaths = getAgentContextPaths(input);
  return Object.freeze({
    contextPaths: Object.freeze([...contextPaths]),
    folder: String(input.folder || "").trim(),
  });
}
