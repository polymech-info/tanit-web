import { resolveWhisperModelId, STT_MODEL_OPTIONS, type ProviderOption } from "../components/provider/options";

export type ProviderAuthMode = "auto" | "api_key" | "oauth";

export type LicenseGateState = {
  proEnabled: boolean;
  trialExpired: boolean;
  trialActive: boolean;
  overlayLabel: string;
};

export type ProviderSettingsRow = {
  id: string;
  displayName: string;
  apiKey: string;
  baseUrl: string;
  authMode: ProviderAuthMode;
  hasOAuthToken: boolean;
  models: string[];
  /** Native host: paid cloud provider locked after Store trial ends. */
  trialLocked?: boolean;
};

export type ChatApiMode = "completion" | "responses" | "realtime" | "live";
export type LiveDelegation = "client" | "responses";
export type LiveSpeechEagerness = "low" | "medium" | "high";

export type ChatSettings = {
  router: string;
  /**
   * OpenAI-compatible root for router=`custom` (per chat preset).
   * Example: `http://localhost:11434/v1` for Ollama.
   */
  base_url: string;
  model: string;
  api_mode: ChatApiMode;
  realtime_router: string;
  realtime_model: string;
  realtime_voice: string;
  live_router: string;
  live_model: string;
  live_voice: string;
  live_delegation: LiveDelegation;
  live_speech_eagerness: LiveSpeechEagerness;
  live_idle_timeout_s: number;
  max_iterations: number;
  planner_enabled: boolean;
  /**
   * Empty string means inherit the main chat router/model for the planner pass.
   */
  planner_router: string;
  planner_model: string;
  /**
   * Dedicated AI consent reviewer router/model. Empty string means inherit the
   * effective planner router/model, which itself may inherit chat router/model.
   */
  security_router: string;
  security_model: string;
  image_provider: string;
  image_model: string;
  image_recognition_provider: string;
  image_recognition_model: string;
  video_provider: string;
  video_model: string;
  /**
   * Dedicated OCR provider/model, independent of the general image-recognition slot.
   * Supported providers: "llama" (GGUF VLM), "onnx" (PaddleOCR pipeline), or any cloud id.
   * Empty strings mean "fall back to image_recognition_provider/model for OCR tasks".
   */
  ocr_provider: string;
  ocr_model: string;
  stt_provider: string;
  stt_model: string;
  tts_provider: string;
  tts_model: string;
  tts_voice_id: string;
  /**
   * VibeVoice local TTS paths — only used when tts_provider = "vibevoice".
   * vibevoice_model     : absolute or dist-relative path to a .gguf model file.
   * vibevoice_tokenizer : absolute or dist-relative path to tokenizer.gguf.
   * vibevoice_voice     : base name (e.g. "voice-en-Carter_man") or full path
   *                       to a voice .gguf.  Empty = 1.5B ref-audio mode.
   */
  vibevoice_model: string;
  vibevoice_tokenizer: string;
  vibevoice_voice: string;
};

export type AgentRunnerPreset = "native" | "claude-code" | "codex" | "cursor";

export const AGENT_RUNNER_PRESETS: AgentRunnerPreset[] = [
  "native",
  "claude-code",
  "codex",
  // "cursor", // incomplete; keep for later
];

export function normalizeAgentRunnerPreset(raw?: string | null): AgentRunnerPreset {
  const v = (raw || "").trim().toLowerCase();
  if (v === "claude" || v === "claude-code" || v === "claude_code") return "claude-code";
  if (v === "codex") return "codex";
  // if (v === "cursor") return "cursor";
  return "native";
}

/** Preset consent surface. `yolo` / `auto-allow` = allow every Ask (session grant). */
export type ChatPresetConsentUi = "" | "yolo" | "auto-deny";

export function normalizeChatPresetConsentUi(raw?: string | null): ChatPresetConsentUi {
  const v = (raw || "").trim().toLowerCase();
  if (v === "yolo" || v === "auto-allow" || v === "auto_allow" || v === "allow") return "yolo";
  if (v === "auto-deny" || v === "auto_deny" || v === "deny") return "auto-deny";
  return "";
}

export function chatPresetYoloEnabled(raw?: string | null): boolean {
  return normalizeChatPresetConsentUi(raw) === "yolo";
}

