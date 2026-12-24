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
  parseMultilineList,
  type SearchConfigDomains,
  type SearchOptionsValue,
} from "@pm/shared/search/searchOptionsModel";
import type { SearchHit } from "@pm/shared/search/SearchResults";
import {
  isTypeaheadOpen,
  resolveActiveExtraItems,
  resolveTypeaheadSelection,
  typeaheadRowCount,
  type SearchExtraItemsConfig,
  type SearchExtraItemsContext,
} from "@pm/shared/search/searchExtraItems";
import type { SearchExtraItem } from "@pm/shared/search/searchExtraItems";

import { MOCK_WORKSPACE } from "@/mock_search_data";
import { createMockSearchHostApi } from "@/mock_search_host";

const PLAYGROUND_TYPEAHEAD = true;

export type PlaygroundSearchOptions = {
  initialOptions: SearchOptionsValue;
  theme: "light" | "dark";
  runName?: string;
  extraItems?: SearchExtraItemsConfig[];
  extraItemsContext?: SearchExtraItemsContext | null;
};

export type TypeaheadDebugEntry = {
  at: string;
  index: number;
  hit: SearchHit;
};

export function usePlaygroundSearch(config: PlaygroundSearchOptions) {
  const {
    initialOptions,
    theme,
    runName = "search-playground",
    extraItems,
    extraItemsContext = null,
  } = config;
  const pm = useMemo(() => createMockSearchHostApi(), []);
  const [options, setOptions] = useState<SearchOptionsValue>(initialOptions);
  const [domains, setDomains] = useState<SearchConfigDomains>(DEFAULT_SEARCH_DOMAINS);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("Type to search");
  const [activeTaskId, setActiveTaskId] = useState("");
  const [totalMatches, setTotalMatches] = useState(0);
  const [eventLog, setEventLog] = useState<string[]>([]);
  const activeTaskIdRef = useRef("");
  const lastSearchSignatureRef = useRef("");
  const searchRequestRef = useRef(0);
  const hitsRef = useRef<SearchHit[]>([]);
  hitsRef.current = hits;

  const appendLog = useCallback((line: string) => {
    setEventLog((previous) => [`${new Date().toLocaleTimeString()} ${line}`, ...previous].slice(0, 12));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void callSearchConfigGet(pm.host.rpc).then((cfg) => {
      if (cancelled || !cfg.ok || !cfg.data?.domains) return;
      const d = cfg.data.domains as Record<string, unknown>;
      const stringDomain = (plural: string, singular: string, fallback: string[]) => {
        const value = Array.isArray(d[plural]) ? d[plural] : d[singular];
        return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : fallback;
      };
      setDomains({
        contents: stringDomain("contents", "content", DEFAULT_SEARCH_DOMAINS.contents),
        modes: stringDomain("modes", "mode", DEFAULT_SEARCH_DOMAINS.modes),
        backends: stringDomain("backends", "backend", DEFAULT_SEARCH_DOMAINS.backends),
        sorts: stringDomain("sorts", "sort", DEFAULT_SEARCH_DOMAINS.sorts) as SearchConfigDomains["sorts"],
      });
    });
    return () => {
      cancelled = true;
    };
  }, [pm]);

  useEffect(() => {
    const detach = pm.host.onSearchEvent((event: HostSearchEvent) => {
      const taskId = typeof event.taskId === "string" ? event.taskId : "";
      const eventName = typeof event.event === "string" ? event.event : "";
      if (taskId && taskId !== activeTaskIdRef.current) return;

      if (eventName === "start") {
        setRunning(true);
        setStatusText("Mock search started...");
        appendLog(`[${taskId}] start`);
        return;
      }
      if (eventName === "hit") {
        const hit = event.hit;
        if (hit && typeof hit === "object" && !Array.isArray(hit)) {
          setHits((previous) => [...previous, hit as SearchHit]);
        }
        return;
      }
      if (eventName === "task") {
        const mode = typeof event.mode === "string" ? event.mode : "?";
        const backend = typeof event.backend === "string" ? event.backend : "?";
        setStatusText(`Task ${mode}/${backend}`);
        return;
      }
      if (eventName === "done") {
        if (taskId !== activeTaskIdRef.current) return;
        const matches = typeof event.matches === "number" ? event.matches : hitsRef.current.length;
        const cancelled = event.cancelled === true;
        setTotalMatches(matches);
        setRunning(false);
        setStatusText(cancelled ? `Cancelled (${matches} hits)` : `Done (${matches} hits)`);
        appendLog(`[${taskId}] done hits=${matches}`);
      }
    });
    return detach;
  }, [appendLog, pm]);

  const startSearch = useCallback(async (force = false) => {
    const query = options.query.trim();
    if (!query) {
      setHits([]);
      setSelectedIndex(0);
      setTotalMatches(0);
      setStatusText("Type to search");
      lastSearchSignatureRef.current = "";
      return;
    }

    const signature = JSON.stringify({
      query,
      contents: options.contents,
      modes: options.modes,
      backends: options.backends,
      regex: options.regex,
      caseSensitive: options.caseSensitive,
      wholeWord: options.wholeWord,
      sort: options.sort,
    });
    if (!force && lastSearchSignatureRef.current === signature) {
      return;
    }

    const requestId = ++searchRequestRef.current;
    const pendingTaskId = activeTaskIdRef.current;
    if (pendingTaskId) {
      await callSearchCancel(pm.host.rpc, { taskId: pendingTaskId });
      if (requestId !== searchRequestRef.current) return;
    }

    lastSearchSignatureRef.current = signature;
    setHits([]);
    setSelectedIndex(0);
    setTotalMatches(0);
    setStatusText("Submitting mock search...");
    const inputs = parseMultilineList(options.inputsText);
    const resolvedInputs = inputs.length ? inputs : [MOCK_WORKSPACE];

    const reply = await callSearchStart(pm.host.rpc, {
      query,
      inputs: resolvedInputs,
      indexDirs: parseMultilineList(options.indexDirsText),
      contents: options.contents,
      modes: options.modes,
      backends: options.backends,
      sort: options.sort,
      regex: options.regex,
      caseSensitive: options.caseSensitive,
      wholeWord: options.wholeWord,
      headLimit: options.headLimit,
      offset: options.offset,
      runName,
      user: { surface: runName, theme },
    });

    if (requestId !== searchRequestRef.current) return;

    if (!reply.ok || !reply.data?.accepted || !reply.data.taskId) {
      setRunning(false);
      setStatusText(reply.error || reply.data?.error || "Search rejected");
      lastSearchSignatureRef.current = "";
      return;
    }

    activeTaskIdRef.current = reply.data.taskId;
    setActiveTaskId(reply.data.taskId);
    setRunning(true);
    setStatusText("Streaming mock hits...");
    appendLog(`accepted ${reply.data.taskId}`);
  }, [appendLog, options, pm, runName, theme]);

  useEffect(() => {
    if (!PLAYGROUND_TYPEAHEAD) return;
    const query = options.query.trim();
    const hasExtraTriggerPrefix = extraItems?.some((group) => group.trigger && query.startsWith(group.trigger));
    if (hasExtraTriggerPrefix) {
      lastSearchSignatureRef.current = "";
      setHits([]);
      setSelectedIndex(0);
      setTotalMatches(0);
      setStatusText(query.length === 0 ? "Type to search" : "Extra items");
      return;
    }
    if (query.length < 2) {
      lastSearchSignatureRef.current = "";
      setHits([]);
      setSelectedIndex(0);
      setTotalMatches(0);
      setStatusText(query.length === 0 ? "Type to search" : "Type at least 2 characters");
      return;
    }
    const timer = window.setTimeout(() => {
      void startSearch(false);
    }, 220);
    return () => {
      window.clearTimeout(timer);
      searchRequestRef.current += 1;
    };
  }, [
    options.backends,
    options.caseSensitive,
    options.contents,
    options.modes,
    options.query,
    options.regex,
    options.sort,
    options.wholeWord,
    startSearch,
    extraItems,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [options.query]);

  const loadMore = useCallback(async () => {
    if (!activeTaskId || running) return;
    const offset = hits.length;
    if (offset >= totalMatches) return;
    const reply = await callSearchPage(pm.host.rpc, {
      taskId: activeTaskId,
      offset,
      limit: options.headLimit,
    });
    if (!reply.ok || !reply.data) {
      setStatusText(reply.error || "Failed to load more");
      return;
    }
    const pageHits = Array.isArray(reply.data.hits) ? reply.data.hits as SearchHit[] : [];
    setHits((prev) => [...prev, ...pageHits]);
  }, [activeTaskId, hits.length, options.headLimit, pm, running, totalMatches]);

  const closeTypeahead = useCallback(() => {
    lastSearchSignatureRef.current = "";
    setOptions((previous) => ({ ...previous, query: "" }));
    setHits([]);
    setSelectedIndex(0);
    setTotalMatches(0);
    setActiveTaskId("");
    activeTaskIdRef.current = "";
    setRunning(false);
    setStatusText("Type to search");
  }, []);

  const activeExtraItems = useMemo(
    () => resolveActiveExtraItems(options.query, extraItems, extraItemsContext),
    [extraItems, extraItemsContext, options.query],
  );
  const typeaheadRowCountValue = typeaheadRowCount(hits.length, activeExtraItems.length);
  const typeaheadActive = isTypeaheadOpen({
    optionsQuery: options.query,
    hitCount: hits.length,
    extraItemCount: activeExtraItems.length,
  });

  useEffect(() => {
    setSelectedIndex((previous) => Math.min(previous, Math.max(0, typeaheadRowCountValue - 1)));
  }, [typeaheadRowCountValue]);

  const activateTypeaheadSelection = useCallback(
    (
      onPickHit: (hit: SearchHit, index: number) => void,
      onPickExtra?: (item: SearchExtraItem, index: number) => void,
    ) => {
      const selection = resolveTypeaheadSelection(selectedIndex, activeExtraItems, hits);
      if (!selection) return;
      if (selection.type === "extra") {
        onPickExtra?.(selection.item, selection.index);
        return;
      }
      onPickHit(selection.hit, selection.index);
    },
    [activeExtraItems, hits, selectedIndex],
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
    pm,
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
    eventLog,
    activeExtraItems,
    typeaheadActive,
    startSearch,
    loadMore,
    closeTypeahead,
    handleTypeaheadKeyDown,
    activateTypeaheadSelection,
  };
}
