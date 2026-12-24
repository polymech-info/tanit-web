import type { CommandPlatformId } from "../command-platforms";
import type { CommandRequirementId } from "../command-requirements";
import type { CommandTagId } from "../command-tags";
import type { CommandCurrencyId, CommandPricing, CommandPricingKind } from "../command-constants";
import type { BlockManifestParam } from "../xblox/manifest";

export type {
  CommandCurrencyId,
  CommandPricing,
  CommandPricingKind,
} from "../command-constants";

export type SetVariableUserData = {
  variable?: string;
  type?: "bool" | "int" | "enum";
  value?: string | number;
  injection?: {
    system?: string;
    planner?: string;
  };
};

/** Explorer registration file-type mask. Maps to curated extension tables in
 *  register_explorer.cpp (MediaKind-aligned). Absent/empty = all targets. */
export type ExplorerFileType = "image" | "video" | "audio" | "text" | "folder";

export type CommandAuthor = {
  name?: string;
  link?: string;
};

/** One n:n row: accepted input extensions → generated output extensions. */
export type CommandExtensionMap = {
  accepts: string[];
  generates: string[];
  /** Optional note shown in catalog/docs for this mapping row. */
  description?: string;
};

export type ScheduleKind = "once" | "interval" | "daily" | "weekly" | "monthly" | "cron";
export type ScheduleOverlapPolicy = "skip" | "queueOne" | "replace";
export type ScheduleMissedPolicy = "skip" | "runOnce";
export type ScheduleRunOptionsMode = "inherit" | "replace";

export type CommandRunOptions = {
  newShellWindow?: boolean;
  closeOnExit?: boolean;
  /** Serialize runs sharing this command id. Defaults to true. */
  sequential?: boolean;
  /** Prohibit overlapping runs of this command across processes in the same profile. */
  singleton?: boolean;
  /** Run inside the internal console panel (FEATURE_CONSOLE). Default false = invisible. */
  runInConsole?: boolean;
  /** Force a `tanit-cli.exe` child even when xblox would otherwise run in the UI process. */
  externalProcess?: boolean;
  /** Show this run as a row in the queue panel (FEATURE_COMMAND_QUEUE_VIEW). Default true. */
  showInQueue?: boolean;
  /** Lifetime relative to the surface that launched it.
   *  - "persist" (default): detached; keeps running after the launcher exits.
   *  - "closeWithOwner": owner-bound; stopped cooperatively when the launching
   *    surface (assistant bar / UI) closes. Implies owner-scoped ownership. */
  closePolicy?: "persist" | "closeWithOwner";
  /** Play `sounds/finish.wav` (or error.wav on failure) when this command finishes. */
  notifyOnFinish?: boolean;
  /** Show a Windows toast / tray notification when this command finishes. */
  notifyUi?: boolean;
  /** Speak the finish message with the configured TTS provider. */
  notifyTts?: boolean;
  /** Open the last output with the OS default handler. */
  openFile?: boolean;
  /** Open the last output in a new Tanit viewer instance. */
  openInNewInstance?: boolean;
};

export type CommandSchedule = {
  id: string;
  enabled?: boolean;
  kind: ScheduleKind;
  intervalSeconds?: number;
  at?: string;
  time?: string;
  weekdays?: number[];
  day?: number;
  dayOfMonth?: number;
  cron?: string;
  timezone?: string;
  missedPolicy?: ScheduleMissedPolicy;
  overlapPolicy?: ScheduleOverlapPolicy;
  runOptionsMode?: ScheduleRunOptionsMode;
  runOptions?: CommandRunOptions;
};

export type CommandTriggers = {
  globalHotkey?: {
    enabled?: boolean;
    accelerator?: string;
  };
  schedules?: CommandSchedule[];
  appTask?: {
    runWhen?: string[];
  };
};

