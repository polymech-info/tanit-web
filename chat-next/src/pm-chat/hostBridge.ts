/** WebView2 postMessage + provider RPC (ported from ref/main.js). */

import {
  deleteSessionLocal,
  listSessionsMetaLocal,
  loadSessionFullLocal,
  saveSessionFullLocal,
  type StoredChatSession,
} from "@pm/shared/chat/chatSessionStorage";
import { searchStoredChatSessions } from "@pm/shared/chat/chatSessionSearch";
import {
  collectSessionArtifactCandidates,
  searchArtifactCandidates,
} from "@pm/shared/chat/artifactSearch";
import {
  attachHostMessageListener,
  deliverHostMessage,
  createRunIpcActionDevResult,
  createRunIpcTreeDevResult,
  createProviderRpcClient,
  hasWebviewHost,
  installPolyMechHostApi,
  normalizePixlwizCreditPayload,
  postToHost,
  type PixlwizCreditPayload,
  type ProviderRpcRequest,
  type ProviderRpcResult,
} from "@pm/shared/web/hostBridge";
import { applyHostColorScheme } from "@pm/shared/theme/colorScheme";
import { appendChromeDebugLine, installChromeConsoleCapture } from "./chromeDebugLog";
import {
  chromeHostLinkFromStatus,
  connectChromeEvents,
  installChromeLinkCapture,
  clearChromeResume,
  isChromeChatHost,
  isWebChatHost,
  postToChromeHost,
  setChromeHostLink,
} from "./chatHost";
import { handleWebHostPost } from "./webHost";

const LOG_RPC = "[pm-chat:rpc]";
export const pmHost = installPolyMechHostApi();

function logRpc(...args: unknown[]): void {
  if (typeof console !== "undefined" && typeof console.log === "function") console.log(LOG_RPC, ...args);
}

export type { ProviderRpcResult } from "@pm/shared/web/hostBridge";

export function hasWebProviderHost(): boolean {
  return hasWebviewHost() || isChromeChatHost() || isWebChatHost();
}

export function postHost(msg: Record<string, unknown>): void {
  const kind = String(msg?.kind ?? "");
  if (kind === "consentReply" || kind === "aiConsentReviewRequest" || kind === "openSettingsForConsent") {
    console.log("[consent-bridge] host → postHost", kind, {
      reqId: (msg as { reqId?: unknown }).reqId,
      decision: (msg as { decision?: unknown }).decision,
      hasWebview: hasWebviewHost(),
    });
  }
  // Runtime WebView2 wins over compile-time host (native embed).
  if (hasWebviewHost()) {
    postToHost(msg);
    return;
  }
  if (isChromeChatHost()) {
    const outbound = { ...msg };
    if (kind === "send" || kind === "stop") outbound.chromeHost = true;
    void postToChromeHost(outbound)
      .then((raw) => {
        onChromeHostReply(kind, msg, raw);
      })
      .catch((error: unknown) => {
        onChromeHostFailure(kind, msg, error);
      });
    return;
  }
  if (isWebChatHost()) {
    handleWebHostPost(msg);
  }
}

// ── `kind: "ready"` → Win32 `splash_on_chat_composer_ready` (10s watchdog) ──
// WebView2 can expose `chrome.webview` slightly after our first React effect; a
// one-shot `postHost({ kind: "ready" })` may hit the console fallback and never
// reach the host, which then hits the composer load timeout and exits.

let composerReadyPosted = false;
let composerReadyInterval: ReturnType<typeof setInterval> | null = null;

function tryPostComposerReady(): boolean {
  if (isChromeChatHost()) {
    void postToChromeHost({ kind: "ready" }).catch(() => {
      /* Side panel can open before the service worker answers. */
    });
    composerReadyPosted = true;
    return true;
  }
  if (isWebChatHost()) {
    // No native watchdog — mark ready once pmChat API is installed.
    if (!(window as Window & { pmChat?: unknown }).pmChat) return false;
    composerReadyPosted = true;
    return true;
  }
  const w = window as Window & { chrome?: { webview?: { postMessage?: (s: string) => void } } };
  if (!w.chrome?.webview?.postMessage) return false;
  // HomePage mounts before `window.pmChat`; ready must fire after the bridge exists
  // or native FlushContextToWeb's setStatus is a no-op.
  if (!(w as Window & { pmChat?: unknown }).pmChat) return false;
  w.chrome.webview.postMessage(JSON.stringify({ kind: "ready" }));
  composerReadyPosted = true;
  if (composerReadyInterval !== null) {
    clearInterval(composerReadyInterval);
    composerReadyInterval = null;
  }
  return true;
}

