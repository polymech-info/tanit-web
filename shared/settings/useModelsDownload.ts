import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { VfsDownloadEventPayload, VfsDownloadTaskSnapshot } from "../web/hostBridge";
import {
  DEFAULT_MODEL_VFS_GLOB,
  DEFAULT_MODEL_VFS_MOUNT,
  MODEL_CATALOG,
  downloadProgressPercent,
  mergeCatalogWithRemote,
  type ModelCatalogEntry,
  type ModelsLocalStatusReply,
  type ModelsRemoteListReply,
} from "./modelCatalog";
import { formatVfsLsUrl, normalizeVfsRelativePath } from "./vfsPathUtils";

export type ModelsDownloadHost = {
  hasHostBridge: () => boolean;
  rpc: <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;
  vfsDownloadStart: (request: {
    mount?: string;
    remotePath: string;
    overwrite?: boolean;
  }) => Promise<{ taskId: string }>;
  vfsDownloadCancel: (taskId: string) => Promise<{ taskId: string; cancelRequested?: boolean }>;
  vfsDownloadTasksGet: () => Promise<{ tasks: VfsDownloadTaskSnapshot[] }>;
  onVfsDownloadEvent: (listener: (type: string, payload: VfsDownloadEventPayload) => void) => () => void;
};

export type ModelAssetState = ModelCatalogEntry & {
  catalog: boolean;
  installed: boolean;
  bytes: number;
  remoteBytes: number;
  localPath: string;
  taskId?: string;
  phase: "idle" | "queued" | "downloading" | "skipped" | "completed" | "failed" | "cancelled";
  progressPct: number | null;
  bytesDone?: number;
  bytesTotal?: number;
  error?: string;
};

function initialAssetState(entry: ModelCatalogEntry, catalog = true): ModelAssetState {
  return {
    ...entry,
    catalog,
    installed: false,
    bytes: 0,
    remoteBytes: 0,
    localPath: "",
    phase: "idle",
    progressPct: null,
  };
}

function resolveDownloadProgress(
  asset: ModelAssetState,
  bytesDone: number,
  eventBytesTotal?: number,
): Pick<ModelAssetState, "bytesDone" | "bytesTotal" | "progressPct"> {
  let bytesTotal = typeof eventBytesTotal === "number" && eventBytesTotal > 0 ? eventBytesTotal : 0;
  const priorTotal = asset.bytesTotal ?? 0;
  if (bytesTotal <= 0 && priorTotal > 0) bytesTotal = priorTotal;
  if (bytesTotal <= 0 && asset.remoteBytes > 0) bytesTotal = asset.remoteBytes;
  return {
    bytesDone,
    bytesTotal,
    progressPct: downloadProgressPercent(bytesDone, bytesTotal),
  };
}

function isActiveDownloadPhase(phase: ModelAssetState["phase"]): boolean {
  return phase === "downloading" || phase === "queued";
}

function remoteAssetId(path: string): string {
  return `remote-${normalizeVfsRelativePath(path).replace(/[\\/]/g, "-")}`;
}

function remoteLeaf(path: string): string {
  const normalized = normalizeVfsRelativePath(path);
  const slash = normalized.lastIndexOf("/");
  return slash >= 0 ? normalized.slice(slash + 1) : normalized;
}

const EMPTY_DOWNLOAD_QUEUE: string[] = [];

export type ModelsLoadSource = "" | "remote" | "local";

export type UseModelsDownloadOptions = {
  autoRefresh?: boolean;
};

