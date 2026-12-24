export type AppFeatureMap = Record<string, unknown>;
export type GpoSettings = Record<string, unknown>;

export type SettingsSectionId =
  | "general"
  | "devices"
  | "wizard"
  | "directories"
  | "advanced"
  | "providers"
  | "chat"
  | "sessions"
  | "commands"
  | "variables"
  | "mcp"
  | "tanit"
  | "tools"
  | "skills"
  | "workbench"
  | "audio_video"
  | "keyboard_shortcuts"
  | "security"
  | "models"
  | "report"
  | "services";

export type SettingsSectionAvailability = Record<SettingsSectionId, boolean>;

export type WorkbenchCapabilities = {
  sessionPersistence: boolean;
  showRibbon: boolean;
  ribbonSmallIcons: boolean;
  showStatusBar: boolean;
  showMainMenu: boolean;
  fileExplorer: boolean;
  jobQueue: boolean;
  log: boolean;
  chatPanel: boolean;
  centreChat: boolean;
  tabs: boolean;
};

export type AudioVideoCapabilities = {
  audio: boolean;
  video: boolean;
  voiceCommands: boolean;
  deepFilter: boolean;
  gtcrn: boolean;
};

export type ChatPresetCapabilities = {
  realtime: boolean;
  live: boolean;
  llama: boolean;
  onnx: boolean;
  whisper: boolean;
  vibevoice: boolean;
  moss: boolean;
  audio: boolean;
  video: boolean;
  skills: boolean;
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function readAppFeatures(): AppFeatureMap {
  return asObject((globalThis as { APP_FEATURES?: unknown }).APP_FEATURES);
}

export function readGpoSettings(): GpoSettings {
  return asObject((globalThis as { GPO_SETTINGS?: unknown }).GPO_SETTINGS);
}

export function isAppFeatureEnabled(features: AppFeatureMap, key: string, fallback = true): boolean {
  const value = features[key];
  return typeof value === "boolean" ? value : fallback;
}

export function isHgCommandEnabled(features?: AppFeatureMap): boolean {
  return isAppFeatureEnabled(features ?? readAppFeatures(), "FEATURE_COMMAND_HG", true);
}

export function isSchedulerEnabled(features?: AppFeatureMap): boolean {
  return isAppFeatureEnabled(features ?? readAppFeatures(), "FEATURE_SCHEDULER", false);
}

export function isChatWebEnabled(features?: AppFeatureMap): boolean {
  return isAppFeatureEnabled(features ?? readAppFeatures(), "FEATURE_CHAT_WEB", false);
}

export function isVoiceCommandsEnabled(features?: AppFeatureMap): boolean {
  return isAppFeatureEnabled(features ?? readAppFeatures(), "FEATURE_VOICE_COMMANDS", false);
}

/**
 * Read a boolean from the nested GPO_SETTINGS object by dotted path
 * (e.g. "ui.panels.explorer"). Every policy is POSITIVE: true = enabled/allowed.
 * Unset keys fall back to `fallback` (default: allowed) so admins opt in to lockdown.
 */
export function gpoEnabled(gpo: GpoSettings, path: string, fallback = true): boolean {
  let cur: unknown = gpo;
  for (const seg of path.split(".")) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return fallback;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return typeof cur === "boolean" ? cur : fallback;
}

function gpoStringArray(gpo: GpoSettings, path: string): string[] {
  let cur: unknown = gpo;
  for (const seg of path.split(".")) {
    if (!cur || typeof cur !== "object") return [];
    cur = (cur as Record<string, unknown>)[seg];
  }
  return Array.isArray(cur)
    ? cur.filter((item): item is string => typeof item === "string")
    : [];
}

function anyFeatureEnabled(features: AppFeatureMap, keys: string[], fallback = true): boolean {
  return keys.some((key) => isAppFeatureEnabled(features, key, fallback));
}

/** Tray / settings service rows mirrored in `service_launch_status()` / Services UI. */
export type SettingsServiceSlotId = "ipc" | "node" | "agent" | "mcp" | "drive";

const SERVICE_SLOT_FEATURES: Record<SettingsServiceSlotId, string> = {
  ipc: "FEATURE_COMMAND_IPC_NEXT",
  node: "FEATURE_COMMAND_NODE",
  agent: "FEATURE_COMMAND_LLM",
  mcp: "FEATURE_MCP_SERVER",
  drive: "FEATURE_INSTALLER_VFS",
};

export function isSettingsServiceSlotEnabled(
  features: AppFeatureMap,
  id: SettingsServiceSlotId,
): boolean {
  return isAppFeatureEnabled(features, SERVICE_SLOT_FEATURES[id], false);
}

export function resolveEnabledServiceSlotIds(features: AppFeatureMap): SettingsServiceSlotId[] {
  return (Object.keys(SERVICE_SLOT_FEATURES) as SettingsServiceSlotId[]).filter((id) =>
    isSettingsServiceSlotEnabled(features, id),
  );
}

export function isServicesSettingsAvailable(features: AppFeatureMap): boolean {
  return (
    isAppFeatureEnabled(features, "FEATURE_COMMAND_SERVICE", false)
    && resolveEnabledServiceSlotIds(features).length > 0
  );
}

export function isDevicesSettingsAvailable(features: AppFeatureMap): boolean {
  return anyFeatureEnabled(features, ["FEATURE_COMMAND_NODE", "FEATURE_COMMAND_LLM"], false);
}

export function isChatSettingsAvailable(features: AppFeatureMap, gpo: GpoSettings): boolean {
  return gpoEnabled(gpo, "ui.settings.chatRouter")
    && isAppFeatureEnabled(features, "FEATURE_CHAT_WEB", false);
}

export function isTanitAuthAvailable(features: AppFeatureMap): boolean {
  return anyFeatureEnabled(features, ["FEATURE_TANIT_AUTH", "FEATURE_TANIT_SHARE"], false);
}

export type WorkbenchSlotId = "main" | "chat" | "viewer" | "filemanager";

export function resolveVisibleWorkbenchSlots(
  features: AppFeatureMap,
  gpo: GpoSettings,
): readonly WorkbenchSlotId[] {
  const chat = isChatSettingsAvailable(features, gpo);
  const viewer = isAppFeatureEnabled(features, "FEATURE_VIEWER_WEB", false);
  const mainApp = anyFeatureEnabled(
    features,
    [
      "FEATURE_CHAT_WEB",
      "FEATURE_ASSISTANT",
      "FEATURE_USE_OWN_RIBBON",
      "FEATURE_COMMAND_SESSION_PERSISTENCE",
    ],
    false,
  );

  if (viewer && !mainApp && !chat)
    return ["viewer"];

  const slots: WorkbenchSlotId[] = [];
  if (mainApp || chat) {
    slots.push("main");
    if (chat)
      slots.push("chat");
  }
  if (viewer)
    slots.push("viewer");
  if (slots.includes("main") && !slots.includes("filemanager"))
    slots.push("filemanager");
  return slots.length ? slots : ["main", "filemanager"];
}

export type LicenseGateState = {
  proEnabled: boolean;
  trialExpired: boolean;
  trialActive: boolean;
  overlayLabel: string;
};

export function isLocalhostUrl(url: string): boolean {
  const trimmed = (url || "").trim();
  if (!trimmed) return false;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    return host === "localhost" || host === "::1" || host.startsWith("127.");
  } catch {
    const lowered = trimmed.toLowerCase();
    return lowered.includes("localhost") || lowered.includes("127.0.0.1");
  }
}