/** Notify native host that the chat shell is live (`ChatWebPanel` `kind == "ready"`). Retries until postMessage works or timeout. */
export function postComposerReadyToHost(): void {
  if (composerReadyPosted) return;
  if (tryPostComposerReady()) return;

  if (composerReadyInterval !== null) return;
  const deadline = Date.now() + 12_000;
  composerReadyInterval = setInterval(() => {
    if (tryPostComposerReady() || Date.now() > deadline) {
      if (composerReadyInterval !== null) {
        clearInterval(composerReadyInterval);
        composerReadyInterval = null;
      }
      if (!composerReadyPosted) {
        // eslint-disable-next-line no-console
        console.warn("[pm-chat → host] kind=ready not delivered: chrome.webview.postMessage never became available");
      }
    }
  }, 50);
}

/** Stop retrying on unmount (e.g. React StrictMode). Does not clear a successful post — avoids duplicate `ready`. */
export function cancelComposerReadyRetry(): void {
  if (composerReadyInterval !== null) {
    clearInterval(composerReadyInterval);
    composerReadyInterval = null;
  }
}

export function devProviderRpcMock(req: Record<string, unknown>): Promise<ProviderRpcResult> {
  const m = String(req?.method ?? "");
  if (m === "listChatSessions" || m === "searchChatSessions" || m === "loadChatSession" || m === "saveChatSession" || m === "deleteChatSession") {
    const extra =
      m === "saveChatSession" && req.session && typeof req.session === "object"
        ? { entryCount: Array.isArray((req.session as { entries?: unknown }).entries) ? (req.session as { entries: unknown[] }).entries.length : 0 }
        : req;
    logRpc("devProviderRpcMock", m, extra);
  }
  if (m === "getChatFields") {
    return Promise.resolve({
      ok: true,
      data: {
        planner_enabled: true,
      },
    });
  }
  if (m === "getChatPresets") {
    return Promise.resolve({
      ok: true,
      data: { presets: [{ id: "demo-fast", name: "Demo Fast" }, { id: "demo-tools", name: "Demo Tools" }] },
    });
  }
  if (m === "runIpcTree") {
    return Promise.resolve(createRunIpcTreeDevResult());
  }
  if (m === "runIpcAction") {
    const action = req.action === "stopInstance" || req.action === "cancelRun"
      ? req.action
      : "stopInstance";
    return Promise.resolve(createRunIpcActionDevResult({
      action,
      target: String(req.target ?? ""),
      runId: typeof req.runId === "number" || typeof req.runId === "string" ? req.runId : undefined,
    }));
  }
  if (m === "saveChatFields") return Promise.resolve({ ok: true });
  if (m === "listChatSessions") {
    return Promise.resolve({ ok: true, data: { sessions: listSessionsMetaLocal() } });
  }
  if (m === "searchChatSessions") {
    const query = String(req?.query ?? req?.q ?? "");
    const limit = Number(req?.limit) || 40;
    const sessions = listSessionsMetaLocal()
      .map((row) => loadSessionFullLocal(row.id))
      .filter((row): row is StoredChatSession => row != null);
    return Promise.resolve({ ok: true, data: { hits: searchStoredChatSessions(sessions, query, limit) } });
  }
  if (m === "xbloxArtifactsGet") {
    return Promise.resolve({ ok: true, data: { version: 1, items: [] } });
  }
  if (m === "searchChatArtifacts") {
    const query = String(req?.query ?? req?.q ?? "");
    const limit = Number(req?.limit) || 40;
    const sessions = listSessionsMetaLocal()
      .map((row) => loadSessionFullLocal(row.id))
      .filter((row): row is StoredChatSession => row != null);
    const candidates = sessions.flatMap((session) => collectSessionArtifactCandidates(session));
    return Promise.resolve({ ok: true, data: { hits: searchArtifactCandidates(candidates, query, limit) } });
  }
  if (m === "loadChatSession") {
    const id = String(req?.id ?? "");
    if (!id) return Promise.resolve({ ok: false, error: "missing id" });
    const session = loadSessionFullLocal(id);
    return Promise.resolve({
      ok: true,
      data: session ? { session } : null,
    });
  }
  if (m === "saveChatSession") {
    const raw = req?.session;
    if (!raw || typeof raw !== "object") return Promise.resolve({ ok: false, error: "missing session" });
    try {
      saveSessionFullLocal(raw as StoredChatSession);
      return Promise.resolve({ ok: true });
    } catch {
      return Promise.resolve({ ok: false, error: "saveSessionFullLocal failed" });
    }
  }
  if (m === "deleteChatSession") {
    const id = String(req?.id ?? "");
    if (!id) return Promise.resolve({ ok: false, error: "missing id" });
    deleteSessionLocal(id);
    return Promise.resolve({ ok: true });
  }
  if (m === "saveChatPastedImage") {
    return Promise.resolve({ ok: false, error: "dev: saveChatPastedImage needs WebView2 host" });
  }
  if (m === "chatSkillsList") {
    return Promise.resolve({
      ok: true,
      data: {
        enabled: true,
        roaming_enabled: true,
        workspace_enabled: true,
        pinned: [],
        disabled: [],
        roots: { roaming: "", workspace: "" },
        skills: [],
      },
    });
  }
  return Promise.resolve({ ok: false, error: "dev: unknown" });
}

