/**
 * Host typeahead presets (same JSON as ChatWebPanel_TypeaheadPresets.hpp) and
 * helpers to turn them into search roots / scope groups.
 *
 * Shared by chat composer typeahead and the search app / overlay.
 */

export type TypeaheadPreset = {
  kind: "folder" | "session_artifacts";
  id: string;
  label: string;
  path?: string;
  paths?: string[];
};

export type SearchScope = {
  id: string;
  kind: "cwd" | "bookmark" | "session";
  path: string;
  label: string;
};

function normalizePath(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/\//g, "\\")
    .replace(/[\\]+$/, "");
}

function pathKey(p: string): string {
  return normalizePath(p).toLowerCase();
}

function pathsEqual(a: string, b: string): boolean {
  const ka = pathKey(a);
  const kb = pathKey(b);
  return ka.length > 0 && ka === kb;
}

function isPathUnderRoot(pathRaw: string, rootRaw: string): boolean {
  const path = normalizePath(pathRaw);
  const root = normalizePath(rootRaw);
  if (!path || !root) return false;
  if (pathsEqual(path, root)) return true;
  const prefix = root.endsWith("\\") ? root : `${root}\\`;
  return path.toLowerCase().startsWith(prefix.toLowerCase());
}

export function parseTypeaheadPresets(value: unknown): TypeaheadPreset[] {
  if (!Array.isArray(value)) return [];
  const out: TypeaheadPreset[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    const kind = row.kind;
    const id = typeof row.id === "string" ? row.id : "";
    const label = typeof row.label === "string" ? row.label : "";
    if (!id || !label) continue;
    if (kind === "folder") {
      const path = typeof row.path === "string" ? row.path : "";
      if (!path) continue;
      out.push({ kind, id, label, path });
      continue;
    }
    if (kind === "session_artifacts") {
      const paths = Array.isArray(row.paths)
        ? row.paths.filter((p): p is string => typeof p === "string" && p.length > 0)
        : [];
      out.push({ kind, id, label, paths });
    }
  }
  return out;
}

/**
 * Build search scopes from host presets + cwd (same rules as chat typeahead):
 * cwd first, then folder bookmarks (skip nested-under-cwd duplicates).
 */
export function buildSearchScopesFromPresets(
  currentFolder: string,
  presets: TypeaheadPreset[],
): SearchScope[] {
  const scopes: SearchScope[] = [];
  const cwd = normalizePath(currentFolder);
  if (cwd) scopes.push({ id: "cwd", kind: "cwd", path: cwd, label: "This Directory" });

  const seen = new Set(scopes.map((s) => pathKey(s.path)));
  for (const preset of presets) {
    if (preset.kind === "folder") {
      const path = normalizePath(preset.path ?? "");
      if (!path || seen.has(pathKey(path))) continue;
      if (cwd && (pathsEqual(path, cwd) || isPathUnderRoot(path, cwd))) continue;
      seen.add(pathKey(path));
      scopes.push({ id: preset.id, kind: "bookmark", path, label: preset.label });
    } else if (preset.kind === "session_artifacts") {
      scopes.push({ id: preset.id, kind: "session", path: "", label: preset.label });
    }
  }
  return scopes;
}

/** Filesystem roots for rg/search RPC (excludes session scopes). */
export function buildSearchInputsFromScopes(scopes: SearchScope[]): string[] {
  return scopes.filter((s) => s.kind !== "session" && s.path).map((s) => s.path);
}

/**
 * Folder bookmark paths from host presets — includes bookmarks nested under cwd
 * (those are skipped as search inputs but still useful as display roots).
 */
export function folderPathsFromPresets(presets: TypeaheadPreset[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const preset of presets) {
    if (preset.kind !== "folder") continue;
    const path = normalizePath(preset.path ?? "");
    if (!path) continue;
    const key = pathKey(path);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(path);
  }
  return out;
}
