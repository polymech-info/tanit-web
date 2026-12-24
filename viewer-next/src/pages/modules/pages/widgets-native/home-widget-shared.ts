// Shared data layer for home page widgets.
// MRU lists come from native Explorer history (homeRecentPathsGet).
// Chat sessions are optional and only used by the past-sessions widget.

import { useCallback, useEffect, useState } from "react";
import {
  deleteChatSession,
  listChatSessionsMeta,
  loadChatSessionFull,
} from "@pm/shared/chat/chatSessionsBackend";
import type { ChatSessionMeta, StoredChatSession } from "@pm/shared/chat/chatSessionStorage";
import { hasWebProviderHost, postHost } from "@pm/shared/chat/hostBridge";
import { rewriteLocalPath } from "@pm/shared/chat/pathRewrite";
import type { ProviderRpcCaller } from "@pm/shared/web/hostBridge";

import { isChatWebEnabled } from "@/bridge/appFeatures";

export type MruPath = { path: string; label: string; kind: "folder" | "file"; updatedAt: number };
export type SessionArtifacts = { files: string[] };

export type XbloxArtifactRow = {
  path: string;
  label: string;
  pathKind?: string;
  op?: string;
  block?: string;
  ts?: number;
  src?: string;
  cli?: string;
  source?: string;
  stem?: string;
};

export type HomeXbloxArtifactsData = {
  loading: boolean;
  artifacts: XbloxArtifactRow[];
  refresh: () => void;
};

export type HomeMruData = {
  loading: boolean;
  mruFolders: MruPath[];
  mruFiles: MruPath[];
  refresh: () => void;
};

export type HomeSessionData = {
  loading: boolean;
  sessions: ChatSessionMeta[];
  sessionArtifacts: Record<string, SessionArtifacts>;
  refresh: () => void;
  removeSession: (id: string) => Promise<void>;
};

type HostRecentPathsReply = {
  folders?: string[];
  files?: string[];
};

type HostXbloxArtifactsReply = {
  version?: number;
  items?: Array<{
    path?: string;
    pathKind?: string;
    op?: string;
    block?: string;
    ts?: number;
    src?: string;
    label?: string;
    cli?: string;
    source?: string;
    stem?: string;
  }>;
};

// ── Path helpers ──────────────────────────────────────────────────────────────

export function basename(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  return clean.split(/[\\/]/).pop() || clean;
}

export function parentFolder(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  const i = Math.max(clean.lastIndexOf("\\"), clean.lastIndexOf("/"));
  return i > 0 ? clean.slice(0, i) : clean;
}

export function thumbSrc(path: string): string {
  if (/^(https?:|data:)/i.test(path)) return path;
  if (path.startsWith("/")) return path;
  return rewriteLocalPath(path);
}

export function isLikelyImagePath(path: string): boolean {
  return /\.(jpe?g|png|gif|webp|avif|svg|bmp|heic|heif)(\?.*)?$/i.test(basename(path));
}

function hostRpc(): ProviderRpcCaller {
  if (typeof window !== "undefined" && window.pm?.host?.rpc) return window.pm.host.rpc;
  return async () => ({ ok: false, error: "no WebView host" });
}

