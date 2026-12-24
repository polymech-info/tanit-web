import type { SearchExtraItem } from "@pm/shared/search/searchExtraItems";
import type { SearchHit } from "@pm/shared/search/SearchResults";
import type { SearchScopeGroup } from "@pm/shared/search/SearchResults";
import {
  actionGroupsToScopeGroups,
  type ChatTypeaheadActionGroup,
} from "./chatTypeaheadActions";
import {
  buildSearchInputsFromScopes,
  buildSearchScopesFromPresets,
  type SearchScope,
  type TypeaheadPreset,
} from "@pm/shared/search/typeaheadPresets";
import { normalizePath, pathKey, pathsEqual } from "./pathUtils";

/** Alias — same shape as shared SearchScope (cwd / bookmark / session). */
export type ChatSearchScope = SearchScope;

export type { TypeaheadPreset };
export { pathsEqual };

export function isPathUnderRoot(pathRaw: string, rootRaw: string): boolean {
  const path = normalizePath(pathRaw);
  const root = normalizePath(rootRaw);
  if (!path || !root) return false;
  if (pathsEqual(path, root)) return true;
  const prefix = root.endsWith("\\") ? root : `${root}\\`;
  return path.toLowerCase().startsWith(prefix.toLowerCase());
}

export function truncatePathLabel(pathRaw: string, maxLen = 48): string {
  const path = normalizePath(pathRaw);
  if (path.length <= maxLen) return path;
  if (maxLen < 12) return `${path.slice(0, maxLen - 1)}…`;
  const head = Math.max(8, Math.floor(maxLen * 0.35));
  const tail = Math.max(8, maxLen - head - 1);
  return `${path.slice(0, head)}…${path.slice(-tail)}`;
}

/** Shared builder — cwd + folder bookmarks from host typeahead_presets. */
export function buildChatSearchScopesFromPresets(
  currentFolder: string,
  presets: TypeaheadPreset[],
): ChatSearchScope[] {
  return buildSearchScopesFromPresets(currentFolder, presets);
}

/** @deprecated Use buildChatSearchScopesFromPresets with TypeaheadPreset[]. */
export function buildChatSearchScopes(currentFolder: string, bookmarks: string[]): ChatSearchScope[] {
  const folderPresets: TypeaheadPreset[] = bookmarks
    .map((p) => {
      const norm = normalizePath(p);
      const key = pathKey(norm);
      return { kind: "folder" as const, id: `bookmark:${key}`, label: truncatePathLabel(norm), path: norm };
    })
    .filter((p) => p.path);
  return buildChatSearchScopesFromPresets(currentFolder, folderPresets);
}

/** Returns only the scopes that produce rg search inputs (excludes session + empty paths). */
export function buildChatSearchInputs(scopes: ChatSearchScope[]): string[] {
  return buildSearchInputsFromScopes(scopes);
}

export function resolveScopeForHit(hitPath: string, scopes: ChatSearchScope[]): ChatSearchScope | null {
  const path = normalizePath(hitPath);
  if (!path) return null;
  let best: ChatSearchScope | null = null;
  let bestLen = -1;
  for (const scope of scopes) {
    if (!isPathUnderRoot(path, scope.path)) continue;
    const len = scope.path.length;
    if (len > bestLen) {
      best = scope;
      bestLen = len;
    }
  }
  return best;
}

export function resolveScopeForPath(pathRaw: string, scopes: ChatSearchScope[]): ChatSearchScope | null {
  return resolveScopeForHit(pathRaw, scopes);
}

export function buildChatTypeaheadScopeGroups(params: {
  scopes: ChatSearchScope[];
  hits: SearchHit[];
  mruExtraItems: SearchExtraItem[];
  /**
   * Per-scope extra items for non-filesystem scopes (e.g. session_artifacts).
   * Each entry binds a list of items directly to a scope by id.
   */
  scopeExtraItems?: { scopeId: string; items: SearchExtraItem[] }[];
  /** When false, omit empty bookmark sections (search results only). */
  showEmptyScopes?: boolean;
  /** Active query string — used to filter session-artifact extra items by filename. */
  query?: string;
  /** Action sections prepended above filesystem / session scopes (Files, later Video, …). */
  actionGroups?: ChatTypeaheadActionGroup[];
}): SearchScopeGroup[] {
  const {
    scopes,
    hits,
    mruExtraItems,
    scopeExtraItems = [],
    showEmptyScopes = true,
    query = "",
    actionGroups = [],
  } = params;
  const queryLc = query.trim().toLowerCase();

  // Build a quick lookup: scopeId → pinned extra items.
  const pinnedMap = new Map<string, SearchExtraItem[]>();
  for (const { scopeId, items } of scopeExtraItems)
    pinnedMap.set(scopeId, items);

  // Bucket hits using the scope_id stamped by C++ on_hit (path-prefix match
  // happens in the engine; no JS path arithmetic needed here).
  // Fall back to JS-side path matching for any hit that lacks scope_id
  // (e.g. older build or non-typeahead surface).
  const hitBuckets = new Map<string, number[]>();
  for (const scope of scopes) hitBuckets.set(scope.id, []);
  hits.forEach((hit, index) => {
    const scopeId = hit.scope_id ?? resolveScopeForHit(hit.path || hit.title || "", scopes)?.id;
    if (scopeId) hitBuckets.get(scopeId)?.push(index);
  });

  const groups: SearchScopeGroup[] = actionGroupsToScopeGroups(actionGroups, query);
  for (const scope of scopes) {
    const hitIndices = hitBuckets.get(scope.id) ?? [];

    // Session scopes get their extra items from pinnedMap (no path routing),
    // filtered by query so only items whose filename contains the query appear.
    // All other scopes fall back to path-based MRU routing.
    const extraItems: SearchExtraItem[] =
      scope.kind === "session"
        ? (pinnedMap.get(scope.id) ?? []).filter((item) => {
            if (!queryLc) return true;
            const name = item.label ?? (typeof item.payload === "string" ? item.payload : "");
            return name.toLowerCase().includes(queryLc);
          })
        : mruExtraItems.filter((item) => {
            const payload = typeof item.payload === "string" ? item.payload : item.description;
            return payload ? !!resolveScopeForPath(payload, [scope]) : false;
          });

    if (!showEmptyScopes && hitIndices.length === 0 && extraItems.length === 0) continue;
    groups.push({
      id: scope.id,
      label: scope.label,
      extraItems,
      hitIndices,
    });
  }
  return groups;
}

export { flattenScopeGroupRows, resolveScopedTypeaheadSelection } from "@pm/shared/search/typeaheadScopeGroups";
