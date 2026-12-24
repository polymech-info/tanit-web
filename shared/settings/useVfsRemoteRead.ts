import { useCallback, useRef } from "react";

import type { VfsReadTextReply } from "./vfsRemoteList";

export type VfsRemoteReadHost = {
  hasHostBridge: () => boolean;
  rpc: <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;
};

const readMethods = ["settingsVfsReadText"] as const;

export function useVfsRemoteRead(host: VfsRemoteReadHost) {
  const cacheRef = useRef(new Map<string, string>());

  const cacheKey = (mount: string, path: string) => `${mount}:${path}`;

  const readText = useCallback(
    async (mount: string, path: string, options?: { useCache?: boolean }) => {
      const useCache = options?.useCache !== false;
      const key = cacheKey(mount, path);
      if (useCache && cacheRef.current.has(key)) {
        return cacheRef.current.get(key) || "";
      }
      if (!host.hasHostBridge()) {
        throw new Error("Host bridge unavailable");
      }

      let lastError: unknown;
      for (const method of readMethods) {
        try {
          const reply = await host.rpc<VfsReadTextReply>(method, { mount, path });
          const text = typeof reply.text === "string" ? reply.text : "";
          cacheRef.current.set(key, text);
          return text;
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError instanceof Error ? lastError : new Error("VFS read failed");
    },
    [host],
  );

  const invalidate = useCallback((mount: string, path: string) => {
    cacheRef.current.delete(cacheKey(mount, path));
  }, []);

  const clearCache = useCallback(() => {
    cacheRef.current.clear();
  }, []);

  return { readText, invalidate, clearCache };
}
