/** Manages search RPC session: start, cancel, load-more, and event processing. */
import { useCallback, useEffect, useRef, useState } from "react";

import {
  callSearchCancel,
  callSearchPage,
  callSearchStart,
} from "@pm/shared/web/hostBridge";
import { parseMultilineList } from "@pm/shared/search/searchOptionsModel";
import type { SearchOptionsValue } from "@pm/shared/search/searchOptionsModel";
import type { SearchHit } from "@pm/shared/search/SearchResults";

import { pickCurrentFile, pickCurrentFolder, type HostContextView } from "@/searchAppHelpers";

type UseSearchSessionParams = {
  pm: { host: { rpc: unknown; available: boolean }; log: (level: string, msg: string, data?: unknown) => void };
  options: SearchOptionsValue;
  hostContext: HostContextView;
  theme: string;
  hostedByNative: boolean;
  appendLog: (line: string) => void;
  /** Extra filesystem roots (e.g. folder bookmarks) merged when inputsText is empty. */
  defaultSearchInputs?: string[];
  /** When set, overrides `options.modes` on every searchStart (e.g. overlay filename-only). */
  forceModes?: string[];
  /** Host/user surface label for correlating runs (default: search-app). */
  surface?: string;
  /**
   * When false, auto-search is held (overlay waits for hostSearch + presets).
   * Manual startSearch still runs.
   */
  searchReady?: boolean;
};

export type UseSearchSessionReturn = {
  hits: SearchHit[];
  selectedIndex: number;
  setSelectedIndex: (index: number) => void;
  totalMatches: number;
  running: boolean;
  activeTaskId: string;
  statusText: string;
  startSearch: (force?: boolean) => Promise<void>;
  cancelSearch: () => Promise<void>;
  loadMore: () => Promise<void>;
  handleSearchEvent: (eventName: string, taskId: string, payload: Record<string, unknown>) => void;
};