export function isRouterAllowedByLicense(
  license: LicenseGateState,
  routerId: string,
  baseUrl = "",
): boolean {
  if (license.proEnabled) return true;
  const id = (routerId || "").toLowerCase();
  if (!id) return true;
  if (id === "tanit") return true;
  if (id === "llama" || id === "local") return true;
  if (id === "custom" || id === "ollama") return isLocalhostUrl(baseUrl);
  return false;
}

export function isProviderAllowedByLicense(
  license: LicenseGateState,
  providerId: string,
  baseUrl = "",
): boolean {
  if (license.proEnabled) return true;
  const id = (providerId || "").toLowerCase();
  if (!id) return true;
  if (id === "tanit") return true;
  if (id === "llama" || id === "whisper" || id === "vibevoice" || id === "moss" || id === "onnx") return true;
  if (id === "custom" || id === "ollama") return isLocalhostUrl(baseUrl);
  return false;
}

export function isProviderAllowedByPolicy(
  features: AppFeatureMap,
  gpo: GpoSettings,
  providerId: string,
): boolean {
  if (!providerId) return true;
  const allowedProviders = gpoStringArray(gpo, "ui.allowedProviders").map((id) => id.toLowerCase());
  if (providerId === "custom") {
    return allowedProviders.length === 0 || allowedProviders.includes(providerId);
  }
  if (allowedProviders.length > 0 && !allowedProviders.includes(providerId.toLowerCase()))
    return false;
  const providers = asObject(gpo.providers);
  const row = asObject(providers[providerId]);
  if (row.buildEnabled === false || row.policyEnabled === false)
    return false;
  const featureKey = `FEATURE_PROVIDER_${providerId.replace(/[^a-z0-9]/gi, "_").toUpperCase()}`;
  return isAppFeatureEnabled(features, featureKey);
}

