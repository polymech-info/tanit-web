import { create } from "zustand";

import { recordSessionVisited } from "@/chat/recentSessions";
import type { StoredChatSession } from "@pm/shared/chat/chatSessionStorage";
import { chatCredit, createChatProviderClient, type ChatProviderClient } from "@pm/shared/providers/chatProviderClient";
import type { ChatPresetRow } from "@pm/shared/providers/types";
import { isChromeChatHost, isWebChatHost, noteChromeResume, postToChromeHost, readChromePageSelection } from "./chatHost";
import { PM_A2UI_ENABLED } from "./chatConstants";
import { CHROME_TAB_SOURCE, startChromeTabShare, stopChromeTabShare } from "./chromeLiveTab";
import { createWebChatProviderClient } from "./webHost";
import { defaultChatPresetId, pickChatPresetId, readChromePresetCache, writeChromePresetCache } from "./chromePresetCache";
import { chromePromptPresetSeeds, loadChromePromptPresets, saveChromePromptPresets } from "./chromePromptPresets";
import { callProviderRpc, hasWebProviderHost, pmHost, postHost } from "./hostBridge";
import {
  activateContextPath,
  type ContextPathActivateEvent,
  type ContextPathOpenOptions,
} from "./contextPathOpen";
import { persistChatSessionSnapshot } from "@pm/shared/chat/chatSessionsBackend";
import { withPickedElementGuidance } from "@pm/shared/inspect/pickedElementPrompt";
import { clipSelectedText, promptWithSelectedText } from "@pm/shared/inspect/selectedTextPrompt";
import { rewriteLocalPath } from "./markdownSetup";
import { getDefaultQuickActions, readHostLocale, setLocale as setUiLocale, t } from "./i18n.js";
import {
  applyAssistantDelta as applyAgentStreamDelta,
  applyCompleteAssistantText as applyAgentStreamComplete,
  applyResetAssistantStream as applyAgentStreamReset,
  hydrateAgentStreamsIntoEntries,
  pruneLiveRunsForRunId,
  type AgentLiveRun,
  type AgentStreamPayload,
} from "./agentStreamState";
export type { AgentStreamPayload } from "./agentStreamState";
import { getLiveComposerPlainText, mergeAppendComposerDraft } from "./composerDraftBridge";
import { launchPromptDraftOrEmpty } from "./launchPrompt";
import { getLaunchCwd } from "./launchContext";
import { mergePinnedLaunchSrcPaths, unpinLaunchSrcPath, hasPinnedLaunchSrcPaths } from "./launchSrcPins";
import { snapshotAgentContext } from "./agentContextPaths";
import { loadVideoParams, loadWorkflowId, saveVideoParams, saveWorkflowId } from "./workflows/persist";
import { getChatWorkflow } from "./workflows/registry";
import {
  loadActiveVideoStyleKitId,
  loadVideoStyleKits,
  saveActiveVideoStyleKitId,
  saveVideoStyleKits,
} from "./workflows/styleKits";
import {
  EMPTY_VIDEO_LOCKS,
  EMPTY_VIDEO_WELLS,
  type FilmstripAddTarget,
  type VideoParams,
  type VideoStyleKit,
  type VideoWellLocks,
  type VideoWells,
  type WorkflowId,
} from "./workflows/types";
import { assignDropToWell, autofillEmptyWells, hitVideoWellAt, syncWellsFromSelection } from "./workflows/wellAssign";
import type { ChatInjectCommandRow } from "./chatTypeaheadActions";
import {
  clearRemovedContextPaths,
  isContextPathRemoved,
  markContextPathRemoved,
  unmarkContextPathRemoved,
} from "./contextRemovedPaths";
import {
  containsUnresolvedPathVariable,
  dedupePaths,
  pathKey,
  pathsEqual,
  resolveContextPathList,
  resolveToAbsolutePath,
} from "./pathUtils";
import {
  designPresetsBundledForDev,
  designPresetsFromUnknownDoc,
  normalizeDesignPresetRow,
} from "./designPresets";
import type { DesignPreset } from "./designPresets";
import type { ConsentReplyPayload } from "@pm/shared/security/types";
import {
  expandedResizePresetPrompt,
  normalizeResizePresetRow,
  resizePresetsBundledForDev,
  resizePresetsFromUnknownDoc,
} from "./resizePresets";
import { normalizeTurnLlmUsage, type TurnLlmUsageAggregate } from "./llmUsageFormat";
import type { ResizePreset } from "./resizePresets";
export type { DesignPreset } from "./designPresets";
export type { ResizePreset, ResizeTarget } from "./resizePresets";

const chatProviders: ChatProviderClient = isWebChatHost()
  ? createWebChatProviderClient()
  : createChatProviderClient(callProviderRpc);

let creditRequest = 0;

/** UI feature flags — hosts (pm-pics embeds) trim chrome via Partial overrides. */
export type EmbedFeatures = {
  pixlwizAuth: boolean;
  pixlwizShare: boolean;
  /** Sidebar resize/design/quick presets + video styles + agent inject toggles. */
  sidebarTools: boolean;
  /** Report / flag AI output (toolbar + bubble). */
  reportAi: boolean;
  /** Past-sessions rail + peek + toolbar toggle. */
  pastSessions: boolean;
  /** Selection / picture filmstrip + add + toolbar toggle. */
  filmstrip: boolean;
  /** Live realtime voice (phone) control. */
  realtimeVoice: boolean;
  /** Mic STT (and PTT while realtime is live). */
  voiceInput: boolean;
  /** Webcam still → context. */
  webcamCapture: boolean;
  /** GPT-Live composer button and source popup. */
  gptLive: boolean;
};

export function defaultEmbedFeatures(): EmbedFeatures {
  const web = isWebChatHost();
  return {
    pixlwizAuth: true,
    pixlwizShare: true,
    sidebarTools: !web,
    reportAi: !web,
    pastSessions: true,
    filmstrip: true,
    // Desktop host owns realtime / STT / webcam; browser embeds opt in explicitly.
    realtimeVoice: !web,
    voiceInput: !web,
    webcamCapture: !web,
    gptLive: !web,
  };
}

export function mergeEmbedFeatures(
  base: EmbedFeatures,
  patch?: Partial<EmbedFeatures> | null,
): EmbedFeatures {
  if (!patch) return base;
  const next = { ...base };
  (Object.keys(patch) as (keyof EmbedFeatures)[]).forEach((key) => {
    if (patch[key] !== undefined) next[key] = !!patch[key];
  });
  return next;
}

const LS_PROMPT_HISTORY = "pm-image.chat.promptHistory";
const MAX_PROMPT_HISTORY = 50;
const LS_QUICK_ACTIONS = "pm-image.chat.quickActions";
const LS_DESIGN_PRESETS = "pm-image.chat.designPresets";
const LS_RESIZE_PRESETS = "pm-image.chat.resizePresets";
const LS_PAST_SESSIONS_OPEN = "pm-chat-next.ui.pastSessionsOpen";
const LS_SHOW_TOOL_CALLS = "pm-chat-next.ui.showToolCalls";
const LS_FILMSTRIP_VISIBLE = "pm-chat-next.ui.filmstripVisible";
const LS_FILMSTRIP_MODE = "pm-chat-next.ui.filmstripMode";

const chromePresetCache = isChromeChatHost()
  ? readChromePresetCache()
  : { presets: [] as ChatPresetRow[], selectedId: "" };

let chatPresetRefresh: Promise<void> | null = null;
/** First preset fetch after launch follows `isDefault`, not the last toolbar pick. */
let chatPresetBootstrapped = false;
const CHAT_WEB_VERSION = 1;

export type FilmstripMode = "auto" | "on" | "off";

import type { TypeaheadPreset } from "@pm/shared/search/typeaheadPresets";
/** Re-export — shared with search app (`@pm/shared/search/typeaheadPresets`). */
export type { TypeaheadPreset };

function loadFilmstripMode(): FilmstripMode {
  try {
    const mode = localStorage.getItem(LS_FILMSTRIP_MODE);
    if (mode === "auto" || mode === "on" || mode === "off") return mode;
    const legacy = localStorage.getItem(LS_FILMSTRIP_VISIBLE);
    if (legacy === "0") return "off";
    return "auto";
  } catch {
    return "auto";
  }
}

function persistFilmstripMode(mode: FilmstripMode) {
  try {
    localStorage.setItem(LS_FILMSTRIP_MODE, mode);
    localStorage.setItem(LS_FILMSTRIP_VISIBLE, mode === "off" ? "0" : "1");
  } catch {
    /* quota / private mode */
  }
}

function readPastSessionsOpen(): boolean {
  try {
    return localStorage.getItem(LS_PAST_SESSIONS_OPEN) === "1";
  } catch {
    return false;
  }
}

function readShowToolCalls(): boolean {
  try {
    const v = localStorage.getItem(LS_SHOW_TOOL_CALLS);
    if (v === null) return true;
    return v === "1";
  } catch {
    return true;
  }
}

let suppressChatWebHostPost = 0;
let chatWebToHostTimer: ReturnType<typeof setTimeout> | null = null;
export type ChatEntryRole = "user" | "assistant" | "tool" | "system" | "error" | "image" | "file" | "shell" | "thinking" | "ask" | "consent" | "ui";

/** Declarative generative UI surface (A2UI v0.9/v1.0 trial). */
export interface GenerativeUI {
  format: "a2ui";
  surfaceId: string;
  messages: unknown[];
  fallback?: string;
  status?: "streaming" | "ready" | "answered" | "expired";
  answeredSummary?: string;
}

/** Modality the agent's `ask_user` tool requested for this inline form. */
export type AskUserKind = "text" | "choice" | "multi_choice" | "confirm";

/** Why an `ask_user` form stopped accepting input. Sent back to the host. */
export type AskUserStoppedBy = "submitted" | "default" | "cancelled" | "timeout" | "error";

export type { TurnLlmUsageAggregate } from "./llmUsageFormat";

export type ActiveAgent = {
  id: string;
  name: string;
  status: "running" | "done" | "error";
  startedAt?: number;
  updatedAt?: number;
  logPath?: string;
  sessionId?: string;
  chatSessionId?: string;
  instruction?: string;
  error?: string;
};

export type ChatEntry = {
  id: number;
  role: ChatEntryRole;
  text: string;
  ts?: number;
  /**
   * Logical display order for realtime voice turns. STT finalises the user's
   * utterance ~500–700 ms after the assistant has already started responding,
   * so the user entry is appended to `entries` AFTER its assistant reply. This
   * monotonic key restores the true turn order (user before the reply it
   * triggered) at display time without reordering the underlying array. Absent
   * on all non-realtime entries, which keep pure insertion order.
   */
  seqId?: number;
  /**
   * Sub-type of an `assistant` entry produced by a realtime voice turn:
   *  - `voice`     — the model's spoken readback (a real answer).
   *  - `voice_ack` — a filler acknowledgment ("Okay.", "one moment") the model
   *                  utters while a delegated agent runs; rendered dimmed so it
   *                  doesn't read as a second answer.
   *  - `agent`     — the delegated agent's printed result (also detected by the
   *                  legacy `[agent] ` text prefix).
   * Absent on typed-chat assistant turns, which render normally.
   */
  assistantKind?: "voice" | "voice_ack" | "agent";
  /** Explorer folder when the user sent this message (for display + Markdown paths). */
  folderHint?: string;
  /** Paths in chat context when the user sent this message (referenced files / images). */
  contextPaths?: string[];
  /** Text selection attached to this send (page selection or viewer caret). */
  selectedText?: string;
  /** Output image paths from tools for this user turn (merged from host `appendText` role `image`). */
  resultPaths?: string[];
  /** Aggregated LLM token/cost for the turn (host `setTurnLlmUsage`; shown on user bubble + assistant footer). */
  llmUsage?: TurnLlmUsageAggregate;
  /** Per-turn agent.json text for Log/Memory browsing after session restore. */
  agentJsonText?: string;
  /** Execution provider for tool entries that use an internal LLM (e.g. image_understand → "replicate"). */
  toolProvider?: string;
  /** Execution model for tool entries that use an internal LLM (e.g. image_understand → "g/google/gemini-2.5-flash-image"). */
  toolModel?: string;
  /** Wall-clock milliseconds the tool took to execute (from ToolResult event; undefined for older entries). */
  durationMs?: number;
  /** Pairs a tool start with its result so the chrome timeline is one row per call. */
  toolCallId?: string;
  /** True from the tool-call event until the matching result arrives. */
  toolRunning?: boolean;
  /** Live stdout/stderr for `role === "shell"` entries (run tool streaming). */
  shellOutput?: { stdout: string; stderr: string };
  /** Correlates shell chunks with the right entry when multiple run calls happen in one turn. */
  runId?: string;
  /** The shell command being executed (set on start). */
  runCommand?: string;
  /** Whether the command is still running. */
  runActive?: boolean;
  /** Exit code when finished (undefined while running). */
  runExitCode?: number;
  /** Wall-clock ms the command took (set on finish). */
  runDurationMs?: number;

  // ── `ask_user` inline-questionary fields (role === "ask") ────────────────
  /** Correlates the JS form with the C++ promise it should resolve. */
  askReqId?: string;
  /** Modality of the form: text / choice / multi_choice / confirm. */
  askKind?: AskUserKind;
  /** The prompt rendered above the input/options. Mirrors `Question.question`. */
  askQuestion?: string;
  /** Options for choice / multi_choice. Empty for text / confirm. */
  askOptions?: string[];
  /** Placeholder string for `kind=text`. */
  askPlaceholder?: string;
  /** Whether `kind=text` accepts newlines (Enter inserts vs submits). */
  askMultiline?: boolean;
  /** Default text for `kind=text`. */
  askDefaultText?: string;
  /** Default 0-based selection for `kind=choice`. */
  askDefaultIndex?: number;
  /** Default 0-based selections for `kind=multi_choice`. */
  askDefaultIndices?: number[];
  /** Default value for `kind=confirm`. */
  askDefaultBool?: boolean;
  /** True once the user submitted (or the host cancelled) the form. */
  askAnswered?: boolean;
  /** Why the form closed; mirrors C++ `StoppedBy`. */
  askStoppedBy?: AskUserStoppedBy;
  /** Recorded answer for `kind=text` (after submit). */
  askAnswerText?: string;
  /** Recorded answer for `kind=choice` (after submit). */
  askAnswerIndex?: number;
  /** Recorded answer for `kind=multi_choice` (after submit). */
  askAnswerIndices?: number[];
  /** Recorded answer for `kind=confirm` (after submit). */
  askAnswerBool?: boolean;

  // ── Security consent fields (role === "consent") ──────────────────────────
  /** Mirrors ConsentRequestPayload.reqId — correlates JS ↔ C++ promise. */
  consentReqId?: string;
  /** Full consent request payload from the host. */
  consentPayload?: import("@pm/shared/security/types").ConsentRequestPayload;
  /** True once the user approved/denied (or the host cancelled). */
  consentAnswered?: boolean;
  /** Final decision recorded after the user interacts. */
  consentDecision?: "allow" | "deny" | "settings";
  /** Correlates a provisional streaming assistant bubble with an agent run id. */
  agentRunId?: string;
  /** True while assistant text is still streaming from the typed agent. */
  streaming?: boolean;
  /** Reasoning blocks for `role === "thinking"` (one collapsible row per run). */
  thinkingBlocks?: string[];
  /** Declarative A2UI surface for `role === "ui"`. */
  ui?: GenerativeUI;
};

export type QuickAction = { id: string; name: string; prompt: string; icon: string };

function contextPathBases(incomingFolder: string | undefined, storeFolder: string): string[] {
  const out: string[] = [];
  if (incomingFolder) out.push(incomingFolder);
  if (storeFolder && storeFolder !== incomingFolder) out.push(storeFolder);
  const cwd = getLaunchCwd();
  if (cwd) out.push(cwd);
  return out;
}

/** Generated / tool-created paths shown in the filmstrip. Dismissed paths stay hidden. */
export function collectArtifactPaths(
  entries: ChatEntry[],
  dismissed: readonly string[] = [],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const dismissedKeys = new Set(
    dismissed.map((p) => pathKey(p)).filter((k) => k.length > 0),
  );
  const pushUnique = (p: string) => {
    const key = pathKey(p);
    if (!key || seen.has(key)) return;
    if (dismissedKeys.has(key) || isContextPathRemoved(p)) return;
    seen.add(key);
    out.push(p.trim());
  };
  for (const e of entries) {
    if (e.role === "image" || e.role === "file") pushUnique(e.text || "");
    if (e.role === "user" && e.resultPaths?.length) {
      for (const rp of e.resultPaths) pushUnique(rp);
    }
  }
  return out;
}

function filmstripHasContent(state: {
  explorerSelection: string[];
  contextExtraPaths: string[];
  entries: ChatEntry[];
  dismissedContextPaths?: string[];
  workflowId?: WorkflowId;
  videoWells?: VideoWells;
}): boolean {
  if (state.workflowId === "video") return true;
  if (state.explorerSelection.some((p) => String(p || "").trim())) return true;
  if (state.contextExtraPaths.some((p) => String(p || "").trim())) return true;
  return collectArtifactPaths(state.entries, state.dismissedContextPaths).length > 0;
}

function retainLockedFilmstripExtras(
  extras: string[],
  explorer: string[],
  locked: string[],
  bases: string[],
): string[] {
  const next = [...extras];
  for (const p of locked) {
    const path = String(p || "").trim();
    if (!path) continue;
    if (explorer.some((e) => pathsEqual(e, path, bases))) continue;
    if (next.some((e) => pathsEqual(e, path, bases))) continue;
    next.push(path);
  }
  return next;
}

/** Whether the filmstrip row should be mounted (auto hides when empty). */
export function computeFilmstripShown(state: {
  filmstripMode: FilmstripMode;
  explorerSelection: string[];
  contextExtraPaths: string[];
  entries: ChatEntry[];
  workflowId?: WorkflowId;
  videoWells?: VideoWells;
}): boolean {
  if (state.filmstripMode === "off") return false;
  if (state.filmstripMode === "on") return true;
  return filmstripHasContent(state);
}

/** Unique files currently in the filmstrip (wells + bag + artifacts). */
export function countFilmstripContextItems(state: {
  explorerSelection: string[];
  contextExtraPaths: string[];
  entries: ChatEntry[];
  dismissedContextPaths?: string[];
  videoWells?: VideoWells;
}): number {
  const seen = new Set<string>();
  const add = (raw: string | undefined) => {
    const p = String(raw || "").trim();
    if (!p) return;
    const key = pathKey(p);
    if (!key || seen.has(key)) return;
    seen.add(key);
  };
  for (const p of state.explorerSelection) add(p);
  for (const p of state.contextExtraPaths) add(p);
  for (const p of collectArtifactPaths(state.entries, state.dismissedContextPaths)) add(p);
  add(state.videoWells?.start_frame);
  add(state.videoWells?.last_frame);
  return seen.size;
}

