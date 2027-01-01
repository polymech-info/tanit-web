import defaultCustomCommandsDoc from "../customCommands/commands.json";
import { devAppCommandOptions, devRibbonCommandOptions } from "../customCommands/helpers";
import type {
  AppCommandOption,
  CliCommandOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandItem,
  CustomCommandOption,
  CustomCommandsDocument,
  RibbonCommandOption,
  TablerIconOption,
} from "../customCommands/types";
import tablerFilledNames from "../generated/tabler-filled-names.json";
import { defaultChatSettings, type LicenseGateState } from "../providers/settings";
import { createRunIpcActionDevResult, createRunIpcTreeDevResult } from "../web/hostBridge";
import { normalizeGeneralSettings } from "./general";
import { normalizeWorkbenchSettings } from "./workbench";

let mockUpdateVersion = "1.2.0";
let mockUpdateStaged = false;

const CUSTOM_COMMANDS_DEV_LS_KEY = "pm.settings.dev.commandsJson";
const VARIABLES_DEV_LS_KEY = "pm.settings.dev.variables";
const LICENSE_DEV_LS_KEY = "pm.settings.dev.license";

function devLicenseGate(): LicenseGateState {
  const base: LicenseGateState = {
    proEnabled: true,
    trialExpired: false,
    trialActive: false,
    overlayLabel: "Trial Ended",
  };
  try {
    const raw = window.localStorage.getItem(LICENSE_DEV_LS_KEY);
    if (raw === "expired") {
      return { ...base, proEnabled: false, trialExpired: true, trialActive: false };
    }
    if (raw === "trial") {
      return { ...base, proEnabled: false, trialExpired: false, trialActive: true };
    }
  } catch {
    // Dev-only persistence.
  }
  return base;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultCustomCommands(): CustomCommandsDocument {
  return cloneJson(defaultCustomCommandsDoc as CustomCommandsDocument);
}

function hasCommandItems(doc: CustomCommandsDocument): boolean {
  const groups = doc.ribbon?.groups;
  return Array.isArray(groups) && groups.some((group) => Array.isArray(group.items) && group.items.length > 0);
}

function readDevCustomCommands(): CustomCommandsDocument {
  try {
    const raw = window.localStorage.getItem(CUSTOM_COMMANDS_DEV_LS_KEY);
    if (!raw) return defaultCustomCommands();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return defaultCustomCommands();
    const doc = parsed as CustomCommandsDocument;
    return hasCommandItems(doc) ? doc : defaultCustomCommands();
  } catch {
    return defaultCustomCommands();
  }
}

function writeDevCustomCommands(doc: CustomCommandsDocument) {
  try {
    window.localStorage.setItem(CUSTOM_COMMANDS_DEV_LS_KEY, JSON.stringify(doc, null, 2));
  } catch {
    // Dev-only persistence; keep the editor usable if storage is unavailable.
  }
}

function readDevVariables(): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(VARIABLES_DEV_LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function writeDevVariables(variables: Record<string, unknown>) {
  try {
    window.localStorage.setItem(VARIABLES_DEV_LS_KEY, JSON.stringify(variables, null, 2));
  } catch {
    // Dev-only persistence; keep the editor usable if storage is unavailable.
  }
}

function devCliCommands(): CliCommandOption[] {
  return [
    { id: "ui", label: "UI launch (main window)", available: true, group: "App Control" },
    { id: "resize", label: "Resize", available: true },
    { id: "transform", label: "Transform", available: true },
    { id: "create", label: "Create", available: true },
    { id: "provider", label: "Provider models", available: true },
    { id: "llm", label: "LLM", available: true },
    { id: "audio", label: "Audio", available: true },
    { id: "video", label: "Video", available: true },
    { id: "service", label: "Service APIs", available: true },
    { id: "settings", label: "Settings", available: true },
    { id: "commands", label: "List registered commands", available: true },
  ];
}

function devUserVariableOptions(): CommandVariableOption[] {
  return Object.keys(readDevVariables()).map((name) => ({
    name: `USER:${name}`,
    group: "User",
    description: "User variable from dev settings.",
  }));
}

function devVisibleCustomCommands(): CustomCommandOption[] {
  const groups = readDevCustomCommands().ribbon?.groups ?? [];
  const out: CustomCommandOption[] = [];
  const pushItems = (items: CustomCommandItem[] | undefined, group: string) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (item.type === "separator" || item.enabled === false || item.visible === false) continue;
      if (item.id || item.label) {
        out.push({
          id: item.id || item.label || "",
          label: item.label || item.id || "",
          group,
          type: item.type || "button",
          action: item.appCommand ? "app" : item.cliCommand ? "cli" : item.ribbonCommand ? "ribbon" : item.externalCommand ? "external" : "metadata",
          available: true,
        });
      }
      if (Array.isArray(item.items)) pushItems(item.items, group);
    }
  };
  for (const group of groups) {
    pushItems(group.items, group.label || group.id || "Custom");
  }
  return out;
}

