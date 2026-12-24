import type { CustomCommandGroup, CustomCommandItem, CustomCommandsDocument, AppCommandOption, CliCommandOption, RibbonCommandOption, CommandVariableOption } from "./types";
import { isXbloxScriptCommand } from "./cliArgs";
import { pickLocalizedString, uiContentLocale } from "./localizedStrings";

/** Dev/browser fallback when the native host is unavailable. */
export const INTERNAL_APP_COMMANDS = [
  "chat",
  "takescreenshot",
  "browse",
  "edit",
  "recordstart",
  "recordstop",
  "videorecordstart",
  "videorecordstop",
  "videorecordpause",
  "realtimestart",
  "realtimestop",
  "togglerealtime",
  "activaterealtime",
  "livestart",
  "livestop",
  "togglelive",
  "activatelive",
  "pausebatch",
  "resumebatch",
  "cancelbatch",
  "schedulerstart",
  "schedulerstop",
  "schedulerpause",
  "setVariable",
];

export function devAppCommandOptions(): AppCommandOption[] {
  return INTERNAL_APP_COMMANDS.map((id) => {
    if (id === "browse" || id === "edit") {
      return {
        id,
        label: id,
        available: true,
        group: "Files",
        params: [{ name: "path", kind: "file_path" as const, label: "Path", group: "input" }],
      };
    }
    if (id === "realtimestart" || id === "togglerealtime" || id === "activaterealtime"
        || id === "livestart" || id === "togglelive" || id === "activatelive") {
      const live = id.includes("live");
      return {
        id,
        label: id,
        available: true,
        group: "Voice",
        params: [
          { name: "prompt", kind: "string" as const, label: "Prompt", group: "options" },
          { name: "inputSource", kind: "enum" as const, label: "Input source", group: "options", enum_values: ["mic", "desktop", "mix"] },
          { name: "input", kind: "device_name" as const, label: "Microphone", group: "options", ui: { control: "select", options_path: "audio.devices.input" } },
          { name: "desktop", kind: "device_name" as const, label: "Desktop device", group: "options", ui: { control: "select", options_path: "audio.devices.loopback" } },
          { name: "micGain", kind: "float" as const, label: "Mic gain", group: "options", default: 1 },
          { name: "desktopGain", kind: "float" as const, label: "Desktop gain", group: "options", default: 1 },
          ...(live ? [
            { name: "videoInput", kind: "video_input" as const, label: "Picture source", group: "options", ui: { control: "select", options_path: "video.sources.live" } },
            { name: "videoOn", kind: "boolean" as const, label: "Video on", group: "options", default: true },
            { name: "speechEagerness", kind: "enum" as const, label: "Speech eagerness", group: "options", enum_values: ["low", "medium", "high"] },
            { name: "idleTimeout", kind: "integer" as const, label: "Idle timeout", group: "options" },
            { name: "standby", kind: "boolean" as const, label: "Standby", group: "options", default: false },
          ] : []),
        ],
      };
    }
    return { id, label: id, available: true };
  });
}

export function defaultAppCommandId(commands: AppCommandOption[]): string {
  return commands.find((c) => c.available !== false)?.id || commands[0]?.id || "takescreenshot";
}

export function sortCommandOptions<T extends { id: string; label?: string }>(items: readonly T[] | undefined): T[] {
  return [...(items || [])].sort((a, b) =>
    (a.label || a.id).trim().localeCompare((b.label || b.id).trim(), undefined, { sensitivity: "base" }),
  );
}

/** Keep first-seen group order; sort labels only inside each group. */
export function sortCommandOptionsByGroup<T extends { id: string; label?: string; group?: string }>(
  items: readonly T[] | undefined,
): T[] {
  const list = [...(items || [])];
  const groupRank = new Map<string, number>();
  for (const command of list) {
    const group = command.group || "";
    if (!groupRank.has(group))
      groupRank.set(group, groupRank.size);
  }
  return list.sort((a, b) => {
    const groupCmp = (groupRank.get(a.group || "") ?? 0) - (groupRank.get(b.group || "") ?? 0);
    if (groupCmp)
      return groupCmp;
    return (a.label || a.id).trim().localeCompare((b.label || b.id).trim(), undefined, { sensitivity: "base" });
  });
}

