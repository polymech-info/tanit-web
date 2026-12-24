import { useCallback, useState } from "react";

import { defaultPatternForMount } from "./vfsMounts";
import type { VfsLocalStatusReply, VfsRemoteListReply } from "./vfsRemoteList";
import { formatVfsLsUrl } from "./vfsPathUtils";

export type VfsRemoteListHost = {
  hasHostBridge: () => boolean;
  rpc: <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;
};

export type UseVfsRemoteListOptions = {
  mount: string;
  path?: string;
  pattern?: string;
};

const remoteListMethods = ["settingsVfsRemoteList", "settingsModelsRemoteList"] as const;
const localStatusMethods = ["settingsVfsLocalStatus", "settingsModelsLocalStatus"] as const;

async function rpcFirst<T>(
  host: VfsRemoteListHost,
  methods: readonly string[],
  payload: Record<string, unknown>,
): Promise<T> {
  let lastError: unknown;
  for (const method of methods) {
    try {
      return await host.rpc<T>(method, payload);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("VFS RPC failed");
}

export function useVfsRemoteList(host: VfsRemoteListHost, options: UseVfsRemoteListOptions) {
  const { mount, path = "" } = options;
  const pattern = options.pattern ?? defaultPatternForMount(mount);

  const [vfsMount, setVfsMount] = useState(mount);
  const [serverUrl, setServerUrl] = useState("");
  const [remotePattern, setRemotePattern] = useState(pattern);
  const [localDir, setLocalDir] = useState("");
  const [probedListUrl, setProbedListUrl] = useState("");
  const [entries, setEntries] = useState<VfsRemoteListReply["entries"]>([]);
  const [localByPath, setLocalByPath] = useState<Map<string, VfsLocalStatusReply["entries"][number]>>(
    () => new Map(),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async (pathsForLocalStatus?: string[]) => {
    if (!host.hasHostBridge()) return;
    setBusy(true);
    setError("");
    try {
      const remoteReply = await rpcFirst<VfsRemoteListReply>(host, remoteListMethods, {
        mount,
        path,
        pattern,
      });
      const remoteEntries = remoteReply.entries || [];
      const paths = pathsForLocalStatus ?? remoteEntries.map((entry) => entry.path);

      let localReply: VfsLocalStatusReply | null = null;
      if (paths.length) {
        try {
          localReply = await rpcFirst<VfsLocalStatusReply>(host, localStatusMethods, {
            mount,
            paths,
          });
        } catch {
          localReply = null;
        }
      }

      const nextMount = remoteReply.mount || localReply?.mount || mount;
      const nextServerUrl = remoteReply.serverUrl || localReply?.serverUrl || "";
      setVfsMount(nextMount);
      setServerUrl(nextServerUrl);
      setRemotePattern(remoteReply.pattern || pattern);
      setLocalDir(localReply?.localDir || localReply?.modelsDir || "");
      setProbedListUrl(
        nextServerUrl ? formatVfsLsUrl(nextServerUrl, nextMount, remoteReply.path || path, true) : "",
      );
      setEntries(remoteEntries);
      setLocalByPath(new Map((localReply?.entries || []).map((entry) => [entry.path, entry])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh remote list");
    } finally {
      setBusy(false);
    }
  }, [host, mount, path, pattern]);

  return {
    vfsMount,
    serverUrl,
    remotePattern,
    localDir,
    probedListUrl,
    entries,
    localByPath,
    busy,
    error,
    refresh,
  };
}