function devCliHelpSchema(command: string): CliHelpSchema {
  const parts = command.split(/\s+/).filter(Boolean);
  const leaf = parts[parts.length - 1] || command;
  const common = {
    name: leaf,
    path: command,
    description: command,
    allowExtras: false,
    subcommands: [],
  };
  const option = (name: string, description: string, typeName = "TEXT", defaultValue = "") => ({
    name,
    names: [`--${name}`],
    positional: false,
    required: false,
    group: "Options",
    description,
    typeName,
    default: defaultValue,
    expectedMin: 1,
    expectedMax: 1,
    allowExtraArgs: false,
  });
  const positional = (name: string, description: string, typeName = "TEXT", expectedMax = -1) => ({
    name,
    names: [] as string[],
    positional: true,
    required: true,
    group: "Positionals",
    description,
    typeName,
    default: "",
    expectedMin: 1,
    expectedMax,
    allowExtraArgs: expectedMax < 0,
  });
  if (command === "transform") {
    return {
      ...common,
      description: "Transform images",
      options: [
        option("src", "Input image path"),
        option("prompt", "Transformation prompt"),
        option("output", "Output image path"),
        option("provider", "Provider override"),
        option("model", "Model override"),
      ],
    };
  }
  if (command === "llm") {
    return {
      ...common,
      description: "LLM",
      options: [],
      subcommands: [
        { name: "agent", description: "Run a chat-agent turn" },
        { name: "info", description: "Show LLM settings info" },
      ],
    };
  }
  if (command === "service") {
    return {
      ...common,
      description: "Tanit service APIs",
      options: [],
      subcommands: [
        { name: "images", description: "Image APIs" },
        { name: "files", description: "VFS file APIs" },
        { name: "pages", description: "Page APIs" },
        { name: "posts", description: "Post APIs" },
      ],
    };
  }
  if (command === "service files") {
    return {
      ...common,
      description: "VFS file APIs",
      options: [],
      subcommands: [{ name: "upload", description: "Upload arbitrary files to VFS" }],
    };
  }
  if (command === "service files upload") {
    return {
      ...common,
      description: "Upload arbitrary files to VFS",
      options: [
        option("mount", "VFS mount name", "TEXT", "home"),
        option("remote-dir", "Remote VFS directory"),
        option("remote-path", "Exact remote VFS path for one file"),
        positional("files", "Local file path(s); repeat or list several"),
      ],
    };
  }
  if (command === "audio") {
    return {
      ...common,
      description: "Audio capture and playback tools",
      options: [],
      subcommands: [
        { name: "record", description: "Record microphone audio to a file" },
        { name: "play", description: "Play an audio file" },
      ],
    };
  }
  if (command === "audio record") {
    return {
      ...common,
      description: "Record microphone audio to a file",
      options: [
        option("dst", "Destination audio file path"),
        option("text-out", "Optional transcript/notes output path"),
        option("device", "Audio input device name"),
        option("duration", "Maximum recording duration in seconds", "INT"),
      ],
    };
  }
  if (command === "video") {
    return {
      ...common,
      description: "Video capture tools",
      options: [],
      subcommands: [
        { name: "record", description: "Record camera video to a file" },
        { name: "snapshot", description: "Capture a still frame" },
      ],
    };
  }
  if (command === "video record") {
    return {
      ...common,
      description: "Record camera video to a file",
      options: [
        option("dst", "Destination video file path"),
        option("device", "Video capture device name"),
        option("duration", "Maximum recording duration in seconds", "INT"),
      ],
    };
  }
  if (command === "llm agent") {
    return {
      ...common,
      description: "Run a chat-agent turn",
      options: [
        option("prompt", "User prompt"),
        option("include", "File or folder paths to add to agent selection"),
        option("router", "LLM router"),
        option("model", "Model id"),
        option("max-iter", "Maximum tool-call iterations", "INT"),
      ],
    };
  }
  if (command === "resize") {
    return {
      ...common,
      description: "Resize images",
      options: [
        option("src", "Input image path"),
        option("width", "Target width", "INT"),
        option("height", "Target height", "INT"),
        option("output", "Output image path"),
      ],
    };
  }
  if (command === "ui") {
    const uiOption = (name: string, description: string, typeName = "TEXT", group = "UI Launch") => ({
      ...option(name, description, typeName),
      group,
    });
    const panelChoices = [
      "filetree", "search", "queue", "log", "console", "settings",
      "chat", "findresults", "dupresults", "nodes",
    ];
    const panelFlags = (name: string, description: string) => ({
      ...uiOption(name, description),
      choices: panelChoices,
      valueKind: "flags" as const,
    });
    const componentChoices = ["ribbon", "statusbar"];
    const componentFlags = (name: string, description: string) => ({
      ...uiOption(name, description),
      choices: componentChoices,
      valueKind: "flags" as const,
    });
    return {
      ...common,
      description: "Launch the main UI window (root-level, no subcommand)",
      options: [
        uiOption("src", "File or folder paths to open in the UI"),
        { ...uiOption("ui-preset", "Workbench preset for this run"), choices: ["main", "chat", "viewer", "filemanager"], valueKind: "enum" as const },
        panelFlags("show-panel", "Panel id(s) to show"),
        panelFlags("hide-panel", "Panel id(s) to hide"),
        componentFlags("show-components", "Chrome component(s) to show"),
        componentFlags("hide-components", "Chrome component(s) to hide"),
        uiOption("layout", "Layout override id"),
        uiOption("view-locate", "Locate a path in the file tree after open"),
      ],
    };
  }
  return { ...common, options: [] };
}

function devCliSchemaTree(root: string): Array<{ path: string; schema: CliHelpSchema }> {
  const examples = [
    "",
    "ui",
    "audio",
    "audio record",
    "video",
    "video record",
    "service",
    "service files",
    "service files upload",
    "llm",
    "llm agent",
  ];
  const paths = root
    ? examples.filter((path) => path === root || path.startsWith(`${root} `))
    : examples;
  const unique = Array.from(new Set(paths.length ? paths : [root]));
  return unique.map((path) => ({ path, schema: devCliHelpSchema(path) }));
}

function devTablerIcons(): TablerIconOption[] {
  const names = Array.isArray(tablerFilledNames) ? tablerFilledNames : [];
  return names.map((name) => ({ name: String(name), svg: "" }));
}

