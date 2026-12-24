import type {
  FrameHitProbe,
  InspectPageResult,
  SerializeOptions,
} from "@pm/shared/inspect/domTraverse";
import {
  TANIT_INSPECT_PROTOCOL_VERSION,
  isBridgeRequest,
  isGetSelectedTextPayload,
  isInspectAtPointPayload,
  isInspectSelectorPayload,
  type BridgeFailure,
  type BridgeRequest,
  type BridgeResponse,
  type BridgeSender,
  type GetSelectedTextPayload,
  type InspectAtPointPayload,
  type InspectElementData,
  type InspectSelectorPayload,
  type PingData,
  type SelectedTextData,
  type StatusData,
  type TabCapturedData,
} from "@pm/shared/inspect/protocol";
import { clipSelectedText } from "@pm/shared/inspect/selectedTextPrompt";
import { resolveInspectTab } from "@pm/shared/inspect/tabMatch";
import {
  allowAgentControl,
  chatEventsEndedTurn,
  hideAgentControl,
  installAgentControlWatch,
  takeAgentControl,
} from "./agentControlSession";
import { browserSnapshot, readPageIr, runBrowserTool } from "./browserTools";
import {
  TANIT_NATIVE_HOST_NAME,
  buildNativeHostDiagnostics,
  logNativeHostDiagnostics,
} from "./nativeHostDebug";

const MAX_FRAME_DEPTH = 16;
const TANIT_CHAT_HOST_SOURCE = "tanit-chat";
const TANIT_CLI_DIR_KEY = "tanitCliDir";
const TANIT_CHAT_SENDER_KEY = "tanitChatSender";
const TANIT_CHAT_EVENT_AFTER_KEY = "tanitChatEventAfter";
const TANIT_CHAT_DEBUG_SOURCE = "tanit-chat-debug";

function formatConsoleArg(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack || value.message;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function installServiceWorkerConsoleForward(): void {
  const levels = ["debug", "log", "info", "warn", "error"] as const;
  for (const level of levels) {
    const original = console[level].bind(console);
    console[level] = ((...args: unknown[]) => {
      original(...args);
      void chrome.runtime.sendMessage({
        source: TANIT_CHAT_DEBUG_SOURCE,
        from: "service-worker",
        level,
        text: args.map(formatConsoleArg).join(" "),
      }).catch(() => {
        /* No side panel is listening. */
      });
    }) as typeof console.log;
  }
}

installServiceWorkerConsoleForward();
let nativePort: chrome.runtime.Port | null = null;
const pendingChatReplies = new Map<string, (message: unknown) => void>();
const chatPanelPorts = new Set<chrome.runtime.Port>();
const queuedChatPushes: unknown[] = [];

function forwardChatPush(message: unknown): void {
  if (chatPanelPorts.size === 0) {
    queuedChatPushes.push(message);
    if (queuedChatPushes.length > 500) queuedChatPushes.splice(0, queuedChatPushes.length - 500);
    return;
  }
  for (const port of chatPanelPorts) {
    try {
      port.postMessage(message);
    } catch {
      chatPanelPorts.delete(port);
    }
  }
}

/** Longer than the side panel's first port retry (1s) so a blip does not drop the host. */
const PANEL_RELEASE_MS = 3000;
const NATIVE_RETRY_BASE_MS = 15_000;
const NATIVE_RETRY_MAX_MS = 60_000;

let panelStopTimer: ReturnType<typeof globalThis.setTimeout> | 0 = 0;

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "tanit-chat") return;
  if (panelStopTimer) {
    globalThis.clearTimeout(panelStopTimer);
    panelStopTimer = 0;
  }
  chatPanelPorts.add(port);
  if (!nativePort && lastNativeDrop !== "idle" && !nativeRetryTimer) connectNativeHost("panel");
  try {
    port.postMessage({
      source: TANIT_CHAT_HOST_SOURCE,
      kind: "hostStatus",
      nativeHost: nativeHostState(),
    });
  } catch {
    /* the queued replay still delivers later pushes */
  }
  for (const message of queuedChatPushes) {
    try {
      port.postMessage(message);
      rememberDeliveredChatEvents(message);
    } catch {
      chatPanelPorts.delete(port);
    }
  }
  queuedChatPushes.length = 0;
  port.onDisconnect.addListener(() => {
    chatPanelPorts.delete(port);
    if (chatPanelPorts.size > 0) return;
    if (panelStopTimer) globalThis.clearTimeout(panelStopTimer);
    panelStopTimer = globalThis.setTimeout(() => {
      panelStopTimer = 0;
      if (chatPanelPorts.size > 0) return;
      releaseNativeHostProcess("panel");
    }, PANEL_RELEASE_MS);
  });
});
let lastNativeError: string | null = null;
let lastNativeConnectAttemptMs = 0;
let nativeConnectAttempts = 0;
let nativeRelease = false;
let nativeRetryTimer: ReturnType<typeof globalThis.setTimeout> | 0 = 0;
let nativeRetryDelayMs = NATIVE_RETRY_BASE_MS;
let lastNativeDrop: "idle" | "disconnect" | "panel" | "" = "";

function hostLog(level: "info" | "warn" | "error", text: string): void {
  console[level](`[tanit-chrome] ${text}`);
}

function releaseNativeHostProcess(reason: "idle" | "disconnect" | "panel"): void {
  const port = nativePort;
  if (nativeRetryTimer) {
    globalThis.clearTimeout(nativeRetryTimer);
    nativeRetryTimer = 0;
  }
  if (!port) return;
  lastNativeDrop = reason;
  nativeRelease = true;
  nativePort = null;
  hostLog("info", `native host release (${reason})`);
  try {
    port.disconnect();
  } catch {
    nativeRelease = false;
  }
}

function scheduleNativeHostRetry(): void {
  if (nativeRetryTimer || nativeRelease) return;
  if (chatPanelPorts.size === 0) return;
  const delay = nativeRetryDelayMs;
  nativeRetryDelayMs = Math.min(nativeRetryDelayMs * 2, NATIVE_RETRY_MAX_MS);
  hostLog("info", `native host retry in ${Math.round(delay / 1000)}s`);
  nativeRetryTimer = globalThis.setTimeout(() => {
    nativeRetryTimer = 0;
    if (chatPanelPorts.size === 0 || nativePort) return;
    connectNativeHost("retry");
  }, delay);
}

