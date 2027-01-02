import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject as ReactRefObject } from "react";
import { File as FileIcon, Sparkles } from "lucide-react";

import { ChatComposerEditor, type ChatComposerEditorHandle } from "@pm/shared/chat/ChatComposerEditor";
import { useLexicalChatComposer } from "@pm/shared/chat/useLexicalChatComposer";
import { collectEntityPath, type SearchCollectedEntity } from "@pm/shared/search/searchCollect";
import type { SearchExtraItem, SearchExtraItemsConfig } from "@pm/shared/search/searchExtraItems";
import type { SearchHit } from "@pm/shared/search/SearchResults";
import { SearchTypeaheadOverlay } from "@pm/shared/search/SearchTypeaheadOverlay";
import { SearchWidget } from "@pm/shared/search/SearchWidget";
import type { SearchIndexOptionsValue } from "@pm/shared/search/SearchIndexOptions";
import type { SearchIndexProgressState } from "@pm/shared/search/SearchIndexProgress";
import { collectDisplayRoots } from "@pm/shared/search/searchPathDisplay";
import { folderPathsFromPresets } from "@pm/shared/search/typeaheadPresets";

import { selectedTextPreview } from "@pm/shared/inspect/selectedTextPrompt";
import { clipboardHasImages, tryAddClipboardImagesToChatContext } from "./clipboardImages";
import { setLiveComposerPlainText } from "./composerDraftBridge";
import { acceptContextPathOpen } from "./contextPathOpen";
import { useContextFileDropZone } from "./fileDrop";
import { handleSystemBrowserLinkClick } from "@pm/shared/web/externalUrl";

import { clearChromeResume, getChromeHostLink, getChromeResuming, isChromeChatHost, isWebChatHost, noteChromeResume, readChromePageSelection, subscribeChromeHostLink } from "./chatHost";
import { callProviderRpc, hasWebProviderHost, postHost } from "./hostBridge";
import { t } from "./i18n.js";
import { computeFilmstripShown, usePmChatStore } from "./pmChatStore";
import { FilmstripAddButton } from "./SelectionFilmStrip";
import { useChatSearch } from "./useChatSearch";
import {
  buildAtMentionActionGroups,
  chatCommandsActionGroup,
  pickContextMode,
  recentActionGroup,
  runCustomCommandId,
} from "./chatTypeaheadActions";
import {
  composerSpeakStop,
  composerTakeSnapshot,
  composerToggleLive,
  composerToggleRealtime,
  composerToggleStt,
} from "./composerHostActions";
import {
  ChatLiveSourcePopup,
  readLiveEager,
  readLiveLastSource,
  readLiveStandby,
  type LiveSourceCard,
  type LiveSourceCatalog,
} from "./ChatLiveSourcePopup";
import { useChatAtCatalog } from "./useChatAtCatalog";
import {
  buildChatSearchScopesFromPresets,
} from "./chatTypeaheadScopes";
import { resolveToAbsolutePath } from "./pathUtils";
import { CommandTablerIcon } from "./CommandTablerIcon";
import { ChromePagePickerButton } from "./ChromePagePickerButton";
import { IconCamera, IconCameraOff, IconChevDown, IconChevUp, IconMic, IconMicOff, IconPhone, IconSend, IconSettings, IconStop, IconVideo } from "./svgIcons";

type ChatSkillRow = {
  name?: string;
  description?: string;
  source?: string;
  available?: boolean;
  active?: boolean;
  always?: boolean;
  pinned?: boolean;
  disabled?: boolean;
  path?: string;
};

function skillQualifiedName(skill: ChatSkillRow): string {
  const name = String(skill.name || "").trim();
  const source = String(skill.source || "workspace").trim() || "workspace";
  return `${source}:${name}`;
}

function skillsToExtraItems(skills: ChatSkillRow[]): SearchExtraItem[] {
  return skills
    .filter((s) => String(s.name || "").trim())
    .map((s) => {
      const name = String(s.name || "").trim();
      const source = String(s.source || "workspace");
      const desc = String(s.description || name);
      const flags: string[] = [];
      if (s.pinned) flags.push("pinned");
      if (s.always) flags.push("always");
      if (s.disabled) flags.push("disabled");
      if (s.available === false) flags.push("unavailable");
      const meta = flags.length ? ` · ${flags.join(", ")}` : "";
      return {
        id: `skill:${source}:${name}`,
        kind: "skill",
        label: name,
        description: `${desc}${meta}`,
        icon: Sparkles,
        iconColor: s.disabled || s.available === false ? "#94a3b8" : "#0d9488",
        payload: {
          name,
          source,
          path: s.path || "",
          qualified: skillQualifiedName(s),
        },
      };
    });
}

const COMPOSER_INPUT_HEIGHT_LS = "pmImageChat.composerInputMinPx";
const MIN_COMPOSER_INPUT_MAX_PX = 34;
const COMPOSER_INPUT_MAX_VIEWPORT_RATIO = 0.5;

const EMPTY_INDEX_OPTIONS: SearchIndexOptionsValue = {
  inputsText: "", content: "any", backend: "vector", indexPolicy: "same-dir",
  indexDirText: "", adapter: "", fingerprint: "cheap", model: "", threads: 4,
  gpuLayers: -1, metaPrompt: "", reindex: false,
};

const EMPTY_INDEX_PROGRESS: SearchIndexProgressState = {
  taskId: "", running: false, status: "", done: 0, total: 0,
  lastPath: "", lastFileStatus: "", error: "", events: [],
};

const TYPEAHEAD_PLACEMENT_OPTIONS = { gap: 8, maxHeight: 280, minHeight: 80, padding: 4 } as const;

function composerInputMaxPxLimit(): number {
  if (typeof window === "undefined") return 240;
  return Math.max(MIN_COMPOSER_INPUT_MAX_PX, Math.floor(window.innerHeight * COMPOSER_INPUT_MAX_VIEWPORT_RATIO));
}

function readStoredComposerInputMinPx(): number | null {
  try {
    const raw = localStorage.getItem(COMPOSER_INPUT_HEIGHT_LS);
    if (raw == null) return null;
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return null;
    return Math.min(composerInputMaxPxLimit(), Math.max(MIN_COMPOSER_INPUT_MAX_PX, n));
  } catch {
    return null;
  }
}

function formatRunElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const minutes = Math.floor(sec / 60);
  const rem = sec % 60;
  if (minutes < 60) return rem ? `${minutes}m ${rem}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMin = minutes % 60;
  return remMin ? `${hours}h ${remMin}m` : `${hours}h`;
}

function AgentRunningStrip() {
  const agents = usePmChatStore((s) => s.activeAgents);
  const postStopAgent = usePmChatStore((s) => s.postStopAgent);
  const running = agents.filter((a) => a.status === "running");
  const startedAt = running.reduce<number | null>((earliest, agent) => {
    const t0 = agent.startedAt;
    if (t0 == null || !Number.isFinite(t0)) return earliest;
    return earliest == null ? t0 : Math.min(earliest, t0);
  }, null);
  const fallbackStart = useRef(Date.now());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const elapsed = formatRunElapsed(now - (startedAt ?? fallbackStart.current));
  const instruction = [...running]
    .reverse()
    .map((agent) => String(agent.instruction || "").trim())
    .find(Boolean) || "";

  return (
    <div className="mx-1 mb-1 rounded border border-violet-300/60 bg-violet-50/60 px-2 py-1 mt-1 dark:border-violet-700/50 dark:bg-violet-900/20">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-violet-500" />
        <span className="min-w-0 flex-1 truncate text-[10px] font-medium uppercase tracking-wide text-violet-700 dark:text-violet-300">
          {t("agentRunning")}
          <span className="normal-case tracking-normal tabular-nums"> · {elapsed}</span>
        </span>
        <button
          type="button"
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-violet-800 hover:bg-violet-100 dark:text-violet-200 dark:hover:bg-violet-950/60"
          title={t("btnStop")}
          aria-label={t("btnStop")}
          onClick={() => {
            for (const agent of running)
              postStopAgent(agent.id);
          }}
        >
          <IconStop />
          <span className="text-[10px] font-semibold uppercase tracking-wide">{t("btnStop")}</span>
        </button>
      </div>
      {instruction ? (
        <p
          className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300"
          title={instruction}
        >
          {instruction}
        </p>
      ) : null}
    </div>
  );
}

function RealtimeLiveStrip() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const status = usePmChatStore((s) => s.realtimeStatus);
  const transcript = usePmChatStore((s) => s.realtimeTranscript);
  const text = usePmChatStore((s) => s.realtimeText);
  const error = usePmChatStore((s) => s.realtimeError);
  if (status !== "live" && status !== "connecting" && status !== "error") return null;
  const body = transcript || text;
  const label = status === "connecting"
    ? t("realtimeConnecting")
    : status === "error"
      ? t("realtimeErrorLabel", { message: error })
      : t("realtimeLive");
  return (
    <div className="mx-1 mb-1 rounded border border-emerald-300/60 bg-emerald-50/60 px-2 py-1 dark:border-emerald-700/50 dark:bg-emerald-900/20">
      <div className="flex items-center gap-1.5">
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${
            status === "live" ? "bg-emerald-500" : status === "error" ? "bg-red-500" : "bg-amber-500 animate-pulse"
          }`}
        />
        <span className="min-w-0 flex-1 text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
          {label}
        </span>
      </div>
      {body ? (
        <p className="mt-0.5 max-h-16 overflow-y-auto whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
          {body}
        </p>
      ) : null}
    </div>
  );
}