export function useSearchSession(params: UseSearchSessionParams): UseSearchSessionReturn {
  const {
    pm, options, hostContext, theme, hostedByNative, appendLog,
    defaultSearchInputs = [], forceModes, surface = "search-app",
    searchReady = true,
  } = params;
  const forceModesRef = useRef(forceModes);
  useEffect(() => { forceModesRef.current = forceModes; }, [forceModes]);
  const surfaceRef = useRef(surface);
  useEffect(() => { surfaceRef.current = surface; }, [surface]);

  const [hits, setHits] = useState<SearchHit[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState("");
  const [statusText, setStatusText] = useState("");
  const [totalMatches, setTotalMatches] = useState(0);

  const hitsRef = useRef<SearchHit[]>([]);
  hitsRef.current = hits;
  const lastSearchSignatureRef = useRef("");
  const acceptingNextTaskRef = useRef(false);
  const activeTaskIdRef = useRef("");

  // Keep latest values accessible in async callbacks without re-creating them
  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; }, [options]);
  const hostContextRef = useRef(hostContext);
  useEffect(() => { hostContextRef.current = hostContext; }, [hostContext]);
  const themeRef = useRef(theme);
  useEffect(() => { themeRef.current = theme; }, [theme]);
  const defaultSearchInputsRef = useRef(defaultSearchInputs);
  useEffect(() => { defaultSearchInputsRef.current = defaultSearchInputs; }, [defaultSearchInputs]);

  const handleSearchEvent = useCallback((
    eventName: string,
    taskId: string,
    payload: Record<string, unknown>,
  ) => {
    if (taskId && acceptingNextTaskRef.current) {
      activeTaskIdRef.current = taskId;
      acceptingNextTaskRef.current = false;
      setActiveTaskId(taskId);
    }
    const active = activeTaskIdRef.current || activeTaskId;
    if (active && taskId && taskId !== active) return;

    if (eventName === "start") {
      setRunning(true);
      setStatusText("Search started...");
      appendLog(`[${taskId || "task"}] start`);
      return;
    }
    if (eventName === "hit") {
      const hit = payload.hit;
      if (hit && typeof hit === "object" && !Array.isArray(hit)) {
        setHits((prev) => [...prev, hit as SearchHit]);
      }
      return;
    }
    if (eventName === "task") {
      const content = typeof payload.content === "string" ? payload.content : "?";
      const mode = typeof payload.mode === "string" ? payload.mode : "?";
      const backend = typeof payload.backend === "string" ? payload.backend : "?";
      const matches = typeof payload.matches === "number" ? payload.matches : undefined;
      setStatusText(`Task ${content}/${mode}/${backend}${typeof matches === "number" ? ` matches=${matches}` : ""}`);
      appendLog(`[${taskId || "task"}] task ${content}/${mode}/${backend}`);
      return;
    }
    if (eventName === "done") {
      const ok = payload.ok === true;
      const cancelled = payload.cancelled === true;
      const stored = typeof payload.stored === "number" ? payload.stored : undefined;
      const matches = typeof payload.matches === "number" ? payload.matches : (stored ?? hitsRef.current.length);
      if (taskId && activeTaskIdRef.current === taskId) acceptingNextTaskRef.current = false;
      setTotalMatches(matches);
      setRunning(false);
      setStatusText(cancelled ? `Cancelled (${matches} hits)` : ok ? `Done (${matches} hits)` : "Failed");
      appendLog(`[${taskId || "task"}] done ok=${ok ? "1" : "0"} cancelled=${cancelled ? "1" : "0"} hits=${hitsRef.current.length}`);
      pm.log("debug", "[search-session] done", { taskId, ok, cancelled, totalMatches: matches, returned: hitsRef.current.length });
    }
  }, [activeTaskId, appendLog, pm]);

  const startSearch = useCallback(async (force = false) => {
    if (!pm.host.available) {
      appendLog("no host available");
      return;
    }
    const opts = optionsRef.current;
    const ctx = hostContextRef.current;
    const query = opts.query.trim();
    if (!query) {
      lastSearchSignatureRef.current = "";
      activeTaskIdRef.current = "";
      acceptingNextTaskRef.current = false;
      setHits([]);
      setSelectedIndex(0);
      setTotalMatches(0);
      setActiveTaskId("");
      setRunning(false);
      setStatusText("");
      return;
    }
    const currentFile = pickCurrentFile(ctx);
    const currentFolder = pickCurrentFolder(ctx, currentFile);
    const inputs = parseMultilineList(opts.inputsText);
    const fallbackInputs = defaultSearchInputsRef.current.length
      ? defaultSearchInputsRef.current
      : currentFolder
        ? [currentFolder]
        : [];
    const resolvedInputs = inputs.length ? inputs : fallbackInputs;
    if (!resolvedInputs.length) {
      setHits([]);
      setSelectedIndex(0);
      setTotalMatches(0);
      setRunning(false);
      setStatusText("No search folder (open a project folder or bookmark)");
      appendLog("search skipped: no usable roots (folder/bookmarks empty)");
      return;
    }

    const modes = forceModesRef.current?.length ? forceModesRef.current : opts.modes;
    const signature = JSON.stringify({
      query,
      contents: opts.contents, modes, backends: opts.backends,
      regex: opts.regex, caseSensitive: opts.caseSensitive, wholeWord: opts.wholeWord,
      sort: opts.sort, inputsText: opts.inputsText, indexDirsText: opts.indexDirsText,
      resolvedInputs,
    });
    if (!force && lastSearchSignatureRef.current === signature) return;

    setHits([]);
    setSelectedIndex(0);
    setTotalMatches(0);
    setStatusText("Submitting search...");
    acceptingNextTaskRef.current = true;

    pm.log("debug", "[search-session] start", { query, inputs: resolvedInputs, modes, backends: opts.backends });

    const reply = await callSearchStart(pm.host.rpc as Parameters<typeof callSearchStart>[0], {
      query, inputs: resolvedInputs, indexDirs: parseMultilineList(opts.indexDirsText),
      contents: opts.contents, modes, backends: opts.backends,
      sort: opts.sort, adapter: opts.adapter || undefined, fingerprint: opts.fingerprint || undefined,
      includeDetail: opts.includeDetail === "none" ? undefined : opts.includeDetail,
      regex: opts.regex, caseSensitive: opts.caseSensitive, wholeWord: opts.wholeWord,
      headLimit: opts.headLimit, offset: opts.offset, maxPerGroup: 0,
      contextBefore: 2, contextAfter: 2, runName: surfaceRef.current,
      user: { surface: surfaceRef.current, theme: themeRef.current },
    });

    if (!reply.ok || !reply.data?.accepted || !reply.data.taskId) {
      acceptingNextTaskRef.current = false;
      setRunning(false);
      setStatusText(reply.error || reply.data?.error || "Search rejected");
      appendLog(`search rejected: ${reply.error || reply.data?.error || "unknown"}`);
      return;
    }

    lastSearchSignatureRef.current = signature;
    activeTaskIdRef.current = reply.data.taskId;
    acceptingNextTaskRef.current = false;
    setActiveTaskId(reply.data.taskId);
    setRunning(true);
    setStatusText("Awaiting streamed events...");
    appendLog(`search accepted: ${reply.data.taskId}`);
  }, [appendLog, pm]);

  const cancelSearch = useCallback(async () => {
    if (!activeTaskId) return;
    await callSearchCancel(pm.host.rpc as Parameters<typeof callSearchCancel>[0], { taskId: activeTaskId });
    appendLog(`cancel requested: ${activeTaskId}`);
    setStatusText("Cancelling...");
  }, [activeTaskId, appendLog, pm.host.rpc]);

  // Auto-search when hosted (debounced, no manual Submit needed).
  // Clearing / shortening the query flushes results (same as chat typeahead).
  const suppressNextAutoSearchRef = useRef(false);
  useEffect(() => {
    if (!hostedByNative) return;
    const query = options.query.trim();
    if (query.length < 2) {
      lastSearchSignatureRef.current = "";
      const taskId = activeTaskIdRef.current;
      if (taskId) {
        void callSearchCancel(pm.host.rpc as Parameters<typeof callSearchCancel>[0], { taskId });
      }
      activeTaskIdRef.current = "";
      acceptingNextTaskRef.current = false;
      setHits([]);
      setSelectedIndex(0);
      setTotalMatches(0);
      setActiveTaskId("");
      setRunning(false);
      setStatusText("");
      return;
    }
    // Overlay: do not search against launch/exe cwd before hostSearch arrives.
    if (!searchReady) return;
    if (running) return;
    if (suppressNextAutoSearchRef.current) {
      suppressNextAutoSearchRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => { void startSearch(false); }, 220);
    return () => window.clearTimeout(timer);
  }, [
    hostedByNative,
    options.query,
    options.modes,
    options.caseSensitive,
    options.wholeWord,
    options.regex,
    running,
    startSearch,
    defaultSearchInputs,
    searchReady,
    pm.host.rpc,
  ]);

  const loadMore = useCallback(async () => {
    if (!activeTaskId || running) return;
    const currentOffset = hitsRef.current.length;
    if (currentOffset >= totalMatches) return;
    setStatusText("Loading more...");
    const reply = await callSearchPage(pm.host.rpc as Parameters<typeof callSearchPage>[0], {
      taskId: activeTaskId,
      offset: currentOffset,
      limit: optionsRef.current.headLimit,
    });
    if (!reply.ok || !reply.data) {
      setStatusText(reply.error || "Failed to load more");
      return;
    }
    const pageHits = Array.isArray(reply.data.hits) ? reply.data.hits as SearchHit[] : [];
    setHits((prev) => [...prev, ...pageHits]);
    const total = typeof reply.data.total === "number" && reply.data.total > 0 ? reply.data.total : totalMatches;
    setTotalMatches(total);
    const newCount = currentOffset + pageHits.length;
    setStatusText(newCount >= total ? `Done (${total} hits)` : `Loaded ${newCount} of ${total} hits`);
  }, [activeTaskId, running, totalMatches, pm.host.rpc]);

  return {
    hits, selectedIndex, setSelectedIndex, totalMatches,
    running, activeTaskId, statusText,
    startSearch, cancelSearch, loadMore, handleSearchEvent,
  };
}