function readNativeLastError(): string | null {
  const message = chrome.runtime.lastError?.message?.trim();
  return message ? message : null;
}

function nativeHostState(): "connected" | "disconnected" {
  return nativePort ? "connected" : "disconnected";
}

let cliDirReady = Promise.resolve();
function applyStoredCliDir(): void {
  cliDirReady = chrome.storage.local.get(TANIT_CLI_DIR_KEY).then((stored) => {
    const dir = typeof stored[TANIT_CLI_DIR_KEY] === "string" ? stored[TANIT_CLI_DIR_KEY] : "";
    try {
      nativePort?.postMessage({ source: TANIT_CHAT_HOST_SOURCE, kind: "cliDirApply", dir });
    } catch {
      /* the next save sends the folder again */
    }
  }).catch(() => { /* The host can still discover the default CLI. */ });
}

let chatEventAfter = 0;

function applyStoredChatSender(): void {
  void chrome.storage.local.get([TANIT_CHAT_SENDER_KEY, TANIT_CHAT_EVENT_AFTER_KEY]).then((stored) => {
    let sender = typeof stored[TANIT_CHAT_SENDER_KEY] === "string" ? stored[TANIT_CHAT_SENDER_KEY] : "";
    if (!sender) {
      sender = crypto.randomUUID();
      void chrome.storage.local.set({ [TANIT_CHAT_SENDER_KEY]: sender });
    }
    const afterRaw = stored[TANIT_CHAT_EVENT_AFTER_KEY];
    const storedAfter = typeof afterRaw === "number" && afterRaw > 0 ? afterRaw : 0;
    const after = Math.max(chatEventAfter, storedAfter);
    chatEventAfter = after;
    try {
      nativePort?.postMessage({
        source: TANIT_CHAT_HOST_SOURCE,
        kind: "chatSender",
        sender,
        after,
      });
    } catch {
      /* the next connect sends the sender again */
    }
  });
}

function rememberDeliveredChatEvents(message: unknown): void {
  const events = (message as { events?: unknown }).events;
  if (!Array.isArray(events)) return;
  let max = chatEventAfter;
  for (const event of events) {
    const id = (event as { id?: unknown }).id;
    if (typeof id === "number" && id > max) max = id;
  }
  if (max <= chatEventAfter) return;
  chatEventAfter = max;
  void chrome.storage.local.set({ [TANIT_CHAT_EVENT_AFTER_KEY]: max });
}

function nativeHostDiagnostics(): ReturnType<typeof buildNativeHostDiagnostics> {
  return buildNativeHostDiagnostics({
    connected: nativePort !== null,
    lastError: lastNativeError,
    lastConnectAttemptMs: lastNativeConnectAttemptMs,
    connectAttempts: nativeConnectAttempts,
  });
}

function connectNativeHost(trigger: "panel" | "user" | "retry" = "user"): void {
  if (nativePort) return;
  if (trigger !== "retry") nativeRetryDelayMs = NATIVE_RETRY_BASE_MS;
  if (nativeRetryTimer) {
    globalThis.clearTimeout(nativeRetryTimer);
    nativeRetryTimer = 0;
  }
  nativeRelease = false;
  nativeConnectAttempts += 1;
  lastNativeConnectAttemptMs = Date.now();
  lastNativeError = null;
  hostLog(
    "info",
    `native host connect #${nativeConnectAttempts}${lastNativeDrop ? ` after ${lastNativeDrop}` : ""}`,
  );

  try {
    nativePort = chrome.runtime.connectNative(TANIT_NATIVE_HOST_NAME);
    const immediateErr = readNativeLastError();
    if (immediateErr) {
      lastNativeError = immediateErr;
      nativePort = null;
      logNativeHostDiagnostics(nativeHostDiagnostics(), false);
      scheduleNativeHostRetry();
      return;
    }

    logNativeHostDiagnostics(nativeHostDiagnostics(), true);

    nativePort.onMessage.addListener((message) => {
      nativeRetryDelayMs = NATIVE_RETRY_BASE_MS;
      if (isChatHostMessage(message)) {
        const agent = (message as { agent?: unknown }).agent;
        if ((message as { kind?: unknown }).kind === "hostStatus" && agent === "disconnected") {
          hostLog("warn", "llm agent stopped after idle; next prompt reconnects the host");
          forwardChatPush(message);
          releaseNativeHostProcess("idle");
          return;
        }
        const id = (message as { chromeRequestId?: unknown }).chromeRequestId;
        const pending = typeof id === "string" ? pendingChatReplies.get(id) : undefined;
        if (pending && typeof id === "string") {
          pendingChatReplies.delete(id);
          pending(message);
          return;
        }
        const pushedKind = (message as { kind?: unknown }).kind;
        if (pushedKind === "cliDirApply" || pushedKind === "chatSender") return;
        if (pushedKind === "hostChatEvents" && chatPanelPorts.size > 0)
          rememberDeliveredChatEvents(message);
        if (pushedKind === "hostChatEvents" && chatEventsEndedTurn(message))
          void hideAgentControl();
        forwardChatPush(message);
        return;
      }
      void dispatchBridgeRequest(message).then((response) => {
        nativePort?.postMessage(response);
      });
    });
    void installPmFilesRule();
    void applyStoredCliDir();
    void applyStoredChatSender();

    forwardChatPush({
      source: TANIT_CHAT_HOST_SOURCE,
      kind: "hostStatus",
      nativeHost: "connected",
    });

    nativePort.onDisconnect.addListener(() => {
      for (const [id, pending] of pendingChatReplies) {
        pending({
          source: TANIT_CHAT_HOST_SOURCE,
          ok: false,
          kind: "error",
          chromeRequestId: id,
          error: "native host disconnected",
        });
      }
      pendingChatReplies.clear();
      lastNativeError =
        readNativeLastError() ?? "Native messaging port disconnected.";
      nativePort = null;
      //hostLog("warn", `native host disconnected: ${lastNativeError}`);
      forwardChatPush({
        source: TANIT_CHAT_HOST_SOURCE,
        kind: "hostStatus",
        nativeHost: "disconnected",
      });
      void clearPmFilesRule();
      logNativeHostDiagnostics(nativeHostDiagnostics(), false);
      if (nativeRelease) {
        nativeRelease = false;
        return;
      }
      scheduleNativeHostRetry();
    });
  } catch (error) {
    lastNativeError =
      error instanceof Error ? error.message : String(error);
    nativePort = null;
    logNativeHostDiagnostics(nativeHostDiagnostics(), false);
    scheduleNativeHostRetry();
  }
}