function pathsToMru(paths: string[] | undefined, kind: MruPath["kind"], limit: number): MruPath[] {
  const now = Date.now();
  const out: MruPath[] = [];
  for (const [index, raw] of (paths ?? []).entries()) {
    const path = String(raw || "").trim();
    if (!path) continue;
    out.push({
      kind,
      path,
      label: basename(path),
      updatedAt: now - index,
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function fetchHostRecentPaths(limit: number): Promise<{ folders: MruPath[]; files: MruPath[] }> {
  if (!hasWebProviderHost()) return { folders: [], files: [] };
  const reply = await hostRpc()<HostRecentPathsReply>({ method: "homeRecentPathsGet" });
  if (!reply.ok) return { folders: [], files: [] };
  return {
    folders: pathsToMru(reply.data?.folders, "folder", limit),
    files: pathsToMru(reply.data?.files, "file", limit),
  };
}

async function fetchHostXbloxArtifacts(limit: number): Promise<XbloxArtifactRow[]> {
  if (!hasWebProviderHost()) return [];
  const reply = await hostRpc()<HostXbloxArtifactsReply>({
    method: "xbloxArtifactsGet",
    limit,
  });
  if (!reply.ok) return [];
  const out: XbloxArtifactRow[] = [];
  for (const item of reply.data?.items ?? []) {
    const path = String(item.path || "").trim();
    if (!path) continue;
    out.push({
      path,
      label: String(item.label || "").trim() || basename(path),
      pathKind: item.pathKind,
      op: item.op,
      block: item.block,
      ts: typeof item.ts === "number" ? item.ts : undefined,
      src: item.src,
      cli: item.cli,
      source: item.source,
      stem: item.stem,
    });
    if (out.length >= limit) break;
  }
  return out;
}

function dedupeMru(paths: MruPath[], limit: number): MruPath[] {
  const seen = new Set<string>();
  const out: MruPath[] = [];
  for (const row of paths.sort((a, b) => b.updatedAt - a.updatedAt)) {
    const key = `${row.kind}:${row.path.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}

export function collectMruFromSessions(sessions: StoredChatSession[]): {
  folders: MruPath[];
  files: MruPath[];
} {
  const folders: MruPath[] = [];
  const files: MruPath[] = [];
  for (const session of sessions) {
    for (const entry of session.entries) {
      const updatedAt = entry.ts || session.updatedAt || Date.now();
      if (entry.folderHint?.trim()) {
        const path = entry.folderHint.trim();
        folders.push({ kind: "folder", path, label: basename(path), updatedAt });
      }
      for (const path of [...(entry.contextPaths || []), ...(entry.resultPaths || [])]) {
        const p = path.trim();
        if (!p) continue;
        files.push({ kind: "file", path: p, label: basename(p), updatedAt });
        const folder = parentFolder(p);
        if (folder && folder !== p)
          folders.push({ kind: "folder", path: folder, label: basename(folder), updatedAt });
      }
    }
  }
  return {
    folders: dedupeMru(folders, 12),
    files: dedupeMru(files, 12),
  };
}

export function collectSessionArtifacts(session: StoredChatSession): SessionArtifacts {
  const seen = new Set<string>();
  const files: string[] = [];
  const push = (path: string | undefined) => {
    const p = String(path || "").trim();
    if (!p) return;
    const key = p.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    files.push(p);
  };
  for (const entry of session.entries) {
    if (entry.role === "file" || entry.role === "image") push(entry.text);
    for (const path of entry.resultPaths || []) push(path);
  }
  return { files };
}

export function formatSessionDate(ts: number): string {
  if (!ts) return "now";
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.min(3, Math.floor(hours / 24));
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// ── Host actions ──────────────────────────────────────────────────────────────

export function postPathCommand(kind: string, path: string): void {
  if (hasWebProviderHost()) postHost({ kind, path });
}

export function openChatSession(sessionId: string): void {
  if (hasWebProviderHost()) postHost({ kind: "openChatSession", sessionId });
}

// ── Data hooks ────────────────────────────────────────────────────────────────

export function useHomeXbloxArtifactsData(maxItems = 12): HomeXbloxArtifactsData {
  const [loading, setLoading] = useState(true);
  const [artifacts, setArtifacts] = useState<XbloxArtifactRow[]>([]);

  const refresh = useCallback(() => {
    setLoading(true);
    void fetchHostXbloxArtifacts(maxItems)
      .then(setArtifacts)
      .finally(() => setLoading(false));
  }, [maxItems]);

  useEffect(() => { refresh(); }, [refresh]);

  return { loading, artifacts, refresh };
}

export function useHomeMruData(maxItems = 12): HomeMruData {
  const [loading, setLoading] = useState(true);
  const [mruFolders, setMruFolders] = useState<MruPath[]>([]);
  const [mruFiles, setMruFiles] = useState<MruPath[]>([]);

  const refresh = useCallback(() => {
    setLoading(true);
    void fetchHostRecentPaths(maxItems)
      .then(({ folders, files }) => {
        setMruFolders(folders);
        setMruFiles(files);
      })
      .finally(() => setLoading(false));
  }, [maxItems]);

  useEffect(() => { refresh(); }, [refresh]);

  return { loading, mruFolders, mruFiles, refresh };
}

export function useHomeSessionData(sessionLimit = 12): HomeSessionData {
  const [loading, setLoading] = useState(isChatWebEnabled());
  const [sessions, setSessions] = useState<ChatSessionMeta[]>([]);
  const [sessionArtifacts, setSessionArtifacts] = useState<Record<string, SessionArtifacts>>({});

  const refresh = useCallback(() => {
    if (!isChatWebEnabled()) {
      setSessions([]);
      setSessionArtifacts({});
      setLoading(false);
      return;
    }
    setLoading(true);
    void listChatSessionsMeta()
      .then(async (rows) => {
        const visible = rows.slice(0, sessionLimit);
        setSessions(visible);
        const loaded = await Promise.all(
          visible.map((r) => loadChatSessionFull(r.id)),
        );
        const full = loaded.filter((r): r is StoredChatSession => !!r);
        setSessionArtifacts(
          Object.fromEntries(full.map((s) => [s.id, collectSessionArtifacts(s)])),
        );
      })
      .finally(() => setLoading(false));
  }, [sessionLimit]);

  useEffect(() => { refresh(); }, [refresh]);

  const removeSession = useCallback(async (id: string) => {
    if (!isChatWebEnabled()) return;
    await deleteChatSession(id);
    setSessions((rows) => rows.filter((r) => r.id !== id));
    setSessionArtifacts((prev) => { const next = { ...prev }; delete next[id]; return next; });
    refresh();
  }, [refresh]);

  return { loading, sessions, sessionArtifacts, refresh, removeSession };
}
