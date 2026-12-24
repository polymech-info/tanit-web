import { clipSelectedText } from "@pm/shared/inspect/selectedTextPrompt";

/** Compile-time chat host. Dev server, in-app WebView, Chrome side panel, and browser HTTP (pm-pics). */

export type ChatHostKind = "dev" | "webview" | "chrome" | "web";

export const TANIT_CHAT_HOST_SOURCE = "tanit-chat";

export function chatHostKind(): ChatHostKind {
  const raw = import.meta.env.VITE_CHAT_HOST;
  if (raw === "chrome" || raw === "webview" || raw === "dev" || raw === "web") return raw;
  return "dev";
}

export function isChromeChatHost(): boolean {
  return chatHostKind() === "chrome";
}

/** Browser host: HTTP → `/api/tanit` (or registered transport). Chrome / WebView2 unchanged. */
export function isWebChatHost(): boolean {
  return chatHostKind() === "web";
}

export type ChromeHostLink = "disconnected" | "connected";

let chromeHostLink: ChromeHostLink = "disconnected";
let chromeResuming = false;
const chromeHostLinkListeners = new Set<() => void>();

export function getChromeHostLink(): ChromeHostLink {
  return chromeHostLink;
}

export function getChromeResuming(): boolean {
  return chromeResuming;
}

function notifyChromeHostLink(): void {
  for (const listener of chromeHostLinkListeners) listener();
}

export function setChromeHostLink(next: ChromeHostLink): void {
  if (!isChromeChatHost()) return;
  const linkChanged = chromeHostLink !== next;
  const resumeChanged = next === "connected" && chromeResuming;
  if (!linkChanged && !resumeChanged) return;
  chromeHostLink = next;
  if (next === "connected") chromeResuming = false;
  notifyChromeHostLink();
}

/** A prompt, `@`, or `/` is bringing the host back after idle. */
export function noteChromeResume(): void {
  if (!isChromeChatHost() || chromeHostLink === "connected" || chromeResuming) return;
  chromeResuming = true;
  notifyChromeHostLink();
}

export function clearChromeResume(): void {
  if (!chromeResuming) return;
  chromeResuming = false;
  notifyChromeHostLink();
}

export function subscribeChromeHostLink(listener: () => void): () => void {
  chromeHostLinkListeners.add(listener);
  return () => chromeHostLinkListeners.delete(listener);
}

export function chromeHostLinkFromStatus(status: unknown): ChromeHostLink {
  const row = status && typeof status === "object"
    ? status as { nativeHost?: unknown; agent?: unknown }
    : { nativeHost: status };
  if (row.agent === "disconnected") return "disconnected";
  if (row.nativeHost === "connected" || row.agent === "connected") return "connected";
  return "disconnected";
}

type ChromeSend = (message: unknown) => Promise<unknown>;

export function chromeRuntimeSend(): ChromeSend | null {
  if (!isChromeChatHost() || typeof window === "undefined") return null;
  const runtime = (
    window as Window & { chrome?: { runtime?: { sendMessage?: ChromeSend } } }
  ).chrome?.runtime;
  if (typeof runtime?.sendMessage !== "function") return null;
  return runtime.sendMessage.bind(runtime);
}

function localPathFromHref(href: string): string | null {
  if (!href || href === "#" || href.startsWith("#")) return null;
  if (/^(https?|javascript|chrome-extension|chrome|about|mailto|tanit):/i.test(href)) return null;
  if (href.startsWith("file:")) {
    try {
      const pathname = decodeURIComponent(new URL(href).pathname);
      const stripped = pathname.replace(/^\/+/, "");
      return /^[A-Za-z]:/.test(stripped) ? stripped.replace(/\//g, "\\") : stripped;
    } catch {
      return null;
    }
  }
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

export function openChromeTab(url: string): void {
  const trimmed = url.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return;
  const tabs = (
    window as Window & { chrome?: { tabs?: { create?: (props: { url: string }) => void } } }
  ).chrome?.tabs;
  if (typeof tabs?.create === "function") {
    tabs.create({ url: trimmed });
    return;
  }
  void postToChromeHost({ kind: "openUrlDefault", url: trimmed });
}

/** http(s) anchors stay out of the side panel and open as a normal Chrome tab. */
export function installChromeLinkCapture(): void {
  if (!isChromeChatHost() || typeof document === "undefined") return;
  document.addEventListener(
    "click",
    (ev) => {
      const target = ev.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a");
      if (!anchor) return;
      const href = (anchor.getAttribute("href") ?? "").trim();
      if (href.startsWith("http://") || href.startsWith("https://")) {
        ev.preventDefault();
        ev.stopPropagation();
        openChromeTab(href);
        return;
      }
      const filePath = localPathFromHref(href);
      if (!filePath) return;
      ev.preventDefault();
      ev.stopPropagation();
      const kind = ev.shiftKey
        ? "openPathDefault"
        : (ev.ctrlKey || ev.metaKey)
          ? "openPathFullscreen"
          : "openPathInternal";
      void postToChromeHost({ kind, path: filePath }).catch(() => {});
    },
    true,
  );
}

export async function readChromePageSelection(): Promise<{ text: string; source: string }> {
  try {
    const reply = await postToChromeHost({ kind: "pageSelectionGet" }) as { text?: unknown; title?: unknown };
    return {
      text: clipSelectedText(reply?.text),
      source: typeof reply?.title === "string" ? reply.title : "",
    };
  } catch {
    return { text: "", source: "" };
  }
}

export function postToChromeHost(message: Record<string, unknown>): Promise<unknown> {
  const send = chromeRuntimeSend();
  if (!send) return Promise.reject(new Error("extension runtime unavailable"));
  return send({ source: TANIT_CHAT_HOST_SOURCE, ...message });
}

type ChromeRuntimePort = {
  onMessage: { addListener: (cb: (message: unknown) => void) => void };
  onDisconnect: { addListener: (cb: () => void) => void };
};

const CHROME_PORT_RETRY_BASE_MS = 1000;
const CHROME_PORT_RETRY_MAX_MS = 30_000;

/** Long-lived channel for host pushes (stream deltas). Request/reply stays on sendMessage. */
export function connectChromeEvents(onMessage: (message: unknown) => void): void {
  if (!isChromeChatHost() || typeof window === "undefined") return;
  const runtime = (
    window as Window & {
      chrome?: { runtime?: { connect?: (info: { name: string }) => ChromeRuntimePort } };
    }
  ).chrome?.runtime;
  if (typeof runtime?.connect !== "function") return;
  const connect = runtime.connect.bind(runtime);
  let retryMs = CHROME_PORT_RETRY_BASE_MS;
  const schedule = () => {
    const wait = retryMs;
    retryMs = Math.min(retryMs * 2, CHROME_PORT_RETRY_MAX_MS);
    window.setTimeout(open, wait);
  };
  const open = () => {
    let port: ChromeRuntimePort;
    try {
      port = connect({ name: "tanit-chat" });
    } catch {
      schedule();
      return;
    }
    port.onMessage.addListener((message) => {
      retryMs = CHROME_PORT_RETRY_BASE_MS;
      onMessage(message);
    });
    port.onDisconnect.addListener(() => {
      setChromeHostLink("disconnected");
      schedule();
    });
  };
  open();
}
