/**
 * Browser HTTP host for chat-next (`VITE_CHAT_HOST=web`).
 *
 * Chrome (`chrome`) and native WebView2 (`webview`) keep their own bridges.
 * Host apps (pm-pics) call `registerWebChatTransport` with HTTP helpers for
 * chat SSE, `GET /v1/models` (presets), and `GET /v1/credit`.
 */

import type { ChatPresetRow } from "@pm/shared/providers/types";
import type { ChatProviderClient } from "@pm/shared/providers/chatProviderClient";
import type { ProviderRpcResult } from "@pm/shared/web/hostBridge";
import { deliverHostMessage } from "@pm/shared/web/hostBridge";

import { isWebChatHost } from "./chatHost";

export type WebChatStreamHandlers = {
  onText?: (delta: string) => void;
  onEvent?: (ev: { type: string; data: Record<string, unknown> }) => void;
  signal?: AbortSignal;
};

export type WebChatCredit = {
  spend?: number;
  max_budget?: number | null;
};

export type WebChatStreamEvent = { type: string; data: Record<string, unknown> };

export type WebChatTransport = {
  streamChat: (
    body: Record<string, unknown>,
    handlers?: WebChatStreamHandlers,
  ) => Promise<{ text: string; events?: WebChatStreamEvent[] }>;
  /** `GET /v1/models` → chat presets (OpenAI list or `{ presets }`). */
  listPresets?: () => Promise<ChatPresetRow[]>;
  /** `GET /v1/credit` → PixlWiz spend / budget. */
  getCredit?: () => Promise<WebChatCredit | null>;
  /** `POST /v1/chat/ask` — unblock stream `ask_user` (`--consent-ui stream`). */
  postAskReply?: (body: Record<string, unknown>) => Promise<void>;
  /** `POST /v1/chat/consent` — unblock stream security consent. */
  postConsentReply?: (body: Record<string, unknown>) => Promise<void>;
  /**
   * Browser File → durable paths under the host VFS (pm-pics: `.tanit/uploads/…`).
   * Returned paths go on the filmstrip and `tanit.selection`.
   */
  importDroppedFiles?: (files: File[]) => Promise<string[]>;
};

function contextPathsFromMsg(msg: Record<string, unknown>): string[] {
  const raw = msg.context_paths ?? msg.contextPaths ?? msg.selection;
  if (!Array.isArray(raw)) return [];
  return raw.map((p) => String(p || "").trim()).filter(Boolean);
}

async function appendImportedPaths(paths: string[]): Promise<void> {
  if (!paths.length) return;
  try {
    const { usePmChatStore } = await import("./pmChatStore");
    usePmChatStore.getState().appendContextExtraPaths(paths);
  } catch (err) {
    console.warn("[webHost] appendContextExtraPaths failed", err);
  }
}

function pickFilesViaInput(multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve([]);
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = multiple;
    input.style.display = "none";
    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => {
      finish(Array.from(input.files || []));
    });
    input.addEventListener("cancel", () => finish([]));
    // Some browsers omit `cancel` when the dialog is dismissed — treat focus return with no files as cancel.
    window.addEventListener(
      "focus",
      () => {
        window.setTimeout(() => {
          if (!settled && !input.files?.length) finish([]);
        }, 300);
      },
      { once: true },
    );
    document.body.appendChild(input);
    input.click();
  });
}

type PmChatApi = {
  setBusy?: (busy: boolean) => void;
  agentStarted?: (agent: Record<string, unknown>) => void;
  agentDone?: (id: string, ok?: boolean, error?: string) => void;
  appendAssistantDelta?: (o: Record<string, unknown>) => void;
  completeAssistantText?: (o: Record<string, unknown>) => void;
  resetAssistantStream?: (o: Record<string, unknown>) => void;
  appendThinking?: (o: Record<string, unknown>) => void;
  appendText?: (o: Record<string, unknown>) => void;
  setTurnLlmUsage?: (raw: unknown) => void;
  startRun?: (runId: string, command: string) => void;
  appendRunChunk?: (runId: string, chunk: string, stream: "stdout" | "stderr") => void;
  finishRun?: (runId: string, exitCode: number, durationMs: number) => void;
  consentRequest?: (payload: Record<string, unknown>) => void;
  dismissConsent?: (reqId: string) => void;
  askUser?: (payload: Record<string, unknown>) => void;
  askUserDone?: (reqId: string) => void;
};

