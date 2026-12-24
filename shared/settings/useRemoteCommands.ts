import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CommandTagId } from "../command-tags";
import {
  buildRemoteCommandPack,
  mergeRemoteCommandPack,
  type RemoteCommandPack,
} from "../customCommands/remoteCommandCatalog";
import type { CustomCommandGroup } from "../customCommands/types";
import type { VfsDownloadEventPayload } from "../web/hostBridge";
import { DEFAULT_COMMAND_VFS_MOUNT, manifestFilenamesForMount } from "./vfsMounts";
import { downloadProgressPercent } from "./vfsRemoteList";
import { useVfsRemoteList } from "./useVfsRemoteList";
import { useVfsRemoteRead } from "./useVfsRemoteRead";

export type RemoteCommandsHost = {
  hasHostBridge: () => boolean;
  rpc: <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;
  vfsDownloadStart: (request: {
    mount?: string;
    remotePath: string;
    overwrite?: boolean;
  }) => Promise<{ taskId: string }>;
  vfsDownloadCancel: (taskId: string) => Promise<{ taskId: string; cancelRequested?: boolean }>;
  onVfsDownloadEvent: (listener: (type: string, payload: VfsDownloadEventPayload) => void) => () => void;
};

export type RemoteCommandPackState = RemoteCommandPack & {
  installed: boolean;
  localPath: string;
  localBytes: number;
  phase: "idle" | "loading" | "downloading" | "completed" | "failed" | "cancelled";
  progressPct: number | null;
  error?: string;
  taskId?: string;
};

const commandManifestNames = manifestFilenamesForMount(DEFAULT_COMMAND_VFS_MOUNT);

