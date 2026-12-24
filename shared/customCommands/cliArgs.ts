import {
  STT_MODEL_OPTIONS,
  STT_PROVIDER_OPTIONS,
  TTS_MODEL_OPTIONS,
  TTS_PROVIDER_OPTIONS,
} from "../components/provider/options";
import { argsText, fromArgsText } from "./helpers";
import type {
  CliHelpOption,
  CliHelpSchema,
  CustomCommandItem,
  CustomCommandProviderScope,
} from "./types";
import type { BlockManifestParam } from "../xblox/manifest";

export const XBLOX_SCRIPT_COMMAND = "xblox";
export const XBLOX_SCRIPT_RUN_ARGS = ["run", "--src"] as const;

export type PathPickKind = "file" | "folder";

export type XbloxScriptVariableSource = {
  blockKind?: string;
  blockId?: string;
  field?: string;
};

export type XbloxScriptVariable = {
  name: string;
  type?: string;
  text?: string;
  value?: unknown;
  description?: string;
  public?: boolean;
  param?: BlockManifestParam;
  source?: XbloxScriptVariableSource;
};

export type XbloxScriptInfo = {
  path: string;
  variables: XbloxScriptVariable[];
  error?: string;
};

export type XbloxUiOption = {
  value: string;
  label: string;
};

export function xbloxVariableParams(info: XbloxScriptInfo | null): Record<string, BlockManifestParam> {
  const out: Record<string, BlockManifestParam> = {};
  for (const variable of info?.variables || []) {
    if (!variable.param || !variable.name)
      continue;
    out[variable.name] = { ...variable.param, name: variable.name };
  }
  return out;
}

export function summarizeXbloxScriptInfo(info: XbloxScriptInfo | null) {
  return (info?.variables || []).map((variable) => ({
    name: variable.name,
    type: variable.type,
    public: variable.public === true,
    valueType: variable.value === null ? "null" : typeof variable.value,
    hasParam: !!variable.param,
    paramKind: variable.param?.kind,
    source: variable.source,
  }));
}

export async function loadXbloxUiOptions(
  rpc: (method: string, payload?: Record<string, unknown>) => Promise<unknown>,
  path: string,
): Promise<XbloxUiOption[]> {
  if (!path)
    return [];
  const raw = await rpc("xbloxUiOptionsGet", { path });
  const root = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const nested = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : null;
  const list = Array.isArray(root.options)
    ? root.options
    : Array.isArray(nested?.options)
      ? nested.options
      : [];
  return list
    .map((item) => {
      if (!item || typeof item !== "object")
        return null;
      const row = item as Record<string, unknown>;
      const value = typeof row.value === "string" ? row.value : "";
      const label = typeof row.label === "string" && row.label ? row.label : value;
      return value ? { value, label } : null;
    })
    .filter((item): item is XbloxUiOption => item != null);
}

export function isXbloxScriptCommand(item: CustomCommandItem) {
  const args = item.args || [];
  return item.cliCommand === XBLOX_SCRIPT_COMMAND && args[0] === XBLOX_SCRIPT_RUN_ARGS[0] && args.includes("--src");
}

export function xbloxScriptPath(args: string[] | undefined) {
  const current = args || [];
  const srcIndex = current.indexOf("--src");
  return srcIndex >= 0 ? current[srcIndex + 1] || "" : "";
}

export function setXbloxScriptPath(args: string[] | undefined, path: string) {
  const current = args || [];
  const next = current.length ? [...current] : [...XBLOX_SCRIPT_RUN_ARGS, ""];
  if (next[0] !== XBLOX_SCRIPT_RUN_ARGS[0])
    next.unshift(XBLOX_SCRIPT_RUN_ARGS[0]);
  const srcIndex = next.indexOf("--src");
  if (srcIndex < 0)
    next.splice(1, 0, "--src", path);
  else
    next[srcIndex + 1] = path;
  return next;
}

function xbloxScopeArgIndex(args: string[] | undefined, name: string) {
  const current = args || [];
  const flag = `--${name}`;
  for (let i = 0; i < current.length; i += 1) {
    const token = current[i];
    if (token === flag || token.startsWith(`${flag}=`))
      return i;
  }
  return -1;
}

