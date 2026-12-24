/**
 * Search hook for the chat composer.
 *
 * Wraps the real provider-RPC search bridge (same bus as SearchApp uses) so
 * the chat composer's `@`-trigger typeahead can call searchStart / searchCancel
 * / searchPage and receive streamed hit/done events.
 *
 * Events arrive via the `cweb_bus` CustomEvent that `attachWebviewMessageBridge`
 * dispatches on `window` for every `t: "cweb_bus"` host message.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  callSearchCancel,
  callSearchConfigGet,
  callSearchPage,
  callSearchStart,
  type HostSearchEvent,
} from "@pm/shared/web/hostBridge";
import {
  DEFAULT_SEARCH_DOMAINS,
  FILE_NAME_SEARCH_OPTIONS,
  parseMultilineList,
  type SearchConfigDomains,
  type SearchOptionsValue,
} from "@pm/shared/search/searchOptionsModel";
import {
  isTypeaheadOpen,
  resolveActiveExtraItems,
  resolveTypeaheadSelection,
  typeaheadRowCount,
  type SearchExtraItemsConfig,
  type SearchExtraItemsContext,
} from "@pm/shared/search/searchExtraItems";
import type { SearchExtraItem } from "@pm/shared/search/searchExtraItems";
import type { SearchHit } from "@pm/shared/search/SearchResults";
import {
  flattenScopeGroupRows,
  resolveScopedTypeaheadSelection,
} from "@pm/shared/search/typeaheadScopeGroups";
import type { ChatTypeaheadActionGroup } from "./chatTypeaheadActions";
import {
  buildChatSearchInputs,
  buildChatTypeaheadScopeGroups,
  type ChatSearchScope,
} from "./chatTypeaheadScopes";

import {
  attachHostMessageListener,
  type HostMessageHandlers,
} from "@pm/shared/web/hostBridge";
import { callProviderRpc, hasWebProviderHost } from "./hostBridge";

// ── RPC caller adapter ──────────────────────────────────────────────────────

/** Adapts the chat `callProviderRpc` to the `ProviderRpcCaller` signature expected
 *  by callSearchStart / callSearchCancel etc. */
function chatRpc<T = unknown>(request: { method: string; [key: string]: unknown }) {
  return callProviderRpc<T>(request as Parameters<typeof callProviderRpc>[0]);
}

// ── Options defaults ────────────────────────────────────────────────────────

// Chat typeahead: filename matches only — no grep, no vector, scoped to current folder.
// Keeps the overlay snappy and avoids surfacing unrelated deep-content hits.
export const CHAT_SEARCH_OPTIONS: SearchOptionsValue = {
  ...FILE_NAME_SEARCH_OPTIONS,
  query: "",
};

// ── Types ────────────────────────────────────────────────────────────────────