export type ChatPreset<TTools = unknown, TSkills = unknown> = {
  id: string;
  name: string;
  /** Agent backend for this preset. Defaults to `native` when omitted. */
  runner?: AgentRunnerPreset;
  /** Expose Tanit's embedded MCP server to external runners. Defaults to true when omitted. */
  add_tanit_mcp_server?: boolean;
  /** Inject Agent.md / AGENTS.md from the current folder. Defaults to true when omitted. */
  load_agent_md?: boolean;
  /** Empty = default cards. `yolo` = allow every Ask (CLI `--consent-ui yolo`). */
  consent_ui?: ChatPresetConsentUi;
  chat: ChatSettings;
  tools?: TTools;
  skills?: TSkills;
  createdAt: number;
  updatedAt: number;
  /** True when this preset is the default for runs that omit `--preset`. */
  isDefault?: boolean;
  /**
   * Host round-trip of the same flag. The settings UI must write this together
   * with `isDefault`; a stale `true` here kept the previous preset as default.
   */
  is_default?: boolean;
};

export type ProviderOAuthStatus = {
  providerId: string;
  hasToken: boolean;
  loginInProgress: boolean;
  info?: string;
  lastError?: string;
};

export type ProviderSettingsGetReply = {
  providers: ProviderSettingsRow[];
  settingsPath?: string;
  theme?: "light" | "dark";
  displayLanguage?: string;
  license?: LicenseGateState;
};

export type ChatSettingsGetReply = {
  chat: ChatSettings;
  displayLanguage?: string;
  license?: LicenseGateState;
};

export type ChatPresetsGetReply<TPreset extends ChatPreset = ChatPreset> = {
  presets: TPreset[];
};

export type ProviderModelsGetReply = {
  providerId: string;
  models: ProviderOption[];
};

export type RouterModelsGetReply = {
  routerId: string;
  models: ProviderOption[];
};

export type ModelRefreshScope = "router" | "planner" | "security" | "realtime" | "live" | "image" | "vision" | "video" | "ocr";

export type TypeaheadOption = string | ProviderOption;

export type RecentByKey = Record<string, string[]>;

export const RECENT_MODELS_STORAGE_KEY = "pm.settings.recentModels.v1";
export const RECENT_MODELS_LIMIT = 5;

export function providerModelsFetchKey(
  providerId: string,
  force: boolean,
  collectionSlug?: string,
  mediaScope?: string,
): string {
  const scopeKey = mediaScope || "";
  if (providerId === "replicate")
    return `replicate:${collectionSlug || "official"}:${scopeKey}:${force ? "1" : "0"}`;
  return `${providerId}:${scopeKey}:${force ? "1" : "0"}`;
}

/** Cache key for slot-scoped provider model lists (avoids image/video clobbering the same provider). */
export function providerModelCacheKey(providerId: string, mediaScope?: string): string {
  const id = providerId.trim();
  const scope = (mediaScope || "").trim();
  return scope ? `${id}:${scope}` : id;
}

/** Local / non-cloud media slots — they have their own catalogs, not settingsProviderModelsGet. */
export function skipProviderModelsFetch(providerId: string): boolean {
  const id = providerId.trim().toLowerCase();
  return !id || id === "llama" || id === "onnx" || id === "whisper" || id === "elevenlabs"
    || id === "vibevoice" || id === "moss";
}

/** Routers that already expose a live list via settingsRouterModelsGet. */
export function providerUsesRouterModelCatalog(providerId: string): boolean {
  const id = providerId.trim().toLowerCase();
  return id === "openrouter" || id === "openai" || id === "tanit" || id === "gemini"
    || id === "custom" || id === "ollama";
}

export function isUnsupportedProviderModelsError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).trim().toLowerCase();
  return msg.startsWith("unsupported provider:");
}

export function providerIdForModelScope(scope: Exclude<ModelRefreshScope, "router" | "planner" | "security" | "realtime" | "live">, chat: ChatSettings): string {
  if (scope === "image") return chat.image_provider;
  if (scope === "vision") return chat.image_recognition_provider;
  if (scope === "video") return chat.video_provider;
  return chat.ocr_provider;
}

export function isCustomChatRouter(router?: string | null): boolean {
  const id = (router || "").trim().toLowerCase();
  return id === "custom" || id === "ollama";
}

export function chatUsesCustomRouterBase(chat: Pick<ChatSettings, "router" | "planner_router" | "security_router" | "realtime_router" | "live_router">): boolean {
  return isCustomChatRouter(chat.router)
    || isCustomChatRouter(chat.planner_router)
    || isCustomChatRouter(chat.security_router)
    || isCustomChatRouter(chat.realtime_router)
    || isCustomChatRouter(chat.live_router);
}