function devTablerFilledSvgUrl(name: string): string {
  const base = typeof window !== "undefined"
    && typeof (window as Window & { PM_TABLER_FILLED_BASE_URL?: string }).PM_TABLER_FILLED_BASE_URL === "string"
    ? (window as Window & { PM_TABLER_FILLED_BASE_URL: string }).PM_TABLER_FILLED_BASE_URL
    : "/vendor/tabler-icons/icons/filled/";
  return `${base.replace(/\/?$/, "/")}${encodeURIComponent(name)}.svg`;
}

function devCommandVariables(): CommandVariableOption[] {
  return [
    { name: "CURRENT_FILE", group: "Current file", description: "Current file absolute path from Explorer selection or the open preview." },
    { name: "CURRENT_FILE_NAME", group: "Current file", description: "Current file name including extension." },
    { name: "CURRENT_PATH", group: "Current file", description: "Current Explorer folder, or current file parent folder when a file is selected." },
    { name: "CURRENT_SELECTION", group: "Current file", description: "Whitespace-separated current Explorer selection list; entries are files or folders." },
    { name: "CURRENT_HWND", group: "Current window", description: "Decimal HWND of the selected taskbar app (launcher Apps pill)." },
    { name: "CURRENT_PID", group: "Current window", description: "Process id of the selected taskbar app." },
    { name: "CURRENT_WINTITLE", group: "Current window", description: "Window title of the selected taskbar app." },
    { name: "CURRENT_PROCESS", group: "Current window", description: "Process image name of the selected taskbar app (e.g. soffice.bin)." },
    { name: "CURRENT_SCREEN_SPEC", group: "Current window", description: "xblox capture spec screen:0:hwnd=${CURRENT_HWND}." },
    { name: "CURRENT_URL", group: "Browser", description: "URL of the current centre browser tab. Skips about:blank. Omitted when no page is open." },
    { name: "CURRENT_URL_TITLE", group: "Browser", description: "Title of the current centre browser tab." },
    { name: "LAST_URL", group: "Browser", description: "Newest centre-browser history URL, including a tab that is already closed." },
    { name: "BROWSER_TAB_COUNT", group: "Browser", description: "Number of open centre browser tabs with a real page. Omitted when none are open." },
    { name: "BROWSER_TAB_0", group: "Browser", description: "URL of the first open centre browser tab (0-based, tab order). Replace 0 with 1, 2, ... One argument." },
    { name: "BROWSER_TAB_1", group: "Browser", description: "URL of the second open centre browser tab. Same pattern as BROWSER_TAB_0." },
    { name: "BROWSER_TAB_TITLE_0", group: "Browser", description: "Title of the first open centre browser tab. Replace 0 with 1, 2, ..." },
    { name: "BROWSER_TAB_TITLE_1", group: "Browser", description: "Title of the second open centre browser tab. Same pattern as BROWSER_TAB_TITLE_0." },
    { name: "VOICE_WAKE", group: "Voice", description: "Wake phrase that matched this utterance. Empty when listening has no prefix." },
    { name: "VOICE_COMMAND", group: "Voice", description: "Spoken command after the wake phrase." },
    { name: "VOICE_FULL", group: "Voice", description: "Full transcript, including the wake phrase when one was used." },
    { name: "CWD", group: "Process", description: "Current command working directory." },
    { name: "PATH_SEP", group: "Process", description: "Native path separator for this platform." },
    { name: "PATH_LIST_SEP", group: "Process", description: "Native delimiter for lists of paths." },
    { name: "SRC_FILE", group: "Source", description: "Selected source file path." },
    { name: "SRC_DIR", group: "Source", description: "Selected source parent directory." },
    { name: "SRC_NAME", group: "Source", description: "Selected source filename without extension." },
    { name: "SRC_EXT", group: "Source", description: "Selected source extension." },
    { name: "SRC_FILE_EXT", group: "Source", description: "Selected source extension including the leading dot." },
    { name: "YYYY", group: "Date / time", description: "Current four-digit year." },
    { name: "MM", group: "Date / time", description: "Current month." },
    { name: "DD", group: "Date / time", description: "Current day of month." },
    { name: "HH", group: "Date / time", description: "Current hour." },
    { name: "SS", group: "Date / time", description: "Current seconds." },
    { name: "KNOWNFOLDER:Home", group: "Known folders - Portable", description: "User home/profile folder." },
    { name: "KNOWNFOLDER:Config", group: "Known folders - Portable", description: "User configuration folder." },
    { name: "KNOWNFOLDER:Data", group: "Known folders - Portable", description: "User data folder." },
    { name: "KNOWNFOLDER:Cache", group: "Known folders - Portable", description: "User cache folder." },
    { name: "KNOWNFOLDER:Temp", group: "Known folders - Portable", description: "Temporary files folder." },
    { name: "KNOWNFOLDER:Desktop", group: "Known folders - User", description: "Desktop folder." },
    { name: "KNOWNFOLDER:Documents", group: "Known folders - User", description: "Documents folder." },
    { name: "KNOWNFOLDER:Downloads", group: "Known folders - User", description: "Downloads folder." },
    { name: "ENV:PATH", group: "Environment", description: "Process PATH environment variable. Replace PATH with any variable name." },
    { name: "USER:MY_VARIABLE", group: "User", description: "User variable lookup from settings. Replace MY_VARIABLE with a saved variable name." },
    ...devUserVariableOptions(),
  ];
}

type DevPairedDevice = {
  id: string;
  name: string;
  scopes: string[];
  vfs: "off" | "read" | "write";
  audio?: string;
  video?: string;
  chat?: string;
  tools?: string;
  wake?: string;
  search?: string;
  created: string;
  lastSeen: string;
  revoked: boolean;
};