const providerRpcClient = createProviderRpcClient({
  idPrefix: "r",
  mock: (req) => devProviderRpcMock(req),
  post: postHost,
  // Web HTTP host has no native RPC reply channel — use local mock (sessions, etc.).
  // WebView2 / Chrome still post to the real host.
  hasHost: () => hasWebviewHost() || isChromeChatHost(),
});

export function callProviderRpc<T = unknown>(req: ProviderRpcRequest): Promise<ProviderRpcResult<T>> {
  return providerRpcClient.call<T>(req);
}

function applyChromeChatEvent(event: { method?: unknown; args?: unknown }): void {
  const method = typeof event.method === "string" ? event.method : "";
  if (!method) return;
  if (method === "commandRunEvent") {
    const payload = Array.isArray(event.args) ? event.args[0] : event.args;
    if (payload && typeof payload === "object")
      deliverHostMessage({ kind: "hostCommandRunEvent", event: payload });
  }
  if (method === "appendDebugLog") {
    const args = Array.isArray(event.args) ? event.args[0] : event.args;
    const row = args && typeof args === "object"
      ? args as { source?: unknown; level?: unknown; text?: unknown }
      : {};
    appendChromeDebugLine(
      typeof row.source === "string" ? row.source : "agent",
      typeof row.level === "string" ? row.level : "trace",
      typeof row.text === "string" ? row.text : "",
    );
    return;
  }
  const pm = (window as Window & { pmChat?: Record<string, unknown> }).pmChat;
  const fn = pm?.[method];
  if (typeof fn !== "function") return;
  const args = event.args;
  if (Array.isArray(args)) (fn as (...values: unknown[]) => void).apply(pm, args);
  else if (args !== undefined) (fn as (value: unknown) => void).call(pm, args);
}

function noteChromeHostStatus(raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const row = raw as { nativeHost?: unknown; agent?: unknown };
  if (row.nativeHost === undefined && row.agent === undefined) return;
  setChromeHostLink(chromeHostLinkFromStatus(row));
}

function onChromeHostPush(raw: unknown): void {
  const msg = raw as { kind?: string; nativeHost?: unknown; events?: Array<{ method?: unknown; args?: unknown }> };
  if (msg?.kind === "hostStatus") {
    noteChromeHostStatus(msg);
    return;
  }
  if (msg?.kind !== "hostChatEvents" || !Array.isArray(msg.events)) return;
  for (const event of msg.events) applyChromeChatEvent(event);
}

function appendChromeHostError(text: string): void {
  const pm = (window as Window & { pmChat?: { appendText?: (entry: unknown) => void } }).pmChat;
  pm?.appendText?.({ role: "error", text });
}

