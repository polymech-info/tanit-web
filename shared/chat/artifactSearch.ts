import type { StoredChatSession } from "./chatSessionStorage";

export type ArtifactSearchHit = {
  path: string;
  label: string;
  snippet: string;
  source: string;
  sessionId: string;
  sessionTitle: string;
  updatedAt: number;
  markStart: number;
  markLength: number;
};

export type ArtifactCandidate = {
  path: string;
  label?: string;
  source?: string;
  sessionId?: string;
  sessionTitle?: string;
  updatedAt?: number;
};

const SNIPPET_BEFORE = 28;
const SNIPPET_AFTER = 88;

function findCi(hay: string, needle: string): number {
  if (!needle) return -1;
  return hay.toLowerCase().indexOf(needle.toLowerCase());
}

export function artifactBasename(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  return clean.split(/[\\/]/).pop() || clean;
}

function pathKey(path: string): string {
  return path.replace(/[\\/]+$/, "").toLowerCase();
}

function makeSnippet(hay: string, query: string): {
  snippet: string;
  markStart: number;
  markLength: number;
} {
  const needle = query.trim();
  const pos = findCi(hay, needle);
  if (pos < 0) {
    return { snippet: hay.slice(0, SNIPPET_BEFORE + SNIPPET_AFTER), markStart: 0, markLength: 0 };
  }
  const start = Math.max(0, pos - SNIPPET_BEFORE);
  const end = Math.min(hay.length, pos + needle.length + SNIPPET_AFTER);
  let window = hay.slice(start, end);
  if (start > 0) window = `…${window}`;
  if (end < hay.length) window = `${window}…`;
  const markStart = findCi(window, needle);
  return {
    snippet: window,
    markStart: markStart < 0 ? 0 : markStart,
    markLength: markStart < 0 ? 0 : needle.length,
  };
}

export function collectSessionArtifactCandidates(session: StoredChatSession): ArtifactCandidate[] {
  const out: ArtifactCandidate[] = [];
  const seen = new Set<string>();
  const push = (path: string | undefined) => {
    const p = String(path || "").trim();
    if (!p) return;
    const key = pathKey(p);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      path: p,
      label: artifactBasename(p),
      source: "chat",
      sessionId: session.id,
      sessionTitle: session.title || "Chat",
      updatedAt: session.updatedAt || 0,
    });
  };
  for (const entry of session.entries) {
    if (entry.role === "file" || entry.role === "image") push(entry.text);
    for (const path of entry.resultPaths || []) push(path);
  }
  return out;
}

export function searchArtifactCandidates(
  candidates: ArtifactCandidate[],
  query: string,
  limit = 40,
): ArtifactSearchHit[] {
  const needle = query.trim();
  if (!needle) return [];
  const best = new Map<string, ArtifactSearchHit>();
  for (const row of candidates) {
    const path = String(row.path || "").trim();
    if (!path) continue;
    const label = String(row.label || "").trim() || artifactBasename(path);
    const nameHit = findCi(label, needle) >= 0 || findCi(artifactBasename(path), needle) >= 0;
    const pathHit = findCi(path, needle) >= 0;
    if (!nameHit && !pathHit) continue;
    const marked = makeSnippet(nameHit ? label : path, needle);
    const hit: ArtifactSearchHit = {
      path,
      label,
      snippet: marked.snippet,
      source: String(row.source || "").trim() || "file",
      sessionId: String(row.sessionId || ""),
      sessionTitle: String(row.sessionTitle || ""),
      updatedAt: Number(row.updatedAt) || 0,
      markStart: marked.markStart,
      markLength: marked.markLength,
    };
    const key = pathKey(path);
    const prev = best.get(key);
    if (!prev || hit.updatedAt > prev.updatedAt) best.set(key, hit);
  }
  return [...best.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt || a.path.localeCompare(b.path))
    .slice(0, Math.max(1, limit));
}

export function parseArtifactSearchHits(data: unknown): ArtifactSearchHit[] {
  if (!data || typeof data !== "object") return [];
  const rows = (data as { hits?: unknown }).hits;
  if (!Array.isArray(rows)) return [];
  const out: ArtifactSearchHit[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.path !== "string" || !o.path) continue;
    out.push({
      path: o.path,
      label: typeof o.label === "string" && o.label ? o.label : artifactBasename(o.path),
      snippet: typeof o.snippet === "string" ? o.snippet : "",
      source: typeof o.source === "string" ? o.source : "file",
      sessionId: typeof o.sessionId === "string" ? o.sessionId : "",
      sessionTitle: typeof o.sessionTitle === "string" ? o.sessionTitle : "",
      updatedAt: Number(o.updatedAt) || 0,
      markStart: Number(o.markStart) || 0,
      markLength: Number(o.markLength) || 0,
    });
  }
  return out;
}
