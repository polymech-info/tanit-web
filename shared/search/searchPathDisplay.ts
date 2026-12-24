/**
 * Relative path display for search hits across cwd + bookmark roots.
 * Picks the longest matching root so a bookmark under cwd still shortens cleanly.
 */

function normalizePath(path: string): string {
  return String(path || "")
    .trim()
    .replace(/\//g, "\\")
    .replace(/\\+$/, "");
}

function pathKey(path: string): string {
  return normalizePath(path).toLowerCase();
}

/** Unique, non-empty filesystem roots for relative display (longest match wins). */
export function collectDisplayRoots(roots: Array<string | undefined | null>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of roots) {
    const path = normalizePath(raw || "");
    if (!path) continue;
    const key = pathKey(path);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(path);
  }
  // Longest first so first match is also best when scanning linearly.
  out.sort((a, b) => b.length - a.length);
  return out;
}

/**
 * Relativize `path` against the longest matching root.
 * Returns "." when path equals a root; otherwise a relative or shortened path.
 */
export function relativeToBestRoot(path: string, roots: string[]): string {
  const normalized = normalizePath(path);
  if (!normalized) return "";
  if (!roots.length) return normalized;

  let bestRoot = "";
  let bestRel = "";
  for (const root of roots) {
    const r = normalizePath(root);
    if (!r || r.length < bestRoot.length) continue;
    if (normalized.toLowerCase() === r.toLowerCase()) {
      return ".";
    }
    const prefix = `${r}\\`;
    if (normalized.toLowerCase().startsWith(prefix.toLowerCase())) {
      bestRoot = r;
      bestRel = normalized.slice(prefix.length);
    }
  }
  if (bestRoot) return bestRel || ".";

  // No root matched — keep a short tail instead of a full absolute path.
  const parts = normalized.split("\\").filter(Boolean);
  if (parts.length <= 3) return normalized;
  return parts.slice(-3).join("\\");
}

/** Parent directory of a file path ("" when none). */
export function parentDirPath(path?: string): string {
  const normalized = normalizePath(path || "");
  if (!normalized) return "";
  const idx = normalized.lastIndexOf("\\");
  return idx > 0 ? normalized.slice(0, idx) : "";
}

/**
 * Minimal-row directory label: relative parent dir with middot separators.
 * Empty when the file sits directly in a search root.
 */
export function minimalDirectoryLabel(path: string | undefined, roots: string[]): string {
  if (!path) return "";
  const parent = parentDirPath(path);
  if (!parent) return "";
  const rel = relativeToBestRoot(parent, roots);
  if (!rel || rel === ".") return "";
  return rel.replace(/\\/g, " · ");
}
