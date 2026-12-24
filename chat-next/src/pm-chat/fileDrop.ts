import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { isChromeChatHost, isWebChatHost, postToChromeHost } from "./chatHost";
import { hasWebProviderHost, postHost } from "./hostBridge";
import { usePmChatStore } from "./pmChatStore";
import { importWebChatFiles } from "./webHost";
import { hitVideoWellAt } from "./workflows/wellAssign";

/**
 * HTML5 `DataTransfer` (e.g. `files`, custom MIME) is unreliable for drags that originate from
 * embedded Windows shell views (`IExplorerBrowser` / custom file-panel tree). Those paths are
 * delivered on the Win32 side via `CF_HDROP` / `IDropTarget` on the WebView2 surface
 * (`ChatWebPanel.cpp`), and also as `text/plain` + `text/uri-list` when the source decorated the
 * `IDataObject`. Both merge into chat context the same way as `postHost({ kind: "addContextPaths" })`.
 */

function pushPathsFromTextBlock(raw: string, out: string[]) {
  for (const line of String(raw).split(/[\r\n]+/u)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    if (/^file:/i.test(t)) {
      let p = t.replace(/^file:\/\/\//i, "");
      if (p.startsWith("///")) p = p.slice(2);
      p = decodeURIComponent(p.replace(/^\//, ""));
      if (/^[A-Za-z]:\//.test(p)) p = p.replace(/\//g, "\\");
      if (p) out.push(p);
    } else if (/^[A-Za-z]:[\\/]/.test(t)) {
      out.push(t);
    }
  }
}

export function collectPathsFromDataTransfer(dt: DataTransfer | null | undefined): string[] {
  if (!dt) return [];
  const out: string[] = [];
  if (dt.files?.length) {
    for (let i = 0; i < dt.files.length; i += 1) {
      const f = dt.files[i] as File & { path?: string };
      if (f?.path) out.push(String(f.path));
    }
  }
  const plain = dt.getData("text/plain") || "";
  for (const line of String(plain).split(/[\r\n]+/u)) {
    const t = line.trim();
    if (t && /^[A-Za-z]:[\\/]/.test(t)) out.push(t);
  }
  const uris = dt.getData("text/uri-list") || "";
  pushPathsFromTextBlock(uris, out);

  /* WebView2 / Shell sometimes expose paths only on custom MIME types at drop time. */
  try {
    const typeList = Array.from(dt.types ?? []);
    for (let i = 0; i < typeList.length; i += 1) {
      const ty = typeList[i];
      if (!ty || ty === "Files" || ty === "text/plain" || ty === "text/uri-list") continue;
      let raw: string;
      try {
        raw = dt.getData(ty);
      } catch {
        continue;
      }
      if (typeof raw === "string" && raw.trim()) pushPathsFromTextBlock(raw, out);
    }
  } catch {
    /* */
  }

  const seen = new Set<string>();
  const norm = (s: string) => String(s).replace(/\//g, "\\").toLowerCase();
  return out
    .map((x) => String(x).trim())
    .filter((x) => x.length > 0)
    .filter((x) => {
      const k = norm(x);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

function droppedFiles(dt: DataTransfer | null | undefined): File[] {
  if (!dt?.files?.length) return [];
  const out: File[] = [];
  for (let i = 0; i < dt.files.length; i += 1) {
    const file = dt.files[i];
    if (file) out.push(file);
  }
  return out;
}

let claimedDropKey = "";
let claimedDropAt = 0;

function claimDrop(key: string): boolean {
  const now = Date.now();
  if (key === claimedDropKey && now - claimedDropAt < 800) return false;
  claimedDropKey = key;
  claimedDropAt = now;
  return true;
}

/** Explorer drops into Chrome have file bytes and no filesystem path. Copy them into chat-paste. */
async function chromePathsForDroppedFiles(files: File[]): Promise<string[]> {
  const paths: string[] = [];
  for (const file of files) {
    const raw = await postToChromeHost({ kind: "contextImportUrl" });
    const reply = raw as { url?: string; token?: string } | undefined;
    const url = typeof reply?.url === "string" ? reply.url : "";
    if (!url) continue;
    const token = typeof reply?.token === "string" ? reply.token : "";
    const name = file.name && file.name !== "image.png" ? file.name : "drop.bin";
    try {
      const endpoint = url.split("?")[0] ?? url;
      const res = await fetch(`${endpoint}?name=${encodeURIComponent(name)}`, {
        method: "POST",
        headers: token ? { "X-Tanit-Session": token } : undefined,
        body: file,
      });
      const data = (await res.json()) as { path?: string };
      if (typeof data.path === "string" && data.path) paths.push(data.path);
    } catch {
      /* the next file still uploads */
    }
  }
  return paths;
}

function acceptContextPaths(paths: string[], x: number, y: number): void {
  if (!paths.length) return;
  usePmChatStore.getState().applyContextDrop(paths, x, y);
  // Chrome / browser hosts update the filmstrip locally; desktop echoes via postHost.
  if (isChromeChatHost() || isWebChatHost()) usePmChatStore.getState().appendContextExtraPaths(paths);
  else postHost({ kind: "addContextPaths", paths });
  usePmChatStore.getState().setVideoWellDropTarget(null);
}

export function isFileLikeExternalDrag(
  e: { readonly dataTransfer: DataTransfer | null } | null | undefined,
): boolean {
  const dt = e?.dataTransfer;
  if (!dt) return false;
  const types = Array.from(dt.types);
  if (types.includes("Files") || types.includes("text/uri-list")) return true;
  try {
    for (let i = 0; i < dt.items.length; i += 1) {
      if (dt.items[i]?.kind === "file") return true;
    }
  } catch {
    /* */
  }
  return false;
}

type CssRect = { left: number; top: number; right: number; bottom: number };

function postDropZoneClientRect(kind: string, rect: CssRect | null) {
  if (!hasWebProviderHost()) return;
  postHost({ kind, rect });
}

function rectHitTest(el: HTMLElement | null, e: { clientX: number; clientY: number }): boolean {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}

/**
 * Scoped file-drop zone for chat context (film strip, composer, …).
 * Publishes bounds for Win32 `CF_HDROP` hit-testing and handles HTML5 drops via capture listeners.
 */
export function useContextFileDropZone(options: {
  active?: boolean;
  clientRectKind: "filmStripClientRect" | "composerClientRect" | "pickDialogClientRect";
  hostDragOverKind: "hostFilmStripDragOver" | "hostComposerDragOver" | "hostPickDialogDragOver";
  syncDeps?: unknown[];
}): { dropZoneRef: RefObject<HTMLDivElement>; dragOver: boolean } {
  const { active = true, clientRectKind, hostDragOverKind, syncDeps = [] } = options;
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);

  useLayoutEffect(() => {
    if (!active || !hasWebProviderHost()) {
      postDropZoneClientRect(clientRectKind, null);
      return undefined;
    }
    const sync = () => {
      const el = dropZoneRef.current;
      if (!el) {
        postDropZoneClientRect(clientRectKind, null);
        return;
      }
      const r = el.getBoundingClientRect();
      postDropZoneClientRect(clientRectKind, {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
      });
    };
    sync();
    const el = dropZoneRef.current;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    if (el && ro) ro.observe(el);
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync, true);
      postDropZoneClientRect(clientRectKind, null);
    };
  }, [active, clientRectKind, ...syncDeps]);

  useEffect(() => {
    const onDragEnd = () => setDragOver(false);
    window.addEventListener("dragend", onDragEnd);
    return () => window.removeEventListener("dragend", onDragEnd);
  }, []);

  useEffect(() => {
    if (!hasWebProviderHost()) return undefined;
    const w = window as Window & {
      chrome?: {
        webview?: {
          addEventListener?: typeof window.addEventListener;
          removeEventListener?: typeof window.removeEventListener;
        };
      };
    };
    const webview = w.chrome?.webview;
    if (!webview?.addEventListener) return undefined;
    const onMsg = (ev: MessageEvent) => {
      let raw: unknown = ev?.data;
      if (raw == null) return;
      if (typeof raw !== "string") {
        try {
          raw = JSON.stringify(raw);
        } catch {
          return;
        }
      }
      try {
        const o = JSON.parse(String(raw)) as Record<string, unknown>;
        if (o?.kind === hostDragOverKind) {
          setDragOver(!!o.over);
          if (hostDragOverKind === "hostFilmStripDragOver") {
            const x = typeof o.x === "number" ? o.x : null;
            const y = typeof o.y === "number" ? o.y : null;
            usePmChatStore.getState().setVideoWellDropTarget(
              o.over && x != null && y != null ? hitVideoWellAt(x, y) : null,
            );
          }
        }
        if (hostDragOverKind === "hostFilmStripDragOver" && o?.kind === "hostContextDrop") {
          const x = typeof o.x === "number" ? o.x : 0;
          const y = typeof o.y === "number" ? o.y : 0;
          const paths = Array.isArray(o.paths)
            ? o.paths.map((p) => String(p || "").trim()).filter(Boolean)
            : [];
          if (paths.length) usePmChatStore.getState().applyContextDrop(paths, x, y);
          usePmChatStore.getState().setVideoWellDropTarget(null);
        }
      } catch {
        /* ignore */
      }
    };
    webview.addEventListener("message", onMsg as EventListener);
    return () => webview.removeEventListener?.("message", onMsg as EventListener);
  }, [hostDragOverKind]);

  useLayoutEffect(() => {
    if (!active || !hasWebProviderHost()) return undefined;
    let lastInside = false;
    const onWinDragOver = (e: DragEvent) => {
      const inside = rectHitTest(dropZoneRef.current, e);
      if (inside !== lastInside) {
        lastInside = inside;
        setDragOver(inside);
      }
      const well = inside ? hitVideoWellAt(e.clientX, e.clientY) : null;
      usePmChatStore.getState().setVideoWellDropTarget(well);
      if (!inside) return;
      if (!isFileLikeExternalDrag(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onWinDrop = (e: DragEvent) => {
      lastInside = false;
      setDragOver(false);
      if (!rectHitTest(dropZoneRef.current, e)) {
        usePmChatStore.getState().setVideoWellDropTarget(null);
        return;
      }
      const paths = collectPathsFromDataTransfer(e.dataTransfer);
      const files = droppedFiles(e.dataTransfer);
      if (paths.length === 0 && files.length === 0 && !isFileLikeExternalDrag(e)) {
        usePmChatStore.getState().setVideoWellDropTarget(null);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const key = `${e.clientX},${e.clientY}:${paths.join("|")}:${files.map((f) => `${f.name}\0${f.size}`).join("|")}`;
      if (!claimDrop(key)) {
        usePmChatStore.getState().setVideoWellDropTarget(null);
        return;
      }
      if (paths.length) {
        acceptContextPaths(paths, e.clientX, e.clientY);
        return;
      }
      if (files.length && (isChromeChatHost() || isWebChatHost())) {
        const x = e.clientX;
        const y = e.clientY;
        const importFiles = isWebChatHost()
          ? importWebChatFiles(files)
          : chromePathsForDroppedFiles(files);
        void importFiles.then((imported) => acceptContextPaths(imported, x, y));
        return;
      }
      usePmChatStore.getState().setVideoWellDropTarget(null);
    };
    window.addEventListener("dragover", onWinDragOver, true);
    window.addEventListener("drop", onWinDrop, true);
    return () => {
      window.removeEventListener("dragover", onWinDragOver, true);
      window.removeEventListener("drop", onWinDrop, true);
    };
  }, [active]);

  return { dropZoneRef, dragOver };
}

/** Capture-phase window listeners so drops on nested elements do not navigate. */
export function installContextFileDrop(): () => void {
  const onDragEnter = (e: DragEvent) => {
    if (!isFileLikeExternalDrag(e)) return;
    e.preventDefault();
  };
  const onDragOver = (e: DragEvent) => {
    if (!isFileLikeExternalDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (e: DragEvent) => {
    if (!isFileLikeExternalDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const paths = collectPathsFromDataTransfer(e.dataTransfer);
    const files = droppedFiles(e.dataTransfer);
    if (paths.length && hasWebProviderHost()) {
      if (isChromeChatHost() || isWebChatHost()) usePmChatStore.getState().appendContextExtraPaths(paths);
      else postHost({ kind: "addContextPaths", paths });
      return;
    }
    if (files.length && isWebChatHost()) {
      void importWebChatFiles(files).then((imported) => {
        if (imported.length) usePmChatStore.getState().appendContextExtraPaths(imported);
      });
    }
  };
  window.addEventListener("dragenter", onDragEnter, true);
  window.addEventListener("dragover", onDragOver, true);
  window.addEventListener("drop", onDrop, true);
  return () => {
    window.removeEventListener("dragenter", onDragEnter, true);
    window.removeEventListener("dragover", onDragOver, true);
    window.removeEventListener("drop", onDrop, true);
  };
}