function xbloxScopeArgValue(args: string[] | undefined, name: string) {
  const current = args || [];
  const flag = `--${name}`;
  const index = xbloxScopeArgIndex(current, name);
  if (index < 0)
    return "";
  const token = current[index];
  if (token.startsWith(`${flag}=`))
    return token.slice(flag.length + 1);
  return current[index + 1] ?? "";
}

function removeXbloxScopeArg(args: string[] | undefined, name: string) {
  const current = args || [];
  const flag = `--${name}`;
  const next: string[] = [];
  for (let i = 0; i < current.length; i += 1) {
    const token = current[i];
    if (token === flag) {
      i += 1;
      continue;
    }
    if (token.startsWith(`${flag}=`))
      continue;
    next.push(token);
  }
  return next;
}

function setXbloxScopeArgValue(args: string[] | undefined, name: string, value: string) {
  const next = removeXbloxScopeArg(args, name);
  next.push(`--${name}`, value);
  return next;
}

function parseXbloxOverrideText(text: string, fallback: unknown) {
  if (typeof fallback === "number") {
    const n = Number(text);
    return Number.isNaN(n) ? text : n;
  }
  if (typeof fallback === "boolean")
    return text === "true";
  if (fallback !== null && typeof fallback === "object") {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

export function xbloxScriptContextDefaults(info: XbloxScriptInfo | null) {
  const out: Record<string, unknown> = {};
  for (const variable of info?.variables || [])
    out[variable.name] = variable.value ?? variable.text ?? "";
  return out;
}

function parseXbloxVariablePublicArg(args: string[] | undefined): Record<string, boolean> | null {
  const current = args || [];
  const index = current.indexOf("--variable-public");
  if (index < 0 || index + 1 >= current.length)
    return null;
  try {
    const raw = JSON.parse(current[index + 1] || "");
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return null;
    const out: Record<string, boolean> = {};
    for (const [name, flag] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof flag === "boolean")
        out[name] = flag;
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

/** Names marked public on the script. Command `--variable-public` can hide some, never expose private ones. */
export function xbloxDialogParameterNames(info: XbloxScriptInfo | null, args?: string[]): string[] {
  const scriptPublic = (info?.variables || [])
    .filter((variable) => variable.public)
    .map((variable) => variable.name);
  const fromArg = parseXbloxVariablePublicArg(args);
  if (!fromArg)
    return scriptPublic;
  return scriptPublic.filter((name) => fromArg[name] === true);
}

export function xbloxContextEditorValue(
  info: XbloxScriptInfo | null,
  args: string[] | undefined,
  opts?: { publicOnly?: boolean },
) {
  const defaults = xbloxScriptContextDefaults(info);
  const allowed = opts?.publicOnly ? xbloxDialogParameterNames(info, args) : undefined;
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(defaults)) {
    if (allowed && !allowed.includes(name))
      continue;
    out[name] = value;
  }
  for (const name of Object.keys(out)) {
    if (xbloxScopeArgIndex(args, name) < 0)
      continue;
    out[name] = parseXbloxOverrideText(xbloxScopeArgValue(args, name), defaults[name]);
  }
  const descriptions: Record<string, string> = {};
  const publicFlags: Record<string, boolean> = {};
  for (const variable of info?.variables || []) {
    if (allowed && !allowed.includes(variable.name))
      continue;
    const desc = variable.description?.trim();
    if (desc) descriptions[variable.name] = desc;
    if (variable.public || allowed?.includes(variable.name))
      publicFlags[variable.name] = true;
  }
  if (Object.keys(descriptions).length)
    out["variable-description"] = descriptions;
  if (Object.keys(publicFlags).length)
    out["variable-public"] = publicFlags;
  return JSON.stringify(out, null, 2);
}

function xbloxArgText(value: unknown) {
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export function setXbloxScopeArgsFromJson(args: string[] | undefined, contextJson: string, knownNames: string[]) {
  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(contextJson);
    parsed = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  } catch {
    return args || [];
  }

  const reserved = new Set(["variable-description", "variable-public"]);
  const removeNames = new Set([
    ...knownNames,
    ...Object.keys(parsed).filter((name) => !reserved.has(name)),
  ]);
  let next = args || [];
  for (const name of removeNames)
    next = removeXbloxScopeArg(next, name);

  for (const [name, value] of Object.entries(parsed)) {
    if (!name.trim() || reserved.has(name))
      continue;
    next = setXbloxScopeArgValue(next, name, xbloxArgText(value));
  }
  return next;
}

export function optionPrimaryName(option: CliHelpOption) {
  return option.names.find((name) => name.startsWith("--")) || option.names[0] || option.name;
}

export function normalizedOptionName(option: CliHelpOption) {
  return optionPrimaryName(option).replace(/^-+/, "");
}

export function humanizeOptionLabel(flag: string): string {
  return flag
    .replace(/^-+/, "")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Short flags (`-i`) and brace positionals (`{file}`) use the option id or the help sentence. */
export function optionFieldLabel(option: CliHelpOption): string {
  const rawName = option.name || "";
  const fromId = rawName && !/^[-{]/.test(rawName) ? humanizeOptionLabel(rawName) : "";
  const fromFlag = humanizeOptionLabel(optionPrimaryName(option));
  if (fromId && (option.positional || fromFlag.length <= 2))
    return fromId;
  if (fromFlag.length <= 2 || /^[{\[]/.test(fromFlag)) {
    const sentence = (option.description || "").split(/[.;\n]/)[0].trim();
    if (sentence.length >= 3 && sentence.length <= 48)
      return sentence;
  }
  return fromFlag || fromId;
}

/** Display label for a CLI choice wire value (argv stays raw). */
export function humanizeCliChoiceLabel(value: string): string {
  return humanizeOptionLabel(value);
}

/** Stable locale key for a future `cmdCliChoice_*` translation slice. */
export function cliChoiceLabelKey(option: CliHelpOption, value: string): string {
  const opt = normalizedOptionName(option).replace(/-/g, "_");
  const val = value.replace(/[^a-zA-Z0-9_]/g, "_");
  return `cmdCliChoice_${opt}_${val}`;
}

/** Resolve choice label: optional i18n lookup, then humanize. */
export function resolveCliChoiceLabel(
  option: CliHelpOption,
  value: string,
  lookup?: (key: string) => string | undefined,
): string {
  if (lookup) {
    const translated = lookup(cliChoiceLabelKey(option, value));
    if (translated)
      return translated;
  }
  return humanizeCliChoiceLabel(value);
}

export function parseEnumChoices(typeName: string): string[] | null {
  const m = typeName.match(/\{([^}]+)\}/);
  if (!m) return null;
  const vals = m[1].split(",").map((s) => s.trim()).filter(Boolean);
  return vals.length >= 2 ? vals : null;
}

export function optionChoices(option: CliHelpOption): string[] | null {
  if (Array.isArray(option.choices) && option.choices.length > 0)
    return option.choices;
  return parseEnumChoices(option.typeName);
}

export function isCliFlagOption(option: CliHelpOption): boolean {
  const kind = (option.kind || "").trim().toLowerCase();
  if (kind === "flag") return true;
  const typeName = (option.typeName || "").trim().toUpperCase();
  if (typeName === "BOOL" || typeName === "BOOLEAN") return true;
  return option.valueKind === "flag" || option.expectedMin === 0;
}

export function isCliFlagsOption(option: CliHelpOption): boolean {
  return option.valueKind === "flags";
}

/** Semantic editor kind: host `valueKind` + `choices` first, then CLI11 typeName heuristics. */
export type CliOptionEditorKind = "flag" | "flags" | "enum" | "text";

export function resolveCliOptionEditorKind(option: CliHelpOption): CliOptionEditorKind {
  if (isCliFlagOption(option))
    return "flag";
  const choices = optionChoices(option);
  if (isCliFlagsOption(option) && choices)
    return "flags";
  if (choices)
    return "enum";
  return "text";
}

export function getFlagsOptionValues(args: string[] | undefined, option: CliHelpOption): string[] {
  const raw = getOptionValue(args, option).trim();
  if (!raw) return [];
  return raw.split(",").map((part) => part.trim()).filter(Boolean);
}

export function setFlagsOptionValues(args: string[] | undefined, option: CliHelpOption, values: string[]) {
  const unique = Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
  return setOptionValue(args, option, unique.join(","));
}

export function optionMatches(option: CliHelpOption, arg: string) {
  return option.names.includes(arg) || option.name === arg;
}

export function isRepeatablePathOption(option: CliHelpOption) {
  const name = normalizedOptionName(option);
  return name === "src" || name === "include";
}

export function optionPathKind(option: CliHelpOption): PathPickKind | "both" | null {
  const name = normalizedOptionName(option).toLowerCase();
  const haystack = `${name} ${option.name} ${option.description || ""} ${option.typeName || ""}`.toLowerCase();
  if (name === "src" || name === "include") return "both";
  if (haystack.includes("folder") || haystack.includes("directory") || name.includes("dir") || name === "cwd") return "folder";
  if (haystack.includes("file") || haystack.includes("path") || name.includes("path") || name.includes("output")) return "file";
  return null;
}

export function getOptionValues(args: string[] | undefined, option: CliHelpOption) {
  const current = args || [];
  const values: string[] = [];
  for (let i = 0; i < current.length; ++i) {
    if (!optionMatches(option, current[i])) continue;
    if (isCliFlagOption(option)) return ["true"];
    if (current[i + 1]) values.push(current[i + 1]);
    i += 1;
  }
  return values;
}

export function getOptionValue(args: string[] | undefined, option: CliHelpOption) {
  return getOptionValues(args, option).join("\n");
}

export function optionValueIsSet(args: string[] | undefined, option: CliHelpOption) {
  const value = getOptionValue(args, option);
  if (isCliFlagOption(option)) return value === "true";
  return value.trim().length > 0;
}

export function setOptionValue(args: string[] | undefined, option: CliHelpOption, value: string, repeat = false) {
  const current = args || [];
  const next: string[] = [];
  for (let i = 0; i < current.length; ++i) {
    if (!optionMatches(option, current[i])) {
      next.push(current[i]);
      continue;
    }
    if (!isCliFlagOption(option)) i += 1;
  }
  const trimmed = value.trim();
  if (!trimmed) return next;
  const name = optionPrimaryName(option);
  if (isCliFlagOption(option)) {
    next.push(name);
  } else if (repeat) {
    for (const line of fromArgsText(value)) next.push(name, line);
  } else {
    next.push(name);
    next.push(value);
  }
  return next;
}

/** Same slots as XBlox image / LLM / speech blocks. */
export type CliProviderPickerKind = "image" | "vision" | "video" | "llm" | "stt" | "tts" | "ocr";

export function inferCliProviderPicker(baseCommand: string, schemaKey: string): CliProviderPickerKind {
  const hay = `${baseCommand} ${schemaKey}`.toLowerCase();
  if (baseCommand === "meta" || /(^|[\s/_-])(understand|recognition|recog|vision|meta)([\s/_-]|$)/.test(hay))
    return "vision";
  if (baseCommand === "llm" || schemaKey.startsWith("llm") || /(^|[\s/_-])(llm|agent)([\s/_-]|$)/.test(hay))
    return "llm";
  if (hay.includes("video"))
    return "video";
  // `audio record --provider/--model` is speech-to-text (whisper, tanit, …).
  if (baseCommand === "audio" && /\brecord\b/.test(schemaKey))
    return "stt";
  if (baseCommand === "audio" && /\btts\b/.test(schemaKey))
    return "tts";
  if (/(stt|transcrib|whisper|speech-to-text)/.test(hay))
    return "stt";
  if (/(tts|text-to-speech|\bspeak\b)/.test(hay))
    return "tts";
  if (/(^|[\s/_-])(pdf|ocr)([\s/_-]|$)/.test(hay))
    return "ocr";
  return "image";
}

export function inferProviderScope(baseCommand: string, schemaKey: string, option?: CliHelpOption): CustomCommandProviderScope {
  const optionHay = `${option?.name || ""} ${option?.names?.join(" ") || ""} ${option?.description || ""}`.toLowerCase();
  if (optionHay.includes("router"))
    return "llm";
  const kind = inferCliProviderPicker(baseCommand, schemaKey);
  if (kind === "vision") return "vision";
  if (kind === "video") return "video";
  if (kind === "llm") return "llm";
  if (kind === "stt") return "stt";
  if (kind === "ocr") return "ocr";
  return "image";
}

export function schemaKeyForArgs(baseCommand: string, args: string[] | undefined, schemas: Record<string, CliHelpSchema>) {
  let key = baseCommand;
  const current = args || [];
  for (const token of current) {
    if (token.startsWith("-")) break;
    const candidate = `${key} ${token}`;
    if (!schemas[candidate]) break;
    key = candidate;
  }
  return key;
}

export function subcommandPathOptions(baseCommand: string, schemas: Record<string, CliHelpSchema>) {
  return Object.keys(schemas)
    .filter((key) => key.startsWith(`${baseCommand} `))
    .sort((a, b) => a.localeCompare(b))
    .map((key) => {
      const value = key.slice(baseCommand.length + 1);
      return { value, label: value };
    });
}

export function replaceSubcommandPath(baseCommand: string, args: string[] | undefined, schemas: Record<string, CliHelpSchema>, nextPath: string) {
  const current = args || [];
  const currentKey = schemaKeyForArgs(baseCommand, current, schemas);
  const consumed = currentKey === baseCommand ? 0 : currentKey.slice(baseCommand.length + 1).split(/\s+/).filter(Boolean).length;
  const nextTokens = nextPath.split(/\s+/).filter(Boolean);
  return [...nextTokens, ...current.slice(consumed)];
}

function schemaSubcommandTokenCount(baseCommand: string, schemaKey: string) {
  return schemaKey === baseCommand ? 0 : schemaKey.slice(baseCommand.length + 1).split(/\s+/).filter(Boolean).length;
}

function optionValueCount(option: CliHelpOption) {
  if (isCliFlagOption(option)) return 0;
  return Math.max(1, option.expectedMin || 1);
}

export function splitArgsForSchema(baseCommand: string, schemaKey: string, schema: CliHelpSchema, args: string[] | undefined) {
  const current = args || [];
  const prefix = current.slice(0, schemaSubcommandTokenCount(baseCommand, schemaKey));
  const body = current.slice(prefix.length);
  const namedOptions = (schema.options || []).filter((option) => !option.positional);
  const namedArgs: string[] = [];
  const positionalArgs: string[] = [];
  for (let i = 0; i < body.length; ++i) {
    const option = namedOptions.find((candidate) => optionMatches(candidate, body[i]));
    if (!option) {
      positionalArgs.push(body[i]);
      continue;
    }
    namedArgs.push(body[i]);
    const valueCount = optionValueCount(option);
    for (let j = 0; j < valueCount && i + 1 < body.length; ++j) {
      i += 1;
      namedArgs.push(body[i]);
    }
  }
  return { prefix, namedArgs, positionalArgs };
}

export function getPositionalArgsText(baseCommand: string, schemaKey: string, schema: CliHelpSchema, args: string[] | undefined) {
  return argsText(splitArgsForSchema(baseCommand, schemaKey, schema, args).positionalArgs);
}

export function setPositionalArgsText(baseCommand: string, schemaKey: string, schema: CliHelpSchema, args: string[] | undefined, value: string) {
  const split = splitArgsForSchema(baseCommand, schemaKey, schema, args);
  return [...split.prefix, ...split.namedArgs, ...fromArgsText(value)];
}

export function positionalPickerKind(options: CliHelpOption[]): PathPickKind | "both" | null {
  let wantsFile = false;
  let wantsFolder = false;
  for (const option of options) {
    const haystack = `${option.name} ${option.description || ""} ${option.typeName || ""}`.toLowerCase();
    if (haystack.includes("folder") || haystack.includes("directory") || option.name.toLowerCase().includes("dir")) wantsFolder = true;
    if (haystack.includes("file") || haystack.includes("path") || option.name.toLowerCase().includes("file")) wantsFile = true;
  }
  if (wantsFile && wantsFolder) return "both";
  if (wantsFolder) return "folder";
  if (wantsFile) return "file";
  return null;
}

function optionIds(groups: Record<string, { id: string }[]>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const rows of Object.values(groups)) {
    for (const row of rows) {
      if (!row.id || seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row.id);
    }
  }
  return out;
}

/** Closed sets for speech flags. Applied when the host CLI schema has no choices yet. */
const SPEECH_CLI_ENUMS: Record<string, string[]> = {
  "stt-provider": STT_PROVIDER_OPTIONS.map((row) => row.id),
  "tts-provider": TTS_PROVIDER_OPTIONS.map((row) => row.id),
  "stt-model": optionIds(STT_MODEL_OPTIONS),
  "tts-model": optionIds(TTS_MODEL_OPTIONS),
  "tts-model-id": optionIds(TTS_MODEL_OPTIONS),
  "input-source": ["mic", "desktop", "mix"],
};

function speechCliChoices(schemaKey: string, optionName: string): string[] | undefined {
  if (schemaKey === "audio record" && optionName === "provider")
    return SPEECH_CLI_ENUMS["stt-provider"];
  if ((schemaKey === "audio tts" || schemaKey === "audio tts-scripted") && optionName === "provider")
    return SPEECH_CLI_ENUMS["tts-provider"];
  if (schemaKey === "audio record" && optionName === "model")
    return SPEECH_CLI_ENUMS["stt-model"];
  return SPEECH_CLI_ENUMS[optionName];
}

export function applySpeechCliEnums(
  schemas: Record<string, CliHelpSchema> | undefined,
): Record<string, CliHelpSchema> | undefined {
  if (!schemas) return schemas;
  const next: Record<string, CliHelpSchema> = {};
  for (const [key, schema] of Object.entries(schemas)) {
    next[key] = {
      ...schema,
      options: (schema.options || []).map((option) => {
        if (optionChoices(option)?.length) return option;
        const name = normalizedOptionName(option);
        const choices = speechCliChoices(key, name);
        if (!choices?.length) return option;
        return { ...option, choices, valueKind: "enum" as const };
      }),
    };
  }
  return next;
}

export type AudioDeviceChoiceLists = {
  inputs: string[];
  outputs: string[];
  loopback: string[];
  cameras: string[];
};

/** Device-name flags. Keyed by CLI schema path, then flag without leading dashes. */
const AUDIO_DEVICE_CLI_OPTIONS: Record<string, Record<string, keyof AudioDeviceChoiceLists>> = {
  "audio record": { input: "inputs", desktop: "loopback", output: "outputs" },
  "audio play": { output: "outputs" },
  "audio tts": { output: "outputs" },
  "llm agent": { input: "inputs", desktop: "loopback", "video-input": "cameras" },
  "video record": { "audio-device": "inputs", desktop: "loopback", "camera-input": "cameras" },
};

const APP_COMMAND_DEVICE_PARAMS: Record<string, keyof AudioDeviceChoiceLists> = {
  input: "inputs",
  desktop: "loopback",
  videoInput: "cameras",
};

/** Fill empty app-command device/camera params from the live device lists. */
export function applyAppCommandDeviceChoices(
  commands: Array<{ params?: BlockManifestParam[] }>,
  devices: AudioDeviceChoiceLists | null | undefined,
) {
  if (!devices)
    return commands;
  return commands.map((command) => {
    if (!command.params?.length)
      return command;
    return {
      ...command,
      params: command.params.map((param) => {
        const bucket = APP_COMMAND_DEVICE_PARAMS[param.name];
        const choices = bucket ? devices[bucket] : undefined;
        if (!choices?.length)
          return param;
        if (Array.isArray(param.enum_values) && param.enum_values.length)
          return param;
        return { ...param, enum_values: choices };
      }),
    };
  });
}

export function applyAudioDeviceCliChoices(
  schemas: Record<string, CliHelpSchema> | undefined,
  devices: AudioDeviceChoiceLists | null | undefined,
): Record<string, CliHelpSchema> | undefined {
  if (!schemas || !devices) return schemas;
  const next: Record<string, CliHelpSchema> = {};
  for (const [key, schema] of Object.entries(schemas)) {
    const map = AUDIO_DEVICE_CLI_OPTIONS[key];
    if (!map) {
      next[key] = schema;
      continue;
    }
    next[key] = {
      ...schema,
      options: (schema.options || []).map((option) => {
        if (optionChoices(option)?.length) return option;
        const bucket = map[normalizedOptionName(option)];
        const choices = bucket ? devices[bucket] : undefined;
        if (!choices?.length) return option;
        return { ...option, choices, valueKind: "enum" as const };
      }),
    };
  }
  return next;
}

export function editableCliOptions(schema?: CliHelpSchema) {
  return (schema?.options || []).filter((option) =>
    !option.positional &&
    !option.names.includes("--help") &&
    !option.names.includes("-h") &&
    option.group !== ""
  );
}

export function positionalCliOptions(schema?: CliHelpSchema) {
  return (schema?.options || []).filter((option) => option.positional && option.group !== "");
}

/** One field per positional when each takes a single value. Variadic positionals stay one box. */
export function scalarPositionalOptions(schema?: CliHelpSchema) {
  const options = positionalCliOptions(schema);
  if (!options.length || options.some((option) => option.expectedMax !== 1 || option.allowExtraArgs))
    return [];
  return options;
}

function positionalSlot(options: CliHelpOption[], option: CliHelpOption) {
  return options.findIndex((row) => row.name === option.name && optionPrimaryName(row) === optionPrimaryName(option));
}

export function getScalarPositionalValue(
  baseCommand: string,
  schemaKey: string,
  schema: CliHelpSchema,
  args: string[] | undefined,
  option: CliHelpOption,
) {
  const options = scalarPositionalOptions(schema);
  const index = positionalSlot(options, option);
  if (index < 0) return "";
  return splitArgsForSchema(baseCommand, schemaKey, schema, args).positionalArgs[index] || "";
}

export function setScalarPositionalValue(
  baseCommand: string,
  schemaKey: string,
  schema: CliHelpSchema,
  args: string[] | undefined,
  option: CliHelpOption,
  value: string,
) {
  const options = scalarPositionalOptions(schema);
  const index = positionalSlot(options, option);
  if (index < 0) return args || [];
  const split = splitArgsForSchema(baseCommand, schemaKey, schema, args);
  const values = split.positionalArgs.slice();
  while (values.length <= index) values.push("");
  values[index] = value;
  while (values.length && !values[values.length - 1].trim()) values.pop();
  return [...split.prefix, ...split.namedArgs, ...values];
}

function shouldSeedFill(option: CliHelpOption, fill: string, schema: CliHelpSchema) {
  if (option.required) return true;
  if (fill !== "${CURRENT_SELECTION}") return false;
  const readers = (schema.options || []).filter((row) => (row.default || "").trim() === fill);
  return readers.length === 1;
}

/** Put a required fill, or the selected file, into an empty argv slot. Optional writes stay as placeholders. */
export function withSchemaDefaults(
  baseCommand: string,
  schemaKey: string,
  schema: CliHelpSchema,
  args: string[] | undefined,
) {
  let next = args || [];
  for (const option of schema.options || []) {
    const fill = (option.default || "").trim();
    if (!fill || option.positional || !shouldSeedFill(option, fill, schema)) continue;
    if (getOptionValue(next, option).trim()) continue;
    next = setOptionValue(next, option, fill);
  }
  const scalars = scalarPositionalOptions(schema);
  if (!scalars.length) return next;
  const split = splitArgsForSchema(baseCommand, schemaKey, schema, next);
  const values = split.positionalArgs.slice();
  let changed = false;
  scalars.forEach((option, index) => {
    const fill = (option.default || "").trim();
    if (!fill || !shouldSeedFill(option, fill, schema) || (values[index] || "").trim()) return;
    while (values.length <= index) values.push("");
    values[index] = fill;
    changed = true;
  });
  if (!changed) return next;
  return [...split.prefix, ...split.namedArgs, ...values];
}

export function schemasFromTree(paths: Array<{ path: string; schema: CliHelpSchema }>): Record<string, CliHelpSchema> {
  return Object.fromEntries(paths.map((item) => [item.path, item.schema]));
}