/** Keep host group order; sort labels only inside each group. */
export function sortAppCommandOptions(items: readonly AppCommandOption[] | undefined): AppCommandOption[] {
  return sortCommandOptionsByGroup(items);
}

/**
 * CLI11 help groups from `pm_image_register_cli.cpp` (`k_groups`).
 * Host payloads may already set `group`; this fills in the rest without a rebuild.
 * A command with no group lands in "Unknown" so it stays in the picker.
 */
const CLI_COMMAND_GROUPS: Record<string, string> = {
  resize: "Image",
  compress: "Image",
  transform: "Image",
  create: "Image",
  understand: "Image",
  meta: "Image",
  pdf: "Image",
  find: "Search",
  search: "Search",
  duplicates: "Search",
  cp: "Search",
  llm: "LLM & Agents",
  provider: "LLM & Agents",
  llama: "LLM & Agents",
  onnx: "LLM & Agents",
  hg: "LLM & Agents",
  audio: "Media & Capture",
  voice: "Media & Capture",
  video: "Media & Capture",
  bluetooth: "Media & Capture",
  media: "Media & Capture",
  xblox: "Automation",
  daemon: "Automation",
  assistant: "Automation",
  batch: "Automation",
  mcp: "Servers",
  "run-ipc": "Servers",
  serve: "Servers",
  ipc: "Servers",
  tray: "Servers",
  service: "Service",
  login: "Service",
  logout: "Service",
  status: "Service",
  "register-explorer": "Setup",
  "register-startmenu": "Setup",
  installer: "Setup",
  settings: "Setup",
  license: "Setup",
  app: "App Control",
  ui: "App Control",
  replay: "App Control",
  info: "Reference",
  commands: "Reference",
  test: "Developer",
};

export function cliCommandGroup(id: string): string {
  return CLI_COMMAND_GROUPS[id] || "";
}

export function withCliCommandGroups<T extends { id: string; group?: string }>(items: readonly T[] | undefined): T[] {
  return (items || []).map((item) => {
    if (item.group)
      return item;
    return { ...item, group: cliCommandGroup(item.id) || "Unknown" };
  });
}

/** Dev/browser fallback when the native host is unavailable. */
export const RIBBON_COMMANDS = [
  "home",
  "filetree",
  "terminal",
  "log",
  "chat",
  "theme",
  "resize",
  "compress",
  "meta",
  "transform",
  "find",
  "duplicates",
  "run",
  "pause",
  "resume",
  "cancel",
  "saveSession",
  "loadSession",
  "resetLayout",
  "settings",
  "appSettings",
];

export function devRibbonCommandOptions(): RibbonCommandOption[] {
  return RIBBON_COMMANDS.map((id) => ({ id, label: id, available: true }));
}

export function defaultRibbonCommandId(commands: RibbonCommandOption[]): string {
  return commands.find((c) => c.available !== false)?.id || commands[0]?.id || "settings";
}

/** Settings editor action kind (launcher vs cli share `cliCommand` in JSON). */
export function settingsCommandActionKind(item: CustomCommandItem): string {
  if (isXbloxScriptCommand(item)) return "xblox";
  if (item.ribbonCommand) return "launcher";
  if (item.cliCommand && item.showInLauncher) return "launcher";
  if (item.cliCommand) return "cli";
  if (item.appCommand) return "app";
  if (item.url) return "url";
  if (item.path) return "path";
  if (item.externalCommand) return "external";
  return "none";
}

export function defaultCliCommandId(commands: CliCommandOption[]): string {
  return commands.find((c) => c.available !== false)?.id || commands[0]?.id || "resize";
}

/** Synthetic root-level UI launch (`tanit.exe --src …`, no CLI subcommand). */
export function isUiLaunchCliCommand(id?: string | null): boolean {
  if (!id) return false;
  const compact = id.replace(/[_\s-]/g, "").toLowerCase();
  return compact === "ui";
}

/** Built-in CLI subcommand id for schema + picker (migrates legacy `ribbonCommand`). */
export function builtinCliCommandId(item: CustomCommandItem, cliCommands: CliCommandOption[]): string {
  if (item.cliCommand) return item.cliCommand;
  if (item.ribbonCommand) return item.ribbonCommand;
  return defaultCliCommandId(cliCommands);
}

