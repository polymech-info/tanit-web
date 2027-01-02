import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { DEMO_SESSION_ID } from "@/chat/demoSession";

import { persistChatSessionSnapshot, loadChatSessionFull, peekChatSessionCache } from "@pm/shared/chat/chatSessionsBackend";
import {
  installPolyMechHostApi, nextPixlwizDeadline, normalizePixlwizAuthPayload,
  pixlwizSessionState, type PixlwizAuthPayload,
} from "@pm/shared/web/hostBridge";
import {
  attachWebviewMessageBridge,
  callProviderRpc,
  cancelComposerReadyRetry,
  hasWebProviderHost,
  postComposerReadyToHost,
  postHost,
} from "./hostBridge";
import { ensureMarkdownConfigured } from "./markdownSetup";
import { isTestStripDevActive, loadTestStripPaths } from "./testStripDev";
import { useChatCompact, usePastSessionsAutoCollapse, useSidebarDrawerSwipe } from "./chatLayout";
import { chatCredit } from "@pm/shared/providers/chatProviderClient";
import { computeFilmstripShown, usePmChatStore } from "./pmChatStore";
import { getChromeHostLink, isChromeChatHost, subscribeChromeHostLink } from "./chatHost";
import { applyLaunchPromptToComposer } from "./launchPrompt";
import { applyLaunchSrcToContext, hasLaunchSrcFromArgs } from "./launchContext";
import { getLiveComposerPlainText, mergeAppendComposerDraft, setLiveComposerPlainText } from "./composerDraftBridge";
import { ChatComposerDock } from "./ChatComposerDock";
import { ChatMainPane } from "./agentFlowTranscriptPane";
import { PastSessionsSidebar } from "./PastSessionsSidebar";
import { DesignPresetsModal } from "./DesignPresetsModal";
import { ResizePresetsModal } from "./ResizePresetsModal";
import { ChromePromptPresetsModal } from "./ChromePromptPresetsModal";
import { QuickActionsModal } from "./QuickActionsModal";
import { FilmstripAddDialog } from "./FilmstripAddDialog";
import { VideoStyleKitDialog } from "./workflows/VideoStyleKitDialog";
import { FilmstripCollapsedBar, SelectionFilmStrip } from "./SelectionFilmStrip";
import { ChatSearchOverlay } from "./ChatSearchOverlay";
import { ChatToolbar } from "./ChatToolbar";
import { ToolOutputStrip } from "./ToolOutputStrip";
import { t } from "./i18n.js";
import { IconChevLeft } from "./svgIcons";

export type PmImageChatComposerProps = {
  sessionId: string;
};

let launchMicAutoStartPosted = false;
let launchMicAutoStartTimer: ReturnType<typeof setInterval> | null = null;

function optionHasValue(value: unknown, expected: string): boolean {
  if (Array.isArray(value)) return value.some((item) => optionHasValue(item, expected));
  return String(value ?? "").toLowerCase() === expected;
}

function shouldAutoStartMicFromArgs(): boolean {
  try {
    return optionHasValue(installPolyMechHostApi().args().options.mic, "start");
  } catch {
    return false;
  }
}

function postLaunchMicAutoStart(): void {
  if (launchMicAutoStartPosted || !shouldAutoStartMicFromArgs()) return;
  if (hasWebProviderHost()) {
    usePmChatStore.getState().setSttRecording(true);
    postHost({ kind: "sttStart" });
    launchMicAutoStartPosted = true;
    if (launchMicAutoStartTimer !== null) {
      clearInterval(launchMicAutoStartTimer);
      launchMicAutoStartTimer = null;
    }
    return;
  }

  if (launchMicAutoStartTimer !== null) return;
  const deadline = Date.now() + 12_000;
  launchMicAutoStartTimer = setInterval(() => {
    if (launchMicAutoStartPosted || Date.now() > deadline) {
      if (launchMicAutoStartTimer !== null) {
        clearInterval(launchMicAutoStartTimer);
        launchMicAutoStartTimer = null;
      }
      return;
    }
    postLaunchMicAutoStart();
  }, 50);
}

function cancelLaunchMicAutoStartRetry(): void {
  if (launchMicAutoStartTimer !== null) {
    clearInterval(launchMicAutoStartTimer);
    launchMicAutoStartTimer = null;
  }
}

function chatEntriesSig(rows: { id: number; role: string; text: string }[]): string {
  return JSON.stringify(rows.map((e) => [e.id, e.role, e.text]));
}

/**
 * Full pm-image chat shell: host bridge, RPC, i18n, transcript, quick tools, composer.
 * Mirrors `ref/main.js` behaviour for WebView2 + local development (mock RPC when no webview).
 */
