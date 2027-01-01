import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";

import {
  searchChatArtifacts,
  searchChatSessions,
  type ArtifactSearchHit,
  type ChatSearchHit,
} from "@pm/shared/chat/chatSessionsBackend";
import { CHAT_SEARCH_OPEN_EVENT, type ChatSearchOpenDetail } from "./chatSearchEvents";
import { t } from "./i18n.js";
import { usePmChatStore } from "./pmChatStore";
import { IconChatBubble, IconFile } from "./svgIcons";

const SEARCH_TABS = ["all", "chats", "artifacts"] as const;
type SearchTab = (typeof SEARCH_TABS)[number];

type OverlayHit =
  | { kind: "chat"; hit: ChatSearchHit }
  | { kind: "artifact"; hit: ArtifactSearchHit };

function tabLabel(tab: SearchTab): string {
  if (tab === "all") return t("chatSearchTabAll");
  if (tab === "chats") return t("chatSearchTabChats");
  return t("chatSearchTabArtifacts");
}

function formatHitDate(ms: number): string {
  if (!ms) return "";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startThat = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  if (startThat === startToday) return t("chatSearchToday");
  if (startThat === startToday - dayMs) return t("chatSearchYesterday");
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function MarkedSnippet({
  snippet,
  markStart,
  markLength,
  query,
}: {
  snippet: string;
  markStart: number;
  markLength: number;
  query: string;
}) {
  const needle = query.trim();
  let start = markStart;
  let length = markLength;
  if (needle && (length <= 0 || snippet.slice(start, start + length).toLowerCase() !== needle.toLowerCase())) {
    const found = snippet.toLowerCase().indexOf(needle.toLowerCase());
    if (found >= 0) {
      start = found;
      length = needle.length;
    } else {
      length = 0;
    }
  }
  if (!snippet) return null;
  if (length <= 0) return <span>{snippet}</span>;
  return (
    <span>
      {snippet.slice(0, start)}
      <mark className="bg-transparent font-medium text-slate-950 dark:text-slate-50">{snippet.slice(start, start + length)}</mark>
      {snippet.slice(start + length)}
    </span>
  );
}

export function ChatSearchOverlay() {
  const navigate = useNavigate();
  const openPathInternal = usePmChatStore((s) => s.openPathInternal);
  const inputId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<SearchTab>("chats");
  const [hits, setHits] = useState<OverlayHit[]>([]);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const searchSeq = useRef(0);

  const close = useCallback(() => {
    setOpen(false);
    setBusy(false);
  }, []);

  const openWith = useCallback((nextQuery?: string) => {
    setOpen(true);
    setTab("chats");
    if (typeof nextQuery === "string") setQuery(nextQuery);
    queueMicrotask(() => inputRef.current?.focus());
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<ChatSearchOpenDetail>).detail;
      openWith(detail?.query);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openWith();
      }
    };
    window.addEventListener(CHAT_SEARCH_OPEN_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(CHAT_SEARCH_OPEN_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, [openWith]);

  const chatsLive = tab === "chats" || tab === "all";
  const artifactsLive = tab === "artifacts" || tab === "all";

  useEffect(() => {
    if (!open) return;
    const needle = query.trim();
    if (!needle || (!chatsLive && !artifactsLive)) {
      setHits([]);
      setBusy(false);
      setError("");
      return;
    }
    const seq = ++searchSeq.current;
    setBusy(true);
    setError("");
    const timer = window.setTimeout(() => {
      const chatsPromise = chatsLive ? searchChatSessions(needle) : Promise.resolve([] as ChatSearchHit[]);
      const artifactsPromise = artifactsLive ? searchChatArtifacts(needle) : Promise.resolve([] as ArtifactSearchHit[]);
      void Promise.all([chatsPromise, artifactsPromise])
        .then(([chatRows, artifactRows]) => {
          if (seq !== searchSeq.current) return;
          const next: OverlayHit[] = [
            ...chatRows.map((hit) => ({ kind: "chat" as const, hit })),
            ...artifactRows.map((hit) => ({ kind: "artifact" as const, hit })),
          ];
          setHits(next);
          setSelected(0);
        })
        .catch((err: unknown) => {
          if (seq !== searchSeq.current) return;
          setHits([]);
          setError(err instanceof Error ? err.message : t("chatSearchFailed"));
        })
        .finally(() => {
          if (seq === searchSeq.current) setBusy(false);
        });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [artifactsLive, chatsLive, open, query, tab]);

  const statusText = useMemo(() => {
    if (!open) return "";
    if (!query.trim()) {
      if (tab === "artifacts") return t("chatSearchArtifactHint");
      if (tab === "all") return t("chatSearchAllHint");
      return t("chatSearchHint");
    }
    if (busy) return tab === "artifacts" ? t("chatSearchArtifactBusy") : t("chatSearchBusy");
    if (error) return error;
    if (hits.length === 0) {
      if (tab === "artifacts") return t("chatSearchArtifactEmpty");
      if (tab === "all") return t("chatSearchAllEmpty");
      return t("chatSearchEmpty");
    }
    if (tab === "artifacts") return t("chatSearchArtifactCount", { n: hits.length });
    if (tab === "all") return t("chatSearchAllCount", { n: hits.length });
    return t("chatSearchCount", { n: hits.length });
  }, [busy, error, hits.length, open, query, tab]);

  const activate = useCallback((row: OverlayHit) => {
    close();
    if (row.kind === "artifact") {
      openPathInternal(row.hit.path);
      return;
    }
    void navigate({ to: "/chat/$sessionId", params: { sessionId: row.hit.id } });
  }, [close, navigate, openPathInternal]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-start justify-center bg-slate-950/35 px-3 py-10 dark:bg-black/55" role="presentation">
      <button type="button" className="absolute inset-0 cursor-default" aria-label={t("chatSearchClose")} onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={inputId}
        className="relative z-[1] flex max-h-[min(40rem,calc(100dvh-4rem))] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[var(--pm-chat-shell,#f5f4f3)] shadow-xl shadow-slate-950/20 dark:border-slate-700 dark:bg-[var(--pm-chat-shell,#232323)] dark:shadow-black/45"
      >
        <header className="shrink-0 border-b border-slate-200 dark:border-slate-700">
          <div className="flex h-16 items-center gap-3 px-5">
            <input
              ref={inputRef}
              id={inputId}
              role="combobox"
              aria-autocomplete="list"
              aria-controls={listId}
              aria-expanded="true"
              aria-label={t("chatSearchAria")}
              autoComplete="off"
              spellCheck={false}
              placeholder={t("chatSearchPlaceholder")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  close();
                  return;
                }
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setSelected((index) => Math.min(hits.length - 1, index + 1));
                  return;
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setSelected((index) => Math.max(0, index - 1));
                  return;
                }
                if (event.key === "Enter" && hits[selected]) {
                  event.preventDefault();
                  activate(hits[selected]);
                }
              }}
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-base leading-6 tracking-tight text-slate-900 outline-none placeholder:text-slate-500 dark:text-slate-50 dark:placeholder:text-slate-400"
            />
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-200/70 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700/70"
              disabled={!query}
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              {t("chatSearchClear")}
            </button>
            <span aria-hidden="true" className="h-5 w-px bg-slate-300 dark:bg-slate-600" />
            <button
              type="button"
              className="flex size-9 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700/70"
              aria-label={t("chatSearchClose")}
              onClick={close}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div role="tablist" aria-label={t("chatSearchTabsAria")} className="flex min-w-0 items-center gap-1 overflow-x-auto px-4 pb-3">
            {SEARCH_TABS.map((item) => {
              const selectedTab = tab === item;
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={selectedTab}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm leading-5 ${
                    selectedTab
                      ? "bg-slate-900/8 font-medium text-slate-950 dark:bg-white/10 dark:text-slate-50"
                      : "text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700/70"
                  }`}
                  onClick={() => setTab(item)}
                >
                  {tabLabel(item)}
                </button>
              );
            })}
          </div>
        </header>
        <div id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto py-2">
          {hits.length > 0 ? (
            <ul className="m-0 flex list-none flex-col p-0">
              {hits.map((row, index) => {
                const active = index === selected;
                const title = row.kind === "chat" ? row.hit.title : row.hit.label;
                const snippet = row.hit.snippet;
                const markStart = row.hit.markStart;
                const markLength = row.hit.markLength;
                const updatedAt = row.hit.updatedAt;
                const key = row.kind === "chat" ? `chat:${row.hit.id}` : `artifact:${row.hit.path}`;
                return (
                  <li key={key}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`mx-3 flex min-h-16 w-[calc(100%-1.5rem)] items-center gap-3 rounded-xl px-3 py-3 text-left ${
                        active ? "bg-slate-900/8 dark:bg-white/10" : "hover:bg-slate-200/60 dark:hover:bg-slate-700/50"
                      }`}
                      onMouseEnter={() => setSelected(index)}
                      onClick={() => activate(row)}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center text-slate-500 dark:text-slate-400">
                        {row.kind === "chat" ? <IconChatBubble /> : <IconFile />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-sm leading-5 text-slate-950 dark:text-slate-50">{title}</span>
                        <span className="line-clamp-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
                          <MarkedSnippet snippet={snippet} markStart={markStart} markLength={markLength} query={query} />
                        </span>
                      </span>
                      <span className="ms-3 min-w-16 shrink-0 text-end text-xs whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {formatHitDate(updatedAt)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">{statusText}</p>
          )}
        </div>
        <div role="status" aria-live="polite" className="sr-only">{statusText}</div>
      </div>
    </div>,
    document.body,
  );
}