void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

let snapshotTimer: ReturnType<typeof globalThis.setTimeout> | 0 = 0;
function scheduleBrowserSnapshot(): void {
  if (snapshotTimer) return;
  snapshotTimer = globalThis.setTimeout(() => {
    snapshotTimer = 0;
    void (async () => {
      if (!nativePort) return;
      try {
        const browser = await browserSnapshot();
        nativePort.postMessage({
          source: TANIT_CHAT_HOST_SOURCE,
          kind: "browserSnapshot",
          browser,
        });
      } catch {
        /* the next send still attaches a snapshot */
      }
    })();
  }, 400);
}

chrome.tabs.onActivated.addListener(() => scheduleBrowserSnapshot());
chrome.tabs.onRemoved.addListener(() => scheduleBrowserSnapshot());
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url || info.title || info.status === "complete") scheduleBrowserSnapshot();
});
scheduleBrowserSnapshot();

function senderInfo(sender: chrome.runtime.MessageSender): BridgeSender {
  const fromExtensionPage =
    sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`) === true;
  return {
    context: fromExtensionPage || !sender.tab ? "extension" : "tab",
    ...(sender.tab?.id === undefined ? {} : { tabId: sender.tab.id }),
    ...(sender.frameId === undefined ? {} : { frameId: sender.frameId }),
    ...(sender.url ? { url: sender.url } : {}),
  };
}

function failure(
  requestId: string,
  code: BridgeFailure["error"]["code"],
  message: string,
): BridgeFailure {
  return {
    ok: false,
    protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
    requestId,
    type: "error",
    error: { code, message },
  };
}

async function resolveTabId(payload: {
  tabUrlIncludes?: string;
  tabTitleIncludes?: string;
  screenX?: number;
  screenY?: number;
}): Promise<chrome.tabs.Tab | null> {
  return resolveInspectTab(payload);
}

async function ensureDomProbe(tabId: number, frameId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    files: ["domProbe.js"],
  });
}

function resolveCoordinateSpace(
  payload: InspectAtPointPayload,
): "css" | "physical" {
  if (payload.coordinateSpace === "css" || payload.coordinateSpace === "physical") {
    return payload.coordinateSpace;
  }
  // Native Win32 picks always include screen coordinates and use device pixels.
  if (payload.screenX !== undefined && payload.screenY !== undefined) {
    return "physical";
  }
  return "css";
}

async function resolveCssClientPoint(
  tabId: number,
  payload: InspectAtPointPayload,
): Promise<{ x: number; y: number }> {
  if (resolveCoordinateSpace(payload) !== "physical") {
    return { x: payload.x, y: payload.y };
  }

  await ensureDomProbe(tabId, 0);
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: (x: number, y: number) => window.__tanitDomProbe?.physicalToCssPoint(x, y) ?? null,
    args: [payload.x, payload.y],
  });
  const converted = result?.result as
    | { x: number; y: number; devicePixelRatio: number }
    | null
    | undefined;
  if (!converted) return { x: payload.x, y: payload.y };
  return { x: converted.x, y: converted.y };
}

async function listChildFrames(
  tabId: number,
  parentFrameId: number,
): Promise<chrome.webNavigation.GetAllFrameResultDetails[]> {
  if (!chrome.webNavigation?.getAllFrames) return [];
  const frames = await chrome.webNavigation.getAllFrames({ tabId });
  return (frames ?? []).filter((frame) => frame.parentFrameId === parentFrameId);
}

function urlsLooselyMatch(frameUrl: string, iframeSrc: string): boolean {
  if (!frameUrl || !iframeSrc) return false;
  if (frameUrl === iframeSrc) return true;
  if (iframeSrc === "about:srcdoc") {
    return frameUrl === "about:srcdoc" || frameUrl.startsWith("about:srcdoc");
  }
  try {
    const frame = new URL(frameUrl);
    const src = new URL(iframeSrc, frameUrl);
    return frame.href === src.href || frame.pathname === src.pathname;
  } catch {
    return frameUrl.includes(iframeSrc) || iframeSrc.includes(frameUrl);
  }
}

async function resolveChildFrameId(
  tabId: number,
  parentFrameId: number,
  iframe: Extract<FrameHitProbe, { kind: "iframe" }>,
): Promise<number | null> {
  const children = await listChildFrames(tabId, parentFrameId);
  if (children.length === 0) return null;
  if (children.length === 1) return children[0]?.frameId ?? null;

  const byUrl = children.filter((frame) => urlsLooselyMatch(frame.url ?? "", iframe.src));
  if (byUrl.length === 1) return byUrl[0]?.frameId ?? null;

  for (const child of children) {
    try {
      await ensureDomProbe(tabId, child.frameId);
      const [probe] = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [child.frameId] },
        func: (x: number, y: number) => {
          if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
            return false;
          }
          return document.elementFromPoint(x, y) != null;
        },
        args: [iframe.localX, iframe.localY],
      });
      if (probe?.result) return child.frameId;
    } catch {
      // Restricted / crashing frames are skipped.
    }
  }

  return byUrl[0]?.frameId ?? children[0]?.frameId ?? null;
}

function serializeOptionsFromPayload(
  payload: Pick<InspectAtPointPayload, "textMaxChars" | "htmlMaxChars" | "markdownMaxChars">,
): SerializeOptions {
  const opts: SerializeOptions = {};
  if (typeof payload.textMaxChars === "number") {
    opts.textMaxChars = payload.textMaxChars;
  }
  if (typeof payload.htmlMaxChars === "number") {
    opts.htmlMaxChars = payload.htmlMaxChars;
  }
  if (typeof payload.markdownMaxChars === "number") {
    opts.markdownMaxChars = payload.markdownMaxChars;
  }
  return opts;
}

async function probeFrame(
  tabId: number,
  frameId: number,
  x: number,
  y: number,
  serializeOptions: SerializeOptions = {},
): Promise<FrameHitProbe> {
  await ensureDomProbe(tabId, frameId);
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    func: (px: number, py: number, opts: SerializeOptions) =>
      window.__tanitDomProbe?.probeHitAtPoint(px, py, opts) ?? { kind: "none" as const },
    args: [x, y, serializeOptions],
  });
  return (result?.result as FrameHitProbe | undefined) ?? { kind: "none" };
}

async function inspectAtPointDeep(
  tabId: number,
  frameId: number,
  x: number,
  y: number,
  depth: number,
  serializeOptions: SerializeOptions = {},
): Promise<InspectPageResult | null> {
  if (depth > MAX_FRAME_DEPTH) return null;

  const hit = await probeFrame(tabId, frameId, x, y, serializeOptions);
  if (hit.kind === "none") return null;
  if (hit.kind === "element") {
    if (frameId !== 0 && hit.page.element.frame) {
      hit.page.element.frame.crossOrigin = true;
    }
    return hit.page;
  }

  const childFrameId = await resolveChildFrameId(tabId, frameId, hit);
  if (childFrameId == null) {
    // Opaque / restricted iframe — serialize the iframe node (placeholder via iframeInline).
    await ensureDomProbe(tabId, frameId);
    const [fallback] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      func: (px: number, py: number, opts: SerializeOptions) =>
        window.__tanitDomProbe?.inspectAtPoint(px, py, opts) ?? null,
      args: [x, y, serializeOptions],
    });
    const page = (fallback?.result as InspectPageResult | null | undefined) ?? null;
    if (page?.element) {
      page.element.frame = {
        url: hit.src || page.url,
        crossOrigin: true,
      };
    }
    return page;
  }

  const nested = await inspectAtPointDeep(
    tabId,
    childFrameId,
    hit.localX,
    hit.localY,
    depth + 1,
    serializeOptions,
  );
  if (nested) return nested;

  // Child frame had no hit (blank/loading) — return the iframe element from the parent.
  await ensureDomProbe(tabId, frameId);
  const [fallback] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    func: (px: number, py: number, opts: SerializeOptions) =>
      window.__tanitDomProbe?.inspectAtPoint(px, py, opts) ?? null,
    args: [x, y, serializeOptions],
  });
  return (fallback?.result as InspectPageResult | null | undefined) ?? null;
}

async function inspectAtPointInTab(
  tabId: number,
  payload: InspectAtPointPayload,
): Promise<InspectPageResult | null> {
  const css = await resolveCssClientPoint(tabId, payload);
  const serializeOptions = serializeOptionsFromPayload(payload);
  return inspectAtPointDeep(tabId, 0, css.x, css.y, 0, serializeOptions);
}

async function inspectSelectorInTab(
  tabId: number,
  payload: InspectSelectorPayload,
): Promise<InspectPageResult | null> {
  // Prefer the top frame, then search child frames if needed.
  const frames: Array<{ frameId: number }> = chrome.webNavigation?.getAllFrames
    ? ((await chrome.webNavigation.getAllFrames({ tabId })) ?? [{ frameId: 0 }])
    : [{ frameId: 0 }];

  const ordered = [...frames].sort((a, b) => {
    if (a.frameId === 0) return -1;
    if (b.frameId === 0) return 1;
    return a.frameId - b.frameId;
  });

  const serializeOptions = serializeOptionsFromPayload(payload);
  for (const frame of ordered) {
    try {
      await ensureDomProbe(tabId, frame.frameId);
      const [result] = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [frame.frameId] },
        func: (selector: string, opts: SerializeOptions) =>
          window.__tanitDomProbe?.inspectSelector(selector, opts) ?? null,
        args: [payload.selector, serializeOptions],
      });
      const page = result?.result as InspectPageResult | null | undefined;
      if (page) {
        if (frame.frameId !== 0) {
          page.element.frame = {
            url: page.url,
            crossOrigin: true,
          };
        }
        return page;
      }
    } catch {
      // Keep scanning other frames.
    }
  }
  return null;
}

const PICKER_MODES = new Set(["selector", "html", "markdown", "screenshot", "speak"]);

function requestNativeHost(message: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    if (!nativePort) {
      resolve({ ok: false, error: "native host disconnected" });
      return;
    }
    const chromeRequestId = crypto.randomUUID();
    const timer = globalThis.setTimeout(() => {
      pendingChatReplies.delete(chromeRequestId);
      resolve({ ok: false, error: "tanit did not answer in time" });
    }, 20000);
    pendingChatReplies.set(chromeRequestId, (reply) => {
      globalThis.clearTimeout(timer);
      resolve((reply && typeof reply === "object" ? reply : { ok: false }) as Record<string, unknown>);
    });
    try {
      nativePort.postMessage({ source: TANIT_CHAT_HOST_SOURCE, ...message, chromeRequestId });
    } catch {
      globalThis.clearTimeout(timer);
      pendingChatReplies.delete(chromeRequestId);
      resolve({ ok: false, error: "native host disconnected" });
    }
  });
}

const PM_FILES_RULE_ID = 1;
const SESSION_HEADER_RULE_ID = 2;

function loopbackFileServer(importUrl: string, session: string): { origin: string; token: string } | null {
  let url: URL;
  try {
    url = new URL(importUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" || (url.hostname !== "127.0.0.1" && url.hostname !== "localhost"))
    return null;
  const fromUrl = url.searchParams.get("token") ?? "";
  const token = session.length >= 32 ? session : fromUrl;
  if (!url.port || token.length < 32) return null;
  return { origin: `${url.protocol}//${url.host}`, token };
}

