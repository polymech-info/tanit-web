import { useEffect, useState, useSyncExternalStore } from "react";

import { callProviderRpc, hasWebProviderHost } from "./hostBridge";
import { getChromeHostLink, isChromeChatHost, subscribeChromeHostLink } from "./chatHost";
import { RECENT_PER_INNER_GROUP, type ChatCommandRow, type RecentPathRow } from "./chatTypeaheadActions";
import { usePmChatStore } from "./pmChatStore";

function basename(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  return clean.split(/[\\/]/).pop() || clean;
}

/** Shared `@` catalog: chat commands + recent files / xblox outputs. */
export function useChatAtCatalog(active: boolean, recentLimit = RECENT_PER_INNER_GROUP) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  const chatCommandsRev = usePmChatStore((s) => s.chatCommandsRev);
  const chromeLink = useSyncExternalStore(subscribeChromeHostLink, getChromeHostLink, () => "disconnected" as const);
  const hostReady = !isChromeChatHost() || chromeLink === "connected";
  const [commands, setCommands] = useState<ChatCommandRow[]>([]);
  const [recentFiles, setRecentFiles] = useState<RecentPathRow[]>([]);
  const [recentOutputs, setRecentOutputs] = useState<RecentPathRow[]>([]);

  useEffect(() => {
    if (!active || !hasWebProviderHost() || !hostReady) return;
    let cancelled = false;
    void callProviderRpc<{ commands?: ChatCommandRow[] }>({
      method: "chatCommandsList",
    }).then((res) => {
      if (cancelled) return;
      if (!res.ok || !res.data) {
        console.warn("[chat-catalog] chatCommandsList failed", res.error || res);
        setCommands([]);
        return;
      }
      const rows = Array.isArray(res.data.commands) ? res.data.commands : [];
      setCommands(rows.filter((row) => String(row?.id || "").trim()));
    }).catch((err) => {
      console.warn("[chat-catalog] chatCommandsList error", err);
      if (!cancelled) setCommands([]);
    });

    void Promise.all([
      callProviderRpc<{ files?: string[] }>({ method: "homeRecentPathsGet" }),
      callProviderRpc<{ items?: Array<{ path?: string; label?: string; block?: string; src?: string; source?: string }> }>({
        method: "xbloxArtifactsGet",
        limit: recentLimit,
      }),
    ]).then(([mru, xb]) => {
      if (cancelled) return;
      const files: RecentPathRow[] = [];
      for (const raw of mru.ok && Array.isArray(mru.data?.files) ? mru.data.files : []) {
        const path = String(raw || "").trim();
        if (!path) continue;
        files.push({ path, label: basename(path), description: path });
      }
      if (!mru.ok) console.warn("[chat-catalog] homeRecentPathsGet failed", mru.error || mru);
      const outputs: RecentPathRow[] = [];
      for (const item of xb.ok && Array.isArray(xb.data?.items) ? xb.data.items : []) {
        const path = String(item?.path || "").trim();
        if (!path) continue;
        const hint = String(item.block || item.src || item.source || "").trim();
        outputs.push({
          path,
          label: String(item.label || "").trim() || basename(path),
          description: hint || path,
        });
      }
      if (!xb.ok) console.warn("[chat-catalog] xbloxArtifactsGet failed", xb.error || xb);
      setRecentFiles(files);
      setRecentOutputs(outputs);
    }).catch((err) => {
      console.warn("[chat-catalog] recent lists error", err);
      if (!cancelled) {
        setRecentFiles([]);
        setRecentOutputs([]);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [active, hostReady, i18nRev, chatCommandsRev, recentLimit]);

  return { commands, recentFiles, recentOutputs };
}
