import {
  lazy,
  StrictMode,
  Suspense,
  type ComponentType,
  type UIEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, useRouterState } from "@tanstack/react-router";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialogProvider, useConfirmDialog } from "@/components/ConfirmDialogProvider";

// Deep import so the settings bundle only pulls the option list + fetch helpers.
import {
  type ProviderOption,
  MEDIA_PROVIDER_LOCAL_OPTIONS,
  OCR_PROVIDER_OPTIONS,
  LIVE_ROUTER_OPTIONS,
  REALTIME_ROUTER_OPTIONS,
  ROUTER_OPTIONS,
  STT_MODEL_OPTIONS,
  STT_PROVIDER_OPTIONS,
  TTS_PROVIDER_OPTIONS,
  mediaCloudProviderIds,
  type MediaCloudProviderSlot,
  resolveWhisperModelId,
} from "@pm/shared/components/provider/options";
type LocalVlmModelsReply = { models: LocalVlmModel[] };
type LocalWhisperModelsReply = { models: LocalWhisperModel[] };
import { fetchRouterModels as fetchRouterModelsCatalog } from "@pm/shared/components/provider/llmCatalog";
import { readAppVersion } from "@pm/shared/appVersion";
import type {
  AudioVideoDeviceSettings,
  AudioVideoDeviceLists,
} from "@pm/shared/components/AudioVideoDevicePanel";
import {
  VoiceCommandSettingsPanel,
  normalizeVoiceCommandSettings,
  type VoiceCommandSettings,
} from "@pm/shared/components/VoiceCommandSettingsPanel";
import type { KeyboardShortcutCommand } from "@pm/shared/components/KeyboardShortcutsPanel";
import { listCustomCommandShortcuts, setCustomCommandShortcut } from "@pm/shared/components/shortcutCollisions";
import type { SecureAssetRow } from "@pm/shared/components/settings/BackupSettingsPanel";
import type { IpcTreeRow } from "@pm/shared/components/IpcTreePanel";
import {
  PresetSwitchBar,
  PresetsSettingsPanel,
  uniquePresetName,
} from "@pm/shared/components/settings/PresetsSettingsPanel";
import type { ToolEntry, ToolsSettings } from "@pm/shared/components/settings/ToolsSettingsPanel";
import { buildProviderModelOptionState, type LocalVlmModel, type LocalWhisperModel } from "@pm/shared/settings/providerModelOptions";
import {
  defaultChatSettings,
  isCustomChatRouter,
  makeRecentKey,
  normalizeChatSettings,
  providerIdForModelScope,
  providerModelCacheKey,
  providerModelsFetchKey,
  providerUsesRouterModelCatalog,
  skipProviderModelsFetch,
  isUnsupportedProviderModelsError,
  pushRecentValue,
  readRecentByKey,
  writeRecentByKey,
  type ChatPreset as SharedChatPreset,
  type ChatPresetsGetReply,
  type ChatSettings,
  type ChatSettingsGetReply,
  type AgentRunnerPreset,
  normalizeAgentRunnerPreset,
  chatPresetYoloEnabled,
  type ModelRefreshScope,
  type ProviderModelsGetReply,
  type ProviderOAuthStatus,
  type ProviderSettingsGetReply,
  type ProviderSettingsRow,
  type RecentByKey,
} from "@pm/shared/providers/settings";
import { defaultModelForRouterId } from "@pm/shared/providers/catalog";
import { collectChatPresetDirtyFields } from "@pm/shared/providers/presetDirty";
import {
  callRunIpcAction,
  callRunIpcTree,
  pixlwizSessionState,
  type ProviderRpcRequest,
  type ProviderRpcResult,
  type PixlwizAuthPayload,
} from "@pm/shared/web/hostBridge";
import { persistableCommandsDocument } from "@pm/shared/customCommands/schedule/schema";
import { SplitPane } from "@pm/shared/components/settings/SplitPane";
import { createSettingsCommandsClient, type CustomCommandsGetReply } from "@pm/shared/settings/commandsClient";
import { settingsDevRpc } from "@pm/shared/settings/devRpc";
import {
  DEFAULT_GENERAL_SETTINGS,
  applyUiFontSize,
  normalizeGeneralSettings,
  type GeneralActionReply,
  type GeneralGetReply,
  type GeneralSettings,
} from "@pm/shared/settings/general";
import { formatSettingsRpcError, SettingsRpcError } from "@pm/shared/settings/backupErrors";
import {
  applyTheme,
  createSettingsRpcClient,
  settingsLog,
  useSettingsHostMessageBridge,
} from "@pm/shared/settings/hostRpc";
import { bootProbeMark } from "@pm/shared/web/bootProbe";
import {
  makeMcpServerForm,
  mcpServerConfigToForm,
  mcpServerFormToConfig,
  parseMcpPingData,
  type McpGetReply,
  type McpPingData,
  type McpPingReply,
  type McpServerConfig,
  type McpServerForm,
} from "@pm/shared/settings/mcp";
import { normalizeSkillName, type SkillsSettings } from "@pm/shared/settings/skills";
import type { SkillHubHit } from "@pm/shared/components/settings/SkillsSettingsPanel";
import { SettingsMarkdown } from "./settings/SettingsMarkdown";
import { installOsDefaultLinkClicks } from "./settings/osDefaultLinks";
import {
  isAppFeatureEnabled,
  isProviderAllowedByLicense,
  isProviderAllowedByPolicy,
  isRouterAllowedByLicense,
  isSettingsSectionAvailable,
  type LicenseGateState,
  isTanitAuthAvailable,
  readAppFeatures,
  readGpoSettings,
  resolveAudioVideoCapabilities,
  resolveChatPresetCapabilities,
  resolveSettingsSectionAvailability,
  resolveVisibleWorkbenchSlots,
  resolveWorkbenchCapabilities,
  type WorkbenchSlotId,
} from "@pm/shared/settings/featurePolicy";
import { ensureDevAppFeatures } from "@pm/shared/settings/devAppFeatures";
import {
  DEFAULT_WORKBENCH_SETTINGS,
  normalizeWorkbenchSettings,
  type WorkbenchGetReply,
  type WorkbenchSettings,
} from "@pm/shared/settings/workbench";
import "@/styles.css";
import {
  type AppCommandOption,
  type CliCommandOption,
  type RibbonCommandOption,
  type CliHelpSchema,
  type CommandVariableOption,
  type CustomCommandsDocument,
  type TablerIconOption,
} from "@pm/shared/customCommands/types";
import type { CliCommandDocNode } from "@pm/shared/customCommands/types";
import type { CommandTreeExpansion } from "@/settings/customCommands/CommandTree";
import type { EditorSectionOpenMap } from "@/settings/customCommands/FormControls";
import { AppPathDirectoriesCard } from "@/settings/AppPathDirectoriesCard";
import { BookmarksCard } from "@/settings/BookmarksCard";
import { FindApplicationCard } from "@/settings/FindApplicationCard";
import { CompanionAppsCard } from "@/settings/CompanionAppsCard";
import { GeneralDirectoriesCard } from "@/settings/GeneralDirectoriesCard";
import { GeneralUpdatesCard } from "@/settings/GeneralUpdatesCard";
import {
  normalizeAppPathDirectories,
  sameAppPath,
  upsertAppPathDirectory,
  type AppPathDirectory,
} from "@pm/shared/settings/appPathDirectories";
import {
  normalizeSettingsBookmarks,
  type SettingsBookmark,
} from "@pm/shared/settings/bookmarks";
import type { ResolveApplicationReply, ResolveApplicationRequest } from "@pm/shared/settings/appResolver";
import type { CapabilityGrant, SandboxUserPath, SecurityProfile, SecuritySettingsGetReply } from "@pm/shared/security/types";
import {
  useCommandSettingsIdFromHash,
  useDevicesPairNonce,
  usePresetSettingsIdFromHash,
  presetSettingsIdFromHash,
  createSettingsRouter,
  navigateSettingsTab,
  settingsTabHref,
  tabFromPathname,
  type SettingsTab,
} from "@/settings/routes";
import { Select } from "@pm/shared/components/Select";
import { I18nContext } from "@/i18n/I18nContext";
import { formatT, getLocaleInfo, getTranslation, SUPPORTED_LOCALES } from "@/i18n";
import { shouldCloseSettingsOnEscape } from "@pm/shared/ui/overlayTrap";
import {
  BookOpen,
  Braces,
  Cloud,
  Cpu,
  Flag,
  Folder,
  History,
  Keyboard,
  LayoutGrid,
  MessageSquare,
  Mic,
  Server,
  Settings,
  Smartphone,
  Power,
  Shield,
  SlidersHorizontal,
  Sparkles,
  SquareTerminal,
  Wand2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { ReportSettingsPanel } from "./settings/ReportSettingsPanel";
import { DevicesSettingsPanel } from "./settings/PairedDevicesCard";
import { ServicesSettingsPanel } from "./settings/ServicesSettingsPanel";
import { SetupWizard, WIZARD_PAGES, defaultWizardPresets, defaultWizardVoice, type WizardAppScan, type WizardDraft } from "./settings/SetupWizard";
import { startWizardLocalDownloads } from "./settings/wizard/WizardLocalPage";

const SETTINGS_NAV_ICONS: Record<SettingsTab, LucideIcon> = {
  general: Settings,
  devices: Smartphone,
  wizard: Wand2,
  directories: Folder,
  advanced: SlidersHorizontal,
  providers: Cloud,
  chat: MessageSquare,
  sessions: History,
  commands: SquareTerminal,
  variables: Braces,
  mcp: Server,
  tanit: Sparkles,
  tools: Wrench,
  skills: BookOpen,
  workbench: LayoutGrid,
  audio_video: Mic,
  models: Cpu,
  keyboard_shortcuts: Keyboard,
  security: Shield,
  report: Flag,
  services: Power,
};

function lazyLogged<T extends { default: ComponentType<any> }>(
  name: string,
  factory: () => Promise<T>,
) {
  return lazy(async () => {
    const t0 = performance.now();
    try {
      const mod = await factory();
      settingsLog("info", "chunk:load:done", { name, ms: Math.round(performance.now() - t0) });
      return mod;
    } catch (err) {
      settingsLog("error", "chunk:load:error", {
        name,
        ms: Math.round(performance.now() - t0),
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  });
}

// Heavy tabs stay out of the entry chunk (viewer-next pattern: async splitChunks).
const ChatProviderSettingsPanel = lazyLogged("ChatProviderSettingsPanel", () =>
  import("@pm/shared/components/provider/ChatProviderSettingsPanel").then((m) => ({
    default: m.ChatProviderSettingsPanel,
  })),
);
const ProviderSettingsPanel = lazyLogged("ProviderSettingsPanel", () =>
  import("@pm/shared/components/provider/ProviderSettingsPanel").then((m) => ({
    default: m.ProviderSettingsPanel,
  })),
);
const AudioVideoDevicePanel = lazyLogged("AudioVideoDevicePanel", () =>
  import("@pm/shared/components/AudioVideoDevicePanel").then((m) => ({
    default: m.AudioVideoDevicePanel,
  })),
);
const KeyboardShortcutsPanel = lazyLogged("KeyboardShortcutsPanel", () =>
  import("@pm/shared/components/KeyboardShortcutsPanel").then((m) => ({
    default: m.KeyboardShortcutsPanel,
  })),
);
const BackupSettingsPanel = lazyLogged("BackupSettingsPanel", () =>
  import("@pm/shared/components/settings/BackupSettingsPanel").then((m) => ({
    default: m.BackupSettingsPanel,
  })),
);
const ModelsSettingsPanel = lazyLogged("ModelsSettingsPanel", () =>
  import("@pm/shared/components/settings/ModelsSettingsPanel").then((m) => ({
    default: m.ModelsSettingsPanel,
  })),
);
const IpcTreePanel = lazyLogged("IpcTreePanel", () =>
  import("@pm/shared/components/IpcTreePanel").then((m) => ({
    default: m.IpcTreePanel,
  })),
);
const McpSettingsPanel = lazyLogged("McpSettingsPanel", () =>
  import("@pm/shared/components/settings/McpSettingsPanel").then((m) => ({
    default: m.McpSettingsPanel,
  })),
);
const SkillsSettingsPanel = lazyLogged("SkillsSettingsPanel", () =>
  import("@pm/shared/components/settings/SkillsSettingsPanel").then((m) => ({
    default: m.SkillsSettingsPanel,
  })),
);
const ToolsSettingsPanel = lazyLogged("ToolsSettingsPanel", () =>
  import("@pm/shared/components/settings/ToolsSettingsPanel").then((m) => ({
    default: m.ToolsSettingsPanel,
  })),
);
const VariablesEditor = lazyLogged("VariablesEditor", () =>
  import("@pm/shared/components/variables/VariablesEditor").then((m) => ({
    default: m.VariablesEditor,
  })),
);
const WorkbenchSettingsPanel = lazyLogged("WorkbenchSettingsPanel", () =>
  import("@/settings/WorkbenchSettingsPanel").then((m) => ({
    default: m.WorkbenchSettingsPanel,
  })),
);
const SecuritySettingsPanel = lazyLogged("SecuritySettingsPanel", () =>
  import("@/settings/SecuritySettingsPanel").then((m) => ({
    default: m.SecuritySettingsPanel,
  })),
);
const SessionsSettingsPanel = lazyLogged("SessionsSettingsPanel", () =>
  import("@/settings/sessions/SessionsSettingsPanel").then((m) => ({
    default: m.SessionsSettingsPanel,
  })),
);
const CustomCommandsSettingsPanel = lazyLogged("CustomCommandsSettingsPanel", () =>
  import("@/settings/customCommands/CustomCommandsSettingsPanel").then((m) => ({
    default: m.CustomCommandsSettingsPanel,
  })),
);
const CommandParameterDialog = lazyLogged("CommandParameterDialog", () =>
  import("@/settings/customCommands/CommandParameterDialog").then((m) => ({
    default: m.CommandParameterDialog,
  })),
);

function SettingsTabFallback() {
  return (
    <div className="pm-settings-wrap flex min-h-[12rem] items-center justify-center p-6 text-sm text-[var(--pm-color-muted-foreground)]">
      Loading…
    </div>
  );
}

type NativePathPickReply = {
  cancelled?: boolean;
  path?: string;
};

const SECURE_ASSETS: SecureAssetRow[] = [
  {
    id: "settings",
    label: "Settings",
    uri: "pm://config/settings.json",
    description: "Main secure settings profile.",
  },
  {
    id: "commands",
    label: "Commands",
    uri: "pm://config/commands.json",
    description: "Ribbon and app command configuration.",
  },
  {
    id: "home-page",
    label: "Home page",
    uri: "pm://config/home.page",
    description: "Centre dashboard (Home).",
  },
  {
    id: "mcp",
    label: "MCP",
    uri: "pm://config/mcp.json",
    description: "MCP server configuration.",
  },
  {
    id: "prompt-system",
    label: "System prompt",
    uri: "pm://config/prompts/system-prompt.md",
    description: "Default system prompt template.",
  },
  {
    id: "prompt-planner",
    label: "Planner prompt",
    uri: "pm://config/prompts/planner-prompt.md",
    description: "Planner prompt template.",
  },
  {
    id: "prompt-realtime",
    label: "Realtime prompt",
    uri: "pm://config/prompts/realtime-prompt.md",
    description: "Realtime voice prompt template.",
  },
  {
    id: "prompt-security",
    label: "Security prompt",
    uri: "pm://config/prompts/security-prompt.md",
    description: "AI consent review prompt template.",
  },
];
type XbloxScriptInfoReply = {
  path: string;
  variables: Array<{
    name: string;
    type?: string;
    text?: string;
    value?: unknown;
    public?: boolean;
    param?: Record<string, unknown>;
    source?: { blockKind?: string; blockId?: string; field?: string };
  }>;
  error?: string;
};
type ReplicateCollection = {
  slug: string;
  name: string;
  description?: string;
};
type ReplicateCollectionsReply = {
  collections: ReplicateCollection[];
};
type ReplicateResolveCollectionReply = {
  collection: string | null;
};
type PixlwizGetReply = PixlwizAuthPayload & {
  budget_ok?: boolean;
  spend?: number;
  synced_spend?: number;
  max_budget?: number | null;
  remaining?: number | null;
  purchased_credits?: number;
  remaining_source?: string;
  budget_duration?: string;
  budget_reset_at?: string;
  budget_error?: string;
};

type Option = ProviderOption;
type ChatPreset = SharedChatPreset<
  ToolsSettings,
  Pick<SkillsSettings, "enabled" | "roaming_enabled" | "workspace_enabled" | "pinned" | "disabled">
>;

function registerFoundAppDirectory(dirs: AppPathDirectory[], filePath: string, label: string): AppPathDirectory[] {
  const slash = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  if (slash <= 0) return dirs;
  const path = filePath.slice(0, slash);
  const existing = dirs.find((row) => sameAppPath(row.path, path));
  return upsertAppPathDirectory(dirs, { path, label: existing?.label || label });
}

function wizardAppPath(results: ResolveApplicationReply["results"] | undefined, query: string): string {
  const q = query.toLowerCase();
  const hit = (results || []).find((app) => {
    const blob = `${app.displayName || ""} ${app.executable || ""} ${app.launchName || ""}`.toLowerCase();
    return blob.includes(q);
  });
  return (hit?.executable || hit?.installRoot || "").trim();
}

async function copyTextToClipboard(text: string) {
  if (!text) return;
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

function IconCopy() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5" y="2" width="9" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <rect x="2" y="5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function IconEye() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.5 8c1.5-2.6 3.8-4 6.5-4s5 1.4 6.5 4c-1.5 2.6-3.8 4-6.5 4s-5-1.4-6.5-4Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function IconEyeOff() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.5 8c1.5-2.6 3.8-4 6.5-4s5 1.4 6.5 4c-1.5 2.6-3.8 4-6.5 4s-5-1.4-6.5-4Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M2.5 2.5 13.5 13.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function IconLogin() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14">
      <path fill="currentColor" d="M10 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-8v-2h8V5h-8V3zm-1.7 4.3L9.7 9 7 11.7h9v2.6H7L9.7 17l-1.4 1.4L3.2 13.3a2 2 0 0 1 0-2.8l5.1-5.2 1.4 1.4z"/>
    </svg>
  );
}

// Translations live in apps/shared/i18n/{en,es,de,…}.json (thin *.ts wrappers).
// `en.json` is the canonical source; missing keys in other locales fall back to
// English at resolve time (see @pm/shared/i18n/index.ts).

const settingsRpc = createSettingsRpcClient({ devFallback: settingsDevRpc });
const {
  rpc,
  hostPost,
  postBeginMove,
  postWindowCommand,
  hasHostBridge,
} = settingsRpc;
const settingsCommandsClient = createSettingsCommandsClient(rpc);

type ThemeOverride = "light" | "dark";

function skillHubHits(data: unknown): SkillHubHit[] {
  const fromMarkdown = (text: string) => {
    const hits: SkillHubHit[] = [];
    let current: SkillHubHit | null = null;
    const flush = () => {
      if (current) hits.push(current);
      current = null;
    };
    for (const line of text.split(/\r?\n/)) {
      const header = line.match(/^\s*\d+\.\s+\*\*(.+?)\*\*\s+\(([^)]+)\)(?:\s+\[([^\]]+)\])?/);
      if (header) {
        flush();
        current = { id: header[2].trim(), name: header[1].trim() };
        if (header[3]?.trim()) current.category = header[3].trim();
        continue;
      }
      const trimmed = line.trim();
      if (!current || !trimmed) continue;
      const score = trimmed.match(/Score:\s*([^|]+)/);
      const relevance = trimmed.match(/Relevance:\s*([^|]+)/);
      if (score || relevance) {
        if (score?.[1].trim()) current.score = score[1].trim();
        if (relevance?.[1].trim()) current.relevance = relevance[1].trim();
        continue;
      }
      current.description = current.description ? `${current.description} ${trimmed}` : trimmed;
    }
    flush();
    return hits;
  };
  const rows = (() => {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== "object") return [];
    const obj = data as Record<string, unknown>;
    for (const key of ["skills", "results", "items", "recommendations", "catalog", "data"]) {
      if (Array.isArray(obj[key])) return obj[key] as unknown[];
    }
    if (typeof obj.text === "string") return fromMarkdown(obj.text);
    return [];
  })();
  if (rows.length && typeof rows[0] === "object") {
    const hits: SkillHubHit[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const obj = row as Record<string, unknown>;
      const skill = obj.skill && typeof obj.skill === "object" ? (obj.skill as Record<string, unknown>) : null;
      const pick = (source: Record<string, unknown> | null, keys: string[]) => {
        if (!source) return "";
        for (const key of keys) {
          const value = source[key];
          if (typeof value === "string" && value.trim()) return value.trim();
          if (typeof value === "number" && Number.isFinite(value)) return String(value);
        }
        return "";
      };
      const id = pick(obj, ["slug", "id", "skill_id", "name"]) || pick(skill, ["slug", "id", "skill_id", "name"]);
      if (!id) continue;
      const name = pick(obj, ["name", "slug"]) || pick(skill, ["name", "slug"]) || id;
      const description = pick(obj, ["description"]) || pick(skill, ["description"]);
      const category = pick(obj, ["category"]) || pick(skill, ["category"]);
      const score = pick(obj, ["score"]) || pick(skill, ["score"]);
      const relevance = pick(obj, ["relevance"]) || pick(skill, ["relevance"]);
      const rating = pick(obj, ["rating"]) || pick(skill, ["rating"]);
      const stars = pick(obj, ["stars"]) || pick(skill, ["stars"]);
      hits.push({
        id,
        name,
        ...(description ? { description } : {}),
        ...(category ? { category } : {}),
        ...(score ? { score } : {}),
        ...(relevance ? { relevance } : {}),
        ...(rating ? { rating } : {}),
        ...(stars ? { stars } : {}),
      });
    }
    if (hits.length) return hits;
  }
  return [];
}

function normalizeThemeOverride(value: string | null): ThemeOverride | null {
  const next = value?.trim().toLowerCase();
  if (next === "light" || next === "1") return "light";
  if (next === "dark" || next === "2") return "dark";
  return null;
}

function readDevUrlParam(...names: string[]): string | null {
  if (hasHostBridge()) return null;
  const searchParams = new URLSearchParams(window.location.search);
  for (const name of names) {
    const value = searchParams.get(name);
    if (value) return value;
  }

  const hashQuery = window.location.hash.split("?")[1];
  if (!hashQuery) return null;
  const hashParams = new URLSearchParams(hashQuery);
  for (const name of names) {
    const value = hashParams.get(name);
    if (value) return value;
  }
  return null;
}

function readDevThemeOverride(): ThemeOverride | null {
  return normalizeThemeOverride(readDevUrlParam("theme"));
}

function normalizeLanguageOverride(value: string | null): string | null {
  const next = value?.trim().toLowerCase();
  if (!next) return null;
  const base = next.split(/[-_]/, 1)[0];
  return (SUPPORTED_LOCALES as ReadonlyArray<string>).includes(base) ? base : null;
}

function readDevLanguageOverride(): string | null {
  return normalizeLanguageOverride(readDevUrlParam("lang", "language", "locale"));
}

