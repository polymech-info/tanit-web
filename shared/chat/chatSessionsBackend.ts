import { callProviderRpc, hasWebProviderHost } from "./hostBridge";
import {
  deleteSessionLocal,
  generateSessionTitleFromEntries,
  listSessionsMetaLocal,
  loadSessionFullLocal,
  parseStoredSessionObject,
  saveSessionFullLocal,
  type ChatSessionMeta,
  type StoredChatEntry,
  type StoredChatSession,
} from "./chatSessionStorage";
import {
  parseChatSearchHits,
  searchStoredChatSessions,
  type ChatSearchHit,
} from "./chatSessionSearch";
import {
  collectSessionArtifactCandidates,
  parseArtifactSearchHits,
  searchArtifactCandidates,
  type ArtifactCandidate,
  type ArtifactSearchHit,
} from "./artifactSearch";

const LOG_SESS = "[pm-chat:sessions]";
const CHANGED = "pm-chat-sessions-changed";
const SESSION_META_CACHE_TTL_MS = 1500;
/** Keep a successful full load long enough to survive HomePage → lazy composer. */
const SESSION_FULL_CACHE_TTL_MS = 30_000;

/** Transient roles dropped before persist (worker promise gone after reload). */
const SKIP_PERSIST_ROLES = new Set(["ask", "consent"]);

let s_metaInflight: Promise<ChatSessionMeta[]> | null = null;
let s_metaCachedAt = 0;
let s_metaCache: ChatSessionMeta[] = [];

const s_fullInflight = new Map<string, Promise<StoredChatSession | null>>();
const s_fullCachedAt = new Map<string, number>();
const s_fullCache = new Map<string, StoredChatSession | null>();

function nowMs(): number {
  return Date.now();
}

function clearSessionCaches(): void {
  s_metaInflight = null;
  s_metaCachedAt = 0;
  s_metaCache = [];
  s_fullInflight.clear();
  s_fullCachedAt.clear();
  s_fullCache.clear();
}

export type ChatSessionSnapshotEntry = {
  id: number;
  role: string;
  text: string;
  ts?: number;
  seqId?: number;
  assistantKind?: string;
  folderHint?: string;
  contextPaths?: string[];
  resultPaths?: string[];
  llmUsage?: Record<string, unknown>;
  agentJsonText?: string;
};

export function notifyChatSessionsChanged(): void {
  clearSessionCaches();
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CHANGED));
}

export function subscribeChatSessionsChanged(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}

