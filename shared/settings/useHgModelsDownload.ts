import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  HgCatalogEntry,
  HgDownloadEventPayload,
  HgLocalStatusEntry,
  HgVariantInfo,
} from "../web/hostBridge";
import {
  discoverPopularGguf,
  parseHgDiscoverResult,
  type HgDiscoverResult,
  type HgDiscoverSuggestion,
} from "./hgDiscover";
import {
  fetchHfModelCard,
  hubSearchStemFromPath,
  rememberHfModelCard,
  searchHfModels,
  type HfModelCard,
} from "./hfHubSearch";
import { hubMetaFromInfo } from "./hfHubMeta";
import type { HgMetaGetReply } from "../web/hostBridge";
import {
  hgDownloadProgressPercent,
  hgRepoMmprojLabel,
  hgVariantKey,
  looksLikeHgOrgSlug,
  looksLikeHgRepoId,
  matchHgCatalogEntry,
  parseHgRef,
  parseHgMachineCaps,
  parseHgSidecarView,
  type HgMachineCaps,
  type HgSidecarView,
} from "./hgModelCatalog";

export type HgModelsDownloadHost = {
  hasHostBridge: () => boolean;
  rpc: <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;
  hgCatalogList: () => Promise<{ modelsDir?: string; entries?: HgCatalogEntry[] }>;
  hgLocalStatus: () => Promise<{ modelsDir?: string; entries?: HgLocalStatusEntry[] }>;
  settingsMachineCaps: () => Promise<Record<string, unknown> | HgMachineCaps>;
  hgOrgList: (orgOrUrl: string, limit?: number) => Promise<{ org?: string; models?: Array<{ id?: string; modelId?: string }> }>;
  hgSearch?: (query: string, limit?: number, ggufOnly?: boolean) => Promise<{
    query?: string;
    models?: Array<{ id?: string; repoId?: string; modelId?: string; pipelineTag?: string; downloads?: number; description?: string }>;
  }>;
  hgDiscover?: (request: {
    gpuTotalGb?: number;
    sysMemGb?: number;
    metal?: boolean;
    contextTokens?: number;
    scan?: number;
  }) => Promise<unknown>;
  hgMetaGet?: (aliasOrRepo: string) => Promise<HgMetaGetReply>;
  hgModelInfo?: (aliasOrRepo: string) => Promise<HgMetaGetReply>;
  hgVariantsList: (aliasOrRepo: string) => Promise<{
    repoId?: string;
    storeName?: string;
    repo?: {
      hasVision?: boolean;
      mmprojFiles?: unknown[];
      recommendedMmproj?: unknown;
    };
    variants?: HgVariantInfo[];
  }>;
  hgDownloadStart: (request: {
    aliasOrRepo: string;
    variant: string;
    overwrite?: boolean;
  }) => Promise<{ taskId: string; repoId?: string; localRoot?: string; modelsDir?: string }>;
  hgDownloadCancel: (taskId: string) => Promise<{ taskId: string; cancelRequested?: boolean }>;
  hgDownloadTasksGet: () => Promise<{ tasks: Array<{ taskId: string; phase?: string; repoId?: string; variant?: string }> }>;
  onHgDownloadEvent: (listener: (type: string, payload: HgDownloadEventPayload) => void) => () => void;
};

export type HgVariantState = HgVariantInfo & {
  repoId: string;
  aliasOrRepo: string;
  storeName: string;
  hasVision?: boolean;
  recommendedMmproj?: string | null;
  mmprojFileCount?: number;
  installed: boolean;
  localRoot?: string;
  phase: "idle" | "downloading" | "completed" | "failed" | "cancelled";
  taskId?: string;
  progressPct: number | null;
  bytesDone?: number;
  bytesTotal?: number;
  error?: string;
};

export type HgInstalledEntry = HgLocalStatusEntry & {
  id: string;
  label: string;
  meta: HgSidecarView;
};

function resolveDownloadProgress(
  item: Pick<HgVariantState, "bytesTotal" | "totalBytes">,
  bytesDone: number,
  eventBytesTotal?: number,
): Pick<HgVariantState, "bytesDone" | "bytesTotal" | "progressPct"> {
  let bytesTotal = typeof eventBytesTotal === "number" && eventBytesTotal > 0 ? eventBytesTotal : 0;
  if (bytesTotal <= 0 && (item.bytesTotal ?? 0) > 0) bytesTotal = item.bytesTotal as number;
  if (bytesTotal <= 0 && (item.totalBytes ?? 0) > 0) bytesTotal = item.totalBytes as number;
  return {
    bytesDone,
    bytesTotal,
    progressPct: hgDownloadProgressPercent(bytesDone, bytesTotal),
  };
}

