import { isChromeChatHost, isWebChatHost, postToChromeHost } from "./chatHost";
import { callProviderRpc, hasWebProviderHost, postHost } from "./hostBridge";
import { usePmChatStore } from "./pmChatStore";
import { importWebChatFiles } from "./webHost";

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

function collectImageFilesFromClipboard(dt: DataTransfer | null | undefined): File[] {
  if (!dt) return [];
  const out: File[] = [];
  const seen = new Set<string>();
  const keyOf = (f: File) => `${f.name}\0${f.size}\0${f.type}`;
  if (dt.files?.length) {
    for (let i = 0; i < dt.files.length; i += 1) {
      const f = dt.files[i]!;
      if (!f.type.startsWith("image/")) continue;
      const k = keyOf(f);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(f);
    }
  }
  for (let i = 0; i < dt.items.length; i += 1) {
    const it = dt.items[i]!;
    if (it.kind !== "file" || !it.type.startsWith("image/")) continue;
    const f = it.getAsFile();
    if (!f) continue;
    const k = keyOf(f);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  return out;
}

/** DOM or React synthetic paste: only `clipboardData` + `preventDefault` are used. */
export type ClipboardPasteLike = {
  clipboardData: DataTransfer | null;
  preventDefault(): void;
};

/** True when the clipboard contains image file(s) (sync check for paste routing). */
export function clipboardHasImages(dt: DataTransfer | null | undefined): boolean {
  return collectImageFilesFromClipboard(dt).length > 0;
}

/**
 * Paste images into chat context (same destination as drag-drop / filmstrip).
 * When handled, calls `preventDefault` so image bytes are not pasted into the prompt.
 */
export async function tryAddClipboardImagesToChatContext(e: ClipboardPasteLike): Promise<boolean> {
  if (!hasWebProviderHost()) return false;
  const files = collectImageFilesFromClipboard(e.clipboardData);
  if (!files.length) return false;

  const paths: string[] = [];
  const blobs: File[] = [];
  for (const f of files) {
    const withPath = f as File & { path?: string };
    if (typeof withPath.path === "string" && /^[A-Za-z]:[\\/]/.test(withPath.path)) {
      paths.push(String(withPath.path).replace(/\//g, "\\"));
    } else {
      blobs.push(f);
    }
  }

  if (blobs.length && isWebChatHost()) {
    paths.push(...(await importWebChatFiles(blobs)));
  } else if (blobs.length && isChromeChatHost()) {
    for (const f of blobs) {
      const raw = await postToChromeHost({ kind: "contextImportUrl" });
      const reply = raw as { url?: string; token?: string; error?: string } | undefined;
      const url = typeof reply?.url === "string" ? reply.url : "";
      if (!url) continue;
      const name = f.name && !/^image\./i.test(f.name) ? f.name : "paste.png";
      const token = typeof reply?.token === "string" ? reply.token : "";
      try {
        const endpoint = url.split("?")[0] ?? url;
        const res = await fetch(`${endpoint}?name=${encodeURIComponent(name)}`, {
          method: "POST",
          headers: token ? { "X-Tanit-Session": token } : undefined,
          body: f,
        });
        const data = (await res.json()) as { path?: string };
        if (typeof data.path === "string" && data.path) paths.push(data.path);
      } catch {
        /* next file */
      }
    }
  } else {
    for (const f of blobs) {
      const mime = f.type && f.type.startsWith("image/") ? f.type : "image/png";
      let buf: ArrayBuffer;
      try {
        buf = await f.arrayBuffer();
      } catch {
        continue;
      }
      if (!buf.byteLength) continue;
      const base64 = arrayBufferToBase64(buf);
      const res = await callProviderRpc({ method: "saveChatPastedImage", mime, base64 });
      if (res.ok && res.data && typeof (res.data as { path?: unknown }).path === "string") {
        paths.push((res.data as { path: string }).path);
      }
    }
  }

  if (!paths.length) return false;
  if (isChromeChatHost() || isWebChatHost()) usePmChatStore.getState().appendContextExtraPaths(paths);
  else postHost({ kind: "addContextPaths", paths });
  e.preventDefault();
  return true;
}
