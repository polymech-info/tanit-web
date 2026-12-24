/** Manages indexing session: start, cancel, progress events, and pending host-push start. */
import { useCallback, useEffect, useRef, useState } from "react";

import { callIndexCancel, callIndexStart, callSearchStoresGet } from "@pm/shared/web/hostBridge";
import { parseMultilineList } from "@pm/shared/search/searchOptionsModel";
import type { SearchIndexOptionsValue } from "@pm/shared/search/SearchIndexOptions";
import type { SearchIndexProgressState } from "@pm/shared/search/SearchIndexProgress";

import { pickCurrentFile, pickCurrentFolder, type HostContextView } from "@/searchAppHelpers";

const EMPTY_INDEX_PROGRESS: SearchIndexProgressState = {
  taskId: "", running: false, status: "", done: 0, total: 0,
  lastPath: "", lastFileStatus: "", error: "", events: [],
};

type UseSearchIndexingParams = {
  pm: { host: { rpc: unknown; available: boolean }; log: (level: string, msg: string, data?: unknown) => void };
  indexOptions: SearchIndexOptionsValue;
  hostContext: HostContextView;
  theme: string;
  appendLog: (line: string) => void;
  onStoresRefresh?: (names: string[]) => void;
};

export type UseSearchIndexingReturn = {
  indexing: boolean;
  indexPanelOpen: boolean;
  setIndexPanelOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  activeIndexTaskId: string;
  indexProgress: SearchIndexProgressState;
  startIndex: (overrideOptions?: SearchIndexOptionsValue) => Promise<void>;
  cancelIndex: () => Promise<void>;
  handleIndexEvent: (eventName: string, taskId: string, payload: Record<string, unknown>) => void;
};