export type HgLoadSource = "" | "catalog" | "local" | "machine";

export type UseHgModelsDownloadOptions = {
  autoRefresh?: boolean;
};

export function useHgModelsDownload(host: HgModelsDownloadHost, options: UseHgModelsDownloadOptions = {}) {
  const autoRefresh = options.autoRefresh !== false;
  const [modelsDir, setModelsDir] = useState("");
  const [catalog, setCatalog] = useState<HgCatalogEntry[]>([]);
  const [installed, setInstalled] = useState<HgInstalledEntry[]>([]);
  const [variants, setVariants] = useState<HgVariantState[]>([]);
  const [selectedRepo, setSelectedRepo] = useState("");
  const [resultKind, setResultKind] = useState<"lookup" | "discover" | "search" | "">("");
  const [orgModels, setOrgModels] = useState<Array<{ id: string; label: string }>>([]);
  const [searchHits, setSearchHits] = useState<HfModelCard[]>([]);
  const [suggestions, setSuggestions] = useState<HgDiscoverSuggestion[]>([]);
  const [discoverMeta, setDiscoverMeta] = useState<HgDiscoverResult | null>(null);
  const [machine, setMachine] = useState<HgMachineCaps | null>(null);
  const machineRef = useRef<HgMachineCaps | null>(null);
  const [busy, setBusy] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [localLoading, setLocalLoading] = useState(false);
  const [machineLoading, setMachineLoading] = useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const [localReady, setLocalReady] = useState(false);
  const [machineReady, setMachineReady] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [error, setError] = useState("");
  const taskToVariantKey = useRef(new Map<string, string>());
  const catalogReadyRef = useRef(false);
  const localReadyRef = useRef(false);
  const machineReadyRef = useRef(false);
  const catalogInflight = useRef<Promise<void> | null>(null);
  const localInflight = useRef<Promise<void> | null>(null);
  const machineInflight = useRef<Promise<void> | null>(null);

  const applyInstalled = useCallback((entries: HgLocalStatusEntry[]) => {
    const installedEntries: HgInstalledEntry[] = entries.map((entry) => {
      const repoId = entry.repoId || "";
      const variant = entry.variant || "";
      const meta = parseHgSidecarView(entry.sidecar);
      if (entry.mmprojOnDisk === false && meta.hasVision)
        meta.mmprojMissing = true;
      else if (entry.mmprojOnDisk === true)
        meta.mmprojMissing = false;
      const label = entry.alias?.trim()
        || meta.displayLabel
        || entry.storeName?.trim()
        || repoId
        || variant;
      return {
        ...entry,
        id: hgVariantKey(repoId || label, variant),
        label: variant ? `${label} · ${variant}` : label,
        meta,
      };
    });
    setInstalled(installedEntries);
    const installedKeys = new Set(
      installedEntries.map((entry) => hgVariantKey(entry.repoId || "", entry.variant || "")),
    );
    setVariants((prev) =>
      prev.map((item) => {
        const key = hgVariantKey(item.repoId, item.label);
        const match = installedEntries.find(
          (entry) => hgVariantKey(entry.repoId || "", entry.variant || "") === key,
        );
        if (item.phase === "downloading") return item;
        return {
          ...item,
          installed: installedKeys.has(key) && match?.complete !== false,
          localRoot: match?.localRoot,
          phase: installedKeys.has(key) ? "idle" : item.phase,
        };
      }),
    );
  }, []);

  const refreshCatalog = useCallback(async (force = false) => {
    if (catalogInflight.current) return catalogInflight.current;
    if (!force && catalogReadyRef.current) return;
    if (!host.hasHostBridge()) {
      catalogReadyRef.current = true;
      setCatalogReady(true);
      return;
    }
    const run = (async () => {
      setCatalogLoading(true);
      setError("");
      try {
        const catalogReply = await host.hgCatalogList();
        setModelsDir((prev) => catalogReply.modelsDir || prev);
        setCatalog(catalogReply.entries || []);
        catalogReadyRef.current = true;
        setCatalogReady(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to refresh Hugging Face catalog");
      } finally {
        setCatalogLoading(false);
        catalogInflight.current = null;
      }
    })();
    catalogInflight.current = run;
    return run;
  }, [host]);

  const refreshLocal = useCallback(async (force = false) => {
    if (localInflight.current) return localInflight.current;
    if (!force && localReadyRef.current) return;
    if (!host.hasHostBridge()) {
      localReadyRef.current = true;
      setLocalReady(true);
      return;
    }
    const run = (async () => {
      setLocalLoading(true);
      setError("");
      try {
        const localReply = await host.hgLocalStatus();
        setModelsDir((prev) => prev || localReply.modelsDir || "");
        applyInstalled(localReply.entries || []);
        localReadyRef.current = true;
        setLocalReady(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to refresh Hugging Face installs");
      } finally {
        setLocalLoading(false);
        localInflight.current = null;
      }
    })();
    localInflight.current = run;
    return run;
  }, [applyInstalled, host]);

  const refreshMachine = useCallback(async (force = false) => {
    if (machineInflight.current) return machineInflight.current;
    if (!force && machineReadyRef.current) return;
    const run = (async () => {
      setMachineLoading(true);
      try {
        const machineReply = await host.settingsMachineCaps().catch(() => null);
        const parsed = parseHgMachineCaps(machineReply);
        machineRef.current = parsed;
        setMachine(parsed);
        machineReadyRef.current = true;
        setMachineReady(true);
      } finally {
        setMachineLoading(false);
        machineInflight.current = null;
      }
    })();
    machineInflight.current = run;
    return run;
  }, [host]);

  const refreshStatus = useCallback(async () => {
    await refreshCatalog(true);
    await refreshLocal(true);
  }, [refreshCatalog, refreshLocal]);

  useEffect(() => {
    if (!autoRefresh) return;
    void refreshStatus();
  }, [autoRefresh, refreshStatus]);

  const fetchCard = useCallback(
    (repoId: string) => fetchHfModelCard(repoId, host),
    [host],
  );

  const loadLocalCard = useCallback(
    async (opts: { repoId?: string; sidecarDescription?: string; filename?: string }) => {
      const sidecar = opts.sidecarDescription?.trim() || "";
      if (opts.repoId) {
        try {
          const card = await fetchCard(opts.repoId);
          if (card) return { text: card.description || sidecar, card };
        } catch {
          /* filename search / sidecar next */
        }
      }
      const stem = opts.filename ? hubSearchStemFromPath(opts.filename) : "";
      if (stem) {
        const hits = host.hasHostBridge() && host.hgSearch
          ? (await host.hgSearch(stem, 8, false)).models?.flatMap((row) => {
              const repoId = row.repoId || row.id || row.modelId || "";
              if (!repoId) return [];
              const raw = row as Record<string, unknown>;
              const meta = hubMetaFromInfo(repoId, raw);
              return [{
                repoId,
                description: row.description || "",
                pipelineTag: meta.pipelineTag,
                downloads: meta.downloads,
                likes: meta.likes,
                tags: meta.tags,
                meta,
              }];
            }) ?? []
          : await searchHfModels(stem, { ggufOnly: false, limit: 8 });
        const needle = stem.toLowerCase();
        const match = hits.find((hit) => {
          const id = hit.repoId.toLowerCase();
          const leaf = id.split("/").pop() || id;
          return id.includes(needle) || needle.includes(leaf);
        }) || hits[0];
        if (match) {
          try {
            const card = await fetchCard(match.repoId);
            if (card) return { text: card.description || sidecar, card };
          } catch {
            /* sidecar next */
          }
          rememberHfModelCard(match);
          if (match.description || match.meta) return { text: match.description || sidecar, card: match };
        }
      }
      if (sidecar) return { text: sidecar, card: null };
      throw new Error("No model card on the Hub.");
    },
    [fetchCard, host],
  );

  useEffect(() => {
    if (!host.hasHostBridge()) return;
    void host.hgDownloadTasksGet().then((reply) => {
      for (const task of reply.tasks || []) {
        if (!task.taskId || !task.repoId || !task.variant) continue;
        if (task.phase !== "running" && task.phase !== "paused") continue;
        const key = hgVariantKey(task.repoId, task.variant);
        taskToVariantKey.current.set(task.taskId, key);
        setVariants((prev) => {
          const exists = prev.some((item) => hgVariantKey(item.repoId, item.label) === key);
          if (!exists) return prev;
          return prev.map((item) =>
            hgVariantKey(item.repoId, item.label) === key
              ? { ...item, phase: "downloading", taskId: task.taskId, progressPct: item.progressPct ?? 0 }
              : item,
          );
        });
      }
    }).catch(() => undefined);
  }, [host]);

  useEffect(() => {
    return host.onHgDownloadEvent((type, payload) => {
      const taskId = typeof payload.taskId === "string" ? payload.taskId : "";
      const variantKey = taskToVariantKey.current.get(taskId);
      if (!variantKey || type === "hg.download.started") return;

      setVariants((prev) =>
        prev.map((item) => {
          if (hgVariantKey(item.repoId, item.label) !== variantKey) return item;
          if (type === "hg.download.progress") {
            const bytesDone = typeof payload.bytesDone === "number" ? payload.bytesDone : 0;
            const eventBytesTotal = typeof payload.bytesTotal === "number" ? payload.bytesTotal : 0;
            return {
              ...item,
              phase: "downloading",
              ...resolveDownloadProgress(item, bytesDone, eventBytesTotal),
            };
          }
          if (type === "hg.download.complete") {
            return {
              ...item,
              phase: "completed",
              progressPct: 100,
              installed: true,
              localRoot: typeof payload.localRoot === "string" ? payload.localRoot : item.localRoot,
              error: undefined,
              taskId: undefined,
            };
          }
          if (type === "hg.download.failed") {
            return {
              ...item,
              phase: "failed",
              error: typeof payload.error === "string" ? payload.error : "Download failed",
              taskId: undefined,
            };
          }
          if (type === "hg.download.cancelled") {
            return {
              ...item,
              phase: "cancelled",
              progressPct: null,
              taskId: undefined,
            };
          }
          return item;
        }),
      );

      if (type === "hg.download.complete" || type === "hg.download.failed" || type === "hg.download.cancelled") {
        taskToVariantKey.current.delete(taskId);
        void refreshLocal(true);
      }
    });
  }, [host, refreshLocal]);

  const applyVariants = useCallback(
    (reply: Awaited<ReturnType<HgModelsDownloadHost["hgVariantsList"]>>, aliasOrRepo: string) => {
      const repoId = reply.repoId || aliasOrRepo;
      const recommendedMmproj = hgRepoMmprojLabel(reply.repo);
      const installedKeys = new Set(
        installed
          .filter((entry) => entry.complete !== false)
          .map((entry) => hgVariantKey(entry.repoId || "", entry.variant || "")),
      );
      setSelectedRepo(repoId);
      setResultKind((prev) => (prev === "search" || prev === "discover" ? prev : "lookup"));
      setVariants(
        (reply.variants || []).map((variant) => ({
          ...variant,
          repoId,
          aliasOrRepo,
          storeName: reply.storeName || repoId,
          hasVision: reply.repo?.hasVision,
          recommendedMmproj,
          mmprojFileCount: reply.repo?.mmprojFiles?.length ?? 0,
          installed: installedKeys.has(hgVariantKey(repoId, variant.label)),
          phase: "idle" as const,
          progressPct: null,
        })),
      );
    },
    [installed],
  );

  const clearRemoteResults = useCallback(() => {
    setError("");
    setOrgModels([]);
    setSearchHits([]);
    setVariants([]);
    setSuggestions([]);
    setDiscoverMeta(null);
    setSelectedRepo("");
    setResultKind("");
  }, []);

  const showDiscoverResults = useCallback(() => {
    setError("");
    setOrgModels([]);
    setSearchHits([]);
    setVariants([]);
    setSelectedRepo("");
    setResultKind("discover");
  }, []);

  const probeRepo = useCallback(
    async (ref: string, options?: { fromDiscover?: boolean; keepResults?: boolean }) => {
      const trimmed = ref.trim();
      if (!trimmed) return;
      setBusy(true);
      setError("");
      setVariants([]);
      if (!options?.keepResults) {
        setOrgModels([]);
        setSearchHits([]);
        if (!options?.fromDiscover) {
          setSuggestions([]);
          setDiscoverMeta(null);
        }
        setResultKind("");
      }
      try {
        const catalogHit = matchHgCatalogEntry(trimmed, catalog);
        const parsed = parseHgRef(trimmed);
        const repoRef = catalogHit?.repoId
          || parsed.repoId
          || (looksLikeHgRepoId(trimmed) ? trimmed : "");

        if (repoRef) {
          if (!host.hasHostBridge()) throw new Error("Host bridge unavailable");
          applyVariants(await host.hgVariantsList(repoRef), repoRef);
          return;
        }

        const hits = host.hasHostBridge() && host.hgSearch
          ? (await host.hgSearch(trimmed, 20, true)).models?.flatMap((row) => {
              const repoId = row.repoId || row.id || row.modelId || "";
              if (!repoId) return [];
              const catalogHit = matchHgCatalogEntry(repoId, catalog);
              const raw = row as Record<string, unknown>;
              const meta = hubMetaFromInfo(repoId, raw);
              return [{
                repoId,
                description: row.description || catalogHit?.description || "",
                pipelineTag: meta.pipelineTag,
                downloads: meta.downloads,
                likes: meta.likes,
                tags: meta.tags,
                meta,
              }];
            }) ?? []
          : await searchHfModels(trimmed);
        if (hits.length) {
          for (const hit of hits) rememberHfModelCard(hit);
          setSearchHits(hits);
          setSelectedRepo(trimmed);
          setResultKind("search");
          return;
        }

        if (looksLikeHgOrgSlug(trimmed) && host.hasHostBridge()) {
          const orgReply = await host.hgOrgList(trimmed, 50);
          const models = (orgReply.models || [])
            .map((model) => {
              const id = model.id || model.modelId || "";
              return id ? { id, label: id } : null;
            })
            .filter((model): model is { id: string; label: string } => model != null);
          if (models.length) {
            setOrgModels(models);
            setSelectedRepo(orgReply.org || trimmed);
            setResultKind("lookup");
            return;
          }
        }

        throw new Error("No GGUF models match that search.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to probe model");
      } finally {
        setBusy(false);
      }
    },
    [applyVariants, catalog, host],
  );

  const discoverCatalog = useCallback(
    async () => {
      setBusy(true);
      setDiscovering(true);
      setError("");
      setOrgModels([]);
      setSearchHits([]);
      setVariants([]);
      setSuggestions([]);
      setDiscoverMeta(null);
      setSelectedRepo("");
      setResultKind("discover");
      try {
        await refreshMachine();
        const caps = machineRef.current;
        const gpuTotalGb = caps?.gpuTotalGb ?? 0;
        const metal = caps?.acceleration.metal === true;
        const sysMemGb = caps?.sysMemTotalGb ?? 0;
        const request = { gpuTotalGb, metal, sysMemGb, contextTokens: 8192, scan: 40 };
        let result: HgDiscoverResult | null = null;
        if (host.hasHostBridge() && host.hgDiscover) {
          try {
            result = parseHgDiscoverResult(await host.hgDiscover(request));
          } catch {
            result = null;
          }
        }
        if (!result) {
          result = await discoverPopularGguf(request);
        }
        setDiscoverMeta(result);
        setSuggestions(result.suggestions);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to discover models");
      } finally {
        setDiscovering(false);
        setBusy(false);
      }
    },
    [host, refreshMachine],
  );

  const downloadVariant = useCallback(
    async (repoId: string, aliasOrRepo: string, variant: string, overwrite = false) => {
      if (!host.hasHostBridge()) {
        setError("Host bridge unavailable");
        return;
      }
      setBusy(true);
      setError("");
      try {
        const started = await host.hgDownloadStart({ aliasOrRepo, variant, overwrite });
        const key = hgVariantKey(repoId, variant);
        taskToVariantKey.current.set(started.taskId, key);
        setVariants((prev) =>
          prev.map((item) =>
            hgVariantKey(item.repoId, item.label) === key
              ? {
                  ...item,
                  phase: "downloading",
                  progressPct: 0,
                  bytesDone: 0,
                  bytesTotal: item.totalBytes ?? 0,
                  error: undefined,
                  taskId: started.taskId,
                }
              : item,
          ),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Download failed to start");
      } finally {
        setBusy(false);
      }
    },
    [host],
  );

  const cancelVariant = useCallback(
    async (taskId: string) => {
      try {
        await host.hgDownloadCancel(taskId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Cancel failed");
      }
    },
    [host],
  );

  const installedCount = useMemo(() => installed.length, [installed]);
  const loadingSource: HgLoadSource = catalogLoading
    ? "catalog"
    : localLoading
      ? "local"
      : machineLoading
        ? "machine"
        : "";

  return {
    modelsDir,
    catalog,
    installed,
    installedCount,
    variants,
    selectedRepo,
    resultKind,
    orgModels,
    searchHits,
    suggestions,
    discoverMeta,
    machine,
    busy,
    loadingSource,
    catalogLoading,
    localLoading,
    machineLoading,
    catalogReady,
    localReady,
    machineReady,
    discovering,
    error,
    refreshStatus,
    refreshCatalog,
    refreshLocal,
    refreshMachine,
    fetchCard,
    loadLocalCard,
    probeRepo,
    discoverCatalog,
    showDiscoverResults,
    clearRemoteResults,
    downloadVariant,
    cancelVariant,
  };
}