const devPairedDevices: DevPairedDevice[] = [
  {
    id: "phone-demo",
    name: "Phone",
    scopes: ["audio", "chat"],
    vfs: "off",
    created: "",
    lastSeen: "",
    revoked: false,
  },
];

function devDevicesRpc<T>(method: string, payload: Record<string, unknown>): Promise<T> {
  if (method === "settingsDevicesPair") {
    const addresses = [
      { host: "192.168.1.20", adapter: "Wi-Fi" },
      { host: "100.100.1.20", adapter: "Tailscale" },
    ];
    const host = addresses.find((address) => address.host === payload.pairHost)?.host ?? "192.168.1.20";
    return Promise.resolve({
      uri: `tanit://pair?v=1&host=${host}&port=8092&fp=demo&secret=demo`,
      imageData: "",
      expiresAt: "",
      host,
      addresses,
      port: 8092,
      fingerprint: "DE:MO",
      name: "This computer",
    } as T);
  }
  if (method === "settingsDevicesDiscover") {
    return Promise.resolve({
      peers: [{ name: "Phone", host: "192.168.1.20", port: 8092, role: "phone" }],
    } as T);
  }
  if (method === "settingsDevicesRevoke") {
    const row = devPairedDevices.find((device) => device.id === payload.id);
    if (row) row.revoked = true;
  } else if (method === "settingsDevicesForget") {
    const index = devPairedDevices.findIndex((device) => device.id === payload.id);
    if (index >= 0) devPairedDevices.splice(index, 1);
  } else if (method === "settingsDevicesRepair") {
    const row = devPairedDevices.find((device) => device.id === payload.id);
    if (row) {
      row.revoked = false;
      row.vfs = "off";
      row.scopes = [];
    }
  } else if (method === "settingsDevicesGrant") {
    const row = devPairedDevices.find((device) => device.id === payload.id);
    if (row && (payload.vfs === "off" || payload.vfs === "read" || payload.vfs === "write")) {
      row.vfs = payload.vfs;
      for (const name of ["audio", "video", "chat", "tools", "wake", "search"] as const) {
        if (typeof payload[name] === "string")
          row[name] = payload[name];
      }
      row.scopes = (["audio", "video", "chat", "tools", "wake"] as const).filter((name) => payload[name] === "on" || payload[name] === true);
    }
  } else if (method === "settingsDevicesAccept") {
    const link = String(payload.link || "");
    if (!link.startsWith("tanit://pair")) {
      return Promise.reject(new Error("This pairing link is not valid"));
    }
    devPairedDevices.push({
      id: `phone-demo-${devPairedDevices.length + 1}`,
      name: "Added phone",
      scopes: [],
      vfs: "off",
      created: "",
      lastSeen: "",
      revoked: false,
    });
  }
  return Promise.resolve({ devices: devPairedDevices.map((device) => ({ ...device, scopes: [...device.scopes] })) } as T);
}

const devDriveOccupied = new Set(["C", "D"]);
let devDrive = {
  present: true,
  running: false,
  letter: "",
  preferred: "T",
  homeLetter: "",
  homeRunning: false,
  peer: "",
  mount: "",
  pid: 0,
};

function devPickHome(phone: string, want: string): string {
  if (devDrive.homeRunning && devDrive.homeLetter && devDrive.homeLetter !== phone)
    return devDrive.homeLetter;
  if (want && want !== phone && !devDriveOccupied.has(want) && want !== devDrive.letter)
    return want;
  for (let i = 25; i >= 3; --i) {
    const letter = String.fromCharCode(65 + i);
    if (letter === phone || letter === devDrive.letter || devDriveOccupied.has(letter)) continue;
    return letter;
  }
  return "";
}

function devDriveSnapshot() {
  const free: string[] = [];
  const occupied: string[] = [...devDriveOccupied];
  if (devDrive.running && devDrive.letter && !occupied.includes(devDrive.letter))
    occupied.push(devDrive.letter);
  if (devDrive.homeRunning && devDrive.homeLetter && !occupied.includes(devDrive.homeLetter))
    occupied.push(devDrive.homeLetter);
  for (let i = 0; i < 26; ++i) {
    const L = String.fromCharCode(65 + i);
    if (!occupied.includes(L)) free.push(L);
  }
  const total = 128 * 1024 * 1024 * 1024;
  const available = 48 * 1024 * 1024 * 1024;
  return {
    present: devDrive.present,
    running: devDrive.running,
    letter: devDrive.letter,
    preferred: devDrive.preferred,
    homeLetter: devPickHome(devDrive.letter || devDrive.preferred || "T", devDrive.homeLetter),
    homeRunning: devDrive.homeRunning,
    peer: devDrive.peer,
    mount: devDrive.mount,
    pid: devDrive.pid,
    free,
    occupied,
    exe: "dev\\tanit-drive.exe",
    space: {
      synthetic: false,
      bytes: {
        total,
        free: available,
        available,
        used: total - available,
        known: true,
      },
      mounts: [
        {
          peer: "phone-demo",
          mount: "downloads",
          label: "Downloads",
          bytes: {
            total,
            free: available,
            available,
            used: total - available,
            known: true,
          },
        },
      ],
    },
  };
}