function LiveLiveStrip() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const status = usePmChatStore((s) => s.liveStatus);
  const source = usePmChatStore((s) => s.liveSource);
  const sourceLabel = usePmChatStore((s) => s.liveSourceLabel);
  const videoOn = usePmChatStore((s) => s.liveVideoOn);
  const micMuted = usePmChatStore((s) => s.liveMicMuted);
  const livePartial = usePmChatStore((s) => s.liveUserPartial || s.liveTranscript);
  const toggleLiveMic = usePmChatStore((s) => s.toggleLiveMic);
  const toggleLiveVideo = usePmChatStore((s) => s.toggleLiveVideo);
  if (status !== "live" && status !== "connecting") return null;
  const label = status === "connecting" ? t("realtimeConnecting") : t("realtimeLive");
  const after = (sourceLabel || source || t("liveShareVoiceOnly")).trim();
  const canControl = status === "live" || status === "connecting";
  return (
    <div className="mx-1 mt-1.5 mb-1 rounded border border-emerald-300/60 bg-emerald-50/60 px-2 dark:border-emerald-700/50 dark:bg-emerald-900/20">
      <div className="flex items-center gap-1.5">
        <span
          className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
            status === "live" ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
          }`}
        />
        <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
          {label}
        </span>
        {after ? (
          <span className="min-w-0 flex-1 truncate text-xs text-slate-600 dark:text-slate-300">{after}</span>
        ) : (
          <span className="min-w-0 flex-1" />
        )}
        {canControl ? (
          <>
            <button
              type="button"
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded ${
                micMuted
                  ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  : "text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
              }`}
              title={micMuted ? t("liveMicUnmute") : t("liveMicMute")}
              aria-label={micMuted ? t("liveMicUnmute") : t("liveMicMute")}
              aria-pressed={micMuted}
              onClick={() => toggleLiveMic()}
            >
              {micMuted ? <IconMicOff /> : <IconMic />}
            </button>
            {source ? (
              <button
                type="button"
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded ${
                  videoOn
                    ? "text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                    : "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                }`}
                title={videoOn ? t("liveVideoOff") : t("liveVideoOn")}
                aria-label={videoOn ? t("liveVideoOff") : t("liveVideoOn")}
                aria-pressed={!videoOn}
                onClick={() => toggleLiveVideo()}
              >
                {videoOn ? <IconVideo /> : <IconCameraOff />}
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      {livePartial ? (
        <p className="mt-0.5 max-h-16 overflow-y-auto whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
          {livePartial}
        </p>
      ) : null}
    </div>
  );
}

function SpeakingPill() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const ttsPlaying = usePmChatStore((s) => s.ttsPlaying);
  const ttsPaused = usePmChatStore((s) => s.ttsPaused);
  const speakLiveText = usePmChatStore((s) => s.speakLiveText);
  if (!ttsPlaying && !ttsPaused) return null;
  return (
    <div className="mx-1 mb-1 flex min-w-0 items-center gap-1.5 rounded border border-emerald-300/60 bg-emerald-50/60 px-2 py-1 dark:border-emerald-700/50 dark:bg-emerald-900/20">
      <span className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-500" />
      <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
        {t("realtimeLive")}
      </span>
      {speakLiveText ? (
        <span className="min-w-0 flex-1 truncate text-xs text-slate-600 dark:text-slate-300">{speakLiveText}</span>
      ) : (
        <span className="min-w-0 flex-1" />
      )}
      <button
        type="button"
        className="inline-flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
        title={t("btnSpeakStop")}
        aria-label={t("btnSpeakStop")}
        onClick={() => composerSpeakStop()}
      >
        <IconStop />
        <span className="text-[10px] font-semibold uppercase tracking-wide">{t("btnStop")}</span>
      </button>
    </div>
  );
}

function SelectedTextPill() {
  const selection = usePmChatStore((s) => s.textSelection);
  const dismiss = usePmChatStore((s) => s.dismissTextSelection);
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  if (!selection?.text) return null;
  void i18nRev;
  const preview = selectedTextPreview(selection.text);
  return (
    <div className="mx-2 mt-1.5 flex min-w-0 items-center gap-1.5" title={selection.source || selection.text}>
      <span className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-800 dark:bg-violet-950 dark:text-violet-200">
        {t("selectedTextPill")}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-slate-600 dark:text-slate-300">{preview}</span>
      <button
        type="button"
        className="pm-icon-btn shrink-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        title={t("selectedTextClear")}
        aria-label={t("selectedTextClear")}
        onClick={() => dismiss()}
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

export function ChatComposerDock({ panelBoundaryRef }: { panelBoundaryRef?: RefObject<HTMLElement | null> } = {}) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  const inputDraft = usePmChatStore((s) => s.inputDraft);
  useEffect(() => {
    if (!isChromeChatHost()) return;
    let stop = false;
    const tick = () => {
      if (stop || document.hidden) return;
      void readChromePageSelection().then((page) => {
        if (stop) return;
        usePmChatStore.getState().notePageSelection(page);
      });
    };
    tick();
    const id = window.setInterval(tick, 800);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);
  const setInputDraft = usePmChatStore((s) => s.setInputDraft);
  const busy = usePmChatStore((s) => s.busy);
  const filmstripClosed = usePmChatStore((s) => !computeFilmstripShown(s));
  const filmstripEnabled = usePmChatStore((s) => s.embedFeatures.filmstrip);
  const realtimeVoiceEnabled = usePmChatStore((s) => s.embedFeatures.realtimeVoice);
  const gptLiveEnabled = usePmChatStore((s) => s.embedFeatures.gptLive);
  const voiceInputEnabled = usePmChatStore((s) => s.embedFeatures.voiceInput);
  const webcamCaptureEnabled = usePmChatStore((s) => s.embedFeatures.webcamCapture);
  const postStop = usePmChatStore((s) => s.postStop);
  const agentRunning = usePmChatStore((s) => s.activeAgents.some((a) => a.status === "running"));
  const runActive = busy || agentRunning;
  const chromeLink = useSyncExternalStore(subscribeChromeHostLink, getChromeHostLink, () => "disconnected" as const);
  const chromeResuming = useSyncExternalStore(subscribeChromeHostLink, getChromeResuming, () => false);
  const promptHistory = usePmChatStore((s) => s.promptHistory);
  const historyIndex = usePmChatStore((s) => s.historyIndex);
  const navigateHistory = usePmChatStore((s) => s.navigateHistory);
  const sttRecording = usePmChatStore((s) => s.sttRecording);
  const sttPartial = usePmChatStore((s) => s.sttPartial);
  const sttLevel = usePmChatStore((s) => s.sttLevel);
  const micBusy = usePmChatStore((s) => s.micBusy);
  const realtimePttHeld = usePmChatStore((s) => s.realtimePttHeld);
  const realtimePttLatched = usePmChatStore((s) => s.realtimePttLatched);
  const ttsPlaying = usePmChatStore((s) => s.ttsPlaying);
  const ttsPaused = usePmChatStore((s) => s.ttsPaused);
  const videoSnapBusy = usePmChatStore((s) => s.videoSnapBusy);
  const realtimeStatus = usePmChatStore((s) => s.realtimeStatus);
  const liveStatus = usePmChatStore((s) => s.liveStatus);
  const livePickerOpen = usePmChatStore((s) => s.livePickerOpen);
  const closeLivePicker = usePmChatStore((s) => s.closeLivePicker);
  const startLive = usePmChatStore((s) => s.startLive);
  const realtimeActive = realtimeStatus === "live" || realtimeStatus === "connecting";
  const [liveCatalog, setLiveCatalog] = useState<LiveSourceCatalog>({ cameras: [], screens: [], windows: [], tabs: [] });
  const [livePreviews, setLivePreviews] = useState<Record<string, string>>({});
  const [liveEager, setLiveEager] = useState(readLiveEager);
  const [liveStandby, setLiveStandby] = useState(readLiveStandby);
  const [livePicking, setLivePicking] = useState(false);
  const [liveCustom, setLiveCustom] = useState<LiveSourceCard | null>(null);
  const [livePickSource, setLivePickSource] = useState("");
  const liveLastSource = livePickSource || readLiveLastSource();

  useEffect(() => {
    const onSources = (event: Event) => {
      const detail = (event as CustomEvent).detail as Partial<LiveSourceCatalog> | undefined;
      setLiveCatalog({
        cameras: Array.isArray(detail?.cameras) ? detail.cameras : [],
        screens: Array.isArray(detail?.screens) ? detail.screens : [],
        windows: Array.isArray(detail?.windows) ? detail.windows : [],
        tabs: isChromeChatHost()
          ? [{ id: "chrome:tab", label: t("liveShareTab"), kind: "tab" }]
          : (Array.isArray(detail?.tabs) ? detail.tabs : []),
      });
    };
    const onPreview = (event: Event) => {
      const detail = (event as CustomEvent).detail as { id?: string; image?: string } | undefined;
      if (!detail?.id || !detail.image) return;
      setLivePreviews((prev) => ({ ...prev, [detail.id as string]: detail.image as string }));
    };
    const onPick = (event: Event) => {
      const detail = (event as CustomEvent).detail as {
        cancelled?: boolean;
        id?: string;
        label?: string;
        kind?: LiveSourceCard["kind"];
      } | undefined;
      setLivePicking(false);
      if (!detail || detail.cancelled || !detail.id) return;
      const kind = detail.kind === "screen" ? "screen" : "window";
      const card: LiveSourceCard = {
        id: detail.id,
        label: detail.label || detail.id,
        kind,
      };
      setLiveCustom(card);
      setLivePickSource(card.id);
      postHost({ kind: "livePreview", id: card.id });
    };
    window.addEventListener("pm-live-sources", onSources);
    window.addEventListener("pm-live-preview", onPreview);
    window.addEventListener("pm-live-pick", onPick);
    return () => {
      window.removeEventListener("pm-live-sources", onSources);
      window.removeEventListener("pm-live-preview", onPreview);
      window.removeEventListener("pm-live-pick", onPick);
    };
  }, []);
  useEffect(() => {
    if (!livePickerOpen || !isChromeChatHost()) return;
    setLiveCatalog((prev) => ({
      ...prev,
      tabs: [{ id: "chrome:tab", label: t("liveShareTab"), kind: "tab" }],
    }));
    postHost({ kind: "livePreview", id: "chrome:tab" });
  }, [livePickerOpen]);
  const speakAsVoice = (ttsPlaying || ttsPaused) && !realtimeActive;
  const atCatalog = useChatAtCatalog(true);
  const currentFolder = usePmChatStore((s) => s.folder);
  const typeaheadPresets = usePmChatStore((s) => s.typeaheadPresets);
  const recentFiles = usePmChatStore((s) => s.recentFiles);

  const searchScopes = useMemo(
    () => buildChatSearchScopesFromPresets(currentFolder, typeaheadPresets),
    [currentFolder, typeaheadPresets],
  );
  const pathRoots = useMemo(
    () => collectDisplayRoots([currentFolder, ...folderPathsFromPresets(typeaheadPresets)]),
    [currentFolder, typeaheadPresets],
  );

  // MRU items — recent files opened in the viewer (cwd scope extra items).
  const mruExtraItems = useMemo((): SearchExtraItem[] => {
    if (!recentFiles.length) return [];
    return recentFiles.map((p) => {
      const name = p.replace(/[\\/]+$/, "").split(/[\\/]+/).pop() ?? p;
      return {
        id: `mru:${p}`,
        kind: "file",
        label: name,
        description: p,
        icon: FileIcon,
        iconColor: "#94a3b8",
        payload: p,
      };
    });
  }, [recentFiles]);

  // Slash `/` catalog — skills from chatSkillsList. Commands are a separate group.
  const [skillExtraItems, setSkillExtraItems] = useState<SearchExtraItem[]>([]);
  useEffect(() => {
    if (!hasWebProviderHost()) {
      setSkillExtraItems([]);
      return;
    }
    if (isChromeChatHost() && chromeLink !== "connected") return;
    if (isChromeChatHost()) void usePmChatStore.getState().refreshTypeaheadPresets();
    let cancelled = false;
    void callProviderRpc<{ skills?: ChatSkillRow[]; roots?: { roaming?: string; workspace?: string } }>({
      method: "chatSkillsList",
      cwd: currentFolder || "",
    }).then((res) => {
      if (cancelled) return;
      if (!res.ok || !res.data) {
        console.warn("[chat-composer] chatSkillsList failed", res.error || res);
        setSkillExtraItems([]);
        return;
      }
      const rows = Array.isArray(res.data.skills) ? res.data.skills : [];
      console.log(
        "[chat-composer] chatSkillsList ok skills=", rows.length,
        "roaming=", res.data.roots?.roaming || "(none)",
        "workspace=", res.data.roots?.workspace || "(none)",
      );
      setSkillExtraItems(skillsToExtraItems(rows));
    }).catch((err) => {
      console.warn("[chat-composer] chatSkillsList error", err);
      if (!cancelled) setSkillExtraItems([]);
    });
    return () => { cancelled = true; };
  }, [currentFolder, chromeLink]);

  const mruExtraGroups = useMemo(
    (): SearchExtraItemsConfig[] => [{ trigger: "@", minQueryLength: 0, items: mruExtraItems }],
    [mruExtraItems],
  );
  const skillExtraGroups = useMemo(
    (): SearchExtraItemsConfig[] => [{ trigger: "/", minQueryLength: 0, items: skillExtraItems }],
    [skillExtraItems],
  );
  // Both catalogs always registered; active trigger picks the group via context.
  const allExtraGroups = useMemo(
    (): SearchExtraItemsConfig[] => [...mruExtraGroups, ...skillExtraGroups],
    [mruExtraGroups, skillExtraGroups],
  );

  // ── Lexical composer state ─────────────────────────────────────────────
  const collect = useLexicalChatComposer({ seed: inputDraft });
  const lastLocalTextRef = useRef(inputDraft);

  useLayoutEffect(() => {
    setLiveComposerPlainText(inputDraft);
  }, []);

  const handleComposerChange = useCallback((next: string) => {
    collect.onChange(next);
    setLiveComposerPlainText(next);
  }, [collect.onChange]);

  // Sync external inputDraft changes (history nav, C++ setDraftText, --prompt, post-send clear) → composer.
  // lastLocalTextRef tracks the last inputDraft we applied — do NOT bump it on local typing.
  // Skip reset when Lexical already has this text (avoids re-init → caret jump to start).
  useEffect(() => {
    if (inputDraft === lastLocalTextRef.current) return;
    lastLocalTextRef.current = inputDraft;
    setLiveComposerPlainText(inputDraft);
    if (inputDraft === collect.getPlainText()) return;
    collect.reset(inputDraft);
  }, [inputDraft, collect.getPlainText, collect.reset]);

  // ── Search typeahead ────────────────────────────────────────────────────

  // Log scope changes for diagnostics.
  useEffect(() => {
    console.log("[chat-composer] scopes=", searchScopes.length,
      searchScopes.map((s) => `${s.kind}:${s.id}`).join(", "));
  }, [searchScopes]);

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const inputShellRef = useRef<HTMLDivElement | null>(null);
  // ownBoundaryRef is a fallback when no panel boundary is provided from the parent.
  const ownBoundaryRef = useRef<HTMLDivElement | null>(null);
  const boundaryRef = (panelBoundaryRef ?? ownBoundaryRef) as RefObject<HTMLElement | null>;

  useEffect(() => {
    const root = ownBoundaryRef.current;
    if (!root) return;
    const onClick = (ev: MouseEvent) => {
      const anchor = (ev.target as HTMLElement | null)?.closest("a");
      if (!anchor || !root.contains(anchor)) return;
      const href = anchor.getAttribute("href") ?? "";
      handleSystemBrowserLinkClick(href, ev);
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, []);

  const atTrigger = collect.atTrigger;
  const isSlashTrigger = atTrigger?.trigger === "/";
  useEffect(() => {
    if (!isChromeChatHost() || chromeLink === "connected") return;
    if (atTrigger?.trigger !== "@" && atTrigger?.trigger !== "/") return;
    noteChromeResume();
    void usePmChatStore.getState().refreshTypeaheadPresets().then(() => {
      if (getChromeHostLink() !== "connected") clearChromeResume();
    });
  }, [atTrigger?.trigger, chromeLink]);
  const dismissedTriggerRef = useRef<string | null>(null);
  const [triggerDismissed, setTriggerDismissed] = useState(false);
  const triggerSig = atTrigger
    ? `${atTrigger.trigger}\0${atTrigger.start}\0${atTrigger.end}\0${atTrigger.query}`
    : "";
  useEffect(() => {
    if (!triggerSig) {
      dismissedTriggerRef.current = null;
      setTriggerDismissed(false);
      return;
    }
    if (dismissedTriggerRef.current && dismissedTriggerRef.current !== triggerSig) {
      dismissedTriggerRef.current = null;
      setTriggerDismissed(false);
    }
  }, [triggerSig]);
  const extraItemsContext = atTrigger && !triggerDismissed
    ? { trigger: atTrigger.trigger, query: atTrigger.query }
    : null;

  const atActionGroups = useMemo(
    () => {
      if (atTrigger?.trigger === "/") {
        const groups: ReturnType<typeof buildAtMentionActionGroups> = [];
        const commands = chatCommandsActionGroup(t("atGroupChatCommands"), atCatalog.commands);
        if (commands) groups.push(commands);
        if (skillExtraItems.length) {
          groups.push({
            id: "slash-skills",
            label: t("atGroupSkills"),
            items: skillExtraItems,
          });
        }
        return groups;
      }
      if (atTrigger?.trigger !== "@") return [];
      const groups = buildAtMentionActionGroups({
        filesGroup: t("atGroupFiles"),
        selectFile: t("atActionSelectFile"),
        selectFileHint: t("atActionSelectFileHint"),
        selectFolder: t("atActionSelectFolder"),
        selectFolderHint: t("atActionSelectFolderHint"),
      });
      const recentGroup = recentActionGroup(
        {
          recent: t("atGroupRecent"),
          files: t("atRecentFiles"),
          outputs: t("atRecentOutputs"),
        },
        atCatalog.recentFiles,
        atCatalog.recentOutputs,
      );
      const chatGroup = chatCommandsActionGroup(t("atGroupChatCommands"), atCatalog.commands);
      if (chatGroup) groups.push(chatGroup);
      if (recentGroup) groups.push(recentGroup);
      return groups;
    },
    [atTrigger?.trigger, atCatalog.commands, atCatalog.recentFiles, atCatalog.recentOutputs, skillExtraItems, i18nRev],
  );

  const search = useChatSearch({
    currentFolder,
    extraItemsContext,
    // `@` → action groups + file scopes + MRU; `/` → skill extras only (no rg).
    extraItems: allExtraGroups,
    searchScopes: isSlashTrigger ? [] : searchScopes,
    mruExtraItems: isSlashTrigger ? [] : mruExtraItems,
    actionGroups: atActionGroups,
  });

  const syncAtTrigger = useCallback(
    (trigger: typeof atTrigger) => {
      console.log(
        "[chat-composer] syncAtTrigger",
        trigger ? `${trigger.trigger}${trigger.query}` : null,
        "folder=", currentFolder || "(empty)",
      );
      if (!trigger) {
        search.closeTypeahead();
        return;
      }
      // Slash catalog filters client-side via extraItemsContext — do not start file search.
      // clear hits/signature so leftover `@` rg results do not mix into `/` rows.
      if (trigger.trigger === "/") {
        search.closeTypeahead();
        return;
      }
      search.setOptions((prev) => {
        if (trigger.query.length < 2) {
          return prev.query ? { ...prev, query: "" } : prev;
        }
        return prev.query !== trigger.query ? { ...prev, query: trigger.query } : prev;
      });
    },
    [search.closeTypeahead, search.setOptions, currentFolder],
  );

  useEffect(() => {
    syncAtTrigger(collect.atTrigger);
  }, [collect.atTrigger, syncAtTrigger]);

  const handleCollectHit = useCallback(
    (hit: SearchHit) => {
      collect.collectHit(hit, 0);
      search.closeTypeahead();
    },
    [collect, search],
  );

  const handleCollectExtraItem = useCallback(
    (item: SearchExtraItem) => {
      const pickMode = pickContextMode(item);
      if (pickMode) {
        collect.dismissAtTrigger();
        search.closeTypeahead();
        const store = usePmChatStore.getState();
        if (pickMode === "folder") store.pickContextFolders();
        else store.pickContextFiles();
        return;
      }
      const commandId = runCustomCommandId(item);
      if (commandId) {
        collect.dismissAtTrigger();
        search.closeTypeahead();
        usePmChatStore.getState().runCustomCommand(commandId);
        return;
      }
      // Skill pills wire as @[skill:name](path/to/SKILL.md) — same open-on-click as files.
      if (item.kind === "skill") {
        const payload = item.payload as { path?: string; qualified?: string } | undefined;
        const path = String(payload?.path || "").trim();
        collect.collectExtraItem({
          ...item,
          description: path || payload?.qualified || item.label,
        }, 0);
      } else {
        collect.collectExtraItem(item, 0);
      }
      search.closeTypeahead();
    },
    [collect, search],
  );

  const handleComposerPaste = useCallback((event: ClipboardEvent) => {
    if (!clipboardHasImages(event.clipboardData)) return false;
    event.preventDefault();
    void tryAddClipboardImagesToChatContext(event);
    return true;
  }, []);

  const handlePillClick = useCallback((entity: SearchCollectedEntity, event?: { detail?: number }) => {
    const raw = collectEntityPath(entity);
    if (!raw) return;
    // Skip non-path skill qualifiers like "workspace:name" from older pills.
    if (entity.kind === "skill" && !/[\\/]/.test(raw) && !/\.md$/i.test(raw)) return;
    const folder = usePmChatStore.getState().folder;
    const path = resolveToAbsolutePath(raw, folder);
    if (!path || !acceptContextPathOpen(path, event?.detail)) return;
    usePmChatStore.getState().openContextPath(path, {
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
    }, { gallery: "selection" });
  }, []);

  // ── Send ────────────────────────────────────────────────────────────────
  const handleSend = useCallback(() => {
    if (busy) return;
    const plainText = collect.getPlainText();
    if (!plainText.trim()) return;
    lastLocalTextRef.current = "";
    setInputDraft(plainText);
    usePmChatStore.getState().send();
    collect.reset();
    search.closeTypeahead();
  }, [busy, collect, search, setInputDraft]);

  const handleSendOrStop = useCallback(() => {
    if (runActive) {
      postStop();
      return;
    }
    handleSend();
  }, [handleSend, postStop, runActive]);

  // ── Keyboard handling ───────────────────────────────────────────────────
  const onComposerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (search.handleTypeaheadKeyDown(event, handleCollectHit, handleCollectExtraItem)) {
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape" && (search.typeaheadActive || collect.atTrigger)) {
        event.preventDefault();
        event.stopPropagation();
        if (triggerSig) {
          dismissedTriggerRef.current = triggerSig;
          setTriggerDismissed(true);
        }
        search.closeTypeahead();
        return;
      }
      if (event.key === "ArrowUp" && event.ctrlKey) {
        event.preventDefault();
        navigateHistory("up");
        return;
      }
      if (event.key === "ArrowDown" && event.ctrlKey) {
        event.preventDefault();
        navigateHistory("down");
      }
    },
    [collect.atTrigger, handleCollectExtraItem, handleCollectHit, navigateHistory, search, triggerSig],
  );

  const onComposerSubmit = useCallback(() => {
    if (search.typeaheadActive) return;
    handleSend();
  }, [handleSend, search.typeaheadActive]);

  // ── Resize handle ────────────────────────────────────────────────────────
  const [inputMinPx, setInputMinPx] = useState(readStoredComposerInputMinPx);

  const onResizePointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (e.detail >= 2) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const startY = e.clientY;
    const measured = inputShellRef.current?.getBoundingClientRect().height;
    const startPx = inputMinPx ?? measured ?? MIN_COMPOSER_INPUT_MAX_PX;
    let lastPx = startPx;
    const move = (ev: globalThis.PointerEvent) => {
      lastPx = Math.min(composerInputMaxPxLimit(), Math.max(MIN_COMPOSER_INPUT_MAX_PX, startPx + (startY - ev.clientY)));
      setInputMinPx(lastPx);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      try { localStorage.setItem(COMPOSER_INPUT_HEIGHT_LS, String(lastPx)); } catch { /* quota */ }
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }, [inputMinPx]);

  const histLabel =
    promptHistory.length > 0 ? (historyIndex >= 0 ? `${historyIndex + 1}/${promptHistory.length}` : "") : "";

  const { dropZoneRef: composerDropRef, dragOver: composerDragOver } = useContextFileDropZone({
    clientRectKind: "composerClientRect",
    hostDragOverKind: "hostComposerDragOver",
  });

  const toggleStt = useCallback(() => {
    composerToggleStt();
  }, []);

  const takeSnapshot = useCallback(() => {
    composerTakeSnapshot();
  }, []);

  const searchWidget = (
    <SearchWidget
      preset="minimal"
      featureOverrides={{
        showToolbar: false,
        showQueryInput: false,
        showQueryToggles: false,
        showPresets: false,
        showContentFilters: false,
        showAdvanced: false,
        showResultsToolbar: false,
        showResultsGrouping: false,
        showResultsTotals: false,
      }}
      search={{
        options: search.options,
        domains: search.domains,
        running: search.running,
        hits: search.hits,
        selectedIndex: search.selectedIndex,
        taskId: search.activeTaskId,
        statusText: search.statusText,
        basePath: currentFolder,
        pathRoots,
        sort: search.options.sort,
        scopeGroups: search.scopeGroups,
        totalAvailable: search.totalMatches,
        onOptionsChange: search.setOptions,
        onSubmitSearch: () => void search.startSearch(true),
        onSelectIndex: search.setSelectedIndex,
        onActivateHit: (hit) => handleCollectHit(hit),
        onSortChange: () => {},
        onGroupByChange: () => {},
        onLoadMore: search.hits.length < search.totalMatches && !search.running ? search.loadMore : undefined,
      }}
      session={{
        disableHostActions: false,
        requestFocusToken: 0,
        foundStores: [],
        info: {
          currentFolder,
          currentFile: "",
          contextOrigin: "chat-composer",
          workspace: currentFolder,
          adapters: [],
          stores: [],
          eventLog: [],
        },
      }}
      index={{
        options: EMPTY_INDEX_OPTIONS,
        adapters: [],
        currentFolder,
        currentFile: "",
        progress: EMPTY_INDEX_PROGRESS,
        indexing: false,
        panelOpen: false,
        onTogglePanel: () => {},
        onOptionsChange: () => {},
        onSubmit: () => {},
      }}
      results={{
        onOpenInExplorer: (path) => postHost({ kind: "revealPathInExplorer", path }),
        onOpenFolder: (path) => postHost({ kind: "openFolderInExplorer", path }),
        onReferenceInChat: (path) => {
          if (isChromeChatHost() || isWebChatHost()) usePmChatStore.getState().appendContextExtraPaths([path]);
          else postHost({ kind: "addContextPaths", paths: [path] });
        },
        onLoadThumbnail: async () => null,
      }}
      extras={{ typeahead: true, items: allExtraGroups, context: extraItemsContext }}
      collect={{ onCollectHit: handleCollectHit, onCollectExtraItem: handleCollectExtraItem }}
    />
  );

  // Portal the overlay into the panel boundary so position:absolute is relative to
  // the full chat panel (not the small composer div), giving the placement algorithm
  // enough room to prefer opening upward.
  const portalTarget = panelBoundaryRef?.current ?? null;
  const overlayEl = (
    <SearchTypeaheadOverlay
      open={search.typeaheadActive}
      boundaryRef={boundaryRef}
      anchorRef={anchorRef}
      placementOptions={TYPEAHEAD_PLACEMENT_OPTIONS}
    >
      {searchWidget}
    </SearchTypeaheadOverlay>
  );

  return (
    <div ref={ownBoundaryRef} className="relative px-1.5 pt-2 pb-[max(0.2rem,env(safe-area-inset-bottom,0px))]">
      {/* Resize drag handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize message box"
        className="group absolute top-0 right-0 left-0 z-10 flex h-3 cursor-ns-resize touch-none items-start justify-center"
        onPointerDown={onResizePointerDown}
        onDoubleClick={(e) => {
          e.preventDefault();
          if (filmstripClosed) usePmChatStore.getState().toggleFilmstrip();
        }}
      >
        <span className="mt-1 h-1 w-12 rounded-full bg-slate-300/70 shadow-sm transition-colors group-hover:bg-violet-400/80 dark:bg-slate-600/70 dark:group-hover:bg-violet-400/70" />
      </div>

      {/* Typeahead overlay — portalled into panel boundary so it can open upward.
          Falls back to inline (within this relative div) when panel boundary is unavailable. */}
      {portalTarget ? createPortal(overlayEl, portalTarget) : overlayEl}

      <div
        ref={composerDropRef as ReactRefObject<HTMLDivElement>}
        className={`rounded-md border bg-white transition-shadow dark:bg-surface-dimmed ${
          composerDragOver
            ? "border-violet-400 bg-violet-50/80 ring-1 ring-inset ring-violet-400/45 dark:border-violet-500 dark:bg-violet-950/25 dark:ring-violet-500/40"
            : realtimeStatus === "live" || realtimeStatus === "connecting" || realtimeStatus === "error" || ttsPlaying || ttsPaused
              || liveStatus === "live" || liveStatus === "connecting"
            ? "border-red-400 ring-1 ring-red-400/50 dark:border-red-500 dark:ring-red-500/40"
            : runActive
            ? "border-violet-400 ring-1 ring-violet-400/50 dark:border-violet-500 dark:ring-violet-500/40"
            : "border-slate-300 focus-within:border-transparent focus-within:ring-1 focus-within:ring-blue-500 dark:border-slate-700"
        }`}
      >
          {realtimeVoiceEnabled && (realtimeStatus === "live" || realtimeStatus === "connecting" || realtimeStatus === "error") ? (
            <RealtimeLiveStrip />
          ) : null}
          {gptLiveEnabled && (liveStatus === "live" || liveStatus === "connecting") ? (
            <LiveLiveStrip />
          ) : null}
          <SpeakingPill />
          {runActive ? <AgentRunningStrip /> : null}
          <SelectedTextPill />

          {/* Lexical composer with inline collect pills */}
          <div
            ref={inputShellRef}
            className={inputMinPx ? "flex min-h-0 flex-col px-1" : "px-1"}
            style={inputMinPx ? { height: inputMinPx, minHeight: inputMinPx } : undefined}
            onKeyDownCapture={onComposerKeyDown}
          >
            <ChatComposerEditor
              ref={collect.editorHandleRef as ReactRefObject<ChatComposerEditorHandle>}
              editorRef={anchorRef}
              value={collect.value}
              onChange={handleComposerChange}
              onAtTriggerChange={collect.onAtTriggerChange}
              onPillClick={handlePillClick}
              onSubmit={onComposerSubmit}
              onPaste={handleComposerPaste}
              focusRequestToken={collect.focusRequestToken}
              placeholder={t("inputPlaceholder")}
              resized={Boolean(inputMinPx)}
              className={`pm-composer-input text-[15px] leading-normal${inputMinPx ? " min-h-0 flex-1" : ""}`}
            />
          </div>

          {sttPartial ? (
            <p className="truncate px-3 pb-0.5 text-xs italic text-slate-400 dark:text-slate-500">
              {sttPartial}
            </p>
          ) : null}

          <div className="flex items-center justify-between gap-1.5 px-1 pb-0.5 pt-0">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              {isChromeChatHost() && chromeLink !== "connected" ? (
                <span className="truncate px-1 text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {chromeResuming ? "Reconnecting" : "Disconnected"}
                </span>
              ) : null}
              {filmstripEnabled && filmstripClosed ? <FilmstripAddButton /> : null}
              <ChromePagePickerButton />
              <VideoComposerControls />
              <InjectComposerToggles />
              {histLabel ? (
                <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-500" title={t("histColTitle")}>
                  {histLabel}
                </span>
              ) : null}
            </div>
            <div className="flex flex-shrink-0 items-center gap-px">
              {promptHistory.length > 0 ? (
                <div className="flex flex-row items-center gap-px" title={t("histColTitle")}>
                  <button
                    type="button"
                    id="pm-hist-up"
                    className="pm-icon-btn"
                    disabled={busy || historyIndex >= promptHistory.length - 1}
                    title={t("histOlderTip")}
                    onClick={() => navigateHistory("up")}
                  >
                    <span className="sr-only">{t("histOlderTip")}</span>
                    <IconChevUp />
                  </button>
                  <button
                    type="button"
                    id="pm-hist-down"
                    className="pm-icon-btn"
                    disabled={busy || historyIndex <= -1}
                    title={t("histNewerTip")}
                    onClick={() => navigateHistory("down")}
                  >
                    <span className="sr-only">{t("histNewerTip")}</span>
                    <IconChevDown />
                  </button>
                </div>
              ) : null}
              {hasWebProviderHost() ? (
                <>
                  {webcamCaptureEnabled ? (
                    <button
                      type="button"
                      id="pm-webcam"
                      className={`pm-icon-btn${videoSnapBusy ? " opacity-50" : ""}`}
                      title="Capture webcam still and add to context"
                      disabled={videoSnapBusy}
                      onClick={takeSnapshot}
                    >
                      <span className="sr-only">Capture webcam still</span>
                      <IconCamera />
                    </button>
                  ) : null}
                  {voiceInputEnabled || realtimeVoiceEnabled ? (
                    <button
                      type="button"
                      id="pm-stt"
                      className={`pm-icon-btn relative${
                        realtimePttHeld || realtimePttLatched
                          ? " text-emerald-500 dark:text-emerald-300"
                          : realtimeActive
                            ? " text-amber-500 dark:text-amber-300"
                          : sttRecording
                            ? " text-red-500 dark:text-red-400"
                            : micBusy
                              ? " text-amber-500 dark:text-amber-400"
                              : ""
                      }`}
                      title={
                        realtimePttLatched ? "Mute realtime mic (return to PTT)"
                          : realtimePttHeld ? "Push-to-talk active"
                            : realtimeActive ? "Latch realtime mic open"
                              : sttRecording ? "Stop recording"
                                : micBusy ? "Mic in use by agent"
                                  : "Record voice (ElevenLabs STT)"
                      }
                      onClick={toggleStt}
                      style={(realtimePttHeld || sttRecording || micBusy) ? {
                        boxShadow: `0 0 0 ${Math.round(2 + sttLevel * 6)}px rgba(${realtimePttHeld ? "16,185,129" : sttRecording ? "239,68,68" : "245,158,11"},${(0.2 + sttLevel * 0.5).toFixed(2)})`,
                        borderRadius: "0.375rem",
                        transition: "box-shadow 80ms linear",
                      } : undefined}
                    >
                      <span className="sr-only">{realtimePttLatched ? "Mute realtime mic" : realtimePttHeld ? "Push-to-talk active" : realtimeActive ? "Latch realtime mic open" : sttRecording ? "Stop recording" : "Record voice"}</span>
                      {sttRecording ? <IconMicOff /> : <IconMic />}
                      {realtimeActive ? (
                        <span
                          className={`pointer-events-none absolute -top-1 -right-1 rounded-full border px-1 text-[8px] font-bold leading-3 shadow-sm ${
                            realtimePttLatched || realtimePttHeld
                              ? "border-emerald-400/80 bg-emerald-500 text-white shadow-emerald-500/30 dark:border-emerald-200/80 dark:bg-emerald-400 dark:text-slate-950"
                              : "border-amber-400/80 bg-amber-500 text-white shadow-amber-500/30 dark:border-amber-200/80 dark:bg-amber-400 dark:text-slate-950"
                          }`}
                          aria-hidden
                        >
                          {realtimePttLatched ? "LIVE" : "PTT"}
                        </span>
                      ) : null}
                    </button>
                  ) : null}
                  {realtimeVoiceEnabled || ttsPlaying || ttsPaused ? (
                    <button
                      type="button"
                      id="pm-realtime"
                      className={`pm-icon-btn relative${
                        speakAsVoice ? " text-emerald-500 dark:text-emerald-400"
                          : realtimeStatus === "live" ? " text-emerald-500 dark:text-emerald-400"
                          : realtimeStatus === "connecting" ? " animate-pulse text-amber-500 dark:text-amber-400"
                            : realtimeStatus === "error" ? " text-red-500 dark:text-red-400"
                              : ""
                      }`}
                      title={
                        speakAsVoice ? t("btnSpeakStop")
                          : realtimeStatus === "live" ? t("realtimeEndTip")
                          : realtimeStatus === "connecting" ? t("realtimeConnectingTip")
                            : t("realtimeStartTip")
                      }
                      onClick={() => (speakAsVoice ? composerSpeakStop() : composerToggleRealtime())}
                    >
                      <span className="sr-only">{speakAsVoice ? t("btnSpeakStop") : t("realtimeSessionSr")}</span>
                      {speakAsVoice || realtimeStatus === "live" || realtimeStatus === "connecting" ? <IconStop /> : <IconPhone />}
                    </button>
                  ) : null}
                  {gptLiveEnabled ? (
                    <button
                      type="button"
                      id="pm-live"
                      className={`pm-icon-btn relative${
                        liveStatus === "live" ? " text-emerald-500 dark:text-emerald-400"
                          : liveStatus === "connecting" ? " animate-pulse text-amber-500 dark:text-amber-400"
                              : ""
                      }`}
                      title={
                        liveStatus === "live" ? t("liveEndTip")
                          : liveStatus === "connecting" ? t("liveConnectingTip")
                            : t("liveStartTip")
                      }
                      onClick={() => composerToggleLive()}
                    >
                      <span className="sr-only">{t("liveSessionSr")}</span>
                      {liveStatus === "live" || liveStatus === "connecting" ? <IconStop /> : <IconVideo />}
                    </button>
                  ) : null}
                </>
              ) : null}
              <button
                type="button"
                id="pm-send"
                className={`pm-icon-btn${
                  runActive
                    ? " text-red-500 dark:text-red-400"
                    : " pm-icon-btn-primary"
                }`}
                title={runActive ? t("btnStop") : `${t("btnSend")} (${t("ctrlEnterHint")})`}
                onClick={handleSendOrStop}
              >
                <span className="sr-only">{runActive ? t("ariaStop") : t("ariaSend")}</span>
                {runActive ? <IconStop /> : <IconSend />}
              </button>
            </div>
          </div>
        </div>
        <ChatLiveSourcePopup
          open={livePickerOpen && !livePicking}
          catalog={liveCatalog}
          previews={livePreviews}
          lastSource={liveLastSource}
          customSource={liveCustom}
          eager={liveEager}
          standby={liveStandby}
          onEager={setLiveEager}
          onStandby={setLiveStandby}
          onPreview={(id) => postHost({ kind: "livePreview", id })}
          onRefresh={() => {
            setLivePreviews({});
            postHost({ kind: "liveSources" });
          }}
          onPick={() => {
            setLivePicking(true);
            postHost({ kind: "livePick" });
          }}
          onCancel={closeLivePicker}
          onStart={(source, eager, standby) => {
            const cards = [
              ...liveCatalog.tabs,
              ...liveCatalog.cameras,
              ...liveCatalog.screens,
              ...liveCatalog.windows,
              ...(liveCustom ? [liveCustom] : []),
            ];
            const label = source
              ? (cards.find((card) => card.id === source)?.label || source)
              : t("liveShareVoiceOnly");
            startLive(source, eager, standby, label);
          }}
        />
    </div>
  );
}

function VideoComposerControls() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const videoOn = usePmChatStore((s) => s.workflowId === "video");
  const setWorkflowId = usePmChatStore((s) => s.setWorkflowId);
  const openStyles = usePmChatStore((s) => s.setVideoStyleKitOpen);
  return (
    <div className="flex flex-shrink-0 items-center gap-px">
      <button
        type="button"
        id="pm-video-mode"
        className={`pm-icon-btn${videoOn ? " text-violet-600 dark:text-violet-300" : ""}`}
        title={videoOn ? t("videoModeOn") : t("videoModeOff")}
        aria-pressed={videoOn}
        aria-label={videoOn ? t("videoModeOn") : t("videoModeOff")}
        onClick={() => setWorkflowId(videoOn ? "general" : "video")}
      >
        <span className="sr-only">{videoOn ? t("videoModeOn") : t("videoModeOff")}</span>
        <IconVideo />
      </button>
      {videoOn ? (
        <button
          type="button"
          id="pm-video-styles"
          className="pm-icon-btn"
          title={t("videoStyles")}
          aria-label={t("videoStyles")}
          onClick={() => openStyles(true)}
        >
          <span className="sr-only">{t("videoStyles")}</span>
          <IconSettings />
        </button>
      ) : null}
    </div>
  );
}

function InjectComposerToggles() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const injects = usePmChatStore((s) => s.injectCommands);
  const toggle = usePmChatStore((s) => s.toggleInjectCommand);
  const stripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      if (el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [injects.length]);

  if (!injects.length) return null;
  return (
    <>
      <span className="pm-composer-sep" aria-hidden />
      <div ref={stripRef} className="pm-composer-injects">
        {injects.map((cmd) => {
          const on = !!cmd.active;
          const tip = cmd.description?.trim() || cmd.label;
          return (
            <button
              key={cmd.id}
              type="button"
              className={`pm-icon-btn${on ? " text-violet-600 dark:text-violet-300" : ""}`}
              title={tip}
              aria-pressed={on}
              aria-label={cmd.label}
              onClick={() => void toggle(cmd.id)}
            >
              <span className="sr-only">{cmd.label}</span>
              <CommandTablerIcon name={cmd.icon} tint={on ? undefined : cmd.tint} fallback={cmd.label} />
            </button>
          );
        })}
      </div>
    </>
  );
}