export type CustomCommandItem = {
  type?: "button" | "dropdown" | "separator";
  /** Per-command ribbon label override. Group mini presentation always hides labels. */
  showLabel?: boolean;
  toggle?: boolean;
  enabled?: boolean;
  visible?: boolean;
  /** Chat command: expose this command to chat when FEATURE_CHAT_WEB is on. */
  asLlmTool?: boolean;
  /** Opt-in: this command can be spoken after the wake phrase. */
  asVoiceCommand?: boolean;
  /** Spoken aliases after the wake word (comma-separated, e.g. `screenshot, screen shot`). Empty uses the command name/title. */
  voiceCommand?: string;
  registerInExplorer?: boolean;
  /** When registerInExplorer is true, limits which Explorer targets get this
   *  verb: "image" | "video" | "audio" | "text" | "folder". Absent/empty = all. */
  explorerFileTypes?: ExplorerFileType[];
  registerInStartmenu?: boolean;
  showInLauncher?: boolean;
  /** Surface this command as a button on the assistant toolbar (pill). Sibling of
   *  `showInLauncher`; loaded by media::launcher::load_assistant_bar_entries(). */
  showInAssistantBar?: boolean;
  /** UI-only: prompt for/edit runtime parameters before invoking this command. */
  showParameterDialog?: boolean;
  /** Keyboard shortcut for this command, e.g. "Ctrl+Shift+X". Stored in commands.json. */
  shortcut?: string;
  /** When true, the session daemon registers `shortcut` with RegisterHotKey so it
   *  fires while other apps are focused (and when this window is closed). */
  shortcutGlobal?: boolean;
  /** Supported host platforms. Absent or omitted flags = enabled (default all on). */
  platforms?: Partial<Record<CommandPlatformId, boolean>>;
  /** Discovery / grouping tags for launcher and catalog surfaces. */
  tags?: CommandTagId[];
  /** Runtime capability requirements (GPU, CUDA, …). */
  requirements?: CommandRequirementId[];
  /** Free by default. Paid commands may specify amount + currency. */
  pricing?: CommandPricing;
  /** Stable catalog identity. Backfilled in the editor when absent. */
  uuid?: string;
  /** Publisher metadata (server / marketplace). Read-only in settings. */
  author?: CommandAuthor;
  /** Author-provided support URL. Read-only in settings. */
  support_link?: string;
  /** Input → output extension mappings (many-to-many per row). */
  extension_maps?: CommandExtensionMap[];
  id?: string;
  label?: string;
  tooltip?: string;
  description?: string;
  icon?: string;
  tint?: string;
  appCommand?: string;
  cliCommand?: string;
  ribbonCommand?: string;
  args?: string[];
  cwd?: string;
  logLevel?: "trace" | "debug" | "info" | "warn" | "error" | "critical" | "off" | "";
  runOptions?: CommandRunOptions;
  triggers?: CommandTriggers;
  url?: string;
  path?: string;
  externalCommand?: {
    mode?: "argv" | "shell";
    command?: string;
    args?: string[];
    shellLine?: string;
    cwd?: string;
  };
  /** Ambient `*-schema.json` for an external binary, shaped like a CLI help schema. */
  cliSchema?: CliHelpSchema;
  source?: {
    kind?: "selection" | "files" | "folders" | "custom";
    files?: string[];
    folders?: string[];
    includeSubfolders?: boolean;
    /** How a multi-item selection maps onto the wrapped command:
     *  - "aggregate" (default): one run; ${CURRENT_SELECTION} carries the whole list.
     *  - "perItem": run once per selected file; per-item vars (${CURRENT_FILE}, ${SRC_NAME}, …)
     *    are bound to that single file each run. */
    selectionMode?: "aggregate" | "perItem";
  };
  output?: {
    directory?: string;
    filenamePattern?: string;
    overwrite?: boolean;
  };
  userData?: unknown;
  items?: CustomCommandItem[];
};

export type CustomCommandGroup = {
  id?: string;
  label?: string;
  description?: string;
  items?: CustomCommandItem[];
  /** "mini" packs icon-only commands into columns of at most two rows. */
  presentation?: "large" | "mini";
  /** Ribbon tab id this group belongs to ("home" | "view" | custom). Unset = "home". */
  tab?: string;
  /** When true, group appears on every tab regardless of `tab`. */
  showInAllTabs?: boolean;
};