export function useModelsDownload(host: ModelsDownloadHost, options: UseModelsDownloadOptions = {}) {
  const autoRefresh = options.autoRefresh !== false;
  const [modelsDir, setModelsDir] = useState("");
  const [vfsMount, setVfsMount] = useState(DEFAULT_MODEL_VFS_MOUNT);
  const [serverUrl, setServerUrl] = useState("");
  const [remotePattern, setRemotePattern] = useState(DEFAULT_MODEL_VFS_GLOB);
  const [probedListUrl, setProbedListUrl] = useState("");
  const [assets, setAssets] = useState<ModelAssetState[]>(() => MODEL_CATALOG.map((entry) => initialAssetState(entry)));
  const [busy, setBusy] = useState(false);
  const [localLoading, setLocalLoading] = useState(false);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [localReady, setLocalReady] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);
  const [error, setError] = useState("");
  const taskToAssetId = useRef(new Map<string, string>());
  const startingIds = useRef(new Set<string>());
  const cancelOnStart = useRef(new Set<string>());
  const assetsRef = useRef(assets);
  const vfsMountRef = useRef(vfsMount);
  const localReadyRef = useRef(false);
  const remoteReadyRef = useRef(false);
  const localInflight = useRef<Promise<void> | null>(null);
  const remoteInflight = useRef<Promise<void> | null>(null);

  assetsRef.current = assets;
  vfsMountRef.current = vfsMount;

  const refreshLocal = useCallback(async (force = false) => {
    if (!host.hasHostBridge()) return;
    if (localInflight.current) return localInflight.current;
    if (!force && localReadyRef.current) return;
    const run = (async () => {
      setLocalLoading(true);
      setError("");
      try {
        const paths = assetsRef.current.length
          ? assetsRef.current.map((entry) => entry.remotePath)
          : MODEL_CATALOG.map((entry) => entry.remotePath);
        const localReply = await host.rpc<ModelsLocalStatusReply>("settingsModelsLocalStatus", {
          paths,
        });
        const nextServerUrl = localReply.serverUrl || "";
        const nextMount = localReply.mount || DEFAULT_MODEL_VFS_MOUNT;
        setModelsDir(localReply.modelsDir || "");
        setVfsMount((prev) => prev || nextMount);
        setServerUrl((prev) => prev || nextServerUrl);
        setProbedListUrl((prev) =>
          prev || (nextServerUrl ? formatVfsLsUrl(nextServerUrl, nextMount, "", true) : ""),
        );
        const localByPath = new Map((localReply.entries || []).map((entry) => [entry.path, entry]));
        setAssets((prev) =>
          prev.map((asset) => {
            const local = localByPath.get(asset.remotePath);
            if (!local) return asset;
            const installed = local.installed === true;
            const keepActivePhase = isActiveDownloadPhase(asset.phase);
            return {
              ...asset,
              installed,
              bytes: local.bytes || 0,
              localPath: local.localPath || "",
              phase: keepActivePhase ? asset.phase : installed ? "idle" : asset.phase,
              error: keepActivePhase || asset.phase === "failed" ? asset.error : undefined,
              taskId: keepActivePhase ? asset.taskId : undefined,
            };
          }),
        );
        localReadyRef.current = true;
        setLocalReady(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to refresh local models");
      } finally {
        setLocalLoading(false);
        localInflight.current = null;
      }
    })();
    localInflight.current = run;
    return run;
  }, [host]);

  const refreshRemote = useCallback(async (force = false) => {
    if (!host.hasHostBridge()) return;
    if (remoteInflight.current) return remoteInflight.current;
    if (!force && remoteReadyRef.current) return;
    const run = (async () => {
      setRemoteLoading(true);
      setError("");
      try {
        const remoteReply = await host.rpc<ModelsRemoteListReply>("settingsModelsRemoteList", {
          mount: DEFAULT_MODEL_VFS_MOUNT,
          pattern: DEFAULT_MODEL_VFS_GLOB,
        });
        const catalogEntries = mergeCatalogWithRemote(MODEL_CATALOG, remoteReply.entries || []);
        const nextServerUrl = remoteReply.serverUrl || "";
        const nextMount = remoteReply.mount || DEFAULT_MODEL_VFS_MOUNT;
        setVfsMount(nextMount);
        setServerUrl((prev) => nextServerUrl || prev);
        setRemotePattern(remoteReply.pattern || DEFAULT_MODEL_VFS_GLOB);
        setProbedListUrl(
          nextServerUrl
            ? formatVfsLsUrl(nextServerUrl, nextMount, remoteReply.path || "", true)
            : "",
        );
        const remoteByPath = new Map((remoteReply.entries || []).map((entry) => [entry.path, entry]));
        setAssets((prev) => {
          const prevById = new Map(prev.map((asset) => [asset.id, asset]));
          const mapped = catalogEntries.map((entry) => {
            const existing = prevById.get(entry.id) ?? prev.find((asset) => asset.remotePath === entry.remotePath);
            const remote = remoteByPath.get(entry.remotePath);
            const keepActivePhase = isActiveDownloadPhase(existing?.phase ?? "idle");
            return {
              ...initialAssetState(entry, MODEL_CATALOG.some((item) => item.id === entry.id)),
              ...existing,
              ...entry,
              catalog: MODEL_CATALOG.some((item) => item.id === entry.id),
              installed: existing?.installed ?? false,
              bytes: existing?.bytes || 0,
              remoteBytes: remote?.bytes || 0,
              localPath: existing?.localPath || "",
              phase: keepActivePhase ? existing?.phase ?? "idle" : existing?.phase || "idle",
              progressPct: keepActivePhase ? existing?.progressPct ?? 0 : existing?.progressPct ?? null,
              error: existing?.phase === "failed" ? existing.error : undefined,
              taskId: keepActivePhase ? existing?.taskId : undefined,
            };
          });
          const mappedPaths = new Set(mapped.map((asset) => normalizeVfsRelativePath(asset.remotePath)));
          const extras = prev.filter((asset) =>
            isActiveDownloadPhase(asset.phase) && !mappedPaths.has(normalizeVfsRelativePath(asset.remotePath)),
          );
          return [...mapped, ...extras];
        });
        remoteReadyRef.current = true;
        setRemoteReady(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to refresh remote models");
      } finally {
        setRemoteLoading(false);
        remoteInflight.current = null;
      }
    })();
    remoteInflight.current = run;
    return run;
  }, [host]);

  const refreshStatus = useCallback(async () => {
    await refreshRemote(true);
    await refreshLocal(true);
  }, [refreshLocal, refreshRemote]);

  const startDownload = useCallback(
    (assetId: string, overwrite = false) => {
      const asset = assetsRef.current.find((item) => item.id === assetId);
      if (!asset) return;
      if (isActiveDownloadPhase(asset.phase) || startingIds.current.has(assetId)) return;
      if (!host.hasHostBridge()) {
        setError("Host bridge unavailable");
        return;
      }

      startingIds.current.add(assetId);
      setError("");
      setAssets((prev) =>
        prev.map((item) =>
          item.id === assetId
            ? {
                ...item,
                phase: "downloading",
                progressPct: 0,
                bytesDone: 0,
                bytesTotal: item.remoteBytes > 0 ? item.remoteBytes : 0,
                error: undefined,
                taskId: undefined,
              }
            : item,
        ),
      );

      void (async () => {
        try {
          const started = await host.vfsDownloadStart({
            mount: vfsMountRef.current || DEFAULT_MODEL_VFS_MOUNT,
            remotePath: asset.remotePath,
            overwrite,
          });
          if (cancelOnStart.current.delete(assetId)) {
            await host.vfsDownloadCancel(started.taskId).catch(() => undefined);
            return;
          }
          taskToAssetId.current.set(started.taskId, assetId);
          setAssets((prev) =>
            prev.map((item) =>
              item.id === assetId ? { ...item, phase: "downloading", taskId: started.taskId } : item,
            ),
          );
        } catch (err) {
          const cancelled = cancelOnStart.current.delete(assetId);
          setAssets((prev) =>
            prev.map((item) =>
              item.id === assetId
                ? {
                    ...item,
                    phase: cancelled ? "cancelled" : "failed",
                    progressPct: null,
                    error: cancelled ? undefined : err instanceof Error ? err.message : "Download failed to start",
                    taskId: undefined,
                  }
                : item,
            ),
          );
        } finally {
          startingIds.current.delete(assetId);
        }
      })();
    },
    [host],
  );

  useEffect(() => {
    if (!autoRefresh) return;
    void refreshStatus();
  }, [autoRefresh, refreshStatus]);

  useEffect(() => {
    if (!host.hasHostBridge()) return;
    void host
      .vfsDownloadTasksGet()
      .then((reply) => {
        const running = (reply.tasks || []).filter((task) =>
          task.taskId && task.phase === "running" && (!task.mount || task.mount === DEFAULT_MODEL_VFS_MOUNT),
        );
        if (!running.length) return;
        const created: ModelAssetState[] = [];
        for (const task of running) {
          const remotePath = normalizeVfsRelativePath(task.remotePath || "");
          if (!remotePath) continue;
          const asset = assetsRef.current.find((item) => normalizeVfsRelativePath(item.remotePath) === remotePath)
            ?? created.find((item) => normalizeVfsRelativePath(item.remotePath) === remotePath);
          const id = asset?.id ?? remoteAssetId(remotePath);
          taskToAssetId.current.set(task.taskId, id);
          if (asset) continue;
          const bytesDone = task.bytesWritten || 0;
          const bytesTotal = task.bytesTotal || 0;
          created.push({
            ...initialAssetState({
              id,
              remotePath,
              description: remoteLeaf(remotePath),
              kind: "file",
            }, false),
            phase: "downloading",
            taskId: task.taskId,
            bytesDone,
            bytesTotal,
            progressPct: downloadProgressPercent(bytesDone, bytesTotal) ?? 0,
            localPath: task.localRoot || "",
          });
        }
        setAssets((prev) => {
          const next = prev.map((item) => {
            const task = running.find((entry) => normalizeVfsRelativePath(entry.remotePath || "") === normalizeVfsRelativePath(item.remotePath));
            if (!task?.taskId) return item;
            const bytesDone = task.bytesWritten || item.bytesDone || 0;
            const bytesTotal = task.bytesTotal || item.bytesTotal || item.remoteBytes || 0;
            return {
              ...item,
              phase: "downloading" as const,
              taskId: task.taskId,
              bytesDone,
              bytesTotal,
              progressPct: downloadProgressPercent(bytesDone, bytesTotal) ?? item.progressPct ?? 0,
            };
          });
          const known = new Set(next.map((item) => normalizeVfsRelativePath(item.remotePath)));
          return [...next, ...created.filter((item) => !known.has(normalizeVfsRelativePath(item.remotePath)))];
        });
      })
      .catch(() => undefined);
  }, [host]);

  useEffect(() => {
    return host.onVfsDownloadEvent((type, payload) => {
      const taskId = typeof payload.taskId === "string" ? payload.taskId : "";
      let assetId = taskToAssetId.current.get(taskId);
      if (!assetId && taskId) {
        const remotePath = typeof payload.remotePath === "string" ? normalizeVfsRelativePath(payload.remotePath) : "";
        const found = remotePath
          ? assetsRef.current.find((item) => normalizeVfsRelativePath(item.remotePath) === remotePath)
          : undefined;
        if (found) {
          assetId = found.id;
          taskToAssetId.current.set(taskId, found.id);
        }
      }
      if (!assetId) return;

      setAssets((prev) =>
        prev.map((asset) => {
          if (asset.id !== assetId) return asset;
          if (type === "vfs.download.progress") {
            const bytesDone = typeof payload.bytesDone === "number" ? payload.bytesDone : 0;
            const eventBytesTotal = typeof payload.bytesTotal === "number" ? payload.bytesTotal : 0;
            return {
              ...asset,
              phase: "downloading",
              ...resolveDownloadProgress(asset, bytesDone, eventBytesTotal),
            };
          }
          if (type === "vfs.download.complete") {
            const filesSkipped = typeof payload.filesSkipped === "number" ? payload.filesSkipped : 0;
            const filesOk = typeof payload.filesOk === "number" ? payload.filesOk : 0;
            const skipped = filesSkipped > 0 && filesOk === 0;
            return {
              ...asset,
              phase: skipped ? "skipped" : "completed",
              progressPct: 100,
              installed: !skipped,
              error: undefined,
              taskId: undefined,
            };
          }
          if (type === "vfs.download.failed") {
            return {
              ...asset,
              phase: "failed",
              error: typeof payload.error === "string" ? payload.error : "Download failed",
              taskId: undefined,
            };
          }
          if (type === "vfs.download.cancelled") {
            return {
              ...asset,
              phase: "cancelled",
              progressPct: null,
              taskId: undefined,
            };
          }
          return asset;
        }),
      );

      if (
        type === "vfs.download.complete"
        || type === "vfs.download.failed"
        || type === "vfs.download.cancelled"
      ) {
        taskToAssetId.current.delete(taskId);
        void refreshLocal(true);
      }
    });
  }, [host, refreshLocal]);

  const downloadAsset = useCallback(
    (assetId: string, overwrite = false) => {
      startDownload(assetId, overwrite);
    },
    [startDownload],
  );

  const cancelAsset = useCallback(
    async (assetId: string) => {
      const asset = assetsRef.current.find((item) => item.id === assetId);
      if (!asset) return;

      if (!asset.taskId) {
        if (!startingIds.current.has(assetId)) return;
        cancelOnStart.current.add(assetId);
        setAssets((prev) =>
          prev.map((item) =>
            item.id === assetId ? { ...item, phase: "cancelled", progressPct: null, error: undefined } : item,
          ),
        );
        return;
      }

      try {
        await host.vfsDownloadCancel(asset.taskId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Cancel failed");
      }
    },
    [host],
  );

  const removeAsset = useCallback(
    async (assetId: string) => {
      const asset = assetsRef.current.find((item) => item.id === assetId);
      if (!asset?.installed) return;
      if (!host.hasHostBridge()) {
        setError("Host bridge unavailable");
        return;
      }
      setBusy(true);
      setError("");
      try {
        await host.rpc<{ path?: string; localPath?: string; bytesRemoved?: number }>(
          "settingsModelsLocalRemove",
          {
            path: asset.remotePath,
            localPath: asset.localPath || undefined,
          },
        );
        await refreshLocal(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Remove failed");
        setBusy(false);
      }
    },
    [host, refreshLocal],
  );

  const downloadAll = useCallback(
    (overwrite = false) => {
      for (const asset of assetsRef.current) {
        if (!overwrite && asset.installed) continue;
        if (isActiveDownloadPhase(asset.phase)) continue;
        startDownload(asset.id, overwrite);
      }
    },
    [startDownload],
  );

  const installedCount = useMemo(
    () => assets.filter((asset) => asset.installed).length,
    [assets],
  );

  const activeDownloadCount = useMemo(
    () => assets.filter((asset) => asset.phase === "downloading").length,
    [assets],
  );

  const queuedCount = useMemo(
    () => assets.filter((asset) => asset.phase === "queued").length,
    [assets],
  );

  const downloadsCount = activeDownloadCount + queuedCount;
  const loadingSource: ModelsLoadSource = localLoading ? "local" : remoteLoading ? "remote" : "";

  return {
    modelsDir,
    vfsMount,
    serverUrl,
    remotePattern,
    probedListUrl,
    assets,
    busy,
    loadingSource,
    localLoading,
    remoteLoading,
    localReady,
    remoteReady,
    error,
    installedCount,
    activeDownloadCount,
    queuedCount,
    downloadsCount,
    queueOrder: EMPTY_DOWNLOAD_QUEUE,
    refreshStatus,
    refreshLocal,
    refreshRemote,
    downloadAsset,
    downloadAll,
    cancelAsset,
    removeAsset,
  };
}