export const COLOR_PRESETS = [
  "#7F33F0",
  "#06B6D4",
  "#22C55E",
  "#F59E0B",
  "#EF4444",
  "#EC4899",
  "#3B82F6",
  "#14B8A6",
  "#A855F7",
  "#94A3B8",
];

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 7)}`;
}

export function newCommandUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0")}${Math.random().toString(16).slice(2, 6)}`;
}

export function ensureDoc(doc: CustomCommandsDocument): CustomCommandsDocument {
  return {
    ...doc,
    version: doc.version ?? 1,
    ribbon: {
      ...(doc.ribbon || {}),
      groups: Array.isArray(doc.ribbon?.groups) ? doc.ribbon.groups : [],
    },
  };
}

export function makeGroup(): CustomCommandGroup {
  return {
    id: newId("group"),
    label: "Custom",
    items: [],
  };
}

export function makeButton(partial: Partial<CustomCommandItem> = {}): CustomCommandItem {
  return {
    type: "button",
    enabled: true,
    visible: true,
    id: newId("custom.command"),
    label: "Command",
    icon: "settings",
    source: { kind: "selection" },
    output: {},
    userData: {},
    ...partial,
  };
}

export function makeDropdown(): CustomCommandItem {
  return {
    ...makeButton({ type: "dropdown", id: newId("custom.dropdown"), label: "Dropdown", icon: "run" }),
    items: [makeButton({ label: "Child command", icon: "chat" })],
  };
}

export function cloneGroups(doc: CustomCommandsDocument): CustomCommandGroup[] {
  return (ensureDoc(doc).ribbon?.groups || []).map((group) => ({
    ...group,
    items: (group.items || []).map((item) => ({ ...item, items: item.items ? item.items.map((child) => ({ ...child })) : undefined })),
  }));
}

export function toCsv(values?: string[]) {
  return (values || []).join(", ");
}

export function fromCsv(value: string) {
  return value.split(",").map((x) => x.trim()).filter(Boolean);
}

export function argsText(values?: string[]) {
  return (values || []).join("\n");
}

function stripOuterQuotes(value: string) {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const open = trimmed[0];
    const close = trimmed[trimmed.length - 1];
    if ((open === "'" && close === "'") || (open === '"' && close === '"'))
      return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function tokenizeArgvLine(line: string) {
  const tokens: string[] = [];
  let cur = "";
  let quote: "'" | '"' | null = null;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) {
        quote = null;
        continue;
      }
      cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur) {
        tokens.push(cur);
        cur = "";
      }
      continue;
    }
    cur += ch;
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function expandArgLine(line: string) {
  const trimmed = stripOuterQuotes(line);
  if (!trimmed) return [];
  if (trimmed.startsWith("--") && /\s/.test(trimmed)) {
    const space = trimmed.indexOf(" ");
    return [trimmed.slice(0, space).trim(), stripOuterQuotes(trimmed.slice(space + 1))];
  }
  return [trimmed];
}

export function fromArgsText(value: string) {
  const lines = value.split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 0);
  const raw = lines.length === 1 && /\s/.test(lines[0]) ? tokenizeArgvLine(lines[0]) : lines;
  return raw.flatMap(expandArgLine).filter((x) => x.length > 0);
}

export function moveEntry<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [entry] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, entry);
  return next;
}

export function userDataText(item: CustomCommandItem) {
  if (item.userData == null) return "";
  try {
    return JSON.stringify(item.userData, null, 2);
  } catch {
    return String(item.userData);
  }
}

export function applyUserDataText(item: CustomCommandItem, text: string): CustomCommandItem {
  const trimmed = text.trim();
  if (!trimmed) return { ...item, userData: {} };
  try {
    return { ...item, userData: JSON.parse(trimmed) };
  } catch {
    return { ...item, userData: { raw: text } };
  }
}

export function commandTreeLabel(item: CustomCommandItem, fallback: string, locale?: string) {
  if (item.type === "separator") return "Separator";
  const resolved = pickLocalizedString(
    item as Record<string, unknown>,
    "label",
    locale ?? uiContentLocale(),
    "",
  );
  return resolved || item.label || item.id || fallback;
}

export function flattenCommandDocument(document?: CustomCommandsDocument): CustomCommandItem[] {
  const groups = document?.ribbon?.groups ?? [];
  const out: CustomCommandItem[] = [];
  const push = (items?: CustomCommandItem[]) => {
    for (const item of items ?? []) {
      if (item.type === "separator") continue;
      out.push(item);
      if (item.items?.length) push(item.items);
    }
  };
  for (const group of groups) push(group.items);
  return out;
}