function findLastChatEntryIndex(entries: ChatEntry[], predicate: (entry: ChatEntry) => boolean): number {
  for (let i = entries.length - 1; i >= 0; --i) {
    if (predicate(entries[i]!)) return i;
  }
  return -1;
}

/**
 * Filler acknowledgments the realtime voice model utters while a delegated agent
 * runs ("Okay.", "one moment", "let me check"). Deliberately conservative: only
 * short, whole-phrase matches count, so a genuine short answer ("It's 3 PM.")
 * is never mistagged and dimmed.
 */
const VOICE_ACK_PHRASES = new Set([
  "ok", "okay", "okay then", "alright", "all right", "sure", "sure thing",
  "got it", "on it", "one moment", "one sec", "just a moment", "just a sec",
  "let me check", "let me see", "hold on", "hang on", "mm-hmm", "mhm",
  "yeah", "yep", "right", "done",
]);
function isVoiceAck(text: string): boolean {
  const t = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[.!?,…\s]+$/u, "")
    .trim();
  if (!t || t.length > 20) return false;
  return VOICE_ACK_PHRASES.has(t);
}

function withSuppressChatWebHostPost(fn: () => void): void {
  suppressChatWebHostPost += 1;
  try {
    fn();
  } finally {
    suppressChatWebHostPost -= 1;
  }
}

function loadPromptHistory(): string[] {
  try {
    const raw = localStorage.getItem(LS_PROMPT_HISTORY);
    if (!raw) return [];
    const p = JSON.parse(raw) as unknown;
    return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function cloneDefaultQuickActions(): QuickAction[] {
  return (getDefaultQuickActions() as QuickAction[]).map((a) => ({ ...a }));
}

export function normalizeQuickAction(a: unknown): QuickAction | null {
  if (!a || typeof a !== "object") return null;
  const o = a as Record<string, unknown>;
  if (typeof o.name !== "string" || typeof o.prompt !== "string") return null;
  return {
    id: String((o.id && String(o.id).trim()) || `qa-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`),
    name: o.name.trim(),
    prompt: o.prompt as string,
    icon: typeof o.icon === "string" ? o.icon : "",
  };
}

function loadQuickActions(): QuickAction[] {
  try {
    const raw = localStorage.getItem(LS_QUICK_ACTIONS);
    if (!raw) return cloneDefaultQuickActions();
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p) || p.length === 0) return cloneDefaultQuickActions();
    const out = p.map(normalizeQuickAction).filter(Boolean) as QuickAction[];
    return out.length ? out : cloneDefaultQuickActions();
  } catch {
    return cloneDefaultQuickActions();
  }
}