function onChromeHostReply(kind: string, sent: Record<string, unknown>, raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const msg = raw as { kind?: string; ok?: boolean; error?: string };
  if (msg.kind === "hostProviderRpc") {
    providerRpcClient.handleHostProviderRpc(raw as Record<string, unknown>);
    return;
  }
  if (kind === "providerRpc") {
    providerRpcClient.handleHostProviderRpc({
      kind: "hostProviderRpc",
      id: sent.rpcId,
      ok: false,
      error: typeof msg.error === "string" ? msg.error : "tanit did not answer the preset request",
    });
    return;
  }
  if (kind === "send" && msg.ok === false) {
    clearChromeResume();
    appendChromeHostError(typeof msg.error === "string" ? msg.error : "tanit did not start the turn");
  }
  if (kind === "reportAiOutput") {
    window.dispatchEvent(new CustomEvent("pm-ai-report", { detail: msg }));
  }
  if (kind === "ready" || kind === "getStatus") noteChromeHostStatus(msg);
}

function onChromeHostFailure(kind: string, msg: Record<string, unknown>, error: unknown): void {
  const text = error instanceof Error ? error.message : String(error);
  if (kind === "providerRpc") {
    providerRpcClient.handleHostProviderRpc({
      kind: "hostProviderRpc",
      id: typeof msg.rpcId === "string" || typeof msg.rpcId === "number" ? msg.rpcId : undefined,
      ok: false,
      error: text,
    });
    return;
  }
  if (kind === "send") {
    clearChromeResume();
    appendChromeHostError(text);
  }
}

/** Attach WebView2 message listener for provider RPC replies + hostChatWeb. Returns cleanup. */
export function attachWebviewMessageBridge(handlers: {
  onHostChatWeb: (doc: unknown) => void;
  onHostPixlwizAuth?: (payload: Record<string, unknown>) => void;
  onHostPixlwizCredit?: (payload: PixlwizCreditPayload) => void;
  onHostEvent?: (type: string, payload: unknown) => void;
  /** Own-ribbon Chat group → chat toolbar dropdown. id is the preset's stable id ("" = none). */
  onHostSetActiveChatPreset?: (id: string) => void;
  /** Centre chat → dock relocate: flush session + @c chatWebState before the host moves the panel. */
  onHostRequestChatWebState?: () => void;
  /** Settings window saved/deleted presets — re-fetch the preset list immediately. */
  onHostRefreshChatPresets?: () => void;
  /** Ribbon setVariable / commands.json reload — re-fetch inject chips + @ catalog. */
  onHostRefreshChatCommands?: () => void;
}): () => void {
  return attachHostMessageListener({
    onProviderRpcReply: (o) => {
      providerRpcClient.handleHostProviderRpc(o);
    },
    onTheme: (theme) => {
      applyHostColorScheme(theme);
    },
    onBus: (o) => {
      window.dispatchEvent(new CustomEvent("cweb_bus", { detail: o }));
    },
    onHostEvent: (type, payload) => {
      handlers.onHostEvent?.(type, payload);
    },
    onMessage: (o) => {
      if (o?.kind === "hostProviderRpc" && o.id) {
        return;
      }
      if (o?.kind === "hostPixlwizAuth") {
        handlers.onHostPixlwizAuth?.(o);
        return;
      }
      if (o?.kind === "hostPixlwizCredit") {
        if (o.ok === false) {
          console.warn("[pm-chat] pixlwiz credit fetch error:", o.error ?? "unknown");
          return;
        }
        handlers.onHostPixlwizCredit?.(normalizePixlwizCreditPayload(o));
        return;
      }
      if (o?.kind === "hostSetActiveChatPreset") {
        const id = typeof o.id === "string" ? o.id : "";
        handlers.onHostSetActiveChatPreset?.(id);
        return;
      }
      if (o?.kind === "hostRequestChatWebState") {
        handlers.onHostRequestChatWebState?.();
        return;
      }
      if (o?.kind === "hostRefreshChatPresets") {
        handlers.onHostRefreshChatPresets?.();
        return;
      }
      if (o?.kind === "hostRefreshChatCommands") {
        handlers.onHostRefreshChatCommands?.();
        return;
      }
      if (o?.kind === "hostAiReport") {
        window.dispatchEvent(new CustomEvent("pm-ai-report", { detail: o }));
        return;
      }
      if (o?.kind === "hostChatWeb" && o.doc) {
        handlers.onHostChatWeb(o.doc);
      }
    },
  });
}

if (isChromeChatHost()) {
  installChromeConsoleCapture();
  installChromeLinkCapture();
  connectChromeEvents(onChromeHostPush);
}