export function parseRunCustomCommandPayload(method: string): CustomCommandItem | null {
  const marker = "host.runCustomCommand";
  const markerPos = method.indexOf(marker);
  if (markerPos < 0) return null;
  const objectStart = method.indexOf("{", markerPos + marker.length);
  if (objectStart < 0) return null;

  let inString = false;
  let escaped = false;
  let quote = "";
  let depth = 0;
  for (let i = objectStart; i < method.length; i += 1) {
    const ch = method[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) inString = false;
      continue;
    }
    if (ch === "\"" || ch === "'") {
      inString = true;
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(method.slice(objectStart, i + 1)) as CustomCommandItem;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function customCommandToRunScriptMethod(command: CustomCommandItem): string {
  return `return host.runCustomCommand(${JSON.stringify(command)});`;
}

/**
 * Scan a commands document and collect every unique agent variable (defined by
 * `appCommand: "setVariable"` entries) as a `CommandVariableOption` entry for
 * the VariableBuilder picker.  Each variable appears once; the description
 * shows its type and, for enum/int, the value this particular button sets.
 */
export function extractAgentVariables(doc: CustomCommandsDocument): CommandVariableOption[] {
  const seen = new Map<string, CommandVariableOption>();

  function visitItem(item: CustomCommandItem) {
    if (item.appCommand === "setVariable") {
      const ud = item.userData as Record<string, unknown> | undefined;
      const varName = typeof ud?.variable === "string" ? ud.variable : null;
      if (varName && !seen.has(varName)) {
        const varType = (typeof ud?.type === "string" ? ud.type : "bool") || "bool";
        const value = ud?.value != null ? String(ud.value) : null;
        const desc = value != null
          ? `Agent variable (${varType}). Sets value to "${value}".`
          : `Agent variable (${varType}). Toggle.`;
        seen.set(varName, { name: varName, group: "Agent variables", description: desc });
      }
    }
    if (Array.isArray(item.items)) {
      for (const child of item.items) visitItem(child);
    }
  }

  for (const group of doc.ribbon?.groups ?? []) {
    for (const item of group.items ?? []) visitItem(item);
  }

  return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function commandPayloadRows(payload: Record<string, unknown>) {
  const rows: Array<[string, string]> = [];
  const push = (key: string, value: unknown) => {
    if (value == null || value === "") return;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") rows.push([key, String(value)]);
    else rows.push([key, JSON.stringify(value, null, 2)]);
  };
  push("id", payload.id);
  push("label", payload.label);
  push("description", payload.description);
  push("appCommand", payload.appCommand);
  push("cliCommand", payload.cliCommand);
  push("ribbonCommand", payload.ribbonCommand);
  push("url", payload.url);
  push("path", payload.path);
  push("args", payload.args);
  push("cwd", payload.cwd);
  push("logLevel", payload.logLevel);
  push("externalCommand", payload.externalCommand);
  push("source", payload.source);
  push("output", payload.output);
  push("runOptions", payload.runOptions);
  push("triggers", payload.triggers);
  push("userData", payload.userData);
  return rows;
}

export const RIBBON_BUILTIN_TABS = [
  { id: "home", label: "Home" },
  { id: "view", label: "View" },
] as const;

/** Custom tab ids referenced by any ribbon group (excluding built-in home/view). */
export function collectRibbonTabIds(groups: CustomCommandGroup[]): string[] {
  const builtin = new Set(["home", "view"]);
  const out: string[] = [];
  for (const g of groups) {
    const t = (g.tab ?? "").trim();
    if (t && !builtin.has(t) && !out.includes(t)) out.push(t);
  }
  return out;
}

/** Select options for built-in tabs plus tab ids used by ribbon groups. */
export function ribbonTabPresetOptions(groups: CustomCommandGroup[]): Array<{ value: string; label: string }> {
  return [
    ...RIBBON_BUILTIN_TABS.map((t) => ({ value: t.id, label: t.label })),
    ...collectRibbonTabIds(groups).map((id) => ({ value: id, label: id })),
  ];
}

/** Sentinel value for the tab Select when the user enters a custom tab id. */
export const RIBBON_TAB_CUSTOM_SELECT = "__custom__";