function normalizeMetaList(data: unknown): ChatSessionMeta[] {
  if (!data || typeof data !== "object") return [];
  const sessions = (data as { sessions?: unknown }).sessions;
  if (!Array.isArray(sessions)) return [];
  const out: ChatSessionMeta[] = [];
  for (const row of sessions) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id) continue;
    out.push({
      id: o.id,
      title: typeof o.title === "string" ? o.title : "Chat",
      createdAt: Number(o.createdAt) || 0,
      updatedAt: Number(o.updatedAt) || 0,
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

function parseStoredSession(data: unknown): StoredChatSession | null {
  if (!data || typeof data !== "object") return null;
  return parseStoredSessionObject(data as Record<string, unknown>);
}

function sessionContentUnchanged(prev: StoredChatSession, next: StoredChatSession): boolean {
  if (prev.title !== next.title) return false;
  if ((prev.agentJsonText ?? "") !== (next.agentJsonText ?? "")) return false;
  if (prev.entries.length !== next.entries.length) return false;
  return JSON.stringify(prev.entries) === JSON.stringify(next.entries);
}

function snapshotEntryToStored(e: ChatSessionSnapshotEntry): StoredChatEntry {
  const row: StoredChatEntry = { id: e.id, role: e.role, text: e.text };
  if (typeof e.ts === "number" && Number.isFinite(e.ts)) row.ts = e.ts;
  if (typeof e.seqId === "number" && Number.isFinite(e.seqId)) row.seqId = e.seqId;
  if (e.assistantKind) row.assistantKind = e.assistantKind;
  if (e.folderHint?.trim()) row.folderHint = e.folderHint.trim();
  if (e.contextPaths?.length) row.contextPaths = [...e.contextPaths];
  if (e.resultPaths?.length) row.resultPaths = [...e.resultPaths];
  if (e.llmUsage && typeof e.llmUsage === "object") row.llmUsage = { ...e.llmUsage };
  if (e.agentJsonText) row.agentJsonText = e.agentJsonText;
  return row;
}

export async function listChatSessionsMeta(): Promise<ChatSessionMeta[]> {
  if (!hasWebProviderHost()) return listSessionsMetaLocal();
  const now = nowMs();
  if (now - s_metaCachedAt <= SESSION_META_CACHE_TTL_MS && s_metaCache.length > 0)
    return [...s_metaCache];
  if (s_metaInflight)
    return s_metaInflight;
  s_metaInflight = (async () => {
    const r = await callProviderRpc({ method: "listChatSessions" });
    const rows = (!r.ok || r.data == null) ? [] : normalizeMetaList(r.data);
    s_metaCache = rows;
    s_metaCachedAt = nowMs();
    return [...rows];
  })()
    .finally(() => {
      s_metaInflight = null;
    });
  return s_metaInflight;
}

export function peekChatSessionCache(id: string): StoredChatSession | null {
  const sid = String(id || "").trim();
  if (!sid) return null;
  const cachedAt = s_fullCachedAt.get(sid) ?? 0;
  if (nowMs() - cachedAt > SESSION_FULL_CACHE_TTL_MS) return null;
  return s_fullCache.get(sid) ?? null;
}

export async function loadChatSessionFull(id: string): Promise<StoredChatSession | null> {
  if (!hasWebProviderHost()) return loadSessionFullLocal(id);
  const now = nowMs();
  const cachedAt = s_fullCachedAt.get(id) ?? 0;
  if (now - cachedAt <= SESSION_FULL_CACHE_TTL_MS && s_fullCache.has(id))
    return s_fullCache.get(id) ?? null;
  const inflight = s_fullInflight.get(id);
  if (inflight)
    return inflight;
  const req = (async () => {
    const r = await callProviderRpc({ method: "loadChatSession", id });
    if (!r.ok || r.data == null) {
      // Do not cache misses — first-paint RPC often races the host listener.
      return null;
    }
    const inner = (r.data as { session?: unknown }).session ?? r.data;
    const parsed = parseStoredSession(inner);
    if (parsed) {
      s_fullCache.set(id, parsed);
      s_fullCachedAt.set(id, nowMs());
    }
    return parsed;
  })()
    .finally(() => {
      s_fullInflight.delete(id);
    });
  s_fullInflight.set(id, req);
  return req;
}

export async function persistChatSessionSnapshot(
  id: string,
  entries: ChatSessionSnapshotEntry[],
  extras?: { agentJsonText?: string | null },
): Promise<void> {
  const persistable = entries.filter((e) => !SKIP_PERSIST_ROLES.has(e.role));
  if (persistable.length === 0) return;
  const prev = await loadChatSessionFull(id);
  const now = Date.now();
  const storedEntries = persistable.map(snapshotEntryToStored);
  // Usage is a turn-level aggregate. Keep one canonical copy on the assistant
  // entry; both transcript surfaces already resolve it across the turn pair.
  for (let i = 0; i < storedEntries.length; i += 1) {
    const user = storedEntries[i];
    if (user.role !== "user" || !user.llmUsage) continue;
    for (let j = i + 1; j < storedEntries.length && storedEntries[j].role !== "user"; j += 1) {
      const assistant = storedEntries[j];
      if (assistant.role !== "assistant" || !assistant.llmUsage) continue;
      if (JSON.stringify(user.llmUsage) === JSON.stringify(assistant.llmUsage))
        delete user.llmUsage;
      break;
    }
  }
  const session: StoredChatSession = {
    id,
    title: generateSessionTitleFromEntries(persistable),
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    entries: storedEntries,
  };
  const agentJsonText = extras?.agentJsonText ?? prev?.agentJsonText;
  // Normal agent turns already attach the log to their user entry so the
  // per-turn Log/Memory panes can restore it. Keep the legacy top-level field
  // only when no entry owns a log; otherwise it duplicates the latest run.
  if (agentJsonText && !session.entries.some((entry) => Boolean(entry.agentJsonText)))
    session.agentJsonText = agentJsonText;
  if (prev && sessionContentUnchanged(prev, session)) return;
  if (!hasWebProviderHost()) {
    saveSessionFullLocal(session);
    notifyChatSessionsChanged();
    return;
  }
  const r = await callProviderRpc({ method: "saveChatSession", session });
  if (r.ok) notifyChatSessionsChanged();
  else if (typeof console !== "undefined" && console.warn) console.warn(LOG_SESS, "saveChatSession failed", r.error);
}

async function searchChatSessionsLocal(query: string, limit: number): Promise<ChatSearchHit[]> {
  const metas = hasWebProviderHost() ? await listChatSessionsMeta() : listSessionsMetaLocal();
  const sessions: StoredChatSession[] = [];
  for (const meta of metas) {
    const session = hasWebProviderHost()
      ? await loadChatSessionFull(meta.id)
      : loadSessionFullLocal(meta.id);
    if (session) sessions.push(session);
  }
  return searchStoredChatSessions(sessions, query, limit);
}

export async function searchChatSessions(query: string, limit = 40): Promise<ChatSearchHit[]> {
  const needle = query.trim();
  if (!needle) return [];
  if (!hasWebProviderHost())
    return searchChatSessionsLocal(needle, limit);
  const r = await callProviderRpc({ method: "searchChatSessions", query: needle, limit });
  if (r.ok && r.data != null)
    return parseChatSearchHits(r.data);
  return searchChatSessionsLocal(needle, limit);
}

async function loadSessionsForArtifactFallback(): Promise<StoredChatSession[]> {
  const metas = hasWebProviderHost() ? await listChatSessionsMeta() : listSessionsMetaLocal();
  const sessions: StoredChatSession[] = [];
  for (const meta of metas) {
    const session = hasWebProviderHost()
      ? await loadChatSessionFull(meta.id)
      : loadSessionFullLocal(meta.id);
    if (session) sessions.push(session);
  }
  return sessions;
}

async function loadXbloxArtifactCandidates(): Promise<ArtifactCandidate[]> {
  if (!hasWebProviderHost()) return [];
  const r = await callProviderRpc<{ items?: Array<Record<string, unknown>> }>({
    method: "xbloxArtifactsGet",
    limit: 0,
  });
  if (!r.ok || !r.data || !Array.isArray(r.data.items)) return [];
  const out: ArtifactCandidate[] = [];
  for (const item of r.data.items) {
    const path = String(item.path || "").trim();
    if (!path) continue;
    out.push({
      path,
      label: String(item.label || "").trim(),
      source: String(item.source || item.cli || item.src || "xblox").trim() || "xblox",
      updatedAt: Number(item.ts) || 0,
    });
  }
  return out;
}

async function searchChatArtifactsLocal(query: string, limit: number): Promise<ArtifactSearchHit[]> {
  const [sessions, xblox] = await Promise.all([
    loadSessionsForArtifactFallback(),
    loadXbloxArtifactCandidates(),
  ]);
  const candidates = [...xblox];
  for (const session of sessions)
    candidates.push(...collectSessionArtifactCandidates(session));
  return searchArtifactCandidates(candidates, query, limit);
}

export async function searchChatArtifacts(query: string, limit = 40): Promise<ArtifactSearchHit[]> {
  const needle = query.trim();
  if (!needle) return [];
  if (!hasWebProviderHost())
    return searchChatArtifactsLocal(needle, limit);
  const r = await callProviderRpc({ method: "searchChatArtifacts", query: needle, limit });
  if (r.ok && r.data != null)
    return parseArtifactSearchHits(r.data);
  return searchChatArtifactsLocal(needle, limit);
}

export async function deleteChatSession(id: string): Promise<void> {
  if (!hasWebProviderHost()) {
    deleteSessionLocal(id);
    notifyChatSessionsChanged();
    return;
  }
  const r = await callProviderRpc({ method: "deleteChatSession", id });
  if (r.ok) notifyChatSessionsChanged();
}

export type { ChatSessionMeta, StoredChatEntry, StoredChatSession };
export type { ChatSearchHit };
export type { ArtifactSearchHit };