export function resolveWorkbenchCapabilities(
  features: AppFeatureMap,
  gpo: GpoSettings,
): WorkbenchCapabilities {
  const chatAvailable =
    gpoEnabled(gpo, "ui.panels.chat")
    && anyFeatureEnabled(features, ["FEATURE_CHAT_WEB", "FEATURE_ASSISTANT", "FEATURE_HOME_LLM_TOOLS"]);
  const ribbonAvailable =
    gpoEnabled(gpo, "ui.panels.ribbon")
    && isAppFeatureEnabled(features, "FEATURE_USE_OWN_RIBBON");
  const sessionPersistence = isAppFeatureEnabled(features, "FEATURE_COMMAND_SESSION_PERSISTENCE");

  return {
    sessionPersistence,
    showRibbon: ribbonAvailable,
    ribbonSmallIcons: ribbonAvailable,
    showStatusBar: isAppFeatureEnabled(features, "FEATURE_COMMAND_STATUS"),
    // Internal-only (`workbench.<slot>.chrome.show_menu`); not offered in Settings.
    showMainMenu: false,
    fileExplorer: gpoEnabled(gpo, "ui.panels.explorer"),
    jobQueue: isAppFeatureEnabled(features, "FEATURE_COMMAND_QUEUE_VIEW") && gpoEnabled(gpo, "ui.panels.queue"),
    log: isAppFeatureEnabled(features, "FEATURE_COMMAND_LOG_VIEW") && gpoEnabled(gpo, "ui.panels.log"),
    chatPanel: chatAvailable,
    centreChat: chatAvailable,
    tabs: sessionPersistence && isAppFeatureEnabled(features, "FEATURE_TABS"),
  };
}

export function resolveAudioVideoCapabilities(
  features: AppFeatureMap,
  gpo: GpoSettings,
): AudioVideoCapabilities {
  const audioDevices = isAppFeatureEnabled(features, "FEATURE_AUDIO_DEVICES", false);
  const sttAudio =
    isAppFeatureEnabled(features, "FEATURE_COMMAND_AUDIO")
    && isAppFeatureEnabled(features, "FEATURE_STT");
  const audio =
    (audioDevices || sttAudio)
    && gpoEnabled(gpo, "cli.audio");
  return {
    audio,
    video:
      isAppFeatureEnabled(features, "FEATURE_COMMAND_VIDEO")
      && isAppFeatureEnabled(features, "FEATURE_VIDEO")
      && gpoEnabled(gpo, "cli.video"),
    voiceCommands:
      audio
      && isAppFeatureEnabled(features, "FEATURE_VOICE_COMMANDS", false)
      && isAppFeatureEnabled(features, "FEATURE_STT")
      && gpoEnabled(gpo, "cli.audio"),
    deepFilter:
      audio
      && isAppFeatureEnabled(features, "FEATURE_AUDIO_FILTER", false),
    gtcrn:
      audio
      && isAppFeatureEnabled(features, "FEATURE_AUDIO_GTCRN", false)
      && isAppFeatureEnabled(features, "FEATURE_ONNX", false),
  };
}

