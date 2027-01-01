import type { StoredChatSession } from "./chatSessionStorage";

export type ChatSearchHit = {
  id: string;
  title: string;
  snippet: string;
  source: string;
  updatedAt: number;
  markStart: number;
  markLength: number;
};

const SNIPPET_BEFORE = 28;
const SNIPPET_AFTER = 88;

function collapseWs(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function findCi(hay: string, needle: string): number {
  if (!needle) return -1;
  return hay.toLowerCase().indexOf(needle.toLowerCase());
}

export function makeChatSearchSnippet(hay: string, query: string): {
  snippet: string;
  markStart: number;
  markLength: number;
} {
  const needle = query.trim();
  const pos = findCi(hay, needle);
  if (pos < 0) {
    return { snippet: collapseWs(hay.slice(0, SNIPPET_BEFORE + SNIPPET_AFTER)), markStart: 0, markLength: 0 };
  }
  const start = Math.max(0, pos - SNIPPET_BEFORE);
  const end = Math.min(hay.length, pos + needle.length + SNIPPET_AFTER);
  let window = hay.slice(start, end);
  if (start > 0) window = `…${window}`;
  if (end < hay.length) window = `${window}…`;
  const snippet = collapseWs(window);
  const markStart = findCi(snippet, needle);
  return {
    snippet,
    markStart: markStart < 0 ? 0 : markStart,
    markLength: markStart < 0 ? 0 : needle.length,
  };
}

function sessionCorpus(session: StoredChatSession): { title: string; transcript: string } {
  const parts: string[] = [];
  if (session.agentJsonText) parts.push(session.agentJsonText);
  for (const entry of session.entries) {
    if (entry.text) parts.push(entry.text);
    if (entry.agentJsonText) parts.push(entry.agentJsonText);
    if (entry.resultPaths?.length) parts.push(entry.resultPaths.join("\n"));
    if (entry.contextPaths?.length) parts.push(entry.contextPaths.join("\n"));
    if (entry.folderHint) parts.push(entry.folderHint);
  }
  return { title: session.title || "", transcript: parts.join("\n") };
}

export function searchStoredChatSessions(
  sessions: StoredChatSession[],
  query: string,
  limit = 40,
): ChatSearchHit[] {
  const needle = query.trim();
  if (!needle) return [];
  const hits: ChatSearchHit[] = [];
  for (const session of sessions) {
    const { title, transcript } = sessionCorpus(session);
    const titleHit = findCi(title, needle) >= 0;
    const bodyHit = findCi(transcript, needle) >= 0;
    if (!titleHit && !bodyHit) continue;
    const source = titleHit ? "title" : "transcript";
    const marked = makeChatSearchSnippet(titleHit ? title : transcript, needle);
    hits.push({
      id: session.id,
      title: session.title || "Chat",
      snippet: marked.snippet,
      source,
      updatedAt: session.updatedAt || 0,
      markStart: marked.markStart,
      markLength: marked.markLength,
    });
  }
  hits.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  return hits.slice(0, Math.max(1, limit));
}

export function parseChatSearchHits(data: unknown): ChatSearchHit[] {
  if (!data || typeof data !== "object") return [];
  const rows = (data as { hits?: unknown }).hits;
  if (!Array.isArray(rows)) return [];
  const out: ChatSearchHit[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id) continue;
    out.push({
      id: o.id,
      title: typeof o.title === "string" && o.title ? o.title : "Chat",
      snippet: typeof o.snippet === "string" ? o.snippet : "",
      source: typeof o.source === "string" ? o.source : "transcript",
      updatedAt: Number(o.updatedAt) || 0,
      markStart: Number(o.markStart) || 0,
      markLength: Number(o.markLength) || 0,
    });
  }
  return out;
}