function devDriveRpc<T>(method: string, payload: Record<string, unknown>): Promise<T> {
  if (method === "settingsDriveStatus")
    return Promise.resolve(devDriveSnapshot() as T);
  if (method === "settingsDriveStop") {
    if (devDrive.running && devDrive.letter) {
      // letter stays preferred; leave system occupied set alone
    }
    devDrive = {
      ...devDrive,
      running: false,
      letter: "",
      homeRunning: false,
      homeLetter: "",
      peer: "",
      mount: "",
      pid: 0,
    };
    return Promise.resolve(devDriveSnapshot() as T);
  }
  if (method === "settingsDriveStart") {
    const letter = String(payload.letter || devDrive.preferred || "T")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .charAt(0);
    if (!letter) return Promise.reject(new Error("invalid drive letter"));
    const wantHome = payload.home !== false && payload.cms !== false;
    const phoneOurs = devDrive.running && devDrive.letter === letter;
    if (!phoneOurs && (devDriveOccupied.has(letter) || (devDrive.homeRunning && devDrive.homeLetter === letter)))
      return Promise.reject(new Error(`drive letter ${letter}: is occupied`));
    const requestedHome = String(payload.homeLetter || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .charAt(0);
    const homeLetter = wantHome ? devPickHome(letter, requestedHome) : "";
    if (wantHome && !homeLetter)
      return Promise.reject(new Error("no free drive letter for Tanit home"));
    const homeOurs = wantHome && devDrive.homeRunning && devDrive.homeLetter === homeLetter;
    if (phoneOurs && (!wantHome || homeOurs))
      return Promise.reject(new Error("Tanit Drive is already connected"));
    devDrive = {
      present: true,
      running: true,
      letter,
      preferred: letter,
      homeLetter: wantHome ? homeLetter : devDrive.homeLetter,
      homeRunning: wantHome ? true : devDrive.homeRunning,
      peer: String(payload.peer || ""),
      mount: String(payload.mount || ""),
      pid: 4242,
    };
    return Promise.resolve(devDriveSnapshot() as T);
  }
  return Promise.resolve(devDriveSnapshot() as T);
}

type DevServiceRow = { id: string; autostart: boolean; running: boolean; output: string };

const devServices: DevServiceRow[] = [
  { id: "ipc", autostart: true, running: true, output: "" },
  { id: "node", autostart: true, running: true, output: "node serve listening\nTLS bound\n" },
  {
    id: "agent",
    autostart: true,
    running: false,
    output: "[12:00:01.000] [info] [tray] agent stopped\n[12:00:02.000] [info] [node] heartbeat {\"ok\":true,\"port\":8092}\n",
  },
  { id: "mcp", autostart: false, running: false, output: "" },
  { id: "drive", autostart: false, running: false, output: "tanit-drive mount -l T\n" },
];

const devAgentServe = {
  host: "127.0.0.1",
  port: 8090,
  lan: true,
  lanPort: 8091,
  boundPort: 8091,
  serveKeyConfigured: false,
  scopes: "chat,files,tools,audio",
};

const devNodeServe = { port: 8092, lanPort: 8093, boundPort: 8093, remoteInput: false };
const devMcpServe = { host: "127.0.0.1", port: 4444 };
const devDriveServe = { letter: "T", home: true, homeLetter: "Z", logLevel: "info" };
let devTrayStartup = false;

function devServicesReply<T>(): Promise<T> {
  return Promise.resolve({
    services: devServices.map((row) => ({ ...row })),
    trayStartup: devTrayStartup,
    agentServe: { ...devAgentServe },
    nodeServe: { ...devNodeServe },
    mcpServe: { ...devMcpServe },
    driveServe: { ...devDriveServe },
  } as T);
}

function devServicesRpc<T>(method: string, payload: Record<string, unknown>): Promise<T> {
  if (method === "settingsServicesLogTail") {
    const row = devServices.find((item) => item.id === payload.id);
    if (!row || row.id === "ipc")
      return Promise.reject(new Error("the command channel has no log")) as Promise<T>;
    const tray = row.id === "agent" ? "llm-agent" : row.id;
    return Promise.resolve({
      output: row.output,
      path: `logs/services/${tray}.log`,
    } as T);
  }
  if (method === "settingsServicesClear") {
    const row = devServices.find((item) => item.id === payload.id);
    if (!row || row.id === "ipc")
      return Promise.reject(new Error("the command channel has no log"));
    row.output = "";
  } else if (method === "settingsServicesRun" || method === "settingsServicesStop") {
    const row = devServices.find((item) => item.id === payload.id);
    if (row) row.running = method === "settingsServicesRun";
  } else if (method === "settingsServicesSet") {
    if (typeof payload.trayStartup === "boolean") devTrayStartup = payload.trayStartup;
    const row = devServices.find((item) => item.id === payload.id);
    if (row && typeof payload.autostart === "boolean") row.autostart = payload.autostart;
    const agent = payload.agent;
    if (agent && typeof agent === "object") Object.assign(devAgentServe, agent);
    const node = payload.node;
    if (node && typeof node === "object") Object.assign(devNodeServe, node);
    const mcp = payload.mcp;
    if (mcp && typeof mcp === "object") Object.assign(devMcpServe, mcp);
    const drive = payload.drive;
    if (drive && typeof drive === "object" && drive !== null) {
      const row = drive as { letter?: unknown; home?: unknown; homeLetter?: unknown; logLevel?: unknown };
      if ("letter" in row) {
        const letter = String(row.letter || "T")
          .trim()
          .toUpperCase()
          .replace(/[^A-Z]/g, "")
          .charAt(0) || "T";
        devDriveServe.letter = letter;
      }
      if (typeof row.home === "boolean") devDriveServe.home = row.home;
      if ("homeLetter" in row) {
        const home = String(row.homeLetter || "")
          .trim()
          .toUpperCase()
          .replace(/[^A-Z]/g, "")
          .charAt(0);
        if (home && home !== devDriveServe.letter) devDriveServe.homeLetter = home;
        else if (!home) {
          devDriveServe.homeLetter = devPickHome(devDriveServe.letter, "") || "Z";
        }
      }
      if (typeof row.logLevel === "string" && row.logLevel.trim())
        devDriveServe.logLevel = row.logLevel.trim().toLowerCase();
    }
  }
  return devServicesReply<T>();
}

export function settingsDevRpc<T>(
  method: string,
  payload: Record<string, unknown>,
): Promise<T> | null {
  switch (method) {
    case "listChatSessions":
      return Promise.resolve({ sessions: [] } as T);
    case "searchChatSessions":
      return Promise.resolve({ hits: [] } as T);
    case "searchChatArtifacts":
      return Promise.resolve({ hits: [] } as T);
    case "xbloxArtifactsGet":
      return Promise.resolve({ version: 1, items: [] } as T);
    case "getChatSessionStoreInfo":
      return Promise.resolve({
        backend: "secure-storage",
        protection: "encrypted",
        root: "Development session store",
        maxSessions: 50,
      } as T);
    case "loadChatSession":
      return Promise.resolve({ session: null } as T);
    case "deleteChatSession":
      return Promise.resolve({} as T);
    case "pruneChatSessions":
      return Promise.resolve({ sessionsRemoved: 0, documentsRemoved: 0 } as T);
    case "settingsCustomCommandsGet":
      return Promise.resolve({
        commandsPath: "localStorage:pm.settings.dev.commandsJson",
        document: readDevCustomCommands(),
        variables: devCommandVariables(),
      } as T);
    case "settingsCustomCommandsSave": {
      const document = payload.document && typeof payload.document === "object"
        ? (payload.document as CustomCommandsDocument)
        : defaultCustomCommands();
      writeDevCustomCommands(document);
      return Promise.resolve({ commandsPath: "localStorage:pm.settings.dev.commandsJson" } as T);
    }
    case "settingsCliCommandsGet":
      return Promise.resolve({ commands: devCliCommands() } as T);
    case "settingsAppCommandsGet":
      return Promise.resolve({ commands: devAppCommandOptions() } as T);
    case "settingsRibbonCommandsGet":
      return Promise.resolve({ commands: devRibbonCommandOptions() } as T);
    case "settingsVisibleCustomCommandsGet":
      return Promise.resolve({ commands: devVisibleCustomCommands() } as T);
    case "settingsCliCommandHelpGet":
      return Promise.resolve({ schema: devCliHelpSchema(String(payload.command || "")) } as T);
    case "settingsCliCommandSchemaTreeGet": {
      const root = String(payload.command || "");
      return Promise.resolve({
        paths: devCliSchemaTree(root),
      } as T);
    }
    case "settingsCommandVariablesGet":
      return Promise.resolve({ variables: devCommandVariables() } as T);
    case "settingsVariablesGet":
      return Promise.resolve({ variables: readDevVariables() } as T);
    case "settingsVariablesSave": {
      const variables = payload.variables && typeof payload.variables === "object" && !Array.isArray(payload.variables)
        ? (payload.variables as Record<string, unknown>)
        : {};
      writeDevVariables(variables);
      return Promise.resolve({} as T);
    }
    case "runIpcTree":
      return Promise.resolve(createRunIpcTreeDevResult() as T);
    case "runIpcAction":
      return Promise.resolve(createRunIpcActionDevResult({
        action: payload.action === "cancelRun" || payload.action === "prune" ? payload.action : "stopInstance",
        target: String(payload.target ?? ""),
        runId: typeof payload.runId === "number" || typeof payload.runId === "string" ? payload.runId : undefined,
      }) as T);
    case "settingsSkillsRead":
      return Promise.reject(new Error("Skill preview requires the host app."));
    case "settingsTablerIconsGet":
      return Promise.resolve({ icons: devTablerIcons() } as T);
    case "settingsTablerIconSvgGet": {
      const name = String(payload.name ?? "");
      if (!name) return Promise.resolve({ svg: "" } as T);
      return fetch(devTablerFilledSvgUrl(name))
        .then((res) => (res.ok ? res.text() : ""))
        .then((svg) => ({ svg }) as T);
    }
    case "settingsChatPresetsGet":
      return Promise.resolve({ presets: [] } as T);
    case "settingsLicenseGet":
      return Promise.resolve(devLicenseGate() as T);
    case "settingsProvidersGet":
      return Promise.resolve({
        providers: [],
        settingsPath: "localStorage",
        theme: "light",
        license: devLicenseGate(),
      } as T);
    case "settingsChatGet":
      return Promise.resolve({
        chat: defaultChatSettings(),
        displayLanguage: "en",
        license: devLicenseGate(),
      } as T);
    case "settingsKeyboardShortcutsGet":
      return Promise.resolve({ commands: [] } as T);
    case "settingsKeyboardShortcutsSave":
      return Promise.resolve({ ok: true, data: {} } as T);
    case "settingsAudioVideoGet":
      return Promise.resolve({
        audio_input_device: "",
        audio_output_device: "",
        video_capture_device: "",
        audio_input_source: "mic",
        desktop_audio_device: "",
        mic_gain: 1,
        desktop_gain: 1,
        absent_policy: "fallback_to_default",
        voice_commands: {
          enabled: false,
          wake_phrase: "Tanit",
          route: "trigger",
          filter: "auto",
          filter_model: "",
          post_filter: false,
          filter_blend: 1,
          provider: "",
          model: "",
          language: "auto",
          backend: "gpu",
          audio_input_device: "",
        },
      } as T);
    case "settingsAudioVideoDevicesGet":
      return Promise.resolve({
        audio_inputs: [],
        audio_outputs: [],
        desktop_audio_inputs: [],
        video_captures: [],
      } as T);
    case "settingsAudioVideoSave":
      return Promise.resolve({ ok: true, data: {} } as T);
    case "browserProfilesGet":
      return Promise.resolve({
        browsers: [{
          kind: "edge",
          id: "edge",
          name: "Microsoft Edge",
          executable: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
          userDataPath: "C:\\Users\\demo\\AppData\\Local\\Microsoft\\Edge\\User Data",
          isSystemDefault: true,
          recommended: true,
          profiles: [{
            id: "Default",
            name: "Personal",
            path: "C:\\Users\\demo\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default",
            accountHint: "person@example.com",
            isDefault: true,
            isLastUsed: true,
            recommended: true,
          }],
        }],
      } as T);
    case "settingsGeneralGet":
      return Promise.resolve({
        general: normalizeGeneralSettings({ filetree_show_shell_frames: true }),
        exe_directory: "C:\\Program Files\\Tanit",
      } as T);
    case "settingsUpdateProgress":
      return Promise.resolve({
        phase: mockUpdateStaged ? "stage" : "idle",
        step: mockUpdateStaged ? "stage" : "",
        received: mockUpdateStaged ? 40 : 0,
        total: mockUpdateStaged ? 40 : 0,
        percent: mockUpdateStaged ? 100 : 0,
        message: mockUpdateStaged ? `Tanit ${mockUpdateVersion} is ready` : "",
        stage_dir: mockUpdateStaged
          ? `C:\\Users\\demo\\AppData\\Local\\PolyMech\\tanit\\installer\\update\\${mockUpdateVersion}\\setup`
          : "",
        asset: mockUpdateStaged ? `Tanit-${mockUpdateVersion}-setup.exe` : "",
        paused: false,
        cancellable: false,
      } as T);
    case "settingsUpdateControl":
      return Promise.resolve({ op: String(payload.op || "run") } as T);
    case "settingsUpdateResult":
      return Promise.resolve({
        ready: true,
        ok: true,
        action: "apply",
        reason: "applied",
      } as T);
    case "settingsUpdateStatus":
      return Promise.resolve({
        supported: true,
        store: false,
        cliPresent: true,
        root: "C:\\Users\\demo\\AppData\\Local\\Tanit",
      } as T);
    case "settingsUpdateCheck": {
      const releases = [
        {
          version: "1.2.0",
          tag: "v1.2.0",
          name: "Tanit 1.2.0",
          notes: "Tanit free — Windows x64.\n- Portable zip: `Tanit-1.2.0-win-x64.zip`\n- Installer: `Tanit-1.2.0-setup.exe`",
          published_at: "2026-12-27T21:08:02Z",
          url: "https://github.com/polymech-info/tanit-chat/releases/tag/v1.2.0",
          prerelease: false,
        },
        {
          version: "1.1.9",
          tag: "v1.1.9",
          name: "Tanit 1.1.9",
          notes: "Tanit free — Windows x64.\n- Portable zip: `Tanit-1.1.9-win-x64.zip`",
          published_at: "2026-12-22T12:00:00Z",
          url: "https://github.com/polymech-info/tanit-chat/releases/tag/v1.1.9",
          prerelease: false,
        },
        {
          version: "1.1.7",
          tag: "v1.1.7",
          name: "Tanit 1.1.7",
          notes: "Tanit free — Windows x64.\n- Portable zip: `Tanit-1.1.7-win-x64.zip`",
          published_at: "2026-12-21T19:29:33Z",
          url: "https://github.com/polymech-info/tanit-chat/releases/tag/v1.1.7",
          prerelease: false,
        },
      ];
      const version = String(payload.version || mockUpdateVersion || "1.2.0");
      const selected = releases.find((item) => item.version === version) || releases[0];
      mockUpdateVersion = selected.version;
      mockUpdateStaged = false;
      const current = "1.1.9";
      const same = selected.version === current;
      const older = selected.version < current;
      return Promise.resolve({
        ok: true,
        action: "check",
        backend: "github",
        product: "tanit",
        repo: "polymech-info/tanit-chat",
        install_kind: "nsis",
        current_version: current,
        latest_version: selected.version,
        newest_version: "1.2.0",
        notes: selected.notes,
        releases,
        update_available: !same || payload.force === true,
        force: payload.force === true,
        allow_downgrade: payload.allowDowngrade === true || older,
        asset: `Tanit-${selected.version}-setup.exe`,
        root: "C:\\Users\\demo\\AppData\\Local\\Tanit",
        reason: same && payload.force !== true ? "current" : "available",
      } as T);
    }
    case "settingsUpdateStage": {
      mockUpdateStaged = true;
      const version = String(payload.version || mockUpdateVersion || "1.2.0");
      mockUpdateVersion = version;
      return Promise.resolve({
        ok: true,
        action: "stage",
        backend: "github",
        product: "tanit",
        repo: "polymech-info/tanit-chat",
        current_version: "1.1.9",
        latest_version: version,
        newest_version: "1.2.0",
        update_available: true,
        asset: `Tanit-${version}-setup.exe`,
        stage_dir: `C:\\Users\\demo\\AppData\\Local\\PolyMech\\tanit\\installer\\update\\${version}\\setup`,
        root: "C:\\Users\\demo\\AppData\\Local\\Tanit",
        reason: "staged",
      } as T);
    }
    case "settingsUpdateApply":
      return Promise.resolve({
        ok: true,
        action: "apply",
        reason: "restart_helper",
      } as T);
    case "settingsGeneralCloudUpload":
    case "settingsGeneralCloudDownload":
      return Promise.resolve({
        remoteDir: String(payload.remoteDir || "settings"),
        files: [],
      } as T);
    case "settingsGeneralExportCloudStorageKey":
    case "settingsGeneralImportCloudStorageKey":
    case "settingsGeneralRegenerateCloudStorageKey":
      return Promise.resolve({ cancelled: false, keyPath: ".cloud_storage_key" } as T);
    case "settingsWorkbenchGet":
      return Promise.resolve({
        ...normalizeWorkbenchSettings({}),
        active_slot: "main",
        sound_notifications_enabled: false,
      } as T);
    case "settingsWorkbenchSave":
      return Promise.resolve({ ok: true, data: {} } as T);
    case "settingsWorkbenchSwitch":
      return Promise.resolve({ ok: true, data: {} } as T);
    case "settingsNativePathPick": {
      const pickKind = payload.pickKind === "folder" ? "folder" : "file";
      const path = window.prompt(`Pick ${pickKind} path`);
      return Promise.resolve({ cancelled: !path, path: path || "" } as T);
    }
    case "settingsAppPathDirectoriesGet":
      return Promise.resolve({ directories: [] } as T);
    case "settingsAppPathDirectoriesSave":
      return Promise.resolve({} as T);
    case "settingsResolveApplication": {
      const query = String(payload.query || "").trim();
      if (!query) return Promise.resolve({ results: [] } as T);
      return Promise.resolve({
        results: [{
          query,
          executable: `C:\\Program Files\\${query}\\${query}.exe`,
          installRoot: `C:\\Program Files\\${query}`,
          applicationDir: `C:\\Program Files\\${query}`,
          displayName: query,
          source: "existing-app-discovery",
          kind: "native",
          match: "heuristic",
          exists: true,
          directlyExecutable: false,
          bundled: false,
          packaged: false,
          appExecutionAlias: false,
        }],
      } as T);
    }
    case "settingsVfsRemoteList":
    case "settingsModelsRemoteList": {
      const mount = String(payload.mount || "models");
      if (mount === "commands") {
        return Promise.resolve({
          mount: "commands",
          path: "",
          pattern: "",
          serverUrl: "https://example.test",
          entries: [
            { path: "sample-pack", name: "sample-pack", kind: "directory", bytes: 4096 },
          ],
        } as T);
      }
      return Promise.resolve({
        mount: "models",
        path: "",
        pattern: "*.*",
        serverUrl: "https://example.test",
        entries: [],
      } as T);
    }
    case "settingsVfsLocalStatus":
    case "settingsModelsLocalStatus":
      return Promise.resolve({
        mount: String(payload.mount || "models"),
        localDir: "dev-cache",
        modelsDir: "dev-models",
        serverUrl: "https://example.test",
        entries: [],
      } as T);
    case "settingsMachineCaps":
      return Promise.resolve({
        gpuAvailable: true,
        gpuName: "Dev GPU",
        gpuTotalGb: 12,
        gpuUsedGb: 1.5,
        sysMemTotalGb: 32,
        sysMemUsedGb: 12,
        acceleration: {
          cpu_llama: true,
          metal: false,
          nvcuda: true,
          llama_cuda: true,
          vulkan: true,
          llama_vulkan: false,
          ort_cpu: true,
          ort_cuda: false,
        },
      } as T);
    case "settingsVfsReadText": {
      const path = String(payload.path || "");
      if (path.endsWith("commands.json") || path.endsWith("command.json")) {
        return Promise.resolve({
          mount: String(payload.mount || "commands"),
          path,
          text: JSON.stringify({
            ribbon: {
              groups: [{
                label: "Sample Remote Pack",
                description: "Example command pack for dev mode.",
                items: [{
                  type: "button",
                  label: "Hello Remote",
                  description: "A sample remote command",
                  tags: ["productivity"],
                  requirements: [],
                }],
              }],
            },
          }, null, 2),
        } as T);
      }
      return Promise.resolve({ mount: String(payload.mount || ""), path, text: "{}" } as T);
    }
    case "settingsChromeHostGet":
      return Promise.resolve({
        present: true,
        registered: false,
        packageInstall: true,
        extensionDir: "C:\\Program Files\\WindowsApps\\Tanit\\extension\\tanit-chrome",
        hostExe: "C:\\Program Files\\WindowsApps\\Tanit\\extension\\tanit-chrome\\tanit-chrome-host.exe",
        manifestPath: "%APPDATA%\\PolyMech\\tanit-chat\\chrome\\com.polymech.tanit.chrome.json",
      } as T);
    case "settingsChromeHostRegister":
      return Promise.resolve({
        present: true,
        registered: true,
        packageInstall: true,
        extensionDir: "C:\\Program Files\\WindowsApps\\Tanit\\extension\\tanit-chrome",
        hostExe: "C:\\Program Files\\WindowsApps\\Tanit\\extension\\tanit-chrome\\tanit-chrome-host.exe",
        manifestPath: "%APPDATA%\\PolyMech\\tanit-chat\\chrome\\com.polymech.tanit.chrome.json",
      } as T);
    case "settingsChromeHostOpenExtensions":
      return Promise.resolve({} as T);
    case "settingsDevicesGet":
    case "settingsDevicesRevoke":
    case "settingsDevicesForget":
    case "settingsDevicesRepair":
    case "settingsDevicesGrant":
    case "settingsDevicesAccept":
    case "settingsDevicesPair":
    case "settingsDevicesDiscover":
      return devDevicesRpc<T>(method, payload);
    case "settingsDriveStatus":
    case "settingsDriveStart":
    case "settingsDriveStop":
      return devDriveRpc<T>(method, payload);
    case "settingsServicesGet":
    case "settingsServicesSet":
    case "settingsServicesClear":
    case "settingsServicesLogTail":
    case "settingsServicesRun":
    case "settingsServicesStop":
      return devServicesRpc<T>(method, payload);
    default:
      return null;
  }
}
