/**
 * Media URL resolution for filmstrip / transcript thumbs.
 *
 * Native + Chrome keep `rewriteLocalPath` (`file://`, pm-files, local-file).
 * Browser host (`VITE_CHAT_HOST=web`) must not emit `file://` — pm-pics registers
 * a VFS signed-get resolver instead.
 */
import { useEffect, useState } from "react";

import { isWebChatHost } from "./chatHost";
import { rewriteLocalPath } from "./markdownSetup";

export type WebMediaSrcResolvers = {
  /**
   * Optional sync URL (e.g. cached signed get). Return null/undefined to wait
   * for `resolve` or fall through.
   */
  peek?: (path: string) => string | null | undefined;
  /** Async resolver (pm-pics: `POST /api/vfs/sign-get` → `/api/vfs/get/home/…?vfst=`). */
  resolve?: (path: string) => Promise<string | null | undefined>;
};

let webResolvers: WebMediaSrcResolvers | null = null;

/** Host app (pm-pics) only — no-op / ignored when not `isWebChatHost()`. */
export function registerWebMediaSrcResolvers(next: WebMediaSrcResolvers | null): void {
  webResolvers = next;
}

export function getWebMediaSrcResolvers(): WebMediaSrcResolvers | null {
  return webResolvers;
}

/**
 * Sync media URL for `<img src>`.
 * On web: never returns `file://` for local paths (empty string → show glyph until async signs).
 */
export function resolveMediaSrc(path: string, fileOrigin = ""): string {
  const raw = String(path || "").trim();
  if (!raw) return "";
  if (/^(https?:|data:)/i.test(raw)) return raw;

  if (isWebChatHost()) {
    const peeked = webResolvers?.peek?.(raw);
    if (typeof peeked === "string" && peeked.trim()) return peeked.trim();
    // Same-origin public assets (demo fixtures, etc.)
    if (raw.startsWith("/") && !raw.startsWith("//") && !/^\/\.?tanit\//i.test(raw)) {
      return raw;
    }
    // Suppress file:// — useMediaSrc fills signed VFS URL.
    return "";
  }

  if (fileOrigin && /^[a-zA-Z]:[\\/]/.test(raw)) {
    return `${fileOrigin}/api/local-file?path=${encodeURIComponent(raw)}`;
  }
  if (raw.startsWith("/")) return raw;
  return rewriteLocalPath(raw);
}

/**
 * React hook: sync URL immediately, then upgrade via web async resolver when registered.
 * Native/Chrome: same as `resolveMediaSrc` (no async).
 */
export function useMediaSrc(path: string, fileOrigin = ""): string {
  const sync = resolveMediaSrc(path, fileOrigin);
  const [url, setUrl] = useState(sync);

  useEffect(() => {
    setUrl(sync);
    if (!isWebChatHost() || !path.trim()) return undefined;
    const resolve = webResolvers?.resolve;
    if (!resolve) return undefined;
    let cancelled = false;
    void resolve(path)
      .then((next) => {
        if (cancelled) return;
        const u = typeof next === "string" ? next.trim() : "";
        if (u) setUrl(u);
      })
      .catch(() => {
        /* keep sync / empty */
      });
    return () => {
      cancelled = true;
    };
  }, [path, fileOrigin, sync]);

  return url;
}