/** Per-built-in-group toolbar assignment.  Absent fields fall back to the C++ defaults. */
export type BuiltinGroupConfig = {
  /** Tab id this group belongs to ("home" | "view" | custom).  Ignored when `pinned` is true. */
  tab?: string;
  /** When true, group appears on every tab as the first cluster. */
  pinned?: boolean;
};

/** Ribbon tab strip entry — `id` is the stable tab key; `label` / `label_zh` … are display. */
export type CustomRibbonTab = {
  id: string;
  label?: string;
  [key: string]: unknown;
};

export type CustomCommandsDocument = {
  version?: number;
  ribbon?: {
    groups?: CustomCommandGroup[];
    /** Optional localized tab-strip titles (home, view, Images, …). */
    tabs?: CustomRibbonTab[];
  };
  toolbar?: {
    /**
     * Per-built-in-group assignment.  Keys: "workbench" | "panels" | "settings" |
     * "batch" | "chat" | "resetLayout".  Any absent key uses the C++ hardcoded default.
     */
    builtins?: Record<string, BuiltinGroupConfig>;
  };
};

export type ChatPresetSnapshot = {
  id: string;
  name: string;
  chat: unknown;
};

export type TablerIconOption = {
  name: string;
  svg: string;
};

export type CliCommandOption = {
  id: string;
  label: string;
  available?: boolean;
  group?: string;
};

export type AppCommandOption = CliCommandOption & {
  group?: string;
  description?: string;
  /** Same `ParameterDef::to_shared_json()` / XBlox `BlockManifestParam` rows. */
  params?: BlockManifestParam[];
};

export type RibbonCommandOption = CliCommandOption;

export type CliOptionValueKind = "flag" | "enum" | "flags" | "text";

export type CliHelpOption = {
  name: string;
  names: string[];
  positional: boolean;
  required: boolean;
  group: string;
  description: string;
  typeName: string;
  default: string;
  expectedMin: number;
  expectedMax: number;
  allowExtraArgs: boolean;
  /** Open suggested values (not a closed enum unless paired with CLI11 IsMember). */
  choices?: string[];
  /** Host semantic binding hint (`flag` | `enum` | `flags` | `text`). */
  valueKind?: CliOptionValueKind;
  /** Ambient schema kind (`path` | `flag` | `number` | `float` | `string` | `enum`). */
  kind?: string;
};

export type CliHelpSchema = {
  name: string;
  path?: string;
  description: string;
  allowExtras: boolean;
  options: CliHelpOption[];
  subcommands: Array<{ name: string; description: string }>;
};

/** Read-only documentation node for a built-in CLI command, produced by the
 *  native `settingsCommandTreeGet` RPC (mirrors `CommandTreeDocNode` in
 *  `src/cli/cli_command_tree_doc.hpp`). `markdown` is the rendered CLI11
 *  help (same output as `tanit-cli <cmd> info`). */
export type CliCommandDocNode = {
  id: string;
  label: string;
  group?: string;
  description?: string;
  usage?: string;
  markdown?: string;
  options?: CliHelpOption[];
  children?: CliCommandDocNode[];
  available?: boolean;
};

export type CustomCommandOption = {
  id: string;
  label: string;
  available?: boolean;
  group?: string;
  type?: string;
  action?: string;
  toggle?: boolean;
};

export type CustomCommandProviderScope = "image" | "vision" | "video" | "llm" | "ocr" | "stt";

export type CustomCommandProviderDefault = {
  providerId: string;
  modelId: string;
  providerLabel?: string;
  modelLabel?: string;
};

export type CustomCommandProviderDefaults = Partial<Record<CustomCommandProviderScope, CustomCommandProviderDefault>>;

export type CommandVariableOption = {
  name: string;
  description: string;
  group?: string;
};