function readHostDisplayLanguage(): string | null {
  const fromHost = (window as Window & {
    SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } };
  }).SYSTEM_CONTEXT?.language?.displayLanguage;
  return normalizeLanguageOverride(fromHost ?? null);
}

const devThemeOverride = readDevThemeOverride();
if (devThemeOverride) applyTheme(devThemeOverride);
applyUiFontSize(DEFAULT_GENERAL_SETTINGS.font_size_extra_pt);
const devLanguageOverride = readDevLanguageOverride();

async function activityProviderRpc<T>(request: ProviderRpcRequest): Promise<ProviderRpcResult<T>> {
  const { method, ...payload } = request;
  try {
    const data = await rpc<T>(method, payload);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function applyThemeFromGeneral(theme: 0 | 1 | 2) {
  if (devThemeOverride) {
    applyTheme(devThemeOverride);
    return;
  }
  if (theme === 1) applyTheme("light");
  else if (theme === 2) applyTheme("dark");
}

const router = createSettingsRouter(App, CommandDialogRoute, ActivityRoute);

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

async function pickNativePath(kind: "file" | "folder") {
  const picked = await rpc<NativePathPickReply>("settingsNativePathPick", { pickKind: kind });
  if (picked.cancelled || !picked.path) return undefined;
  return picked.path;
}

async function loadXbloxScriptInfo(path: string) {
  return rpc<XbloxScriptInfoReply>("settingsXbloxScriptInfoGet", { path });
}

function commandIdFromPathname(pathname: string): string {
  const match = pathname.match(/^\/command\/([^/]+)\/ui\/?$/);
  return match ? decodeURIComponent(match[1]) : "";
}

function CommandDialogRoute() {
  useSettingsHostMessageBridge();
  const routePathname = useRouterState({ select: (state) => state.location.pathname });
  const reloadKey = useRouterState({
    select: (state) => state.location.href || `${state.location.pathname}${state.location.searchStr || ""}`,
  });
  const commandId = commandIdFromPathname(routePathname);
  return (
    <I18nContext.Provider value={getTranslation("en")}>
      <Suspense fallback={<SettingsTabFallback />}>
        <CommandParameterDialog
          commandId={commandId}
          reloadKey={reloadKey}
          rpc={rpc}
          loadCliSchemaTree={settingsCommandsClient.loadCliSchemaTree}
          hostPost={hostPost}
          onPickPath={pickNativePath}
        />
      </Suspense>
    </I18nContext.Provider>
  );
}

function ActivityRoute() {
  const confirm = useConfirmDialog();
  useSettingsHostMessageBridge();
  const activityLocaleInfo = useMemo(
    () => getLocaleInfo(devLanguageOverride ?? readHostDisplayLanguage() ?? navigator.language),
    [],
  );
  const tr = useMemo(() => getTranslation(activityLocaleInfo.locale), [activityLocaleInfo.locale]);
  useEffect(() => {
    document.documentElement.lang = activityLocaleInfo.locale;
    document.documentElement.dir = activityLocaleInfo.dir;
    document.title = tr.activityWindowTitle;
  }, [activityLocaleInfo, tr.activityWindowTitle]);
  const ipcTreeLabels = useMemo(() => ({
    title: tr.activityTitle,
    empty: tr.ipcEmpty,
    loading: tr.loading,
    itemSingular: tr.activityItemSingular,
    itemPlural: tr.activityItemPlural,
    showOrphaned: tr.activityShowOrphaned,
    cleanUp: tr.activityCleanUp,
    refresh: tr.activityRefresh,
    selectRow: tr.ipcSelectRow,
    pid: tr.ipcPid,
    unknown: tr.ipcUnknown,
    orphaned: tr.ipcOrphaned,
    actions: tr.ipcActions,
    stopInstance: tr.ipcStopInstance,
    activeRuns: tr.ipcActiveRuns,
    cancelRun: tr.ipcCancelRun,
    kindUi: tr.ipcKindUi,
    kindCli: tr.ipcKindCli,
    kindXblox: tr.ipcKindXblox,
    kindDaemon: tr.ipcKindDaemon,
    kindAssistant: tr.ipcKindAssistant,
    kindLlmAgent: tr.ipcKindLlmAgent,
    kindNode: tr.ipcKindNode,
    detailsTitle: tr.ipcDetailsTitle,
    status: tr.ipcStatus,
    statusRunning: tr.ipcStatusRunning,
    statusOrphaned: tr.ipcStatusOrphaned,
    type: tr.ipcType,
    started: tr.ipcStarted,
    folder: tr.ipcFolder,
    install: tr.ipcInstall,
    executable: tr.ipcExecutable,
    helpers: tr.ipcHelpers,
    runningWork: tr.ipcRunningWork,
    sessions: tr.ipcSessions,
    loadedModels: tr.ipcLoadedModels,
    stopModel: tr.ipcStopModel,
    services: tr.ipcServices,
    stopService: tr.ipcStopService,
    modelPath: tr.ipcModelPath,
    provider: tr.ipcProvider,
    technicalDetails: tr.ipcTechnicalDetails,
    endpoint: tr.ipcEndpoint,
    thisApp: tr.ipcThisApp,
    variables: tr.ipcVariables,
    commandLine: tr.ipcCommandLine,
    arguments: tr.ipcArguments,
    copy: tr.ipcCopy,
    copied: tr.ipcCopied,
  }), [tr]);
  const [rows, setRows] = useState<IpcTreeRow[]>([]);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [showOrphaned, setShowOrphaned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedUnixMs, setGeneratedUnixMs] = useState<number | null>(null);

  const load = async () => {
    setBusy(true);
    setError(null);
    const res = await callRunIpcTree(activityProviderRpc);
    if (!res.ok) {
      setError(res.error || tr.activityLoadFailed);
      setRows([]);
      setBusy(false);
      return;
    }
    const next = Array.isArray(res.data?.rows) ? res.data.rows : [];
    setRows(next);
    setGeneratedUnixMs(typeof res.data?.generatedUnixMs === "number" ? res.data.generatedUnixMs : null);
    setSelected((s) => Math.min(Math.max(0, s), Math.max(0, next.length - 1)));
    setBusy(false);
  };

  useEffect(() => {
    void load();
    const onKey = (event: KeyboardEvent) => {
      if (!shouldCloseSettingsOnEscape(event)) return;
      event.preventDefault();
      event.stopPropagation();
      hostPost({ t: "cweb_close" });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const visibleRows = useMemo(() => rows.filter((row) => showOrphaned || !row.orphaned), [rows, showOrphaned]);
  const hiddenOrphaned = rows.length - visibleRows.length;

  useEffect(() => {
    setSelected((s) => Math.min(Math.max(0, s), Math.max(0, visibleRows.length - 1)));
  }, [visibleRows.length]);

  const runAction = async (
    row: IpcTreeRow,
    action: "stopInstance" | "cancelRun" | "stopModel",
    runId?: number | string,
    modelKey?: string,
  ) => {
    const target = row.id || (row.pid != null ? `pid:${row.pid}` : "");
    if (!target) {
      setActionMessage(tr.activityCannotControl);
      return;
    }
    const confirmText = action === "stopInstance"
      ? tr.activityConfirmStopItem
      : action === "stopModel"
        ? (modelKey === "mcp:embed" ? tr.activityConfirmStopService : tr.activityConfirmStopModel)
        : formatT(tr.activityConfirmStopRun, String(runId ?? ""));
    if (!await confirm(confirmText)) return;

    setActionBusy(true);
    setActionMessage(null);
    const res = await callRunIpcAction(activityProviderRpc, { action, target, runId, modelKey });
    setActionBusy(false);
    if (!res.ok) {
      setActionMessage(res.error || tr.activityActionFailed);
      return;
    }
    setActionMessage(tr.activityActionSent);
    await load();
  };

  const runPrune = async () => {
    if (!await confirm(tr.activityConfirmPrune)) return;
    setActionBusy(true);
    setActionMessage(null);
    const res = await callRunIpcAction(activityProviderRpc, { action: "prune" });
    setActionBusy(false);
    if (!res.ok) {
      setActionMessage(res.error || tr.activityActionFailed);
      return;
    }
    setActionMessage(formatT(tr.activityPruneRemoved, res.data?.removed ?? 0));
    await load();
  };

  return (
    <div className="pm-window pm-activity-window">
      <div
        id="titlebar"
        className="pm-drag-strip"
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest(".pm-window-controls")) return;
          postWindowCommand("cweb_max");
        }}
      >
        <div className="pm-drag-title">{tr.activityWindowTitle}</div>
        <div id="tb-btns" className="pm-window-controls" aria-label={tr.windowControls}>
          <button id="wbtn-min" type="button" title={tr.windowMinimize} aria-label={tr.windowMinimize} onClick={() => postWindowCommand("cweb_min")}>
            &minus;
          </button>
          <button id="wbtn-max" type="button" title={tr.windowMaximizeRestore} aria-label={tr.windowMaximizeRestore} onClick={() => postWindowCommand("cweb_max")}>
            □
          </button>
          <button id="wbtn-close" className="close" type="button" title={tr.windowClose} aria-label={tr.windowClose} onClick={() => postWindowCommand("cweb_close")}>
            ×
          </button>
        </div>
      </div>
      <Suspense fallback={<SettingsTabFallback />}>
        <IpcTreePanel
          rows={visibleRows}
          selected={selected}
          busy={busy}
          actionBusy={actionBusy}
          actionMessage={actionMessage}
          error={error}
          generatedUnixMs={generatedUnixMs}
          hiddenOrphaned={hiddenOrphaned}
          showOrphaned={showOrphaned}
          labels={ipcTreeLabels}
          onSelect={setSelected}
          onShowOrphanedChange={(checked) => {
            setShowOrphaned(checked);
            setSelected(0);
          }}
          onPrune={() => void runPrune()}
          onRefresh={() => void load()}
          onStopInstance={(row) => void runAction(row, "stopInstance")}
          onCancelRun={(row, runId) => void runAction(row, "cancelRun", runId)}
          onStopModel={(row, model) => void runAction(row, "stopModel", undefined, model.key)}
          onStopService={(row, service) => void runAction(row, "stopModel", undefined, service.key)}
        />
      </Suspense>
    </div>
  );
}

const WORKBENCH_SLOT_IDS = ["main", "chat", "viewer", "filemanager"] as const satisfies readonly WorkbenchSlotId[];

function isWorkbenchSlot(value: unknown): value is WorkbenchSlotId {
  return typeof value === "string" && (WORKBENCH_SLOT_IDS as readonly string[]).includes(value);
}

function App() {
  const confirm = useConfirmDialog();
  const routePathname = useRouterState({ select: (state) => state.location.pathname });
  const routeTab = tabFromPathname(routePathname);
  const tab = routeTab ?? "general";
  const sidebarScrollTimerRef = useRef<number | null>(null);
  const initialCommandSettingsId = useCommandSettingsIdFromHash(tab === "commands");
  const hashPresetId = usePresetSettingsIdFromHash(tab === "chat");
  const devicesPairNonce = useDevicesPairNonce(tab === "devices");
  // Host opens Chat settings with ?preset=<active id>. Apply that id once.
  // Re-applying it whenever the tree selection changes snaps the row back.
  const appliedHashPresetId = useRef("");
  const appFeatures = useMemo(() => readAppFeatures(), []);
  const gpoSettings = useMemo(() => readGpoSettings(), []);
  
  const sectionAvailability = useMemo(
    () => resolveSettingsSectionAvailability(appFeatures, gpoSettings),
    [appFeatures, gpoSettings],
  );
  
  const visibleWorkbenchSlots = useMemo(
    () => resolveVisibleWorkbenchSlots(appFeatures, gpoSettings),
    [appFeatures, gpoSettings],
  );
  const tanitAuthAvailable = useMemo(
    () => isTanitAuthAvailable(appFeatures),
    [appFeatures],
  );
  
  const secureStorageAvailable = useMemo(
    () => isAppFeatureEnabled(appFeatures, "FEATURE_SECURE_STORAGE", false),
    [appFeatures],
  );

  const remoteVfsAvailable = useMemo(
    () => isAppFeatureEnabled(appFeatures, "FEATURE_INSTALLER_VFS", false),
    [appFeatures],
  );

  const homePageAvailable = useMemo(
    () => isAppFeatureEnabled(appFeatures, "FEATURE_HOME_PAGE", false),
    [appFeatures],
  );

  const backupSecureAssets = useMemo(
    () => SECURE_ASSETS.filter((asset) => {
      if (asset.id === "home-page")
        return homePageAvailable;
      if (!secureStorageAvailable && asset.id !== "settings" && asset.id !== "commands")
        return false;
      if (asset.id.startsWith("prompt-") && !sectionAvailability.chat)
        return false;
      if (asset.id === "mcp" && !sectionAvailability.mcp)
        return false;
      return true;
    }),
    [secureStorageAvailable, homePageAvailable, sectionAvailability.chat, sectionAvailability.mcp],
  );
  const workbenchCapabilities = useMemo(
    () => resolveWorkbenchCapabilities(appFeatures, gpoSettings),
    [appFeatures, gpoSettings],
  );
  const audioVideoCapabilities = useMemo(
    () => resolveAudioVideoCapabilities(appFeatures, gpoSettings),
    [appFeatures, gpoSettings],
  );
  const chatPresetCapabilities = useMemo(
    () => resolveChatPresetCapabilities(appFeatures, gpoSettings),
    [appFeatures, gpoSettings],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldCloseSettingsOnEscape(event)) return;
      event.preventDefault();
      event.stopPropagation();
      hostPost({ t: "cweb_close" });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      if (sidebarScrollTimerRef.current !== null)
        window.clearTimeout(sidebarScrollTimerRef.current);
    };
  }, []);
  const homeLlmToolsAvailable = sectionAvailability.tools;
  const homeLlmSkillsAvailable = sectionAvailability.skills;
  const mcpClientAvailable = sectionAvailability.mcp;
  const customCommandsAvailable = sectionAvailability.commands;
  const chatSettingsAvailable = sectionAvailability.chat;
  
  const realtimeAvailable = chatPresetCapabilities.realtime;
  const liveAvailable = chatPresetCapabilities.live;
  const consoleAvailable   = isAppFeatureEnabled(appFeatures, "FEATURE_CONSOLE");
  const nativeEditorAvailable = isAppFeatureEnabled(appFeatures, "FEATURE_NATIVE_TEXT_EDITOR", false);
  const mpvPlayerAvailable = isAppFeatureEnabled(appFeatures, "FEATURE_MPV_PLAYER", false);
  const nativeAudioPlayerAvailable = isAppFeatureEnabled(appFeatures, "FEATURE_APP_VOICE", false);
  const native3dViewerAvailable = isAppFeatureEnabled(appFeatures, "FEATURE_3D_NATIVE_VIEWER", false);
  const logViewAvailable   = workbenchCapabilities.log;
  const queueViewAvailable = workbenchCapabilities.jobQueue;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const seenSettingsVisible = useRef(false);
  const [rows, setRows] = useState<ProviderSettingsRow[]>([]);
  const [licenseGate, setLicenseGate] = useState<LicenseGateState>({
    proEnabled: true,
    trialExpired: false,
    trialActive: false,
    overlayLabel: "Trial Ended",
  });
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [settingsPath, setSettingsPath] = useState("");
  const [chat, setChat] = useState<ChatSettings>(defaultChatSettings());
  const [lang, setLang] = useState(devLanguageOverride ?? "en");
  const [general, setGeneral] = useState<GeneralSettings>(DEFAULT_GENERAL_SETTINGS);
  const [generalReady, setGeneralReady] = useState(false);
  const appVersionLabel = useMemo(() => readAppVersion()?.label ?? "", []);
  const [wizardDraft, setWizardDraft] = useState<WizardDraft | null>(null);
  const [wizardPage, setWizardPage] = useState(0);
  const [wizardApps, setWizardApps] = useState<{ claude: WizardAppScan; codex: WizardAppScan }>({
    claude: { status: "idle", path: "" },
    codex: { status: "idle", path: "" },
  });
  const [wizardCreds, setWizardCreds] = useState({ loaded: false, openrouter: false, openai: false });
  const [wizardExistingNames, setWizardExistingNames] = useState<string[]>([]);
  const [policyDefaultFolder, setPolicyDefaultFolder] = useState("");
  const [policyTempDirectory, setPolicyTempDirectory] = useState("");
  const [defaultConfigDir, setDefaultConfigDir] = useState("");
  const [configDirReadOnly, setConfigDirReadOnly] = useState(false);
  const [effectiveConfigDir, setEffectiveConfigDir] = useState("");
  const [effectiveTempDir, setEffectiveTempDir] = useState("");
  const [effectiveModelsDir, setEffectiveModelsDir] = useState("");
  const [exeDirectory, setExeDirectory] = useState("");
  const [workbench, setWorkbench] = useState<WorkbenchSettings>(DEFAULT_WORKBENCH_SETTINGS);
  const [soundNotificationsEnabled, setSoundNotificationsEnabled] = useState(false);
  const [activeWorkbench, setActiveWorkbench] = useState<WorkbenchSlotId>("main");
  const [defaultWorkbench, setDefaultWorkbench] = useState<WorkbenchSlotId>("main");
  const [refreshingModelScopes, setRefreshingModelScopes] = useState<Record<ModelRefreshScope, boolean>>({
    router: false,
    planner: false,
    security: false,
    realtime: false,
    live: false,
    image: false,
    vision: false,
    video: false,
    ocr: false,
  });
  const [localVlmModels, setLocalVlmModels] = useState<LocalVlmModel[]>([]);
  const [localWhisperModels, setLocalWhisperModels] = useState<LocalWhisperModel[]>([]);
  const [encryptExport, setEncryptExport] = useState(() => secureStorageAvailable);
  const [cloudRemoteDir, setCloudRemoteDir] = useState("settings");
  const [includeCloudCommands, setIncludeCloudCommands] = useState(true);
  const [includeCloudMcp, setIncludeCloudMcp] = useState(false);
  const [includeCloudPrompts, setIncludeCloudPrompts] = useState(false);
  const [includeCloudHomePage, setIncludeCloudHomePage] = useState(true);
  const [cloudStorageKeyPath, setCloudStorageKeyPath] = useState("");
  const [pmbackupPassphrase, setPmbackupPassphrase] = useState("");
  const [recentByKey, setRecentByKey] = useState<RecentByKey>(() => readRecentByKey());
  const [runtimeProviderModels, setRuntimeProviderModels] = useState<Record<string, Option[]>>({});
  const [runtimeRouterModels, setRuntimeRouterModels] = useState<Record<string, Option[]>>({});
  const [replicateCollections, setReplicateCollections] = useState<ReplicateCollection[]>([]);
  const [replicateCollectionByScope, setReplicateCollectionByScope] = useState<Record<"image" | "vision" | "video", string>>({
    image: "official",
    vision: "official",
    video: "official",
  });
  const [chatPresets, setChatPresets] = useState<ChatPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [presetRunner, setPresetRunner] = useState<AgentRunnerPreset>("native");
  const [presetAddTanitMcpServer, setPresetAddTanitMcpServer] = useState(true);
  const [presetYolo, setPresetYolo] = useState(false);
  const [presetLoadAgentMd, setPresetLoadAgentMd] = useState(true);
  const [presetName, setPresetName] = useState("");
  const [customCommandsPath, setCustomCommandsPath] = useState("");
  const [customCommandsDoc, setCustomCommandsDoc] = useState<CustomCommandsDocument>({ version: 1, ribbon: { groups: [] } });
  const [commandTreeExpansion, setCommandTreeExpansion] = useState<CommandTreeExpansion>({
    groups: {},
    dropdowns: {},
  });
  const [commandEditorSectionOpen, setCommandEditorSectionOpen] = useState<EditorSectionOpenMap>({});
  const onCommandEditorSectionOpenChange = useCallback((id: string, open: boolean) => {
    setCommandEditorSectionOpen((prev) => (prev[id] === open ? prev : { ...prev, [id]: open }));
  }, []);
  const [, setUserVariables] = useState<Record<string, unknown>>({});
  const [tablerIcons, setTablerIcons] = useState<TablerIconOption[]>([]);
  const [cliCommands, setCliCommands] = useState<CliCommandOption[]>([]);
  const [appCommands, setAppCommands] = useState<AppCommandOption[]>([]);
  const [ribbonCommands, setRibbonCommands] = useState<RibbonCommandOption[]>([]);
  const [cliCommandSchemas, setCliCommandSchemas] = useState<Record<string, CliHelpSchema>>({});
  const [cliTree, setCliTree] = useState<CliCommandDocNode[]>([]);
  const [commandVariableOptions, setCommandVariableOptions] = useState<CommandVariableOption[]>([]);
  const [mcpJsonPath, setMcpJsonPath] = useState("");
  const [mcpServers, setMcpServers] = useState<McpServerForm[]>([]);
  const [mcpPingData, setMcpPingData] = useState<McpPingData | null>(null);
  const [pingingServerName, setPingingServerName] = useState<string | null>(null);
  const [pixlwiz, setPixlwiz] = useState<PixlwizGetReply | null>(null);
  const pixlwizRequest = useRef(0);
  const tanitReady = tanitAuthAvailable && pixlwizSessionState(pixlwiz) === "active";
  const [providerOauth, setProviderOauth] = useState<Record<string, ProviderOAuthStatus>>({});
  const [tools, setTools] = useState<ToolsSettings>({
    disabled_path_tools: [],
    mcp_tools_enabled: true,
    mcp_available: true,
    disabled_mcp_servers: [],
    disabled_mcp_tools: [],
  });
  const [allAgentToolIds, setAllAgentToolIds] = useState<string[]>([]);
  const [allAgentTools, setAllAgentTools] = useState<ToolEntry[]>([]);
  const [skillsSettings, setSkillsSettings] = useState<SkillsSettings>({
    enabled: true,
    roaming_enabled: true,
    workspace_enabled: true,
    pinned: [],
    disabled: [],
    roots: { roaming: "", workspace: "" },
    skills: [],
  });
  const [audioVideoSettings, setAudioVideoSettings] = useState<AudioVideoDeviceSettings>({
    audio_input_device: "",
    audio_output_device: "",
    video_capture_device: "",
    audio_input_source: "mic",
    desktop_audio_device: "",
    mic_gain: 1,
    desktop_gain: 1,
    absent_policy: "fallback_to_default",
  });
  const [audioVideoDevices, setAudioVideoDevices] = useState<AudioVideoDeviceLists | null>(null);
  const [voiceCommandSettings, setVoiceCommandSettings] = useState<VoiceCommandSettings>(
    normalizeVoiceCommandSettings(undefined),
  );
  const [kbsCommands, setKbsCommands] = useState<KeyboardShortcutCommand[]>([]);
  const [securityProfile, setSecurityProfile] = useState<SecurityProfile>("DEVELOPER");
  const [securityGrants, setSecurityGrants] = useState<CapabilityGrant[]>([]);
  const [securityError, setSecurityError] = useState<string>("");
  const [sandboxPaths, setSandboxPaths] = useState<SandboxUserPath[]>([]);
  const [appPathDirectories, setAppPathDirectories] = useState<AppPathDirectory[]>([]);
  const [bookmarks, setBookmarks] = useState<SettingsBookmark[]>([]);
  const directoriesReady = useRef(false);
  const providerModelsInflight = useRef(new Map<string, Promise<void>>());
  const routerModelsInflight = useRef(new Map<string, Promise<Array<{ id: string; label: string }> | undefined>>());
  const refreshScopeInflight = useRef(new Map<ModelRefreshScope, Promise<void>>());
  const tabLoadState = useRef({
    providers: false,
    chat: false,
    memory: false,
    oauth: false,
    mcp: false,
    tools: false,
    skills: false,
    commands: false,
    variables: false,
    pixlwiz: false,
    audio_video: false,
    keyboard_shortcuts: false,
    security: false,
    directories: false,
  });
  const [chatDataReady, setChatDataReady] = useState(false);

  useSettingsHostMessageBridge({
    onPixlwizAuth: (auth) => {
      if (!tanitAuthAvailable) return;
      ++pixlwizRequest.current;
      setPixlwiz(auth);
      if (pixlwizSessionState(auth) === "active") void refreshPixlwizStatus();
    },
    // Reopened after hideOnClose: refetch general so edits made by the owner
    // process (theme, language, use_native_editor…) are reflected. The host
    // only sends cweb_shown when the window was actually hidden before.
    onShown: () => {
      void reloadGeneral();
    },
  });

  useEffect(() => {
    if (routeTab == null) {
      navigateSettingsTab("general");
      return;
    }
    if (!isSettingsSectionAvailable(sectionAvailability, tab))
      navigateSettingsTab("general");
  }, [routeTab, tab, sectionAvailability]);

  useEffect(() => {
    const isInteractive = (el: EventTarget | null): boolean => {
      let node: HTMLElement | null = el instanceof HTMLElement ? el : null;
      while (node && node !== document.body) {
        const tag = node.tagName.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          tag === "button" ||
          tag === "a" ||
          node.isContentEditable
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!e.altKey || e.button !== 0) return;
      if (isInteractive(e.target)) return;
      e.preventDefault();
      postBeginMove();
    };

    document.addEventListener("mousedown", onMouseDown, true);
    return () => document.removeEventListener("mousedown", onMouseDown, true);
  }, []);

  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible")
        return;
      if (!seenSettingsVisible.current) {
        seenSettingsVisible.current = true;
        return;
      }
      // hideOnClose keeps this SPA alive. A leftover save/refresh must not
      // leave the footer OK stuck on "...". Grants live in the in-process
      // settings store, so re-read them whenever this window is shown.
      setBusy(false);
      if (tab === "security")
        void ensureSecurityLoaded();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [tab]);

  useEffect(() => {
    let mounted = true;
    setBusy(true);
    Promise.all([
      rpc<GeneralGetReply>("settingsGeneralGet"),
      rpc<WorkbenchGetReply>("settingsWorkbenchGet"),
    ])
      .then(([g, wb]) => {
        if (!mounted) return;
        const generalSettings = normalizeGeneralSettings(g.general);
        const effectiveLanguage = devLanguageOverride ?? (generalSettings.display_language || "en").toLowerCase();
        setGeneral(devLanguageOverride ? { ...generalSettings, display_language: devLanguageOverride } : generalSettings);
        setPolicyDefaultFolder(typeof g.policy_default_folder === "string" ? g.policy_default_folder : "");
        setPolicyTempDirectory(typeof g.policy_temp_directory === "string" ? g.policy_temp_directory : "");
        setDefaultConfigDir(typeof g.default_config_dir === "string" ? g.default_config_dir : "");
        setConfigDirReadOnly(g.config_dir_read_only === true);
        setEffectiveConfigDir(typeof g.effective_config_dir === "string" ? g.effective_config_dir : "");
        setEffectiveTempDir(typeof g.effective_temp_dir === "string" ? g.effective_temp_dir : "");
        setEffectiveModelsDir(typeof g.effective_models_dir === "string" ? g.effective_models_dir : "");
        setExeDirectory(typeof g.exe_directory === "string" ? g.exe_directory : "");
        setCloudStorageKeyPath(typeof g.cloudStorageKeyPath === "string" ? g.cloudStorageKeyPath : "");
        setLang(effectiveLanguage);
        setGeneralReady(true);
        applyThemeFromGeneral(generalSettings.theme);
        setWorkbench(normalizeWorkbenchSettings(wb));
        if (typeof wb.sound_notifications_enabled === "boolean")
          setSoundNotificationsEnabled(wb.sound_notifications_enabled);
        const slot = (wb as Record<string, unknown>)["active_slot"];
        if (isWorkbenchSlot(slot))
          setActiveWorkbench(slot);
        const def = (wb as Record<string, unknown>)["default_slot"];
        if (isWorkbenchSlot(def))
          setDefaultWorkbench(def);
      })
      .catch((e) => {
        if (!mounted) return;
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  async function saveTools() {
    if (!homeLlmToolsAvailable) return;
    await rpc<unknown>("settingsToolsSave", tools);
  }

  async function saveSkills() {
    if (!homeLlmSkillsAvailable) return;
    await rpc<unknown>("settingsSkillsSave", {
      enabled: skillsSettings.enabled,
      roaming_enabled: skillsSettings.roaming_enabled,
      workspace_enabled: skillsSettings.workspace_enabled,
      pinned: skillsSettings.pinned,
      disabled: skillsSettings.disabled,
    });
  }

  async function refreshSkills() {
    const s = await rpc<SkillsSettings>("settingsSkillsGet");
    setSkillsSettings({
      enabled: s.enabled !== false,
      roaming_enabled: s.roaming_enabled !== false,
      workspace_enabled: s.workspace_enabled !== false,
      pinned: Array.isArray(s.pinned) ? s.pinned : [],
      disabled: Array.isArray(s.disabled) ? s.disabled : [],
      roots: s.roots || { roaming: "", workspace: "" },
      skills: Array.isArray(s.skills) ? s.skills : [],
    });
  }

  const readSkill = useCallback(async (path: string) => {
    const data = await rpc<{ content?: string }>("settingsSkillsRead", { path });
    return typeof data.content === "string" ? data.content : "";
  }, []);

  async function searchSkillHub(query: string, searchId: number) {
    const data = await rpc<unknown>("settingsSkillsSearch", { query, limit: 20, search_id: searchId });
    return skillHubHits(data);
  }

  function cancelSkillHub(searchId: number) {
    void rpc<unknown>("settingsSkillsSearchCancel", { search_id: searchId });
  }

  const readSkillHub = useCallback(async (skillId: string) => {
    const data = await rpc<{ markdown?: string }>("settingsSkillsDetail", { skill_id: skillId });
    return typeof data.markdown === "string" ? data.markdown : "";
  }, []);

  async function installSkillHub(skillId: string, force?: boolean) {
    const data = await rpc<{ shadowed_by_workspace?: boolean }>("settingsSkillsAdd", {
      skill_id: skillId,
      force: force === true,
    });
    await refreshSkills();
    return { shadowed: data.shadowed_by_workspace === true };
  }

  async function removeRoamingSkill(name: string) {
    await rpc<unknown>("settingsSkillsRemove", { name });
    await refreshSkills();
  }

  const renderSkillMarkdown = useCallback(
    (markdown: string, hrefBase?: string) => (
      <SettingsMarkdown markdown={markdown} hrefBase={hrefBase} />
    ),
    [],
  );

  function toggleSkillPinned(name: string, checked: boolean) {
    const key = normalizeSkillName(name);
    setSkillsSettings((s) => {
      const set = new Set((s.pinned || []).map(normalizeSkillName));
      if (checked) set.add(key);
      else set.delete(key);
      return { ...s, pinned: Array.from(set) };
    });
  }

  function toggleSkillDisabled(name: string, checked: boolean) {
    const key = normalizeSkillName(name);
    setSkillsSettings((s) => {
      const set = new Set((s.disabled || []).map(normalizeSkillName));
      if (checked) set.add(key);
      else set.delete(key);
      return { ...s, disabled: Array.from(set) };
    });
  }

  async function refreshPixlwizStatus() {
    if (!tanitAuthAvailable)
      return;
    const request = ++pixlwizRequest.current;
    setError("");
    try {
      const data = await rpc<PixlwizGetReply>("settingsPixlwizGet");
      if (request === pixlwizRequest.current) setPixlwiz(data);
    } catch (e) {
      if (request !== pixlwizRequest.current) return;
      setPixlwiz({ read_ok: false });
      setError(e instanceof Error ? e.message : tr.pixlwizStatusFailed);
    }
  }

  async function pixlwizLogin(browser?: { browserId: string; profileId: string }) {
    setBusy(true);
    setError("");
    try {
      await rpc<{ started: boolean }>("settingsPixlwizLogin", browser ?? {});
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.pixlwizStatusFailed);
    } finally {
      setBusy(false);
    }
  }

  async function pixlwizLogout() {
    setBusy(true);
    setError("");
    try {
      await rpc<unknown>("settingsPixlwizLogout");
      await refreshPixlwizStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.pixlwizStatusFailed);
    } finally {
      setBusy(false);
    }
  }

  const localeInfo = useMemo(() => getLocaleInfo(lang), [lang]);
  const tr = useMemo(() => getTranslation(localeInfo.locale), [localeInfo.locale]);
  useEffect(() => {
    document.documentElement.lang = localeInfo.locale;
    document.documentElement.dir = localeInfo.dir;
  }, [localeInfo]);
  useEffect(() => installOsDefaultLinkClicks(), []);
  useEffect(() => {
    applyUiFontSize(general.font_size_extra_pt);
  }, [general.font_size_extra_pt]);

  const wizardSession = useRef(false);
  const wizardOpenedDirect = useRef(false);
  const wizardLangAtEntry = useRef(lang);
  useEffect(() => {
    if (tab !== "wizard") return;
    const query = window.location.hash.split("?")[1] ?? "";
    if (new URLSearchParams(query).get("from") === "command")
      wizardOpenedDirect.current = true;
  }, [tab]);
  useEffect(() => {
    if (tab !== "wizard") {
      wizardSession.current = false;
      return;
    }
    if (!generalReady || wizardSession.current) return;
    wizardSession.current = true;
    wizardLangAtEntry.current = lang;
    setWizardPage(0);
    setWizardDraft({
      display_language: general.display_language,
      font_size_extra_pt: general.font_size_extra_pt,
      presets: defaultWizardPresets(),
      voice: defaultWizardVoice(),
      localPreset: false,
      localPicks: {},
    });
  }, [tab, generalReady, general.display_language, general.font_size_extra_pt, lang]);
  useEffect(() => {
    hostPost({ t: "settings_wizard_frame", active: tab === "wizard" });
  }, [tab]);
  useEffect(() => {
    if (tab !== "wizard" || !generalReady) {
      if (tab !== "wizard") {
        setWizardApps({ claude: { status: "idle", path: "" }, codex: { status: "idle", path: "" } });
        setWizardCreds({ loaded: false, openrouter: false, openai: false });
        setWizardExistingNames([]);
      }
      return;
    }
    let cancel = false;
    const creds = (async () => {
      let providers: ProviderSettingsRow[] = [];
      try {
        const got = await rpc<ProviderSettingsGetReply>("settingsProvidersGet");
        providers = (got.providers || []).filter((row) => isProviderAllowedByPolicy(appFeatures, gpoSettings, row.id));
        if (!cancel) {
          setRows(providers);
          if (got.license) setLicenseGate(got.license);
          setSettingsPath(got.settingsPath || "");
          tabLoadState.current.providers = true;
        }
      } catch {
        providers = [];
      }
      let openrouter = false;
      let openai = false;
      for (const row of providers) {
        if (row.id === "openai" && (row.apiKey.trim() || row.hasOAuthToken)) openai = true;
        if (row.id === "openrouter" && (row.apiKey.trim() || row.hasOAuthToken)) openrouter = true;
      }
      if (!openrouter) {
        try {
          const data = await rpc<ProviderOAuthStatus>("settingsProviderOAuthGet", { providerId: "openrouter" });
          openrouter = !!data.hasToken;
          if (!cancel) setProviderOauth((prev) => ({ ...prev, openrouter: data }));
        } catch {
          openrouter = false;
        }
      }
      if (!cancel && tanitAuthAvailable) await refreshPixlwizStatus();
      let names: string[] = [];
      try {
        const cp = await rpc<ChatPresetsGetReply<ChatPreset>>("settingsChatPresetsGet");
        names = (cp.presets || []).map((preset) => preset.name);
        if (!cancel && !tabLoadState.current.chat) setChatPresets(cp.presets || []);
      } catch {
        names = [];
      }
      if (!cancel) {
        setWizardCreds({ loaded: true, openrouter, openai });
        setWizardExistingNames(names);
      }
    })();
    void (async () => {
      if (!cancel) {
        setWizardApps({ claude: { status: "searching", path: "" }, codex: { status: "idle", path: "" } });
      }
      let extraPaths: string[] = [];
      try {
        const data = await rpc<{ directories: AppPathDirectory[] }>("settingsAppPathDirectoriesGet");
        const dirs = normalizeAppPathDirectories(data.directories);
        extraPaths = dirs.map((row) => row.path);
        let loadedBookmarks: SettingsBookmark[] | null = null;
        try {
          const bookmarkData = await rpc<{ bookmarks: SettingsBookmark[] }>("settingsBookmarksGet");
          loadedBookmarks = normalizeSettingsBookmarks(bookmarkData.bookmarks);
        } catch {
          loadedBookmarks = null;
        }
        if (!cancel) {
          setAppPathDirectories(dirs);
          if (loadedBookmarks) {
            setBookmarks(loadedBookmarks);
            directoriesReady.current = true;
            tabLoadState.current.directories = true;
          }
        }
      } catch {
        extraPaths = [];
      }
      const find = async (query: string) => {
        const reply = await rpc<ResolveApplicationReply>("settingsResolveApplication", {
          query,
          intent: "application",
          all: true,
          extraPaths,
        });
        return wizardAppPath(reply.results, query);
      };
      let claudePath = "";
      try {
        claudePath = await find("claude");
      } catch {
        claudePath = "";
      }
      if (cancel) return;
      setWizardApps({
        claude: claudePath ? { status: "found", path: claudePath } : { status: "missing", path: "" },
        codex: { status: "searching", path: "" },
      });
      let codexPath = "";
      try {
        codexPath = await find("codex");
      } catch {
        codexPath = "";
      }
      if (cancel) return;
      setWizardApps((prev) => ({
        ...prev,
        codex: codexPath ? { status: "found", path: codexPath } : { status: "missing", path: "" },
      }));
      await creds;
    })();
    return () => {
      cancel = true;
    };
  }, [tab, generalReady]);
  const providerModelOptions = useMemo(
    () => buildProviderModelOptionState({ rows, chat, recentByKey, runtimeProviderModels, runtimeRouterModels, localVlmModels, localWhisperModels }),
    [rows, chat, recentByKey, runtimeProviderModels, runtimeRouterModels, localVlmModels, localWhisperModels],
  );
  const {
    providerOptions,
    effectivePlannerRouter,
    effectiveSecurityRouter,
    chatModelTypeahead,
    plannerModelTypeahead,
    securityModelTypeahead,
    realtimeModelOptions,
    liveModelOptions,
    imageModelTypeahead,
    visionModelTypeahead,
    videoModelTypeahead,
    ocrModelTypeahead,
    sttModelTypeahead,
    ttsModelTypeahead,
    ttsVoiceTypeahead,
    customCommandProviderOptions,
    customCommandRouterOptions,
    customCommandModelOptionsByProvider,
    customCommandScopedModelOptionsByProvider,
    customCommandRouterModelOptionsByProvider,
    customCommandProviderDefaults,
  } = providerModelOptions;

  const providerPolicyId = (providerId: string) => providerId === "gemini" ? "google" : providerId;
  const availableProviderIds = useMemo(() => new Set(rows.map((row) => row.id)), [rows]);
  const cloudProviderAvailable = (providerId: string, baseUrl = "") => {
    const policyId = providerPolicyId(providerId);
    if (!isProviderAllowedByLicense(licenseGate, policyId, baseUrl))
      return false;
    if (policyId === "custom")
      return isProviderAllowedByPolicy(appFeatures, gpoSettings, policyId);
    return availableProviderIds.has(policyId) && isProviderAllowedByPolicy(appFeatures, gpoSettings, policyId);
  };
  const routerOptions = useMemo(
    () => ROUTER_OPTIONS.filter((option) => {
      if (option.id === "llama")
        return chatPresetCapabilities.llama;
      if (!isRouterAllowedByLicense(licenseGate, option.id, chat.base_url))
        return false;
      return cloudProviderAvailable(option.id, chat.base_url);
    }),
    [availableProviderIds, appFeatures, gpoSettings, chatPresetCapabilities.llama, licenseGate, chat.base_url],
  );
  const realtimeRouterOptions = useMemo(
    () => REALTIME_ROUTER_OPTIONS.filter((option) => {
      if (!isRouterAllowedByLicense(licenseGate, option.id, chat.base_url))
        return false;
      return cloudProviderAvailable(option.id, chat.base_url);
    }),
    [availableProviderIds, appFeatures, gpoSettings, licenseGate, chat.base_url],
  );
  const liveRouterOptions = useMemo(
    () => LIVE_ROUTER_OPTIONS.filter((option) => {
      if (!isRouterAllowedByLicense(licenseGate, option.id, chat.base_url))
        return false;
      return cloudProviderAvailable(option.id, chat.base_url);
    }),
    [availableProviderIds, appFeatures, gpoSettings, licenseGate, chat.base_url],
  );
  const ocrProviderOptions = useMemo(
    () => OCR_PROVIDER_OPTIONS.filter((option) => {
      if (!option.id) return true;
      if (option.id === "llama") return chatPresetCapabilities.llama;
      if (option.id === "onnx") return chatPresetCapabilities.onnx;
      return cloudProviderAvailable(option.id);
    }),
    [availableProviderIds, appFeatures, gpoSettings, chatPresetCapabilities.llama, chatPresetCapabilities.onnx, licenseGate],
  );
  const sttProviderOptions = useMemo(
    () => STT_PROVIDER_OPTIONS.filter((option) => {
      if (option.id === "whisper") return chatPresetCapabilities.whisper;
      if (option.id === "windows") return true;
      return cloudProviderAvailable(option.id);
    }),
    [availableProviderIds, appFeatures, gpoSettings, chatPresetCapabilities.whisper, licenseGate],
  );
  const voiceSttModelOptions = useMemo(() => {
    const provider = voiceCommandSettings.provider || chat.stt_provider || "tanit";
    if (provider === "whisper" && localWhisperModels.length) {
      return localWhisperModels
        .map((model) => {
          const id = (model.id || model.value || "").trim();
          return id ? { id, label: (model.label || id).trim() || id } : null;
        })
        .filter((model): model is ProviderOption => !!model);
    }
    return STT_MODEL_OPTIONS[provider] || STT_MODEL_OPTIONS.tanit;
  }, [voiceCommandSettings.provider, chat.stt_provider, localWhisperModels]);
  const ttsProviderOptions = useMemo(
    () => TTS_PROVIDER_OPTIONS.filter((option) => {
      if (option.id === "vibevoice") return chatPresetCapabilities.vibevoice;
      if (option.id === "moss") return chatPresetCapabilities.moss;
      if (option.id === "windows") return true;
      return cloudProviderAvailable(option.id);
    }),
    [availableProviderIds, appFeatures, gpoSettings, chatPresetCapabilities.vibevoice, chatPresetCapabilities.moss, licenseGate],
  );

  const cloudMediaProviderOptions = useCallback((slot: MediaCloudProviderSlot) => {
    const allowed = new Set(mediaCloudProviderIds(slot));
    return providerOptions.filter(
      (provider) => allowed.has(provider.id) && cloudProviderAvailable(provider.id),
    );
  }, [providerOptions, appFeatures, gpoSettings, licenseGate, availableProviderIds]);

  const imageCloudProviderOptions = useMemo(
    () => cloudMediaProviderOptions("image"),
    [cloudMediaProviderOptions],
  );
  const visionCloudProviderOptions = useMemo(
    () => cloudMediaProviderOptions("vision"),
    [cloudMediaProviderOptions],
  );
  const videoCloudProviderOptions = useMemo(
    () => cloudMediaProviderOptions("video"),
    [cloudMediaProviderOptions],
  );
  const ocrCloudProviderOptions = useMemo(
    () => cloudMediaProviderOptions("ocr"),
    [cloudMediaProviderOptions],
  );

  // Local VLM provider option shown in image / vision / video / ocr provider selects.
  const localMediaProviders = useMemo(
    () => chatPresetCapabilities.llama
      ? MEDIA_PROVIDER_LOCAL_OPTIONS.map((o) => ({ id: o.id, name: o.label }))
      : [],
    [chatPresetCapabilities.llama],
  );

  function onProviderField(id: string, field: "apiKey" | "baseUrl" | "authMode", value: string) {
    if (rows.find((r) => r.id === id)?.trialLocked) return;
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  function chatLicenseBlockedMessage(next: ChatSettings): string | null {
    const baseUrl = next.base_url || "";
    const checks: Array<[string, string]> = [
      ["router", next.router],
      ["realtime router", next.realtime_router],
      ["live router", next.live_router],
    ];
    if (next.planner_router)
      checks.push(["planner router", next.planner_router]);
    if (next.security_router)
      checks.push(["security router", next.security_router]);
    for (const [label, router] of checks) {
      if (!isRouterAllowedByLicense(licenseGate, router, baseUrl))
        return `Trial ended: ${label} "${router}" is not available. Use Tanit or a localhost endpoint.`;
    }
    const providerChecks: Array<[string, string]> = [
      ["image provider", next.image_provider],
      ["vision provider", next.image_recognition_provider],
      ["video provider", next.video_provider],
      ["OCR provider", next.ocr_provider],
      ["STT provider", next.stt_provider],
      ["TTS provider", next.tts_provider],
    ];
    for (const [label, providerId] of providerChecks) {
      if (!providerId) continue;
      if (!isProviderAllowedByLicense(licenseGate, providerId, baseUrl))
        return `Trial ended: ${label} "${providerId}" is not available. Use Tanit or local models.`;
    }
    return null;
  }

  function onChatField<K extends keyof ChatSettings>(key: K, value: ChatSettings[K]) {
    setChat((prev) => ({ ...prev, [key]: value }));
  }

  function openaiNeedsKey(): boolean {
    const row = rows.find((r) => r.id === "openai");
    if (!row) return false;
    return !row.apiKey.trim() && !row.hasOAuthToken;
  }

  async function fetchProviderModels(
    providerId: string,
    force = false,
    collectionSlugOverride?: string,
    mediaScopeOverride?: "image" | "vision" | "video" | "ocr" | "tts" | "stt",
  ) {
    if (skipProviderModelsFetch(providerId)) return;
    if (providerId === "openai" && openaiNeedsKey()) return;
    const scope = mediaScopeOverride
      ?? (providerId === chat.image_provider
        ? "image"
        : providerId === chat.image_recognition_provider
          ? "vision"
          : providerId === chat.video_provider
            ? "video"
            : providerId === chat.ocr_provider
              ? "ocr"
              : undefined);
    const replicateScope = scope === "image" || scope === "vision" || scope === "video" ? scope : undefined;
    const collectionSlug = collectionSlugOverride
      ?? (providerId === "replicate" && replicateScope ? replicateCollectionByScope[replicateScope] : undefined);
    const inflightKey = providerModelsFetchKey(providerId, force, collectionSlug, scope);
    const existing = providerModelsInflight.current.get(inflightKey);
    if (existing) {
      return existing;
    }
    const task = (async () => {
      try {
        const data = await rpc<ProviderModelsGetReply>("settingsProviderModelsGet", {
          providerId,
          forceRefresh: force,
          ...(collectionSlug ? { collectionSlug } : {}),
          ...(scope ? { scope } : {}),
        });
        setRuntimeProviderModels((prev) => ({
          ...prev,
          [providerModelCacheKey(providerId, scope)]: data.models || [],
        }));
        settingsLog("info", "fetchProviderModels:done", {
          inflightKey,
          providerId,
          scope,
          models: (data.models || []).length,
        });
      } catch (e) {
        if (isUnsupportedProviderModelsError(e) && providerUsesRouterModelCatalog(providerId)) {
          try {
            const models = await fetchRouterModelsCatalog(rpc, providerId, force);
            setRuntimeProviderModels((prev) => ({
              ...prev,
              [providerModelCacheKey(providerId, scope)]: models.map((m) => ({
                id: m.id,
                label: m.label ?? m.id,
                outputModalities: Array.isArray((m as { outputModalities?: string[] }).outputModalities)
                  ? (m as { outputModalities?: string[] }).outputModalities
                  : undefined,
              })),
            }));
            settingsLog("info", "fetchProviderModels:router-fallback", {
              inflightKey,
              providerId,
              scope,
              models: models.length,
            });
            return;
          } catch (re) {
            settingsLog("error", "fetchProviderModels:router-fallback-error", {
              inflightKey,
              providerId,
              error: re instanceof Error ? re.message : String(re),
            });
            return;
          }
        }
        if (isUnsupportedProviderModelsError(e)) {
          settingsLog("info", "fetchProviderModels:unsupported-skip", { inflightKey, providerId });
          return;
        }
        settingsLog("error", "fetchProviderModels:error", {
          inflightKey,
          providerId,
          error: e instanceof Error ? e.message : String(e),
        });
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        providerModelsInflight.current.delete(inflightKey);
      }
    })();
    providerModelsInflight.current.set(inflightKey, task);
    return task;
  }

  async function fetchRouterModels(routerId: string, force = false) {
    if (!routerId) return;
    if (routerId === "openai" && openaiNeedsKey()) return;
    const baseUrl = isCustomChatRouter(routerId) ? chat.base_url : "";
    const inflightKey = `${routerId}:${baseUrl}:${force ? "1" : "0"}`;
    const existing = routerModelsInflight.current.get(inflightKey);
    if (existing) {
      return existing;
    }
    const task = (async () => {
      try {
        const models = await fetchRouterModelsCatalog(rpc, routerId, force, baseUrl);
        const options = models.map((m) => ({ id: m.id, label: m.label ?? m.id }));
        setRuntimeRouterModels((prev) => ({
          ...prev,
          [routerId]: options,
        }));
        settingsLog("info", "fetchRouterModels:done", {
          inflightKey,
          routerId,
          models: options.length,
        });
        return options;
      } catch (e) {
        settingsLog("error", "fetchRouterModels:error", {
          inflightKey,
          routerId,
          error: e instanceof Error ? e.message : String(e),
        });
        setError(e instanceof Error ? e.message : String(e));
        return undefined;
      } finally {
        routerModelsInflight.current.delete(inflightKey);
      }
    })();
    routerModelsInflight.current.set(inflightKey, task);
    return task;
  }

  /** Image / vision / video / OCR: live catalog via settingsProviderModelsGet (scope-aware for OpenRouter). */
  async function loadMediaProviderModels(
    providerId: string,
    force = false,
    collectionSlugOverride?: string,
    mediaScope?: "image" | "vision" | "video" | "ocr" | "tts" | "stt",
  ) {
    if (!providerId) return;
    if (providerId === "llama") {
      await fetchLocalVlmModels();
      return;
    }
    if (skipProviderModelsFetch(providerId)) return;
    await fetchProviderModels(providerId, force, collectionSlugOverride, mediaScope);
  }

  async function refreshModelScope(scope: ModelRefreshScope) {
    const existing = refreshScopeInflight.current.get(scope);
    if (existing) {
      return existing;
    }
    const refreshStarted = Date.now();
    const task = (async () => {
      setRefreshingModelScopes((prev) => ({ ...prev, [scope]: true }));
      setError("");
      try {
        if (scope === "router") {
          if (chat.router) await fetchRouterModels(chat.router, true);
        } else if (scope === "planner") {
          // Refresh against the effective planner router (falls back to the main router when
          // `planner_router` is empty / "inherit from chat").
          const target = chat.planner_router || chat.router;
          if (target) await fetchRouterModels(target, true);
        } else if (scope === "security") {
          // Refresh against the effective SecurityAgent router:
          // security override -> planner override -> main chat router.
          const target = chat.security_router || chat.planner_router || chat.router;
          if (target) await fetchRouterModels(target, true);
        } else if (scope === "realtime") {
          if (chat.realtime_router) await fetchRouterModels(chat.realtime_router, true);
        } else if (scope === "live") {
          if (chat.live_router) await fetchRouterModels(chat.live_router, true);
        } else {
          const providerId = providerIdForModelScope(scope, chat);
          if (!providerId) return;
          const replicateScope = (scope === "image" || scope === "vision" || scope === "video") ? scope : undefined;
          const collectionSlug = providerId === "replicate" && replicateScope ? replicateCollectionByScope[replicateScope] : undefined;
          const mediaScope = scope === "ocr" ? "ocr" : replicateScope;
          await loadMediaProviderModels(providerId, true, collectionSlug, mediaScope);
        }
        settingsLog("info", "refreshModelScope:done", { scope, ms: Date.now() - refreshStarted });
      } catch (e) {
        settingsLog("error", "refreshModelScope:error", {
          scope,
          ms: Date.now() - refreshStarted,
          error: e instanceof Error ? e.message : String(e),
        });
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setRefreshingModelScopes((prev) => ({ ...prev, [scope]: false }));
      }
    })();
    refreshScopeInflight.current.set(scope, task);
    try {
      await task;
    } finally {
      refreshScopeInflight.current.delete(scope);
    }
  }

  function ModelRefreshButton({ scope }: { scope: ModelRefreshScope }) {
    const busy = refreshingModelScopes[scope];
    return (
      <button
        className={`btn pm-refresh-btn${busy ? " is-spinning" : ""}`}
        type="button"
        onClick={() => void refreshModelScope(scope)}
        disabled={busy}
        aria-busy={busy}
        title={busy ? "Refreshing models…" : "Refresh models"}
      >
        ↻
      </button>
    );
  }

  async function refreshProviderOAuth(providerId: string) {
    try {
      const data = await rpc<ProviderOAuthStatus>("settingsProviderOAuthGet", { providerId });
      setProviderOauth((prev) => ({ ...prev, [providerId]: data }));
      setRows((prev) =>
        prev.map((r) => (r.id === providerId ? { ...r, hasOAuthToken: !!data.hasToken } : r)),
      );
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }

  async function loginProviderOAuth(providerId: string, browser?: { browserId: string; profileId: string }) {
    try {
      await rpc<{ message?: string }>("settingsProviderOAuthLogin", { providerId, ...(browser ?? {}) });
      const deadline = Date.now() + 5 * 60 * 1000;
      for (;;) {
        const data = await refreshProviderOAuth(providerId);
        if (!data.loginInProgress) {
          if (data.lastError) setError(data.lastError);
          break;
        }
        if (Date.now() >= deadline) {
          setError("OAuth login timed out");
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function logoutProviderOAuth(providerId: string) {
    try {
      await rpc<unknown>("settingsProviderOAuthLogout", { providerId });
      await refreshProviderOAuth(providerId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function fetchReplicateCollections(force = false) {
    try {
      const data = await rpc<ReplicateCollectionsReply>("settingsReplicateCollectionsGet", { forceRefresh: force });
      const cols = (data.collections || []).filter((c) => !!c.slug);
      setReplicateCollections(cols);
      settingsLog("info", "fetchReplicateCollections:done", { force, collections: cols.length });
    } catch (e) {
      settingsLog("error", "fetchReplicateCollections:error", {
        force,
        error: e instanceof Error ? e.message : String(e),
      });
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function resolveReplicateCollectionFromModel(scope: "image" | "vision" | "video", modelSlug: string) {
    if (!modelSlug) return;
    try {
      const data = await rpc<ReplicateResolveCollectionReply>("settingsReplicateResolveCollection", { modelSlug });
      if (!data.collection) return;
      setReplicateCollectionByScope((prev) => ({ ...prev, [scope]: data.collection || prev[scope] }));
    } catch {
      // best effort
    }
  }

  function onReplicateCollectionChange(scope: "image" | "vision" | "video", slug: string) {
    setReplicateCollectionByScope((prev) => ({ ...prev, [scope]: slug || "official" }));
    const providerId = scope === "image" ? chat.image_provider : scope === "vision" ? chat.image_recognition_provider : chat.video_provider;
    if (providerId === "replicate") {
      void fetchProviderModels(providerId, true, slug, scope);
    }
  }

  function resetTabLoadState() {
    tabLoadState.current = {
      providers: false,
      chat: false,
      memory: false,
      oauth: false,
      mcp: false,
      tools: false,
      skills: false,
      commands: false,
      variables: false,
      pixlwiz: false,
      audio_video: false,
      keyboard_shortcuts: false,
      security: false,
    };
    setChatDataReady(false);
  }

  async function ensureProvidersLoaded() {
    if (tabLoadState.current.providers) return;
    const p = await rpc<ProviderSettingsGetReply>("settingsProvidersGet");
    setRows((p.providers || []).filter((row) => isProviderAllowedByPolicy(appFeatures, gpoSettings, row.id)));
    if (p.license) setLicenseGate(p.license);
    setSettingsPath(p.settingsPath || "");
    tabLoadState.current.providers = true;
    if (tanitAuthAvailable && !tabLoadState.current.pixlwiz) {
      tabLoadState.current.pixlwiz = true;
      await refreshPixlwizStatus();
    }
  }

  function applyChatPresetToState(p: ChatPreset) {
    setPresetRunner(normalizeAgentRunnerPreset(p.runner));
    setPresetAddTanitMcpServer(p.add_tanit_mcp_server !== false);
    setPresetYolo(chatPresetYoloEnabled(p.consent_ui));
    setPresetLoadAgentMd(p.load_agent_md !== false);
    setChat(normalizeChatSettings(p.chat));
    const presetTools = p.tools;
    if (homeLlmToolsAvailable) {
      setTools((prev) => ({
        disabled_path_tools: Array.isArray(presetTools?.disabled_path_tools) ? presetTools.disabled_path_tools : [],
        mcp_tools_enabled: !presetTools || presetTools.mcp_tools_enabled !== false,
        mcp_available: prev.mcp_available,
        disabled_mcp_servers: Array.isArray(presetTools?.disabled_mcp_servers) ? presetTools.disabled_mcp_servers : [],
        disabled_mcp_tools: Array.isArray(presetTools?.disabled_mcp_tools) ? presetTools.disabled_mcp_tools : [],
      }));
      if (presetTools)
        tabLoadState.current.tools = true;
    }
    if (homeLlmSkillsAvailable) {
      setSkillsSettings((prev) => ({
        ...prev,
        enabled: !p.skills || p.skills.enabled !== false,
        roaming_enabled: !p.skills || p.skills.roaming_enabled !== false,
        workspace_enabled: !p.skills || p.skills.workspace_enabled !== false,
        pinned: Array.isArray(p.skills?.pinned) ? p.skills.pinned : [],
        disabled: Array.isArray(p.skills?.disabled) ? p.skills.disabled : [],
      }));
      if (p.skills)
        tabLoadState.current.skills = true;
    }
  }

  async function ensureChatLoaded(): Promise<ChatSettings | undefined> {
    if (tabLoadState.current.chat) return chat;
    const [c, cp] = await Promise.all([
      rpc<ChatSettingsGetReply>("settingsChatGet"),
      rpc<ChatPresetsGetReply<ChatPreset>>("settingsChatPresetsGet").catch(() => ({ presets: [] })),
    ]);
    const presets = cp.presets || [];
    setChatPresets(presets);
    const wantedPresetId = presetSettingsIdFromHash() || selectedPresetId;
    const selected = (wantedPresetId ? presets.find((p) => p.id === wantedPresetId) : undefined)
      || presets.find((p) => p.isDefault === true || p.is_default === true)
      || presets.find((p) => p.name.trim().toLowerCase() === "default" || p.id.trim().toLowerCase() === "default")
      || presets[0];
    if (selected) {
      setSelectedPresetId(selected.id);
      setPresetName(selected.name);
      applyChatPresetToState(selected);
    } else {
      setSelectedPresetId("");
      setPresetName("");
      setChat(normalizeChatSettings(c.chat));
    }
    const l = (c.displayLanguage || "").toLowerCase();
    if (!devLanguageOverride && l) setLang(l);
    if (c.license) setLicenseGate(c.license);
    tabLoadState.current.chat = true;
    setChatDataReady(true);
    return c.chat;
  }

  async function fetchLocalVlmModels() {
    try {
      const reply = await rpc<LocalVlmModelsReply>("settingsLocalVlmModelsGet");
      setLocalVlmModels(Array.isArray(reply.models) ? reply.models : []);
    } catch {
      // Local VLMs unavailable — keep current list.
    }
  }

  async function fetchLocalWhisperModels() {
    try {
      const reply = await rpc<LocalWhisperModelsReply>("settingsLocalWhisperModelsGet");
      setLocalWhisperModels(Array.isArray(reply.models) ? reply.models : []);
    } catch {
      // Local whisper catalog unavailable — keep current list / static fallback.
    }
  }

  async function ensureOauthLoaded() {
    if (tabLoadState.current.oauth) return;
    tabLoadState.current.oauth = true;
    await Promise.all([
      refreshProviderOAuth("openrouter"),
      refreshProviderOAuth("openai"),
    ]);
  }

  async function ensureMcpLoaded() {
    if (!mcpClientAvailable || tabLoadState.current.mcp) return;
    tabLoadState.current.mcp = true;
    try {
      const m = await rpc<McpGetReply>("settingsMcpGet");
      setMcpJsonPath(m.mcpJsonPath || "");
      const entries = Object.entries(m.mcpServers || {});
      const forms = entries.map(([name, cfg]) => mcpServerConfigToForm(name, cfg));
      setMcpServers(forms.length ? forms : [makeMcpServerForm()]);
      const cached = parseMcpPingData(m.probe);
      if (cached && cached.servers.length > 0)
        setMcpPingData(cached);
    } catch {
      setMcpServers((prev) => (prev.length ? prev : [makeMcpServerForm()]));
    }
  }

  async function ensureToolsLoaded() {
    if (!homeLlmToolsAvailable) return;
    const policyAlreadyLoaded = tabLoadState.current.tools;
    const needsCatalog = allAgentToolIds.length === 0;
    if (policyAlreadyLoaded && !needsCatalog) {
      return;
    }
    const t = await rpc<ToolsSettings>("settingsToolsGet");
    const toolEntries = Array.isArray(t.tools)
      ? t.tools.filter((tool): tool is { name: string; description?: string; group?: string } =>
          typeof tool?.name === "string" && tool.name.trim().length > 0)
      : [];
    const toolIds = toolEntries.map((e) => e.name);
    settingsLog(toolIds.length ? "info" : "error", "toolsTab:catalog", {
      tools: toolIds.length,
      catalogError: t.catalog_error || "",
      disabledPathTools: Array.isArray(t.disabled_path_tools) ? t.disabled_path_tools.length : -1,
    });
    if (!toolIds.length)
      setError(t.catalog_error || "Path tool catalog is empty; see settings log for settingsToolsGet payload.");
    setAllAgentToolIds(toolIds);
    setAllAgentTools(toolEntries);
    if (!policyAlreadyLoaded) {
      setTools({
        disabled_path_tools: Array.isArray(t.disabled_path_tools) ? t.disabled_path_tools : [],
        mcp_tools_enabled: t.mcp_tools_enabled !== false,
        mcp_available: t.mcp_available !== false,
        disabled_mcp_servers: Array.isArray(t.disabled_mcp_servers) ? t.disabled_mcp_servers : [],
        disabled_mcp_tools: Array.isArray(t.disabled_mcp_tools) ? t.disabled_mcp_tools : [],
      });
      tabLoadState.current.tools = true;
    }
  }

  async function ensureSkillsLoaded() {
    if (!homeLlmSkillsAvailable || tabLoadState.current.skills) return;
    tabLoadState.current.skills = true;
    const s = await rpc<SkillsSettings>("settingsSkillsGet");
    setSkillsSettings({
      enabled: s.enabled !== false,
      roaming_enabled: s.roaming_enabled !== false,
      workspace_enabled: s.workspace_enabled !== false,
      pinned: Array.isArray(s.pinned) ? s.pinned : [],
      disabled: Array.isArray(s.disabled) ? s.disabled : [],
      roots: s.roots || { roaming: "", workspace: "" },
      skills: Array.isArray(s.skills) ? s.skills : [],
    });
  }

  async function ensurePixlwizLoaded() {
    if (!tanitAuthAvailable || tabLoadState.current.pixlwiz) return;
    tabLoadState.current.pixlwiz = true;
    await refreshPixlwizStatus();
  }

  async function ensureAudioVideoLoaded() {
    if (tabLoadState.current.audio_video) return;
    tabLoadState.current.audio_video = true;
    try {
      const [avSettings, avDevices] = await Promise.all([
        rpc<AudioVideoDeviceSettings>("settingsAudioVideoGet"),
        rpc<AudioVideoDeviceLists>("settingsAudioVideoDevicesGet"),
      ]);
      if (audioVideoCapabilities.voiceCommands)
        void ensureChatLoaded().catch(() => undefined);
      setAudioVideoSettings({
        audio_input_device:   avSettings.audio_input_device   ?? "",
        audio_output_device:  avSettings.audio_output_device  ?? "",
        video_capture_device: avSettings.video_capture_device ?? "",
        audio_input_source:   avSettings.audio_input_source   ?? "mic",
        desktop_audio_device: avSettings.desktop_audio_device ?? "",
        mic_gain:             avSettings.mic_gain             ?? 1,
        desktop_gain:         avSettings.desktop_gain         ?? 1,
        absent_policy:        avSettings.absent_policy         ?? "fallback_to_default",
      });
      const voiceRaw = (avSettings as { voice_commands?: Partial<VoiceCommandSettings> }).voice_commands;
      setVoiceCommandSettings(normalizeVoiceCommandSettings(voiceRaw));
      setAudioVideoDevices({
        audio_inputs:   Array.isArray(avDevices.audio_inputs)   ? avDevices.audio_inputs   : [],
        audio_outputs:  Array.isArray(avDevices.audio_outputs)  ? avDevices.audio_outputs  : [],
        desktop_audio_inputs: Array.isArray(avDevices.desktop_audio_inputs) ? avDevices.desktop_audio_inputs : [],
        video_captures: Array.isArray(avDevices.video_captures) ? avDevices.video_captures : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      tabLoadState.current.audio_video = false;
    }
  }

  async function refreshAudioVideoDevices() {
    try {
      const avDevices = await rpc<AudioVideoDeviceLists>("settingsAudioVideoDevicesGet");
      setAudioVideoDevices({
        audio_inputs:   Array.isArray(avDevices.audio_inputs)   ? avDevices.audio_inputs   : [],
        audio_outputs:  Array.isArray(avDevices.audio_outputs)  ? avDevices.audio_outputs  : [],
        desktop_audio_inputs: Array.isArray(avDevices.desktop_audio_inputs) ? avDevices.desktop_audio_inputs : [],
        video_captures: Array.isArray(avDevices.video_captures) ? avDevices.video_captures : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function saveAudioVideoAndClose() {
    setBusy(true);
    setError("");
    try {
      const voice = { ...voiceCommandSettings };
      if (voice.filter === "gtcrn" && !audioVideoCapabilities.gtcrn)
        voice.filter = "auto";
      if (voice.filter === "deepfilter" && !audioVideoCapabilities.deepFilter)
        voice.filter = "auto";
      await rpc("settingsAudioVideoSave", {
        ...(audioVideoSettings as unknown as Record<string, unknown>),
        ...(audioVideoCapabilities.voiceCommands
          ? { voice_commands: voice }
          : {}),
      });
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function ensureKeyboardShortcutsLoaded() {
    if (tabLoadState.current.keyboard_shortcuts) return;
    tabLoadState.current.keyboard_shortcuts = true;
    try {
      const data = await rpc<{ commands: KeyboardShortcutCommand[] }>("settingsKeyboardShortcutsGet");
      setKbsCommands(Array.isArray(data.commands) ? data.commands : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      tabLoadState.current.keyboard_shortcuts = false;
    }
  }

  async function ensureDirectoriesLoaded() {
    if (tabLoadState.current.directories) return;
    tabLoadState.current.directories = true;
    try {
      const data = await rpc<{ directories: AppPathDirectory[] }>("settingsAppPathDirectoriesGet");
      const bookmarkData = await rpc<{ bookmarks: SettingsBookmark[] }>("settingsBookmarksGet");
      setAppPathDirectories(normalizeAppPathDirectories(data.directories));
      setBookmarks(normalizeSettingsBookmarks(bookmarkData.bookmarks));
      directoriesReady.current = true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      directoriesReady.current = false;
      tabLoadState.current.directories = false;
    }
  }

  async function saveAppPathDirectoriesAndClose() {
    if (!directoriesReady.current) {
      setError("Directories are still loading.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await rpc<unknown>("settingsAppPathDirectoriesSave", { directories: appPathDirectories });
      await rpc<unknown>("settingsBookmarksSave", { bookmarks });
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function ensureSecurityLoaded() {
    // Permissions live in the in-process settings store (load_subtree). Do not
    // cache: Always/session grants written while this SPA is hidden must appear
    // as soon as the security tab is shown again.
    tabLoadState.current.security = true;
    setSecurityError("");
    try {
      const [secData, pathsData] = await Promise.all([
        rpc<SecuritySettingsGetReply>("settingsSecurityGet"),
        rpc<{ paths: SandboxUserPath[] }>("settingsSecuritySandboxPathsGet"),
      ]);
      if (secData.profile) setSecurityProfile(secData.profile);
      setSecurityGrants(Array.isArray(secData.grants) ? secData.grants : []);
      if (secData.error) setSecurityError(secData.error);
      setSandboxPaths(Array.isArray(pathsData.paths) ? pathsData.paths : []);
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : String(e));
      tabLoadState.current.security = false;
    }
  }

  async function saveSandboxPaths(paths: SandboxUserPath[]) {
    setSandboxPaths(paths);
    setBusy(true);
    try {
      await rpc<unknown>("settingsSecuritySandboxPathsSave", { paths });
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveSecurityProfile(p: SecurityProfile) {
    setSecurityProfile(p);
    setBusy(true);
    setSecurityError("");
    try {
      await rpc<unknown>("settingsSecurityProfileSave", { profile: p });
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function revokeGrant(grantId: string) {
    setBusy(true);
    setSecurityError("");
    try {
      await rpc<unknown>("settingsSecurityGrantRevoke", { grantId });
      setSecurityGrants((prev) => prev.filter((g) => g.id !== grantId));
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function revokeAllGrants() {
    if (!await confirm(tr.securityRevokeAllConfirm)) return;
    setBusy(true);
    setSecurityError("");
    try {
      await rpc<unknown>("settingsSecurityGrantRevokeAll");
      setSecurityGrants([]);
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function exportGrants(): Promise<string> {
    const res = await rpc<{ grants: unknown[] }>("settingsSecurityGrantsExport");
    return JSON.stringify(res.grants ?? [], null, 2);
  }

  async function importGrants(json: string, replace: boolean) {
    let grants: unknown;
    try { grants = JSON.parse(json); } catch {
      throw new Error("Invalid JSON file");
    }
    if (!Array.isArray(grants))
      throw new Error("Expected a JSON array of grants");
    setBusy(true);
    setSecurityError("");
    try {
      await rpc<{ imported: number }>("settingsSecurityGrantsImport", { grants, replace });
      // Refresh the grants list from the store.
      const fresh = await rpc<{ grants: CapabilityGrant[] }>("settingsSecurityGet");
      setSecurityGrants(fresh.grants ?? []);
    } catch (e) {
      setSecurityError(e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }

  async function saveKeyboardShortcutsAndClose() {
    setBusy(true);
    setError("");
    try {
      const shortcuts: Record<string, string> = {};
      for (const c of kbsCommands) shortcuts[c.id] = c.shortcut;
      await rpc("settingsKeyboardShortcutsSave", { shortcuts } as Record<string, unknown>);
      if (customCommandsAvailable) {
        const saved = await rpc<{ commandsPath?: string }>("settingsCustomCommandsSave", {
          document: persistableCommandsDocument(customCommandsDoc),
        });
        if (saved.commandsPath) setCustomCommandsPath(saved.commandsPath);
      }
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function kbsResetDefaults() {
    setKbsCommands((prev) =>
      prev.map((c) => ({ ...c, shortcut: c.default_shortcut ?? "" })),
    );
  }

  async function ensureCommandsLoaded() {
    if (!customCommandsAvailable || tabLoadState.current.commands) return;
    const data = await settingsCommandsClient.load();
    setCustomCommandsPath(data.commandsPath);
    setCustomCommandsDoc(data.document);
    setCommandVariableOptions(data.commandVariableOptions);
    setTablerIcons(data.tablerIcons);
    setCliCommands(data.cliCommands);
    setAppCommands(data.appCommands);
    setRibbonCommands(data.ribbonCommands);
    setCliCommandSchemas(data.cliCommandSchemas);
    tabLoadState.current.commands = true;
    settingsLog("info", "commandsTab:load:done", { commands: data.cliCommands.length });
    // Fetch the built-in CLI documentation tree (cached native-side; shared
    // host bridge makes it available to tanit-chat / tanit-viewer too).
    try {
      const tree = await rpc<{ commands?: CliCommandDocNode[] }>("settingsCommandTreeGet");
      setCliTree(Array.isArray(tree.commands) ? tree.commands : []);
    } catch (treeErr) {
      settingsLog("warn", "commandsTab:tree:fail", { error: treeErr instanceof Error ? treeErr.message : String(treeErr) });
      setCliTree([]);
    }
  }

  async function ensureVariablesLoaded() {
    if (tabLoadState.current.variables) return;
    const data = await rpc<{ variables?: Record<string, unknown> }>("settingsVariablesGet");
    setUserVariables(data.variables && typeof data.variables === "object" ? data.variables : {});
    tabLoadState.current.variables = true;
    settingsLog("info", "variablesTab:load:done", { count: Object.keys(data.variables || {}).length });
  }

  async function saveUserVariables(next: Record<string, unknown>) {
    await rpc<unknown>("settingsVariablesSave", { variables: next });
    setUserVariables(next);
    tabLoadState.current.variables = true;
  }

  async function loadTabData(activeTab: typeof tab, opts?: { force?: boolean }) {
    if (opts?.force) resetTabLoadState();
    try {
      switch (activeTab) {
        case "providers":
        case "chat":
        case "mcp":
        case "tools":
        case "skills":
          if (chatSettingsAvailable)
            await ensureChatLoaded();
          break;
        default:
          break;
      }
      switch (activeTab) {
        case "providers":
          await ensureProvidersLoaded();
          await ensureOauthLoaded();
          break;
        case "chat":
          await ensureProvidersLoaded();
          break;
        case "commands":
          await Promise.all([
            ensureCommandsLoaded(),
            ensureAudioVideoLoaded(),
          ]);
          await refreshAudioVideoDevices();
          break;
        case "variables":
          await ensureVariablesLoaded();
          break;
        case "mcp":
          await ensureMcpLoaded();
          break;
        case "tools":
          await ensureToolsLoaded();
          break;
        case "skills":
          await refreshSkills();
          break;
        case "tanit":
          await ensurePixlwizLoaded();
          break;
        case "audio_video":
          await ensureAudioVideoLoaded();
          break;
        case "keyboard_shortcuts":
          await Promise.all([
            ensureKeyboardShortcutsLoaded(),
            customCommandsAvailable ? ensureCommandsLoaded() : Promise.resolve(),
          ]);
          break;
        case "security":
          await ensureSecurityLoaded();
          break;
        case "directories":
          await ensureDirectoriesLoaded();
          break;
        default:
          break;
      }
    } catch (e) {
      settingsLog("error", "tab:load:error", {
        tab: activeTab,
        error: e instanceof Error ? e.message : String(e),
      });
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  useEffect(() => {
    void loadTabData(tab);
  }, [tab, mcpClientAvailable, homeLlmToolsAvailable, homeLlmSkillsAvailable, customCommandsAvailable]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || tab !== "chat") return;
    void fetchRouterModels(chat.router, false);
  }, [chatSettingsAvailable, chatDataReady, tab, chat.router, chat.base_url]);

  useEffect(() => {
    // Lazy-fetch the planner router's model list when it actually differs from the main router.
    // When planner_router is empty we already fetch via the chat effect above, so skip the dup.
    if (!chatSettingsAvailable || !chatDataReady || tab !== "chat") return;
    if (!chat.planner_router || chat.planner_router === chat.router) return;
    void fetchRouterModels(chat.planner_router, false);
  }, [chatSettingsAvailable, chatDataReady, tab, chat.planner_router, chat.router, chat.base_url]);

  useEffect(() => {
    // Lazy-fetch the SecurityAgent router when it differs from the effective planner router.
    if (!chatSettingsAvailable || !chatDataReady || tab !== "chat") return;
    if (!chat.security_router || chat.security_router === effectivePlannerRouter) return;
    void fetchRouterModels(chat.security_router, false);
  }, [chatSettingsAvailable, chatDataReady, tab, chat.security_router, effectivePlannerRouter, chat.base_url]);

  useEffect(() => {
    // Lazy-fetch the realtime router's model list so the realtime model picker is populated
    // from the live model-fetch API (same source as text/planner).
    if (!chatSettingsAvailable || !chatDataReady || tab !== "chat" || !realtimeAvailable) return;
    if (!chat.realtime_router || chat.realtime_router === chat.router) return;
    void fetchRouterModels(chat.realtime_router, false);
  }, [chatSettingsAvailable, chatDataReady, tab, realtimeAvailable, chat.realtime_router, chat.router, chat.base_url]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || tab !== "chat" || !liveAvailable) return;
    if (!chat.live_router || chat.live_router === chat.router) return;
    void fetchRouterModels(chat.live_router, false);
  }, [chatSettingsAvailable, chatDataReady, tab, liveAvailable, chat.live_router, chat.router, chat.base_url]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || (tab !== "chat" && tab !== "commands")) return;
    void loadMediaProviderModels(chat.image_provider, false, undefined, "image");
  }, [chatSettingsAvailable, chatDataReady, tab, chat.image_provider]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || (tab !== "chat" && tab !== "commands")) return;
    void loadMediaProviderModels(chat.image_recognition_provider, false, undefined, "vision");
  }, [chatSettingsAvailable, chatDataReady, tab, chat.image_recognition_provider]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || (tab !== "chat" && tab !== "commands")) return;
    void loadMediaProviderModels(chat.video_provider, false, undefined, "video");
  }, [chatSettingsAvailable, chatDataReady, tab, chat.video_provider]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || (tab !== "chat" && tab !== "commands")) return;
    if (chat.image_provider === "replicate" || chat.image_recognition_provider === "replicate" || chat.video_provider === "replicate") {
      void fetchReplicateCollections(false);
    }
  }, [chatSettingsAvailable, chatDataReady, tab, chat.image_provider, chat.image_recognition_provider, chat.video_provider]);

  useEffect(() => {
    // Eagerly populate the local VLM catalog when entering the chat/commands tab.
    if (!chatSettingsAvailable || !chatDataReady || (tab !== "chat" && tab !== "commands")) return;
    void fetchLocalVlmModels();
    void fetchLocalWhisperModels();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSettingsAvailable, chatDataReady, tab]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || (tab !== "chat" && tab !== "commands")) return;
    if (!chat.ocr_provider) return;
    if (chat.ocr_provider === "llama") {
      if (localVlmModels.length === 0) void fetchLocalVlmModels();
      return;
    }
    if (chat.ocr_provider === "onnx") return;
    void loadMediaProviderModels(chat.ocr_provider, false, undefined, "ocr");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSettingsAvailable, chatDataReady, tab, chat.ocr_provider]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady || (tab !== "chat" && tab !== "commands")) return;
    if (chat.tts_provider === "tanit")
      void loadMediaProviderModels("tanit", false, undefined, "tts");
    if (chat.stt_provider === "tanit")
      void loadMediaProviderModels("tanit", false, undefined, "stt");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSettingsAvailable, chatDataReady, tab, chat.tts_provider, chat.stt_provider]);

  useEffect(() => {
    if (!chatSettingsAvailable || !chatDataReady) return;
    if (chat.stt_provider === "whisper" && localWhisperModels.length === 0)
      void fetchLocalWhisperModels();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSettingsAvailable, chatDataReady, chat.stt_provider]);

  useEffect(() => {
    if (tab !== "audio_video" || !audioVideoCapabilities.voiceCommands) return;
    const provider = voiceCommandSettings.provider || chat.stt_provider || "tanit";
    if (provider === "whisper" && localWhisperModels.length === 0)
      void fetchLocalWhisperModels();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, audioVideoCapabilities.voiceCommands, voiceCommandSettings.provider, chat.stt_provider]);

  useEffect(() => {
    if (chat.stt_provider !== "whisper" || !chat.stt_model || localWhisperModels.length === 0)
      return;
    const installed = localWhisperModels
      .map((model) => {
        const id = (model.id || model.value || "").trim();
        return id ? { id, label: (model.label || id).trim() || id } : null;
      })
      .filter((model): model is ProviderOption => !!model);
    const resolved = resolveWhisperModelId(chat.stt_model, installed);
    if (resolved === chat.stt_model) return;
    setChat((prev) => (prev.stt_model === resolved ? prev : { ...prev, stt_model: resolved }));
  }, [chat.stt_provider, chat.stt_model, localWhisperModels]);

  async function persistProviderRows() {
    if (!tabLoadState.current.providers || rows.length === 0) return;
    await rpc("settingsProvidersSave", {
      providers: rows.map((r) => ({ id: r.id, apiKey: r.apiKey, baseUrl: r.baseUrl, authMode: r.authMode || "auto" })),
    });
  }

  async function saveProvidersAndClose() {
    setBusy(true);
    setError("");
    try {
      await persistProviderRows();
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function wizardLoginOpenRouter(browser?: { browserId: string; profileId: string }) {
    const next = rows.map((row) => (row.id === "openrouter" ? { ...row, authMode: "oauth" as const } : row));
    if (next.some((row) => row.id === "openrouter")) {
      setRows(next);
      await rpc("settingsProvidersSave", {
        providers: next.map((row) => ({ id: row.id, apiKey: row.apiKey, baseUrl: row.baseUrl, authMode: row.authMode || "auto" })),
      });
    }
    await loginProviderOAuth("openrouter", browser);
    const deadline = Date.now() + 5 * 60 * 1000;
    try {
      for (;;) {
        const data = await rpc<ProviderOAuthStatus>("settingsProviderOAuthGet", { providerId: "openrouter" });
        setProviderOauth((prev) => ({ ...prev, openrouter: data }));
        if (data.hasToken) {
          setWizardCreds((current) => ({ ...current, loaded: true, openrouter: true }));
          return;
        }
        if (!data.loginInProgress || Date.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function wizardOpenAiKeys() {
    void rpc("settingsProviderOAuthLogin", { providerId: "openai", keysPage: true }).catch((e) => {
      setError(e instanceof Error ? e.message : String(e));
    });
  }

  async function wizardLoginOpenAi(browser?: { browserId: string; profileId: string }) {
    const next = rows.map((row) => (row.id === "openai" ? { ...row, authMode: "oauth" as const } : row));
    if (next.some((row) => row.id === "openai")) {
      setRows(next);
      await rpc("settingsProvidersSave", {
        providers: next.map((row) => ({ id: row.id, apiKey: row.apiKey, baseUrl: row.baseUrl, authMode: row.authMode || "auto" })),
      });
    }
    await loginProviderOAuth("openai", browser);
    const deadline = Date.now() + 5 * 60 * 1000;
    try {
      for (;;) {
        const data = await rpc<ProviderOAuthStatus>("settingsProviderOAuthGet", { providerId: "openai" });
        setProviderOauth((prev) => ({ ...prev, openai: data }));
        if (data.hasToken) {
          setWizardCreds((current) => ({ ...current, loaded: true, openai: true }));
          return;
        }
        if (!data.loginInProgress || Date.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function wizardSaveApiKey(id: "openai" | "openrouter", apiKey: string) {
    const key = apiKey.trim();
    if (!key) return;
    const next = rows.map((row) => (row.id === id ? { ...row, apiKey: key, authMode: "api_key" as const } : row));
    if (!next.some((row) => row.id === id)) return;
    setBusy(true);
    setError("");
    try {
      setRows(next);
      await rpc("settingsProvidersSave", {
        providers: next.map((row) => ({ id: row.id, apiKey: row.apiKey, baseUrl: row.baseUrl, authMode: row.authMode || "auto" })),
      });
      setWizardCreds((current) => ({ ...current, loaded: true, [id]: true }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function onWizardDraft(next: WizardDraft) {
    if (!devLanguageOverride && next.display_language !== wizardDraft?.display_language) {
      setLang(next.display_language);
    }
    setWizardDraft(next);
  }

  function leaveWizard(keepLanguage = false) {
    const openedDirect = wizardOpenedDirect.current;
    wizardOpenedDirect.current = false;
    if (!keepLanguage) setLang(wizardLangAtEntry.current);
    setWizardDraft(null);
    setWizardPage(0);
    if (openedDirect && !keepLanguage) {
      hostPost({ t: "cweb_close" });
      return;
    }
    navigateSettingsTab("general");
  }

  async function commitWizard() {
    if (!wizardDraft) return;
    setBusy(true);
    setError("");
    try {
      const next: GeneralSettings = {
        ...general,
        display_language: wizardDraft.display_language,
        font_size_extra_pt: wizardDraft.font_size_extra_pt,
      };
      await rpc("settingsGeneralSave", next);
      setGeneral(next);
      if (!devLanguageOverride) setLang(next.display_language);
      const cp = await rpc<ChatPresetsGetReply<ChatPreset>>("settingsChatPresetsGet").catch(() => ({ presets: [] as ChatPreset[] }));
      const current = Array.isArray(cp.presets) ? cp.presets : [];
      const taken = new Set(current.map((preset) => preset.name.trim().toLowerCase()));
      const now = Date.now();
      const additions: ChatPreset[] = [];
      const pushPreset = (
        name: string,
        runner: AgentRunnerPreset,
        router?: string,
        model?: string,
        chatExtra?: Partial<ChatSettings>,
      ) => {
        const key = name.trim().toLowerCase();
        if (!key || taken.has(key)) return;
        additions.push({
          id: `chat-preset-${now}-${additions.length}`,
          name,
          runner,
          add_tanit_mcp_server: true,
          load_agent_md: true,
          consent_ui: "",
          chat: normalizeChatSettings({
            ...defaultChatSettings(),
            ...(router ? { router, model: model ?? defaultModelForRouterId(router) } : {}),
            ...(chatExtra ?? {}),
          }),
          isDefault: current.length === 0 && additions.length === 0,
          createdAt: now,
          updatedAt: now,
        });
        taken.add(key);
      };
      if (wizardDraft.presets.claude && wizardApps.claude.status === "found") pushPreset("Claude", "claude-code");
      if (wizardDraft.presets.codex && wizardApps.codex.status === "found") pushPreset("Codex", "codex");
      if (wizardDraft.presets.tanit && tanitReady) pushPreset("Tanit", "native", "tanit");
      if (wizardDraft.presets.openrouter && wizardCreds.openrouter) pushPreset("OpenRouter", "native", "openrouter");
      if (wizardDraft.presets.openai && wizardCreds.openai) {
        pushPreset("OpenAI", "native", "openai", undefined, {
          image_provider: "openai",
          image_model: "gpt-image-1",
          image_recognition_provider: "openai",
          image_recognition_model: "gpt-4o",
          stt_provider: "openai",
          stt_model: "gpt-4o-mini-transcribe",
          tts_provider: "openai",
          tts_model: "gpt-4o-mini-tts",
          tts_voice_id: "coral",
        });
      }
      if (wizardDraft.localPreset) pushPreset("Local", "native", "llama", "");
      const localPicks = Object.entries(wizardDraft.localPicks ?? {}).map(([repoId, pick]) => ({
        repoId,
        aliasOrRepo: pick.aliasOrRepo,
        variant: pick.variant,
      }));
      if (localPicks.length) await startWizardLocalDownloads(rpc, localPicks);
      if (additions.length) await persistChatPresets([...current, ...additions]);
      let dirs = appPathDirectories;
      if (wizardApps.claude.status === "found") dirs = registerFoundAppDirectory(dirs, wizardApps.claude.path, "Claude");
      if (wizardApps.codex.status === "found") dirs = registerFoundAppDirectory(dirs, wizardApps.codex.path, "Codex");
      if (dirs !== appPathDirectories) {
        setAppPathDirectories(dirs);
        await rpc<unknown>("settingsAppPathDirectoriesSave", { directories: dirs });
      }
      const voice = wizardDraft.voice ?? defaultWizardVoice();
      const wanted = Object.entries(voice).filter(([, on]) => on).map(([remotePath]) => remotePath);
      if (wanted.length) {
        const listed = await rpc<{ entries?: { path: string; installed?: boolean }[] }>("settingsModelsLocalStatus", {
          mount: "models",
          paths: wanted,
        }).catch(() => ({ entries: [] as { path: string; installed?: boolean }[] }));
        const installed = new Set(
          (listed.entries ?? []).filter((entry) => entry.installed).map((entry) => entry.path.toLowerCase()),
        );
        for (const remotePath of wanted) {
          if (installed.has(remotePath.toLowerCase())) continue;
          await rpc("vfsDownloadStart", { mount: "models", remotePath });
        }
      }
      leaveWizard(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralSave);
    } finally {
      setBusy(false);
    }
  }

  async function saveGeneralAndClose() {
    setBusy(true);
    setError("");
    try {
      await rpc("settingsGeneralSave", general as unknown as Record<string, unknown>);
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralSave);
    } finally {
      setBusy(false);
    }
  }

  async function reloadGeneral() {
    const g = await rpc<GeneralGetReply>("settingsGeneralGet");
    const next = normalizeGeneralSettings(g.general);
    setGeneral(next);
    setPolicyDefaultFolder(typeof g.policy_default_folder === "string" ? g.policy_default_folder : "");
    setPolicyTempDirectory(typeof g.policy_temp_directory === "string" ? g.policy_temp_directory : "");
    setDefaultConfigDir(typeof g.default_config_dir === "string" ? g.default_config_dir : "");
    setConfigDirReadOnly(g.config_dir_read_only === true);
    setEffectiveConfigDir(typeof g.effective_config_dir === "string" ? g.effective_config_dir : "");
    setEffectiveTempDir(typeof g.effective_temp_dir === "string" ? g.effective_temp_dir : "");
    setEffectiveModelsDir(typeof g.effective_models_dir === "string" ? g.effective_models_dir : "");
    setExeDirectory(typeof g.exe_directory === "string" ? g.exe_directory : "");
    setCloudStorageKeyPath(typeof g.cloudStorageKeyPath === "string" ? g.cloudStorageKeyPath : "");
    applyThemeFromGeneral(next.theme);
  }

  async function saveWorkbenchAndClose() {
    setBusy(true);
    setError("");
    try {
      await rpc("settingsWorkbenchSave", {
        sound_notifications_enabled: soundNotificationsEnabled,
      } as unknown as Record<string, unknown>);
      for (const slotKey of visibleWorkbenchSlots) {
        await rpc("settingsWorkbenchSave", {
          slot: slotKey,
          ...workbench[slotKey],
          // Persist launch default with its slot chrome — do not let the live
          // active switch overwrite ui.workbench afterward.
          ...(slotKey === defaultWorkbench ? { is_default: true } : {}),
        } as unknown as Record<string, unknown>);
      }
      // Live switch only; launch default was persisted via is_default above.
      await rpc("settingsWorkbenchSwitch", { slot: activeWorkbench } as unknown as Record<string, unknown>);
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errWorkbenchSave);
    } finally {
      setBusy(false);
    }
  }

  async function reloadProfileFromDisk() {
    resetTabLoadState();
    await reloadGeneral();
    await loadTabData(tab, { force: true });
  }

  async function onExportSettings() {
    setBusy(true);
    setError("");
    try {
      await rpc<GeneralActionReply>("settingsGeneralExport", { encrypted: encryptExport });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  async function onImportSettings() {
    if (!await confirm(tr.msgImportConfirm)) return;
    setBusy(true);
    setError("");
    try {
      const res = await rpc<GeneralActionReply>("settingsGeneralImport");
      if (!res.cancelled) {
        await reloadProfileFromDisk();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  function onEditSecureAsset(asset: SecureAssetRow) {
    hostPost({ t: "hostShellEditDocument", path: asset.uri });
  }

  async function onImportSecureAsset(asset: SecureAssetRow) {
    if (!await confirm(`Import plaintext into ${asset.label}?`)) return;
    setBusy(true);
    setError("");
    try {
      const res = await rpc<GeneralActionReply>("settingsSecureAssetImport", { assetId: asset.id, uri: asset.uri });
      if (!res.cancelled) {
        await reloadProfileFromDisk();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  async function onExportSecureAsset(asset: SecureAssetRow) {
    setBusy(true);
    setError("");
    try {
      await rpc<GeneralActionReply>("settingsSecureAssetExport", { assetId: asset.id, uri: asset.uri });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  async function onCloudUploadSettings() {
    setBusy(true);
    setError("");
    try {
      await rpc("settingsGeneralCloudUpload", {
        remoteDir: cloudRemoteDir,
        includeCommands: includeCloudCommands,
        includeMcp: includeCloudMcp,
        includePrompts: includeCloudPrompts,
        includeHomePage: includeCloudHomePage,
        passphrase: pmbackupPassphrase,
      });
    } catch (e) {
      setError(formatSettingsRpcError(e, tr));
    } finally {
      setBusy(false);
    }
  }

  async function onCloudDownloadSettings() {
    if (!await confirm(tr.msgCloudDownloadConfirm)) return;
    setBusy(true);
    setError("");
    const download = (passphrase: string) => rpc("settingsGeneralCloudDownload", {
      remoteDir: cloudRemoteDir,
      includeCommands: includeCloudCommands,
      includeMcp: includeCloudMcp,
      includePrompts: includeCloudPrompts,
      includeHomePage: includeCloudHomePage,
      passphrase,
    });
    try {
      await download(pmbackupPassphrase);
      await reloadProfileFromDisk();
    } catch (e) {
      let finalError: unknown = e;
      if (e instanceof SettingsRpcError) {
        const code = e.errorDetail?.code;
        const version = e.errorDetail?.backupVersion;
        if (code === "missing_key_file" || (code === "decrypt_failed" && version === 1)) {
          try {
            if (await importCloudStorageKeyFromPicker()) {
              await download("");
              await reloadProfileFromDisk();
              return;
            }
          } catch (retryError) {
            finalError = retryError;
          }
        } else if (code === "missing_passphrase" || (code === "decrypt_failed" && version === 2)) {
          const passphrase = window.prompt(tr.errBackupMissingPassphrase, pmbackupPassphrase);
          if (passphrase) {
            setPmbackupPassphrase(passphrase);
            try {
              await download(passphrase);
              await reloadProfileFromDisk();
              return;
            } catch (retryError) {
              finalError = retryError;
            }
          }
        }
      }
      setError(formatSettingsRpcError(finalError, tr));
    } finally {
      setBusy(false);
    }
  }

  async function onExportPmbackup() {
    setBusy(true);
    setError("");
    try {
      await rpc<GeneralActionReply>("settingsGeneralExportPmbackup", {
        includeCommands: includeCloudCommands,
        includeMcp: includeCloudMcp,
        includePrompts: includeCloudPrompts,
        includeHomePage: includeCloudHomePage,
        passphrase: pmbackupPassphrase,
      });
    } catch (e) {
      setError(formatSettingsRpcError(e, tr));
    } finally {
      setBusy(false);
    }
  }

  async function onExportCloudStorageKey() {
    setBusy(true);
    setError("");
    try {
      const res = await rpc<GeneralActionReply & { keyPath?: string }>("settingsGeneralExportCloudStorageKey", {});
      if (!res.cancelled) {
        if (typeof res.keyPath === "string" && res.keyPath) setCloudStorageKeyPath(res.keyPath);
      }
    } catch (e) {
      setError(formatSettingsRpcError(e, tr));
    } finally {
      setBusy(false);
    }
  }

  async function importCloudStorageKeyFromPicker(): Promise<boolean> {
    const res = await rpc<GeneralActionReply & { keyPath?: string }>("settingsGeneralImportCloudStorageKey", {});
    if (res.cancelled) return false;
    if (typeof res.keyPath === "string" && res.keyPath) setCloudStorageKeyPath(res.keyPath);
    return true;
  }

  async function onImportCloudStorageKey() {
    if (!await confirm(tr.msgImportCloudStorageKeyConfirm)) return;
    setBusy(true);
    setError("");
    try {
      await importCloudStorageKeyFromPicker();
    } catch (e) {
      setError(formatSettingsRpcError(e, tr));
    } finally {
      setBusy(false);
    }
  }

  async function onResetProfileEncryption() {
    if (!await confirm(tr.msgResetProfileEncryptionConfirm)) return "";
    setBusy(true);
    setError("");
    try {
      const res = await rpc<{ rewritten?: number }>("settingsGeneralResetProfileEncryption", {});
      return tr.msgResetProfileEncryptionOk.replace("{0}", String(res.rewritten ?? 0));
    } catch (e) {
      setError(formatSettingsRpcError(e, tr));
      return "";
    } finally {
      setBusy(false);
    }
  }

  async function onRegenerateCloudStorageKey() {
    if (!await confirm(tr.msgRegenerateCloudStorageKeyConfirm)) return;
    setBusy(true);
    setError("");
    try {
      const res = await rpc<GeneralActionReply & { keyPath?: string }>("settingsGeneralRegenerateCloudStorageKey", {});
      if (!res.cancelled) {
        if (typeof res.keyPath === "string" && res.keyPath) setCloudStorageKeyPath(res.keyPath);
      }
    } catch (e) {
      setError(formatSettingsRpcError(e, tr));
    } finally {
      setBusy(false);
    }
  }

  async function onImportPmbackup() {
    if (!await confirm(tr.msgImportPmbackupConfirm)) return;
    setBusy(true);
    setError("");
    try {
      const res = await rpc<GeneralActionReply>("settingsGeneralImportPmbackup", {
        includeCommands: includeCloudCommands,
        includeMcp: includeCloudMcp,
        includePrompts: includeCloudPrompts,
        includeHomePage: includeCloudHomePage,
        passphrase: pmbackupPassphrase,
      });
      if (!res.cancelled) {
        await reloadProfileFromDisk();
      }
    } catch (e) {
      setError(formatSettingsRpcError(e, tr));
    } finally {
      setBusy(false);
    }
  }

  async function onCopySettingsToClipboard() {
    setBusy(true);
    setError("");
    try {
      await rpc("settingsGeneralClipboardCopy");
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  async function onPasteSettingsFromClipboard() {
    if (!await confirm(tr.msgImportConfirm)) return;
    setBusy(true);
    setError("");
    try {
      await rpc("settingsGeneralClipboardPaste");
      await reloadProfileFromDisk();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  async function onExportArchive() {
    setBusy(true);
    setError("");
    try {
      await rpc<GeneralActionReply>("settingsGeneralExportArchive");
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  async function onImportArchive() {
    if (!await confirm(tr.msgImportArchiveConfirm)) return;
    setBusy(true);
    setError("");
    try {
      const res = await rpc<GeneralActionReply>("settingsGeneralImportArchive");
      if (!res.cancelled) {
        await reloadProfileFromDisk();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errGeneralAction);
    } finally {
      setBusy(false);
    }
  }

  async function saveChatAndClose() {
    setBusy(true);
    setError("");
    try {
      const licenseErr = chatLicenseBlockedMessage(chat);
      if (licenseErr) {
        setError(licenseErr);
        return;
      }
      setRecentByKey((prev) => {
        const next: RecentByKey = { ...prev };
        pushRecentValue(next, makeRecentKey("chatModel", chat.router || "custom"), chat.model);
        if (chat.planner_model) {
          pushRecentValue(
            next,
            makeRecentKey("plannerModel", (chat.planner_router || chat.router) || "custom"),
            chat.planner_model,
          );
        }
        if (chat.security_model) {
          pushRecentValue(
            next,
            makeRecentKey("securityModel", effectiveSecurityRouter || "custom"),
            chat.security_model,
          );
        }
        pushRecentValue(next, makeRecentKey("imageModel", chat.image_provider), chat.image_model);
        pushRecentValue(next, makeRecentKey("visionModel", chat.image_recognition_provider), chat.image_recognition_model);
        pushRecentValue(next, makeRecentKey("videoModel", chat.video_provider), chat.video_model);
        if (chat.ocr_provider)
          pushRecentValue(next, makeRecentKey("ocrModel", chat.ocr_provider), chat.ocr_model);
        pushRecentValue(next, makeRecentKey("sttModel", chat.stt_provider), chat.stt_model);
        pushRecentValue(next, makeRecentKey("ttsModel", chat.tts_provider), chat.tts_model);
        pushRecentValue(next, makeRecentKey("ttsVoice", chat.tts_provider), chat.tts_voice_id);
        writeRecentByKey(next);
        return next;
      });
      await rpc("settingsChatSave", normalizeChatSettings(chat) as unknown as Record<string, unknown>);
      await persistProviderRows();
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveMcpAndClose() {
    if (!mcpClientAvailable) {
      hostPost({ t: "cweb_close" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      await persistMcpDraft(mcpServers);
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errMcpSave);
    } finally {
      setBusy(false);
    }
  }

  async function reloadCustomCommands() {
    if (!customCommandsAvailable) return;
    setBusy(true);
    setError("");
    try {
      const data = await rpc<CustomCommandsGetReply>("settingsCustomCommandsGet");
      setCustomCommandsPath(data.commandsPath || "");
      setCustomCommandsDoc(data.document || { version: 1, ribbon: { groups: [] } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveCustomCommandsAndClose() {
    if (!customCommandsAvailable) {
      hostPost({ t: "cweb_close" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await rpc<{ commandsPath?: string }>("settingsCustomCommandsSave", {
        document: persistableCommandsDocument(customCommandsDoc),
      });
      if (data.commandsPath) setCustomCommandsPath(data.commandsPath);
      hostPost({ t: "cweb_close" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function onMcpServerField(id: string, key: keyof McpServerForm, value: string) {
    setMcpServers((prev) => prev.map((s) => (s.id === id ? { ...s, [key]: value } : s)));
  }

  function mcpServersPayload(list: McpServerForm[]) {
    const mcpServersOut: Record<string, McpServerConfig> = {};
    for (const s of list) {
      const key = s.name.trim();
      if (!key) continue;
      mcpServersOut[key] = mcpServerFormToConfig(s);
    }
    return mcpServersOut;
  }

  async function persistMcpDraft(list: McpServerForm[]) {
    await rpc("settingsMcpSave", { mcpServers: mcpServersPayload(list) });
  }

  function onMcpServerEnabled(id: string, enabled: boolean) {
    const next = mcpServers.map((s) => (s.id === id ? { ...s, enabled } : s));
    setMcpServers(next);
    const name = next.find((s) => s.id === id)?.name.trim();
    if (!enabled || !name) return;
    void (async () => {
      try {
        await persistMcpDraft(next);
        await pingMcp(name);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr.errMcpSave);
      }
    })();
  }

  function addMcpServer() {
    setMcpServers((prev) => [...prev, makeMcpServerForm()]);
  }

  function removeMcpServer(id: string) {
    setMcpServers((prev) => {
      const next = prev.filter((s) => s.id !== id);
      return next.length ? next : [makeMcpServerForm()];
    });
  }

  async function pingMcp(serverName?: string) {
    if (!mcpClientAvailable) return;
    setBusy(true);
    setPingingServerName(serverName ?? null);
    setError("");
    try {
      const out = await rpc<McpPingReply>("settingsMcpPing");
      setMcpPingData(parseMcpPingData(out.probe));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.errMcpSave);
    } finally {
      setBusy(false);
      setPingingServerName(null);
    }
  }

  function onMcpToolToggle(serverId: string, toolName: string, enabled: boolean, allTools: string[]) {
    setMcpServers((prev) => prev.map((s) => {
      if (s.id !== serverId) return s;
      const current = s.enabled_tools.split(",").map((t) => t.trim()).filter(Boolean);
      const isAll = current.length === 0 || current.includes("*");
      let next: string;
      if (toolName === "__all__") {
        next = "*";
      } else if (toolName === "__none__") {
        next = "";
      } else if (enabled) {
        if (isAll) {
          next = "*";
        } else {
          const list = [...new Set([...current, toolName])];
          next = list.length >= allTools.length ? "*" : list.join(", ");
        }
      } else {
        if (isAll) {
          next = allTools.filter((t) => t !== toolName).join(", ");
        } else {
          const list = current.filter((t) => t !== toolName);
          next = list.join(", ");
        }
      }
      return { ...s, enabled_tools: next };
    }));
  }

  function onToggleMcpTool(openAiFnName: string, enabled: boolean) {
    setTools((s) => {
      const set = new Set(s.disabled_mcp_tools);
      if (enabled) set.delete(openAiFnName);
      else set.add(openAiFnName);
      return { ...s, disabled_mcp_tools: Array.from(set) };
    });
  }

  async function callMcpTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const out = await rpc<{ result: unknown }>("settingsMcpToolCall", {
      server_name: serverName,
      tool_name: toolName,
      arguments: args,
    });
    return out.result;
  }

  async function persistChatPresets(next: ChatPreset[]) {
    setChatPresets(next);
    try {
      await rpc("settingsChatPresetsSave", { presets: next });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  // Mark a preset as the default and clear isDefault on every other preset
  // (single-default invariant). Passing an empty `id` clears the default
  // across the whole list. Persists immediately and loads that preset into the
  // editor so a restart shows it instead of the previously selected preset.
  async function setDefaultPreset(id: string, nextDefault: boolean) {
    const next = chatPresets.map((p) => {
      if (nextDefault && p.id === id)
        return { ...p, isDefault: true, is_default: true, updatedAt: Date.now() };
      if (p.isDefault || p.is_default)
        return { ...p, isDefault: false, is_default: false, updatedAt: Date.now() };
      return p;
    });
    await persistChatPresets(next);
    if (!nextDefault || !id) return;
    const chosen = next.find((p) => p.id === id);
    if (!chosen) return;
    setSelectedPresetId(chosen.id);
    setPresetName(chosen.name);
    applyChatPresetToState(chosen);
  }

  async function chatPresetSnapshot(): Promise<Pick<ChatPreset, "chat" | "tools" | "skills" | "runner" | "add_tanit_mcp_server" | "load_agent_md" | "consent_ui">> {
    let presetTools: ToolsSettings | undefined;
    if (homeLlmToolsAvailable) {
      try {
        const t = tabLoadState.current.tools ? tools : await rpc<ToolsSettings>("settingsToolsGet");
        presetTools = {
          disabled_path_tools: Array.isArray(t.disabled_path_tools) ? t.disabled_path_tools : [],
          mcp_tools_enabled: t.mcp_tools_enabled !== false,
          disabled_mcp_servers: Array.isArray(t.disabled_mcp_servers) ? t.disabled_mcp_servers : [],
          disabled_mcp_tools: Array.isArray(t.disabled_mcp_tools) ? t.disabled_mcp_tools : [],
        };
      } catch {
        presetTools = {
          disabled_path_tools: tools.disabled_path_tools,
          mcp_tools_enabled: tools.mcp_tools_enabled,
          disabled_mcp_servers: tools.disabled_mcp_servers,
          disabled_mcp_tools: tools.disabled_mcp_tools,
        };
      }
    }

    let presetSkills: ChatPreset["skills"];
    if (homeLlmSkillsAvailable) {
      try {
        const s = tabLoadState.current.skills ? skillsSettings : await rpc<SkillsSettings>("settingsSkillsGet");
        presetSkills = {
          enabled: s.enabled !== false,
          roaming_enabled: s.roaming_enabled !== false,
          workspace_enabled: s.workspace_enabled !== false,
          pinned: Array.isArray(s.pinned) ? s.pinned : [],
          disabled: Array.isArray(s.disabled) ? s.disabled : [],
        };
      } catch {
        presetSkills = {
          enabled: skillsSettings.enabled,
          roaming_enabled: skillsSettings.roaming_enabled,
          workspace_enabled: skillsSettings.workspace_enabled,
          pinned: skillsSettings.pinned,
          disabled: skillsSettings.disabled,
        };
      }
    }

    const whisperOptions = localWhisperModels
      .map((model) => {
        const id = (model.id || model.value || "").trim();
        return id ? { id, label: (model.label || id).trim() || id } : null;
      })
      .filter((model): model is ProviderOption => !!model);
    const snapshotChat = normalizeChatSettings({
      ...chat,
      stt_model: chat.stt_provider === "whisper" && whisperOptions.length
        ? resolveWhisperModelId(chat.stt_model, whisperOptions)
        : chat.stt_model,
    });

    return {
      chat: snapshotChat,
      runner: presetRunner,
      add_tanit_mcp_server: presetAddTanitMcpServer,
      load_agent_md: presetLoadAgentMd,
      consent_ui: presetYolo ? "yolo" : "",
      tools: presetTools,
      skills: presetSkills,
    };
  }

  async function addPreset() {
    const now = Date.now();
    const snapshot = await chatPresetSnapshot();
    const preset: ChatPreset = {
      id: `chat-preset-${now}`,
      name: uniquePresetName(chatPresets, presetName.trim() || tr.presetUntitled),
      ...snapshot,
      isDefault: chatPresets.length === 0,
      createdAt: now,
      updatedAt: now,
    };
    await persistChatPresets([...chatPresets, preset]);
    setSelectedPresetId(preset.id);
    setPresetName(preset.name);
    setError("");
  }

  async function duplicatePreset(id: string) {
    const source = chatPresets.find((preset) => preset.id === id);
    if (!source) {
      setError(tr.errPresetSelectUpdate);
      return;
    }
    const now = Date.now();
    const copy: ChatPreset = {
      ...structuredClone(source),
      id: `chat-preset-${now}`,
      name: uniquePresetName(chatPresets, `${source.name.trim() || tr.presetUntitled} copy`),
      isDefault: false,
      is_default: false,
      createdAt: now,
      updatedAt: now,
    };
    await persistChatPresets([...chatPresets, copy]);
    setSelectedPresetId(copy.id);
    setPresetName(copy.name);
    applyChatPresetToState(copy);
    setError("");
  }

  async function renamePreset(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(tr.errPresetNameRequired);
      return;
    }
    const clash = chatPresets.find((preset) =>
      preset.id !== id && preset.name.toLowerCase() === trimmed.toLowerCase());
    if (clash) {
      setError(tr.errPresetNameExists);
      return;
    }
    const next = chatPresets.map((preset) =>
      preset.id === id ? { ...preset, name: trimmed, updatedAt: Date.now() } : preset,
    );
    await persistChatPresets(next);
    if (selectedPresetId === id) setPresetName(trimmed);
    setError("");
  }

  async function saveSelectedPresetSnapshot() {
    if (!selectedPresetId) {
      setError(tr.errPresetSelectUpdate);
      return;
    }
    const selected = chatPresets.find((p) => p.id === selectedPresetId);
    if (!selected) {
      setError(tr.errPresetSelectUpdate);
      return;
    }
    const name = presetName.trim() || selected.name || selected.id;
    const sameName = chatPresets.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (sameName && sameName.id !== selected.id) {
      setError(tr.errPresetNameExists);
      return;
    }
    const snapshot = await chatPresetSnapshot();
    const now = Date.now();
    const next = chatPresets.map((p) =>
      p.id === selected.id ? { ...p, name, ...snapshot, updatedAt: now } : p,
    );
    setChatPresets(next);
    await rpc("settingsChatPresetsSave", { presets: next });
    setError("");
  }

  async function saveAllAgentSettings() {
    await rpc("settingsChatSave", normalizeChatSettings(chat) as unknown as Record<string, unknown>);
    await persistProviderRows();
    if (homeLlmToolsAvailable && tabLoadState.current.tools)
      await saveTools();
    if (homeLlmSkillsAvailable && tabLoadState.current.skills)
      await saveSkills();
    if (selectedPresetId)
      await saveSelectedPresetSnapshot();
    if (mcpClientAvailable && tabLoadState.current.mcp)
      await persistMcpDraft(mcpServers);
  }

  async function loadPresetById(id: string) {
    setSelectedPresetId(id);
    if (!id) {
      setPresetName("");
      setPresetRunner("native");
      setError("");
      return;
    }
    const p = chatPresets.find((x) => x.id === id);
    if (!p) return;
    applyChatPresetToState(p);
    setPresetName(p.name);
    setError("");
  }

  async function deletePreset(id = selectedPresetId) {
    if (!id) {
      setError(tr.errPresetSelectDelete);
      return;
    }
    const next = chatPresets.filter((p) => p.id !== id);
    await persistChatPresets(next);
    const fallback = next.find((preset) => preset.isDefault || preset.is_default) || next[0];
    if (fallback) {
      setSelectedPresetId(fallback.id);
      setPresetName(fallback.name);
      applyChatPresetToState(fallback);
    } else {
      setSelectedPresetId("");
      setPresetName("");
    }
    setError("");
  }

  async function onOk() {
    if (tab === "general") {
      await saveGeneralAndClose();
      return;
    }
    if (tab === "directories") {
      await saveAppPathDirectoriesAndClose();
      return;
    }
    if (tab === "workbench") {
      await saveWorkbenchAndClose();
      return;
    }
    if (tab === "advanced") {
      hostPost({ t: "cweb_close" });
      return;
    }
    if (tab === "audio_video") {
      await saveAudioVideoAndClose();
      return;
    }
    if (tab === "keyboard_shortcuts") {
      await saveKeyboardShortcutsAndClose();
      return;
    }
    if (tab === "tools") {
      setBusy(true);
      setError("");
      try {
        await saveAllAgentSettings();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
        return;
      }
      setBusy(false);
      hostPost({ t: "cweb_close" });
      return;
    }
    if (tab === "skills") {
      setBusy(true);
      setError("");
      try {
        await saveAllAgentSettings();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
        return;
      }
      setBusy(false);
      hostPost({ t: "cweb_close" });
      return;
    }
    if (tab === "providers") {
      await saveProvidersAndClose();
      return;
    }
    if (tab === "mcp") {
      setBusy(true);
      setError("");
      try {
        await saveAllAgentSettings();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
        return;
      }
      setBusy(false);
      hostPost({ t: "cweb_close" });
      return;
    }
    if (tab === "commands") {
      await saveCustomCommandsAndClose();
      return;
    }
    if (tab === "tanit") {
      hostPost({ t: "cweb_close" });
      return;
    }
    if (tab === "security") {
      hostPost({ t: "cweb_close" });
      return;
    }
    if (tab === "models") {
      hostPost({ t: "cweb_close" });
      return;
    }
    if (tab === "chat") {
      setBusy(true);
      setError("");
      try {
        await saveAllAgentSettings();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
        return;
      }
      setBusy(false);
      hostPost({ t: "cweb_close" });
      return;
    }
    await saveChatAndClose();
  }

  const selectedChatPreset = useMemo(
    () => chatPresets.find((preset) => preset.id === selectedPresetId) || null,
    [chatPresets, selectedPresetId],
  );

  useEffect(() => {
    if (tab !== "chat" || !hashPresetId) return;
    if (!tabLoadState.current.chat) return;
    if (!chatPresets.some((preset) => preset.id === hashPresetId)) return;
    if (appliedHashPresetId.current === hashPresetId) return;
    appliedHashPresetId.current = hashPresetId;
    if (hashPresetId === selectedPresetId) return;
    void loadPresetById(hashPresetId);
  }, [tab, hashPresetId, selectedPresetId, chatPresets]);
  const presetDirtyFields = useMemo(
    () => collectChatPresetDirtyFields({
      chat,
      runner: presetRunner,
      addTanitMcpServer: presetAddTanitMcpServer,
      yolo: presetYolo,
      loadAgentMd: presetLoadAgentMd,
      tools: homeLlmToolsAvailable ? tools : undefined,
      skills: homeLlmSkillsAvailable ? skillsSettings : undefined,
      saved: selectedChatPreset,
    }),
    [chat, presetRunner, presetAddTanitMcpServer, presetYolo, presetLoadAgentMd, tools, skillsSettings, selectedChatPreset, homeLlmToolsAvailable, homeLlmSkillsAvailable],
  );
  const presetDirty = presetDirtyFields.length > 0;

  const presetSwitchBar = (
    <PresetSwitchBar
      presets={chatPresets}
      selectedId={selectedPresetId || null}
      onSelect={(id) => void loadPresetById(id)}
      onSetDefault={(id, enabled) => void setDefaultPreset(id, enabled)}
      dirty={presetDirty}
    />
  );
  const renderNavItem = (section: SettingsTab, label: string) => {
    const Icon = SETTINGS_NAV_ICONS[section];
    return (
      <a
        id={`pm-settings-nav-${section}`}
        className={`pm-side-item ${tab === section ? "active" : ""}`}
        data-nav={section}
        href={settingsTabHref(section)}
        title={label}
        aria-current={tab === section ? "page" : undefined}
      >
        <Icon className="pm-side-item-icon" strokeWidth={1.5} aria-hidden />
        <span>{label}</span>
      </a>
    );
  };
  const handleSidebarScroll = (event: UIEvent<HTMLElement>) => {
    const sidebar = event.currentTarget;
    sidebar.classList.add("is-scrolling");
    if (sidebarScrollTimerRef.current !== null)
      window.clearTimeout(sidebarScrollTimerRef.current);
    sidebarScrollTimerRef.current = window.setTimeout(() => {
      sidebar.classList.remove("is-scrolling");
      sidebarScrollTimerRef.current = null;
    }, 650);
  };

  return (
    <I18nContext.Provider value={tr}>
    <div id="pm-settings-root" className="pm-window" data-settings-tab={tab}>
      <div
        id="titlebar"
        className="pm-drag-strip"
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest(".pm-window-controls")) return;
          postWindowCommand("cweb_max");
        }}
      >
        <div className="pm-drag-title">{tr.windowTitleSettings}</div>
        <div id="tb-btns" className="pm-window-controls" aria-label={tr.windowControls}>
          <button id="wbtn-min" type="button" title={tr.windowMinimize} aria-label={tr.windowMinimize} onClick={() => postWindowCommand("cweb_min")}>
            &minus;
          </button>
          <button id="wbtn-max" type="button" title={tr.windowMaximizeRestore} aria-label={tr.windowMaximizeRestore} onClick={() => postWindowCommand("cweb_max")}>
            □
          </button>
          <button id="wbtn-close" className="close" type="button" title={tr.windowClose} aria-label={tr.windowClose} onClick={() => postWindowCommand("cweb_close")}>
            ×
          </button>
        </div>
      </div>
      <div className="pm-settings-shell">
        <SplitPane
          autoSaveId="pm.settings.split.nav"
          className={`pm-settings-split${tab === "wizard" ? " pm-split--wizard" : ""}`}
          defaultSize={200}
          minSize={168}
          maxSize={300}
          collapsedSize={52}
          collapsible
          collapseBelow={880}
          expandAbove={900}
          pauseAutoCollapse={tab === "wizard"}
          ariaLabel={tr.splitNavAria}
          title={tr.splitNavTip}
          start={
        <aside
          id="pm-settings-nav"
          className="pm-sidebar overscroll-contain [scrollbar-color:transparent_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin] [&.is-scrolling]:[scrollbar-color:#a1a1aa_transparent] dark:[&.is-scrolling]:[scrollbar-color:#52525b_transparent]"
          onScroll={handleSidebarScroll}
        >
          <a
            id="pm-settings-nav-wizard"
            className={`pm-side-item ${tab === "wizard" ? "active" : ""}`}
            data-nav="wizard"
            href={settingsTabHref("wizard")}
            title={tr.tabWizard}
            aria-current={tab === "wizard" ? "page" : undefined}
          >
            <Wand2 className="pm-side-item-icon" strokeWidth={1.5} aria-hidden />
            <span>{tr.tabWizard}</span>
          </a>
          {/* ── Settings ─────────────────────────────────────── */}
          <div className="pm-side-group-label">{tr.navGroupSettings}</div>
          {sectionAvailability.general ? renderNavItem("general", tr.tabGeneral) : null}
          {sectionAvailability.devices ? renderNavItem("devices", tr.tabDevices) : null}
          {sectionAvailability.services ? renderNavItem("services", tr.tabServices) : null}
          {sectionAvailability.directories ? renderNavItem("directories", tr.tabDirectories) : null}
          {sectionAvailability.audio_video ? renderNavItem("audio_video", tr.tabAudioVideo) : null}
          {sectionAvailability.keyboard_shortcuts ? renderNavItem("keyboard_shortcuts", tr.tabKeyboardShortcuts) : null}
          {sectionAvailability.commands ? (
            renderNavItem("commands", tr.tabCommands)
          ) : null}
          {sectionAvailability.report ? renderNavItem("report", tr.tabReport) : null}
          {sectionAvailability.variables ? renderNavItem("variables", tr.tabVariables) : null}
          {sectionAvailability.workbench ? renderNavItem("workbench", tr.tabWorkbench) : null}
          {sectionAvailability.advanced ? renderNavItem("advanced", tr.tabAdvanced) : null}

          {/* ── AI ───────────────────────────────────────────── */}
          <div className="pm-side-group-sep" />
          <div className="pm-side-group-label">{tr.navGroupAi}</div>
          {sectionAvailability.providers ? renderNavItem("providers", tr.tabProviders) : null}
          {sectionAvailability.chat ? renderNavItem("chat", tr.tabChat) : null}
          {sectionAvailability.sessions ? renderNavItem("sessions", tr.tabSessions) : null}
          {sectionAvailability.tools ? (
            renderNavItem("tools", tr.tabTools)
          ) : null}
          {sectionAvailability.mcp ? (
            renderNavItem("mcp", tr.tabMcp)
          ) : null}
          {sectionAvailability.skills ? (
            renderNavItem("skills", tr.tabSkills)
          ) : null}
          {sectionAvailability.models ? renderNavItem("models", tr.tabModels) : null}

          {/* ── Security ──────────────────────────────────────── */}
          <div className="pm-side-group-sep" />
          <div className="pm-side-group-label">{tr.navGroupSecurity}</div>
          {sectionAvailability.security ? renderNavItem("security", tr.tabSecurityPermissions) : null}
        </aside>
          }
          end={
        <main
          id={`pm-settings-main-${tab}`}
          className={`pm-main${tab === "commands" || tab === "variables" || tab === "sessions" || tab === "devices" || tab === "tools" || tab === "mcp" || tab === "skills" || tab === "chat" || tab === "models" || tab === "workbench" || tab === "security" || tab === "wizard" || tab === "services" ? " pm-main--fit" : ""}`}
        >
          {!!error && <p className="pm-error">{error}</p>}
          <Suspense fallback={<SettingsTabFallback />}>
          {tab === "wizard" ? (
            <SetupWizard
              draft={wizardDraft}
              pageIndex={wizardPage}
              busy={busy}
              ai={{
                claude: wizardApps.claude,
                codex: wizardApps.codex,
                tanitReady,
                openrouterReady: wizardCreds.openrouter,
                openaiReady: wizardCreds.openai,
                credsLoaded: wizardCreds.loaded,
                existingNames: wizardExistingNames,
              }}
              rpc={rpc}
              host={settingsRpc}
              onPageIndex={setWizardPage}
              onDraft={onWizardDraft}
              onLoginTanit={(browser) => void pixlwizLogin(browser)}
              onLoginOpenRouter={(browser) => void wizardLoginOpenRouter(browser)}
              onLoginOpenAi={(browser) => void wizardLoginOpenAi(browser)}
              onSaveApiKey={(id, apiKey) => void wizardSaveApiKey(id, apiKey)}
              onGetOpenAiKey={wizardOpenAiKeys}
            />
          ) : tab === "devices" ? (
            <DevicesSettingsPanel rpc={rpc} pairNonce={devicesPairNonce} />
          ) : tab === "general" ? (
            <div className="pm-settings-wrap">
              <section className="pm-provider-card">
                {appVersionLabel ? (
                  <div className="pm-row">
                    <label>{tr.lblAppVersion}</label>
                    <input readOnly value={appVersionLabel} />
                  </div>
                ) : null}
                <div className="pm-row">
                  <label>{tr.lblDisplayLanguage}</label>
                  <Select
                    value={general.display_language}
                    onChange={(value) => {
                      setGeneral((g) => ({ ...g, display_language: value }));
                      setLang(value);
                    }}
                    options={[
                      // Endonyms — language pickers always show the native name.
                      { value: "en", label: "English" },
                      { value: "es", label: "Español" },
                      { value: "de", label: "Deutsch" },
                      { value: "it", label: "Italiano" },
                      { value: "fr", label: "Français" },
                      { value: "ar", label: "العربية" },
                      { value: "zh", label: "中文" },
                    ]}
                  />
                </div>
                <div className="pm-row">
                  <label>{tr.lblTheme}</label>
                  <Select
                    value={String(general.theme)}
                    onChange={(value) => setGeneral((g) => ({ ...g, theme: Number(value) as 0 | 1 | 2 }))}
                    options={[
                      { value: "0", label: tr.optThemeSystem },
                      { value: "1", label: tr.optThemeLight },
                      { value: "2", label: tr.optThemeDark },
                    ]}
                  />
                </div>
                <div className="pm-row">
                  <label>{tr.lblFontSize}</label>
                  <Select
                    value={String(general.font_size_extra_pt)}
                    onChange={(value) => setGeneral((g) => ({ ...g, font_size_extra_pt: Number(value) }))}
                    options={[
                      { value: "0", label: tr.optFont0 },
                      { value: "1", label: tr.optFont1 },
                      { value: "2", label: tr.optFont2 },
                      { value: "3", label: tr.optFont3 },
                      { value: "4", label: tr.optFont4 },
                    ]}
                  />
                </div>
                {nativeEditorAvailable ? (
                  <>
                    <div className="pm-row pm-row--check">
                      <label htmlFor="pm-use-native-editor">{tr.lblUseNativeEditor}</label>
                      <Checkbox
                        id="pm-use-native-editor"
                        checked={general.use_native_editor !== false}
                        onCheckedChange={(value) =>
                          setGeneral((g) => ({ ...g, use_native_editor: value === true }))
                        }
                      />
                      <p className="pm-row-help">{tr.helpUseNativeEditor}</p>
                    </div>
                    <div className="pm-row">
                      <label>{tr.lblNativeEditorFontSize}</label>
                      <Select
                        value={String(general.scite_font_size_pt ?? 13)}
                        onChange={(value) =>
                          setGeneral((g) => ({ ...g, scite_font_size_pt: Number(value) }))
                        }
                        options={[10, 11, 12, 13, 14, 15, 16, 18].map((pt) => ({
                          value: String(pt),
                          label: `${pt} pt`,
                        }))}
                      />
                      <p className="pm-row-help">{tr.helpNativeEditorFontSize}</p>
                    </div>
                  </>
                ) : null}
                {mpvPlayerAvailable ? (
                  <div className="pm-row pm-row--check">
                    <label htmlFor="pm-use-mpv-player">{tr.lblUseMpvPlayer}</label>
                    <Checkbox
                      id="pm-use-mpv-player"
                      checked={general.use_mpv_player !== false}
                      onCheckedChange={(value) =>
                        setGeneral((g) => ({ ...g, use_mpv_player: value === true }))
                      }
                    />
                    <p className="pm-row-help">{tr.helpUseMpvPlayer}</p>
                  </div>
                ) : null}
                {nativeAudioPlayerAvailable ? (
                  <div className="pm-row pm-row--check">
                    <label htmlFor="pm-use-native-audio-player">{tr.lblUseNativeAudioPlayer}</label>
                    <Checkbox
                      id="pm-use-native-audio-player"
                      checked={general.use_native_audio_player !== false}
                      onCheckedChange={(value) =>
                        setGeneral((g) => ({ ...g, use_native_audio_player: value === true }))
                      }
                    />
                    <p className="pm-row-help">{tr.helpUseNativeAudioPlayer}</p>
                  </div>
                ) : null}
                {native3dViewerAvailable ? (
                  <div className="pm-row pm-row--check">
                    <label htmlFor="pm-use-native-3d-viewer">{tr.lblUseNative3dViewer}</label>
                    <Checkbox
                      id="pm-use-native-3d-viewer"
                      checked={general.use_native_3d_viewer !== false}
                      onCheckedChange={(value) =>
                        setGeneral((g) => ({ ...g, use_native_3d_viewer: value === true }))
                      }
                    />
                    <p className="pm-row-help">{tr.helpUseNative3dViewer}</p>
                  </div>
                ) : null}
              </section>
              <GeneralUpdatesCard rpc={rpc} />
              <CompanionAppsCard />
              <GeneralDirectoriesCard
                general={general}
                policyDefaultFolder={policyDefaultFolder}
                policyTempDirectory={policyTempDirectory}
                defaultConfigDir={defaultConfigDir}
                configDirReadOnly={configDirReadOnly}
                effectiveConfigDir={effectiveConfigDir}
                effectiveTempDir={effectiveTempDir}
                effectiveModelsDir={effectiveModelsDir}
                exeDirectory={exeDirectory}
                showModelsDirectory={sectionAvailability.models}
                busy={busy}
                onChange={(patch) => setGeneral((g) => ({ ...g, ...patch }))}
                onPickPath={pickNativePath}
              />
            </div>
          ) : tab === "directories" ? (
            <div className="pm-settings-wrap">
              <p className="m-0 mb-3 text-[12px] leading-5 text-zinc-600 dark:text-zinc-400">
                {tr.descDirectories}
              </p>
              <FindApplicationCard
                busy={busy}
                directories={appPathDirectories}
                onAddDirectory={(row) =>
                  setAppPathDirectories((current) => upsertAppPathDirectory(current, row))
                }
                onResolve={(request: ResolveApplicationRequest) =>
                  rpc<ResolveApplicationReply>("settingsResolveApplication", request)
                }
              />
              <AppPathDirectoriesCard
                directories={appPathDirectories}
                busy={busy}
                onChange={setAppPathDirectories}
                onPickPath={pickNativePath}
              />
              <BookmarksCard
                bookmarks={bookmarks}
                busy={busy}
                onChange={setBookmarks}
                onPickPath={pickNativePath}
              />
            </div>
          ) : tab === "advanced" ? (
            <BackupSettingsPanel
              busy={busy}
              encryptExport={encryptExport}
              labels={{
                title: tr.titleAdvanced,
                secSettingsFile: tr.secSettingsFile,
                descSettingsFile: tr.descSettingsFile,
                lblEncryptExport: tr.lblEncryptExport,
                btnExportSettings: tr.btnExportSettings,
                btnImportSettings: tr.btnImportSettings,
                secClipboard: tr.secClipboard,
                descClipboard: tr.descClipboard,
                btnCopyToClipboard: tr.btnCopyToClipboard,
                btnPasteFromClipboard: tr.btnPasteFromClipboard,
                secProfileArchive: tr.secProfileArchive,
                descProfileArchive: tr.descProfileArchive,
                btnExportArchive: tr.btnExportArchive,
                btnImportArchive: tr.btnImportArchive,
                secPmbackup: tr.secPmbackup,
                descPmbackup: tr.descPmbackup,
                hintCloudStorageKey: tr.hintCloudStorageKey,
                lblAdvancedBackupKey: tr.lblAdvancedBackupKey,
                helpAdvancedBackupKey: tr.helpAdvancedBackupKey,
                btnExportCloudStorageKey: tr.btnExportCloudStorageKey,
                btnImportCloudStorageKey: tr.btnImportCloudStorageKey,
                btnRegenerateCloudStorageKey: tr.btnRegenerateCloudStorageKey,
                lblProfileEncryption: tr.lblProfileEncryption,
                helpProfileEncryption: tr.helpProfileEncryption,
                btnResetProfileEncryption: tr.btnResetProfileEncryption,
                lblPmbackupPassphrase: tr.lblPmbackupPassphrase,
                helpPmbackupPassphrase: tr.helpPmbackupPassphrase,
                btnExportPmbackup: tr.btnExportPmbackup,
                btnImportPmbackup: tr.btnImportPmbackup,
                tabLocalBackup: tr.tabLocalBackup,
                tabCloudBackup: tr.tabCloudBackup,
                secCloudSync: tr.secCloudSync,
                descCloudSync: tr.descCloudSync,
                lblCloudRemoteDir: tr.lblCloudRemoteDir,
                lblCloudIncludeCommands: tr.lblCloudIncludeCommands,
                lblCloudIncludeMcp: tr.lblCloudIncludeMcp,
                lblCloudIncludePrompts: tr.lblCloudIncludePrompts,
                lblCloudIncludeHomePage: tr.lblCloudIncludeHomePage,
                btnCloudUpload: tr.btnCloudUpload,
                btnCloudDownload: tr.btnCloudDownload,
                secSecureAssets: secureStorageAvailable ? "Secure assets" : "Config files",
                descSecureAssets: secureStorageAvailable
                  ? "Edit, import, or export signed config assets. Updates require the configured local verification policy."
                  : "Import or export plain config files from the profile directory.",
                btnEditAsset: "Edit",
                btnImportAsset: "Import",
                btnExportAsset: "Export",
              }}
              secureAssets={backupSecureAssets}
              showCloudSync={tanitAuthAvailable}
              showEncryptExport={secureStorageAvailable}
              showEditAsset={secureStorageAvailable}
              onEditSecureAsset={onEditSecureAsset}
              onImportSecureAsset={(asset) => void onImportSecureAsset(asset)}
              onExportSecureAsset={(asset) => void onExportSecureAsset(asset)}
              onEncryptExportChange={setEncryptExport}
              onExportSettings={() => void onExportSettings()}
              onImportSettings={() => void onImportSettings()}
              onCopyToClipboard={() => void onCopySettingsToClipboard()}
              onPasteFromClipboard={() => void onPasteSettingsFromClipboard()}
              onExportArchive={() => void onExportArchive()}
              onImportArchive={() => void onImportArchive()}
              cloudStorageKeyPath={cloudStorageKeyPath}
              pmbackupPassphrase={pmbackupPassphrase}
              onPmbackupPassphraseChange={setPmbackupPassphrase}
              onExportCloudStorageKey={() => void onExportCloudStorageKey()}
              onImportCloudStorageKey={() => void onImportCloudStorageKey()}
              onRegenerateCloudStorageKey={() => void onRegenerateCloudStorageKey()}
              onResetProfileEncryption={onResetProfileEncryption}
              onExportPmbackup={() => void onExportPmbackup()}
              onImportPmbackup={() => void onImportPmbackup()}
              cloudRemoteDir={cloudRemoteDir}
              includeCloudCommands={includeCloudCommands}
              includeCloudMcp={includeCloudMcp}
              includeCloudPrompts={includeCloudPrompts}
              includeCloudHomePage={includeCloudHomePage}
              onCloudRemoteDirChange={setCloudRemoteDir}
              onIncludeCloudCommandsChange={setIncludeCloudCommands}
              onIncludeCloudMcpChange={setIncludeCloudMcp}
              onIncludeCloudPromptsChange={setIncludeCloudPrompts}
              onIncludeCloudHomePageChange={setIncludeCloudHomePage}
              showIncludeHomePage={homePageAvailable}
              onCloudUpload={() => void onCloudUploadSettings()}
              onCloudDownload={() => void onCloudDownloadSettings()}
            />
          ) : tab === "mcp" && mcpClientAvailable ? (
            <div className="pm-settings-wrap pm-custom-panel">
              {presetSwitchBar}
              <McpSettingsPanel
                busy={busy}
                mcpJsonPath={mcpJsonPath}
                mcpServers={mcpServers}
                mcpPingData={mcpPingData}
                pingingServerName={pingingServerName}
                mcpToolsEnabled={tools.mcp_tools_enabled}
                disabledMcpServers={tools.disabled_mcp_servers}
                disabledMcpTools={tools.disabled_mcp_tools}
                labels={{
                  addServer: tr.mcpAddServer,
                  ping: tr.mcpPing,
                  removeServer: tr.mcpRemoveServer,
                  path: tr.mcpPath,
                  enabled: tr.mcpEnabled,
                  serverName: tr.mcpServerName,
                  type: tr.mcpType,
                  typeAuto: tr.mcpTypeAuto,
                  typeStdio: tr.mcpTypeStdio,
                  typeSse: tr.mcpTypeSse,
                  typeStreamableHttp: tr.mcpTypeStreamableHttp,
                  command: tr.mcpCommand,
                  args: tr.mcpArgs,
                  url: tr.mcpUrl,
                  headers: tr.mcpHeaders,
                  env: tr.mcpEnv,
                  toolTimeout: tr.mcpToolTimeout,
                  enabledTools: tr.mcpEnabledTools,
                  mcpMaster: tr.toolsMcpMaster,
                  useInPreset: tr.mcpUseInPreset,
                  searchPlaceholder: tr.mcpSearchPh,
                  searchAria: tr.mcpSearchAria,
                  selectHint: tr.mcpSelectHint,
                  noMatch: tr.mcpNoMatch,
                  noToolsYet: tr.mcpNoToolsYet,
                }}
                onAddServer={addMcpServer}
                onRemoveServer={removeMcpServer}
                onPingServer={(name) => void pingMcp(name)}
                onServerEnabled={onMcpServerEnabled}
                onServerField={onMcpServerField}
                onToolToggle={onMcpToolToggle}
                onToggleMcpToolsEnabled={(value) => setTools((s) => ({ ...s, mcp_tools_enabled: value }))}
                onToggleMcpServerPreset={(name, enabled) =>
                  setTools((s) => {
                    const set = new Set(s.disabled_mcp_servers);
                    if (enabled) set.delete(name);
                    else set.add(name);
                    return { ...s, disabled_mcp_servers: Array.from(set) };
                  })
                }
                onToggleMcpTool={onToggleMcpTool}
                onCallTool={callMcpTool}
                onEditMcpJson={(path) => hostPost({ t: "hostShellEditDocument", path })}
              />
            </div>
          ) : tab === "tools" && homeLlmToolsAvailable ? (
            <div className="pm-settings-wrap pm-custom-panel">
              {presetSwitchBar}
              <ToolsSettingsPanel
                tools={tools}
                allToolIds={allAgentToolIds}
                allTools={allAgentTools}
                labels={{
                  pathEnabled: tr.toolsPathEnabled,
                  searchPlaceholder: tr.toolsSearchPh,
                  searchAria: tr.toolsSearchAria,
                  selectHint: tr.toolsSelectHint,
                  noMatch: tr.toolsNoMatch,
                }}
                onTogglePathTool={(toolId, enabled) =>
                  setTools((s) => {
                    const set = new Set(s.disabled_path_tools);
                    if (enabled) set.delete(toolId);
                    else set.add(toolId);
                    return { ...s, disabled_path_tools: Array.from(set) };
                  })
                }
              />
            </div>
          ) : tab === "skills" && homeLlmSkillsAvailable ? (
            <div className="pm-settings-wrap pm-custom-panel">
              {presetSwitchBar}
              <SkillsSettingsPanel
                busy={busy}
                settings={skillsSettings}
                onToggleEnabled={(value) => setSkillsSettings((s) => ({ ...s, enabled: value }))}
                onToggleRoamingEnabled={(value) => setSkillsSettings((s) => ({ ...s, roaming_enabled: value }))}
                onToggleWorkspaceEnabled={(value) => setSkillsSettings((s) => ({ ...s, workspace_enabled: value }))}
                onSave={() => void saveSkills()}
                onRefresh={() => void refreshSkills()}
                onToggleSkillPinned={toggleSkillPinned}
                onToggleSkillDisabled={toggleSkillDisabled}
                onOpenSkill={(path) => hostPost({ t: "hostShellOpenPath", path })}
                onEditSkill={(path) => hostPost({ t: "hostShellEditDocument", path })}
                onExploreFolder={(path) => hostPost({ t: "hostShellExploreFolder", path })}
                onReadSkill={readSkill}
                renderMarkdown={renderSkillMarkdown}
                onHubSearch={searchSkillHub}
                onHubCancel={cancelSkillHub}
                onHubDetail={readSkillHub}
                onHubInstall={installSkillHub}
                onRemoveRoaming={removeRoamingSkill}
              />
            </div>
          ) : tab === "sessions" ? (
            <div className="flex h-full min-h-0 max-w-none flex-1 flex-col p-2.5">
              <SessionsSettingsPanel rpc={rpc} />
            </div>
          ) : tab === "commands" && customCommandsAvailable ? (
              <CustomCommandsSettingsPanel
                host={settingsRpc}
                busy={busy}
                remoteCommandsAvailable={remoteVfsAvailable && isAppFeatureEnabled(appFeatures, "FEATURE_BROWSER", false)}
                initialCommandId={initialCommandSettingsId}
                commandsPath={customCommandsPath}
                document={customCommandsDoc}
                tablerIcons={tablerIcons}
                cliCommands={cliCommands}
                appCommands={appCommands}
                cliCommandSchemas={cliCommandSchemas}
                cliTree={cliTree}
                audioDevices={{
                  inputs: (audioVideoDevices?.audio_inputs || []).map((d) => d.name).filter(Boolean),
                  outputs: (audioVideoDevices?.audio_outputs || []).map((d) => d.name).filter(Boolean),
                  loopback: (audioVideoDevices?.desktop_audio_inputs || []).map((d) => d.name).filter(Boolean),
                  cameras: (audioVideoDevices?.video_captures || []).map((d) => d.name).filter(Boolean),
                }}
                providerOptions={customCommandProviderOptions}
                modelOptionsByProvider={customCommandModelOptionsByProvider}
                scopedModelOptionsByProvider={customCommandScopedModelOptionsByProvider}
                routerOptions={customCommandRouterOptions}
                routerModelOptionsByProvider={customCommandRouterModelOptionsByProvider}
                providerDefaults={customCommandProviderDefaults}
                variableOptions={commandVariableOptions}
                featureConsole={consoleAvailable}
                featureQueueView={queueViewAvailable}
                onPickPath={pickNativePath}
                onEditScript={(path) => hostPost({ t: "hostShellEditDocument", path })}
                onLoadXbloxScriptInfo={loadXbloxScriptInfo}
                onChange={setCustomCommandsDoc}
                onReload={() => void reloadCustomCommands()}
                treeExpansion={commandTreeExpansion}
                onTreeExpansionChange={setCommandTreeExpansion}
                editorSectionOpen={commandEditorSectionOpen}
                onEditorSectionOpenChange={onCommandEditorSectionOpenChange}
              />
          ) : tab === "variables" ? (
            <div className="pm-settings-wrap pm-custom-panel">
              <h1 className="sr-only">{tr.titleVariables}</h1>
              <VariablesEditor
                onLoad={async () => {
                  const data = await rpc<{ variables?: Record<string, unknown> }>("settingsVariablesGet");
                  const variables = data.variables && typeof data.variables === "object" ? data.variables : {};
                  setUserVariables(variables);
                  tabLoadState.current.variables = true;
                  return variables;
                }}
                onSave={saveUserVariables}
              />
            </div>
          ) : tab === "providers" ? (
            <div className="pm-settings-wrap">
              <ProviderSettingsPanel
                rows={rows}
                trialOverlayLabel={licenseGate.overlayLabel}
                showKey={showKey}
                oauth={providerOauth}
                pixlwiz={pixlwiz}
                renderCopyIcon={() => <IconCopy />}
                renderEyeIcon={(visible) => visible ? <IconEyeOff /> : <IconEye />}
                renderLoginIcon={() => <IconLogin />}
                onField={onProviderField}
                onCopyApiKey={(apiKey) => void copyTextToClipboard(apiKey)}
                onToggleKeyVisible={(id) => setShowKey((s) => ({ ...s, [id]: !s[id] }))}
                onLoginOAuth={(providerId) => void loginProviderOAuth(providerId)}
                onLogoutOAuth={(providerId) => void logoutProviderOAuth(providerId)}
                onOpenApiKeys={(providerId) => {
                  void rpc("settingsProviderOAuthLogin", { providerId, keysPage: true }).catch((e) => {
                    setError(e instanceof Error ? e.message : String(e));
                  });
                }}
                onPixlwizLogin={() => void pixlwizLogin()}
                onPixlwizLogout={() => void pixlwizLogout()}
                onPixlwizRefresh={() => void refreshPixlwizStatus()}
                onTestProvider={async (providerId) => {
                  try {
                    if (providerId === "openai" && openaiNeedsKey())
                      return { error: "No credentials configured" };
                    const data = await rpc<ProviderModelsGetReply>("settingsProviderModelsGet", {
                      providerId,
                      forceRefresh: true,
                    });
                    return { count: (data.models || []).length };
                  } catch (e) {
                    const msg = e instanceof Error ? e.message : String(e);
                    // Providers not in the model-listing registry return "unsupported provider:".
                    // In that case report credential status from what we already know.
                    if (msg.startsWith("unsupported provider:")) {
                      const row = rows.find((r) => r.id === providerId);
                      const hasCreds = !!(row?.apiKey?.trim()) || !!(row?.hasOAuthToken);
                      return hasCreds
                        ? { count: -1 } // sentinel → "✓ Configured"
                        : { error: "No credentials configured" };
                    }
                    return { error: msg };
                  }
                }}
              />
            </div>
          ) : tab === "workbench" ? (
            <WorkbenchSettingsPanel
              workbench={workbench}
              activeWorkbench={activeWorkbench}
              defaultWorkbench={defaultWorkbench}
              visibleSlots={visibleWorkbenchSlots}
              capabilities={workbenchCapabilities}
              soundNotificationsEnabled={soundNotificationsEnabled}
              onSetActiveWorkbench={setActiveWorkbench}
              onSetDefaultWorkbench={(slot) => {
                setDefaultWorkbench(slot);
                rpc("settingsWorkbenchSave", { slot, is_default: true } as unknown as Record<string, unknown>).catch(() => {});
              }}
              onSetSlot={(slot, patch) =>
                setWorkbench((wb) => ({ ...wb, [slot]: { ...wb[slot], ...patch } }))
              }
              onSetSoundNotificationsEnabled={setSoundNotificationsEnabled}
            />
          ) : tab === "chat" ? (
            <div className="pm-settings-wrap pm-custom-panel">
              <PresetsSettingsPanel
                presets={chatPresets}
                selectedId={selectedPresetId || null}
                onSelect={(id) => void loadPresetById(id)}
                onRename={(id, name) => void renamePreset(id, name)}
                onSetDefault={(id, enabled) => void setDefaultPreset(id, enabled)}
                onAdd={() => void addPreset()}
                onDuplicate={(id) => void duplicatePreset(id)}
                onDelete={(id) => void deletePreset(id)}
                onUpdate={() => void saveSelectedPresetSnapshot()}
                dirty={presetDirty}
              >
              <ChatProviderSettingsPanel
                chat={chat}
                trialLockNotice={
                  licenseGate.trialExpired
                    ? "Trial ended: paid cloud LLM routers are disabled. Use Tanit or a localhost endpoint."
                    : undefined
                }
                labels={{
                  secText: tr.secText,
                  lblRouter: tr.lblRouter,
                  lblModel: tr.lblModel,
                  lblMaxIter: tr.lblMaxIter,
                  lblPlanner: tr.lblPlanner,
                  secRealtime: tr.secRealtime,
                  secLive: tr.secLive,
                  lblApiMode: tr.lblApiMode,
                  optApiModeCompletion: tr.optApiModeCompletion,
                  optApiModeResponses: tr.optApiModeResponses,
                  lblRealtimeRouter: tr.lblRealtimeRouter,
                  lblRealtimeModel: tr.lblRealtimeModel,
                  lblRealtimeVoice: tr.lblRealtimeVoice,
                  lblLiveRouter: tr.lblLiveRouter,
                  lblLiveModel: tr.lblLiveModel,
                  lblLiveVoice: tr.lblLiveVoice,
                  lblLiveDelegation: tr.lblLiveDelegation,
                  lblLiveEagerness: tr.lblLiveEagerness,
                  lblLiveIdle: tr.lblLiveIdle,
                  optLiveIdleOff: tr.optLiveIdleOff,
                  optLiveVoiceInherit: tr.optLiveVoiceInherit,
                  secPlanner: tr.secPlanner,
                  lblPlannerProvider: tr.lblPlannerProvider,
                  lblPlannerModel: tr.lblPlannerModel,
                  secSecurityAgent: "AI consent reviewer",
                  lblSecurityProvider: "Reviewer router",
                  lblSecurityModel: "Reviewer model",
                  optInheritFromPlanner: "Inherit from planner",
                  optInheritFromChat: tr.optInheritFromChat,
                  secImage: tr.secImage,
                  secImageGeneration: tr.secImageGeneration,
                  lblImageProvider: tr.lblImageProvider,
                  lblImageModel: tr.lblImageModel,
                  secImageVision: tr.secImageVision,
                  lblRecognitionProvider: tr.lblRecognitionProvider,
                  lblRecognitionModel: tr.lblRecognitionModel,
                  secVideo: tr.secVideo,
                  lblVideoProvider: tr.lblVideoProvider,
                  lblVideoModel: tr.lblVideoModel,
                  secOcr: tr.secOcr,
                  lblOcrProvider: tr.lblOcrProvider,
                  lblOcrModel: tr.lblOcrModel,
                  secAudio: tr.secAudio,
                  grpVoiceInput: tr.grpVoiceInput,
                  lblSttProvider: tr.lblSttProvider,
                  lblSttModel: tr.lblSttModel,
                  grpVoiceOutput: tr.grpVoiceOutput,
                  lblTtsProvider: tr.lblTtsProvider,
                  lblTtsModel: tr.lblTtsModel,
                  lblTtsVoice: tr.lblTtsVoice,
                  lblVibevoiceModel: tr.lblVibevoiceModel,
                  lblVibevoiceTokenizer: tr.lblVibevoiceTokenizer,
                  lblVibevoiceVoice: tr.lblVibevoiceVoice,
                  lblCollection: tr.lblCollection,
                  phVibevoiceVoice: tr.phVibevoiceVoice,
                  lblAgentRunner: tr.lblAgentRunner,
                  lblYoloMode: tr.lblYoloMode,
                  hintYoloMode: tr.hintYoloMode,
                  lblLoadAgentMd: tr.lblLoadAgentMd,
                  hintLoadAgentMd: tr.hintLoadAgentMd,
                  lblBaseUrl: tr.lblBaseUrl,
                  phCustomBaseUrl: tr.phCustomBaseUrl,
                  hintCustomBaseUrl: tr.hintCustomBaseUrl,
                  lblCustomEndpointPreset: tr.lblCustomEndpointPreset,
                  optCustomEndpointManual: tr.optCustomEndpointManual,
                  grpCustomEndpointLocal: tr.grpCustomEndpointLocal,
                  grpCustomEndpointCloud: tr.grpCustomEndpointCloud,
                  lblAddTanitMcpServer: tr.lblAddTanitMcpServer,
                  hintAddTanitMcpServer: tr.hintAddTanitMcpServer,
                }}
                agentRunner={presetRunner}
                onAgentRunnerChange={setPresetRunner}
                addTanitMcpServer={presetAddTanitMcpServer}
                onAddTanitMcpServerChange={setPresetAddTanitMcpServer}
                yoloMode={presetYolo}
                onYoloModeChange={setPresetYolo}
                loadAgentMd={presetLoadAgentMd}
                onLoadAgentMdChange={setPresetLoadAgentMd}
                realtimeAvailable={realtimeAvailable}
                liveAvailable={liveAvailable}
                audioAvailable={chatPresetCapabilities.audio}
                videoAvailable={chatPresetCapabilities.video}
                providerOptions={providerOptions}
                imageCloudProviderOptions={imageCloudProviderOptions}
                visionCloudProviderOptions={visionCloudProviderOptions}
                videoCloudProviderOptions={videoCloudProviderOptions}
                ocrCloudProviderOptions={ocrCloudProviderOptions}
                routerOptions={routerOptions}
                realtimeRouterOptions={realtimeRouterOptions}
                liveRouterOptions={liveRouterOptions}
                ocrProviderOptions={ocrProviderOptions}
                sttProviderOptions={sttProviderOptions}
                ttsProviderOptions={ttsProviderOptions}
                localMediaProviders={localMediaProviders}
                chatModelOptions={chatModelTypeahead}
                plannerModelOptions={plannerModelTypeahead}
                securityModelOptions={securityModelTypeahead}
                realtimeModelOptions={realtimeModelOptions}
                liveModelOptions={liveModelOptions}
                imageModelOptions={imageModelTypeahead}
                visionModelOptions={visionModelTypeahead}
                videoModelOptions={videoModelTypeahead}
                ocrModelOptions={ocrModelTypeahead}
                sttModelOptions={sttModelTypeahead}
                ttsModelOptions={ttsModelTypeahead}
                ttsVoiceOptions={ttsVoiceTypeahead}
                replicateCollections={replicateCollections}
                replicateCollectionByScope={replicateCollectionByScope}
                renderRefreshButton={(scope) => <ModelRefreshButton scope={scope} />}
                onChatField={onChatField}
                onReplicateCollectionChange={onReplicateCollectionChange}
                onResolveReplicateCollectionFromModel={(scope, model) => void resolveReplicateCollectionFromModel(scope, model)}
                dirtyFields={presetDirtyFields}
              />
              </PresetsSettingsPanel>
            </div>
          ) : tab === "audio_video" ? (
            <div className="pm-settings-wrap">
              <section className="pm-provider-card">
                <AudioVideoDevicePanel
                  settings={audioVideoSettings}
                  devices={audioVideoDevices}
                  capabilities={audioVideoCapabilities}
                  busy={busy}
                  labels={{
                    secAudioInputDevice:    tr.secAudioInputDevice,
                    secVideoDevice:         tr.secVideoDevice,
                    lblAudioInputDevice:    tr.lblAudioInputDevice,
                    lblAudioOutputDevice:   tr.lblAudioOutputDevice,
                    lblAudioInputSource:    tr.lblAudioInputSource,
                    lblDesktopAudioDevice:  tr.lblDesktopAudioDevice,
                    lblMicGain:             tr.lblMicGain,
                    lblDesktopGain:         tr.lblDesktopGain,
                    optAudioSourceMic:      tr.optAudioSourceMic,
                    optAudioSourceDesktop:  tr.optAudioSourceDesktop,
                    optAudioSourceMix:      tr.optAudioSourceMix,
                    lblVideoCaptureDevice:  tr.lblVideoCaptureDevice,
                    lblDeviceAbsentPolicy:  tr.lblDeviceAbsentPolicy,
                    optDeviceAbsentFallback: tr.optDeviceAbsentFallback,
                    optDeviceAbsentFail:    tr.optDeviceAbsentFail,
                    hintDeviceEmpty:        tr.hintDeviceEmpty,
                    btnRefreshDevices:      tr.btnRefreshDevices,
                  }}
                  onChange={setAudioVideoSettings}
                  onRefresh={() => void refreshAudioVideoDevices()}
                />
                {audioVideoCapabilities.voiceCommands ? (
                  <VoiceCommandSettingsPanel
                    settings={voiceCommandSettings}
                    busy={busy}
                    audioInputs={audioVideoDevices?.audio_inputs || []}
                    fallbackInputDevice={audioVideoSettings.audio_input_device}
                    sttProviderOptions={sttProviderOptions}
                    sttModelOptions={voiceSttModelOptions}
                    deepFilterAvailable={audioVideoCapabilities.deepFilter}
                    gtcrnAvailable={audioVideoCapabilities.gtcrn}
                    labels={{
                      secVoiceCommands: tr.secVoiceCommands,
                      descVoiceCommands: tr.descVoiceCommands,
                      lblVoiceCommandsEnabled: tr.lblVoiceCommandsEnabled,
                      lblVoiceWakePhrase: tr.lblVoiceWakePhrase,
                      hintVoiceWakePhrase: tr.hintVoiceWakePhrase,
                      lblVoiceAudioInputDevice: tr.lblVoiceAudioInputDevice,
                      hintVoiceAudioInputFallback: tr.hintVoiceAudioInputFallback,
                      lblVoiceRoute: tr.lblVoiceRoute,
                      optVoiceRouteTrigger: tr.optVoiceRouteTrigger,
                      optVoiceRouteAgent: tr.optVoiceRouteAgent,
                      lblVoiceFilter: tr.lblVoiceFilter,
                      optVoiceFilterAuto: tr.optVoiceFilterAuto,
                      optVoiceFilterOff: tr.optVoiceFilterOff,
                      optVoiceFilterDeepfilter: tr.optVoiceFilterDeepfilter,
                      optVoiceFilterGtcrn: tr.optVoiceFilterGtcrn,
                      lblVoiceFilterModel: tr.lblVoiceFilterModel,
                      lblVoicePostFilter: tr.lblVoicePostFilter,
                      lblVoiceFilterBlend: tr.lblVoiceFilterBlend,
                      hintVoiceFilterBlend: tr.hintVoiceFilterBlend,
                      lblSttProvider: tr.lblSttProvider,
                      lblSttModel: tr.lblSttModel,
                      optVoiceSttDefault: tr.optVoiceSttDefault,
                      lblVoiceLanguage: tr.lblVoiceLanguage,
                      lblVoiceBackend: tr.lblVoiceBackend,
                      hintVoiceBackend: tr.hintVoiceBackend,
                      optVoiceBackendGpu: tr.optVoiceBackendGpu,
                      optVoiceBackendCpu: tr.optVoiceBackendCpu,
                    }}
                    onChange={setVoiceCommandSettings}
                  />
                ) : null}
              </section>
            </div>
          ) : tab === "models" ? (
            <ModelsSettingsPanel host={settingsRpc} renderMarkdown={renderSkillMarkdown} />
          ) : tab === "keyboard_shortcuts" ? (
            <KeyboardShortcutsPanel
              commands={kbsCommands}
              commandShortcuts={listCustomCommandShortcuts(customCommandsDoc)}
              busy={busy}
              labels={{
                title:         tr.titleKeyboardShortcuts,
                command:       tr.kbsCommand,
                shortcut:      tr.kbsShortcut,
                noShortcut:    tr.kbsNoShortcut,
                recording:     tr.kbsRecording,
                resetDefaults: tr.kbsResetDefaults,
                clearTip:      tr.kbsClearTip,
                captureHint:   tr.kbsCaptureHint,
                searchPh:      tr.kbsSearchPh,
                searchAria:    tr.kbsSearchAria,
                searchEmpty:   tr.kbsSearchEmpty,
                collisionBanner: tr.kbsCollisionBanner,
                collisionWith: tr.kbsCollisionWith,
                collisionCommand: tr.kbsCollisionCommand,
                showConflicts: tr.kbsShowConflicts,
                showAll:       tr.kbsShowAll,
                customCommandsGroup: tr.kbsCustomCommandsGroup,
                globalHint:    tr.kbsGlobalHint,
                resolveClearThis: tr.kbsResolveClearThis,
                resolveKeepThis: tr.kbsResolveKeepThis,
                resolveClearNamed: tr.kbsResolveClearNamed,
              }}
              onShortcutChange={(id, combo) =>
                setKbsCommands((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, shortcut: combo } : c)),
                )
              }
              onCommandShortcutChange={(id, combo) =>
                setCustomCommandsDoc((prev) => setCustomCommandShortcut(prev, id, combo))
              }
              onResetDefaults={kbsResetDefaults}
            />
          ) : tab === "services" ? (
            <ServicesSettingsPanel rpc={rpc} />
          ) : tab === "report" ? (
            <ReportSettingsPanel rpc={rpc} hostPost={hostPost} />
          ) : tab === "security" ? (
            <SecuritySettingsPanel
              profile={securityProfile}
              grants={securityGrants}
              sandboxPaths={sandboxPaths}
              busy={busy}
              error={securityError}
              onProfileChange={(p) => void saveSecurityProfile(p)}
              onRevoke={revokeGrant}
              onRevokeAll={() => void revokeAllGrants()}
              onExport={exportGrants}
              onImport={importGrants}
              onSandboxPathsChange={(p) => void saveSandboxPaths(p)}
              onPickPath={pickNativePath}
            />
          ) : null}
          </Suspense>
        </main>
          }
        />
      </div>
      <footer className="pm-footer">
        {tab === "wizard" ? (
          <>
            <div className="pm-footer-left">
              <button
                className="btn"
                type="button"
                disabled={busy || wizardPage <= 0}
                onClick={() => setWizardPage((page) => Math.max(0, page - 1))}
              >
                {tr.wizardPrev}
              </button>
              <button
                className="btn"
                type="button"
                disabled={busy || wizardPage >= WIZARD_PAGES.length - 1}
                onClick={() => setWizardPage((page) => Math.min(WIZARD_PAGES.length - 1, page + 1))}
              >
                {tr.wizardNext}
              </button>
            </div>
            <div className="pm-footer-right">
              <button className="btn" type="button" disabled={busy} onClick={leaveWizard}>
                {tr.cancel}
              </button>
              <button className="btn pm-btn-primary" type="button" disabled={busy || !wizardDraft} onClick={() => void commitWizard()}>
                {busy ? "..." : tr.ok}
              </button>
            </div>
          </>
        ) : (
        <div className="pm-footer-right">
        <button className="btn" type="button" onClick={() => hostPost({ t: "cweb_close" })}>
          {tr.cancel}
        </button>
        <button className="btn pm-btn-primary" type="button" disabled={busy} onClick={() => void onOk()}>
          {busy ? "..." : tr.ok}
        </button>
        </div>
        )}
      </footer>
    </div>
    </I18nContext.Provider>
  );
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found");

// Monaco's layout observer and its dispose cancellation are not dialog failures.
// The dev overlay treats both as an uncaught crash and covers the variable editor.
window.addEventListener("error", (event) => {
  const message = event.message || "";
  if (
    message === "ResizeObserver loop completed with undelivered notifications."
    || message === "ResizeObserver loop limit exceeded"
  ) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  const message = reason instanceof Error ? reason.message : String(reason ?? "");
  if (message === "Canceled") {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

const bootT0 = performance.now();
bootProbeMark("settings:module");

void ensureDevAppFeatures().finally(() => {
  bootProbeMark("settings:features-done");
  settingsLog("info", "boot:features-done", { ms: Math.round(performance.now() - bootT0) });
  createRoot(rootEl).render(
    <StrictMode>
      <ConfirmDialogProvider>
        <RouterProvider router={router} />
      </ConfirmDialogProvider>
    </StrictMode>,
  );
  bootProbeMark("settings:render");
  settingsLog("info", "boot:render", { ms: Math.round(performance.now() - bootT0) });
});