export function useSearchIndexing(params: UseSearchIndexingParams): UseSearchIndexingReturn {
  const { pm, indexOptions, hostContext, theme, appendLog, onStoresRefresh } = params;

  const [indexing, setIndexing] = useState(false);
  const [indexPanelOpen, setIndexPanelOpen] = useState(false);
  const [activeIndexTaskId, setActiveIndexTaskId] = useState("");
  const [indexProgress, setIndexProgress] = useState<SearchIndexProgressState>(EMPTY_INDEX_PROGRESS);

  const acceptingNextIndexTaskRef = useRef(false);
  const activeIndexTaskIdRef = useRef("");
  const pendingHostIndexStartRef = useRef<SearchIndexOptionsValue | null>(null);

  const indexOptionsRef = useRef(indexOptions);
  useEffect(() => { indexOptionsRef.current = indexOptions; }, [indexOptions]);
  const hostContextRef = useRef(hostContext);
  useEffect(() => { hostContextRef.current = hostContext; }, [hostContext]);
  const themeRef = useRef(theme);
  useEffect(() => { themeRef.current = theme; }, [theme]);

  const handleIndexEvent = useCallback((
    eventName: string,
    taskId: string,
    payload: Record<string, unknown>,
  ) => {
    if (taskId && acceptingNextIndexTaskRef.current) {
      activeIndexTaskIdRef.current = taskId;
      acceptingNextIndexTaskRef.current = false;
      setActiveIndexTaskId(taskId);
    }
    const activeIndex = activeIndexTaskIdRef.current || activeIndexTaskId;
    if (activeIndex && taskId && taskId !== activeIndex) return;

    if (eventName === "start") {
      setIndexing(true);
      setIndexProgress((prev) => ({
        ...prev, taskId, running: true, status: "Index started...", error: "",
        events: [{ label: "start" }, ...prev.events].slice(0, 10),
      }));
      appendLog(`[${taskId || "index"}] index start`);
      return;
    }
    if (eventName === "index-file") {
      const path = typeof payload.path === "string" ? payload.path : "";
      const fileStatus = typeof payload.status === "string" ? payload.status : "";
      const done = typeof payload.done === "number" ? payload.done : 0;
      const total = typeof payload.total === "number" ? payload.total : 0;
      setIndexProgress((prev) => ({
        ...prev, taskId: taskId || prev.taskId, running: true,
        status: total > 0 ? `Indexing ${done}/${total}` : "Indexing...",
        done: done || prev.done, total: total || prev.total,
        lastPath: path || prev.lastPath, lastFileStatus: fileStatus || prev.lastFileStatus,
        error: typeof payload.error === "string" ? payload.error : prev.error,
        events: [{ label: "file", path, status: fileStatus }, ...prev.events].slice(0, 10),
      }));
      return;
    }
    if (eventName === "index-done") {
      const ok = payload.ok === true;
      const cancelled = payload.cancelled === true;
      const stats = payload.stats && typeof payload.stats === "object" && !Array.isArray(payload.stats)
        ? payload.stats as Record<string, unknown> : undefined;
      const candidateFiles = typeof stats?.candidate_files === "number" ? stats.candidate_files : 0;
      setIndexing(false);
      acceptingNextIndexTaskRef.current = false;
      setIndexProgress((prev) => ({
        ...prev, taskId: taskId || prev.taskId, running: false,
        status: cancelled ? "Index cancelled" : ok ? "Index complete" : "Index failed",
        done: candidateFiles || prev.done, total: candidateFiles || prev.total,
        error: typeof payload.error === "string" ? payload.error : "",
        stats,
        events: [{ label: "done", status: ok ? "ok" : "failed" }, ...prev.events].slice(0, 10),
      }));
      appendLog(`[${taskId || "index"}] index done ok=${ok ? "1" : "0"} cancelled=${cancelled ? "1" : "0"}`);
      if (ok && !cancelled && pm.host.available && onStoresRefresh) {
        const ctx = hostContextRef.current;
        const currentFile = pickCurrentFile(ctx);
        const currentFolder = pickCurrentFolder(ctx, currentFile);
        void callSearchStoresGet(pm.host.rpc as Parameters<typeof callSearchStoresGet>[0], { roots: currentFolder ? [currentFolder] : [] }).then((res) => {
          if (!res.ok) return;
          const rows = Array.isArray(res.data?.stores) ? res.data.stores : [];
          const names = rows
            .filter((e) => e && typeof e === "object" && (e as Record<string, unknown>).ok === true)
            .map((e) => (e as Record<string, unknown>).path)
            .filter((p): p is string => typeof p === "string");
          onStoresRefresh(names);
        });
      }
    }
  }, [activeIndexTaskId, appendLog, onStoresRefresh, pm]);

  const startIndex = useCallback(async (overrideOptions?: SearchIndexOptionsValue) => {
    if (!pm.host.available) { appendLog("no host available"); return; }
    setIndexPanelOpen(true);
    const effectiveOptions = overrideOptions || indexOptionsRef.current;
    const ctx = hostContextRef.current;
    const currentFile = pickCurrentFile(ctx);
    const currentFolder = pickCurrentFolder(ctx, currentFile);
    const inputs = parseMultilineList(effectiveOptions.inputsText);
    const resolvedInputs = inputs.length ? inputs : currentFolder ? [currentFolder] : [];
    const indexDirs = parseMultilineList(effectiveOptions.indexDirText);

    if (!resolvedInputs.length) {
      setIndexProgress((prev) => ({ ...prev, status: "Index input is empty", error: "missing input path" }));
      return;
    }
    if (effectiveOptions.indexPolicy === "specific-dir" && !indexDirs.length) {
      setIndexProgress((prev) => ({ ...prev, status: "Index dir is required", error: "specific-dir requires an index dir" }));
      return;
    }

    const adapterOptions: Record<string, unknown> = {
      threads: effectiveOptions.threads,
      gpuLayers: effectiveOptions.gpuLayers,
    };
    if (effectiveOptions.metaPrompt.trim()) adapterOptions.metaPrompt = effectiveOptions.metaPrompt.trim();

    setIndexing(true);
    acceptingNextIndexTaskRef.current = true;
    setIndexProgress({ ...EMPTY_INDEX_PROGRESS, running: true, status: "Submitting index..." });

    pm.log("debug", "[search-indexing] start", {
      inputs: resolvedInputs, content: effectiveOptions.content, indexPolicy: effectiveOptions.indexPolicy,
      indexDirs, adapter: effectiveOptions.adapter || undefined, fingerprint: effectiveOptions.fingerprint,
    });

    const reply = await callIndexStart(pm.host.rpc as Parameters<typeof callIndexStart>[0], {
      inputs: resolvedInputs, content: effectiveOptions.content, mode: "semantic", backend: "vector",
      indexPolicy: effectiveOptions.indexPolicy, indexDir: indexDirs[0], indexDirs,
      adapter: effectiveOptions.adapter || undefined, fingerprint: effectiveOptions.fingerprint,
      model: effectiveOptions.model || undefined, threads: effectiveOptions.threads,
      gpuLayers: effectiveOptions.gpuLayers, reindex: effectiveOptions.reindex, adapterOptions,
      runName: "search-app-index", user: { surface: "search-app", action: "index", theme: themeRef.current },
    });

    if (!reply.ok || !reply.data?.accepted || !reply.data.taskId) {
      acceptingNextIndexTaskRef.current = false;
      setIndexing(false);
      setIndexProgress((prev) => ({
        ...prev, running: false,
        status: reply.error || reply.data?.error || "Index rejected",
        error: reply.error || reply.data?.error || "Index rejected",
      }));
      appendLog(`index rejected: ${reply.error || reply.data?.error || "unknown"}`);
      return;
    }

    activeIndexTaskIdRef.current = reply.data.taskId;
    acceptingNextIndexTaskRef.current = false;
    setActiveIndexTaskId(reply.data.taskId);
    setIndexProgress((prev) => ({
      ...prev, taskId: reply.data?.taskId || "", running: true,
      status: reply.data?.queued ? "Index queued..." : "Awaiting index events...",
    }));
    appendLog(`index accepted: ${reply.data.taskId}`);
  }, [appendLog, pm]);

  // Fire pending host-pushed index start after indexOptions state updates
  useEffect(() => {
    const pending = pendingHostIndexStartRef.current;
    if (!pending || indexing) return;
    pendingHostIndexStartRef.current = null;
    void startIndex(pending);
  }, [indexOptions, indexing, startIndex]);

  const cancelIndex = useCallback(async () => {
    if (!activeIndexTaskId) return;
    await callIndexCancel(pm.host.rpc as Parameters<typeof callIndexCancel>[0], { taskId: activeIndexTaskId });
    appendLog(`index cancel requested: ${activeIndexTaskId}`);
    setIndexProgress((prev) => ({ ...prev, status: "Cancelling index..." }));
  }, [activeIndexTaskId, appendLog, pm.host.rpc]);

  return {
    indexing, indexPanelOpen, setIndexPanelOpen, activeIndexTaskId, indexProgress,
    startIndex, cancelIndex, handleIndexEvent,
    // expose for host message handler to push a pending start
    _pendingHostIndexStartRef: pendingHostIndexStartRef,
  } as UseSearchIndexingReturn & { _pendingHostIndexStartRef: typeof pendingHostIndexStartRef };
}