export function PmImageChatComposer({ sessionId }: PmImageChatComposerProps) {
  const [pixlwizAuth, setPixlwizAuth] = useState<PixlwizAuthPayload | null>(null);
  const embedFeatures = usePmChatStore((s) => s.embedFeatures);
  const showQuickActionEditor = usePmChatStore((s) => s.showQuickActionEditor);
  const showChromePromptEditor = usePmChatStore((s) => s.showChromePromptEditor);
  const showDesignPresetEditor = usePmChatStore((s) => s.showDesignPresetEditor);
  const showResizePresetEditor = usePmChatStore((s) => s.showResizePresetEditor);
  const filmstripShown = usePmChatStore((s) => computeFilmstripShown(s));
  const filmstripEnabled = usePmChatStore((s) => s.embedFeatures.filmstrip);
  const pastSessionsEnabled = usePmChatStore((s) => s.embedFeatures.pastSessions);
  const voiceInputEnabled = usePmChatStore((s) => s.embedFeatures.voiceInput);
  const entries = usePmChatStore((s) => s.entries);
  const pastSessionsOpen = usePmChatStore((s) => s.pastSessionsOpen);
  const sidebarDrawerOpen = usePmChatStore((s) => s.sidebarDrawerOpen);
  const setSidebarDrawerOpen = usePmChatStore((s) => s.setSidebarDrawerOpen);
  const sessionHydrateNonce = usePmChatStore((s) => s.sessionHydrateNonce);
  const togglePastSessions = usePmChatStore((s) => s.togglePastSessions);
  const [sidebarOverlayOpen, setSidebarOverlayOpen] = useState(false);
  const [drawerDragPx, setDrawerDragPx] = useState<number | null>(null);
  const chatRootRef = useRef<HTMLDivElement>(null);
  const chatPanelRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const loadedEntriesSigRef = useRef("");
  usePastSessionsAutoCollapse(chatRootRef);
  const compactShell = useChatCompact(chatRootRef);

  const showPermanentSidebar = pastSessionsEnabled && pastSessionsOpen && !compactShell;
  const showPeek = pastSessionsEnabled && !pastSessionsOpen && !compactShell;
  const showMobileDrawer = pastSessionsEnabled && compactShell;
  const drawerVisible = showMobileDrawer && (sidebarDrawerOpen || drawerDragPx !== null);

  useSidebarDrawerSwipe({
    enabled: showMobileDrawer,
    open: sidebarDrawerOpen,
    rootRef: chatRootRef,
    drawerRef,
    onOpen: () => setSidebarDrawerOpen(true),
    onClose: () => setSidebarDrawerOpen(false),
    onDrag: setDrawerDragPx,
  });

  useEffect(() => {
    if (!compactShell && sidebarDrawerOpen) setSidebarDrawerOpen(false);
  }, [compactShell, sidebarDrawerOpen, setSidebarDrawerOpen]);

  useEffect(() => {
    if (!sidebarDrawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setSidebarDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarDrawerOpen, setSidebarDrawerOpen]);

  useEffect(() => {
    ensureMarkdownConfigured();
  }, []);

  /** Before paint / user input: match store id to prop so `send()` can persist immediately. */
  useLayoutEffect(() => {
    usePmChatStore.getState().setActiveSessionId(sessionId);
  }, [sessionId]);

  useEffect(() => {
    const handleConsentRequest = (payload: unknown) => {
      console.log("[consent-bridge] handleConsentRequest", {
        payloadType: payload == null ? "null" : typeof payload,
        reqId: payload && typeof payload === "object"
          ? (payload as { reqId?: unknown }).reqId
          : undefined,
        tool: payload && typeof payload === "object"
          ? (payload as { tool?: unknown }).tool
          : undefined,
        hasWebview: hasWebProviderHost(),
        bridgeAttached: Boolean(window.chrome?.webview?.addEventListener),
      });
      if (!payload || typeof payload !== "object") {
        console.warn("[consent-bridge] handleConsentRequest ignored: invalid payload");
        return;
      }
      usePmChatStore.getState().appendConsent(
        payload as import("@pm/shared/security/types").ConsentRequestPayload
      );
    };
    const handleAiConsentReviewResult = (payload: unknown) => {
      console.log("[consent-bridge] handleAiConsentReviewResult", {
        reqId: payload && typeof payload === "object"
          ? (payload as { reqId?: unknown }).reqId
          : undefined,
        hasReview: Boolean(
          payload && typeof payload === "object"
            && (payload as { aiReview?: unknown }).aiReview,
        ),
      });
      if (!payload || typeof payload !== "object") return;
      const p = payload as {
        reqId?: unknown;
        aiReview?: import("@pm/shared/security/types").AiConsentReviewPayload;
      };
      if (typeof p.reqId !== "string" || !p.aiReview) {
        console.warn("[consent-bridge] handleAiConsentReviewResult ignored: missing reqId or aiReview");
        return;
      }
      usePmChatStore.getState().updateConsentReview(p.reqId, p.aiReview);
    };
    const handleDismissConsent = (payload: unknown) => {
      const reqId = typeof payload === "string"
        ? payload
        : payload && typeof payload === "object" && typeof (payload as { reqId?: unknown }).reqId === "string"
          ? (payload as { reqId: string }).reqId
          : "";
      console.log("[consent-bridge] handleDismissConsent", { reqId, payloadType: typeof payload });
      if (!reqId) {
        console.warn("[consent-bridge] handleDismissConsent ignored: missing reqId");
        return;
      }
      usePmChatStore.getState().dismissConsent(reqId);
    };

    const detach = attachWebviewMessageBridge({
      onHostChatWeb: (doc) => {
        usePmChatStore.getState().applyHostPersistence(doc);
      },
      onHostPixlwizAuth: (o) => {
        const auth = normalizePixlwizAuthPayload(o);
        if (pixlwizSessionState(auth) !== "active") usePmChatStore.getState().setPixlwizCredit(null);
        setPixlwizAuth(auth);
      },
      onHostPixlwizCredit: (c) => {
        usePmChatStore.getState().setPixlwizCredit(chatCredit(c));
      },
      onHostSetActiveChatPreset: (id) => {
        // Own-ribbon / settings already persisted this id. Don't post chatWebState back.
        usePmChatStore.getState().acceptHostChatPreset(id);
      },
      onHostRequestChatWebState: () => {
        usePmChatStore.getState().flushChatWebStateToHostNow();
      },
      onHostRefreshChatPresets: () => {
        void usePmChatStore.getState().refreshChatPresets();
      },
      onHostRefreshChatCommands: () => {
        usePmChatStore.getState().notifyChatCommandsChanged();
      },
      onHostEvent: (type, payload) => {
        if (type.startsWith("security.consent")) {
          console.log("[consent-bridge] onHostEvent dispatch", type, {
            reqId: payload && typeof payload === "object"
              ? (payload as { reqId?: unknown }).reqId
              : undefined,
          });
        }
        switch (type) {
          case "security.consent.request":
            handleConsentRequest(payload);
            break;
          case "security.consent.reviewResult":
            handleAiConsentReviewResult(payload);
            break;
          case "security.consent.dismiss":
            handleDismissConsent(payload);
            break;
        }
      },
    });

    const api = {
      appendText: (o: {
        role?: string; text?: string;
        toolProvider?: string; toolModel?: string; durationMs?: number;
        toolCallId?: string; toolRunning?: boolean;
      }) =>
        usePmChatStore.getState().appendText({
          role: o.role as never,
          text: o.text,
          toolProvider: o.toolProvider,
          toolModel: o.toolModel,
          durationMs: o.durationMs,
          toolCallId: o.toolCallId,
          toolRunning: o.toolRunning,
        }),
      appendAssistantDelta: (o: {
        runId?: string; chatSessionId?: string; agentSessionId?: string;
        seq?: number; delta?: string; agentPrefix?: string;
      }) => usePmChatStore.getState().appendAssistantDelta(o),
      completeAssistantText: (o: {
        runId?: string; chatSessionId?: string; agentSessionId?: string; text?: string;
      }) => usePmChatStore.getState().completeAssistantText(o),
      resetAssistantStream: (o: {
        runId?: string; chatSessionId?: string; agentSessionId?: string; reason?: string;
      }) => usePmChatStore.getState().resetAssistantStream(o),
      appendThinking: (o: {
        runId?: string; chatSessionId?: string; agentSessionId?: string; text?: string;
      }) => usePmChatStore.getState().appendThinking(o),
      appendUi: (ui: import("./pmChatStore").GenerativeUI) =>
        usePmChatStore.getState().appendUi(ui),
      setTurnLlmUsage: (raw: unknown) => usePmChatStore.getState().setTurnLlmUsage(raw),
      appendUser: (text: string) => usePmChatStore.getState().appendUser(text),
      appendContextPaths: (paths: unknown) => {
        const list = Array.isArray(paths) ? paths.map((p) => String(p ?? "")) : [];
        usePmChatStore.getState().appendContextExtraPaths(list);
      },
      setStatus: (o: {
        selection?: string[];
        explorer_selection?: string[];
        context_extra?: string[];
        restore_paths?: string[];
        folder?: string;
        selection_bytes?: number;
        selectionBytes?: number;
        workspace?: string;
        saved_chat_planner_enabled?: boolean;
        features?: { pixlwizAuth?: boolean; pixlwizShare?: boolean };
      }) => {
        installPolyMechHostApi().setStatus(o);
        usePmChatStore.getState().setStatus(o);
      },
      setBusy: (busy: boolean) => usePmChatStore.getState().setBusy(busy),
      agentStarted: (agent: {
        id?: string; name?: string; display_name?: string; status?: string;
        log_path?: string; logPath?: string; session_id?: string; sessionId?: string;
        chat_session_id?: string; chatSessionId?: string;
        instruction?: string; goal?: string;
      }) => usePmChatStore.getState().agentStarted({
        id: String(agent?.id || ""),
        name: String(agent?.name || agent?.display_name || agent?.id || "agent"),
        status: "running",
        logPath: typeof agent?.logPath === "string" ? agent.logPath : agent?.log_path,
        sessionId: typeof agent?.sessionId === "string" ? agent.sessionId : agent?.session_id,
        chatSessionId:
          typeof agent?.chatSessionId === "string"
            ? agent.chatSessionId
            : agent?.chat_session_id,
        instruction:
          typeof agent?.instruction === "string" && agent.instruction.trim()
            ? agent.instruction.trim()
            : typeof agent?.goal === "string" && agent.goal.trim()
              ? agent.goal.trim()
              : undefined,
      }),
      agentDone: (id: string, ok?: boolean, error?: string) =>
        usePmChatStore.getState().agentDone(id, ok !== false, error),
      // ask_user inline questionary (see ChatWebPanel_AskUser.cpp).
      // Host posts `askUser({reqId, kind, question, options, ...})`; the inline
      // <AskUserInline> form in ChatTranscript renders it, then calls
      // `submitAsk(reqId, payload)` from the store which posts `askUserReply`.
      askUser: (payload: {
        reqId?: string; kind?: string; question?: string;
        options?: string[]; placeholder?: string; multiline?: boolean;
        defaultText?: string; defaultIndex?: number;
        defaultIndices?: number[]; defaultBool?: boolean;
      }) => {
        const reqId = String(payload?.reqId || "");
        if (!reqId) return;
        const kindRaw = String(payload?.kind || "text");
        const kind =
          kindRaw === "choice" || kindRaw === "multi_choice" || kindRaw === "confirm"
            ? kindRaw
            : "text";
        usePmChatStore.getState().appendAsk({
          reqId,
          kind: kind as "text" | "choice" | "multi_choice" | "confirm",
          question: String(payload?.question || ""),
          options: Array.isArray(payload?.options)
            ? payload!.options!.filter((s): s is string => typeof s === "string")
            : [],
          placeholder: typeof payload?.placeholder === "string" ? payload.placeholder : "",
          multiline: payload?.multiline === true,
          defaultText: typeof payload?.defaultText === "string" ? payload.defaultText : undefined,
          defaultIndex: typeof payload?.defaultIndex === "number" ? payload.defaultIndex : undefined,
          defaultIndices: Array.isArray(payload?.defaultIndices)
            ? payload!.defaultIndices!.filter((n): n is number => typeof n === "number")
            : undefined,
          defaultBool: typeof payload?.defaultBool === "boolean" ? payload.defaultBool : undefined,
        });
      },
      // Host calls this after `ResolveAskUserReply` resolves the promise — the
      // form is already collapsed locally on submit, so this is a defensive
      // no-op on the happy path. On cancellation the form is still open and
      // dismissAsk flips it to the answered state.
      askUserDone: (reqId: string) => {
        if (!reqId) return;
        usePmChatStore.getState().dismissAsk(String(reqId), "cancelled");
      },
      // Security consent surface (see ChatWebPanel_Consent.cpp).
      consentRequest: handleConsentRequest,
      aiConsentReviewResult: handleAiConsentReviewResult,
      dismissConsent: handleDismissConsent,
      setLocale: (code: string) => usePmChatStore.getState().setLocale(code),
      clear: () => usePmChatStore.getState().clear(),
      setFontExtraPt: (n: number) => usePmChatStore.getState().setFontExtraPt(n),
      applyHostPersistence: (doc: unknown) => usePmChatStore.getState().applyHostPersistence(doc),
      setAgentJson: (text: string | null) => usePmChatStore.getState().setAgentJson(text),
      // STT callbacks (fired by ChatWebPanel.cpp via RunJsNow)
      sttReady: () => usePmChatStore.getState().setSttRecording(true),
      sttLevel: (level: number) => usePmChatStore.getState().setSttLevel(level),
      micBusy: (active: boolean) => usePmChatStore.getState().setMicBusy(active),
      sttPartial: (text: string) => usePmChatStore.getState().setSttPartial(text),
      sttCommitted: (text: string) => usePmChatStore.getState().appendSttCommitted(text),
      sttError: (msg: string) => {
        usePmChatStore.getState().setSttRecording(false);
        console.error("STT error:", msg);
      },
      sttDone: () => usePmChatStore.getState().setSttRecording(false),
      // Realtime (speech-to-speech) session callbacks (fired by ChatWebPanel_Media.cpp)
      realtimeReady: () => usePmChatStore.getState().onRealtimeReady(),
      realtimeTextDelta: (delta: string) => usePmChatStore.getState().onRealtimeTextDelta(delta),
      realtimeTranscriptDelta: (delta: string) => usePmChatStore.getState().onRealtimeTranscriptDelta(delta),
      realtimeUserTranscript: (text: string, final: boolean) =>
        usePmChatStore.getState().onRealtimeUserTranscript(text, final),
      realtimeResponseDone: () => usePmChatStore.getState().onRealtimeResponseDone(),
      realtimeError: (msg: string) => usePmChatStore.getState().onRealtimeError(msg),
      realtimeAuthError: (msg: string) => usePmChatStore.getState().onRealtimeAuthError(msg),
      realtimeNetworkError: (msg: string) => usePmChatStore.getState().onRealtimeNetworkError(msg),
      realtimeDone: () => usePmChatStore.getState().onRealtimeDone(),
      liveReady: () => usePmChatStore.getState().onLiveReady(),
      liveState: (state: { video?: boolean; muted?: boolean }) => usePmChatStore.getState().onLiveState(state || {}),
      liveError: (msg: string) => usePmChatStore.getState().onLiveError(msg),
      liveDone: () => usePmChatStore.getState().onLiveDone(),
      liveUserTranscript: (text: string, final: boolean) =>
        usePmChatStore.getState().onLiveUserTranscript(text, final === true),
      liveTranscriptDelta: (delta: string) => usePmChatStore.getState().onLiveTranscriptDelta(delta),
      liveResponseDone: () => usePmChatStore.getState().onLiveResponseDone(),
      liveSources: (catalog: unknown) => {
        window.dispatchEvent(new CustomEvent("pm-live-sources", { detail: catalog }));
      },
      livePreview: (payload: unknown) => {
        window.dispatchEvent(new CustomEvent("pm-live-preview", { detail: payload }));
      },
      livePick: (payload: unknown) => {
        window.dispatchEvent(new CustomEvent("pm-live-pick", { detail: payload }));
      },
      realtimePushToTalk: (held: boolean, latched?: boolean) =>
        usePmChatStore.getState().setRealtimePushToTalkHeld(held === true, latched === true),
      setRunFolder: (folder: string) =>
        usePmChatStore.getState().setRunFolder(folder),
      startRun: (runId: string, command: string) =>
        usePmChatStore.getState().startRun(runId, command),
      appendRunChunk: (runId: string, chunk: string, stream: "stdout" | "stderr") =>
        usePmChatStore.getState().appendRunChunk(runId, chunk, stream),
      finishRun: (runId: string, exitCode: number, durationMs: number) =>
        usePmChatStore.getState().finishRun(runId, exitCode, durationMs),
      // TTS speak callbacks (fired by ChatWebPanel.cpp EventCallback)
      ttsStarted: (text?: string) => usePmChatStore.getState().beginSpeak(typeof text === "string" ? text : "", "host"),
      ttsPaused: () => usePmChatStore.getState().setTtsPaused(true),
      ttsResumed: () => usePmChatStore.getState().setTtsPlaying(true),
      ttsDone: () => usePmChatStore.getState().endSpeak(),
      // Video snapshot callbacks (fired by ChatWebPanel.cpp via RunJsNow)
      videoSnapshotDone: (path: string) => {
        usePmChatStore.getState().setVideoSnapBusy(false);
        postHost({ kind: "addContextPaths", paths: [path] });
      },
      videoSnapshotError: (msg: string) => {
        usePmChatStore.getState().setVideoSnapBusy(false);
        console.error("webcam snapshot error:", msg);
      },
      /** Pre-fill the composer (C++ SeedComposer / UI `--prompt`). */
      setDraftText: (text: string) => {
        const next = String(text ?? "");
        usePmChatStore.getState().setInputDraft(next);
        setLiveComposerPlainText(next);
      },
      /** Page or viewer text selection. Empty text clears the composer pill. */
      setTextSelection: (payload: { text?: string; source?: string } | null) => {
        const text = payload && typeof payload === "object" ? payload.text : "";
        const source = payload && typeof payload === "object" && typeof payload.source === "string"
          ? payload.source
          : "";
        usePmChatStore.getState().notePageSelection({ text, source });
      },
      /** Page-picker element: pill plus the truncated pick sentence. */
      appendComposerText: (text: string) => {
        const next = String(text ?? "").trim();
        if (!next) return;
        const draft = getLiveComposerPlainText() || usePmChatStore.getState().inputDraft;
        const merged = mergeAppendComposerDraft(draft, next);
        usePmChatStore.getState().setInputDraft(merged);
        setLiveComposerPlainText(merged);
      },
      /** Auto-send the current draft (UI `--send`). */
      send: () => usePmChatStore.getState().send(),
      commandRunEvent: (event: { phase?: string; commandId?: string; error?: string; exitCode?: number }) => {
        const phase = String(event?.phase || "");
        const failed = phase === "failed" || phase === "cancelled" || (phase === "exited" && Number(event?.exitCode) !== 0);
        if (!failed) return;
        const id = String(event?.commandId || "command");
        const err = String(event?.error || "").trim();
        usePmChatStore.getState().appendText({
          role: "error",
          text: err ? `${id}: ${err}` : `${id} failed`,
        });
      },
    };
    installPolyMechHostApi().chat = api;
    window.pmChat = api;

    postComposerReadyToHost();
    postLaunchMicAutoStart();

    return () => {
      detach();
      cancelComposerReadyRetry();
      cancelLaunchMicAutoStartRetry();
      if (window.pm?.chat === api) delete window.pm.chat;
      if (window.pmChat === api) delete window.pmChat;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadedEntriesSigRef.current = "";
    const st = usePmChatStore.getState();
    st.setActiveSessionId(sessionId);
    const primed = peekChatSessionCache(sessionId);
    if (primed?.entries?.length) {
      st.applyLoadedSession(primed);
    } else {
      st.resetSessionSurface();
    }
    // Transcript reset only — host selection / viewer refs stay on the store.
    applyLaunchPromptToComposer();
    applyLaunchSrcToContext();
    void (async () => {
      let loaded = primed ?? await loadChatSessionFull(sessionId);
      if (!loaded?.entries?.length && !primed) {
        await new Promise((r) => setTimeout(r, 120));
        if (cancelled) return;
        loaded = await loadChatSessionFull(sessionId);
      }
      if (cancelled) return;
      if (usePmChatStore.getState().activeSessionId !== sessionId) return;
      if (loaded?.entries?.length) {
        usePmChatStore.getState().applyLoadedSession(loaded);
        applyLaunchPromptToComposer();
      } else if (!hasWebProviderHost() && sessionId === DEMO_SESSION_ID && !hasLaunchSrcFromArgs()) {
        usePmChatStore.getState().injectDevSampleTranscript();
      }
      loadedEntriesSigRef.current = chatEntriesSig(usePmChatStore.getState().entries);
      if (hasWebProviderHost() && usePmChatStore.getState().embedFeatures.pixlwizAuth && !isChromeChatHost())
        postHost({ kind: "pixlwizRefreshAuth" });
      if (cancelled) return;
      await usePmChatStore.getState().bootstrapProviderUi();
      if (cancelled) return;
      if (usePmChatStore.getState().activeSessionId !== sessionId) return;
      // Session restore / bootstrap must not wipe CLI --prompt / --src context.
      applyLaunchPromptToComposer();
      applyLaunchSrcToContext();
      // Re-pull explorer / viewer refs after the large session slice lands.
      if (hasWebProviderHost()) postHost({ kind: "requestContext" });
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, sessionHydrateNonce]);

  useEffect(() => {
    if (!isChromeChatHost() || !embedFeatures.pixlwizAuth) return;
    let generation = 0;
    let inflight = false;
    let timer: number | undefined;
    let last: PixlwizAuthPayload | null = null;
    const clearAccount = () => {
      last = null;
      setPixlwizAuth(null);
      usePmChatStore.getState().setPixlwizCredit(null);
    };
    const accept = (auth: PixlwizAuthPayload) => {
      const store = usePmChatStore.getState();
      const active = pixlwizSessionState(auth) === "active";
      if (!active) store.setPixlwizCredit(null);
      else if (pixlwizSessionState(last) !== "active" || auth.expires_at_unix !== last?.expires_at_unix) {
        store.setPixlwizCredit(null);
        void store.refreshCredit();
      }
      last = auth;
      setPixlwizAuth(auth);
      window.clearTimeout(timer);
      const deadline = nextPixlwizDeadline(auth);
      if (deadline !== undefined)
        timer = window.setTimeout(pull, Math.min(2_147_483_647, deadline - Date.now()));
    };
    const pull = () => {
      if (last?.logged_in && pixlwizSessionState(last) !== "active") clearAccount();
      if (inflight || document.hidden) return;
      inflight = true;
      const request = ++generation;
      void callProviderRpc<Record<string, unknown>>({ method: "getAccountStatus" })
        .then((reply) => {
          if (request !== generation) return;
          accept(reply.ok && reply.data ? normalizePixlwizAuthPayload(reply.data)
            : { read_ok: false, read_error: "server_down" });
        })
        .catch(() => {
          if (request === generation) accept({ read_ok: false, read_error: "server_down" });
        })
        .finally(() => {
          if (request === generation) inflight = false;
        });
    };
    const unsub = subscribeChromeHostLink(() => {
      if (getChromeHostLink() === "connected") return pull();
      ++generation;
      inflight = false;
      window.clearTimeout(timer);
      clearAccount();
    });
    pull();
    document.addEventListener("visibilitychange", pull);
    window.addEventListener("focus", pull);
    window.addEventListener("online", pull);
    return () => {
      ++generation;
      window.clearTimeout(timer);
      unsub();
      document.removeEventListener("visibilitychange", pull);
      window.removeEventListener("focus", pull);
      window.removeEventListener("online", pull);
    };
  }, [embedFeatures.pixlwizAuth]);

  /** Dev: `?TEST_STRIP` or `VITE_TEST_STRIP=1` — loads paths from `public/test-strip.manifest.json`. */
  useEffect(() => {
    if (!isTestStripDevActive()) return;
    let cancelled = false;
    void (async () => {
      const paths = await loadTestStripPaths();
      if (cancelled || !paths.length) return;
      usePmChatStore.getState().setStatus({ selection: paths });
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const liveStatus = usePmChatStore((s) => s.liveStatus);

  useEffect(() => {
    if (chatEntriesSig(entries) === loadedEntriesSigRef.current) return;
    if (entries.some((entry) => entry.streaming)) return;
    if (liveStatus === "live" || liveStatus === "connecting") return;
    const t = setTimeout(() => {
      void persistChatSessionSnapshot(sessionId, usePmChatStore.getState().entries);
    }, 700);
    return () => clearTimeout(t);
  }, [entries, sessionId, liveStatus]);

  return (
    <div
      id="pm-chat-root"
      ref={chatRootRef}
      className="relative flex h-full min-h-0 flex-1 flex-row items-stretch bg-[var(--pm-chat-transcript)] dark:bg-[var(--pm-chat-transcript)]"
      role="application"
      aria-label="Tanit chat"
    >
      {/* Permanent sidebar: pinned open */}
      {showPermanentSidebar ? <PastSessionsSidebar currentSessionId={sessionId} auth={pixlwizAuth} /> : null}
      {/* Peek overlay: when unpinned on a wide shell */}
      {showPeek ? (
        <div
          className="pm-sidebar-peek"
          data-open={sidebarOverlayOpen ? "true" : "false"}
          onMouseLeave={() => setSidebarOverlayOpen(false)}
          onFocus={() => setSidebarOverlayOpen(true)}
          onBlur={(event) => {
            const nextFocus = event.relatedTarget;
            if (!(nextFocus instanceof Node) || !event.currentTarget.contains(nextFocus)) {
              setSidebarOverlayOpen(false);
            }
          }}
        >
          <button
            type="button"
            className="pm-sidebar-peek__trigger"
            title={t("btnPastSessionsShow")}
            aria-label={t("btnPastSessionsShow")}
            aria-expanded={sidebarOverlayOpen}
            onMouseEnter={() => setSidebarOverlayOpen(true)}
            onClick={() => togglePastSessions()}
          >
            <span className="pm-sidebar-peek__gear" aria-hidden>
              <IconChevLeft />
            </span>
          </button>
          <div className="pm-sidebar-peek__panel">
            <PastSessionsSidebar
              currentSessionId={sessionId}
              variant="overlay"
              auth={pixlwizAuth}
              onPresetApplied={() => setSidebarOverlayOpen(false)}
            />
          </div>
        </div>
      ) : null}
      {showMobileDrawer ? (
        <div
          className="pm-sidebar-drawer-root"
          data-open={sidebarDrawerOpen ? "true" : "false"}
          data-dragging={drawerDragPx !== null ? "true" : "false"}
        >
          <div className="pm-sidebar-drawer-edge" aria-hidden />
          {sidebarDrawerOpen ? (
            <button
              type="button"
              className="pm-sidebar-drawer-backdrop"
              aria-label={t("pastSessionsCollapseTip")}
              onClick={() => setSidebarDrawerOpen(false)}
            />
          ) : (
            <button
              type="button"
              className="pm-sidebar-peek__trigger"
              title={t("btnPastSessionsShow")}
              aria-label={t("btnPastSessionsShow")}
              aria-expanded={false}
              onClick={() => setSidebarDrawerOpen(true)}
            >
              <span className="pm-sidebar-peek__gear" aria-hidden>
                <IconChevLeft />
              </span>
            </button>
          )}
          {drawerVisible ? (
            <div
              ref={drawerRef}
              className="pm-sidebar-drawer"
              style={{ "--pm-drawer-drag": `${drawerDragPx ?? 0}px` } as CSSProperties}
            >
              <PastSessionsSidebar
                currentSessionId={sessionId}
                variant="overlay"
                auth={pixlwizAuth}
                onClose={() => setSidebarDrawerOpen(false)}
                onPresetApplied={() => setSidebarDrawerOpen(false)}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      <div ref={chatPanelRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <ChatMainPane sessionId={sessionId} />
        </div>

        {filmstripEnabled ? (filmstripShown ? <SelectionFilmStrip /> : <FilmstripCollapsedBar />) : null}
        {filmstripEnabled ? <FilmstripAddDialog /> : null}
        <VideoStyleKitDialog />
        <ToolOutputStrip />
        <ChatComposerDock panelBoundaryRef={chatPanelRef} />
        <ChatToolbar pixlwizAuthEnabled={embedFeatures.pixlwizAuth} chromeAuth={showPermanentSidebar ? undefined : pixlwizAuth} />
      </div>
      {showQuickActionEditor ? <QuickActionsModal /> : null}
      {showChromePromptEditor ? <ChromePromptPresetsModal /> : null}
      {showDesignPresetEditor ? <DesignPresetsModal /> : null}
      {showResizePresetEditor ? <ResizePresetsModal /> : null}
      {voiceInputEnabled ? <SpeechCaptureOverlay /> : null}
      <ChatSearchOverlay />
    </div>
  );
}

function SpeechCaptureOverlay() {
  const sttRecording = usePmChatStore((s) => s.sttRecording);
  const sttPartial = usePmChatStore((s) => s.sttPartial);
  const sttLevel = usePmChatStore((s) => s.sttLevel);
  const inputDraft = usePmChatStore((s) => s.inputDraft);
  const busy = usePmChatStore((s) => s.busy);

  const stopMic = () => {
    usePmChatStore.getState().setSttRecording(false);
    usePmChatStore.getState().setSttPartial("");
    postHost({ kind: "sttStop" });
  };

  useEffect(() => {
    if (!sttRecording) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      stopMic();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sttRecording]);

  if (!sttRecording) return null;

  const sendAndStop = () => {
    const st = usePmChatStore.getState();
    const partial = st.sttPartial.trim();
    if (partial) st.appendSttCommitted(partial);
    postHost({ kind: "sttStop" });
    st.setSttRecording(false);
    window.setTimeout(() => usePmChatStore.getState().send(), 0);
  };

  const displayText = [inputDraft.trim(), sttPartial.trim()].filter(Boolean).join(" ");
  const bars = [0.35, 0.62, 0.9, 0.55, 0.78, 0.42, 0.68];

  return (
    <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center px-4">
      <div className="pointer-events-auto flex min-h-[250px] w-[min(88vw,30rem)] flex-col justify-between rounded-3xl border border-slate-200/80 bg-white/80 p-5 text-slate-900 shadow-[0_24px_80px_rgba(15,23,42,0.18)] ring-1 ring-blue-500/10 backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-950/75 dark:text-slate-100 dark:shadow-[0_24px_80px_rgba(0,0,0,0.45)] dark:ring-cyan-300/10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-blue-600 dark:text-cyan-300">Voice input</div>
            <div className="mt-1 text-lg font-semibold">Listening</div>
          </div>
          <div className="flex h-14 items-center gap-1.5 rounded-full border border-blue-500/10 bg-blue-500/5 px-4 dark:border-cyan-300/10 dark:bg-cyan-300/5" aria-hidden>
            {bars.map((weight, index) => (
              <span
                key={index}
                className="w-1.5 rounded-full bg-blue-600 transition-all duration-100 dark:bg-cyan-300"
                style={{ height: 8 + Math.round((sttLevel * weight) * 38) }}
              />
            ))}
          </div>
        </div>
        <div className="my-5 flex min-h-24 items-center rounded-2xl border border-slate-200/70 bg-slate-50/80 px-4 py-3 text-left dark:border-slate-700/70 dark:bg-slate-900/70">
          <p className={`max-h-28 overflow-auto whitespace-pre-wrap text-sm leading-6 ${displayText ? "text-slate-800 dark:text-slate-100" : "italic text-slate-400 dark:text-slate-500"}`}>
            {displayText || "Speak now..."}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden>
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-100 dark:bg-cyan-300"
              style={{ width: `${Math.max(5, Math.round(sttLevel * 100))}%` }}
            />
          </div>
          <button
            type="button"
            className="h-10 rounded-full border border-slate-300/80 px-5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            onClick={stopMic}
          >
            Stop
          </button>
          <button
            type="button"
            className="h-10 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 disabled:opacity-50 dark:bg-cyan-400 dark:text-slate-950 dark:shadow-cyan-400/10 dark:hover:bg-cyan-300"
            disabled={busy}
            onClick={sendAndStop}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