async function readPackManifest(
  readText: (mount: string, path: string, options?: { useCache?: boolean }) => Promise<string>,
  folder: string,
  useCache = true,
): Promise<string | null> {
  let lastError: unknown;
  for (const name of commandManifestNames) {
    const manifestPath = `${folder}/${name}`.replace(/\/+/g, "/");
    try {
      const json = await readText(DEFAULT_COMMAND_VFS_MOUNT, manifestPath, { useCache });
      if (json.trim()) return json;
      lastError = new Error(`${name} is empty`);
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  return null;
}

export function useRemoteCommands(host: RemoteCommandsHost) {
  const {
    vfsMount,
    serverUrl,
    localDir,
    probedListUrl,
    entries,
    localByPath,
    busy: listBusy,
    error: listError,
    refresh: refreshList,
  } = useVfsRemoteList(host, { mount: DEFAULT_COMMAND_VFS_MOUNT });
  const { readText, clearCache } = useVfsRemoteRead(host);
  const bustCacheRef = useRef(false);

  const [packs, setPacks] = useState<RemoteCommandPackState[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const taskToFolder = useRef(new Map<string, string>());
  const pendingInstall = useRef(new Map<string, (pack: RemoteCommandPack | null) => void>());
  const packsRef = useRef<RemoteCommandPackState[]>([]);

  useEffect(() => {
    packsRef.current = packs;
  }, [packs]);

  const refresh = useCallback(async () => {
    if (!host.hasHostBridge()) return;
    clearCache();
    bustCacheRef.current = true;
    await refreshList();
  }, [host, clearCache, refreshList]);

  useEffect(() => {
    if (!entries.length) {
      setPacks([]);
      return;
    }

    let cancelled = false;
    const useCache = !bustCacheRef.current;
    bustCacheRef.current = false;
    (async () => {
      setBusy(true);
      setError("");
      try {
        const directories = entries.filter((entry) => entry.kind === "directory");
        const loaded = await Promise.all(
          directories.map(async (entry) => {
            const baseState: RemoteCommandPackState = {
              folder: entry.path,
              document: {},
              meta: {
                title: entry.name || entry.path,
                description: "",
                tags: [],
                requirements: [],
                platforms: undefined,
                pricing: undefined,
                author: undefined,
                uuid: undefined,
              },
              remoteBytes: entry.bytes,
              installed: localByPath.get(entry.path)?.installed === true,
              localPath: localByPath.get(entry.path)?.localPath || "",
              localBytes: localByPath.get(entry.path)?.bytes || 0,
              phase: "loading",
              progressPct: null,
            };
            try {
              const json = await readPackManifest(readText, entry.path, useCache);
              const local = localByPath.get(entry.path);
              if (!json) {
                return {
                  ...baseState,
                  installed: local?.installed === true,
                  localPath: local?.localPath || "",
                  localBytes: local?.bytes || 0,
                  phase: "idle" as const,
                  progressPct: null,
                };
              }
              const pack = buildRemoteCommandPack(entry.path, json, entry.bytes);
              return {
                ...pack,
                installed: local?.installed === true,
                localPath: local?.localPath || "",
                localBytes: local?.bytes || 0,
                phase: "idle" as const,
                progressPct: null,
              };
            } catch (err) {
              return {
                ...baseState,
                phase: "failed" as const,
                error: err instanceof Error ? err.message : "Failed to read command manifest",
              };
            }
          }),
        );
        if (!cancelled) setPacks(loaded);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load remote commands");
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [entries, localByPath, readText]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    return host.onVfsDownloadEvent((type, payload) => {
      const taskId = typeof payload.taskId === "string" ? payload.taskId : "";
      const folder = taskToFolder.current.get(taskId);
      if (!folder) return;

      setPacks((prev) =>
        prev.map((pack) => {
          if (pack.folder !== folder) return pack;
          if (type === "vfs.download.progress") {
            const bytesDone = typeof payload.bytesDone === "number" ? payload.bytesDone : 0;
            const bytesTotal = typeof payload.bytesTotal === "number" ? payload.bytesTotal : pack.remoteBytes;
            return {
              ...pack,
              phase: "downloading",
              progressPct: downloadProgressPercent(bytesDone, bytesTotal),
            };
          }
          if (type === "vfs.download.complete") {
            return { ...pack, phase: "completed", progressPct: 100, installed: true, error: undefined, taskId: undefined };
          }
          if (type === "vfs.download.failed") {
            return {
              ...pack,
              phase: "failed",
              error: typeof payload.error === "string" ? payload.error : "Download failed",
              taskId: undefined,
            };
          }
          if (type === "vfs.download.cancelled") {
            return { ...pack, phase: "cancelled", progressPct: null, taskId: undefined };
          }
          return pack;
        }),
      );

      if (type === "vfs.download.complete") {
        const resolver = pendingInstall.current.get(folder);
        const pack = packsRef.current.find((item) => item.folder === folder) || null;
        if (resolver) resolver(pack);
        pendingInstall.current.delete(folder);
        taskToFolder.current.delete(taskId);
        void refreshList();
      }
      if (type === "vfs.download.failed" || type === "vfs.download.cancelled") {
        const resolver = pendingInstall.current.get(folder);
        if (resolver) resolver(null);
        pendingInstall.current.delete(folder);
        taskToFolder.current.delete(taskId);
      }
    });
  }, [host, refreshList]);

  const installPack = useCallback(
    async (folder: string, overwrite = false): Promise<RemoteCommandPack | null> => {
      const pack = packs.find((item) => item.folder === folder);
      if (!pack || pack.phase === "downloading") return null;
      if (!host.hasHostBridge()) {
        setError("Host bridge unavailable");
        return null;
      }
      setBusy(true);
      setError("");
      try {
        if (pack.installed && !overwrite) return pack;
        const started = await host.vfsDownloadStart({
          mount: vfsMount || DEFAULT_COMMAND_VFS_MOUNT,
          remotePath: folder,
          overwrite,
        });
        taskToFolder.current.set(started.taskId, folder);
        setPacks((prev) =>
          prev.map((item) =>
            item.folder === folder
              ? { ...item, phase: "downloading", progressPct: 0, error: undefined, taskId: started.taskId }
              : item,
          ),
        );
        return await new Promise<RemoteCommandPack | null>((resolve) => {
          pendingInstall.current.set(folder, (installedPack) => resolve(installedPack));
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Install failed to start");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [host, packs, vfsMount],
  );

  const installedCount = useMemo(() => packs.filter((pack) => pack.installed).length, [packs]);

  return {
    vfsMount,
    serverUrl,
    localDir,
    probedListUrl,
    packs,
    busy: busy || listBusy,
    error: error || listError,
    installedCount,
    refresh,
    installPack,
  };
}

export type { RemoteCommandPack };