async function clearPmFilesRule(): Promise<void> {
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [PM_FILES_RULE_ID, SESSION_HEADER_RULE_ID],
    });
  } catch {
    /* the rule is already gone */
  }
}

async function installPmFilesRule(): Promise<void> {
  let imported = await requestNativeHost({ kind: "contextImportUrl" });
  let raw = typeof imported.url === "string" ? imported.url : "";
  if (!raw && nativePort) {
    await new Promise((resolve) => globalThis.setTimeout(resolve, 400));
    imported = await requestNativeHost({ kind: "contextImportUrl" });
    raw = typeof imported.url === "string" ? imported.url : "";
  }
  const session = typeof imported.token === "string" ? imported.token : "";
  const server = loopbackFileServer(raw, session);
  if (!server) {
    await clearPmFilesRule();
    return;
  }
  const fileTypes = [
    chrome.declarativeNetRequest.ResourceType.IMAGE,
    chrome.declarativeNetRequest.ResourceType.MEDIA,
    chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST,
    chrome.declarativeNetRequest.ResourceType.OTHER,
  ];
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [PM_FILES_RULE_ID, SESSION_HEADER_RULE_ID],
      addRules: [
        {
          id: PM_FILES_RULE_ID,
          priority: 1,
          action: {
            type: chrome.declarativeNetRequest.RuleActionType.REDIRECT,
            redirect: {
              regexSubstitution: `${server.origin}/api/local-file?path=\\1:/\\2`,
            },
          },
          condition: {
            regexFilter: "^https://pm-files-([a-z])\\.local/(.+)",
            initiatorDomains: [chrome.runtime.id],
            resourceTypes: fileTypes,
          },
        },
        {
          id: SESSION_HEADER_RULE_ID,
          priority: 1,
          action: {
            type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
            requestHeaders: [
              {
                header: "X-Tanit-Session",
                operation: chrome.declarativeNetRequest.HeaderOperation.SET,
                value: server.token,
              },
            ],
          },
          condition: {
            regexFilter: "^(?:https://pm-files-[a-z]\\.local/.+|http://127\\.0\\.0\\.1:\\d+/api/)",
            initiatorDomains: [chrome.runtime.id],
            resourceTypes: fileTypes,
          },
        },
      ],
    });
  } catch {
    /* leave thumbs on the glyph fallback */
  }
}