export type UseChatSearchConfig = {
  extraItems?: SearchExtraItemsConfig[];
  extraItemsContext?: SearchExtraItemsContext | null;
  /** Current workspace root or open folder — used as search input when no explicit inputsText. */
  currentFolder?: string;
  /** Explicit search roots (current folder + bookmarks). */
  searchScopes?: ChatSearchScope[];
  /** MRU file rows inserted under path-matched scope groups. */
  mruExtraItems?: SearchExtraItem[];
  /** Extra items keyed by scope id — used for non-filesystem scopes (e.g. session_artifacts). */
  scopeExtraItems?: { scopeId: string; items: SearchExtraItem[] }[];
  /** Prepended action sections (Files pickers, later Video, …). */
  actionGroups?: ChatTypeaheadActionGroup[];
};

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useChatSearch(config: UseChatSearchConfig = {}) {
  const {
    extraItems,
    extraItemsContext = null,
    currentFolder = "",
    searchScopes = [],
    mruExtraItems = [],
    scopeExtraItems = [],
    actionGroups = [],
  } = config;

  const [options, setOptions] = useState<SearchOptionsValue>(CHAT_SEARCH_OPTIONS);
  const [domains, setDomains] = useState<SearchConfigDomains>(DEFAULT_SEARCH_DOMAINS);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [activeTaskId, setActiveTaskId] = useState("");
  const [totalMatches, setTotalMatches] = useState(0);

  const activeTaskIdRef = useRef("");
  const lastSearchSignatureRef = useRef("");
  const searchRequestRef = useRef(0);
  const hitsRef = useRef<SearchHit[]>([]);
  hitsRef.current = hits;

  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; }, [options]);
  const currentFolderRef = useRef(currentFolder);
  useEffect(() => { currentFolderRef.current = currentFolder; }, [currentFolder]);

  // ── Fetch domain config once ─────────────────────────────────────────────
  useEffect(() => {
    if (!hasWebProviderHost()) return;
    let cancelled = false;
    void callSearchConfigGet(chatRpc).then((cfg) => {
      if (cancelled || !cfg.ok || !cfg.data?.domains) return;
      const d = cfg.data.domains as Record<string, unknown>;
      const stringArr = (plural: string, singular: string, fallback: string[]) => {
        const val = Array.isArray(d[plural]) ? d[plural] : d[singular];
        return Array.isArray(val) ? val.filter((v): v is string => typeof v === "string") : fallback;
      };
      setDomains({
        contents: stringArr("contents", "content", DEFAULT_SEARCH_DOMAINS.contents),
        modes: stringArr("modes", "mode", DEFAULT_SEARCH_DOMAINS.modes),
        backends: stringArr("backends", "backend", DEFAULT_SEARCH_DOMAINS.backends),
        sorts: stringArr("sorts", "sort", DEFAULT_SEARCH_DOMAINS.sorts) as SearchConfigDomains["sorts"],
      });
    });
    return () => { cancelled = true; };
  }, []);

  // ── Listen for streaming search events ───────────────────────────────────
  // CWebViewSearch::emit_event posts bare JSON {"kind":"hostSearchEvent", ...} directly
  // to the web — NOT wrapped in t:"cweb_bus". Must use attachHostMessageListener's
  // onMessage path, not the cweb_bus CustomEvent.
  useEffect(() => {
    const handlers: HostMessageHandlers = {
      onMessage: (msg) => {
        if (msg.kind !== "hostSearchEvent") return;

        // C++ emits flat structure: {kind, event, taskId, hit?, matches?, ...}
        const eventName = typeof msg.event === "string" ? msg.event : "";
        const taskId = typeof msg.taskId === "string" ? msg.taskId : "";

        console.log("[chat-search] hostSearchEvent", eventName, "taskId=", taskId,
          "active=", activeTaskIdRef.current,
          "hits so far=", hitsRef.current.length);

        if (taskId && taskId !== activeTaskIdRef.current) {
          // Events can race ahead of the searchStart RPC reply (C++ posts from a worker
          // thread while the reply is still queued on the UI thread). If we have no active
          // task yet, adopt this one rather than dropping it.
          if (activeTaskIdRef.current === "") {
            console.log("[chat-search] adopting early taskId=", taskId);
            activeTaskIdRef.current = taskId;
            setActiveTaskId(taskId);
          } else {
            console.log("[chat-search] dropping event — taskId mismatch (want", activeTaskIdRef.current, ")");
            return;
          }
        }

        if (eventName === "start") {
          setRunning(true);
          setHits([]);
          return;
        }
        if (eventName === "hit") {
          const hit = msg.hit;
          if (hit && typeof hit === "object" && !Array.isArray(hit)) {
            setHits((prev) => [...prev, hit as SearchHit]);
          }
          return;
        }
        if (eventName === "task") {
          const mode = typeof msg.mode === "string" ? msg.mode : "?";
          const backend = typeof msg.backend === "string" ? msg.backend : "?";
          setStatusText(`${mode}/${backend}`);
          return;
        }
        if (eventName === "done") {
          const matches = typeof msg.matches === "number" ? msg.matches : hitsRef.current.length;
          const cancelled = msg.cancelled === true;
          setTotalMatches(matches);
          setRunning(false);
          setStatusText(cancelled ? `Cancelled (${matches})` : `${matches} results`);
          console.log("[chat-search] done — matches=", matches, "hits=", hitsRef.current.length);
        }
      },
    };

    const detach = attachHostMessageListener(handlers);
    return detach;
  }, []);

  const searchScopesRef = useRef(searchScopes);
  useEffect(() => { searchScopesRef.current = searchScopes; }, [searchScopes]);

  // ── Start search ─────────────────────────────────────────────────────────
  const startSearch = useCallback(async (force = false) => {
    const opts = optionsRef.current;
    const query = opts.query.trim();
    if (!query) {
      setHits([]); setSelectedIndex(0); setTotalMatches(0); setStatusText("");
      lastSearchSignatureRef.current = "";
      return;
    }

    const signature = JSON.stringify({
      query, contents: opts.contents, modes: opts.modes, backends: opts.backends,
      regex: opts.regex, caseSensitive: opts.caseSensitive, wholeWord: opts.wholeWord,
      sort: opts.sort,
    });
    if (!force && lastSearchSignatureRef.current === signature) return;

    const requestId = ++searchRequestRef.current;
    const pendingTaskId = activeTaskIdRef.current;
    if (pendingTaskId) {
      console.log("[chat-search] cancelling previous task", pendingTaskId);
      // Clear the ref now so events from the new task (which may arrive before the
      // searchStart reply) are adopted rather than dropped with a mismatch.
      activeTaskIdRef.current = "";
      setActiveTaskId("");
      await callSearchCancel(chatRpc, { taskId: pendingTaskId });
      if (requestId !== searchRequestRef.current) return;
    }

    lastSearchSignatureRef.current = signature;
    setHits([]); setSelectedIndex(0); setTotalMatches(0); setStatusText("Searching…");

    const inputs = parseMultilineList(opts.inputsText);
    const folder = currentFolderRef.current;
    const scopeInputs = searchScopesRef.current.length
      ? buildChatSearchInputs(searchScopesRef.current)
      : [];
    const resolvedInputs = inputs.length ? inputs : scopeInputs.length ? scopeInputs : folder ? [folder] : [];

    console.log("[chat-search] startSearch query=", query,
      "folder=", folder, "inputs=", resolvedInputs,
      "hasHost=", hasWebProviderHost());

    const reply = await callSearchStart(chatRpc, {
      query, inputs: resolvedInputs, contents: opts.contents,
      // Always filename-only for chat typeahead (ignore any host/UI mode drift).
      modes: ["name"], backends: opts.backends, sort: opts.sort,
      regex: opts.regex, caseSensitive: opts.caseSensitive, wholeWord: opts.wholeWord,
      headLimit: opts.headLimit, offset: opts.offset,
      runName: "chat-typeahead",
      user: {
        surface: "chat-typeahead",
        // Pass scopes so C++ can tag each hit with scope_id (path-prefix match happens there).
        scopes: searchScopesRef.current.map((s) => ({ id: s.id, path: s.path })),
      },
    });

    if (requestId !== searchRequestRef.current) return;

    console.log("[chat-search] searchStart reply", reply.ok, reply.data?.taskId, reply.error);

    const inline = reply.data as { hits?: unknown; matches?: unknown } | undefined;
    const inlineHits = inline && Array.isArray(inline.hits) ? inline.hits as SearchHit[] : null;
    if (reply.ok && inline && inlineHits) {
      const matches = typeof inline.matches === "number" ? inline.matches : inlineHits.length;
      activeTaskIdRef.current = reply.data?.taskId || "chrome-names";
      setActiveTaskId(activeTaskIdRef.current);
      setHits(inlineHits);
      setTotalMatches(matches);
      setRunning(false);
      setStatusText(`${matches} results`);
      console.log("[chat-search] inline hits=", inlineHits.length);
      return;
    }

    if (!reply.ok || !reply.data?.accepted || !reply.data.taskId) {
      setRunning(false);
      setStatusText(reply.error || (reply.data?.error as string) || "Search unavailable");
      lastSearchSignatureRef.current = "";
      return;
    }

    activeTaskIdRef.current = reply.data.taskId;
    setActiveTaskId(reply.data.taskId);
    setRunning(true);
    setStatusText("Searching…");
    console.log("[chat-search] accepted taskId=", reply.data.taskId);
  }, []);

  // ── Auto-search on query change (debounced) ──────────────────────────────
  useEffect(() => {
    const query = options.query.trim();
    const hasExtraPrefix = extraItems?.some((g) => g.trigger && query.startsWith(g.trigger));
    if (hasExtraPrefix) {
      lastSearchSignatureRef.current = "";
      setHits([]); setSelectedIndex(0); setTotalMatches(0); setStatusText("");
      return;
    }
    if (query.length < 2) {
      lastSearchSignatureRef.current = "";
      setHits([]); setSelectedIndex(0); setTotalMatches(0); setStatusText("");
      return;
    }
    const timer = window.setTimeout(() => { void startSearch(false); }, 120);
    return () => {
      window.clearTimeout(timer);
      searchRequestRef.current += 1;
    };
  }, [
    options.backends, options.caseSensitive, options.contents,
    options.modes, options.query, options.regex,
    options.sort, options.wholeWord,
    startSearch, extraItems,
  ]);

  useEffect(() => { setSelectedIndex(0); }, [options.query]);

  // ── Load more ────────────────────────────────────────────────────────────
  const loadMore = useCallback(async () => {
    if (!activeTaskId || running) return;
    const offset = hits.length;
    if (offset >= totalMatches) return;
    const reply = await callSearchPage(chatRpc, {
      taskId: activeTaskId, offset, limit: optionsRef.current.headLimit,
    });
    if (!reply.ok || !reply.data) return;
    const pageHits = Array.isArray(reply.data.hits) ? reply.data.hits as SearchHit[] : [];
    setHits((prev) => [...prev, ...pageHits]);
  }, [activeTaskId, hits.length, running, totalMatches]);

  // ── Close typeahead ──────────────────────────────────────────────────────
  const closeTypeahead = useCallback(() => {
    lastSearchSignatureRef.current = "";
    setOptions((prev) => ({ ...prev, query: "" }));
    setHits([]); setSelectedIndex(0); setTotalMatches(0);
    setActiveTaskId(""); activeTaskIdRef.current = "";
    setRunning(false); setStatusText("");
  }, []);

  // ── Typeahead state ──────────────────────────────────────────────────────
  const activeExtraItems = useMemo(
    () => resolveActiveExtraItems(options.query, extraItems, extraItemsContext),
    [extraItems, extraItemsContext, options.query],
  );
  const atTriggerActive = Boolean(extraItemsContext?.trigger);
  const scopeGroups = useMemo(
    () =>
      atTriggerActive && (searchScopes.length || actionGroups.length)
        ? buildChatTypeaheadScopeGroups({
            scopes: searchScopes,
            hits,
            mruExtraItems,
            scopeExtraItems,
            actionGroups,
            showEmptyScopes: options.query.trim().length < 2,
            query: extraItemsContext?.query ?? options.query,
          })
        : [],
    [atTriggerActive, searchScopes, hits, mruExtraItems, scopeExtraItems, actionGroups, extraItemsContext, options.query],
  );
  const scopedRowCount = useMemo(
    () => (scopeGroups.length ? flattenScopeGroupRows(scopeGroups, hits).length : 0),
    [scopeGroups, hits],
  );
  const typeaheadRowCountValue = scopeGroups.length
    ? scopedRowCount
    : typeaheadRowCount(hits.length, activeExtraItems.length);
  // Only while `@…` is active at the caret (or a search for `@query` is running).
  const typeaheadActive = atTriggerActive && (
    isTypeaheadOpen({
      optionsQuery: options.query,
      hitCount: hits.length,
      extraItemCount: scopeGroups.length ? scopedRowCount : activeExtraItems.length,
    }) || (running && options.query.trim().length >= 2)
  );

  useEffect(() => {
    setSelectedIndex((prev) => Math.min(prev, Math.max(0, typeaheadRowCountValue - 1)));
  }, [typeaheadRowCountValue]);

  const activateTypeaheadSelection = useCallback(
    (
      onPickHit: (hit: SearchHit, index: number) => void,
      onPickExtra?: (item: SearchExtraItem, index: number) => void,
    ) => {
      if (scopeGroups.length) {
        const sel = resolveScopedTypeaheadSelection(selectedIndex, scopeGroups, hits);
        if (!sel) return;
        if (sel.type === "extra") { onPickExtra?.(sel.item, sel.index); return; }
        onPickHit(sel.hit, sel.index);
        return;
      }
      const sel = resolveTypeaheadSelection(selectedIndex, activeExtraItems, hits);
      if (!sel) return;
      if (sel.type === "extra") { onPickExtra?.(sel.item, sel.index); return; }
      onPickHit(sel.hit, sel.index);
    },
    [activeExtraItems, hits, scopeGroups, selectedIndex],
  );

  const handleTypeaheadKeyDown = useCallback(
    (
      event: { key: string; preventDefault: () => void },
      onPickHit: (hit: SearchHit, index: number) => void,
      onPickExtra?: (item: SearchExtraItem, index: number) => void,
    ) => {
      if (!typeaheadActive) return false;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex(Math.min(typeaheadRowCountValue - 1, selectedIndex + 1));
        return true;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex(Math.max(0, selectedIndex - 1));
        return true;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        activateTypeaheadSelection(onPickHit, onPickExtra);
        return true;
      }
      return false;
    },
    [activateTypeaheadSelection, selectedIndex, typeaheadActive, typeaheadRowCountValue],
  );

  return {
    options,
    setOptions,
    domains,
    hits,
    selectedIndex,
    setSelectedIndex,
    running,
    statusText,
    activeTaskId,
    totalMatches,
    activeExtraItems,
    scopeGroups,
    typeaheadActive,
    startSearch,
    loadMore,
    closeTypeahead,
    handleTypeaheadKeyDown,
    activateTypeaheadSelection,
  };
}