function strField(data: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = data[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function numField(data: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const k of keys) {
    const v = data[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return undefined;
}

function isImagePath(path: string): boolean {
  const ext = path.includes(".") ? path.slice(path.lastIndexOf(".") + 1).toLowerCase() : "";
  return ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp" || ext === "gif" || ext === "avif";
}

function stripTanitPrefix(raw: string): string {
  const s = String(raw || "").trim();
  return s.startsWith("tanit.") ? s.slice("tanit.".length) : s;
}

/** Prefer `data.type` (native `agent_serve_client`), then SSE event name. */
function resolveTanitEventType(ev: WebChatStreamEvent): string {
  const data = ev.data && typeof ev.data === "object" ? ev.data : {};
  const fromData = typeof data.type === "string" ? stripTanitPrefix(data.type) : "";
  const fromEv = stripTanitPrefix(ev.type || "");
  return fromData || fromEv;
}

/** Fresh `window.pmChat` each call (do not capture pre-mount undefined). */
function chatApi(): PmChatApi | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { pmChat?: PmChatApi }).pmChat;
}

/** Map `tanit.*` SSE events → `window.pmChat` (mirrors chrome `agent_serve_client`). */
function handleTanitStreamEvent(
  api: PmChatApi | undefined,
  runId: string,
  chatSessionId: string,
  ev: WebChatStreamEvent,
): void {
  if (!api) return;
  const type = resolveTanitEventType(ev);
  const data = ev.data && typeof ev.data === "object" ? ev.data : {};

  if (type === "thinking" || type === "reasoning") {
    const chunk = strField(data, "text", "delta");
    if (chunk) api.appendThinking?.({ runId, chatSessionId, text: chunk });
    return;
  }

  if (type === "tool_call" || type === "tool_result") {
    const name = strField(data, "name") || "tool";
    const text = strField(data, "text") || name;
    const id = strField(data, "id");
    const durationMs = numField(data, "duration_ms", "durationMs");
    const model = strField(data, "model");
    api.appendText?.({
      role: "tool",
      text,
      ...(id ? { toolCallId: id } : {}),
      ...(type === "tool_call" ? { toolRunning: true } : { toolRunning: false }),
      ...(durationMs != null ? { durationMs } : {}),
      ...(model ? { toolModel: model } : {}),
    });
    if (type === "tool_result") {
      const produced = strField(data, "path");
      if (produced) {
        api.appendText?.({
          role: isImagePath(produced) ? "image" : "file",
          text: produced,
        });
      }
    }
    return;
  }

  if (type === "tool_file_progress") {
    const id = strField(data, "id");
    if (!id) return;
    const evt = strField(data, "event");
    if (evt === "start") {
      api.startRun?.(id, strField(data, "command"));
    } else if (evt === "done") {
      api.finishRun?.(
        id,
        numField(data, "exit_code", "exitCode") ?? -1,
        numField(data, "duration_ms", "durationMs") ?? 0,
      );
    } else {
      const chunk = strField(data, "chunk");
      const stream = strField(data, "stream") === "stderr" ? "stderr" : "stdout";
      if (chunk) api.appendRunChunk?.(id, chunk, stream);
    }
    return;
  }

  if (type === "consent") {
    api.consentRequest?.(data);
    return;
  }

  if (type === "consent.dismiss") {
    const reqId = strField(data, "reqId", "req_id");
    if (reqId) api.dismissConsent?.(reqId);
    return;
  }

  if (type === "ask") {
    api.askUser?.(data);
    return;
  }

  if (type === "ask.dismiss" || type === "ask.done") {
    const reqId = strField(data, "reqId", "req_id");
    if (reqId) api.askUserDone?.(reqId);
  }
}

let transport: WebChatTransport | null = null;
let activeAbort: AbortController | null = null;
let runSeq = 0;

export function registerWebChatTransport(next: WebChatTransport | null): void {
  transport = next;
}

export function getWebChatTransport(): WebChatTransport | null {
  return transport;
}

/** Host-app File → path import (drop / paste / file picker). */
export async function importWebChatFiles(files: File[]): Promise<string[]> {
  const t = transport;
  if (!t?.importDroppedFiles || !files.length) return [];
  try {
    const paths = await t.importDroppedFiles(files);
    return Array.isArray(paths) ? paths.map((p) => String(p || "").trim()).filter(Boolean) : [];
  } catch (err) {
    console.warn("[webHost] importDroppedFiles failed", err);
    return [];
  }
}

function okResult<T>(data: T): ProviderRpcResult<T> {
  return { ok: true, data };
}

function errResult(error: string): ProviderRpcResult {
  return { ok: false, error };
}

/** ChatProviderClient backed by `registerWebChatTransport` (presets + credit + stubs). */
export function createWebChatProviderClient(): ChatProviderClient {
  return {
    getChatFields: async () => okResult({}),
    saveChatFields: async () => okResult(undefined),
    listChatPresets: async () => {
      const t = transport;
      if (!t?.listPresets) return errResult("web transport listPresets not registered");
      try {
        const presets = await t.listPresets();
        return okResult({ presets: Array.isArray(presets) ? presets : [] });
      } catch (e: unknown) {
        return errResult(e instanceof Error ? e.message : String(e));
      }
    },
    getCreditInfo: async () => {
      const t = transport;
      if (!t?.getCredit) return errResult("web transport getCredit not registered");
      try {
        const credit = await t.getCredit();
        if (!credit) return errResult("not signed in");
        return okResult({
          spend: credit.spend,
          max_budget: credit.max_budget ?? null,
        });
      } catch (e: unknown) {
        return errResult(e instanceof Error ? e.message : String(e));
      }
    },
  };
}

async function pushWebCreditToUi(): Promise<void> {
  const t = transport;
  if (!t?.getCredit) return;
  try {
    const credit = await t.getCredit();
    if (!credit) {
      deliverHostMessage({
        kind: "hostPixlwizCredit",
        ok: false,
        error: "not signed in",
      });
      return;
    }
    deliverHostMessage({
      kind: "hostPixlwizCredit",
      ok: true,
      spend: credit.spend,
      max_budget: credit.max_budget ?? null,
    });
  } catch (e: unknown) {
    deliverHostMessage({
      kind: "hostPixlwizCredit",
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

function newRunId(): string {
  runSeq += 1;
  return `web-${Date.now().toString(36)}-${runSeq}`;
}

function abortActive(): void {
  if (!activeAbort) return;
  try {
    activeAbort.abort();
  } catch {
    /* */
  }
  activeAbort = null;
}

async function handleSend(msg: Record<string, unknown>): Promise<void> {
  const prompt = String(msg.prompt ?? "").trim();
  if (!prompt) return;

  if (!transport) {
    chatApi()?.appendText?.({
      role: "error",
      text: "Web chat transport not registered (registerWebChatTransport).",
    });
    return;
  }

  abortActive();
  const ac = new AbortController();
  activeAbort = ac;

  const runId = newRunId();
  const chatSessionId =
    typeof msg.chat_session_id === "string" && msg.chat_session_id.trim()
      ? msg.chat_session_id.trim()
      : "web";
  const preset = typeof msg.preset === "string" ? msg.preset.trim() : "";
  let seq = 0;

  // Lazy store access — avoids webHost ↔ pmChatStore ↔ hostBridge import cycle,
  // and survives brief window.pmChat gaps (StrictMode remount).
  let storeApi: PmChatApi | null = null;
  const resolveApi = async (): Promise<PmChatApi | undefined> => {
    try {
      const { usePmChatStore } = await import("./pmChatStore");
      if (!usePmChatStore.getState().showToolCalls) {
        usePmChatStore.getState().toggleShowToolCalls();
      }
      if (!storeApi) {
        storeApi = {
          setBusy: (busy) => usePmChatStore.getState().setBusy(busy),
          agentStarted: (agent) => usePmChatStore.getState().agentStarted(agent as never),
          agentDone: (id, ok, error) => usePmChatStore.getState().agentDone(id, ok, error),
          appendAssistantDelta: (o) => usePmChatStore.getState().appendAssistantDelta(o as never),
          completeAssistantText: (o) => usePmChatStore.getState().completeAssistantText(o as never),
          resetAssistantStream: (o) => usePmChatStore.getState().resetAssistantStream(o as never),
          appendThinking: (o) => usePmChatStore.getState().appendThinking(o as never),
          appendText: (o) =>
            usePmChatStore.getState().appendText({
              role: o.role as never,
              text: typeof o.text === "string" ? o.text : undefined,
              toolProvider: typeof o.toolProvider === "string" ? o.toolProvider : undefined,
              toolModel: typeof o.toolModel === "string" ? o.toolModel : undefined,
              durationMs: typeof o.durationMs === "number" ? o.durationMs : undefined,
              toolCallId: typeof o.toolCallId === "string" ? o.toolCallId : undefined,
              toolRunning: typeof o.toolRunning === "boolean" ? o.toolRunning : undefined,
            }),
          setTurnLlmUsage: (raw) => usePmChatStore.getState().setTurnLlmUsage(raw),
          startRun: (id, command) => usePmChatStore.getState().startRun(id, command),
          appendRunChunk: (id, chunk, stream) => usePmChatStore.getState().appendRunChunk(id, chunk, stream),
          finishRun: (id, exitCode, durationMs) => usePmChatStore.getState().finishRun(id, exitCode, durationMs),
          consentRequest: (payload) => usePmChatStore.getState().appendConsent(payload as never),
          dismissConsent: (reqId) => usePmChatStore.getState().dismissConsent(reqId),
          askUser: (payload) => {
            const reqId = strField(payload, "reqId", "req_id");
            if (!reqId) return;
            const kindRaw = strField(payload, "kind") || "text";
            const kind =
              kindRaw === "choice" || kindRaw === "multi_choice" || kindRaw === "confirm"
                ? kindRaw
                : "text";
            const optionsRaw = payload.options;
            const options = Array.isArray(optionsRaw)
              ? optionsRaw.filter((s): s is string => typeof s === "string")
              : [];
            const defaultIndicesRaw = payload.defaultIndices;
            usePmChatStore.getState().appendAsk({
              reqId,
              kind: kind as "text" | "choice" | "multi_choice" | "confirm",
              question: strField(payload, "question"),
              options,
              placeholder: strField(payload, "placeholder"),
              multiline: payload.multiline === true,
              defaultText:
                typeof payload.defaultText === "string" ? payload.defaultText : undefined,
              defaultIndex:
                typeof payload.defaultIndex === "number" ? payload.defaultIndex : undefined,
              defaultIndices: Array.isArray(defaultIndicesRaw)
                ? defaultIndicesRaw.filter((n): n is number => typeof n === "number")
                : undefined,
              defaultBool:
                typeof payload.defaultBool === "boolean" ? payload.defaultBool : undefined,
            });
          },
          askUserDone: (reqId) => usePmChatStore.getState().dismissAsk(reqId, "cancelled"),
        };
      }
    } catch {
      /* */
    }
    return chatApi() ?? storeApi ?? undefined;
  };

  const api = (await resolveApi()) ?? chatApi();
  api?.setBusy?.(true);
  api?.agentStarted?.({
    id: runId,
    name: "tanit",
    status: "running",
    chatSessionId,
    chat_session_id: chatSessionId,
  });

  const selection = contextPathsFromMsg(msg);
  const tanit: Record<string, unknown> = { session_id: chatSessionId };
  if (selection.length) tanit.selection = selection;

  const body: Record<string, unknown> = {
    messages: [{ role: "user", content: prompt }],
    stream: true,
    tanit,
  };
  if (selection.length) body.selection = selection;
  if (preset) body.model = preset;

  // Prefer store once resolved — same sink as window.pmChat, no remount gaps.
  const liveApi = (): PmChatApi | undefined => storeApi ?? chatApi() ?? undefined;

  const pushEvent = (ev: WebChatStreamEvent) => {
    handleTanitStreamEvent(liveApi(), runId, chatSessionId, ev);
  };

  try {
    const { text } = await transport.streamChat(body, {
      signal: ac.signal,
      onText: (delta) => {
        seq += 1;
        liveApi()?.appendAssistantDelta?.({
          runId,
          chatSessionId,
          seq,
          delta,
        });
      },
      onEvent: pushEvent,
    });

    if (ac.signal.aborted) {
      liveApi()?.resetAssistantStream?.({ runId, chatSessionId, reason: "cancelled" });
      liveApi()?.agentDone?.(runId, false, "cancelled");
    } else {
      liveApi()?.completeAssistantText?.({ runId, chatSessionId, text });
      liveApi()?.agentDone?.(runId, true);
    }
  } catch (err: unknown) {
    if (ac.signal.aborted) {
      liveApi()?.resetAssistantStream?.({ runId, chatSessionId, reason: "cancelled" });
      liveApi()?.agentDone?.(runId, false, "cancelled");
    } else {
      const message = err instanceof Error ? err.message : String(err);
      liveApi()?.resetAssistantStream?.({ runId, chatSessionId, reason: "error" });
      liveApi()?.appendText?.({ role: "error", text: message });
      liveApi()?.agentDone?.(runId, false, message);
    }
  } finally {
    if (activeAbort === ac) activeAbort = null;
    liveApi()?.setBusy?.(false);
  }
}

/** Handle outbound `postHost` when `VITE_CHAT_HOST=web`. */
export function handleWebHostPost(msg: Record<string, unknown>): void {
  if (!isWebChatHost()) return;
  const kind = String(msg.kind ?? "");

  switch (kind) {
    case "send":
      void handleSend(msg);
      return;
    case "addContextPaths": {
      const paths = Array.isArray(msg.paths)
        ? msg.paths.map((p) => String(p || "").trim()).filter(Boolean)
        : [];
      void appendImportedPaths(paths);
      return;
    }
    case "pickContextPaths": {
      const mode = String(msg.mode || "files");
      if (mode === "folder") {
        console.warn("[webHost] folder pick is not supported in the browser host");
        return;
      }
      void pickFilesViaInput(true).then(async (files) => {
        const paths = await importWebChatFiles(files);
        await appendImportedPaths(paths);
      });
      return;
    }
    case "stop":
    case "realtimeStop":
      abortActive();
      return;
    case "clear":
      abortActive();
      return;
    case "askUserReply": {
      const t = transport;
      if (!t?.postAskReply) {
        console.warn("[webHost] askUserReply ignored: postAskReply not registered");
        return;
      }
      void t.postAskReply(msg).catch((err: unknown) => {
        console.warn("[webHost] postAskReply failed", err);
      });
      return;
    }
    case "consentReply": {
      const t = transport;
      if (!t?.postConsentReply) {
        console.warn("[webHost] consentReply ignored: postConsentReply not registered");
        return;
      }
      void t.postConsentReply(msg).catch((err: unknown) => {
        console.warn("[webHost] postConsentReply failed", err);
      });
      return;
    }
    case "pixlwizRefreshAuth":
      void pushWebCreditToUi();
      return;
    case "ready":
    case "requestContext":
    case "chatWebState":
    case "hostLog":
      return;
    default:
      // File picks, path opens, STT, etc. need native/chrome — no-op on web.
      return;
  }
}
