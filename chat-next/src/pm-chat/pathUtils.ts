/** Canonical path comparison for filmstrip / context dedup (Windows-style separators). */

export function normalizePath(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/\//g, "\\")
    .replace(/[\\]+$/, "");
}

export function isAbsolutePath(raw: string): boolean {
  const n = normalizePath(raw);
  return /^[A-Za-z]:(\\|$)/.test(n) || n.startsWith("\\\\");
}

/** Unexpanded command variables are not file paths and must not enter context. */
export function containsUnresolvedPathVariable(raw: string): boolean {
  return /\$\{[A-Za-z_][A-Za-z0-9_.:-]*\}/.test(String(raw || ""));
}

/**
 * Collapse `.` / `..` segments in an already-absolute Windows path
 * (`C:\…` or `\\server\share\…`). Root segments (drive, UNC server/share)
 * are never popped. Relative paths are returned normalized but uncollapsed.
 */
export function canonicalizeAbsolutePath(raw: string): string {
  const p = normalizePath(raw);
  if (!p) return "";
  const unc = p.startsWith("\\\\");
  const driveAbs = /^[A-Za-z]:(\\|$)/.test(p);
  if (!unc && !driveAbs) return p;

  const body = unc ? p.slice(2) : p;
  const rootKeep = unc ? 2 : 1; // UNC: server + share; drive: "C:"
  const out: string[] = [];
  for (const seg of body.split("\\")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (out.length > rootKeep) out.pop();
      continue;
    }
    out.push(seg);
  }
  return (unc ? "\\\\" : "") + out.join("\\");
}

/**
 * Resolve a path to absolute canonical form. Tries each base in order (host
 * folder first, then launch cwd). `--src` pins are resolved against launch cwd
 * alone in launchContext; host-relative explorer paths must stay under folder.
 */
export function resolveToAbsolutePath(raw: string, ...bases: string[]): string {
  const trimmed = String(raw || "").trim().replace(/^"(.*)"$/, "$1");
  if (!trimmed || containsUnresolvedPathVariable(trimmed)) return "";
  const normalized = trimmed.replace(/\//g, "\\");

  if (/^[A-Za-z]:[\\/]/.test(normalized) || normalized.startsWith("\\\\"))
    return canonicalizeAbsolutePath(normalized);
  if (/^[A-Za-z]:$/.test(normalized))
    return canonicalizeAbsolutePath(`${normalized}\\`);

  for (const baseRaw of bases) {
    const base = normalizePath(baseRaw);
    if (!base) continue;
    if (normalized.startsWith("\\")) {
      const drive = /^[A-Za-z]:/.exec(base)?.[0] ?? "";
      if (drive) return canonicalizeAbsolutePath(drive + normalized);
      continue;
    }
    const candidate = canonicalizeAbsolutePath(`${base}\\${normalized}`);
    if (isAbsolutePath(candidate)) return candidate;
  }

  return normalizePath(normalized);
}

export function pathKey(p: string, bases: readonly string[] = []): string {
  const resolved = bases.length ? resolveToAbsolutePath(p, ...bases) : p;
  return canonicalizeAbsolutePath(resolved).toLowerCase();
}

export function pathsEqual(a: string, b: string, bases: readonly string[] = []): boolean {
  const ka = pathKey(a, bases);
  const kb = pathKey(b, bases);
  return ka.length > 0 && ka === kb;
}

/** Keep first occurrence; compare via canonical absolute path key. */
export function dedupePaths(paths: readonly string[], bases: readonly string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of paths) {
    const p = resolveToAbsolutePath(raw, ...bases);
    if (!p) continue;
    const key = canonicalizeAbsolutePath(p).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Resolve then dedupe a host/context path list (filmstrip ingress). */
export function resolveContextPathList(
  paths: readonly string[],
  bases: readonly string[] = [],
): string[] {
  return dedupePaths(paths, bases);
}