export function defaultChatSettings(): ChatSettings {
  return {
    router: "openrouter",
    base_url: "",
    model: "",
    api_mode: "completion",
    realtime_router: "openai",
    realtime_model: "gpt-realtime",
    realtime_voice: "marin",
    live_router: "openai",
    live_model: "gpt-live-1.2",
    live_voice: "",
    live_delegation: "client",
    live_speech_eagerness: "medium",
    live_idle_timeout_s: 0,
    max_iterations: 8,
    planner_enabled: true,
    planner_router: "",
    planner_model: "",
    security_router: "",
    security_model: "",
    image_provider: "google",
    image_model: "",
    image_recognition_provider: "google",
    image_recognition_model: "",
    video_provider: "google",
    video_model: "",
    ocr_provider: "",
    ocr_model: "",
    stt_provider: "",
    stt_model: "",
    tts_provider: "",
    tts_model: "",
    tts_voice_id: "",
    vibevoice_model: "",
    vibevoice_tokenizer: "",
    vibevoice_voice: "",
  };
}

export function normalizeChatSettings(chat?: Partial<ChatSettings>): ChatSettings {
  const defaults = defaultChatSettings();
  const next: ChatSettings = {
    ...defaults,
    ...(chat || {}),
    planner_enabled: chat?.planner_enabled !== false,
  };
  if (next.stt_provider === "pixlwiz") next.stt_provider = "tanit";
  if (next.tts_provider === "pixlwiz") next.tts_provider = "tanit";
  if (next.stt_provider === "whisper" && next.stt_model)
    next.stt_model = resolveWhisperModelId(next.stt_model, STT_MODEL_OPTIONS.whisper || []);
  next.base_url = typeof next.base_url === "string" ? next.base_url.trim() : "";
  // Realtime and Live are voice transports with their own fields. A stored
  // api_mode of realtime or live is a leftover from the old dropdown.
  if (next.api_mode === "realtime" || next.api_mode === "live")
    next.api_mode = "responses";
  if (isCustomChatRouter(next.router) && next.api_mode === "responses")
    next.api_mode = "completion";
  if (next.api_mode !== "completion" && next.api_mode !== "responses")
    next.api_mode = defaults.api_mode;
  if (next.live_delegation !== "responses")
    next.live_delegation = "client";
  if (next.live_speech_eagerness !== "low" && next.live_speech_eagerness !== "high")
    next.live_speech_eagerness = "medium";
  {
    const idle = Number(next.live_idle_timeout_s);
    next.live_idle_timeout_s = !Number.isFinite(idle) || idle <= 0
      ? 0
      : Math.min(60, Math.max(5, Math.round(idle)));
  }
  next.live_voice = typeof next.live_voice === "string" ? next.live_voice : "";
  if (!next.live_router)
    next.live_router = defaults.live_router;
  if (!next.live_model)
    next.live_model = next.live_router === "tanit" || next.live_router === "pixlwiz"
      ? "tanit-live"
      : defaults.live_model;
  return next;
}

export function isRealtimeModelId(id: string): boolean {
  return /realtime/i.test(id);
}

export function isLiveModelId(id: string): boolean {
  return /(?:^|\/)(?:gpt-live-1\.2|tanit-live)$/i.test(id.trim());
}

export function normalizeRecentValue(value: string): string {
  return value.trim();
}

function getRecentStorage(storage?: Storage): Storage | null {
  try {
    return storage ?? window.localStorage;
  } catch {
    return null;
  }
}

export function readRecentByKey(storage?: Storage): RecentByKey {
  try {
    const safeStorage = getRecentStorage(storage);
    if (!safeStorage) return {};
    const raw = safeStorage.getItem(RECENT_MODELS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: RecentByKey = {};
    for (const [key, arr] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(arr)) continue;
      out[key] = arr
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, RECENT_MODELS_LIMIT);
    }
    return out;
  } catch {
    return {};
  }
}

export function writeRecentByKey(store: RecentByKey, storage?: Storage): void {
  try {
    const safeStorage = getRecentStorage(storage);
    if (!safeStorage) return;
    safeStorage.setItem(RECENT_MODELS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Best-effort persistence only.
  }
}

export function makeRecentKey(scope: string, provider: string): string {
  return `${scope}:${provider || "default"}`;
}

export function pushRecentValue(map: RecentByKey, key: string, value: string): void {
  const v = normalizeRecentValue(value);
  if (!v) return;
  map[key] = [v, ...(map[key] || []).filter((item) => item !== v)].slice(0, RECENT_MODELS_LIMIT);
}

export function mergeRecentOptions(base: TypeaheadOption[], recents: string[]): TypeaheadOption[] {
  const byId = new Map<string, ProviderOption>();
  for (const option of base) {
    if (typeof option === "string") byId.set(option, { id: option, label: option });
    else byId.set(option.id, option);
  }
  const seen = new Set<string>();
  const out: TypeaheadOption[] = [];
  for (const recent of recents) {
    const id = normalizeRecentValue(recent);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(byId.get(id) || id);
  }
  for (const option of base) {
    const id = typeof option === "string" ? option : option.id;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(option);
  }
  return out;
}