const PICKER_ARM_MS = 180_000;
let pickerArm: { tabId: number; nonce: string; until: number } | null = null;

function isExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  // Options opens in a tab, so sender.tab is set. The URL is still this
  // extension. A content script's URL is the web page.
  return (
    sender.id === chrome.runtime.id &&
    sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`) === true
  );
}

function isArmedPicker(sender: chrome.runtime.MessageSender, nonce: unknown): boolean {
  if (!pickerArm || sender.id !== chrome.runtime.id) return false;
  if (sender.tab?.id == null || sender.tab.id !== pickerArm.tabId) return false;
  if (Date.now() > pickerArm.until) return false;
  return typeof nonce === "string" && nonce.length > 0 && nonce === pickerArm.nonce;
}

async function armPagePicker(mode: string): Promise<{ ok: boolean; error?: string }> {
  if (!PICKER_MODES.has(mode)) return { ok: false, error: "unknown picker mode" };
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const url = tab?.url ?? "";
  if (tab?.id == null || !/^https?:/i.test(url)) {
    return { ok: false, error: "Open an http page in the window, then pick" };
  }
  const nonce = crypto.randomUUID();
  pickerArm = { tabId: tab.id, nonce, until: Date.now() + PICKER_ARM_MS };
  const [installed] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const api = (window as { __tanitPagePicker?: { rev?: number } }).__tanitPagePicker;
      return api?.rev === 7;
    },
  });
  if (!installed?.result) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["pagePicker.js"],
    });
  }
  // Call arm in the page. A content-script message is not used: re-injecting
  // the file drops the previous listener while window.__tanitPagePickerBound
  // stays set, so the highlight never comes back.
  const [armed] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (next: string, token: string) => {
      const api = (window as { __tanitPagePicker?: { arm?: (mode: string, nonce?: string) => void } }).__tanitPagePicker;
      if (!api || typeof api.arm !== "function") return { ok: false, error: "picker did not start" };
      api.arm(next, token);
      return { ok: true };
    },
    args: [mode, nonce],
  });
  const result = armed?.result as { ok?: boolean; error?: string } | undefined;
  if (result?.ok) return { ok: true };
  const error = result?.error || "picker did not start";
  console.warn("[tanit-chrome] page picker", mode, error);
  return { ok: false, error };
}

async function captureVisibleTabPng(sender: chrome.runtime.MessageSender): Promise<string> {
  let windowId = sender.tab?.windowId;
  if (windowId == null && sender.tab?.id != null) {
    const tab = await chrome.tabs.get(sender.tab.id);
    windowId = tab.windowId;
  }
  if (windowId == null) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    windowId = tab?.windowId;
  }
  if (windowId == null) throw new Error("No Chrome window to capture");
  return chrome.tabs.captureVisibleTab(windowId, { format: "png" });
}

async function getSelectedTextInTab(tabId: number): Promise<string> {
  const frames: Array<{ frameId: number }> = chrome.webNavigation?.getAllFrames
    ? ((await chrome.webNavigation.getAllFrames({ tabId })) ?? [{ frameId: 0 }])
    : [{ frameId: 0 }];

  const ordered = [...frames].sort((a, b) => {
    if (a.frameId === 0) return -1;
    if (b.frameId === 0) return 1;
    return a.frameId - b.frameId;
  });

  let fallback = "";
  for (const frame of ordered) {
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [frame.frameId] },
        // Self-contained: executeScript serializes only this function body.
        func: () => {
          const active = document.activeElement;
          if (active instanceof HTMLInputElement && /^password$/i.test(active.type)) {
            return { text: "", focused: document.hasFocus() };
          }
          const selection = window.getSelection();
          if (selection && !selection.isCollapsed) {
            const text = selection.toString();
            if (text) return { text, focused: document.hasFocus() };
          }
          if (
            active instanceof HTMLTextAreaElement ||
            (active instanceof HTMLInputElement &&
              /^(text|search|url|tel)$/i.test(active.type || "text"))
          ) {
            const start = active.selectionStart ?? 0;
            const end = active.selectionEnd ?? 0;
            const text = end > start ? active.value.substring(start, end) : "";
            return { text, focused: document.hasFocus() };
          }
          return { text: "", focused: document.hasFocus() };
        },
      });
      const page = result?.result as { text?: string; focused?: boolean } | undefined;
      const text = typeof page?.text === "string" ? page.text : "";
      if (!text) continue;
      if (page?.focused) return text;
      if (!fallback) fallback = text;
    } catch {
      // Keep scanning other frames.
    }
  }
  return fallback;
}

export async function dispatchBridgeRequest(
  value: unknown,
  sender: chrome.runtime.MessageSender = {},
): Promise<BridgeResponse> {
  if (!isBridgeRequest(value)) {
    return failure("", "INVALID_REQUEST", "Expected a versioned Tanit bridge request.");
  }

  const request: BridgeRequest = value;
  if (request.protocolVersion !== TANIT_INSPECT_PROTOCOL_VERSION) {
    return failure(
      request.requestId,
      "PROTOCOL_MISMATCH",
      `Expected protocol ${TANIT_INSPECT_PROTOCOL_VERSION}, received ${request.protocolVersion}.`,
    );
  }

  try {
    const extensionVersion = chrome.runtime.getManifest().version;
    switch (request.command as string) {
      case "ping": {
        const data: PingData = {
          extensionVersion,
          echo: request.payload ?? null,
          sender: senderInfo(sender),
          timestampMs: Date.now(),
        };
        return {
          ok: true,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          requestId: request.requestId,
          type: "pong",
          data,
        };
      }
      case "getStatus": {
        const diagnostics = nativeHostDiagnostics();
        logNativeHostDiagnostics(diagnostics, nativePort !== null);
        const data: StatusData = {
          extensionVersion,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          state: "ready",
          nativeHost: nativeHostState(),
          nativeHostDiagnostics: diagnostics,
        };
        return {
          ok: true,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          requestId: request.requestId,
          type: "status",
          data,
        };
      }
      case "inspectAtPoint": {
        if (!isInspectAtPointPayload(request.payload)) {
          return failure(request.requestId, "INVALID_REQUEST", "inspectAtPoint requires numeric x/y.");
        }
        const tab = await resolveTabId(request.payload);
        if (!tab?.id) {
          return failure(request.requestId, "TAB_NOT_FOUND", "No matching tab found for DOM inspection.");
        }
        const inspected = await inspectAtPointInTab(tab.id, request.payload);
        if (!inspected) {
          return failure(request.requestId, "ELEMENT_NOT_FOUND", "No element at the requested point.");
        }
        const data: InspectElementData = inspected;
        return {
          ok: true,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          requestId: request.requestId,
          type: "elementInspected",
          data,
        };
      }
      case "inspectSelector": {
        if (!isInspectSelectorPayload(request.payload)) {
          return failure(
            request.requestId,
            "INVALID_REQUEST",
            "inspectSelector requires a non-empty selector string.",
          );
        }
        const tab = await resolveTabId(request.payload);
        if (!tab?.id) {
          return failure(request.requestId, "TAB_NOT_FOUND", "No matching tab found for DOM inspection.");
        }
        const inspected = await inspectSelectorInTab(tab.id, request.payload);
        if (!inspected) {
          return failure(
            request.requestId,
            "ELEMENT_NOT_FOUND",
            `No element matched selector: ${request.payload.selector}`,
          );
        }
        const data: InspectElementData = inspected;
        return {
          ok: true,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          requestId: request.requestId,
          type: "elementInspected",
          data,
        };
      }
      case "getSelectedText": {
        if (!isGetSelectedTextPayload(request.payload)) {
          return failure(request.requestId, "INVALID_REQUEST", "getSelectedText payload is invalid.");
        }
        const payload = (request.payload ?? {}) as GetSelectedTextPayload;
        const tab = await resolveTabId(payload);
        if (!tab?.id) {
          return failure(request.requestId, "TAB_NOT_FOUND", "No matching tab found for selection.");
        }
        const data: SelectedTextData = { text: await getSelectedTextInTab(tab.id) };
        return {
          ok: true,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          requestId: request.requestId,
          type: "selectedText",
          data,
        };
      }
      case "captureVisibleTab": {
        const data: TabCapturedData = { image: await captureVisibleTabPng(sender) };
        return {
          ok: true,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          requestId: request.requestId,
          type: "tabCaptured",
          data,
        };
      }
      case "browserUse": {
        const payload = (request.payload ?? {}) as { name?: string; arguments?: Record<string, unknown> };
        const data = await runBrowserTool(String(payload.name ?? ""), payload.arguments ?? {});
        return {
          ok: true,
          protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
          requestId: request.requestId,
          type: "browserUse",
          data,
        };
      }
      default:
        return failure(
          request.requestId,
          "UNKNOWN_COMMAND",
          `Unsupported command: ${String(request.command)}`,
        );
    }
  } catch (error) {
    return failure(
      request.requestId,
      "INJECTION_FAILED",
      error instanceof Error ? error.message : String(error),
    );
  }
}

function isChatHostMessage(message: unknown): message is { source: string; kind?: unknown } {
  return (
    !!message &&
    typeof message === "object" &&
    (message as { source?: unknown }).source === TANIT_CHAT_HOST_SOURCE
  );
}

function pickerBytes(value: unknown): ArrayBuffer | null {
  if (value instanceof ArrayBuffer) return value.byteLength ? value : null;
  if (ArrayBuffer.isView(value)) {
    const view = value as ArrayBufferView;
    if (!view.byteLength) return null;
    const copy = new ArrayBuffer(view.byteLength);
    new Uint8Array(copy).set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    return copy;
  }
  return null;
}

function pickerBase64(value: unknown): ArrayBuffer | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 48_000_000) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  let binary = "";
  try {
    binary = atob(value);
  } catch {
    return null;
  }
  if (!binary.length || binary.length > 32 * 1024 * 1024) return null;
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out.buffer;
}

function pickerText(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 8000 || value.includes("\0"))
    return null;
  return value;
}

function pickerComposerText(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 24000 || value.includes("\0"))
    return null;
  return value;
}

function pickerPaths(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 32) return null;
  const paths: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length === 0 || item.length > 1024 || item.includes("\0"))
      return null;
    paths.push(item);
  }
  return paths;
}

function pickerFileName(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 120 || /[\\/:\0]/.test(value))
    return null;
  return value;
}

async function importPickerBytes(name: string, bytes: ArrayBuffer): Promise<{ ok: boolean; path?: string; error?: string }> {
  if (!nativePort) connectNativeHost();
  const imported = await requestNativeHost({ kind: "contextImportUrl" });
  const url = typeof imported.url === "string" ? imported.url : "";
  const token = typeof imported.token === "string" ? imported.token : "";
  if (!url || token.length < 32) return { ok: false, error: "screenshot save is not ready" };
  const endpoint = url.split("?")[0] ?? url;
  const res = await fetch(`${endpoint}?name=${encodeURIComponent(name)}`, {
    method: "POST",
    headers: { "X-Tanit-Session": token },
    body: bytes,
  });
  const data = (await res.json()) as { path?: string; error?: string };
  if (!data.path) return { ok: false, error: data.error || "screenshot save failed" };
  return { ok: true, path: data.path };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (isChatHostMessage(message)) {
    if (!isExtensionPage(sender)) {
      sendResponse({ source: TANIT_CHAT_HOST_SOURCE, ok: false, kind: "error", error: "not allowed" });
      return true;
    }
    const kind = typeof message.kind === "string" ? message.kind : "";
    const serverOptions = kind === "serverOptionsGet" || kind === "serverOptionsSet";
    if (serverOptions) {
      if (sender.url !== chrome.runtime.getURL("options.html") || (sender.frameId ?? 0) !== 0) {
        sendResponse({ ok: false, error: "Only the Options page can change the agent connection." });
        return true;
      }
      if (kind === "serverOptionsSet" && chatPanelPorts.size) {
        sendResponse({ ok: false, error: "Close the Tanit side panel in all windows, then save again." });
        return true;
      }
      if (panelStopTimer) {
        globalThis.clearTimeout(panelStopTimer);
        panelStopTimer = 0;
        if (!chatPanelPorts.size) releaseNativeHostProcess("panel");
      }
      if (!nativePort) connectNativeHost();
    }
    if (kind === "openUrlDefault") {
      const fields = message as unknown as { url?: unknown; path?: unknown };
      const url =
        typeof fields.url === "string" ? fields.url : typeof fields.path === "string" ? fields.path : "";
      if (url.startsWith("http://") || url.startsWith("https://")) {
        void chrome.tabs.create({ url });
        sendResponse({ source: TANIT_CHAT_HOST_SOURCE, ok: true, kind: "ack" });
        return true;
      }
    }
    if (kind === "livePreview" && (message as { id?: unknown }).id === "chrome:tab") {
      void captureVisibleTabPng(sender)
        .then((image) => {
          forwardChatPush({
            kind: "hostChatEvents",
            events: [{ method: "livePreview", args: [{ id: "chrome:tab", image }] }],
          });
          sendResponse({ source: TANIT_CHAT_HOST_SOURCE, ok: true, kind: "ack" });
        })
        .catch((error) => {
          sendResponse({
            source: TANIT_CHAT_HOST_SOURCE,
            ok: false,
            kind: "error",
            error: error instanceof Error ? error.message : String(error),
          });
        });
      return true;
    }
    if (kind === "pageSelectionGet") {
      void (async () => {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        const text = tab?.id ? clipSelectedText(await getSelectedTextInTab(tab.id)) : "";
        sendResponse({
          source: TANIT_CHAT_HOST_SOURCE,
          ok: true,
          kind: "pageSelection",
          text,
          title: tab?.title || "",
          url: tab?.url || "",
        });
      })().catch((error) => {
        sendResponse({
          source: TANIT_CHAT_HOST_SOURCE,
          ok: false,
          kind: "pageSelection",
          text: "",
          error: error instanceof Error ? error.message : String(error),
        });
      });
      return true;
    }
    if (kind === "armPagePicker") {
      const fields = message as unknown as { mode?: unknown };
      const mode = typeof fields.mode === "string" ? fields.mode : "";
      void armPagePicker(mode)
        .then((result) => sendResponse({ source: TANIT_CHAT_HOST_SOURCE, kind: "ack", ...result }))
        .catch((error) =>
          sendResponse({
            source: TANIT_CHAT_HOST_SOURCE,
            ok: false,
            kind: "error",
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      return true;
    }
    if (kind === "pageModel") {
      void readPageIr()
        .then((snapshot) =>
          sendResponse({ source: TANIT_CHAT_HOST_SOURCE, kind: "pageModel", ...snapshot }),
        )
        .catch((error) =>
          sendResponse({
            source: TANIT_CHAT_HOST_SOURCE,
            ok: false,
            kind: "pageModel",
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      return true;
    }
    if (kind === "ready" || kind === "getStatus") {
      const diagnostics = nativeHostDiagnostics();
      sendResponse({
        source: TANIT_CHAT_HOST_SOURCE,
        ok: true,
        kind: "hostStatus",
        nativeHost: nativeHostState(),
        state: "ready",
        extensionVersion: chrome.runtime.getManifest().version,
        lastError: diagnostics.lastError ?? null,
      });
      return true;
    }
    const reconnectOnSend = kind === "send" || kind === "realtimeStart" || kind === "liveStart" || kind === "liveSources";
    const rawMethod = kind === "providerRpc"
      ? (message as unknown as { method?: unknown }).method
      : undefined;
    const menuMethod = typeof rawMethod === "string" ? rawMethod : "";
    const reconnectOnMenu = menuMethod === "typeaheadPresetsGet" || menuMethod === "searchStart" || menuMethod === "chatSkillsList" || menuMethod === "chatCommandsList" || menuMethod === "homeRecentPathsGet" || menuMethod === "xbloxArtifactsGet";
    if (!nativePort && (reconnectOnSend || reconnectOnMenu || kind === "stop" || kind === "agentReload" || kind === "settings" || kind === "speak" || kind === "speakStop" || kind === "speakPause" || kind === "speakResume" || kind === "openPathInternal" || kind === "openPathDefault" || kind === "openPathFullscreen" || kind === "openUrlDefault" || kind === "providerRpc" || kind === "cliDirGet" || kind === "cliDirSet" || kind === "cliDirBrowse" || kind === "liveStop" || kind === "livePreview" || kind === "livePick" || kind === "liveMute" || kind === "liveVideo" || kind === "liveFrame")) {
      if (reconnectOnSend || reconnectOnMenu) {
        const why = lastNativeDrop === "idle" ? " after idle" : lastNativeDrop ? ` after ${lastNativeDrop}` : "";
        hostLog("info", `${reconnectOnSend ? "prompt" : `menu ${menuMethod}`} reconnect${why}`);
      }
      connectNativeHost();
    }
    if (!nativePort) {
      const why = lastNativeError ? `native host disconnected: ${lastNativeError}` : "native host disconnected";
      const layoutKind = kind === "composerClientRect" || kind === "filmStripClientRect" || kind === "pickDialogClientRect";
      if (!layoutKind) hostLog("error", `${kind}: ${why}`);
      sendResponse({
        source: TANIT_CHAT_HOST_SOURCE,
        ok: false,
        kind: "error",
        error: why,
      });
      return true;
    }
    const chromeRequestId = crypto.randomUUID();
    const waitMs = kind === "cliDirBrowse" ? 300000 : serverOptions ? 60000 : 20000;
    const releaseAfter =
      (serverOptions || kind === "cliDirGet" || kind === "cliDirSet" || kind === "cliDirBrowse") &&
      chatPanelPorts.size === 0;
    const timer = globalThis.setTimeout(() => {
      const pending = pendingChatReplies.get(chromeRequestId);
      if (!pending) return;
      pendingChatReplies.delete(chromeRequestId);
      pending({
        source: TANIT_CHAT_HOST_SOURCE,
        ok: false,
        kind: "error",
        chromeRequestId,
        error: "tanit did not answer in time",
      });
      if (releaseAfter && chatPanelPorts.size === 0) releaseNativeHostProcess("panel");
    }, waitMs);
    pendingChatReplies.set(chromeRequestId, (reply) => {
      globalThis.clearTimeout(timer);
      if (kind === "cliDirGet" || kind === "cliDirSet" || kind === "cliDirBrowse")
        console.info("[tanit-chrome] options host", kind, reply);
      sendResponse(reply);
      if (releaseAfter && chatPanelPorts.size === 0) releaseNativeHostProcess("panel");
    });
    void (async () => {
      if (serverOptions) await cliDirReady;
      const outbound: Record<string, unknown> = { ...message, chromeRequestId };
      if (kind === "send" || kind === "realtimeStart") {
        allowAgentControl();
        try {
          outbound.browser = await browserSnapshot();
        } catch {
          /* the turn still runs; tools fall back to the active tab */
        }
      }
      if (kind === "stop") void hideAgentControl();
      const post = (): boolean => {
        try {
          nativePort?.postMessage(outbound);
          return true;
        } catch (error) {
          hostLog("warn", `${kind}: post failed (${error instanceof Error ? error.message : String(error)})`);
          return false;
        }
      };
      if (post()) {
        if (kind === "send") hostLog("info", "prompt posted");
        return;
      }
      nativePort = null;
      if (reconnectOnSend || reconnectOnMenu) connectNativeHost();
      if (!post()) hostLog("error", `${kind}: post failed after reconnect`);
    })();
    return true;
  }
  const pageMessage = message as { type?: string; text?: unknown; paths?: unknown; nonce?: unknown; name?: unknown; bytes?: unknown; dataBase64?: unknown } | null;
  if (pageMessage?.type === "tanit-take-control") {
    if (sender.id !== chrome.runtime.id || sender.tab?.id == null || !takeAgentControl(sender.tab.id)) {
      sendResponse({ ok: false, error: "not allowed" });
      return true;
    }
    void requestNativeHost({ kind: "stop" });
    sendResponse({ ok: true });
    return true;
  }
  const pickerType = pageMessage?.type;
  if (
    pickerType === "tanit-speak" ||
    pickerType === "tanit-composer-insert" ||
    pickerType === "tanit-attach-paths" ||
    pickerType === "captureVisibleTab" ||
    pickerType === "tanit-import-bytes"
  ) {
    if (!isArmedPicker(sender, pageMessage?.nonce)) {
      sendResponse({ ok: false, error: "not allowed" });
      return true;
    }
    if (pickerType === "tanit-speak") {
      const text = pickerText(pageMessage?.text);
      if (!text) {
        sendResponse({ ok: false, error: "not allowed" });
        return true;
      }
      forwardChatPush({
        kind: "hostChatEvents",
        events: [{ method: "ttsStarted", args: [text] }],
      });
      void requestNativeHost({ kind: "speak", text }).then((reply) => sendResponse(reply));
      return true;
    }
    if (pickerType === "tanit-composer-insert") {
      const text = pickerComposerText(pageMessage?.text);
      if (!text) {
        sendResponse({ ok: false, error: "not allowed" });
        return true;
      }
      forwardChatPush({
        kind: "hostChatEvents",
        events: [{ method: "appendComposerText", args: [text] }],
      });
      sendResponse({ ok: true });
      return true;
    }
    if (pickerType === "tanit-attach-paths") {
      const paths = pickerPaths(pageMessage?.paths);
      if (!paths) {
        sendResponse({ ok: false, error: "not allowed" });
        return true;
      }
      // Same path as a pasted image: the side panel adds the file itself.
      // The native host ack does not update the filmstrip.
      forwardChatPush({
        source: TANIT_CHAT_HOST_SOURCE,
        kind: "hostChatEvents",
        events: [{ method: "appendContextPaths", args: [paths] }],
      });
      sendResponse({ ok: true });
      return true;
    }
    if (pickerType === "tanit-import-bytes") {
      const name = pickerFileName(pageMessage?.name);
      const body = pickerBase64(pageMessage?.dataBase64) ?? pickerBytes(pageMessage?.bytes);
      if (!name || !body || body.byteLength > 32 * 1024 * 1024) {
        sendResponse({ ok: false, error: "not allowed" });
        return true;
      }
      void importPickerBytes(name, body)
        .then((saved) => sendResponse(saved))
        .catch((error) =>
          sendResponse({ ok: false, error: error instanceof Error ? error.message : "screenshot save failed" }),
        );
      return true;
    }
    void captureVisibleTabPng(sender)
      .then((image) => sendResponse({ ok: true, image }))
      .catch((error) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
    return true;
  }
  if (!isExtensionPage(sender)) {
    sendResponse({ ok: false, error: "not allowed" });
    return true;
  }
  void dispatchBridgeRequest(message, sender).then(sendResponse);
  return true;
});

installAgentControlWatch();