function newQaRowId(): string {
  return `qa-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function newDesignRowId(): string {
  return `design-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function newResizeRowId(): string {
  return `resize-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadResizePresets(): ResizePreset[] {
  try {
    const raw = localStorage.getItem(LS_RESIZE_PRESETS);
    if (!raw) return [];
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p) || p.length === 0) return [];
    const out = p.map(normalizeResizePresetRow).filter(Boolean) as ResizePreset[];
    return out.length ? out : [];
  } catch {
    return [];
  }
}

function writeResizePresetsLocal(list: ResizePreset[]) {
  try {
    localStorage.setItem(LS_RESIZE_PRESETS, JSON.stringify(list));
  } catch {
    /* */
  }
}

function loadDesignPresets(): DesignPreset[] {
  try {
    const raw = localStorage.getItem(LS_DESIGN_PRESETS);
    if (!raw) return [];
    const p = JSON.parse(raw) as unknown;
    if (!Array.isArray(p) || p.length === 0) return [];
    const out = p.map(normalizeDesignPresetRow).filter(Boolean) as DesignPreset[];
    return out.length ? out : [];
  } catch {
    return [];
  }
}

function writeDesignPresetsLocal(list: DesignPreset[]) {
  try {
    localStorage.setItem(LS_DESIGN_PRESETS, JSON.stringify(list));
  } catch {
    /* */
  }
}

export type PmChatStore = {
  i18nRev: number;
  /** Raw host/URL locale tag. Shared I18nContext uses this; composer `t()` uses i18n.js. */
  locale: string;
  /** Merged Explorer + explicit extras (minus dismissed); used for Send and fullscreen cycle. */
  selection: string[];
  /** Explorer-only paths for the film strip (same dismissal filter as `selection`). */
  explorerSelection: string[];
  /** Drag / paste / explicit adds shown separately in the film strip. */
  contextExtraPaths: string[];
  /** Filmstrip / Changed-strip dismissals (artifacts included). Host re-add clears a path. */
  dismissedContextPaths: string[];
  folder: string;
  /** Sum of file sizes for current context paths (host `setStatus.selection_bytes`). */
  selectionTotalBytes: number;
  workspace: string;
  busy: boolean;
  activeAgents: ActiveAgent[];
  plannerEnabled: boolean;
  chatPresets: ChatPresetRow[];
  selectedChatPresetId: string;
  entries: ChatEntry[];
  nextId: number;
  inputDraft: string;
  /** True while the STT mic session is active (mic button shows stop state). */
  sttRecording: boolean;
  /** True while any non-button mic user (tool, CLI) holds a MicActivityScope. */
  micBusy: boolean;
  /** True while the realtime push-to-talk hotkey is actively allowing mic send. */
  realtimePttHeld: boolean;
  /** True when push-to-talk has been latched into permanent/open-mic mode. */
  realtimePttLatched: boolean;
  /** Live partial transcript from STT (cleared on commit or stop). */
  sttPartial: string;
  /** Normalized microphone input level from native miniaudio RMS (0..1). */
  sttLevel: number;
  /** Live realtime (speech-to-speech) session status. */
  realtimeStatus: "idle" | "connecting" | "live" | "error";
  liveStatus: "idle" | "connecting" | "live" | "error";
  liveError: string;
  livePickerOpen: boolean;
  liveSource: string;
  liveSourceLabel: string;
  liveVideoOn: boolean;
  liveMicMuted: boolean;
  liveUserPartial: string;
  liveTranscript: string;
  liveUserEntryId: number | null;
  liveAsstEntryId: number | null;
  liveCommittedUser: string;
  /** Accumulated transcript of the model's spoken audio for the live session. */
  realtimeTranscript: string;
  /** Accumulated assistant text deltas for the live session. */
  realtimeText: string;
  /** Last realtime error message (cleared on next start). */
  realtimeError: string;
  /** Entry id of the assistant bubble currently being streamed in a realtime turn (null = none open). */
  realtimeAsstEntryId: number | null;
  /** Monotonic seqId allocator for realtime turns (step 2, so a paired user can slot in at asst−1). */
  realtimeSeq: number;
  /** seqId assigned to the current realtime turn's assistant bubble; the paired late-arriving user final slots in just below it. Null once consumed. */
  realtimeTurnAsstSeq: number | null;
  /** True while a webcam still-image capture is in progress. */
  videoSnapBusy: boolean;
  /** Current page or viewer text selection shown as a composer pill. */
  textSelection: { text: string; source: string } | null;
  /** Page selection the user dismissed. Ignored until the selection text changes. */
  textSelectionHold: string;
  /** True while the speak tool is synthesising or playing audio. */
  ttsPlaying: boolean;
  /** Spoken line shown on the live voice pill while `speak` is playing. */
  speakLiveText: string;
  /** `tool` ends with the turn. `host` is a picker speak and ends on ttsDone. */
  speakOrigin: "" | "tool" | "host";
  /** Playhead held. The clip is still the active one. */
  ttsPaused: boolean;
  promptHistory: string[];
  historyIndex: number;
  quickActions: QuickAction[];
  /** Chrome prompt presets. Separate from desktop style presets. */
  chromePromptPresets: QuickAction[];
  showChromePromptEditor: boolean;
  chromePromptEditDraft: QuickAction[] | null;
  /** User-editable reframe presets (defaults from `resize-templates.json` on first load). */
  resizePresets: ResizePreset[];
  /** User-editable design / look prompts (defaults from `design-presets.json` on first load). */
  designPresets: DesignPreset[];
  showQuickActionEditor: boolean;
  qaEditDraft: QuickAction[] | null;
  showDesignPresetEditor: boolean;
  designEditDraft: DesignPreset[] | null;
  showResizePresetEditor: boolean;
  resizeEditDraft: ResizePreset[] | null;
  /** Route / composer session id for autosave (see chatSessionsBackend). */
  activeSessionId: string;
  /** Host `chat_web` document has been applied at least once in this WebView. */
  hostPersistenceReady: boolean;
  /** Last active chat session id persisted by the host, used when `/chat.html` is reopened. */
  hostActiveSessionId: string;
  /** Bumped to force the current session to reload from the host. */
  sessionHydrateNonce: number;
  pastSessionsOpen: boolean;
  /** Compact-shell sessions drawer. Not persisted; pin state stays on desktop. */
  sidebarDrawerOpen: boolean;
  /** Host compile flags + optional dev overrides (`window.__PM_DEV_EMBED_FEATURES`). */
  embedFeatures: EmbedFeatures;
  /** Merge embed UI flags (sidebar / filmstrip / voice / …). */
  setEmbedFeatures: (patch: Partial<EmbedFeatures>) => void;
  /** When false, tool-call rows are hidden in the transcript (persisted per device). */
  showToolCalls: boolean;
  /** auto: show when context/artifacts exist; on: always; off: user dismissed. */
  filmstripMode: FilmstripMode;
  /** Filmstrip `+` picker (files / commands / recent / capture). */
  filmstripAddOpen: boolean;
  /** Chat workflow (general or video). Pictures is hidden for now. */
  workflowId: WorkflowId;
  /** Where the next add-dialog file lands. */
  filmstripAddTarget: FilmstripAddTarget;
  /** Native picker: assign the next extra path to this well. */
  pendingVideoWellAssign: FilmstripAddTarget | null;
  videoWells: VideoWells;
  videoWellLocks: VideoWellLocks;
  /** Filled filmstrip paths that stay in context when explorer selection changes. */
  lockedFilmstripPaths: string[];
  /** Paths released from start/end wells; shown at the end of the bag, not autofilled back. */
  filmstripBagTail: string[];
  /** Well under an in-progress file drop (HTML5 or native HDROP). */
  videoWellDropTarget: FilmstripAddTarget | null;
  videoParams: VideoParams;
  videoStyleKitOpen: boolean;
  videoStyleKits: VideoStyleKit[];
  activeVideoStyleKitId: string;
  /** Typeahead scope presets sent by the C++ host (replaces legacy folderBookmarks). */
  typeaheadPresets: TypeaheadPreset[];
  /** Most-recent agent.json text for the current session (set by host after each agent turn). */
  agentJsonText: string | null;
  /** Pixlwiz (LiteLLM) budget: current spend and max budget in USD. null until first fetch. */
  pixlwizCredit: ReturnType<typeof chatCredit>;
  /**
   * MRU file paths from the file viewer — seeded whenever `setStatus` delivers new
   * selection paths.  Max 12 entries, newest-first, files only (no bare folders).
   */
  recentFiles: string[];
  /** Per-chat-session live agent stream state keyed by runId (background + active). */
  agentLiveRunsBySession: Record<string, Record<string, AgentLiveRun>>;

  schedulePostChatWebToHost: () => void;
  flushChatWebStateToHostNow: () => void;
  setPixlwizCredit: (c: ReturnType<typeof chatCredit>) => void;
  refreshCredit: () => Promise<void>;
  setPlannerEnabled: (enabled: boolean) => Promise<void>;
  refreshChatPresets: () => Promise<void>;
  /** Ribbon / settings picked a preset. Updates the toolbar without writing `chatWebState` back. */
  acceptHostChatPreset: (id: string) => void;
  refreshTypeaheadPresets: () => Promise<void>;
  /** Chrome tab-bar reload: reconnect the agent, then refresh presets and commands. */
  reloadChromeAgent: () => Promise<void>;
  /** Bumped when the host says ribbon/commands.json changed — `@` catalog refetches. */
  chatCommandsRev: number;
  notifyChatCommandsChanged: () => void;
  setSelectedChatPresetId: (id: string) => void;
  savePromptHistoryToStorage: (list: string[]) => void;
  saveQuickActionsToStorage: (list: QuickAction[]) => void;
  saveDesignPresetsToStorage: (list: DesignPreset[]) => void;
  saveResizePresetsToStorage: (list: ResizePreset[]) => void;
  addPromptToHistory: (text: string) => void;
  navigateHistory: (dir: "up" | "down") => void;
  setInputDraft: (v: string) => void;
  setSttRecording: (v: boolean) => void;
  setMicBusy: (v: boolean) => void;
  setRealtimePushToTalkHeld: (v: boolean, latched?: boolean) => void;
  setSttPartial: (v: string) => void;
  setSttLevel: (v: number) => void;
  appendSttCommitted: (text: string) => void;
  /** Toggle the live realtime session: posts realtimeStart/realtimeStop to the host. */
  toggleRealtime: () => void;
  startRealtime: () => void;
  stopRealtime: () => void;
  openLivePicker: () => void;
  closeLivePicker: () => void;
  startLive: (videoInput: string, videoOn: boolean, standby: boolean, sourceLabel?: string) => void;
  stopLive: () => void;
  toggleLiveMic: () => void;
  toggleLiveVideo: () => void;
  onLiveReady: () => void;
  onLiveState: (state: { video?: boolean; muted?: boolean }) => void;
  onLiveError: (message: string) => void;
  onLiveDone: () => void;
  onLiveUserTranscript: (text: string, final: boolean) => void;
  onLiveTranscriptDelta: (delta: string) => void;
  onLiveResponseDone: () => void;
  /** Host callbacks for the realtime session lifecycle. */
  onRealtimeReady: () => void;
  onRealtimeTextDelta: (delta: string) => void;
  onRealtimeTranscriptDelta: (delta: string) => void;
  onRealtimeUserTranscript: (text: string, final: boolean) => void;
  onRealtimeResponseDone: () => void;
  onRealtimeError: (message: string) => void;
  onRealtimeAuthError: (message: string) => void;
  onRealtimeNetworkError: (message: string) => void;
  onRealtimeDone: () => void;
  setVideoSnapBusy: (v: boolean) => void;
  setTextSelection: (next: { text?: string; source?: string } | null) => void;
  dismissTextSelection: () => void;
  notePageSelection: (page: { text?: string; source?: string }) => string;
  setTtsPlaying: (v: boolean) => void;
  beginSpeak: (text: string, origin: "tool" | "host") => void;
  endSpeak: () => void;
  setTtsPaused: (v: boolean) => void;
  send: () => void;
  deliverSend: (prompt: string, chromeSelection: string) => void;
  clearTranscript: () => void;
  deleteEntry: (id: number) => void;
  postStop: () => void;
  postStopAgent: (id: string) => void;
  /** Mark every in-flight shell bubble as stopped (instant UI; host still gets stop IPC). */
  cancelActiveRuns: () => void;
  applyQuickAction: (action: QuickAction) => void;
  applyChromePromptPreset: (action: QuickAction) => void;
  openChromePromptModal: () => void;
  closeChromePromptModal: () => void;
  setChromePromptEditDraft: (rows: QuickAction[] | null) => void;
  resetChromePromptEditDraft: () => void;
  addChromePromptEditRow: () => void;
  removeChromePromptEditRow: (id: string) => void;
  saveChromePromptModal: () => boolean;
  applyResizePreset: (preset: ResizePreset) => void;
  openQaModal: () => void;
  closeQaModal: () => void;
  setQaEditDraft: (rows: QuickAction[] | null) => void;
  resetQaEditDraft: () => void;
  addQaEditRow: () => void;
  removeQaEditRow: (id: string) => void;
  saveQaModal: () => boolean;
  openDesignPresetModal: () => void;
  closeDesignPresetModal: () => void;
  setDesignEditDraft: (rows: DesignPreset[] | null) => void;
  resetDesignEditDraft: () => void;
  addDesignEditRow: () => void;
  removeDesignEditRow: (id: string) => void;
  saveDesignPresetModal: () => boolean;
  openResizePresetModal: () => void;
  closeResizePresetModal: () => void;
  setResizeEditDraft: (rows: ResizePreset[] | null) => void;
  resetResizeEditDraft: () => void;
  addResizeEditRow: () => void;
  removeResizeEditRow: (id: string) => void;
  saveResizePresetModal: () => boolean;
  bootstrapProviderUi: () => Promise<void>;
  injectDevSampleTranscript: () => void;
  resetSessionSurface: () => void;
  setActiveSessionId: (id: string) => void;
  applyLoadedSession: (session: StoredChatSession) => void;
  bumpSessionHydrate: () => void;
  setPastSessionsOpen: (open: boolean) => void;
  togglePastSessions: () => void;
  setSidebarDrawerOpen: (open: boolean) => void;
  toggleSidebarDrawer: () => void;
  toggleShowToolCalls: () => void;
  toggleFilmstrip: () => void;
  setFilmstripAddOpen: (open: boolean, target?: FilmstripAddTarget) => void;
  setWorkflowId: (id: WorkflowId) => void;
  setVideoWell: (key: keyof VideoWells, value: string | string[]) => void;
  releaseVideoWellToBag: (slot: "start" | "end") => void;
  toggleVideoWellLock: (slot: keyof VideoWellLocks) => void;
  toggleFilmstripLock: (path: string) => void;
  setVideoWellDropTarget: (target: FilmstripAddTarget | null) => void;
  applyContextDrop: (paths: string[], clientX: number, clientY: number) => void;
  swapVideoWells: () => void;
  patchVideoParams: (patch: Partial<VideoParams>) => void;
  setVideoStyleKitOpen: (open: boolean) => void;
  setVideoStyleKits: (list: VideoStyleKit[]) => void;
  setActiveVideoStyleKitId: (id: string) => void;
  applyVideoStyleKit: (id: string) => void;
  /** `setVariable` inject toggles from `chatCommandsList.injects`. */
  injectCommands: ChatInjectCommandRow[];
  refreshInjectCommands: () => Promise<void>;
  toggleInjectCommand: (id: string) => Promise<void>;
  assignPathToFilmstripTarget: (path: string, target?: FilmstripAddTarget) => void;
  appendContextExtraPaths: (paths: string[]) => void;
  pickContextFiles: () => void;
  pickContextFolders: () => void;
  runCustomCommand: (id: string) => void;
  /** Store the latest agent.json text for the Log tab (also persisted in the session). */
  setAgentJson: (text: string | null) => void;
  /** Folder the current agent turn is scoped to (shown in chat). */
  setRunFolder: (folder: string) => void;
  appendText: (o: {
    role?: ChatEntryRole;
    text?: string;
    toolProvider?: string;
    toolModel?: string;
    durationMs?: number;
    toolCallId?: string;
    toolRunning?: boolean;
  }) => void;
  /** Incremental typed-agent assistant text (Responses streaming). */
  appendAssistantDelta: (o: AgentStreamPayload) => void;
  /** Finalize a typed-agent assistant bubble (streamed or buffered). */
  completeAssistantText: (o: AgentStreamPayload) => void;
  /** Drop a provisional typed-agent stream bubble (tool round / error / cancel). */
  resetAssistantStream: (o: AgentStreamPayload) => void;
  /** Append model reasoning for the current run (collapsed thinking row). */
  appendThinking: (o: AgentStreamPayload) => void;
  /** Insert or update an inline A2UI surface (`role === "ui"`). */
  appendUi: (ui: GenerativeUI) => void;
  /** Create a shell entry when a run command starts (before any output). */
  startRun: (runId: string, command: string) => void;
  /** Append a stdout/stderr chunk from a running `run` shell tool. Creates a new shell entry on first chunk. */
  appendRunChunk: (runId: string, chunk: string, stream: "stdout" | "stderr") => void;
  /** Mark a run as finished with exit code and duration. */
  finishRun: (runId: string, exitCode: number, durationMs: number) => void;
  /** Attach aggregated usage/cost to the latest assistant bubble (WebView host after each turn). */
  setTurnLlmUsage: (raw: unknown) => void;
  appendUser: (text: string) => void;
  /** Insert a pending security consent card (from `pm_host_event/security.consent.request`). */
  appendConsent: (payload: import("@pm/shared/security/types").ConsentRequestPayload) => void;
  /** Attach/update an AI security review on an existing consent card. */
  updateConsentReview: (
    reqId: string,
    review: import("@pm/shared/security/types").AiConsentReviewPayload,
  ) => void;
  /** Host-driven resolve of a consent card (approve/deny/settings). */
  submitConsent: (reply: ConsentReplyPayload) => void;
  /** Host-driven dismissal of a consent card (e.g. agent stop → deny). */
  dismissConsent: (reqId: string) => void;

  /** Insert a pending `ask_user` inline form (called by `window.pmChat.askUser`). */
  appendAsk: (payload: {
    reqId: string;
    kind: AskUserKind;
    question: string;
    options?: string[];
    placeholder?: string;
    multiline?: boolean;
    defaultText?: string;
    defaultIndex?: number;
    defaultIndices?: number[];
    defaultBool?: boolean;
  }) => void;
  /** Submit (or cancel) an inline ask_user form; posts the reply to the host. */
  submitAsk: (
    reqId: string,
    payload:
      | { stoppedBy: "submitted" | "default"; kind: AskUserKind;
          text?: string; index?: number; indices?: number[]; bool?: boolean }
      | { stoppedBy: "cancelled" | "timeout" | "error"; error?: string }
  ) => void;
  /** Host-driven dismissal (e.g. agent stop): collapse the form, mark cancelled. */
  dismissAsk: (reqId: string, stoppedBy?: AskUserStoppedBy) => void;
  setStatus: (o: {
    selection?: string[];
    explorer_selection?: string[];
    context_extra?: string[];
    folder?: string;
    selection_bytes?: number;
    selectionBytes?: number;
    workspace?: string;
    saved_chat_planner_enabled?: boolean;
    features?: Partial<EmbedFeatures>;
    /** File currently open in the file-viewer (always sent by C++ host). */
    viewed_path?: string;
    /** Explicit host re-adds that clear a prior filmstrip dismissal. */
    restore_paths?: string[];
    /** Typeahead scope presets (replaces legacy folder_bookmarks). */
    typeahead_presets?: TypeaheadPreset[];
    /** @deprecated use typeahead_presets */
    folder_bookmarks?: string[];
  }) => void;
  /** Drop one path from chat context (host merges; dev updates store). */
  removeSelectionPath: (path: string) => void;
  setBusy: (busy: boolean) => void;
  agentStarted: (agent: ActiveAgent) => void;
  agentDone: (id: string, ok?: boolean, error?: string) => void;
  setLocale: (code: string) => void;
  clear: () => void;
  setFontExtraPt: (extraPt: number) => void;
  applyHostPersistence: (doc: unknown) => void;
  openGeneratedPath: (path: string) => void;
  /** Normal click: open path in the internal centre preview viewer (main CFileViewer). */
  openPathInternal: (path: string) => void;
  /** Shared click delegate for film strip, bubbles, artifacts, tool-output chips, … */
  openContextPath: (path: string, event: ContextPathActivateEvent, options?: ContextPathOpenOptions) => void;
  /**
   * Ctrl/Cmd+click: preview fills the monitor.
   */
  openGeneratedPathFullscreen: (path: string, constrainToMainFrame?: boolean) => void;
  /**
   * Same host fullscreen as `openGeneratedPathFullscreen`, but ← → cycles the current
   * chat context strip (`selection`) instead of transcript image bubbles.
   */
  openSelectionPathFullscreen: (path: string, constrainToMainFrame?: boolean) => void;
  /**
   * Select a file in the File Tree panel (shift+click on paths).
   */
  selectPathInExplorer: (path: string) => void;
};

function collectTranscriptImagePaths(entries: ChatEntry[]): string[] {
  const out: string[] = [];
  const pushUnique = (p: string) => {
    const x = p.trim();
    if (!x) return;
    if (out.some((q) => q.localeCompare(x, undefined, { sensitivity: "base" }) === 0)) return;
    out.push(x);
  };
  for (const e of entries) {
    if (e.role === "image") pushUnique(e.text || "");
    if (e.role === "user" && e.resultPaths?.length) {
      for (const rp of e.resultPaths) pushUnique(rp);
    }
  }
  return out;
}

function postContextPathFullscreen(
  path: string,
  paths: string[],
  index: number,
  constrainToMainFrame?: boolean,
) {
  const trimmed = (path || "").trim();
  if (!trimmed) return;
  let list = paths.map((p) => p.trim()).filter(Boolean);
  let idx = index;
  if (idx < 0 || idx >= list.length) {
    idx = list.findIndex((p) => p.localeCompare(trimmed, undefined, { sensitivity: "base" }) === 0);
  }
  if (idx < 0) {
    list = [...list, trimmed];
    idx = list.length - 1;
  }
  if (hasWebProviderHost()) {
    const payload: Record<string, unknown> = {
      kind: "openPathFullscreen",
      path: trimmed,
      paths: list,
      index: idx,
    };
    if (constrainToMainFrame) payload.constrainToMainFrame = true;
    postHost(payload);
  } else {
    const u = rewriteLocalPath(trimmed);
    try {
      window.open(u, "_blank", "noopener");
    } catch {
      // eslint-disable-next-line no-console
      console.log("[pm-chat] open fullscreen (no webview)", trimmed, u);
    }
  }
}

function buildChatWebDoc(s: PmChatStore) {
  return {
    version: CHAT_WEB_VERSION,
    prompt_history: s.promptHistory,
    quick_actions: s.quickActions,
    design_presets: s.designPresets,
    resize_presets: s.resizePresets,
    // Active chat preset id — mirrored to the own-ribbon Chat group so the ribbon dropdown
    // tracks `<ChatPresetSelect>` in the chat toolbar. Empty string = "no selection".
    selected_chat_preset_id: s.selectedChatPresetId,
    active_session_id: s.activeSessionId,
  };
}

// One-shot guard: fire send() once when setStatus arrives (context is ready)
// and --send was passed on the CLI alongside --prompt.
let _autoSendConsumed = false;
export function isLaunchAutoSendConsumed(): boolean {
  return _autoSendConsumed;
}
function shouldAutoSendOnStatus(): boolean {
  if (_autoSendConsumed) return false;
  try {
    const val = pmHost.args().options["send"];
    return val === true || val === "true" || val === "";
  } catch {
    return false;
  }
}

let livePaintRaf = 0;
let liveUserPaint: string | null = null;
let liveAsstPaint = "";

function scheduleLivePaint() {
  if (livePaintRaf) return;
  livePaintRaf = requestAnimationFrame(() => {
    livePaintRaf = 0;
    flushLivePaint();
  });
}

function queueLiveUserPaint(text: string) {
  liveUserPaint = text;
  scheduleLivePaint();
}

function queueLiveAssistantPaint(delta: string) {
  liveAsstPaint += delta;
  scheduleLivePaint();
}

function applyLiveUserPartial(spoken: string) {
  usePmChatStore.setState((s) => {
    if (s.liveUserEntryId != null) {
      return {
        liveUserPartial: spoken,
        liveCommittedUser: "",
        entries: s.entries.map((e) =>
          e.id === s.liveUserEntryId ? { ...e, text: spoken, streaming: true } : e,
        ),
      };
    }
    const id = s.nextId;
    return {
      liveUserPartial: spoken,
      liveCommittedUser: "",
      liveUserEntryId: id,
      entries: [
        ...s.entries,
        { id, role: "user" as const, text: spoken, ts: Date.now(), streaming: true },
      ],
      nextId: s.nextId + 1,
    };
  });
}

function applyLiveAssistantDelta(delta: string) {
  usePmChatStore.setState((s) => {
    if (s.liveAsstEntryId != null) {
      return {
        entries: s.entries.map((e) =>
          e.id === s.liveAsstEntryId ? { ...e, text: e.text + delta, streaming: true } : e,
        ),
        liveTranscript: s.liveTranscript + delta,
      };
    }
    const id = s.nextId;
    return {
      entries: [
        ...s.entries,
        {
          id,
          role: "assistant" as const,
          text: delta,
          ts: Date.now(),
          assistantKind: "voice" as const,
          streaming: true,
        },
      ],
      nextId: s.nextId + 1,
      liveAsstEntryId: id,
      liveTranscript: delta,
    };
  });
}

function flushLivePaint() {
  if (livePaintRaf) {
    cancelAnimationFrame(livePaintRaf);
    livePaintRaf = 0;
  }
  const user = liveUserPaint;
  const asst = liveAsstPaint;
  liveUserPaint = null;
  liveAsstPaint = "";
  if (user != null) applyLiveUserPartial(user);
  if (asst) applyLiveAssistantDelta(asst);
}

function finalizeLiveUserBubble() {
  usePmChatStore.setState((s) => {
    if (s.liveUserEntryId == null) return s;
    return {
      entries: s.entries.map((e) =>
        e.id === s.liveUserEntryId ? { ...e, streaming: false } : e,
      ),
      liveUserEntryId: null,
      liveUserPartial: "",
    };
  });
}

export const usePmChatStore = create<PmChatStore>((set, get) => ({
  i18nRev: 0,
  locale: readHostLocale() || (typeof navigator !== "undefined" ? navigator.language : "") || "en",
  selection: [],
  explorerSelection: [],
  contextExtraPaths: [],
  dismissedContextPaths: [],
  folder: "",
  selectionTotalBytes: 0,
  workspace: "",
  busy: false,
  activeAgents: [],
  plannerEnabled: true,
  chatPresets: chromePresetCache.presets,
  selectedChatPresetId: chromePresetCache.selectedId,
  entries: [],
  nextId: 1,
  inputDraft: "",
  sttRecording: false,
  micBusy: false,
  realtimePttHeld: false,
  realtimePttLatched: false,
  ttsPlaying: false,
  speakLiveText: "",
  speakOrigin: "",
  ttsPaused: false,
  sttPartial: "",
  sttLevel: 0,
  realtimeStatus: "idle",
  liveStatus: "idle",
  liveError: "",
  livePickerOpen: false,
  liveSource: "",
  liveSourceLabel: "",
  liveVideoOn: false,
  liveMicMuted: false,
  liveUserPartial: "",
  liveTranscript: "",
  liveUserEntryId: null,
  liveAsstEntryId: null,
  liveCommittedUser: "",
  realtimeTranscript: "",
  realtimeText: "",
  realtimeError: "",
  realtimeAsstEntryId: null,
  realtimeSeq: 0,
  realtimeTurnAsstSeq: null,
  videoSnapBusy: false,
  textSelection: null,
  textSelectionHold: "",
  promptHistory: loadPromptHistory(),
  historyIndex: -1,
  quickActions: loadQuickActions(),
  chromePromptPresets: loadChromePromptPresets(normalizeQuickAction),
  showChromePromptEditor: false,
  chromePromptEditDraft: null,
  resizePresets: loadResizePresets(),
  designPresets: loadDesignPresets(),
  showQuickActionEditor: false,
  qaEditDraft: null,
  showDesignPresetEditor: false,
  designEditDraft: null,
  showResizePresetEditor: false,
  resizeEditDraft: null,
  activeSessionId: "",
  hostPersistenceReady: false,
  hostActiveSessionId: "",
  sessionHydrateNonce: 0,
  pastSessionsOpen: readPastSessionsOpen(),
  sidebarDrawerOpen: false,
  embedFeatures: defaultEmbedFeatures(),
  showToolCalls: readShowToolCalls(),
  filmstripMode: loadFilmstripMode(),
  filmstripAddOpen: false,
  workflowId: loadWorkflowId(),
  filmstripAddTarget: "bag",
  pendingVideoWellAssign: null,
  videoWells: { ...EMPTY_VIDEO_WELLS },
  videoWellLocks: { ...EMPTY_VIDEO_LOCKS },
  lockedFilmstripPaths: [],
  filmstripBagTail: [],
  videoWellDropTarget: null,
  videoParams: loadVideoParams(),
  videoStyleKitOpen: false,
  videoStyleKits: loadVideoStyleKits(),
  activeVideoStyleKitId: loadActiveVideoStyleKitId(),
  injectCommands: [],
  chatCommandsRev: 0,
  typeaheadPresets: [],
  agentJsonText: null,
  pixlwizCredit: null,
  recentFiles: [],
  agentLiveRunsBySession: {},

  schedulePostChatWebToHost() {
    if (suppressChatWebHostPost) return;
    if (!hasWebProviderHost()) return;
    if (chatWebToHostTimer) clearTimeout(chatWebToHostTimer);
    chatWebToHostTimer = setTimeout(() => {
      chatWebToHostTimer = null;
      postHost({ kind: "chatWebState", doc: buildChatWebDoc(get()) });
    }, 300);
  },

  /** Host → web @c hostRequestChatWebState: persist session + post @c chatWebState immediately. */
  flushChatWebStateToHostNow() {
    if (!hasWebProviderHost()) return;
    const st = get();
    const sid = st.activeSessionId;
    if (sid && st.entries.length)
      void persistChatSessionSnapshot(sid, st.entries, { agentJsonText: st.agentJsonText });
    if (chatWebToHostTimer) {
      clearTimeout(chatWebToHostTimer);
      chatWebToHostTimer = null;
    }
    postHost({ kind: "chatWebState", doc: buildChatWebDoc(st) });
  },

  setPixlwizCredit(c) {
    ++creditRequest;
    set({ pixlwizCredit: c });
  },

  async refreshCredit() {
    if (!get().embedFeatures.pixlwizAuth || !hasWebProviderHost()) return;
    const request = ++creditRequest;
    const result = await chatProviders.getCreditInfo().catch(() => null);
    if (request === creditRequest)
      set({ pixlwizCredit: result?.ok ? chatCredit(result.data) : null });
  },

  async setPlannerEnabled(enabled: boolean) {
    set({ plannerEnabled: !!enabled });
    try {
      const res = await chatProviders.saveChatFields({ planner_enabled: !!enabled });
      if (!res.ok) console.warn("[pm-chat] save planner_enabled:", res.error ?? "unknown error");
    } catch (e) {
      console.warn("[pm-chat] save planner_enabled:", e);
    }
  },

  async refreshChatPresets() {
    if (chatPresetRefresh) return chatPresetRefresh;
    const run = (async () => {
      try {
        const res = await chatProviders.listChatPresets();
        if (res.ok && res.data && Array.isArray(res.data.presets)) {
          const rows = res.data.presets;
          const preferDefault = !chatPresetBootstrapped;
          const prevDefault = defaultChatPresetId(get().chatPresets);
          const nextDefault = defaultChatPresetId(rows);
          let selectedId = pickChatPresetId(rows, preferDefault ? "" : get().selectedChatPresetId);
          if (!preferDefault && nextDefault && nextDefault !== prevDefault)
            selectedId = nextDefault;
          chatPresetBootstrapped = true;
          const changed = selectedId !== get().selectedChatPresetId;
          set({ chatPresets: rows, selectedChatPresetId: selectedId });
          if (isChromeChatHost()) writeChromePresetCache(rows, selectedId);
          if (changed) get().schedulePostChatWebToHost();
        }
      } catch {
        /* best-effort */
      }
    })();
    chatPresetRefresh = run;
    try {
      await run;
    } finally {
      if (chatPresetRefresh === run) chatPresetRefresh = null;
    }
  },

  async refreshTypeaheadPresets() {
    if (!isChromeChatHost()) return;
    try {
      const res = await callProviderRpc<{ presets?: TypeaheadPreset[] }>({ method: "typeaheadPresetsGet" });
      const presets = res.ok && res.data && Array.isArray(res.data.presets) ? res.data.presets : null;
      if (!presets) return;
      get().setStatus({ typeahead_presets: presets });
    } catch {
      /* the next connect retries */
    }
  },

  async reloadChromeAgent() {
    const reply = await postToChromeHost({ kind: "agentReload" }) as { ok?: boolean };
    if (reply?.ok === false) return;
    await get().refreshChatPresets();
    await get().refreshTypeaheadPresets();
    await get().refreshInjectCommands();
  },

  notifyChatCommandsChanged() {
    set({ chatCommandsRev: get().chatCommandsRev + 1 });
    void get().refreshInjectCommands();
  },

  acceptHostChatPreset(id: string) {
    const next = String(id || "");
    set({ selectedChatPresetId: next });
    const rows = get().chatPresets;
    if (isChromeChatHost() && rows.length) writeChromePresetCache(rows, next);
  },

  setSelectedChatPresetId(id: string) {
    const next = String(id || "");
    if (get().selectedChatPresetId === next) return;
    set({ selectedChatPresetId: next });
    if (isChromeChatHost()) writeChromePresetCache(get().chatPresets, next);
    // Persist via the same `chat_web` settings document the host already saves; this is also the
    // signal the own-ribbon `Chat group → chat_ribbon_bridge` listens for in `chatWebState`.
    get().schedulePostChatWebToHost();
  },

  savePromptHistoryToStorage(list: string[]) {
    try {
      localStorage.setItem(LS_PROMPT_HISTORY, JSON.stringify(list));
    } catch {
      /* */
    }
    get().schedulePostChatWebToHost();
  },

  saveQuickActionsToStorage(list: QuickAction[]) {
    try {
      localStorage.setItem(LS_QUICK_ACTIONS, JSON.stringify(list));
    } catch {
      /* */
    }
    get().schedulePostChatWebToHost();
  },

  saveDesignPresetsToStorage(list: DesignPreset[]) {
    writeDesignPresetsLocal(list);
    get().schedulePostChatWebToHost();
  },

  saveResizePresetsToStorage(list: ResizePreset[]) {
    writeResizePresetsLocal(list);
    get().schedulePostChatWebToHost();
  },

  addPromptToHistory(text: string) {
    const t0 = String(text || "").trim();
    if (!t0 || get().promptHistory[0] === t0) return;
    const list = [t0, ...get().promptHistory.filter((p) => p !== t0)].slice(0, MAX_PROMPT_HISTORY);
    set({ promptHistory: list, historyIndex: -1 });
    get().savePromptHistoryToStorage(list);
  },

  navigateHistory(dir: "up" | "down") {
    const s = get();
    if (s.promptHistory.length === 0 || s.busy) return;
    let hi = s.historyIndex;
    if (dir === "up") {
      hi = Math.min(hi + 1, s.promptHistory.length - 1);
    } else {
      hi = Math.max(hi - 1, -1);
    }
    set({
      historyIndex: hi,
      inputDraft: hi < 0 ? "" : s.promptHistory[hi] ?? "",
    });
  },

  setInputDraft(v: string) {
    set({ inputDraft: v, historyIndex: -1 });
  },

  setSttRecording(v: boolean) {
    set({ sttRecording: v, sttPartial: v ? get().sttPartial : "", sttLevel: v ? get().sttLevel : 0 });
  },
  setMicBusy(v: boolean) {
    // Clear level when no mic is active at all (button path inactive too).
    set({ micBusy: v, sttLevel: (v || get().sttRecording) ? get().sttLevel : 0 });
  },
  setRealtimePushToTalkHeld(v: boolean, latched = false) {
    set({ realtimePttHeld: v, realtimePttLatched: v && latched });
  },
  setTtsPlaying(v: boolean) {
    if (!v) {
      get().endSpeak();
      return;
    }
    set({ ttsPlaying: true, ttsPaused: false });
  },
  beginSpeak(text, origin) {
    const spoken = String(text || "").trim();
    const ack = /^\s*speaking(?:\s+it)?(?:\s+now)?[.!…]*\s*$/i.test(spoken);
    set((s) => {
      let entries = s.entries;
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        const row = entries[i];
        if (row.role === "user") break;
        if (row.role === "assistant" && /^\s*speaking(?:\s+it)?(?:\s+now)?[.!…]*\s*$/i.test(row.text || "")) {
          entries = entries.filter((entry) => entry.id !== row.id);
          break;
        }
      }
      return {
        entries,
        ttsPlaying: true,
        ttsPaused: false,
        speakOrigin: origin,
        speakLiveText: ack ? "" : (spoken || s.speakLiveText),
      };
    });
  },
  endSpeak() {
    if (!get().ttsPlaying && !get().ttsPaused && !get().speakLiveText && !get().speakOrigin) return;
    set({ ttsPlaying: false, ttsPaused: false, speakLiveText: "", speakOrigin: "" });
  },
  setTtsPaused(v: boolean) {
    set({ ttsPaused: v, ttsPlaying: true });
  },

  setSttPartial(v: string) {
    set({ sttPartial: v });
  },

  setSttLevel(v: number) {
    const level = Math.max(0, Math.min(1, Number(v) || 0));
    set({ sttLevel: level });
  },

  appendSttCommitted(text: string) {
    const draft = getLiveComposerPlainText() || get().inputDraft;
    const sep = draft && !draft.endsWith(" ") ? " " : "";
    set({ inputDraft: draft + sep + text, sttPartial: "", historyIndex: -1 });
  },

  toggleRealtime() {
    const st = get().realtimeStatus;
    if (st === "idle" || st === "error") get().startRealtime();
    else get().stopRealtime();
  },

  startRealtime() {
    const s = get();
    if (s.realtimeStatus === "connecting" || s.realtimeStatus === "live") return;
    if (s.liveStatus === "connecting" || s.liveStatus === "live") get().stopLive();
    // Seed the seq allocator above any restored entries so new turns never
    // collide with seqIds persisted from an earlier session.
    let seedSeq = s.realtimeSeq;
    for (const e of s.entries)
      if (e.seqId != null && e.seqId + 2 > seedSeq) seedSeq = e.seqId + 2;
    set({
      realtimeStatus: "connecting",
      realtimeTranscript: "",
      realtimeText: "",
      realtimeError: "",
      realtimeAsstEntryId: null,
      realtimeSeq: seedSeq,
      realtimeTurnAsstSeq: null,
      realtimePttHeld: true,
      realtimePttLatched: true,
    });
    // Pass the active chat session id so spoken turns persist into the same session log.
    const msg: Record<string, unknown> = { kind: "realtimeStart" };
    const sid = s.activeSessionId;
    if (sid) msg.chat_session_id = sid;
    if (s.selectedChatPresetId) msg.preset = s.selectedChatPresetId;
    postHost(msg);
  },

  stopRealtime() {
    if (get().realtimeStatus === "idle") return;
    postHost({ kind: "realtimeStop" });
    // Optimistic: host fires onRealtimeDone when the session is fully torn down.
  },

  onRealtimeReady() {
    set({ realtimeStatus: "live", realtimeError: "" });
  },

  onRealtimeTextDelta(delta: string) {
    if (!delta) return;
    set((s) => ({ realtimeText: s.realtimeText + delta }));
  },

  onRealtimeTranscriptDelta(delta: string) {
    if (!delta) return;
    // Stream the model's spoken transcript into a real assistant bubble. The first
    // delta of a turn opens the bubble; subsequent deltas append; onRealtimeResponseDone
    // closes it. (Also mirrored into realtimeTranscript for the live strip preview.)
    set((s) => {
      if (s.realtimeAsstEntryId != null) {
        const entries = s.entries.map((e) =>
          e.id === s.realtimeAsstEntryId ? { ...e, text: e.text + delta } : e,
        );
        return { entries, realtimeTranscript: s.realtimeTranscript + delta };
      }
      const id = s.nextId;
      // Open a new assistant bubble. Reserve its seqId now; the user final that
      // triggered this turn arrives later and slots in at seqId−1 (see
      // onRealtimeUserTranscript). Step by 2 to leave that slot open.
      const asstSeq = s.realtimeSeq;
      return {
        entries: [
          ...s.entries,
          { id, role: "assistant" as const, text: delta, ts: Date.now(), seqId: asstSeq, assistantKind: "voice" as const },
        ],
        nextId: s.nextId + 1,
        realtimeAsstEntryId: id,
        realtimeSeq: s.realtimeSeq + 2,
        realtimeTurnAsstSeq: asstSeq,
        realtimeTranscript: delta,
      };
    });
  },

  onRealtimeUserTranscript(text: string, final: boolean) {
    const t = String(text || "");
    // Show the in-progress transcript in the live strip; commit a user bubble on final.
    if (!final) {
      set({ realtimeText: t });
      return;
    }
    set({ realtimeText: "" });
    if (!t.trim()) return;
    set((s) => {
      // The user spoke before the assistant replied, but STT finalised late. If
      // this turn's assistant bubble already opened, slot the user in just below
      // it (asstSeq−1); otherwise (STT beat the model) take a fresh seq. Consume
      // the reservation so a second final in the same turn can't reuse it.
      let userSeq: number;
      let nextSeq = s.realtimeSeq;
      if (s.realtimeTurnAsstSeq != null) {
        userSeq = s.realtimeTurnAsstSeq - 1;
      } else {
        userSeq = s.realtimeSeq;
        nextSeq = s.realtimeSeq + 2;
      }
      return {
        entries: [...s.entries, { id: s.nextId, role: "user" as const, text: t, ts: Date.now(), seqId: userSeq }],
        nextId: s.nextId + 1,
        realtimeSeq: nextSeq,
        realtimeTurnAsstSeq: null,
      };
    });
  },

  onRealtimeResponseDone() {
    // Close the open assistant bubble so the next turn starts a fresh one. If the
    // whole turn was just a filler acknowledgment ("Okay.", "one moment") uttered
    // while a delegated agent runs, retag it voice_ack so it renders dimmed rather
    // than as a second real answer.
    set((s) => {
      const id = s.realtimeAsstEntryId;
      if (id == null) return { realtimeAsstEntryId: null, realtimeTranscript: "" };
      const entries = s.entries.map((e) =>
        e.id === id && e.assistantKind === "voice" && isVoiceAck(e.text)
          ? { ...e, assistantKind: "voice_ack" as const }
          : e,
      );
      return { entries, realtimeAsstEntryId: null, realtimeTranscript: "" };
    });
  },

  onRealtimeError(message: string) {
    const text = String(message || "").trim();
    if (!text) return;
    set({
      realtimeStatus: "error",
      realtimeError: text,
      realtimeAsstEntryId: null,
      realtimePttHeld: false,
      realtimePttLatched: false,
    });
  },

  onRealtimeAuthError(message: string) {
    get().onRealtimeError(message);
  },

  onRealtimeNetworkError(message: string) {
    get().onRealtimeError(message);
  },

  onRealtimeDone() {
    set((s) => ({
      realtimeStatus: s.realtimeStatus === "error" ? "error" : "idle",
      realtimeAsstEntryId: null,
      realtimePttHeld: false,
      realtimePttLatched: false,
    }));
  },

  openLivePicker() {
    if (get().liveStatus === "connecting" || get().liveStatus === "live") return;
    set({ livePickerOpen: true, liveError: "" });
    postHost({ kind: "liveSources" });
  },

  closeLivePicker() {
    set({ livePickerOpen: false });
  },

  startLive(videoInput: string, videoOn: boolean, standby: boolean, sourceLabel?: string) {
    const s = get();
    if (s.liveStatus === "connecting" || s.liveStatus === "live") return;
    if (s.realtimeStatus === "connecting" || s.realtimeStatus === "live")
      get().stopRealtime();
    const label = String(sourceLabel || videoInput || "").trim();
    set({
      liveStatus: "connecting",
      liveError: "",
      livePickerOpen: false,
      liveSource: videoInput,
      liveSourceLabel: label,
      liveVideoOn: videoOn && !!videoInput,
      liveMicMuted: false,
      liveUserPartial: "",
      liveTranscript: "",
      liveUserEntryId: null,
      liveAsstEntryId: null,
      liveCommittedUser: "",
    });
    const msg: Record<string, unknown> = {
      kind: "liveStart",
      video_input: videoInput,
      video_on: videoOn,
      standby,
    };
    if (s.activeSessionId) msg.chat_session_id = s.activeSessionId;
    if (s.selectedChatPresetId) msg.preset = s.selectedChatPresetId;
    if (isChromeChatHost() && videoInput === CHROME_TAB_SOURCE && videoOn && !!videoInput) {
      void startChromeTabShare().then((ok) => {
        if (!ok) {
          get().onLiveError("Current tab share did not start");
        }
      });
    }
    postHost(msg);
  },

  stopLive() {
    if (get().liveStatus === "idle") return;
    stopChromeTabShare();
    postHost({ kind: "liveStop" });
  },

  toggleLiveMic() {
    const s = get();
    if (s.liveStatus !== "live" && s.liveStatus !== "connecting") return;
    const muted = !s.liveMicMuted;
    set({ liveMicMuted: muted });
    postHost({ kind: "liveMute", muted });
  },

  toggleLiveVideo() {
    const s = get();
    if (s.liveStatus !== "live" && s.liveStatus !== "connecting") return;
    if (!s.liveSource) return;
    const on = !s.liveVideoOn;
    set({ liveVideoOn: on });
    if (isChromeChatHost() && s.liveSource === CHROME_TAB_SOURCE) {
      if (on) void startChromeTabShare();
      else stopChromeTabShare();
    }
    postHost({ kind: "liveVideo", video: on ? "on" : "off", input: s.liveSource });
  },

  onLiveReady() {
    set({ liveStatus: "live", liveError: "" });
  },

  onLiveState(state) {
    set((s) => ({
      liveVideoOn: typeof state?.video === "boolean" ? state.video : s.liveVideoOn,
      liveMicMuted: typeof state?.muted === "boolean" ? state.muted : s.liveMicMuted,
    }));
  },

  onLiveError(message: string) {
    const text = String(message || "").trim();
    const wasActive = get().liveStatus === "connecting" || get().liveStatus === "live";
    stopChromeTabShare();
    flushLivePaint();
    get().onLiveResponseDone();
    const pending = get().liveUserPartial.trim();
    if (pending) get().onLiveUserTranscript(pending, true);
    else finalizeLiveUserBubble();
    set({
      liveStatus: "idle",
      liveError: "",
      liveSource: "",
      liveSourceLabel: "",
      liveVideoOn: false,
      liveMicMuted: false,
      liveUserPartial: "",
      liveTranscript: "",
      liveUserEntryId: null,
      liveAsstEntryId: null,
      liveCommittedUser: "",
    });
    if (text) {
      const line = /^error:\s/i.test(text) ? text : t("realtimeErrorLabel", { message: text });
      get().appendText({ role: "error", text: line });
    }
    if (wasActive) postHost({ kind: "liveStop" });
  },

  onLiveDone() {
    stopChromeTabShare();
    flushLivePaint();
    get().onLiveResponseDone();
    const pending = get().liveUserPartial.trim();
    if (pending) get().onLiveUserTranscript(pending, true);
    else finalizeLiveUserBubble();
    set({
      liveStatus: "idle",
      liveError: "",
      liveSource: "",
      liveSourceLabel: "",
      liveVideoOn: false,
      liveMicMuted: false,
      liveUserPartial: "",
      liveTranscript: "",
      liveUserEntryId: null,
      liveAsstEntryId: null,
      liveCommittedUser: "",
    });
  },

  onLiveUserTranscript(text: string, final: boolean) {
    const spoken = String(text || "");
    if (!final) {
      queueLiveUserPaint(spoken);
      return;
    }
    flushLivePaint();
    const line = spoken.trim();
    set({ liveUserPartial: "" });
    if (!line) {
      set({ liveUserEntryId: null });
      return;
    }
    if (get().liveCommittedUser === line && get().liveUserEntryId == null) return;
    set((s) => {
      if (s.liveUserEntryId != null) {
        return {
          entries: s.entries.map((e) =>
            e.id === s.liveUserEntryId ? { ...e, text: line, streaming: false } : e,
          ),
          liveUserEntryId: null,
          liveCommittedUser: line,
        };
      }
      return {
        entries: [...s.entries, { id: s.nextId, role: "user" as const, text: line, ts: Date.now() }],
        nextId: s.nextId + 1,
        liveUserEntryId: null,
        liveCommittedUser: line,
      };
    });
  },

  onLiveTranscriptDelta(delta: string) {
    if (!delta) return;
    queueLiveAssistantPaint(delta);
  },

  onLiveResponseDone() {
    flushLivePaint();
    set((s) => {
      const id = s.liveAsstEntryId;
      if (id == null) return { liveAsstEntryId: null, liveTranscript: "", liveCommittedUser: "" };
      const entries = s.entries.map((e) => {
        if (e.id !== id) return e;
        const next = { ...e, streaming: false };
        return e.assistantKind === "voice" && isVoiceAck(e.text)
          ? { ...next, assistantKind: "voice_ack" as const }
          : next;
      });
      return { entries, liveAsstEntryId: null, liveTranscript: "", liveCommittedUser: "" };
    });
  },

  setVideoSnapBusy(v: boolean) {
    set({ videoSnapBusy: v });
  },

  setTextSelection(next) {
    const text = clipSelectedText(next?.text);
    const source = typeof next?.source === "string" ? next.source : "";
    const cur = get().textSelection;
    if ((cur?.text ?? "") === text && (cur?.source ?? "") === source) return;
    set({ textSelection: text ? { text, source } : null });
  },

  dismissTextSelection() {
    const text = get().textSelection?.text ?? "";
    set({ textSelection: null, textSelectionHold: text });
  },

  notePageSelection(page) {
    const text = clipSelectedText(page?.text);
    const hold = get().textSelectionHold;
    if (!text) {
      if (hold) set({ textSelectionHold: "" });
      get().setTextSelection(null);
      return "";
    }
    if (text === hold) return "";
    if (hold) set({ textSelectionHold: "" });
    get().setTextSelection({ text, source: typeof page?.source === "string" ? page.source : "" });
    return text;
  },

  send() {
    const prompt = String(get().inputDraft ?? "").trim();
    if (!prompt) return;
    if (!isChromeChatHost()) {
      get().deliverSend(prompt, "");
      return;
    }
    const fallback = get().textSelection?.text ?? "";
    void readChromePageSelection().then((page) => {
      const fromPage = get().notePageSelection(page);
      const text = fromPage || (get().textSelectionHold ? "" : clipSelectedText(fallback));
      get().deliverSend(prompt, text);
    });
  },

  deliverSend(prompt, chromeSelection) {
    const s = get();
    if (!prompt) return;
    noteChromeResume();
    s.addPromptToHistory(prompt);
    const id = s.nextId;
    const now = Date.now();
    const snap = snapshotAgentContext({
      explorerSelection: s.explorerSelection,
      contextExtraPaths: s.contextExtraPaths,
      folder: s.folder,
      composerPlainText: prompt,
      lockedFilmstripPaths: s.lockedFilmstripPaths,
    });
    const contextPaths = [...snap.contextPaths];
    const folderHint = snap.folder;
    const attached = isChromeChatHost()
      ? clipSelectedText(chromeSelection)
      : clipSelectedText(s.textSelection?.text);
    const liveDraft = String(get().inputDraft ?? "");
    set({
      inputDraft: liveDraft.trim() === prompt ? "" : liveDraft,
      entries: [
        ...s.entries,
        {
          id,
          role: "user" as const,
          text: prompt,
          ts: now,
          ...(folderHint ? { folderHint } : {}),
          ...(contextPaths.length ? { contextPaths } : {}),
          ...(attached ? { selectedText: attached } : {}),
        },
      ],
      nextId: id + 1,
      historyIndex: -1,
    });
    const sid = get().activeSessionId;
    if (sid) {
      if (typeof console !== "undefined" && console.log) {
        console.log("[pm-chat:store] send → persistChatSessionSnapshot", sid, "entries", get().entries.length);
      }
      void persistChatSessionSnapshot(sid, get().entries);
      // Move to top of recent sessions only when adding activity (not just opening)
      recordSessionVisited(sid, true);
    }
    const guided = withPickedElementGuidance(prompt);
    const userPrompt = isChromeChatHost() && attached
      ? promptWithSelectedText(guided, attached)
      : guided;
    const msg: Record<string, unknown> = {
      kind: "send",
      prompt: userPrompt,
      context_paths: contextPaths,
      folder: folderHint,
    };
    // Tell the host which chat session this send belongs to, so it can bind
    // the per-message agent task id (structured memory) to a stable chat id
    // and rehydrate prior items/rules/turn_pairs across app restarts.
    if (sid) msg.chat_session_id = sid;
    msg.planner_enabled = !!s.plannerEnabled;
    const styleKit =
      s.videoStyleKits.find((k) => k.id === s.activeVideoStyleKitId) ?? null;
    const wf = getChatWorkflow(s.workflowId).buildTurnOverride({
      prompt,
      contextPaths,
      videoWells: s.videoWells,
      videoParams: s.videoParams,
      styleKit,
    });
    msg.workflow = wf;
    if (wf.prompt_prefix) msg.prompt = `${wf.prompt_prefix}${userPrompt}`;
    if (wf.prompt_suffix) msg.prompt = `${String(msg.prompt ?? userPrompt)}${wf.prompt_suffix}`;
    const deliver = (presetId: string) => {
      if (presetId) msg.preset = presetId;
      if (isChromeChatHost() && !msg.preset) {
        get().appendText({
          role: "error",
          text: "No chat preset is available. Wait for the preset list, then send again.",
        });
        return;
      }
      postHost(msg);
    };
    if (isChromeChatHost() && !s.selectedChatPresetId) {
      void get().refreshChatPresets().then(() => deliver(get().selectedChatPresetId));
      return;
    }
    deliver(s.selectedChatPresetId);
  },

  clearTranscript() {
    // Stop in-flight runs first so unanswered consent/ask cards do not keep the
    // worker thread blocked after the transcript is wiped. Reuse postStop so
    // agent pills and shell spinners clear immediately (not only typed runs).
    get().postStop();
    set({ entries: [] });
    postHost({ kind: "clear" });
  },

  deleteEntry(id: number) {
    const s = get();
    const entries = s.entries.filter((e) => e.id !== id);
    set({ entries });
    const sid = get().activeSessionId;
    if (sid) {
      void persistChatSessionSnapshot(sid, entries);
    }
  },

  postStop() {
    get().cancelActiveRuns();
    for (const a of get().activeAgents) {
      if (a.status === "running") get().agentDone(a.id, false, "cancelled");
    }
    postHost({ kind: "stop" });
  },

  postStopAgent(id: string) {
    const agentId = String(id || "").trim();
    if (!agentId) return;
    get().agentDone(agentId, false, "cancelled");
    postHost({ kind: "stop", agent_id: agentId });
  },

  cancelActiveRuns() {
    set((s) => {
      let changed = false;
      const entries = s.entries.map((e) => {
        if (e.role !== "shell" || !e.runActive) return e;
        changed = true;
        return { ...e, runActive: false, runExitCode: 130, runDurationMs: 0 };
      });
      return changed ? { entries } : {};
    });
  },

  applyQuickAction(action: QuickAction) {
    const s = get();
    if (s.busy || !action) return;
    const p = String(action.prompt || "");
    if (!p) return;
    const draft = getLiveComposerPlainText() || s.inputDraft;
    set({ inputDraft: mergeAppendComposerDraft(draft, p), historyIndex: -1 });
  },

  applyChromePromptPreset(action: QuickAction) {
    get().applyQuickAction(action);
  },

  openChromePromptModal() {
    const s = get();
    set({
      showChromePromptEditor: true,
      chromePromptEditDraft: s.chromePromptPresets.map((row) => ({ ...row })),
      showQuickActionEditor: false,
      qaEditDraft: null,
      showDesignPresetEditor: false,
      designEditDraft: null,
      showResizePresetEditor: false,
      resizeEditDraft: null,
    });
  },

  closeChromePromptModal() {
    set({ showChromePromptEditor: false, chromePromptEditDraft: null });
  },

  setChromePromptEditDraft(rows) {
    set({ chromePromptEditDraft: rows });
  },

  resetChromePromptEditDraft() {
    set({ chromePromptEditDraft: chromePromptPresetSeeds() });
  },

  addChromePromptEditRow() {
    const base = (get().chromePromptEditDraft ?? []).map((row) => ({ ...row }));
    base.push({ id: newQaRowId(), name: "", prompt: "", icon: "" });
    set({ chromePromptEditDraft: base });
  },

  removeChromePromptEditRow(id: string) {
    const draft = get().chromePromptEditDraft;
    if (!draft) return;
    set({ chromePromptEditDraft: draft.filter((row) => row.id !== id) });
  },

  saveChromePromptModal() {
    const raw = get().chromePromptEditDraft ?? [];
    const missing = raw.find((row) => !String(row.name || "").trim() || !String(row.prompt || "").trim());
    if (missing) {
      window.alert(t("alertNamePrompt"));
      return false;
    }
    const list = raw.map((row) => normalizeQuickAction(row)).filter(Boolean) as QuickAction[];
    if (list.length !== raw.length) {
      window.alert(t("alertInvalid"));
      return false;
    }
    set({ chromePromptPresets: list, showChromePromptEditor: false, chromePromptEditDraft: null });
    saveChromePromptPresets(list);
    return true;
  },

  applyResizePreset(preset: ResizePreset) {
    const s = get();
    if (s.busy || !preset) return;
    const p = expandedResizePresetPrompt(preset).trim();
    if (!p) return;
    const draft = getLiveComposerPlainText() || s.inputDraft;
    set({ inputDraft: mergeAppendComposerDraft(draft, p), historyIndex: -1 });
  },

  openQaModal() {
    const s = get();
    set({
      showQuickActionEditor: true,
      qaEditDraft: s.quickActions.map((a) => ({ ...a })),
      showDesignPresetEditor: false,
      designEditDraft: null,
      showResizePresetEditor: false,
      resizeEditDraft: null,
      showChromePromptEditor: false,
      chromePromptEditDraft: null,
    });
  },

  closeQaModal() {
    set({ showQuickActionEditor: false, qaEditDraft: null });
  },

  setQaEditDraft(rows) {
    set({ qaEditDraft: rows });
  },

  resetQaEditDraft() {
    set({ qaEditDraft: cloneDefaultQuickActions() });
  },

  addQaEditRow() {
    const s = get();
    const base = (s.qaEditDraft ?? []).map((a) => ({ ...a }));
    base.push({ id: newQaRowId(), name: "", prompt: "", icon: "\u2728" });
    set({ qaEditDraft: base });
  },

  removeQaEditRow(id: string) {
    const s = get();
    if (!s.qaEditDraft) return;
    set({ qaEditDraft: s.qaEditDraft.filter((r) => r.id !== id) });
  },

  saveQaModal() {
    const s = get();
    const raw = s.qaEditDraft;
    if (!raw || raw.length === 0) {
      window.alert(t("alertNeedAction"));
      return false;
    }
    const missing = raw.find((r) => !String(r.name || "").trim() || !String(r.prompt || "").trim());
    if (missing) {
      window.alert(t("alertNamePrompt"));
      return false;
    }
    const list = raw.map((r) => normalizeQuickAction(r)).filter(Boolean) as QuickAction[];
    if (list.length !== raw.length) {
      window.alert(t("alertInvalid"));
      return false;
    }
    set({ quickActions: list, showQuickActionEditor: false, qaEditDraft: null });
    get().saveQuickActionsToStorage(list);
    return true;
  },

  openDesignPresetModal() {
    const s = get();
    set({
      showDesignPresetEditor: true,
      designEditDraft: s.designPresets.map((r) => ({ ...r })),
      showQuickActionEditor: false,
      qaEditDraft: null,
      showResizePresetEditor: false,
      resizeEditDraft: null,
      showChromePromptEditor: false,
      chromePromptEditDraft: null,
    });
  },

  closeDesignPresetModal() {
    set({ showDesignPresetEditor: false, designEditDraft: null });
  },

  setDesignEditDraft(rows) {
    set({ designEditDraft: rows });
  },

  resetDesignEditDraft() {
    set({ designEditDraft: designPresetsBundledForDev().map((r) => ({ ...r })) });
  },

  addDesignEditRow() {
    const s = get();
    const base = (s.designEditDraft ?? []).map((r) => ({ ...r }));
    base.push({
      id: newDesignRowId(),
      name: "",
      prompt: "",
      icon: "\u2728",
    });
    set({ designEditDraft: base });
  },

  removeDesignEditRow(id: string) {
    const s = get();
    if (!s.designEditDraft) return;
    set({ designEditDraft: s.designEditDraft.filter((r) => r.id !== id) });
  },

  saveDesignPresetModal() {
    const s = get();
    const raw = s.designEditDraft;
    if (!raw) return false;
    if (raw.length === 0) {
      set({ designPresets: [], showDesignPresetEditor: false, designEditDraft: null });
      get().saveDesignPresetsToStorage([]);
      return true;
    }
    const missing = raw.find((r) => !String(r.name || "").trim() || !String(r.prompt || "").trim());
    if (missing) {
      window.alert(t("alertNamePrompt"));
      return false;
    }
    const list = raw.map((r) => normalizeDesignPresetRow(r)).filter(Boolean) as DesignPreset[];
    if (list.length !== raw.length) {
      window.alert(t("alertInvalid"));
      return false;
    }
    set({ designPresets: list, showDesignPresetEditor: false, designEditDraft: null });
    get().saveDesignPresetsToStorage(list);
    return true;
  },

  openResizePresetModal() {
    const s = get();
    set({
      showResizePresetEditor: true,
      resizeEditDraft: s.resizePresets.map((r) => ({
        ...r,
        target: r.target ? { ...r.target } : undefined,
      })),
      showQuickActionEditor: false,
      qaEditDraft: null,
      showDesignPresetEditor: false,
      designEditDraft: null,
      showChromePromptEditor: false,
      chromePromptEditDraft: null,
    });
  },

  closeResizePresetModal() {
    set({ showResizePresetEditor: false, resizeEditDraft: null });
  },

  setResizeEditDraft(rows) {
    set({ resizeEditDraft: rows });
  },

  resetResizeEditDraft() {
    set({ resizeEditDraft: resizePresetsBundledForDev().map((r) => ({ ...r, target: r.target ? { ...r.target } : undefined })) });
  },

  addResizeEditRow() {
    const s = get();
    const base = (s.resizeEditDraft ?? []).map((r) => ({ ...r, target: r.target ? { ...r.target } : undefined }));
    base.push({
      id: newResizeRowId(),
      name: "",
      icon: "\u2194",
      group: "",
      prompt:
        "Reframe the attached media to {{TARGET_W}}\u00d7{{TARGET_H}} ({{TARGET_ASPECT}}). Subject: {{SUBJECT_HINT}}. Style: {{STYLE_HINT}}. Do not add text or watermarks.",
      target: { w: 1080, h: 1920, aspect: "9:16" },
    });
    set({ resizeEditDraft: base });
  },

  removeResizeEditRow(id: string) {
    const s = get();
    if (!s.resizeEditDraft) return;
    set({ resizeEditDraft: s.resizeEditDraft.filter((r) => r.id !== id) });
  },

  saveResizePresetModal() {
    const s = get();
    const raw = s.resizeEditDraft;
    if (!raw) return false;
    if (raw.length === 0) {
      set({ resizePresets: [], showResizePresetEditor: false, resizeEditDraft: null });
      get().saveResizePresetsToStorage([]);
      return true;
    }
    const missing = raw.find((r) => !String(r.name || "").trim() || !String(r.prompt || "").trim());
    if (missing) {
      window.alert(t("alertNamePrompt"));
      return false;
    }
    const list = raw.map((r) => normalizeResizePresetRow(r)).filter(Boolean) as ResizePreset[];
    if (list.length !== raw.length) {
      window.alert(t("alertInvalid"));
      return false;
    }
    set({ resizePresets: list, showResizePresetEditor: false, resizeEditDraft: null });
    get().saveResizePresetsToStorage(list);
    return true;
  },

  async bootstrapProviderUi() {
    void get().refreshChatPresets();
    void get().refreshCredit();
    try {
      const f = await chatProviders.getChatFields();
      if (f?.ok && f.data && typeof f.data === "object") {
        const d = f.data as { planner_enabled?: boolean };
        const patch: Partial<PmChatStore> = {};
        if (typeof d.planner_enabled === "boolean") patch.plannerEnabled = d.planner_enabled;
        if (Object.keys(patch).length) set(patch);
      }
      await get().refreshInjectCommands();
    } catch {
      /* best-effort */
    }
    if (!hasWebProviderHost()) {
      try {
        if (!get().resizePresets.length) {
          const list = resizePresetsBundledForDev();
          if (list.length) {
            set({ resizePresets: list });
            get().saveResizePresetsToStorage(list);
          }
        }
      } catch {
        /* */
      }
      try {
        if (!get().designPresets.length) {
          const dlist = designPresetsBundledForDev();
          if (dlist.length) {
            set({ designPresets: dlist });
            get().saveDesignPresetsToStorage(dlist);
          }
        }
      } catch {
        /* */
      }
    }
  },

  injectDevSampleTranscript() {
    set((s): PmChatStore | Partial<PmChatStore> => {
      if (s.entries.length > 0) return s;
      const base = s.nextId;
      const now = Date.now();
      return {
        selection: ["/demo/IMG_0420.JPG", "/demo/IMG_0421.JPG", "/demo/IMG_0422.JPG"],
        explorerSelection: ["/demo/IMG_0420.JPG", "/demo/IMG_0421.JPG", "/demo/IMG_0422.JPG"],
        contextExtraPaths: ["/demo/extra_001.png"],
        folder: "C:\\photos\\trip",
        filmstripMode: "on" as const,
        entries: [
          // Older conversation history
          {
            id: base,
            role: "user" as const,
            text: "Hey, can you help me organize my vacation photos?",
            ts: now - 86400000,
          },
          {
            id: base + 1,
            role: "assistant" as const,
            text: "Absolutely! I can help you organize, compress, tag, and even analyze your vacation photos. What would you like to do?\n\nOptions:\n- Compress to save space\n- Generate tags/descriptions\n- Rename in bulk\n- Create thumbnails",
            ts: now - 86395000,
          },
          {
            id: base + 2,
            role: "user" as const,
            text: "Great, let me pick some photos to work with.",
            ts: now - 43200000,
          },
          // Main workflow with context
          {
            id: base + 3,
            role: "user" as const,
            text: "Compress these as MozJPEG quality 70 and tell me what they show.",
            ts: now - 120_000,
            folderHint: "C:\\photos\\trip",
            contextPaths: ["C:\\photos\\trip\\IMG_0420.JPG", "C:\\photos\\trip\\IMG_0421.JPG"],
            llmUsage: { prompt_tokens: 1450, completion_tokens: 890 },
          },
          { id: base + 4, role: "tool" as const, text: "\u26A1 image_compress over 2 file(s) \u2014 \u2713 2/2" },
          { id: base + 5, role: "tool" as const, text: "\u26A1 image_meta over 2 file(s) \u2014 \u2713 2/2" },
          {
            id: base + 6,
            role: "assistant" as const,
            ts: now - 60_000,
            llmUsage: { prompt_tokens: 2150, completion_tokens: 340, cost: 0.0082 },
            text:
              "Done \u2014 both photos were re-encoded to MozJPEG quality 70:\n\n| File | Original | Compressed | Saved |\n|---|---:|---:|---:|\n| `IMG_0420.JPG` | 4.8 MB | 1.6 MB | 67% |\n| `IMG_0421.JPG` | 5.1 MB | 1.7 MB | 67% |\n\n**What's in the photos:**\n- `IMG_0420.JPG` \u2014 *a hiker on a switchback trail at golden hour, granite peaks in the background.* Tags: `hiking`, `mountains`, `landscape`.\n- `IMG_0421.JPG` \u2014 *a closeup of alpine wildflowers (lupine and paintbrush) against scree.* Tags: `flora`, `macro`.\n\nOutputs are saved next to the originals as `*_compressed.jpg`.",
          },
          // System message example
          {
            id: base + 7,
            role: "system" as const,
            text: "Session auto-saved at 14:32:18",
            ts: now - 55_000,
          },
          // User with generated image result
          {
            id: base + 8,
            role: "user" as const,
            text: "Create a thumbnail grid from the compressed images",
            ts: now - 45_000,
            resultPaths: ["C:\\photos\\trip\\thumbnails\\grid_0420.jpg"],
          },
          {
            id: base + 9,
            role: "tool" as const,
            text: "\u26A1 image_thumbnail over 2 file(s) \u2014 \u2713 2/2",
          },
          {
            id: base + 10,
            role: "image" as const,
            text: "C:\\photos\\trip\\thumbnails\\contact_sheet.jpg",
            ts: now - 40_000,
          },
          {
            id: base + 11,
            role: "assistant" as const,
            ts: now - 38_000,
            text: "Created a contact sheet with 4 thumbnails per row. The grid is saved as `C:\\photos\\trip\\thumbnails\\contact_sheet.jpg` in your thumbnails folder.\n\nOutput files:\n- `C:\\photos\\trip\\thumbnails\\grid_0420.jpg` (1.2 MB)\n- `C:\\photos\\trip\\thumbnails\\grid_0421.jpg` (1.4 MB)",
          },
          // Another user message with different files
          {
            id: base + 12,
            role: "user" as const,
            text: "What about these RAW files from yesterday?",
            ts: now - 25_000,
            contextPaths: ["C:\\photos\\trip\\RAW_001.CR2", "C:\\photos\\trip\\RAW_002.CR2", "C:\\photos\\trip\\RAW_003.CR2"],
          },
          // Error example
          {
            id: base + 13,
            role: "error" as const,
            text: "Failed to process RAW_002.CR2: File appears to be corrupted (truncated at 12MB)",
            ts: now - 24_000,
          },
          // Assistant recovering from error
          {
            id: base + 14,
            role: "assistant" as const,
            ts: now - 20_000,
            text: "I processed 2 out of 3 RAW files. `RAW_002.CR2` appears to be corrupted.\n\nSuccessfully converted:\n- `RAW_001.CR2` \u2192 `RAW_001.jpg` (24.5 MB \u2192 3.2 MB)\n- `RAW_003.CR2` \u2192 `RAW_003.jpg` (26.1 MB \u2192 3.4 MB)\n\nDo you want me to try to recover the corrupted file or skip it?",
          },
          // Video generation example
          {
            id: base + 15,
            role: "user" as const,
            text: "Create a short product video from the moodboard",
            ts: now - 10_000,
            contextPaths: ["C:\\photos\\trip\\thumbnails\\contact_sheet.jpg"],
            folderHint: "C:\\photos\\trip\\thumbnails",
          },
          { id: base + 16, role: "tool" as const, text: "\u26A1 create_video {\"aspect_ratio\":\"16:9\",\"duration\":8} \u2014 Replicate: https://replicate.com/p/8gfmm4pxrhrmy0cxz5bs4x8344" },
          {
            id: base + 17,
            role: "assistant" as const,
            ts: now - 5_000,
            text: "Video generated successfully! \uD83C\uDFAC\n\n**Output:** `video_product_presentation_video_a_branded_pac.mp4`\n*(same folder as the source image)*\n\nThe 8-second clip presents your moodboard as a product being unboxed inside a safari tent in Africa — warm golden light, canvas tent interior, savanna visible through the flap.\n\n[View on Replicate](https://replicate.com/p/8gfmm4pxrhrmy0cxz5bs4x8344)",
            llmUsage: { prompt_tokens: 19107, completion_tokens: 354 },
          },
          // Latest user message (busy example)
          {
            id: base + 18,
            role: "user" as const,
            text: "Generate tags for all the processed images and create a summary report",
            ts: now - 5000,
            folderHint: "C:\\photos\\trip",
          },
          ...(PM_A2UI_ENABLED
            ? [
                {
                  id: base + 19,
                  role: "ui" as const,
                  text: "Video export settings",
                  ts: now - 2000,
                  ui: {
                    format: "a2ui" as const,
                    surfaceId: "demo-video-export",
                    status: "ready" as const,
                    fallback: "Video export settings: H.265, CRF 22, include audio.",
                    messages: [
                      {
                        version: "v0.9",
                        createSurface: {
                          surfaceId: "demo-video-export",
                          catalogId: "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json",
                        },
                      },
                      {
                        version: "v0.9",
                        updateComponents: {
                          surfaceId: "demo-video-export",
                          components: [
                            { id: "root", component: "Card", child: "col" },
                            {
                              id: "col",
                              component: "Column",
                              children: ["title", "subtitle", "codec", "quality", "audio", "actions"],
                            },
                            { id: "title", component: "Text", text: "Video Export Settings", variant: "h3" },
                            {
                              id: "subtitle",
                              component: "Text",
                              text: "Choose encoding options for `video_product_presentation.mp4`.",
                              variant: "caption",
                            },
                            {
                              id: "codec",
                              component: "ChoicePicker",
                              label: "Codec",
                              variant: "mutuallyExclusive",
                              value: { path: "/codec" },
                              options: [
                                { label: "H.265 (HEVC)", value: "h265" },
                                { label: "H.264 (MP4)", value: "h264" },
                                { label: "AV1", value: "av1" },
                              ],
                            },
                            {
                              id: "quality",
                              component: "Slider",
                              label: "Quality (CRF — lower is sharper)",
                              min: 16,
                              max: 32,
                              value: { path: "/crf" },
                            },
                            {
                              id: "audio",
                              component: "CheckBox",
                              label: "Keep original audio track",
                              value: { path: "/keepAudio" },
                            },
                            { id: "actions", component: "Row", children: ["btn_convert", "btn_cancel"] },
                            { id: "btn_convert_label", component: "Text", text: "Convert Video" },
                            {
                              id: "btn_convert",
                              component: "Button",
                              child: "btn_convert_label",
                              variant: "primary",
                              action: {
                                event: {
                                  name: "convert_video",
                                  context: {
                                    codec: { path: "/codec" },
                                    crf: { path: "/crf" },
                                    keepAudio: { path: "/keepAudio" },
                                  },
                                },
                              },
                            },
                            { id: "btn_cancel_label", component: "Text", text: "Skip" },
                            {
                              id: "btn_cancel",
                              component: "Button",
                              child: "btn_cancel_label",
                              action: { event: { name: "cancel_export" } },
                            },
                          ],
                        },
                      },
                      {
                        version: "v0.9",
                        updateDataModel: {
                          surfaceId: "demo-video-export",
                          path: "/",
                          value: { codec: ["h265"], crf: 22, keepAudio: true },
                        },
                      },
                    ],
                  },
                },
              ]
            : []),
        ],
        nextId: base + 20,
      };
    });
  },

  resetSessionSurface() {
    clearRemovedContextPaths();
    set({
      entries: [],
      nextId: 1,
      inputDraft: "",
      historyIndex: -1,
      dismissedContextPaths: [],
      showQuickActionEditor: false,
      qaEditDraft: null,
      showDesignPresetEditor: false,
      designEditDraft: null,
      showResizePresetEditor: false,
      resizeEditDraft: null,
      videoWells: { ...EMPTY_VIDEO_WELLS },
      videoWellLocks: { ...EMPTY_VIDEO_LOCKS },
      lockedFilmstripPaths: [],
      filmstripBagTail: [],
      videoWellDropTarget: null,
      videoStyleKitOpen: false,
      // Explorer / viewer / drag context is host-owned. Full-session hydrate is
      // large enough that a viewer "ref in chat" often lands during reset and
      // used to be wiped here.
      agentJsonText: null,
      agentLiveRunsBySession: {},
    });
  },

  setActiveSessionId(id: string) {
    const next = String(id || "");
    set({ activeSessionId: next, hostActiveSessionId: next || get().hostActiveSessionId });
    if (next)
      get().schedulePostChatWebToHost();
  },

  bumpSessionHydrate() {
    set((s) => ({ sessionHydrateNonce: s.sessionHydrateNonce + 1 }));
  },

  applyLoadedSession(session: StoredChatSession & { agentJsonText?: string }) {
    const allowed: ChatEntryRole[] = ["user", "assistant", "tool", "system", "error", "image", "file", "shell", "thinking", "ui"];
    const entries: ChatEntry[] = session.entries.map((e) => {
      const ctx = (e as { contextPaths?: unknown }).contextPaths;
      const contextPaths =
        Array.isArray(ctx) && ctx.length && ctx.every((x): x is string => typeof x === "string")
          ? ctx.filter((p) => p.trim().length > 0)
          : undefined;
      const rp = (e as { resultPaths?: unknown }).resultPaths;
      const resultPaths =
        Array.isArray(rp) && rp.length && rp.every((x): x is string => typeof x === "string")
          ? rp.filter((p) => p.trim().length > 0)
          : undefined;
      const fh = (e as { folderHint?: unknown }).folderHint;
      const folderHint = typeof fh === "string" && fh.trim() ? fh.trim() : undefined;
      const rawLu = (e as { llmUsage?: unknown }).llmUsage;
      const llmUsage = normalizeTurnLlmUsage(rawLu);
      const rawAgentJson = (e as { agentJsonText?: unknown }).agentJsonText;
      const agentJsonText = typeof rawAgentJson === "string" && rawAgentJson ? rawAgentJson : undefined;
      const rawTp = (e as { toolProvider?: unknown }).toolProvider;
      const toolProvider = typeof rawTp === "string" && rawTp.trim() ? rawTp.trim() : undefined;
      const rawTm = (e as { toolModel?: unknown }).toolModel;
      const toolModel = typeof rawTm === "string" && rawTm.trim() ? rawTm.trim() : undefined;
      const rawSeq = (e as { seqId?: unknown }).seqId;
      const seqId = typeof rawSeq === "number" && Number.isFinite(rawSeq) ? rawSeq : undefined;
      const rawAk = (e as { assistantKind?: unknown }).assistantKind;
      const assistantKind =
        rawAk === "voice" || rawAk === "voice_ack" || rawAk === "agent" ? rawAk : undefined;
      const rawUi = (e as { ui?: unknown }).ui;
      const ui =
        rawUi && typeof rawUi === "object" && (rawUi as { format?: unknown }).format === "a2ui"
          ? (rawUi as GenerativeUI)
          : undefined;
      return {
        id: e.id,
        role: allowed.includes(e.role as ChatEntryRole) ? (e.role as ChatEntryRole) : "assistant",
        text: e.text,
        ...(typeof e.ts === "number" && Number.isFinite(e.ts) ? { ts: e.ts } : {}),
        ...(seqId != null ? { seqId } : {}),
        ...(assistantKind ? { assistantKind } : {}),
        ...(folderHint ? { folderHint } : {}),
        ...(contextPaths?.length ? { contextPaths } : {}),
        ...(resultPaths?.length ? { resultPaths } : {}),
        ...(llmUsage ? { llmUsage } : {}),
        ...(agentJsonText ? { agentJsonText } : {}),
        ...(toolProvider ? { toolProvider } : {}),
        ...(toolModel ? { toolModel } : {}),
        ...(ui ? { ui } : {}),
      };
    });
    let maxId = 0;
    for (const e of entries) maxId = Math.max(maxId, e.id);
    const latestEntryAgentJson =
      [...entries].reverse().find((entry) => typeof entry.agentJsonText === "string")?.agentJsonText;
    const restoredAgentJson =
      latestEntryAgentJson ??
      (typeof session.agentJsonText === "string" ? session.agentJsonText : null);
    const sessionId = String(session.id || "").trim();
    set((s) => {
      const liveRuns = sessionId ? s.agentLiveRunsBySession[sessionId] : undefined;
      const hydrated = hydrateAgentStreamsIntoEntries(entries, maxId + 1, liveRuns);
      const patch: Partial<typeof s> = {
        entries: hydrated.entries,
        nextId: hydrated.nextId,
        inputDraft: launchPromptDraftOrEmpty(),
        historyIndex: -1,
        agentJsonText: restoredAgentJson,
      };
      if (sessionId && liveRuns) {
        patch.agentLiveRunsBySession = {
          ...s.agentLiveRunsBySession,
          [sessionId]: hydrated.runs,
        };
      }
      return patch;
    });
  },

  setPastSessionsOpen(open: boolean) {
    try {
      localStorage.setItem(LS_PAST_SESSIONS_OPEN, open ? "1" : "0");
    } catch {
      /* */
    }
    set((s) => (s.pastSessionsOpen === open ? s : { pastSessionsOpen: open }));
  },

  setEmbedFeatures(patch: Partial<EmbedFeatures>) {
    set((s) => {
      const embedFeatures = mergeEmbedFeatures(s.embedFeatures, patch);
      const pastSessionsOpen = embedFeatures.pastSessions ? s.pastSessionsOpen : false;
      if (!embedFeatures.pastSessions && s.pastSessionsOpen) {
        try {
          localStorage.setItem(LS_PAST_SESSIONS_OPEN, "0");
        } catch {
          /* */
        }
      }
      return { embedFeatures, pastSessionsOpen };
    });
  },

  togglePastSessions() {
    if (!get().embedFeatures.pastSessions) return;
    get().setPastSessionsOpen(!get().pastSessionsOpen);
  },

  setSidebarDrawerOpen(open: boolean) {
    set((s) => (s.sidebarDrawerOpen === open ? s : { sidebarDrawerOpen: open }));
  },

  toggleSidebarDrawer() {
    if (!get().embedFeatures.pastSessions) return;
    get().setSidebarDrawerOpen(!get().sidebarDrawerOpen);
  },

  toggleShowToolCalls() {
    set((st) => {
      const next = !st.showToolCalls;
      try {
        localStorage.setItem(LS_SHOW_TOOL_CALLS, next ? "1" : "0");
      } catch {
        /* */
      }
      return { showToolCalls: next };
    });
  },

  toggleFilmstrip() {
    set((st) => {
      const shown = computeFilmstripShown(st);
      const next: FilmstripMode = shown ? "off" : "on";
      persistFilmstripMode(next);
      return { filmstripMode: next };
    });
  },

  setFilmstripAddOpen(open: boolean, target?: FilmstripAddTarget) {
    set({
      filmstripAddOpen: open,
      filmstripAddTarget: open ? (target ?? "bag") : "bag",
    });
  },

  setWorkflowId(id: WorkflowId) {
    if (id === "pictures") id = "general";
    saveWorkflowId(id);
    set((s) => ({
      workflowId: id,
      videoWells:
        id === "video"
          ? syncWellsFromSelection(s.videoWells, s.videoWellLocks, s.explorerSelection, s.filmstripBagTail)
          : s.videoWells,
    }));
  },

  setVideoWell(key, value) {
    set((s) => {
      const videoWells = { ...s.videoWells, [key]: value };
      const empty =
        key === "start_frame" || key === "last_frame" ? !String(value || "").trim() : false;
      const bases = contextPathBases(s.folder, s.folder);
      const filled = !empty && (key === "start_frame" || key === "last_frame") ? String(value).trim() : "";
      return {
        videoWells,
        videoWellLocks: empty
          ? {
              ...s.videoWellLocks,
              start: key === "start_frame" ? false : s.videoWellLocks.start,
              end: key === "last_frame" ? false : s.videoWellLocks.end,
            }
          : s.videoWellLocks,
        filmstripBagTail: filled
          ? s.filmstripBagTail.filter((x) => !pathsEqual(x, filled, bases))
          : s.filmstripBagTail,
      };
    });
  },

  releaseVideoWellToBag(slot) {
    set((s) => {
      const path = (slot === "start" ? s.videoWells.start_frame : s.videoWells.last_frame).trim();
      const bases = contextPathBases(s.folder, s.folder);
      const videoWells = {
        ...s.videoWells,
        start_frame: slot === "start" ? "" : s.videoWells.start_frame,
        last_frame: slot === "end" ? "" : s.videoWells.last_frame,
      };
      const videoWellLocks = {
        ...s.videoWellLocks,
        start: slot === "start" ? false : s.videoWellLocks.start,
        end: slot === "end" ? false : s.videoWellLocks.end,
      };
      if (!path) return { videoWells, videoWellLocks };
      const drop = (list: string[]) => list.filter((x) => !pathsEqual(x, path, bases));
      return {
        videoWells,
        videoWellLocks,
        filmstripBagTail: [...drop(s.filmstripBagTail), path],
        contextExtraPaths: [...drop(s.contextExtraPaths), path],
      };
    });
  },

  toggleVideoWellLock(slot) {
    set((s) => {
      const nextOn = !s.videoWellLocks[slot];
      const path = (slot === "start" ? s.videoWells.start_frame : s.videoWells.last_frame).trim();
      if (!path && nextOn) return s;
      const bases = contextPathBases(s.folder, s.folder);
      const otherPath = (slot === "start" ? s.videoWells.last_frame : s.videoWells.start_frame).trim();
      const otherLocked = slot === "start" ? s.videoWellLocks.end : s.videoWellLocks.start;
      const otherKeepsPath = otherLocked && path && pathsEqual(path, otherPath, bases);
      let lockedFilmstripPaths = s.lockedFilmstripPaths;
      let contextExtraPaths = s.contextExtraPaths;
      if (path) {
        const inExplorer = s.explorerSelection.some((x) => pathsEqual(x, path, bases));
        const inExtras = s.contextExtraPaths.some((x) => pathsEqual(x, path, bases));
        const pinned = lockedFilmstripPaths.some((x) => pathsEqual(x, path, bases));
        if (nextOn && !pinned) lockedFilmstripPaths = [...lockedFilmstripPaths, path];
        if (nextOn && !inExplorer && !inExtras) contextExtraPaths = [...contextExtraPaths, path];
        if (!nextOn && !otherKeepsPath) {
          lockedFilmstripPaths = lockedFilmstripPaths.filter((x) => !pathsEqual(x, path, bases));
          if (!inExplorer) {
            contextExtraPaths = contextExtraPaths.filter((x) => !pathsEqual(x, path, bases));
          }
        }
      }
      return {
        videoWellLocks: { ...s.videoWellLocks, [slot]: nextOn },
        lockedFilmstripPaths,
        contextExtraPaths,
      };
    });
  },

  toggleFilmstripLock(path) {
    const p = String(path || "").trim();
    if (!p) return;
    set((s) => {
      const bases = contextPathBases(s.folder, s.folder);
      const locked = s.lockedFilmstripPaths.some((x) => pathsEqual(x, p, bases));
      if (locked) {
        const lockedFilmstripPaths = s.lockedFilmstripPaths.filter((x) => !pathsEqual(x, p, bases));
        const inExplorer = s.explorerSelection.some((x) => pathsEqual(x, p, bases));
        return {
          lockedFilmstripPaths,
          contextExtraPaths: inExplorer
            ? s.contextExtraPaths
            : s.contextExtraPaths.filter((x) => !pathsEqual(x, p, bases)),
        };
      }
      const inExplorer = s.explorerSelection.some((x) => pathsEqual(x, p, bases));
      const inExtras = s.contextExtraPaths.some((x) => pathsEqual(x, p, bases));
      return {
        lockedFilmstripPaths: [...s.lockedFilmstripPaths, p],
        contextExtraPaths: inExplorer || inExtras ? s.contextExtraPaths : [...s.contextExtraPaths, p],
      };
    });
  },

  setVideoWellDropTarget(target) {
    if (get().videoWellDropTarget === target) return;
    set({ videoWellDropTarget: target });
  },

  applyContextDrop(paths, clientX, clientY) {
    const target = hitVideoWellAt(clientX, clientY);
    if (!target || target === "bag") return;
    const incoming = paths.map((p) => String(p || "").trim()).filter(Boolean);
    if (!incoming.length) return;
    set((s) => {
      const bases = contextPathBases(s.folder, s.folder);
      const assigned = incoming[0] || "";
      return {
        videoWells: assignDropToWell(s.videoWells, target, incoming),
        filmstripBagTail: assigned
          ? s.filmstripBagTail.filter((x) => !pathsEqual(x, assigned, bases))
          : s.filmstripBagTail,
      };
    });
  },

  swapVideoWells() {
    set((s) => ({
      videoWells: {
        ...s.videoWells,
        start_frame: s.videoWells.last_frame,
        last_frame: s.videoWells.start_frame,
      },
      videoWellLocks: {
        start: s.videoWellLocks.end,
        end: s.videoWellLocks.start,
      },
    }));
  },

  patchVideoParams(patch) {
    const next = { ...get().videoParams, ...patch };
    saveVideoParams(next);
    set({ videoParams: next });
  },

  setVideoStyleKitOpen(open: boolean) {
    set({ videoStyleKitOpen: open });
  },

  setVideoStyleKits(list) {
    saveVideoStyleKits(list);
    set({ videoStyleKits: list });
  },

  setActiveVideoStyleKitId(id: string) {
    saveActiveVideoStyleKitId(id);
    set({ activeVideoStyleKitId: id });
  },

  applyVideoStyleKit(id: string) {
    if (get().activeVideoStyleKitId === id) {
      saveActiveVideoStyleKitId("");
      set({ activeVideoStyleKitId: "", videoStyleKitOpen: false });
      return;
    }
    const kit = get().videoStyleKits.find((k) => k.id === id);
    if (!kit) return;
    get().setWorkflowId("video");
    saveActiveVideoStyleKitId(kit.id);
    const refs = kit.refs.map((p) => p.trim()).filter(Boolean);
    set({
      activeVideoStyleKitId: kit.id,
      videoStyleKitOpen: false,
    });
    if (refs.length) postHost({ kind: "addContextPaths", paths: refs });
  },

  assignPathToFilmstripTarget(path: string, target?: FilmstripAddTarget) {
    const dest = target ?? get().filmstripAddTarget;
    const p = path.trim();
    if (!p) return;
    if (dest === "start" || dest === "end") {
      set((s) => {
        const bases = contextPathBases(s.folder, s.folder);
        return {
          videoWells: {
            ...s.videoWells,
            start_frame: dest === "start" ? p : s.videoWells.start_frame,
            last_frame: dest === "end" ? p : s.videoWells.last_frame,
          },
          filmstripBagTail: s.filmstripBagTail.filter((x) => !pathsEqual(x, p, bases)),
        };
      });
      return;
    }
    if (dest === "refs") {
      set((s) => {
        const kits = s.videoStyleKits.map((k) =>
          k.id === s.activeVideoStyleKitId && !k.refs.includes(p)
            ? { ...k, refs: [...k.refs, p] }
            : k,
        );
        if (kits !== s.videoStyleKits) saveVideoStyleKits(kits);
        return { videoStyleKits: kits };
      });
    }
  },

  appendContextExtraPaths(paths) {
    const incoming = paths.map((p) => String(p || "").trim()).filter(Boolean);
    if (!incoming.length) return;
    const s = get();
    const bases = contextPathBases(s.folder, s.folder);
    const merged = [...s.contextExtraPaths];
    for (const p of incoming) {
      if (s.explorerSelection.some((e) => pathsEqual(e, p, bases))) continue;
      if (merged.some((e) => pathsEqual(e, p, bases))) continue;
      merged.push(p);
    }
    if (merged.length === s.contextExtraPaths.length) return;
    if (s.filmstripMode === "off") {
      persistFilmstripMode("auto");
      set({ filmstripMode: "auto" });
    }
    get().setStatus({
      explorer_selection: s.explorerSelection,
      context_extra: merged,
    });
  },

  pickContextFiles() {
    const target = get().filmstripAddTarget;
    set({ pendingVideoWellAssign: target !== "bag" ? target : null });
    postHost({ kind: "pickContextPaths", mode: "files" });
  },

  pickContextFolders() {
    postHost({ kind: "pickContextPaths", mode: "folder" });
  },

  runCustomCommand(id: string) {
    const commandId = String(id || "").trim();
    if (!commandId) return;
    void callProviderRpc({ method: "commandRun", id: commandId }).then((res) => {
      if (!res.ok) console.warn("[pm-chat] commandRun failed", commandId, res.error || res);
      void get().refreshInjectCommands();
    });
  },

  async refreshInjectCommands() {
    if (!hasWebProviderHost()) {
      set({ injectCommands: [] });
      return;
    }
    try {
      const res = await callProviderRpc<{ injects?: ChatInjectCommandRow[] }>({
        method: "chatCommandsList",
      });
      if (!res.ok || !res.data) {
        set({ injectCommands: [] });
        return;
      }
      const rows = Array.isArray(res.data.injects) ? res.data.injects : [];
      set({
        injectCommands: rows.filter((row) => String(row?.id || "").trim()),
      });
    } catch (err) {
      console.warn("[pm-chat] chatCommandsList injects failed", err);
      set({ injectCommands: [] });
    }
  },

  async toggleInjectCommand(id: string) {
    const commandId = String(id || "").trim();
    if (!commandId) return;
    const res = await callProviderRpc({ method: "commandRun", id: commandId });
    if (!res.ok) console.warn("[pm-chat] inject toggle failed", commandId, res.error || res);
    await get().refreshInjectCommands();
  },

  setAgentJson(text: string | null) {
    console.log("[pm-chat:agentJson] setAgentJson called", { hasText: !!text, len: text?.length ?? 0 });
    set((s) => {
      if (!text) return { agentJsonText: null };
      const userIdx = findLastChatEntryIndex(s.entries, (entry) => entry.role === "user");
      if (userIdx < 0) return { agentJsonText: text };
      const entries = s.entries.map((entry, idx) =>
        idx === userIdx ? { ...entry, agentJsonText: text } : entry,
      );
      return { agentJsonText: text, entries };
    });
  },

  setRunFolder(folder: string) {
    if (!folder) return;
    const label = folder.replace(/\\/g, "/").replace(/\/$/, "").split("/").slice(-2).join("/");
    set((s) => ({
      entries: [
        ...s.entries,
        {
          id: s.nextId,
          role: "system" as const,
          text: `\u{1F4C2} ${label}`,
          folderHint: folder,
          ts: Date.now(),
        },
      ],
      nextId: s.nextId + 1,
    }));
  },

  appendText({ role, text, toolProvider, toolModel, durationMs, toolCallId, toolRunning }) {
    const r = (role || "assistant") as ChatEntryRole;
    const t0 = String(text || "").trim();
    const ts = Date.now();

    if (r === "error" && t0) {
      set((s) => {
        const last = s.entries[s.entries.length - 1];
        if (last?.role === "error" && last.text === t0) return s;
        return {
          entries: [
            ...s.entries,
            { id: s.nextId, role: "error" as const, text: t0, ts },
          ],
          nextId: s.nextId + 1,
        };
      });
      return;
    }

    if ((r === "tool" || r === "file") && t0) {
      const callId = String(toolCallId || "").trim();
      set((s) => {
        if (callId) {
          for (let i = s.entries.length - 1; i >= 0; i -= 1) {
            const e = s.entries[i];
            if (e.role === "user") break;
            if (e.toolCallId !== callId) continue;
            const entries = s.entries.map((row, idx) => {
              if (idx !== i) return row;
              const keepText = t0.length > (row.text || "").trim().length ? String(text || "") : row.text;
              const settledMs =
                durationMs != null && durationMs >= 0
                  ? durationMs
                  : toolRunning
                    ? row.durationMs
                    : row.durationMs ?? Math.max(0, Date.now() - row.ts);
              return {
                ...row,
                text: keepText,
                toolRunning: !!toolRunning,
                ...(settledMs != null && settledMs >= 0 ? { durationMs: settledMs } : {}),
              };
            });
            return { entries };
          }
        } else {
          for (let i = s.entries.length - 1; i >= 0; i -= 1) {
            const e = s.entries[i];
            if (e.role === "user") break;
            if (e.role === r && (e.text || "").trim() === t0) return s;
          }
        }
        return {
          entries: [
            ...s.entries,
            {
              id: s.nextId,
              role: r,
              text: String(text || ""),
              ts,
              ...(toolProvider ? { toolProvider } : {}),
              ...(toolModel ? { toolModel } : {}),
              ...(durationMs != null && durationMs >= 0 ? { durationMs } : {}),
              ...(callId ? { toolCallId: callId } : {}),
              ...(toolRunning ? { toolRunning: true } : {}),
            },
          ],
          nextId: s.nextId + 1,
        };
      });
      const speakLine = /^\s*speak\b\s*([\s\S]*)$/i.exec(t0);
      if (speakLine) {
        if (toolRunning) get().beginSpeak(speakLine[1] || "", "tool");
        else get().endSpeak();
      }
      return;
    }

    if (r === "image" && t0) {
      set((s) => {
        let userIdx = -1;
        for (let i = s.entries.length - 1; i >= 0; i -= 1) {
          if (s.entries[i].role === "user") {
            userIdx = i;
            break;
          }
        }
        if (userIdx >= 0) {
          const user = s.entries[userIdx];
          const prev = user.resultPaths ?? [];
          if (prev.some((p) => p.localeCompare(t0, undefined, { sensitivity: "base" }) === 0)) {
            return s;
          }
          const resultPaths = [...prev, t0];
          const entries = s.entries.map((e, i) => (i === userIdx ? { ...e, resultPaths } : e));
          return { entries };
        }
        return {
          entries: [...s.entries, { id: s.nextId, role: "image" as const, text: t0, ts }],
          nextId: s.nextId + 1,
        };
      });
      return;
    }

    set((s) => ({
      entries: [
        ...s.entries,
        {
          id: s.nextId,
          role: r,
          text: String(text || ""),
          ts,
          ...(toolProvider ? { toolProvider } : {}),
          ...(toolModel ? { toolModel } : {}),
          ...(durationMs != null && durationMs >= 0 ? { durationMs } : {}),
        },
      ],
      nextId: s.nextId + 1,
    }));
  },

  appendAssistantDelta(o) {
    set((s) => {
      const patch = applyAgentStreamDelta(s, o);
      return patch ?? s;
    });
  },

  completeAssistantText(o) {
    set((s) => {
      const patch = applyAgentStreamComplete(s, o);
      return patch ?? s;
    });
  },

  resetAssistantStream(o) {
    set((s) => {
      const patch = applyAgentStreamReset(s, o);
      return patch ?? s;
    });
  },

  appendThinking(o) {
    const runId = String(o.runId || "").trim();
    const chatSessionId = String(o.chatSessionId || "").trim();
    const text = String(o.text || "").trim();
    if (!runId || !chatSessionId || !text) return;
    set((s) => {
      if (chatSessionId !== s.activeSessionId) return s;
      const idx = findLastChatEntryIndex(
        s.entries,
        (e) => e.role === "thinking" && e.agentRunId === runId,
      );
      if (idx >= 0) {
        const prev = s.entries[idx]!;
        const blocks = [...(prev.thinkingBlocks ?? (prev.text ? [prev.text] : [])), text];
        const entries = s.entries.map((e, i) =>
          i === idx
            ? { ...e, text: blocks[blocks.length - 1]!, thinkingBlocks: blocks }
            : e,
        );
        return { entries };
      }
      return {
        entries: [
          ...s.entries,
          {
            id: s.nextId,
            role: "thinking" as const,
            text,
            thinkingBlocks: [text],
            agentRunId: runId,
            ts: Date.now(),
          },
        ],
        nextId: s.nextId + 1,
      };
    });
  },

  appendUi(ui: GenerativeUI) {
    if (!PM_A2UI_ENABLED || !ui || ui.format !== "a2ui") return;
    set((s) => {
      const idx = ui.surfaceId
        ? findLastChatEntryIndex(s.entries, (e) => e.role === "ui" && e.ui?.surfaceId === ui.surfaceId)
        : -1;
      if (idx >= 0) {
        const prev = s.entries[idx]!;
        const mergedMessages = [...(prev.ui?.messages ?? []), ...(ui.messages ?? [])];
        const entries = s.entries.map((e, i) =>
          i === idx
            ? {
                ...e,
                text: ui.fallback || e.text,
                ui: { ...prev.ui, ...ui, messages: mergedMessages },
              }
            : e,
        );
        return { entries };
      }
      return {
        entries: [
          ...s.entries,
          {
            id: s.nextId,
            role: "ui" as const,
            text: ui.fallback || "",
            ui,
            ts: Date.now(),
          },
        ],
        nextId: s.nextId + 1,
      };
    });
  },

  startRun(runId: string, command: string) {
    set((s) => {
      const idx = findLastChatEntryIndex(s.entries,
        (e) => e.role === "shell" && e.runId === runId,
      );
      if (idx >= 0) {
        const entries = s.entries.map((e, i) =>
          i === idx ? { ...e, runCommand: command, runActive: true } : e,
        );
        return { entries };
      }
      return {
        entries: [
          ...s.entries,
          {
            id: s.nextId,
            role: "shell" as const,
            text: "",
            runId,
            runCommand: command,
            runActive: true,
            shellOutput: { stdout: "", stderr: "" },
            ts: Date.now(),
          },
        ],
        nextId: s.nextId + 1,
      };
    });
  },

  appendRunChunk(runId: string, chunk: string, stream: "stdout" | "stderr") {
    set((s) => {
      const idx = findLastChatEntryIndex(s.entries,
        (e) => e.role === "shell" && e.runId === runId,
      );
      if (idx < 0) {
        const out = { stdout: "", stderr: "" };
        out[stream] = chunk;
        return {
          entries: [
            ...s.entries,
            {
              id: s.nextId,
              role: "shell" as const,
              text: "",
              runId,
              shellOutput: out,
              ts: Date.now(),
            },
          ],
          nextId: s.nextId + 1,
        };
      }
      const entry = s.entries[idx]!;
      const prev = entry.shellOutput ?? { stdout: "", stderr: "" };
      const progressLine = /^\s*[\d.]+ (?:B|KB|MB|GB)(?: \/ [\d.]+ (?:B|KB|MB|GB))?\s*$/;
      const incoming = stream === "stdout" && progressLine.test(chunk.trim());
      const prior = (prev.stdout || "").trim();
      const replaceProgress = incoming && (prior.length === 0 || progressLine.test(prior));
      const next = {
        ...prev,
        [stream]: replaceProgress ? (chunk.endsWith("\n") ? chunk : `${chunk}\n`) : prev[stream] + chunk,
      };
      const entries = s.entries.map((e, i) =>
        i === idx ? { ...e, shellOutput: next } : e,
      );
      return { entries };
    });
  },

  finishRun(runId: string, exitCode: number, durationMs: number) {
    set((s) => {
      const idx = findLastChatEntryIndex(s.entries,
        (e) => e.role === "shell" && e.runId === runId,
      );
      if (idx < 0) return {};
      const entries = s.entries.map((e, i) =>
        i === idx ? { ...e, runActive: false, runExitCode: exitCode, runDurationMs: durationMs } : e,
      );
      return { entries };
    });
  },

  setTurnLlmUsage(raw) {
    const llmUsage = normalizeTurnLlmUsage(raw);
    if (!llmUsage) return;
    set((s) => {
      let lastUser = -1;
      for (let i = s.entries.length - 1; i >= 0; i -= 1) {
        if (s.entries[i].role === "user") {
          lastUser = i;
          break;
        }
      }
      if (lastUser < 0) return s;
      let lastAsst = -1;
      for (let i = s.entries.length - 1; i > lastUser; i -= 1) {
        if (s.entries[i].role === "assistant") {
          lastAsst = i;
          break;
        }
      }
      const entries = s.entries.map((e, idx) =>
        idx === lastUser || idx === lastAsst ? { ...e, llmUsage } : e,
      );
      return { entries };
    });
  },

  appendUser(text: string) {
    const ts = Date.now();
    set((s) => ({
      entries: [...s.entries, { id: s.nextId, role: "user" as const, text: String(text || ""), ts }],
      nextId: s.nextId + 1,
    }));
  },

  appendConsent(payload) {
    console.log("[consent-bridge] store.appendConsent", {
      reqId: payload.reqId,
      tool: payload.tool,
      action: payload.action,
      risk: payload.risk,
      entryCountBefore: get().entries.length,
    });
    const ts = Date.now();
    set((s) => ({
      entries: [
        ...s.entries,
        {
          id: s.nextId,
          role: "consent" as const,
          ts,
          consentReqId: payload.reqId,
          consentPayload: payload,
          consentAnswered: false,
        },
      ],
      nextId: s.nextId + 1,
    }));
    console.log("[consent-bridge] store.appendConsent done", {
      reqId: payload.reqId,
      entryCountAfter: get().entries.length,
      consentEntries: get().entries.filter((e) => e.role === "consent").length,
    });
  },

  updateConsentReview(reqId, review) {
    console.log("[consent-bridge] store.updateConsentReview", { reqId, hasReview: Boolean(review) });
    set((s) => {
      const entries = s.entries.map((e) => {
        if (e.role !== "consent" || e.consentReqId !== reqId || !e.consentPayload) return e;
        return {
          ...e,
          consentPayload: {
            ...e.consentPayload,
            aiReview: review,
          },
        };
      });
      return { entries };
    });
  },

  submitConsent(reply) {
    console.log("[consent-bridge] store.submitConsent", {
      reqId: reply.reqId,
      decision: reply.decision,
      lifetime: reply.lifetime,
      hasWebview: hasWebProviderHost(),
    });
    set((s) => {
      const entries = s.entries.map((e) => {
        if (e.role !== "consent" || e.consentReqId !== reply.reqId || e.consentAnswered) return e;
        return { ...e, consentAnswered: true, consentDecision: reply.decision };
      });
      return { entries };
    });
    postHost(reply);
  },

  dismissConsent(reqId) {
    console.log("[consent-bridge] store.dismissConsent", { reqId });
    set((s) => {
      const entries = s.entries.map((e) => {
        if (e.role !== "consent" || e.consentReqId !== reqId || e.consentAnswered) return e;
        return { ...e, consentAnswered: true, consentDecision: "deny" as const };
      });
      return { entries };
    });
  },

  appendAsk(payload) {
    const ts = Date.now();
    set((s) => ({
      entries: [
        ...s.entries,
        {
          id: s.nextId,
          role: "ask" as const,
          text: payload.question, // copied so existing markdown/copy paths keep working
          ts,
          askReqId: payload.reqId,
          askKind: payload.kind,
          askQuestion: payload.question,
          askOptions: payload.options ?? [],
          askPlaceholder: payload.placeholder ?? "",
          askMultiline: payload.multiline === true,
          askDefaultText: payload.defaultText,
          askDefaultIndex: payload.defaultIndex,
          askDefaultIndices: payload.defaultIndices,
          askDefaultBool: payload.defaultBool,
          askAnswered: false,
        },
      ],
      nextId: s.nextId + 1,
    }));
  },

  submitAsk(reqId, payload) {
    const reply: Record<string, unknown> = { kind: "askUserReply", reqId, stoppedBy: payload.stoppedBy };

    set((s) => {
      const entries = s.entries.map((e) => {
        if (e.role !== "ask" || e.askReqId !== reqId || e.askAnswered) return e;
        const next: ChatEntry = { ...e, askAnswered: true, askStoppedBy: payload.stoppedBy };
        if (payload.stoppedBy === "submitted" || payload.stoppedBy === "default") {
          // Type-narrow on `kind` from the entry, not the payload, so a buggy caller
          // that passes the wrong field set just falls back to the entry's recorded values.
          if (e.askKind === "text" && typeof payload.text === "string") {
            next.askAnswerText = payload.text;
            reply.text = payload.text;
          } else if (e.askKind === "choice" && typeof payload.index === "number") {
            next.askAnswerIndex = payload.index;
            reply.index = payload.index;
          } else if (e.askKind === "multi_choice" && Array.isArray(payload.indices)) {
            next.askAnswerIndices = payload.indices.slice();
            reply.indices = payload.indices.slice();
          } else if (e.askKind === "confirm" && typeof payload.bool === "boolean") {
            next.askAnswerBool = payload.bool;
            reply.bool = payload.bool;
          }
        } else if (payload.stoppedBy === "error" && payload.error) {
          reply.error = payload.error;
        }
        return next;
      });
      return { entries };
    });

    postHost(reply);
  },

  dismissAsk(reqId, stoppedBy = "cancelled") {
    set((s) => {
      const entries = s.entries.map((e) => {
        if (e.role !== "ask" || e.askReqId !== reqId || e.askAnswered) return e;
        return { ...e, askAnswered: true, askStoppedBy: stoppedBy };
      });
      return { entries };
    });
  },

  setStatus({
    selection,
    explorer_selection,
    context_extra,
    folder,
    selection_bytes,
    selectionBytes,
    workspace: workspacePath,
    saved_chat_planner_enabled,
    features,
    viewed_path,
    restore_paths,
    typeahead_presets,
    folder_bookmarks,
  }) {
    const leafList = (paths: unknown, n = 4): string => {
      if (!Array.isArray(paths)) return "(absent)";
      const leaves = paths
        .filter((p): p is string => typeof p === "string" && p.length > 0)
        .map((p) => {
          const t = p.replace(/[/\\]+$/, "");
          const i = Math.max(t.lastIndexOf("\\"), t.lastIndexOf("/"));
          return i >= 0 ? t.slice(i + 1) : t;
        });
      const shown = leaves.slice(0, n).join(", ");
      return `${leaves.length}:[${shown}${leaves.length > n ? ", ..." : ""}]`;
    };
    const statusMsg =
      `[chat-ctx] setStatus explorer=${leafList(explorer_selection)}` +
      ` extra=${leafList(context_extra)}` +
      ` merged=${leafList(selection)}` +
      ` viewed=${typeof viewed_path === "string" && viewed_path ? viewed_path.replace(/^.*[/\\]/, "") : "-"}` +
      ` folder=${typeof folder === "string" && folder ? folder.replace(/^.*[/\\]/, "") : "(keep)"}` +
      ` restore=${leafList(restore_paths)}` +
      ` presets=${Array.isArray(typeahead_presets) ? typeahead_presets.length : "absent"}`;
    console.log(statusMsg);
    postHost({ kind: "hostLog", msg: statusMsg });
    set((s) => {
      const nextEmbed =
        features && typeof features === "object"
          ? mergeEmbedFeatures(s.embedFeatures, features)
          : null;
      if (nextEmbed && !nextEmbed.pastSessions && s.pastSessionsOpen) {
        try {
          localStorage.setItem(LS_PAST_SESSIONS_OPEN, "0");
        } catch {
          /* */
        }
      }
      const rawBytes = selection_bytes ?? selectionBytes;
      let selectionTotalBytes = s.selectionTotalBytes;
      if (typeof rawBytes === "number" && Number.isFinite(rawBytes) && rawBytes >= 0) {
        selectionTotalBytes = Math.min(Math.floor(rawBytes), Number.MAX_SAFE_INTEGER);
      } else if (selection !== undefined) {
        selectionTotalBytes = 0;
      }
      const pathBases = contextPathBases(
        typeof folder === "string" ? folder : undefined,
        s.folder,
      );
      const mergedRaw = Array.isArray(selection) ? selection : s.selection;
      const merged = resolveContextPathList(
        mergePinnedLaunchSrcPaths(mergedRaw, pathBases),
        pathBases,
      );
      const legacyMergedOnly =
        explorer_selection === undefined &&
        context_extra === undefined &&
        selection !== undefined;
      let explorerSelection = s.explorerSelection;
      let contextExtraPaths = s.contextExtraPaths;
      if (legacyMergedOnly) {
        explorerSelection = merged;
        contextExtraPaths = [];
      } else {
        if (Array.isArray(explorer_selection)) {
          const hostSel = resolveContextPathList(explorer_selection, pathBases);
          // `--src` pins only survive an empty host wipe. A real pick is the source of truth.
          explorerSelection = hostSel.length
            ? hostSel
            : resolveContextPathList(mergePinnedLaunchSrcPaths(hostSel, pathBases), pathBases);
        } else if (hasPinnedLaunchSrcPaths()) {
          explorerSelection = resolveContextPathList(
            mergePinnedLaunchSrcPaths(explorerSelection, pathBases),
            pathBases,
          );
        } else if (explorerSelection.length) {
          explorerSelection = resolveContextPathList(explorerSelection, pathBases);
        }
        if (Array.isArray(context_extra)) {
          contextExtraPaths = resolveContextPathList(context_extra, pathBases).filter(
            (p) => !explorerSelection.some((e) => pathsEqual(e, p, pathBases)),
          );
        }
      }
      const restoreList = Array.isArray(restore_paths)
        ? resolveContextPathList(restore_paths, pathBases)
        : [];
      for (const p of restoreList) unmarkContextPathRemoved(p);
      let dismissedContextPaths = restoreList.length
        ? s.dismissedContextPaths.filter(
            (d) => !restoreList.some((p) => pathsEqual(d, p, pathBases)),
          )
        : s.dismissedContextPaths;
      const stillDismissed = (p: string) =>
        dismissedContextPaths.some((d) => pathsEqual(d, p, pathBases)) || isContextPathRemoved(p);
      explorerSelection = explorerSelection.filter((p) => !stillDismissed(p));
      contextExtraPaths = contextExtraPaths.filter((p) => !stillDismissed(p));
      let pendingVideoWellAssign = s.pendingVideoWellAssign;
      let videoWells = s.videoWells;
      let filmstripBagTail = s.filmstripBagTail.filter((p) => !stillDismissed(p));
      if (pendingVideoWellAssign && contextExtraPaths.length > s.contextExtraPaths.length) {
        const prev = new Set(s.contextExtraPaths.map((p) => pathKey(p, pathBases)));
        const added = contextExtraPaths.filter((p) => !prev.has(pathKey(p, pathBases)));
        const first = added[0] || "";
        if (first && pendingVideoWellAssign === "start") {
          videoWells = { ...videoWells, start_frame: first };
          filmstripBagTail = filmstripBagTail.filter((p) => !pathsEqual(p, first, pathBases));
        } else if (first && pendingVideoWellAssign === "end") {
          videoWells = { ...videoWells, last_frame: first };
          filmstripBagTail = filmstripBagTail.filter((p) => !pathsEqual(p, first, pathBases));
        }
        pendingVideoWellAssign = null;
      }
      if (s.workflowId === "video") {
        const prevKeys = s.explorerSelection.map((p) => pathKey(p, pathBases)).filter(Boolean).sort().join("\0");
        const nextKeys = explorerSelection.map((p) => pathKey(p, pathBases)).filter(Boolean).sort().join("\0");
        videoWells =
          prevKeys !== nextKeys
            ? syncWellsFromSelection(videoWells, s.videoWellLocks, explorerSelection, filmstripBagTail)
            : autofillEmptyWells(videoWells, explorerSelection, filmstripBagTail);
      }
      contextExtraPaths = retainLockedFilmstripExtras(
        contextExtraPaths,
        explorerSelection,
        [...s.lockedFilmstripPaths, ...filmstripBagTail],
        pathBases,
      );
      for (const p of filmstripBagTail) {
        contextExtraPaths = [...contextExtraPaths.filter((x) => !pathsEqual(x, p, pathBases)), p];
      }
      const mergedKept = merged.filter((p) => !stillDismissed(p));
      const nextFolder = typeof folder === "string" ? folder : s.folder;
      if (typeof folder === "string" && folder !== s.folder) {
        console.log("[chat-store] folder updated:", JSON.stringify(folder));
      }

      // Seed MRU from incoming file paths (selection + context_extra + viewer open).
      // A "file" is any path that does not end with a path separator.
      const isFilePath = (p: string) =>
        p.trim().length > 0 &&
        !containsUnresolvedPathVariable(p) &&
        !/[/\\]$/.test(p.trim());
      const incomingFiles: string[] = [
        ...(typeof viewed_path === "string" && isFilePath(viewed_path) ? [viewed_path] : []),
        ...(Array.isArray(selection) ? selection : []),
        ...(Array.isArray(context_extra) ? context_extra : []),
      ].filter(isFilePath);
      let nextRecentFiles = s.recentFiles;
      if (incomingFiles.length > 0) {
        // Prepend new paths, deduplicate (canonical path key), cap at 12.
        const seen = new Set<string>();
        const merged2: string[] = [];
        for (const p of [...incomingFiles, ...s.recentFiles]) {
          const key = pathKey(p);
          if (!key || seen.has(key)) continue;
          seen.add(key);
          merged2.push(p);
          if (merged2.length >= 12) break;
        }
        nextRecentFiles = merged2;
      }

      // Prefer the new typeahead_presets; fall back to legacy folder_bookmarks
      // (older host builds) by synthesising folder presets from the path list.
      let nextPresets = s.typeaheadPresets;
      if (Array.isArray(typeahead_presets)) {
        nextPresets = typeahead_presets.filter(
          (p): p is TypeaheadPreset =>
            !!p && typeof p.kind === "string" && typeof p.id === "string",
        );
        console.log("[chat-store] typeahead_presets received:", nextPresets.length,
          "folder:", nextPresets.filter((p) => p.kind === "folder").length);
      } else if (Array.isArray(folder_bookmarks)) {
        // Legacy shim: promote bare paths to folder presets so older C++ builds still work.
        nextPresets = folder_bookmarks
          .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
          .map((p) => {
            const norm = p.trim().replace(/\//g, "\\").replace(/[\\]+$/, "");
            const idLc = norm.toLowerCase();
            const label = (() => {
              const sep1 = norm.lastIndexOf("\\");
              if (sep1 < 0) return norm;
              const seg1 = norm.slice(sep1 + 1);
              const parent = norm.slice(0, sep1);
              const sep2 = parent.lastIndexOf("\\");
              const seg2 = sep2 >= 0 ? parent.slice(sep2 + 1) : parent;
              return seg2 && seg2.length > 3 ? `${seg2}\\${seg1}` : seg1;
            })();
            return { kind: "folder" as const, id: `bookmark:${idLc}`, label, path: norm };
          });
      }

      return {
        selection: mergedKept,
        explorerSelection,
        contextExtraPaths,
        dismissedContextPaths,
        folder: nextFolder,
        selectionTotalBytes,
        workspace: typeof workspacePath === "string" ? workspacePath : s.workspace,
        plannerEnabled: typeof saved_chat_planner_enabled === "boolean" ? saved_chat_planner_enabled : s.plannerEnabled,
        recentFiles: nextRecentFiles,
        typeaheadPresets: nextPresets,
        pendingVideoWellAssign,
        videoWells,
        filmstripBagTail,
        ...(nextEmbed
          ? {
              embedFeatures: nextEmbed,
              ...(!nextEmbed.pastSessions ? { pastSessionsOpen: false } : {}),
            }
          : {}),
      };
    });
    // --send: fire once when the first setStatus arrives (context + draft are ready).
    if (shouldAutoSendOnStatus() && get().inputDraft.trim()) {
      _autoSendConsumed = true;
      get().send();
    }
  },

  removeSelectionPath(path: string) {
    const p = String(path || "").trim();
    if (!p) return;
    const bases = contextPathBases(get().folder, get().folder);
    const resolved = resolveToAbsolutePath(p, ...bases);
    markContextPathRemoved(resolved);
    unpinLaunchSrcPath(resolved, bases);
    set((s) => {
      const rmBases = contextPathBases(s.folder, s.folder);
      const already = s.dismissedContextPaths.some((x) => pathsEqual(x, resolved, rmBases));
      return {
        selection: s.selection.filter((x) => !pathsEqual(x, resolved, rmBases)),
        explorerSelection: s.explorerSelection.filter((x) => !pathsEqual(x, resolved, rmBases)),
        contextExtraPaths: s.contextExtraPaths.filter((x) => !pathsEqual(x, resolved, rmBases)),
        lockedFilmstripPaths: s.lockedFilmstripPaths.filter((x) => !pathsEqual(x, resolved, rmBases)),
        filmstripBagTail: s.filmstripBagTail.filter((x) => !pathsEqual(x, resolved, rmBases)),
        dismissedContextPaths: already
          ? s.dismissedContextPaths
          : [...s.dismissedContextPaths, resolved],
        selectionTotalBytes: 0,
        videoWells: {
          start_frame: pathsEqual(s.videoWells.start_frame, resolved, rmBases)
            ? ""
            : s.videoWells.start_frame,
          last_frame: pathsEqual(s.videoWells.last_frame, resolved, rmBases)
            ? ""
            : s.videoWells.last_frame,
          references: s.videoWells.references.filter((x) => !pathsEqual(x, resolved, rmBases)),
        },
      };
    });
    if (hasWebProviderHost()) {
      postHost({ kind: "removeContextPaths", paths: [resolved] });
    }
  },

  setBusy(busy: boolean) {
    const wasBusy = get().busy;
    set({ busy: !!busy });
    // After each completed turn, refresh the credit balance via the RPC channel.
    if (wasBusy && !busy) {
      if (get().speakOrigin === "tool") get().endSpeak();
      void get().refreshCredit();
    }
  },

  agentStarted(agent: ActiveAgent) {
    const id = String(agent?.id || "").trim();
    if (!id) return;
    const now = Date.now();
    set((s) => {
      const nextAgent: ActiveAgent = {
        ...agent,
        id,
        name: String(agent.name || id),
        status: "running",
        startedAt: agent.startedAt ?? now,
        updatedAt: now,
        chatSessionId:
          typeof agent.chatSessionId === "string" && agent.chatSessionId.trim()
            ? agent.chatSessionId.trim()
            : undefined,
      };
      const idx = s.activeAgents.findIndex((a) => a.id === id);
      const activeAgents =
        idx >= 0
          ? s.activeAgents.map((a, i) => (i === idx ? { ...a, ...nextAgent } : a))
          : [...s.activeAgents, nextAgent];
      return { activeAgents, busy: true };
    });
  },

  agentDone(id: string, ok = true, error = "") {
    const wasBusy = get().busy;
    const agentId = String(id || "").trim();
    if (!agentId) return;
    const errText = ok ? "" : String(error || "Agent failed").trim();
    set((s) => {
      const activeAgents = s.activeAgents.map((a) =>
        a.id === agentId
          ? {
              ...a,
              status: ok ? "done" as const : "error" as const,
              error: ok ? undefined : errText,
              updatedAt: Date.now(),
            }
          : a,
      );
      const agentLiveRunsBySession = pruneLiveRunsForRunId(s.agentLiveRunsBySession, agentId);
      return {
        activeAgents,
        busy: activeAgents.some((a) => a.status === "running"),
        agentLiveRunsBySession,
      };
    });
    if (isChromeChatHost() && wasBusy && !get().busy) void get().refreshCredit();
  },

  setLocale(code: string) {
    setUiLocale(code);
    set((s) => ({ locale: code, i18nRev: s.i18nRev + 1 }));
  },

  clear() {
    set({ entries: [] });
  },

  setFontExtraPt(extraPt: number) {
    const stored = Math.max(0, Math.min(8, Number(extraPt) || 0));
    const applied = stored - 2;
    const px = 14 + applied;
    document.documentElement.style.setProperty("--pm-font-extra-pt", String(applied));
    document.documentElement.style.setProperty("--pm-font-size", `${px}px`);
  },

  applyHostPersistence(doc: unknown) {
    if (!doc || typeof doc !== "object") return;
    const d = doc as Record<string, unknown>;
    withSuppressChatWebHostPost(() => {
      const hostActiveSessionId = typeof d.active_session_id === "string" ? d.active_session_id.trim() : "";
      set({ hostPersistenceReady: true, hostActiveSessionId });
      if (Array.isArray(d.prompt_history)) {
        const p = d.prompt_history.filter((x): x is string => typeof x === "string");
        if (p.length) {
          const list = p.slice(0, MAX_PROMPT_HISTORY);
          set({ promptHistory: list, historyIndex: -1 });
          try {
            localStorage.setItem(LS_PROMPT_HISTORY, JSON.stringify(list));
          } catch {
            /* */
          }
        }
      }
      if (Array.isArray(d.quick_actions) && d.quick_actions.length > 0) {
        const out = d.quick_actions.map(normalizeQuickAction).filter(Boolean) as QuickAction[];
        if (out.length) {
          set({ quickActions: out });
          try {
            localStorage.setItem(LS_QUICK_ACTIONS, JSON.stringify(out));
          } catch {
            /* */
          }
        }
      }
      if (Array.isArray(d.resize_presets)) {
        const rp = resizePresetsFromUnknownDoc({ resize_presets: d.resize_presets });
        set({ resizePresets: rp });
        try {
          writeResizePresetsLocal(rp);
        } catch {
          /* */
        }
      }
      if (Array.isArray(d.design_presets)) {
        const dp = designPresetsFromUnknownDoc({ design_presets: d.design_presets });
        set({ designPresets: dp });
        try {
          writeDesignPresetsLocal(dp);
        } catch {
          /* */
        }
      }
      if (typeof d.selected_chat_preset_id === "string" && !chatPresetBootstrapped) {
        // Before the preset list is fetched, follow the marked default already in
        // the chrome cache. A stored last-used id must not override that default.
        const incoming = String(d.selected_chat_preset_id);
        const preferred = defaultChatPresetId(get().chatPresets);
        const next = preferred || incoming;
        withSuppressChatWebHostPost(() => {
          set({ selectedChatPresetId: next });
        });
        if (isChromeChatHost() && get().chatPresets.length)
          writeChromePresetCache(get().chatPresets, next);
      }
      set({ historyIndex: -1 });
    });
  },

  openGeneratedPath(path: string) {
    if (hasWebProviderHost()) {
      postHost({ kind: "openPathDefault", path });
    } else {
      const u = rewriteLocalPath(path);
      try {
        window.open(u, "_blank", "noopener");
      } catch {
        // eslint-disable-next-line no-console
        console.log("[pm-chat] open", path, u);
      }
    }
  },

  openPathInternal(path: string) {
    const trimmed = (path || "").trim();
    console.log("[pm-chat] openPathInternal", trimmed);
    if (!trimmed) return;
    if (hasWebProviderHost()) {
      postHost({ kind: "openPathInternal", path: trimmed });
    } else {
      const u = rewriteLocalPath(trimmed);
      try {
        window.open(u, "_blank", "noopener");
      } catch {
        // eslint-disable-next-line no-console
        console.log("[pm-chat] openPathInternal (no webview)", trimmed, u);
      }
    }
  },

  openContextPath(path: string, event: ContextPathActivateEvent, options?: ContextPathOpenOptions) {
    const s = get();
    activateContextPath(
      path,
      event,
      options ?? {},
      {
        openPathInternal: (p) => get().openPathInternal(p),
        openGeneratedPath: (p) => get().openGeneratedPath(p),
        openPathFullscreen: (p, paths, index) => postContextPathFullscreen(p, paths, index),
      },
      {
        selection: s.selection,
        transcriptImages: collectTranscriptImagePaths(s.entries),
      },
    );
  },

  openGeneratedPathFullscreen(path: string, constrainToMainFrame?: boolean) {
    const trimmed = (path || "").trim();
    if (!trimmed) return;
    const paths = collectTranscriptImagePaths(get().entries);
    let list = paths;
    let index = list.indexOf(trimmed);
    if (index < 0) {
      list = [...paths, trimmed];
      index = list.length - 1;
    }
    postContextPathFullscreen(trimmed, list, index, constrainToMainFrame);
  },

  openSelectionPathFullscreen(path: string, constrainToMainFrame?: boolean) {
    const trimmed = (path || "").trim();
    if (!trimmed) return;
    const sel = get().selection.map((p) => p.trim()).filter(Boolean);
    let list = sel;
    let index = list.findIndex((p) => p.localeCompare(trimmed, undefined, { sensitivity: "base" }) === 0);
    if (index < 0) {
      list = [...sel, trimmed];
      index = list.length - 1;
    }
    postContextPathFullscreen(trimmed, list, index, constrainToMainFrame);
  },

  selectPathInExplorer(path: string) {
    const trimmed = (path || "").trim();
    if (!trimmed) return;
    if (hasWebProviderHost()) {
      postHost({ kind: "selectPathInExplorer", path: trimmed });
    }
  },
}));

if (isChromeChatHost()) {
  queueMicrotask(() => {
    void usePmChatStore.getState().refreshChatPresets();
    void usePmChatStore.getState().refreshTypeaheadPresets();
  });
}