export function resolveChatPresetCapabilities(
  features: AppFeatureMap,
  gpo: GpoSettings,
): ChatPresetCapabilities {
  const audioVideo = resolveAudioVideoCapabilities(features, gpo);
  const whisper =
    audioVideo.audio
    && isAppFeatureEnabled(features, "FEATURE_WHISPER")
    && gpoEnabled(gpo, "local.whisper");
  const vibevoice =
    audioVideo.audio
    && isAppFeatureEnabled(features, "FEATURE_VIBEVOICE")
    && gpoEnabled(gpo, "local.vibevoice");
  const moss =
    audioVideo.audio
    && isAppFeatureEnabled(features, "FEATURE_MOSS_TTS")
    && gpoEnabled(gpo, "local.moss");
  const realtime =
    audioVideo.audio
    && whisper
    && isAppFeatureEnabled(features, "FEATURE_REALTIME")
    && gpoEnabled(gpo, "agent.realtime");
  const live =
    audioVideo.audio
    && isAppFeatureEnabled(features, "FEATURE_GPT_LIVE");

  return {
    realtime,
    live,
    llama: isAppFeatureEnabled(features, "FEATURE_LLAMA") && gpoEnabled(gpo, "local.llama"),
    onnx: isAppFeatureEnabled(features, "FEATURE_ONNX") && gpoEnabled(gpo, "local.onnx"),
    whisper,
    vibevoice,
    moss,
    audio: audioVideo.audio,
    video: audioVideo.video,
    skills:
      isAppFeatureEnabled(features, "FEATURE_HOME_LLM_SKILLS")
      && gpoEnabled(gpo, "agent.skills"),
  };
}

export function resolveSettingsSectionAvailability(
  features: AppFeatureMap,
  gpo: GpoSettings,
): SettingsSectionAvailability {
  const audioVideo = resolveAudioVideoCapabilities(features, gpo);
  const chat = isChatSettingsAvailable(features, gpo);
  const tools =
    isAppFeatureEnabled(features, "FEATURE_HOME_LLM_TOOLS")
    && gpoEnabled(gpo, "cli.assistant");
  const mcp =
    tools
    && isAppFeatureEnabled(features, "FEATURE_MCP_CLIENT")
    && gpoEnabled(gpo, "agent.mcpClient")
    && gpoEnabled(gpo, "ui.editors.mcp")
    && gpoEnabled(gpo, "cli.mcpServer");
  const skills =
    isAppFeatureEnabled(features, "FEATURE_HOME_LLM_SKILLS")
    && gpoEnabled(gpo, "agent.skills");
  const workbenchSlots = resolveVisibleWorkbenchSlots(features, gpo);

  return {
    general: true,
    devices: isDevicesSettingsAvailable(features),
    wizard: true,
    directories: true,
    advanced: gpoEnabled(gpo, "ui.settings.advancedTab"),
    providers: chat && gpoEnabled(gpo, "ui.settings.providersTab"),
    chat,
    sessions: chat,
    commands:
      isAppFeatureEnabled(features, "FEATURE_CUSTOM_COMMANDS")
      && isAppFeatureEnabled(features, "FEATURE_COMMAND_COMMANDS")
      && gpoEnabled(gpo, "ui.editors.command"),
    variables: true,
    mcp,
    tanit: isTanitAuthAvailable(features),
    tools,
    skills,
    workbench: workbenchSlots.length > 0,
    audio_video: audioVideo.audio || audioVideo.video,
    keyboard_shortcuts: true,
    security: chat && isAppFeatureEnabled(features, "FEATURE_SECURITY_AGENT", false),
    models:
      anyFeatureEnabled(features, ["FEATURE_LLAMA", "FEATURE_ONNX"], false)
      && gpoEnabled(gpo, "ui.settings.modelsTab", true),
    // Report posts via Tanit account; hide on viewer SKU (FEATURE_TANIT_AUTH/SHARE off).
    report: isTanitAuthAvailable(features),
    services: isServicesSettingsAvailable(features),
  };
}

export function isSettingsSectionAvailable(
  availability: SettingsSectionAvailability,
  section: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(availability, section)
    ? availability[section as SettingsSectionId]
    : false;
}
