import type { ComponentProps, CSSProperties, FocusEvent, MouseEvent, ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Crosshair, FilePenLine, Settings } from "lucide-react";

import { CommandPropsEditor } from "@pm/shared/customCommands/CommandPropsEditor";
import { Select } from "@pm/shared/components/Select";
import { HoverPeekPanel } from "@pm/shared/components/HoverPeekPanel";
import { FlagDisplay } from "@pm/shared/components/FlagDisplay";
import type {
  AppCommandOption,
  CliCommandOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandItem,
} from "@pm/shared/customCommands/types";
import { schemasFromTree, type PathPickKind, type XbloxScriptInfo } from "@pm/shared/customCommands/cliArgs";
import { LlmAgentPicker, ProviderModelPicker, useLlmCatalog } from "@pm/shared/components/provider";
import type { LlmRpc, ProviderPickerMode } from "@pm/shared/components/provider";
import { ShortcutInput } from "@pm/shared/components/ShortcutInput";
import { paramsFromBlockBindings } from "@pm/shared/xblox/contextVarParams";
import { isPathKind, paramKind, pathPickModeForParam, type BlockManifestParam, type ExecFlags, type ParamKind } from "@pm/shared/xblox/manifest";
import { formatManifestValue, formatParamTooltipText } from "@pm/shared/xblox/paramHelpText";
import { xbloxGateway, xbloxQueryKeys } from "@/xblox/hostBridge";
import { VariableBuilderButton, VariableBuilderScopeContext, VariableInputField, VariableTextField } from "@pm/shared/customCommands/VariableBuilder";
import { XbloxVariablesEditor } from "@pm/shared/xblox/VariablesEditor";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { XbloxBlock } from "./BlockModel";
import { Variables } from "./Variables";
import { BlockContribToolbar } from "./xblox-property-contrib";
import { focusXbloxPropertyField } from "./focusPropertyField";

export type { XbloxBlock } from "./BlockModel";

type PropVariableFieldExtras = {
  fieldName?: string;
  label?: string;
  sourceValue?: unknown;
};

function PropVariableInput(props: Omit<ComponentProps<typeof VariableInputField>, "slashMenu">) {
  return <VariableInputField {...props} slashMenu={false} />;
}

function PropVariableText(props: Omit<ComponentProps<typeof VariableTextField>, "slashMenu">) {
  return <VariableTextField {...props} slashMenu={false} />;
}

function withCurrentSelectOption(options: { value: string; label: string }[], value: string) {
  if (!value || options.some((option) => option.value === value)) return options;
  return [{ value, label: value }, ...options];
}

function PropVariableSelect({
  value,
  options,
  onChange,
  placeholder,
  fieldName,
  label,
  sourceValue,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
} & PropVariableFieldExtras) {
  const variables = useVariableOptions();
  return (
    <div className="pm-variable-field pm-variable-field--select">
      <Select
        value={value}
        onChange={onChange}
        options={withCurrentSelectOption(options, value)}
        placeholder={placeholder}
        searchable
        creatable
      />
      <VariableBuilderButton
        value={value}
        variables={variables}
        onChange={onChange}
        fieldName={fieldName}
        label={label}
        sourceValue={sourceValue}
      />
    </div>
  );
}

function PropVariableEditableEnum({
  value,
  suggestions,
  onChange,
  fieldName,
  label,
  sourceValue,
}: {
  value: string;
  suggestions: string[];
  onChange: (value: string) => void;
} & PropVariableFieldExtras) {
  return (
    <PropVariableSelect
      value={value}
      onChange={onChange}
      options={suggestions.map((item) => ({ value: item, label: item }))}
      fieldName={fieldName}
      label={label}
      sourceValue={sourceValue}
    />
  );
}

function isVariableExpr(value: unknown): value is string {
  return typeof value === "string" && value.includes("${");
}

function PropVariableBool({
  label,
  value,
  onChange,
  fallback = false,
  fieldName,
  sourceValue,
}: {
  label: string;
  value: unknown;
  onChange: (next: boolean | string) => void;
  fallback?: boolean;
} & PropVariableFieldExtras) {
  const variables = useVariableOptions();
  const token = isVariableExpr(value) ? value : "";
  const checked = token
    ? false
    : typeof value === "boolean"
      ? value
      : value === "true"
        ? true
        : value === "false"
          ? false
          : fallback;
  const builderValue = token || (checked ? "true" : "false");

  return (
    <div className="pm-variable-field pm-variable-field--bool">
      <label className="xblox-checkbox-label">
        <input
          type="checkbox"
          checked={checked}
          ref={(el) => {
            if (el) el.indeterminate = Boolean(token);
          }}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{label}</span>
        {token ? <code className="xblox-bool-var">{token}</code> : null}
      </label>
      <VariableBuilderButton
        value={builderValue}
        variables={variables}
        onChange={(next) => {
          if (next === "true") onChange(true);
          else if (next === "false" || next === "") onChange(fallback);
          else onChange(next);
        }}
        fieldName={fieldName}
        label={label}
        sourceValue={sourceValue !== undefined ? sourceValue : token ? undefined : checked}
      />
    </div>
  );
}

type XbloxBlockPropertyEditorProps = {
  block: XbloxBlock | null;
  onPatch: (patch: Partial<Record<string, unknown>>) => void;
  nativeParams?: NativeBlockParam[];
  nativeExec?: ExecFlags;
  searchQuery?: string;
  cliCommands?: CliCommandOption[];
  appCommands?: AppCommandOption[];
  variableOptions?: CommandVariableOption[];
  options?: XbloxFieldOptions;
  focusedPropertyKey?: string | null;
  onFocusedPropertyKeyHandled?: () => void;
  /** Root scope JSON for ✦ variable builder (create scope variables). */
  scopeContextValue?: string;
  onScopeContextChange?: (context: Record<string, unknown>) => void;
};

export type XbloxPropertyPanelProps = XbloxBlockPropertyEditorProps & {
  rootScopeDraft: string;
  rootScopeError: string | null;
  onRootScopeDraftChange: (value: string) => void;
  onApplyRootScopeDraft: () => void;
  canEditRootScope: boolean;
  searchQuery?: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
};

const inputStyle: CSSProperties = {
  border: "1px solid var(--xblox-soft-border, #334155)",
  borderRadius: 6,
  background: "var(--xblox-input-bg, #020617)",
  color: "color-mix(in srgb, var(--xblox-text, #d7dee9) 78%, transparent)",
  fontSize: "0.82rem",
  fontWeight: 400,
  lineHeight: 1.25,
  padding: "4px 6px",
};

const VariableOptionsContext = createContext<CommandVariableOption[]>([]);
const useVariableOptions = () => useContext(VariableOptionsContext);

const xbloxCommandHiddenFields = [
  // Call-only surface: hide catalog-authoring fields (xblox invokes, doesn't define).
  "id", "label", "icon", "tint", "description", "tooltip", "type",
  "enabled", "visible", "toggle",
  "registerInExplorer", "registerInStartmenu", "showInLauncher",
  "showInAssistantBar", "showParameterDialog", "asLlmTool", "asVoiceCommand", "voiceCommand",
  "source", "output", "runOptions", "rawJson",
] as const;

// The property panel consumes the manifest param shape directly. The legacy
// `type` field is still tolerated by `paramKind()` for older payloads.
// Common kinds are also rendered by `@pm/shared/xblox/ManifestParamFields`
// (settings custom commands + CommandPropsEditor) until this dyn UI moves shared.
export type NativeBlockParam = BlockManifestParam;

const genericParamHidden = new Set(["enabled", "storeAs", "storeVariable", "storeResult", "continueOnError", "background"]);

// Fields that are rendered as a group by ProviderModelPicker — skip individual rendering.
const providerGroupFields = new Set(["provider", "router", "model", "voice"]);

// Fields that are rendered as a group by LlmAgentPicker — skip individual rendering.
const llmGroupFields = new Set(["preset", "router", "model"]);
const hiddenNativeGroupHeaders = new Set(["input", "options", "advanced"]);

type DynamicSchemaProperty = {
  type?: string | string[];
  title?: string;
  description?: string;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  items?: { type?: string; format?: string };
  /** Backend-resolved kind hint (image_path, prompt, color, …) — maps the
   *  field to a native widget. `list` marks string-array fields rendered as
   *  rows of paths. Annotated in block_params_mapping.cpp. */
  "x-xblox"?: { kind?: string; list?: boolean };
};

const dynamicPathKinds = new Set(["file_path", "dir_path", "audio_path", "image_path", "video_path", "output_path"]);

type DynamicProviderOptionsSchema = {
  value_field?: string;
  /** Group heading shown in the panel (e.g. "Tool arguments", "Model Options"). */
  title?: string;
  schema?: {
    type?: string;
    properties?: Record<string, DynamicSchemaProperty>;
    required?: string[];
  } | null;
  ui?: {
    order?: string[];
    groups?: Record<string, { title?: string }>;
    fields?: Record<string, { visible_when?: Record<string, unknown>; group?: string }>;
  };
};

function schemaPrimaryType(prop: DynamicSchemaProperty): string {
  const t = prop.type;
  if (typeof t === "string") return t;
  if (Array.isArray(t)) {
    const nonNull = t.find((v) => typeof v === "string" && v !== "null");
    return typeof nonNull === "string" ? nonNull : "";
  }
  if (Array.isArray(prop.enum)) return "string";
  return "";
}

function dynamicDefaultValue(prop: DynamicSchemaProperty): unknown {
  if (Object.prototype.hasOwnProperty.call(prop, "default")) return prop.default;
  const type = schemaPrimaryType(prop);
  if (type === "boolean") return false;
  if (type === "integer" || type === "number") return 0;
  const enumValues = Array.isArray(prop.enum) ? prop.enum : [];
  if (enumValues.length) return enumValues[0];
  return "";
}

function asObjectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function dynamicOptionKeys(payload: DynamicProviderOptionsSchema): string[] {
  const props = payload.schema?.properties ?? {};
  const order = Array.isArray(payload.ui?.order) ? payload.ui?.order ?? [] : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const key of order) {
    if (props[key] && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  for (const key of Object.keys(props)) {
    if (!seen.has(key)) out.push(key);
  }
  return out;
}

function dynamicFieldDependencyValue(values: Record<string, unknown>, dep: string): unknown {
  const actual = values[dep];
  // Treat unset transport as "" (auto-detect) so visible_when rules match schema defaults.
  if (actual === undefined || actual === null) return "";
  return actual;
}

function dynamicFieldVisible(payload: DynamicProviderOptionsSchema, key: string, values: Record<string, unknown>): boolean {
  const condition = payload.ui?.fields?.[key]?.visible_when;
  if (!condition || typeof condition !== "object") return true;
  return Object.entries(condition).every(([dep, expected]) => {
    const actual = dynamicFieldDependencyValue(values, dep);
    if (Array.isArray(expected)) return expected.some((v) => actual === v);
    return actual === expected;
  });
}

function dynamicPatchJsonValue(key: string, text: string, patchValue: (key: string, value: unknown) => void) {
  const trimmed = text.trim();
  if (!trimmed) {
    patchValue(key, undefined);
    return;
  }
  try {
    patchValue(key, JSON.parse(trimmed));
  } catch {
    patchValue(key, text);
  }
}

/** An LLM agent block exposes preset + router + model — render the LLM picker. */
function isLlmAgentParams(params: NativeBlockParam[]): boolean {
  const names = new Set(params.map((p) => (typeof p.name === "string" ? p.name : "")));
  return names.has("preset") && names.has("model");
}

/**
 * Detect if the param list contains a provider/router+model group and return
 * the picker mode, or null if there is no such group.
 *
 * The picker is for "inherit from settings" string ids (provider/router/model/
 * voice). It must NOT fire for blocks that merely reuse these names for a
 * different purpose — e.g. videoDetect's `model` (a YOLO .onnx file_path) and
 * `provider` (a cpu/cuda enum). So each field must be a plain, unconstrained
 * string param, not a file path, enum, or other typed kind.
 */
function isSettingsStringParam(param: NativeBlockParam | undefined): boolean {
  if (!param) return false;
  if (paramKind(param) !== "string") return false;
  return !Array.isArray(param.enum_values) || param.enum_values.length === 0;
}

function detectProviderMode(params: NativeBlockParam[]): ProviderPickerMode | null {
  if (params.some((p) => paramKind(p) === "stt_route")) return null;
  const byName = new Map(params.map((p) => [paramName(p), p] as const));
  const provider    = isSettingsStringParam(byName.get("provider"));
  const router      = isSettingsStringParam(byName.get("router"));
  const model       = isSettingsStringParam(byName.get("model"));
  const voice       = isSettingsStringParam(byName.get("voice"));
  // Image-generation blocks carry aspectRatio/imageSize; vision/recognition blocks do not.
  const hasAspectRatio = byName.has("aspectRatio");
  const hasDuration    = byName.has("duration");
  const hasResolution  = byName.has("resolution");
  const hasQuestion    = byName.has("question");
  const inputParam     = byName.get("input");
  const inputKind      = inputParam ? paramKind(inputParam) : null;
  const hasImageInput  = inputKind === "image_path";
  const hasAudioInput  = inputKind === "audio_path";
  const hasVisionPrompt = byName.has("prompt")
    && paramKind(byName.get("prompt")!) === "prompt";

  if (provider && model && voice) return "tts";
  if (provider && model && hasDuration && hasResolution) return "video";
  if (provider && model && hasAspectRatio) return "image";
  if (provider && model && (hasQuestion || (hasImageInput && hasVisionPrompt))) return "vision";
  if (provider && model && hasAudioInput) return "stt";
  if (provider && model) return "stt";
  if (router && model) return "router";
  return null;
}

function unsetWhenDefault<T>(value: T, defaultValue: T): T | undefined {
  return Object.is(value, defaultValue) ? undefined : value;
}

/** Stored field text only — never the manifest default. Using `?? default` as
 *  the controlled input value snaps short defaults like fsNew `ext`/"txt"
 *  back as soon as the box is cleared while typing. */
function storedParamText(record: Record<string, unknown>, name: string): string {
  const value = record[name];
  return value == null ? "" : String(value);
}

function stringParamPlaceholder(param: NativeBlockParam, fallback?: string): string | undefined {
  if (typeof param.ui?.placeholder === "string" && param.ui.placeholder)
    return param.ui.placeholder;
  if (typeof param.default === "string" && param.default)
    return param.default;
  return fallback;
}

function blockRecord(block: XbloxBlock): Record<string, unknown> {
  return block as unknown as Record<string, unknown>;
}

function blockIdFromBlock(block: XbloxBlock): string | undefined {
  const id = blockRecord(block).id;
  return typeof id === "string" && id.trim() ? id.trim() : undefined;
}

function paramName(param: NativeBlockParam): string {
  return typeof param.name === "string" ? param.name : "";
}

import { formatParamLabel, resolveParamLabel } from "@pm/shared/xblox/paramLabel";

function jsonText(value: unknown) {
  if (value == null) return "";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

const TOOLTIP_MAX_HEIGHT = 280;

type TooltipState = { text: string; left: number; top: number; placement: "top" | "bottom" } | null;

function positionTooltip(target: HTMLElement, text: string): TooltipState {
  const rect = target.getBoundingClientRect();
  const width = 280;
  const margin = 10;
  const left = Math.max(margin, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - margin));
  const bottomTop = rect.bottom + 8;
  const useTop = bottomTop + TOOLTIP_MAX_HEIGHT > window.innerHeight && rect.top > TOOLTIP_MAX_HEIGHT;
  return {
    text,
    left,
    top: useTop ? Math.max(margin, rect.top - 8) : Math.max(margin, Math.min(bottomTop, window.innerHeight - TOOLTIP_MAX_HEIGHT - margin)),
    placement: useTop ? "top" : "bottom",
  };
}

function ParamTooltip({ tooltip }: { tooltip: TooltipState }) {
  if (!tooltip) return null;
  return createPortal(
    <div
      className={`xblox-param-tooltip xblox-param-tooltip--${tooltip.placement}`}
      style={{ left: tooltip.left, top: tooltip.top }}
    >
      {tooltip.text}
    </div>,
    document.body,
  );
}

function nativeParamGroupLabel(group: unknown): string {
  if (typeof group !== "string") return "";
  const trimmed = group.trim();
  if (!trimmed || hiddenNativeGroupHeaders.has(trimmed)) return "";
  return trimmed
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function nativeParamGroupId(group: unknown): string {
  if (typeof group !== "string") return "params";
  const trimmed = group.trim();
  return trimmed && !hiddenNativeGroupHeaders.has(trimmed) ? trimmed : "params";
}

function patchJsonValue(name: string, text: string, onPatch: (patch: Partial<Record<string, unknown>>) => void) {
  const trimmed = text.trim();
  if (!trimmed) {
    onPatch({ [name]: undefined });
    return;
  }
  try {
    onPatch({ [name]: JSON.parse(trimmed) });
  } catch {
    onPatch({ [name]: text });
  }
}

function decimalPlaces(text: string): number {
  const trimmed = text.trim();
  if (/[.,]$/.test(trimmed)) return 1;
  const match = trimmed.match(/[.,](\d+)/);
  return match ? match[1].length : 0;
}

type VideoInputPickerOptions = {
  keepHwnd: boolean;
  keepTitle: boolean;
};

type DeviceOption = { value: string; label: string };
type SelectOption = { value?: string; label?: string; is_default?: boolean; name?: string; default?: unknown; type?: string };
type HostDeviceInfo = { name?: string; id?: string; is_default?: boolean };

export type XbloxFieldOptions = {
  optionsByPath?: Record<string, SelectOption[]>;
};

const defaultVideoInputPickerOptions: VideoInputPickerOptions = {
  keepHwnd: true,
  keepTitle: true,
};

async function loadSelectOptions(path: string): Promise<SelectOption[]> {
  const result = await xbloxGateway.getUiOptions(path);
  if (!result.ok) throw new Error(result.error || `Failed to load options for ${path}`);
  return Array.isArray(result.data?.options) ? result.data.options as SelectOption[] : [];
}

async function pickCommandPath(kind: PathPickKind): Promise<string | undefined> {
  const result = await xbloxGateway.pickPath({
    mode: kind,
    title: kind === "folder" ? "Select folder" : "Select file",
  });
  const path = result.data?.path;
  return path ? path : undefined;
}

async function loadXbloxScriptInfo(path: string): Promise<XbloxScriptInfo> {
  const options = await loadSelectOptions(`xblox.scriptContext.${path}`);
  return {
    path,
    variables: options.map((option) => {
      const name = typeof option.name === "string" && option.name
        ? option.name
        : typeof option.value === "string" ? option.value : "";
      const param = option && typeof option === "object" && "param" in option
        ? (option as { param?: XbloxScriptInfo["variables"][number]["param"] }).param
        : undefined;
      return {
        name,
        type: typeof option.type === "string" ? option.type : undefined,
        value: option.default,
        text: typeof option.default === "string" ? option.default : undefined,
        public: typeof (option as { public?: unknown }).public === "boolean"
          ? (option as { public: boolean }).public
          : undefined,
        param,
      };
    }).filter((variable) => variable.name),
  };
}

async function loadCliSchemaTree(commandId: string): Promise<Record<string, CliHelpSchema>> {
  const result = await xbloxGateway.call<{ paths?: Array<{ path: string; schema: CliHelpSchema }> }>({
    method: "settingsCliCommandSchemaTreeGet",
    command: commandId,
  });
  if (!result.ok)
    throw new Error(result.error || `Failed to load CLI schema for ${commandId}`);
  return schemasFromTree(Array.isArray(result.data?.paths) ? result.data.paths : []);
}

function dynamicOptionsPath(template: unknown, record: Record<string, unknown>): string {
  if (typeof template !== "string" || !template) return "";
  return template.replace(/\{(\w+)\}/g, (_match: string, field: string) => String(record[field] ?? ""));
}

function isPlainObjectValue(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function scriptContextDefaults(options: SelectOption[] | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const option of options || []) {
    const name = typeof option.name === "string" && option.name ? option.name : typeof option.value === "string" ? option.value : "";
    if (!name) continue;
    out[name] = option.default ?? "";
  }
  return out;
}

function splitScreenSpec(spec: string): string[] {
  if (!spec.startsWith("screen:")) return [];
  return spec.slice("screen:".length).split(":");
}

function rewriteScreenSpec(spec: string, options: VideoInputPickerOptions): string {
  const parts = splitScreenSpec(spec);
  if (!parts.length) return spec;
  const monitor = parts[0] || "0";
  const keptTags = parts.slice(1).filter((tag) => {
    if (!options.keepHwnd && tag.startsWith("hwnd=")) return false;
    if (!options.keepTitle && (tag.startsWith("wintitle=") || tag.startsWith("title="))) return false;
    return tag.length > 0;
  });
  const hasWindowAnchor = keptTags.some(
    (tag) => tag.startsWith("hwnd=") || tag.startsWith("wintitle=") || tag.startsWith("title="),
  );
  const tags = hasWindowAnchor ? keptTags : keptTags.filter((tag) => !tag.startsWith("rrect="));
  return ["screen", monitor, ...tags].join(":");
}

function hasScreenAnchor(spec: string, kind: "hwnd" | "title"): boolean {
  const parts = splitScreenSpec(spec);
  if (!parts.length) return false;
  return parts.slice(1).some((tag) =>
    kind === "hwnd"
      ? tag.startsWith("hwnd=")
      : tag.startsWith("wintitle=") || tag.startsWith("title="),
  );
}

function applyVideoInputPickerOptions(value: string, options: VideoInputPickerOptions): string {
  return value.startsWith("screen:") ? rewriteScreenSpec(value, options) : value;
}

function selectOptionsForParam(
  param: NativeBlockParam,
  record?: Record<string, unknown>,
): { path: string; emptyLabel: string } | null {
  if (param.ui?.control !== "select") return null;
  const emptyLabel =
    typeof param.ui.empty_label === "string" && param.ui.empty_label ? param.ui.empty_label : "(default)";

  // Prefer options_path_template (dynamic, resolved against current record values).
  const template = typeof param.ui.options_path_template === "string" ? param.ui.options_path_template : "";
  if (template && record) {
    const resolved = dynamicOptionsPath(template, record);
    if (resolved) return { path: resolved, emptyLabel };
    // Template unresolved (e.g. {server} is empty) — show select in disabled/empty state.
    return { path: "", emptyLabel };
  }

  // Fallback to static options_path.
  const path = typeof param.ui.options_path === "string" ? param.ui.options_path : "";
  if (!path) return null;
  return { path, emptyLabel };
}

function mapSelectOptions(options: SelectOption[] | undefined): DeviceOption[] {
  if (!Array.isArray(options)) return [];
  return options
    .map((option) => {
      const value = typeof option.value === "string" ? option.value : "";
      const label = typeof option.label === "string" ? option.label : value;
      return value ? { value, label: `${label}${option.is_default && !label.includes("(default)") ? " (default)" : ""}` } : null;
    })
    .filter((item): item is DeviceOption => item != null);
}

function mapDeviceOptions(devices: HostDeviceInfo[] | undefined): DeviceOption[] {
  if (!Array.isArray(devices)) return [];
  return devices
    .map((device) => {
      const name = typeof device.name === "string" ? device.name : "";
      const id = typeof device.id === "string" ? device.id : "";
      const label = name || id;
      return label ? { value: name || id, label: `${label}${device.is_default ? " (default)" : ""}` } : null;
    })
    .filter((item): item is DeviceOption => item != null);
}

function withCurrentDeviceOption(options: DeviceOption[], current: string): DeviceOption[] {
  if (!current || options.some((option) => option.value === current)) return options;
  return [{ value: current, label: `${current} (current)` }, ...options];
}

function formatSteppedNumber(value: number, places: number): string {
  if (places <= 0) return String(Math.trunc(value));
  return value.toFixed(places).replace(/\.?0+$/, "");
}

function NumericParamInput({
  kind,
  value,
  param,
  onCommit,
  fieldName,
  label,
}: {
  kind: ParamKind;
  value: unknown;
  param: NativeBlockParam;
  onCommit: (value: number | string | undefined) => void;
  fieldName?: string;
  label?: string;
}) {
  const [draft, setDraft] = useState(typeof value === "number" || typeof value === "string" ? String(value) : "");
  const variableOptions = useVariableOptions();

  useEffect(() => {
    setDraft(typeof value === "number" || typeof value === "string" ? String(value) : "");
  }, [value]);

  const commit = useCallback(() => {
    const trimmed = draft.trim();
    if (!trimmed) {
      onCommit(undefined);
      return;
    }
    if (trimmed.includes("${")) {
      onCommit(trimmed);
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(typeof value === "number" || typeof value === "string" ? String(value) : "");
      return;
    }

    onCommit(kind === "float" ? parsed : Math.trunc(parsed));
  }, [draft, kind, onCommit, value]);

  const stepByKeyboard = useCallback(
    (direction: 1 | -1, large: boolean) => {
      const trimmed = draft.trim();
      if (trimmed.includes("${")) return;
      const current = Number(trimmed || (typeof value === "number" ? value : 0));
      const base = Number.isFinite(current) ? current : 0;
      const places = kind === "float" ? Math.max(decimalPlaces(trimmed), 0) : 0;
      const unit = kind === "float" ? 10 ** -places : 1;
      const step = unit * (large ? 10 : 1);
      const min = typeof param.min === "number" ? param.min : -Infinity;
      const max = typeof param.max === "number" ? param.max : Infinity;
      const stepped = Math.max(min, Math.min(max, base + direction * step));
      const next = kind === "float" ? Number(stepped.toFixed(Math.max(places, 6))) : Math.trunc(stepped);
      setDraft(kind === "float" ? formatSteppedNumber(next, places) : String(next));
      onCommit(next);
    },
    [draft, kind, onCommit, param.max, param.min, value],
  );

  return (
    <div className="pm-variable-field">
      <input
        type="text"
        inputMode={kind === "float" ? "decimal" : "numeric"}
        value={draft}
        placeholder={kind === "duration_ms" ? "ms" : undefined}
        aria-valuemin={typeof param.min === "number" ? param.min : undefined}
        aria-valuemax={typeof param.max === "number" ? param.max : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            stepByKeyboard(event.key === "ArrowUp" ? 1 : -1, event.shiftKey);
            return;
          }
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(typeof value === "number" || typeof value === "string" ? String(value) : "");
            event.currentTarget.blur();
          }
        }}
        style={inputStyle}
      />
      <VariableBuilderButton
        value={draft}
        variables={variableOptions}
        onChange={(next) => {
          setDraft(next);
          onCommit(next || undefined);
        }}
        fieldName={fieldName}
        label={label}
        sourceValue={value}
      />
    </div>
  );
}

const VIDEO_SCREEN_SOURCES_PATH = "video.sources.screens";

const VIDEO_INPUT_FORMAT_HINT =
  "Empty → default camera · device name · screen:N · screen:N:wintitle=GLOB · screen:N:hwnd=ID · image/video file path";

function VideoInputPickerControl({
  label,
  value,
  videoDevices,
  showCamera = true,
  showScreen = true,
  bootstrap,
  tooltipProps,
  onChange,
  fieldName,
  sourceValue,
}: {
  label: ReactNode;
  value: string;
  videoDevices: Array<{ value: string; label: string }>;
  showCamera?: boolean;
  /** When false, hide screen/window picker (camera-only fields like PiP). */
  showScreen?: boolean;
  bootstrap?: XbloxFieldOptions;
  tooltipProps?: Record<string, unknown>;
  onChange: (value: string | undefined) => void;
  fieldName?: string;
  sourceValue?: unknown;
}) {
  const variableOptions = useVariableOptions();
  const queryClient = useQueryClient();
  const bootstrapScreenOptions = bootstrap?.optionsByPath?.[VIDEO_SCREEN_SOURCES_PATH];
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [options, setOptions] = useState<VideoInputPickerOptions>(defaultVideoInputPickerOptions);
  const cameraValues = useMemo(() => new Set(videoDevices.map((device) => device.value)), [videoDevices]);
  const selectedCamera = cameraValues.has(value) ? value : "";
  const cameraSelectValue = selectedCamera;
  const canRewrite = value.startsWith("screen:");
  const hasHwnd = hasScreenAnchor(value, "hwnd");
  const hasTitle = hasScreenAnchor(value, "title");

  useEffect(() => {
    if (Array.isArray(bootstrapScreenOptions))
      queryClient.setQueryData(xbloxQueryKeys.uiOptions(VIDEO_SCREEN_SOURCES_PATH), bootstrapScreenOptions);
  }, [bootstrapScreenOptions, queryClient]);

  const screenQuery = useQuery({
    queryKey: xbloxQueryKeys.uiOptions(VIDEO_SCREEN_SOURCES_PATH),
    queryFn: () => loadSelectOptions(VIDEO_SCREEN_SOURCES_PATH),
    initialData: bootstrapScreenOptions,
    staleTime: 30_000,
  });
  const screenSources = useMemo(
    () => mapSelectOptions(screenQuery.data),
    [screenQuery.data],
  );
  const screenValues = useMemo(() => new Set(screenSources.map((item) => item.value)), [screenSources]);
  const selectedScreen = screenValues.has(value) ? value : "";
  const screenSelectValue = selectedScreen;

  const pick = useCallback(async () => {
    const result = await xbloxGateway.pickVideoInput();
    const input = result.ok && typeof result.data?.input === "string" ? result.data.input : "";
    if (input) onChange(applyVideoInputPickerOptions(input, options) || undefined);
  }, [onChange, options]);

  const applyToCurrent = useCallback(() => {
    if (!canRewrite) return;
    onChange(applyVideoInputPickerOptions(value, options) || undefined);
  }, [canRewrite, onChange, options, value]);

  const toggleOption = (key: keyof VideoInputPickerOptions) => {
    setOptions((current) => ({ ...current, [key]: !current[key] }));
  };

  const sourceLabel = typeof label === "string" ? label : fieldName;
  const cameraLabel = "Camera";
  const screenLabel = "Screen";

  if (showCamera && !showScreen) {
    return (
      <label className="xblox-param-field" {...(tooltipProps ?? {})}>
        {label}
        <PropVariableSelect
          value={cameraSelectValue}
          onChange={(next) => onChange(next || undefined)}
          options={[
            { value: "", label: "Default camera" },
            ...withCurrentDeviceOption(videoDevices, value),
          ]}
          fieldName={fieldName}
          label={sourceLabel || cameraLabel}
          sourceValue={selectedCamera}
        />
      </label>
    );
  }

  return (
    <div className="xblox-video-input-picker">
      {showCamera ? (
        <label className="xblox-param-field xblox-video-input-picker__field">
          <span>{cameraLabel}</span>
          <Select
            value={cameraSelectValue}
            onChange={(next) => onChange(next || undefined)}
            options={[
              { value: "", label: "Default camera" },
              ...withCurrentDeviceOption(videoDevices, value),
            ]}
          />
        </label>
      ) : null}
      {showScreen ? (
      <label className="xblox-param-field xblox-video-input-picker__field">
        <span>{screenLabel}</span>
          <Select
          value={screenSelectValue}
          onChange={(next) => onChange(next || undefined)}
          options={[
            { value: "", label: screenQuery.isLoading ? "Loading screens…" : "Custom spec…" },
            ...withCurrentDeviceOption(screenSources, value.startsWith("screen:") || isVariableExpr(value) ? value : ""),
          ]}
        />
      </label>
      ) : null}
      <label className="xblox-param-field xblox-video-input-picker__field" {...(tooltipProps ?? {})}>
        <span>{label}</span>
        <div className="xblox-video-input-picker__source">
          <div className="xblox-video-input-picker__spec">
            <PropVariableInput
              value={value}
              variables={variableOptions}
              onChange={(next) => onChange(next || undefined)}
              inputStyle={{ ...inputStyle, flex: "1", minWidth: 0 }}
              placeholder="camera name, screen:N, screen:0:wintitle=*, file path…"
              fieldName={fieldName}
              label={sourceLabel}
              sourceValue={sourceValue ?? value}
            />
            {showScreen ? (
            <div className="xblox-video-input-picker__actions">
              <button
                type="button"
                title="Pick screen or window interactively"
                onClick={() => void pick()}
                style={{ ...inputStyle, padding: "0 0.4rem", cursor: "pointer", display: "grid", placeItems: "center" }}
              >
                <Crosshair size={14} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                title="Picker options (HWND / title anchors)"
                onClick={() => setSettingsOpen((open) => !open)}
                style={{ ...inputStyle, padding: "0 0.4rem", cursor: "pointer", display: "grid", placeItems: "center" }}
              >
                <Settings size={14} strokeWidth={1.8} />
              </button>
            </div>
            ) : null}
          </div>
          {showScreen ? <div className="xblox-video-input-picker__hint">{VIDEO_INPUT_FORMAT_HINT}</div> : null}
          {showScreen && settingsOpen ? (
            <div className="xblox-video-input-picker__settings">
              <div className="xblox-video-input-picker__settings-title">Picker options</div>
              <label className="xblox-video-input-picker__settings-check">
                <input type="checkbox" checked={options.keepHwnd} onChange={() => toggleOption("keepHwnd")} />
                Keep HWND anchor
              </label>
              <label className="xblox-video-input-picker__settings-check">
                <input type="checkbox" checked={options.keepTitle} onChange={() => toggleOption("keepTitle")} />
                Keep title fallback
              </label>
              <button
                type="button"
                disabled={!canRewrite}
                onClick={applyToCurrent}
                title={canRewrite ? "Apply options to current screen spec" : "Current input is not a screen/window spec"}
                style={{ ...inputStyle, width: "100%", cursor: canRewrite ? "pointer" : "default", opacity: canRewrite ? 1 : 0.55 }}
              >
                Apply to current
              </button>
              {canRewrite ? (
                <div className="xblox-video-input-picker__settings-meta">
                  Current: {hasHwnd ? "HWND" : "no HWND"}, {hasTitle ? "title fallback" : "no title"}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </label>
    </div>
  );
}

function ParamSelectOptionsControl({
  value,
  options,
  emptyLabel,
  onChange,
  fieldName,
  label,
  sourceValue,
}: {
  value: string;
  options: DeviceOption[];
  emptyLabel: string;
  onChange: (value: string | undefined) => void;
} & PropVariableFieldExtras) {
  return (
    <PropVariableSelect
      value={value}
      onChange={(next) => onChange(next || undefined)}
      options={[
        { value: "", label: emptyLabel },
        ...withCurrentDeviceOption(options, value),
      ]}
      fieldName={fieldName}
      label={label}
      sourceValue={sourceValue ?? value}
    />
  );
}

function ParamOptionsSelect({
  value,
  source,
  bootstrap,
  onChange,
  fieldName,
  label,
  sourceValue,
}: {
  value: string;
  source: { path: string; emptyLabel: string };
  bootstrap?: XbloxFieldOptions;
  onChange: (value: string | undefined) => void;
} & PropVariableFieldExtras) {
  const queryClient = useQueryClient();
  const bootstrapOptions = bootstrap?.optionsByPath?.[source.path];

  useEffect(() => {
    if (Array.isArray(bootstrapOptions))
      queryClient.setQueryData(xbloxQueryKeys.uiOptions(source.path), bootstrapOptions);
  }, [bootstrapOptions, queryClient, source.path]);

  const query = useQuery({
    queryKey: xbloxQueryKeys.uiOptions(source.path),
    queryFn: () => loadSelectOptions(source.path),
    initialData: bootstrapOptions,
    staleTime: 30_000,
  });

  return (
    <ParamSelectOptionsControl
      value={value}
      emptyLabel={source.emptyLabel}
      options={mapSelectOptions(query.data)}
      onChange={onChange}
      fieldName={fieldName}
      label={label}
      sourceValue={sourceValue ?? value}
    />
  );
}

// Resolves the LLM catalog (presets + live router models) via the host RPC and
// renders preset/router/model dropdowns. Only mounted for LLM agent blocks so
// the preset/model fetches stay scoped to where they're needed.
function LlmAgentParamGroup({
  record,
  onPatch,
}: {
  record: Record<string, unknown>;
  onPatch: (patch: Partial<Record<string, unknown>>) => void;
}) {
  const llmRpc = useMemo<LlmRpc>(
    () => async (method, payload) => {
      const res = await xbloxGateway.call({ method, ...(payload ?? {}) });
      if (!res.ok) throw new Error(res.error || `${method} failed`);
      return res.data;
    },
    [],
  );
  const { presets, routerModels, ensureRouterModels } = useLlmCatalog(llmRpc);
  const variables = useVariableOptions();

  const preset = String(record.preset ?? "");
  const router = String(record.router ?? "");
  const model = String(record.model ?? "");

  // When no explicit router override is set, fall back to the chosen preset's
  // router so the model typeahead still shows a meaningful list.
  const presetRouter = useMemo(
    () => presets.find((p) => p.name === preset)?.router ?? "",
    [presets, preset],
  );
  const effectiveRouter = router || presetRouter;

  useEffect(() => {
    if (effectiveRouter) ensureRouterModels(effectiveRouter);
  }, [effectiveRouter, ensureRouterModels]);

  const modelOptions = effectiveRouter ? routerModels[effectiveRouter] ?? [] : [];

  return (
    <div className="xblox-prop-wide" title="LLM preset / router / model">
      <span style={{ fontSize: "0.82rem", color: "var(--xblox-muted)", display: "block", marginBottom: "0.3rem" }}>
        Preset / Router / Model
      </span>
      <LlmAgentPicker
        preset={preset}
        router={router}
        model={model}
        presets={presets}
        modelOptions={modelOptions}
        variables={variables}
        onPresetChange={(v) => onPatch({ preset: v || undefined })}
        onRouterChange={(v) => onPatch({ router: v || undefined })}
        onModelChange={(v) => onPatch({ model: v || undefined })}
        style={{ display: "flex", flexDirection: "column", gap: "4px" }}
      />
    </div>
  );
}

function dynamicPropTooltip(prop: DynamicSchemaProperty, current: unknown): string | undefined {
  const lines: string[] = [];
  const description = typeof prop.description === "string" ? prop.description.trim() : "";
  if (description) lines.push(description);

  const xKind = prop["x-xblox"]?.kind;
  const type = schemaPrimaryType(prop);
  const typeLine = typeof xKind === "string" && xKind ? `type: ${xKind}` : type ? `type: ${type}` : "";
  if (typeLine) lines.push(typeLine);

  const dflt = formatManifestValue(Object.prototype.hasOwnProperty.call(prop, "default") ? prop.default : dynamicDefaultValue(prop));
  if (dflt !== null) lines.push(`default: ${dflt}`);

  const currentStr = formatManifestValue(current);
  if (currentStr !== null) lines.push(`current: ${currentStr}`);

  if (Array.isArray(prop.enum) && prop.enum.length > 0) {
    lines.push(`values: ${prop.enum.map(String).join(", ")}`);
  }

  if (prop.minimum !== undefined && prop.maximum !== undefined) {
    lines.push(`range: ${prop.minimum}–${prop.maximum}`);
  } else if (prop.minimum !== undefined) {
    lines.push(`min: ${prop.minimum}`);
  } else if (prop.maximum !== undefined) {
    lines.push(`max: ${prop.maximum}`);
  }

  const text = lines.join("\n\n").trim();
  return text || undefined;
}

function DynamicProviderOptionsGroup({
  payload,
  record,
  onPatch,
  fieldTooltipProps,
}: {
  payload: DynamicProviderOptionsSchema;
  record: Record<string, unknown>;
  onPatch: (patch: Partial<Record<string, unknown>>) => void;
  fieldTooltipProps?: (tooltip: string | undefined) => Record<string, unknown>;
}) {
  const variableOptions = useVariableOptions();
  const valueField = payload.value_field || "providerOptions";
  const rawValues = asObjectRecord(record[valueField]);
  const keys = dynamicOptionKeys(payload);
  if (!keys.length || !payload.schema?.properties) return null;

  const patchValue = (key: string, value: unknown) => {
    onPatch({ [valueField]: { ...rawValues, [key]: value } });
  };

  const groupTitle = typeof payload.title === "string" && payload.title ? payload.title : "Model Options";
  return (
    <PropGroup id={`native.${String(record.kind ?? "block")}.${valueField}`} title={groupTitle} defaultOpen={true}>
      {keys.map((key) => {
        const prop = payload.schema?.properties?.[key] ?? {};
        const currentValues = Object.fromEntries(
          keys.map((k) => {
            const propDef = payload.schema?.properties?.[k] ?? {};
            const fallback = dynamicDefaultValue(propDef);
            const raw = rawValues[k];
            return [k, raw === undefined || raw === null ? fallback : raw];
          }),
        );
        if (!dynamicFieldVisible(payload, key, currentValues)) return null;
        const type = schemaPrimaryType(prop);
        const label = prop.title || formatParamLabel(key);
        const tooltip = dynamicPropTooltip(prop, rawValues[key]);
        const tip = fieldTooltipProps?.(tooltip) ?? (tooltip ? { title: tooltip } : {});
        const current = rawValues[key] ?? dynamicDefaultValue(prop);
        const enumValues = Array.isArray(prop.enum) ? prop.enum.map(String) : [];
        const xKind = prop["x-xblox"]?.kind ?? "";
        const xList = prop["x-xblox"]?.list === true;
        const dynFieldExtras: PropVariableFieldExtras = { fieldName: key, sourceValue: current };

        if (xKind === "args_list") {
          const items: string[] = Array.isArray(current) ? (current as unknown[]).map(String) : [];
          const patchItems = (next: string[]) => patchValue(key, next.filter((s) => s !== ""));
          return (
            <div key={key} className="xblox-param-field xblox-prop-wide" {...tip}>
              <span style={{ fontSize: "0.82rem", color: "var(--xblox-muted)", display: "block", marginBottom: "0.3rem" }}>
                {label}
              </span>
              {items.map((item, idx) => (
                <div key={idx} style={{ display: "flex", gap: "0.3rem", marginBottom: "0.25rem" }}>
                  <PropVariableInput
                    value={item}
                    variables={variableOptions}
                    onChange={(next) => {
                      const next2 = [...items];
                      next2[idx] = next;
                      patchItems(next2);
                    }}
                    inputStyle={{ ...inputStyle, flex: "1" }}
                    fieldName={key}
                    sourceValue={item}
                  />
                  <button
                    type="button"
                    title="Remove"
                    onClick={() => patchItems(items.filter((_, i) => i !== idx))}
                    style={{ ...inputStyle, padding: "0 0.4rem", cursor: "pointer", flex: "0 0 auto" }}
                  >✕</button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => patchValue(key, [...items, ""])}
                style={{ ...inputStyle, width: "100%", cursor: "pointer", opacity: 0.7 }}
              >+ Add argument</button>
            </div>
          );
        }

        if (xKind === "json_value") {
          return (
            <label key={key} className="xblox-param-field xblox-prop-wide" {...tip}>
              {label}
              <textarea
                value={jsonText(current)}
                onChange={(event) => dynamicPatchJsonValue(key, event.target.value, patchValue)}
                rows={4}
                style={inputStyle}
              />
            </label>
          );
        }

        if (dynamicPathKinds.has(xKind) && xList) {
          // Rows of paths — same UX as the native references param.
          const items: string[] = Array.isArray(current) ? (current as unknown[]).map(String) : [];
          const patchItems = (next: string[]) => patchValue(key, next.filter((s) => s !== ""));
          return (
            <div key={key} className="xblox-param-field xblox-prop-wide" {...tip}>
              <span style={{ fontSize: "0.82rem", color: "var(--xblox-muted)", display: "block", marginBottom: "0.3rem" }}>
                {label}
              </span>
              {items.map((item, idx) => (
                <div key={idx} style={{ display: "flex", gap: "0.3rem", marginBottom: "0.25rem" }}>
                  <PropVariableInput
                    value={item}
                    variables={variableOptions}
                    onChange={(next) => {
                      const next2 = [...items];
                      next2[idx] = next;
                      patchItems(next2);
                    }}
                    inputStyle={{ ...inputStyle, flex: "1" }}
                    fieldName={key}
                    sourceValue={item}
                  />
                  <button
                    type="button"
                    title="Pick file"
                    onClick={() => {
                      void xbloxGateway.pickPath({ mode: "file", title: "Select file" }).then((result) => {
                        if (result.ok && result.data?.path) {
                          const next2 = [...items];
                          next2[idx] = result.data.path;
                          patchItems(next2);
                        }
                      });
                    }}
                    style={{ ...inputStyle, padding: "0 0.4rem", cursor: "pointer", flex: "0 0 auto" }}
                  >…</button>
                  <button
                    type="button"
                    title="Remove"
                    onClick={() => patchItems(items.filter((_, i) => i !== idx))}
                    style={{ ...inputStyle, padding: "0 0.4rem", cursor: "pointer", flex: "0 0 auto" }}
                  >✕</button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => patchValue(key, [...items, ""])}
                style={{ ...inputStyle, width: "100%", cursor: "pointer", opacity: 0.7 }}
              >+ Add item</button>
            </div>
          );
        }

        if (dynamicPathKinds.has(xKind)) {
          return (
            <label key={key} className="xblox-param-field" {...tip}>
              {label}
              <div style={{ display: "flex", gap: "0.3rem" }}>
                <PropVariableInput
                  value={current == null ? "" : String(current)}
                  variables={variableOptions}
                  onChange={(next) => patchValue(key, next || undefined)}
                  inputStyle={{ ...inputStyle, flex: "1" }}
                  {...dynFieldExtras}
                />
                <button
                  type="button"
                  title="Pick a path"
                  onClick={() => {
                    const pickMode = pathPickModeForParam(xKind);
                    void xbloxGateway.pickPath({
                      mode: pickMode,
                      title: pickMode === "folder" ? "Select folder" : pickMode === "save" ? "Save as" : "Select file",
                      suggestedPath: pickMode === "save" && typeof current === "string" ? current : undefined,
                    }).then((result) => {
                      if (result.ok && result.data?.path) patchValue(key, result.data.path);
                    });
                  }}
                  style={{ ...inputStyle, padding: "0 0.5rem", cursor: "pointer", flex: "0 0 auto" }}
                >…</button>
              </div>
            </label>
          );
        }

        if (xKind === "prompt") {
          return (
            <label key={key} className="xblox-param-field xblox-prop-wide" {...tip}>
              {label}
              <PropVariableText
                value={current == null ? "" : String(current)}
                variables={variableOptions}
                onChange={(next) => patchValue(key, next || undefined)}
                rows={3}
                inputStyle={inputStyle}
                {...dynFieldExtras}
              />
            </label>
          );
        }

        if (xKind === "color") {
          const colorValue = typeof current === "string" && current ? current : "#ffffff";
          return (
            <label key={key} className="xblox-param-field" {...tip}>
              {label}
              <div style={{ display: "flex", gap: "0.3rem", alignItems: "center" }}>
                <input
                  type="color"
                  value={colorValue}
                  onChange={(event) => patchValue(key, event.target.value)}
                  style={{ flex: "0 0 auto", padding: 0, width: "2rem", height: "1.6rem", cursor: "pointer" }}
                />
                <PropVariableInput
                  value={current == null ? "" : String(current)}
                  variables={variableOptions}
                  onChange={(next) => patchValue(key, next || undefined)}
                  inputStyle={{ ...inputStyle, flex: "1" }}
                  {...dynFieldExtras}
                />
              </div>
            </label>
          );
        }

        if (type === "boolean") {
          return (
            <div key={key} className="xblox-param-field" {...tip}>
              <PropVariableBool
                label={label}
                value={current}
                onChange={(next) => patchValue(key, next)}
                {...dynFieldExtras}
              />
            </div>
          );
        }

        if (enumValues.length) {
          // editable_select — combobox that accepts free text + presets from enum_values
          if (prop["x-xblox"]?.kind === "editable_select" || (prop as Record<string, unknown>)["ui_control"] === "editable_select") {
            return (
              <label key={key} className="xblox-param-field" {...tip}>
                {label}
                <PropVariableEditableEnum
                  value={current == null ? "" : String(current)}
                  suggestions={enumValues.map(String)}
                  onChange={(next) => patchValue(key, next)}
                  {...dynFieldExtras}
                />
              </label>
            );
          }
          return (
            <label key={key} className="xblox-param-field" {...tip}>
              {label}
              <PropVariableSelect
                value={current == null ? "" : String(current)}
                onChange={(next) => patchValue(key, next)}
                options={enumValues.map((opt) => ({ value: opt, label: opt }))}
                {...dynFieldExtras}
              />
            </label>
          );
        }

        if (type === "integer" || type === "number") {
          return (
            <label key={key} className="xblox-param-field" {...tip}>
              {label}
              <input
                type="number"
                value={current == null ? "" : String(current)}
                min={prop.minimum}
                max={prop.maximum}
                step={type === "integer" ? 1 : "any"}
                onChange={(event) => {
                  const text = event.target.value;
                  patchValue(key, text === "" ? undefined : type === "integer" ? Number.parseInt(text, 10) : Number.parseFloat(text));
                }}
                style={inputStyle}
              />
            </label>
          );
        }

        return (
          <label key={key} className="xblox-param-field" {...tip}>
            {label}
            <PropVariableInput
              value={current == null ? "" : String(current)}
              variables={variableOptions}
              onChange={(next) => patchValue(key, next || undefined)}
              inputStyle={inputStyle}
              {...dynFieldExtras}
            />
          </label>
        );
      })}
    </PropGroup>
  );
}

function GenericNativeParamEditor({
  block,
  params,
  onPatch,
  searchQuery,
  cliCommands,
  appCommands,
  options,
}: {
  block: XbloxBlock;
  params?: NativeBlockParam[];
  onPatch: (patch: Partial<Record<string, unknown>>) => void;
  searchQuery?: string;
  cliCommands?: CliCommandOption[];
  appCommands?: AppCommandOption[];
  options?: XbloxFieldOptions;
}) {
  const record = blockRecord(block);
  const variableOptions = useVariableOptions();
  const allParams = params ?? [];
  const isLlmAgent = isLlmAgentParams(allParams);
  const dynamicParam = allParams.find((param) => param.dynamic_schema?.kind === "provider_options");
  const mcpServerConfigParam = allParams.find((param) => param.dynamic_schema?.kind === "mcp_server_config");
  // The LLM picker owns preset/router/model; the generic provider picker is
  // only used for non-LLM provider/model groups (STT/TTS/router-only blocks).
  const pickerMode = isLlmAgent ? null : detectProviderMode(allParams);
  const hasSttRoute = allParams.some((param) => paramKind(param) === "stt_route");
  const q = searchQuery?.toLowerCase() ?? "";
  const dynamicRef = dynamicParam?.dynamic_schema;
  const hasDynamicSchemaParam = Boolean(dynamicParam);
  const dynamicSchemaMethod = dynamicRef?.schema_method || "";
  const dynamicSchemaPath = dynamicRef?.schema_path || "";
  const dynamicMode = dynamicRef?.mode || "";
  const dynamicProviderField = dynamicRef?.provider_field || "provider";
  const dynamicModelField = dynamicRef?.model_field || "model";
  const dynamicProvider = String(record[dynamicProviderField] ?? "");
  const dynamicModel = String(record[dynamicModelField] ?? "");
  const dynamicBlockKind = String(record.kind ?? block.kind ?? "");
  const isMcpCall = dynamicBlockKind === "mcpCall";
  const isCustomServer = String(record.server ?? "") === "__custom__";
  const mcpServerConfig =
    isCustomServer && record.serverConfig && typeof record.serverConfig === "object" && !Array.isArray(record.serverConfig)
      ? (record.serverConfig as Record<string, unknown>)
      : undefined;
  const mcpSchemaExtraKey = mcpServerConfig ? JSON.stringify(mcpServerConfig) : "";
  // Schema fetch via useQuery: automatic deduplication, caching, stale-while-revalidate.
  // Only fires when provider is non-empty and the block declares a dynamic schema param.
  const schemaQueryEnabled = Boolean(dynamicSchemaMethod && hasDynamicSchemaParam && dynamicProvider);
  const schemaQuery = useQuery({
    queryKey: xbloxQueryKeys.providerSchema(
      dynamicSchemaMethod,
      dynamicSchemaPath,
      dynamicProvider,
      dynamicModel,
      dynamicBlockKind,
      isMcpCall && isCustomServer ? mcpSchemaExtraKey : "",
    ),
    queryFn: async () => {
      const result = await xbloxGateway.getProviderOptionsSchema({
        method: dynamicSchemaMethod,
        blockKind: dynamicBlockKind,
        mode: dynamicMode,
        provider: dynamicProvider,
        model: dynamicModel,
        schema_path: dynamicSchemaPath,
        ...(isMcpCall && isCustomServer && mcpServerConfig ? { serverConfig: mcpServerConfig } : {}),
      });
      if (!result.ok) throw new Error(result.error || "Provider options schema unavailable");
      const data = result.data;
      if (!data?.schema?.properties) return null;
      return data as DynamicProviderOptionsSchema;
    },
    enabled: schemaQueryEnabled,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const dynamicSchema = schemaQuery.data ?? null;
  const dynamicSchemaError = schemaQuery.isError
    ? String((schemaQuery.error as Error)?.message || "Provider options schema unavailable")
    : null;

  // ── MCP server config (mcp_server_config dyn kind) ──────────────────────────
  // Only active when server == __custom__; the schema is static (no record deps).
  const mcpServerSelected = Boolean(String(record.server ?? "").trim());
  const mcpServerParam = allParams.find((param) => paramName(param) === "server");
  const mcpToolParam = allParams.find((param) => paramName(param) === "tool");
  const mcpTimeoutParam = allParams.find((param) => paramName(param) === "timeoutMs");
  const mcpCfgRef = mcpServerConfigParam?.dynamic_schema;
  const mcpCfgSchemaMethod = mcpCfgRef?.schema_method || "";
  const mcpCfgSchemaPath = mcpCfgRef?.schema_path || "";
  const mcpCfgSchemaQuery = useQuery({
    queryKey: xbloxQueryKeys.providerSchema(mcpCfgSchemaMethod, mcpCfgSchemaPath, "", "", dynamicBlockKind),
    queryFn: async () => {
      const result = await xbloxGateway.getProviderOptionsSchema({
        method: mcpCfgSchemaMethod,
        blockKind: dynamicBlockKind,
        schema_path: mcpCfgSchemaPath,
      });
      if (!result.ok) throw new Error(result.error || "Server config schema unavailable");
      return (result.data ?? null) as DynamicProviderOptionsSchema | null;
    },
    enabled: Boolean(mcpServerConfigParam && mcpCfgSchemaMethod && isCustomServer),
    staleTime: Infinity,
    retry: false,
  });
  const mcpCfgSchema = mcpCfgSchemaQuery.data ?? null;

  // ── MCP inline probe ("Load tools" for __custom__ server) ───────────────────
  // State is local — never auto-fires on render; only triggered by user button.
  const [mcpProbeState, setMcpProbeState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "ok"; tools: Array<{ value: string; label: string; description?: string }>; slug: string }
    | { status: "error"; error: string }
  >({ status: "idle" });

  // Generation counter: incremented on every new probe launch or user cancel.
  // Completed results from a prior generation are silently discarded.
  const probeGenRef = useRef(0);

  const queryClient = useQueryClient();

  // ── MCP catalog refresh ("Refresh tools" for named / profile servers) ────────
  // State is local — only triggered by explicit user action, never on render.
  const [catalogRefreshState, setCatalogRefreshState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "ok"; serverCount: number }
    | { status: "error"; error: string }
  >({ status: "idle" });
  const catalogRefreshGenRef = useRef(0);

  const handleRefreshCatalog = useCallback(async () => {
    const generation = ++catalogRefreshGenRef.current;
    setCatalogRefreshState({ status: "loading" });
    try {
      const result = await xbloxGateway.mcpRefreshCatalog();
      if (catalogRefreshGenRef.current !== generation) return;
      if (!result.ok) {
        setCatalogRefreshState({ status: "error", error: result.error ?? "Catalog refresh failed" });
        return;
      }
      const serverCount = result.data?.serverCount ?? 0;
      setCatalogRefreshState({ status: "ok", serverCount });
      // Invalidate React Query cache for all mcp ui options so dropdowns re-fetch.
      void queryClient.invalidateQueries({ queryKey: ["xblox-ui-options"] });
    } catch (err) {
      if (catalogRefreshGenRef.current !== generation) return;
      setCatalogRefreshState({ status: "error", error: err instanceof Error ? err.message : "Catalog refresh failed" });
    }
  }, [queryClient]);

  const handleLoadMcpTools = useCallback(
    async (force = false) => {
      const serverConfig = record.serverConfig;
      if (!serverConfig || typeof serverConfig !== "object" || Array.isArray(serverConfig)) {
        setMcpProbeState({ status: "error", error: "Fill in the server config before loading tools." });
        return;
      }
      const generation = ++probeGenRef.current;
      setMcpProbeState({ status: "loading" });
      try {
        const result = await xbloxGateway.mcpProbeInline(
          serverConfig as Record<string, unknown>,
          force,
        );
        // Discard if the user cancelled or started another probe while this one was in-flight.
        if (probeGenRef.current !== generation) return;

        if (!result.ok) {
          setMcpProbeState({ status: "error", error: result.error ?? "Probe failed" });
          return;
        }
        const data = result.data;
        if (!data?.ok) {
          setMcpProbeState({ status: "error", error: data?.error ?? "Probe failed" });
          return;
        }
        setMcpProbeState({
          status: "ok",
          tools: data.tools ?? [],
          slug: data.slug ?? "",
        });
        void queryClient.invalidateQueries({ queryKey: ["xblox-ui-options"] });
        void queryClient.invalidateQueries({ queryKey: ["xblox-provider-schema"] });
      } catch (e) {
        if (probeGenRef.current !== generation) return;
        setMcpProbeState({ status: "error", error: e instanceof Error ? e.message : "Probe failed" });
      }
    },
    [record.serverConfig, queryClient],
  );

  const handleCancelMcpProbe = useCallback(() => {
    // Increment generation so the in-flight RPC result is discarded when it arrives.
    // The C++ thread will complete normally within mcp_default_timeout_ms (60 s) and
    // the detached thread discards the result after view.IsWindow() guard.
    probeGenRef.current++;
    setMcpProbeState({ status: "idle" });
  }, []);

  // Reset probe state when server changes away from __custom__.
  useEffect(() => {
    if (!isCustomServer) {
      probeGenRef.current++;
      setMcpProbeState({ status: "idle" });
    }
  }, [isCustomServer]);

  const visibleParams = allParams.filter((param) => {
    const name = paramName(param);
    if (!name || name === "kind" || genericParamHidden.has(name)) return false;
    // provider_options and mcp_server_config are rendered by dedicated group components.
    if (param.dynamic_schema?.kind === "provider_options") return false;
    if (param.dynamic_schema?.kind === "mcp_server_config") return false;
    if (isMcpCall && (name === "server" || name === "tool" || name === "timeoutMs")) return false;
    if (param.hidden === true) return false;
    if (hasSttRoute && (name === "provider" || name === "model" || name === "providerOptions")) return false;
    // ui.visible_when: equality gate (AND across conditions). Array values = OR.
    const vw = param.ui?.visible_when;
    if (vw && typeof vw === "object") {
      const passes = Object.entries(vw).every(([field, expected]) => {
        const actual = record[field];
        if (Array.isArray(expected)) return expected.some((v) => actual === v);
        return actual === expected;
      });
      if (!passes) return false;
    }
    // If a picker handles this field, skip individual rendering.
    if (pickerMode && providerGroupFields.has(name)) return false;
    // Provider-context selects (e.g. replicateCollection) are rendered inside midSlot.
    if (pickerMode && param.ui?.control === "select" && param.group === "model") return false;
    if (pickerMode === "stt" && param.group === "speech_model" && name === "apiKey") return false;
    if (isLlmAgent && llmGroupFields.has(name)) return false;
    // Filter by search query
    if (q && !name.toLowerCase().includes(q)) return false;
    return true;
  });

  // When searching, also hide the provider picker if its label doesn't match
  const showPicker = pickerMode && (!q || "provider router model voice".includes(q));
  const showLlmPicker = isLlmAgent && (!q || "preset router model".includes(q));

  const providerField = pickerMode === "router" ? "router" : "provider";
  const providerValue = pickerMode ? String(record[providerField] ?? "") : "";
  const modelValue    = pickerMode ? String(record.model ?? "") : "";
  const voiceValue    = pickerMode === "tts" ? String(record.voice ?? "") : "";

  // Generic dynamic model options: driven entirely by the `model` param's dyn metadata.
  // If dyn.kind === "options_list" and providerValue matches dyn.provider_match (if set),
  // substitute {field} tokens in dyn.options_path_template with block record values and
  // fetch options via xbloxUiOptionsGet. No provider-specific branching here.
  const modelParamDyn = useMemo(
    () => allParams.find((p) => paramName(p) === "model")?.dynamic_schema ?? null,
    [allParams],
  );
  const dynamicModelOptionsPath = useMemo(() => {
    if (modelParamDyn && modelParamDyn.kind === "options_list") {
      const providerMatch = typeof modelParamDyn.provider_match === "string" ? modelParamDyn.provider_match : "";
      if (!providerMatch || providerValue === providerMatch) {
        const template = typeof modelParamDyn.options_path_template === "string" ? modelParamDyn.options_path_template : "";
        const resolved = dynamicOptionsPath(template, record);
        if (resolved) return resolved;
      }
    }
    if (pickerMode === "image" && providerValue)
      return `providers.image.models.${providerValue}`;
    if (pickerMode === "vision" && providerValue)
      return `providers.vision.models.${providerValue}`;
    if (pickerMode === "video" && providerValue)
      return `providers.video.models.${providerValue}`;
    return "";
  }, [modelParamDyn, pickerMode, providerValue, record]);
  const dynamicModelQuery = useQuery({
    queryKey: xbloxQueryKeys.uiOptions(dynamicModelOptionsPath),
    queryFn: () => loadSelectOptions(dynamicModelOptionsPath),
    enabled: Boolean(dynamicModelOptionsPath),
    staleTime: 30_000,
  });
  const dynamicModelOptions = useMemo(
    () => dynamicModelOptionsPath
      ? mapSelectOptions(dynamicModelQuery.data).map((o) => ({ id: o.value, label: o.label }))
      : undefined,
    [dynamicModelOptionsPath, dynamicModelQuery.data],
  );

  const voiceParamDyn = useMemo(
    () => allParams.find((p) => paramName(p) === "voice")?.dynamic_schema ?? null,
    [allParams],
  );
  const dynamicVoiceOptionsPath = useMemo(() => {
    if (pickerMode !== "tts" || !voiceParamDyn || voiceParamDyn.kind !== "options_list") return "";
    const template = typeof voiceParamDyn.options_path_template === "string" ? voiceParamDyn.options_path_template : "";
    return dynamicOptionsPath(template, record) ?? "";
  }, [pickerMode, voiceParamDyn, record]);
  const dynamicVoiceQuery = useQuery({
    queryKey: xbloxQueryKeys.uiOptions(dynamicVoiceOptionsPath),
    queryFn: () => loadSelectOptions(dynamicVoiceOptionsPath),
    enabled: Boolean(dynamicVoiceOptionsPath),
    staleTime: 30_000,
  });
  const dynamicVoiceOptions = useMemo(
    () => dynamicVoiceOptionsPath
      ? mapSelectOptions(dynamicVoiceQuery.data).map((o) => ({ id: o.value, label: o.label }))
      : undefined,
    [dynamicVoiceOptionsPath, dynamicVoiceQuery.data],
  );

  const providerParam = useMemo(
    () => allParams.find((p) => paramName(p) === providerField) ?? null,
    [allParams, providerField],
  );
  const providerOptionsPath =
    typeof providerParam?.ui?.options_path === "string" ? providerParam.ui.options_path : "";
  const bootstrapProviderOptions = options?.optionsByPath?.[providerOptionsPath];
  useEffect(() => {
    if (providerOptionsPath && Array.isArray(bootstrapProviderOptions))
      queryClient.setQueryData(xbloxQueryKeys.uiOptions(providerOptionsPath), bootstrapProviderOptions);
  }, [bootstrapProviderOptions, providerOptionsPath, queryClient]);
  const providerOptionsQuery = useQuery({
    queryKey: xbloxQueryKeys.uiOptions(providerOptionsPath),
    queryFn: () => loadSelectOptions(providerOptionsPath),
    enabled: Boolean(providerOptionsPath),
    initialData: bootstrapProviderOptions,
    staleTime: 30_000,
  });
  const dynamicProviderOptions = useMemo(() => {
    if (!providerOptionsPath) return undefined;
    const mapped = mapSelectOptions(providerOptionsQuery.data).map((o) => ({ id: o.value, label: o.label }));
    return mapped.length ? mapped : undefined;
  }, [providerOptionsPath, providerOptionsQuery.data]);

  // Generic provider-context selects: params with ui.control==="select" in the same
  // group as the provider field. Rendered as midSlot inside ProviderModelPicker (between
  // provider and model). Driven entirely by C++ param declarations — no provider names here.
  const providerContextParams = useMemo(
    () => allParams.filter((p) => {
      const pname = paramName(p);
      if (!pname || providerGroupFields.has(pname) || p.hidden === true)
        return false;
      if (p.ui?.control !== "select" || p.group !== "model")
        return false;
      const vw = p.ui?.visible_when;
      if (vw && typeof vw === "object") {
        const passes = Object.entries(vw).every(([field, expected]) => {
          const actual = record[field];
          if (Array.isArray(expected)) return expected.some((v) => actual === v);
          return actual === expected;
        });
        if (!passes) return false;
      }
      return true;
    }),
    [allParams, record],
  );

  const xbloxContextParam = useMemo(
    () => allParams.find((p) => p.ui?.control === "xblox_context"),
    [allParams],
  );
  const xbloxScriptOptionsPath = useMemo(() => {
    const template = xbloxContextParam?.ui?.options_path_template;
    return dynamicOptionsPath(template, record);
  }, [record, xbloxContextParam]);
  const xbloxScriptContextQuery = useQuery({
    queryKey: xbloxQueryKeys.scriptContext(xbloxScriptOptionsPath),
    queryFn: () => loadSelectOptions(xbloxScriptOptionsPath),
    enabled: Boolean(xbloxScriptOptionsPath),
    staleTime: 30_000,
  });
  const xbloxScriptContextAppliedPathRef = useRef("");

  useEffect(() => {
    if (!xbloxScriptOptionsPath || xbloxScriptContextAppliedPathRef.current === xbloxScriptOptionsPath) return;
    const options = xbloxScriptContextQuery.data;
    if (!options?.length) return;
    const patch: Partial<Record<string, unknown>> = {};
    if (xbloxContextParam) {
      const name = paramName(xbloxContextParam);
      const current = record[name];
      if (!isPlainObjectValue(current) || Object.keys(current).length === 0)
        patch[name] = scriptContextDefaults(options);
    }
    xbloxScriptContextAppliedPathRef.current = xbloxScriptOptionsPath;
    if (Object.keys(patch).length)
      onPatch(patch);
  }, [onPatch, record, xbloxContextParam, xbloxScriptContextQuery.data, xbloxScriptOptionsPath]);

  const tooltipTimerRef = useRef<number | null>(null);
  const [tooltipState, setTooltipState] = useState<TooltipState>(null);

  useEffect(() => {
    return () => {
      if (tooltipTimerRef.current != null) window.clearTimeout(tooltipTimerRef.current);
    };
  }, []);

  if (!showPicker && !showLlmPicker && !isMcpCall && !visibleParams.length) return null;

  const tooltipProps = (tooltip: string | undefined) => {
    const hide = () => {
      if (tooltipTimerRef.current != null) {
        window.clearTimeout(tooltipTimerRef.current);
        tooltipTimerRef.current = null;
      }
      setTooltipState(null);
    };
    if (!tooltip) return {};
    const show = (target: HTMLElement) => {
      if (tooltipTimerRef.current != null) window.clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = window.setTimeout(() => {
        tooltipTimerRef.current = null;
        setTooltipState(positionTooltip(target, tooltip));
      }, 1000);
    };
    return {
      onMouseEnter: (event: MouseEvent<HTMLElement>) => show(event.currentTarget),
      onMouseLeave: hide,
      onFocus: (event: FocusEvent<HTMLElement>) => show(event.currentTarget),
      onBlur: hide,
    };
  };

  const pickPathForParam = async (name: string, kind: ParamKind, param?: BlockManifestParam) => {
    const mode = pathPickModeForParam(kind, param?.ui);
    const current = record[name];
    const suggestedPath = typeof current === "string" ? current : "";
    const result = await xbloxGateway.pickPath({
      mode,
      title: mode === "folder" ? "Select folder" : mode === "save" ? "Save as" : "Select file",
      suggestedPath: mode === "save" ? suggestedPath : undefined,
    });
    const path = result.ok && typeof result.data?.path === "string" ? result.data.path : "";
    if (path) onPatch({ [name]: path });
  };

  const appendPickedPathToList = async (name: string, items: string[], mode: "file" | "folder") => {
    const result = await xbloxGateway.pickPath({
      mode,
      title: mode === "folder" ? "Select folder" : "Select file",
    });
    const path = result.ok && typeof result.data?.path === "string" ? result.data.path : "";
    if (path) onPatch({ [name]: [...items, path] });
  };

  const [videoDevices, setVideoDevices] = useState<DeviceOption[]>([]);
  const hasVideoInputParam = visibleParams.some((param) => {
    const kind = paramKind(param);
    return kind === "video_input" || kind === "screen_input";
  });
  const videoDeviceParamSignature = visibleParams
    .filter((param) => {
      const kind = paramKind(param);
      return kind === "video_input" || kind === "screen_input";
    })
    .map((param) => `${paramName(param)}:${paramKind(param)}`)
    .join("|");

  useEffect(() => {
    if (!hasVideoInputParam) return;
    let cancelled = false;
    void xbloxGateway.call<{ video_captures?: HostDeviceInfo[] }>({ method: "settingsAudioVideoDevicesGet" })
      .then((result) => {
        if (cancelled || !result.ok) return;
        const data = result.data;
        if (Array.isArray(data?.video_captures))
          setVideoDevices(mapDeviceOptions(data.video_captures));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [block.kind, hasVideoInputParam, videoDeviceParamSignature]);

  const paramGroups: Array<{ id: string; title: string; params: NativeBlockParam[] }> = [];
  for (const param of visibleParams) {
    const id = nativeParamGroupId(param.group);
    const title = nativeParamGroupLabel(param.group) || "Params";
    let group = paramGroups.find((item) => item.id === id);
    if (!group) {
      group = { id, title, params: [] };
      paramGroups.push(group);
    }
    group.params.push(param);
  }

  const renderParam = (param: NativeBlockParam) => {
        const name = paramName(param);
        const kind = paramKind(param);
        const value = record[name] ?? param.default;
        const tooltip = formatParamTooltipText(param, record[name]);
        const baseLabel = resolveParamLabel(name, typeof param.label === "string" ? param.label : undefined);
        const label = `${baseLabel}${param.required ? " *" : ""}`;
        // PREVIOUS-sourced params hint at their implicit input when left blank.
        const prevPlaceholder = param.uses_previous ? "PREVIOUS" : undefined;
        const control = typeof param.ui?.control === "string" ? param.ui.control : "";
        const paramFieldExtras: PropVariableFieldExtras = { fieldName: name, label: baseLabel, sourceValue: record[name] };

        if (control === "command_payload" || control === "custom_command") {
          const current = value && typeof value === "object" && !Array.isArray(value)
            ? value as CustomCommandItem
            : {};
          return (
            <div key={name} className="xblox-command-props-host" {...tooltipProps(tooltip)}>
              <CommandPropsEditor
                value={current}
                inputStyle={inputStyle}
                hiddenFields={xbloxCommandHiddenFields}
                cliCommands={cliCommands}
                appCommands={appCommands}
                variableOptions={variableOptions}
                onPickPath={pickCommandPath}
                onLoadXbloxScriptInfo={loadXbloxScriptInfo}
                onLoadOptions={(path) => loadSelectOptions(path).then((options) => (
                  options
                    .map((option) => {
                      const value = typeof option.value === "string" ? option.value : "";
                      const label = typeof option.label === "string" && option.label ? option.label : value;
                      return value ? { value, label } : null;
                    })
                    .filter((item): item is { value: string; label: string } => item != null)
                ))}
                onLoadCliSchemaTree={loadCliSchemaTree}
                onChange={(command) => {
                  // Call-only: keep the payload; don't invent catalog identity fields.
                  const patch: Record<string, unknown> = { [name]: command };
                  if (command.id)
                    patch.commandId = command.id;
                  onPatch(patch);
                }}
              />
            </div>
          );
        }

        if (control === "textarea" || control === "variable_text") {
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field xblox-prop-wide" {...tooltipProps(tooltip)}>
              {label}
              <PropVariableText
                value={storedParamText(record, name)}
                variables={variableOptions}
                onChange={(next) => onPatch({ [name]: next })}
                rows={typeof param.ui?.rows === "number" ? param.ui.rows : 3}
                inputStyle={inputStyle}
                placeholder={stringParamPlaceholder(param, prevPlaceholder)}
                {...paramFieldExtras}
              />
            </label>
          );
        }

        if (kind === "boolean") {
          return (
            <div key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              <PropVariableBool
                label={label}
                value={record[name]}
                fallback={typeof param.default === "boolean" ? param.default : false}
                onChange={(next) => onPatch({ [name]: next })}
                {...paramFieldExtras}
              />
            </div>
          );
        }

        if (kind === "enum") {
          const options = Array.isArray(param.enum_values) ? param.enum_values : [];
          const current = value == null ? "" : String(value);
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <PropVariableSelect
                value={current}
                onChange={(next) => onPatch({ [name]: next || undefined })}
                options={[
                  ...(!param.required ? [{ value: "", label: "(default)" }] : []),
                  ...options.map((opt) => ({ value: opt, label: opt })),
                ]}
                {...paramFieldExtras}
              />
            </label>
          );
        }

        if (kind === "flags") {
          const mask = typeof value === "number" ? value : typeof param.default === "number" ? param.default : 0;
          const flags = Array.isArray(param.flags) ? param.flags : [];
          return (
            <div key={name} data-xblox-param={name} className="xblox-param-field xblox-prop-wide" {...tooltipProps(tooltip)}>
              <span style={{ fontSize: "0.82rem", color: "var(--xblox-muted)", display: "block", marginBottom: "0.35rem" }}>
                {label}
              </span>
              <FlagDisplay options={flags} value={mask} onChange={(next) => onPatch({ [name]: next })} />
            </div>
          );
        }

        if (kind === "integer" || kind === "float" || kind === "duration_ms") {
          const numericSelectSource = selectOptionsForParam(param, record);
          if (numericSelectSource) {
            const numericDefault = typeof param.default === "number" ? param.default : 0;
            const current =
              value == null || value === numericDefault ? "" : String(value);
            return (
              <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
                {label}
                <ParamOptionsSelect
                  value={current}
                  source={numericSelectSource}
                  bootstrap={options}
                  fieldName={name}
                  label={baseLabel}
                  sourceValue={record[name]}
                  onChange={(next) => {
                    if (next == null || next === "") {
                      onPatch({ [name]: numericDefault });
                      return;
                    }
                    const parsed =
                      kind === "float" ? Number.parseFloat(next) : Number.parseInt(next, 10);
                    onPatch({ [name]: Number.isFinite(parsed) ? parsed : undefined });
                  }}
                />
              </label>
            );
          }
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <NumericParamInput
                kind={kind}
                value={value}
                param={param}
                fieldName={name}
                label={baseLabel}
                onCommit={(next) => onPatch({ [name]: next })}
              />
            </label>
          );
        }

        if (kind === "args_list") {
          const items: string[] = Array.isArray(value) ? (value as unknown[]).map(String) : [];
          const supportsPathPicker = name === "include" || name === "embed" || param.ui?.picks_path === true;
          const supportsFolderPicker = name === "include";
          const inlinePathPicker = param.ui?.picks_path === true;
          const itemKind = typeof param.ui?.item_kind === "string" ? param.ui.item_kind : "";
          const itemOptionsPath = typeof param.ui?.options_path === "string" ? param.ui.options_path : "";
          const toolNameItems = itemKind === "tool_name" && itemOptionsPath.length > 0;
          return (
            <div key={name} data-xblox-param={name} className="xblox-param-field xblox-prop-wide" {...tooltipProps(tooltip)}>
              <span style={{ fontSize: "0.82rem", color: "var(--xblox-muted)", display: "block", marginBottom: "0.3rem" }}>
                {label}
              </span>
              {items.map((item, idx) => (
                <div key={idx} style={{ display: "flex", gap: "0.3rem", marginBottom: "0.25rem" }}>
                  {toolNameItems ? (
                    <div style={{ flex: "1" }}>
                      <ParamOptionsSelect
                        value={item}
                        source={{ path: itemOptionsPath, emptyLabel: "Select tool…" }}
                        bootstrap={options}
                        fieldName={name}
                        label={baseLabel}
                        sourceValue={item}
                        onChange={(next) => {
                          const next2 = [...items];
                          next2[idx] = next ?? "";
                          onPatch({ [name]: next2.filter((s) => s !== "") });
                        }}
                      />
                    </div>
                  ) : (
                    <PropVariableInput
                      value={item}
                      variables={variableOptions}
                      onChange={(next) => {
                        const next2 = [...items];
                        next2[idx] = next;
                        onPatch({ [name]: next2.filter((s) => s !== "") });
                      }}
                      inputStyle={{ ...inputStyle, flex: "1" }}
                      fieldName={name}
                      sourceValue={item}
                    />
                  )}
                  {inlinePathPicker ? (
                    <button
                      type="button"
                      onClick={() => {
                        void xbloxGateway.pickPath({ mode: "file", title: "Select file" }).then((result) => {
                          if (result.ok && result.data?.path) {
                            const next2 = [...items];
                            next2[idx] = result.data.path;
                            onPatch({ [name]: next2.filter((s) => s !== "") });
                          }
                        });
                      }}
                      style={{ ...inputStyle, padding: "0 0.4rem", cursor: "pointer", flex: "0 0 auto" }}
                      title="Pick file"
                    >…</button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onPatch({ [name]: items.filter((_, i) => i !== idx) })}
                    style={{ ...inputStyle, padding: "0 0.4rem", cursor: "pointer", flex: "0 0 auto" }}
                    title="Remove"
                  >✕</button>
                </div>
              ))}
              <div style={{ display: "flex", gap: "0.3rem" }}>
                <button
                  type="button"
                  onClick={() => onPatch({ [name]: [...items, ""] })}
                  style={{ ...inputStyle, flex: "1 1 auto", cursor: "pointer", opacity: 0.7 }}
                >+ Add item</button>
                {supportsPathPicker && !inlinePathPicker ? (
                  <button
                    type="button"
                    onClick={() => appendPickedPathToList(name, items, "file")}
                    style={{ ...inputStyle, cursor: "pointer", flex: "0 0 auto", padding: "0 0.55rem" }}
                  >File</button>
                ) : null}
                {supportsFolderPicker ? (
                  <button
                    type="button"
                    onClick={() => appendPickedPathToList(name, items, "folder")}
                    style={{ ...inputStyle, cursor: "pointer", flex: "0 0 auto", padding: "0 0.55rem" }}
                  >Folder</button>
                ) : null}
              </div>
            </div>
          );
        }

        if (kind === "stt_route") {
          const obj = asObjectRecord(value);
          const preset = String(obj.preset ?? "");
          const provider = String(obj.provider ?? "");
          const model = String(obj.model ?? "");
          const dyn = param.dynamic_schema;
          const presetPath = typeof dyn?.preset_options_path === "string" && dyn.preset_options_path
            ? dyn.preset_options_path
            : "agent.presets";
          const patchRoute = (partial: Record<string, unknown>) => {
            const next = {
              preset,
              provider,
              model,
              options: obj.options && typeof obj.options === "object" ? obj.options : {},
              ...partial,
            };
            const patch: Record<string, unknown> = { [name]: next };
            if (name === "stt") {
              patch.provider = next.provider || undefined;
              patch.model = next.model || undefined;
            }
            onPatch(patch);
          };
          return (
            <div key={name} data-xblox-param={name} className="xblox-param-field xblox-prop-wide" {...tooltipProps(tooltip)}>
              <span style={{ fontSize: "0.82rem", color: "var(--xblox-muted)", display: "block", marginBottom: "0.3rem" }}>
                {label}
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <ParamOptionsSelect
                  value={preset}
                  source={{ path: presetPath, emptyLabel: "Inherit / no preset" }}
                  bootstrap={options}
                  fieldName={`${name}.preset`}
                  label="Preset"
                  sourceValue={preset}
                  onChange={(v) => patchRoute({ preset: v || "" })}
                />
                <ProviderModelPicker
                  mode="stt"
                  providerValue={provider}
                  modelValue={model}
                  variables={variableOptions}
                  onProviderChange={(v) => patchRoute({ provider: v || "" })}
                  onModelChange={(v) => patchRoute({ model: v || "" })}
                  style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                />
              </div>
            </div>
          );
        }

        if (kind === "json_value") {
          if (control === "xblox_context") {
            const text = jsonText(value);
            return (
              <div key={name} data-xblox-param={name} className="xblox-param-field xblox-prop-wide" {...tooltipProps(tooltip)}>
                <XbloxVariablesEditor
                  value={text}
                  onChange={(next) => patchJsonValue(name, next, onPatch)}
                  onApply={() => {}}
                  canEdit={true}
                  inputStyle={inputStyle}
                  title={label}
                  emptyText="No context variables."
                  variableOptions={variableOptions}
                  paramByName={Object.fromEntries(
                    (xbloxScriptContextQuery.data || [])
                      .map((option) => {
                        const varName = typeof option.name === "string" && option.name
                          ? option.name
                          : typeof option.value === "string" ? option.value : "";
                        const param = (option as { param?: BlockManifestParam }).param;
                        return varName && param ? [varName, { ...param, name: varName }] : null;
                      })
                      .filter((entry): entry is [string, BlockManifestParam] => entry != null),
                  )}
                  onPickPath={pickCommandPath}
                  onLoadOptions={(path) => loadSelectOptions(path).then((options) => (
                    options
                      .map((option) => {
                        const optionValue = typeof option.value === "string" ? option.value : "";
                        const optionLabel = typeof option.label === "string" && option.label ? option.label : optionValue;
                        return optionValue ? { value: optionValue, label: optionLabel } : null;
                      })
                      .filter((item): item is { value: string; label: string } => item != null)
                  ))}
                />
              </div>
            );
          }
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <textarea value={jsonText(value)} onChange={(event) => patchJsonValue(name, event.target.value, onPatch)} rows={4} style={inputStyle} />
            </label>
          );
        }

        if (kind === "shortcut") {
          const current = typeof value === "string" ? value : typeof param.default === "string" ? param.default : "";
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <ShortcutInput
                value={current}
                onChange={(next) => onPatch({ [name]: next || undefined })}
                emptyLabel="—"
              />
            </label>
          );
        }

        if (kind === "api_key") {
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <input
                type="password"
                value={value == null ? "" : String(value)}
                onChange={(event) => onPatch({ [name]: event.target.value || undefined })}
                style={inputStyle}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          );
        }

        if (kind === "prompt") {
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field xblox-prop-wide" {...tooltipProps(tooltip)}>
              {label}
              <PropVariableText
                value={storedParamText(record, name)}
                variables={variableOptions}
                onChange={(next) => onPatch({ [name]: next })}
                rows={4}
                inputStyle={inputStyle}
                placeholder={stringParamPlaceholder(param, prevPlaceholder)}
                {...paramFieldExtras}
              />
            </label>
          );
        }

        if (kind === "color") {
          const current = typeof value === "string" && value ? value : "#7c5cff";
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)} style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              {label}
              <input type="color" value={current} onChange={(event) => onPatch({ [name]: event.target.value })} style={{ ...inputStyle, padding: 2, width: 40 }} />
            </label>
          );
        }

        // Path / device / variable_ref / expression / string — a variable-enabled
        // text field. Paths get a small "browse" affordance via the host picker.
        const isPath = isPathKind(kind);
        const forcePathPicker = control === "path_picker";
        const isScreenInput = kind === "screen_input";
        const isVideoInput = kind === "video_input";
        const cameraOnly = param.ui?.camera_only === true;
        const selectSource = selectOptionsForParam(param, record);
        if (isVideoInput) {
          const current = value == null ? "" : String(value);
          return (
            <VideoInputPickerControl
              key={name}
              label={label}
              value={current}
              videoDevices={videoDevices}
              showCamera
              showScreen={!cameraOnly}
              bootstrap={options}
              tooltipProps={tooltipProps(tooltip)}
              onChange={(next) => onPatch({ [name]: next })}
              fieldName={name}
              sourceValue={record[name]}
            />
          );
        }
        if (isScreenInput) {
          const current = value == null ? "" : String(value);
          return (
            <VideoInputPickerControl
              key={name}
              label={label}
              value={current}
              videoDevices={[]}
              showCamera={false}
              bootstrap={options}
              tooltipProps={tooltipProps(tooltip)}
              onChange={(next) => onPatch({ [name]: next })}
              fieldName={name}
              sourceValue={record[name]}
            />
          );
        }
        // Editable select — free-text input with a preset suggestion dropdown.
        // Triggered when ui.control === "editable_select" and enum_values lists presets.
        if (param.ui?.control === "editable_select" && Array.isArray(param.enum_values) && param.enum_values.length > 0) {
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <PropVariableEditableEnum
                value={value == null ? "" : String(value)}
                suggestions={param.enum_values}
                onChange={(next) => onPatch({ [name]: next || undefined })}
                {...paramFieldExtras}
              />
            </label>
          );
        }
        if (name === "tool" && isCustomServer) {
          const current = value == null ? "" : String(value);
          const emptyLabel =
            mcpProbeState.status === "loading"
              ? "Loading tools…"
              : mcpProbeState.status === "ok"
                ? mcpProbeState.tools.length > 0
                  ? "(select tool)"
                  : "(no tools found)"
                : mcpProbeState.status === "error"
                  ? "(load tools failed)"
                  : "(load tools first)";
          const toolOptions =
            mcpProbeState.status === "ok" ? mapSelectOptions(mcpProbeState.tools as SelectOption[]) : [];
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <ParamSelectOptionsControl
                value={current}
                emptyLabel={emptyLabel}
                options={toolOptions}
                onChange={(next) => onPatch({ [name]: next })}
                fieldName={name}
                label={baseLabel}
                sourceValue={record[name]}
              />
            </label>
          );
        }
        if (selectSource) {
          const current = value == null ? "" : String(value);
          const resolvedEmptyLabel =
            selectSource.path === "mcp.tools.__custom__" && selectSource.emptyLabel === "(select server first)"
              ? "(load tools first)"
              : selectSource.emptyLabel;
          return (
            <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
              {label}
              <ParamOptionsSelect
                value={current}
                source={{ ...selectSource, emptyLabel: resolvedEmptyLabel }}
                bootstrap={options}
                fieldName={name}
                label={baseLabel}
                sourceValue={record[name]}
                onChange={(next) => {
                  if (name === "commandId") {
                    const prev =
                      record.command && typeof record.command === "object" && !Array.isArray(record.command)
                        ? (record.command as CustomCommandItem)
                        : {};
                    const command = { ...prev, id: next || undefined };
                    onPatch({
                      commandId: next || undefined,
                      command,
                      id: next || undefined,
                    });
                    return;
                  }
                  onPatch({ [name]: next });
                }}
              />
            </label>
          );
        }
        return (
          <label key={name} data-xblox-param={name} className="xblox-param-field" {...tooltipProps(tooltip)}>
            {label}
            <div style={isPath || forcePathPicker ? { display: "flex", gap: "0.3rem" } : undefined}>
              <PropVariableInput
                value={storedParamText(record, name)}
                variables={variableOptions}
                onChange={(next) => onPatch({ [name]: next })}
                inputStyle={isPath || forcePathPicker ? { ...inputStyle, flex: "1" } : inputStyle}
                placeholder={stringParamPlaceholder(param, prevPlaceholder)}
                {...paramFieldExtras}
              />
              {isPath || forcePathPicker ? (
                <button
                  type="button"
                  title="Pick a path"
                  onClick={() => void pickPathForParam(name, kind, param)}
                  style={{ ...inputStyle, padding: "0 0.5rem", cursor: "pointer", flex: "0 0 auto" }}
                >…</button>
              ) : null}
              {param.ui?.path_action === "edit_script" ? (
                <button
                  type="button"
                  title="Edit script in a new window"
                  aria-label="Edit script in a new window"
                  disabled={!String(value ?? "").trim()}
                  onClick={() => xbloxGateway.editDocument(String(value ?? ""))}
                  style={{ ...inputStyle, padding: "0 0.45rem", cursor: "pointer", flex: "0 0 auto" }}
                >
                  <FilePenLine size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </label>
        );
  };

  return (
    <>
      {showLlmPicker ? (
        <PropGroup id={`native.${block.kind}.llm`} title="LLM Agent" defaultOpen={true}>
          <LlmAgentParamGroup record={record} onPatch={onPatch} />
        </PropGroup>
      ) : null}
      {showPicker ? (
        <PropGroup
          id={`native.${block.kind}.provider`}
          title={
            pickerMode === "router" ? "Router Model" :
            pickerMode === "tts"    ? "TTS Model" :
            pickerMode === "image"  ? "Image Model" :
            pickerMode === "vision" ? "Vision Model" :
            pickerMode === "video"  ? "Video Model" :
                                      "STT Model"
          }
          defaultOpen={true}
        >
          <div className="xblox-prop-wide" title={pickerMode === "router" ? "Router + model" : pickerMode === "tts" ? "TTS provider + model + voice" : "STT provider + model"}>
            <span style={{ fontSize: "0.82rem", color: "var(--xblox-muted)", display: "block", marginBottom: "0.3rem" }}>
              {
                pickerMode === "router" ? "Router / Model" :
                pickerMode === "tts"    ? "TTS Provider / Model / Voice" :
                pickerMode === "image"  ? "Image Provider / Model" :
                pickerMode === "vision" ? "Vision Provider / Model" :
                pickerMode === "video"  ? "Video Provider / Model" :
                                          "STT Provider / Model"
              }
            </span>
            <ProviderModelPicker
              mode={pickerMode}
              providerValue={providerValue}
              modelValue={modelValue}
              voiceValue={voiceValue}
              variables={variableOptions}
              onProviderChange={(v) => onPatch({ [providerField]: v || undefined })}
              onModelChange={(v) => onPatch({ model: v || undefined })}
              onVoiceChange={pickerMode === "tts" ? (v) => onPatch({ voice: v || undefined }) : undefined}
              dynamicModelOptions={dynamicModelOptions}
              dynamicVoiceOptions={dynamicVoiceOptions}
              dynamicProviderOptions={dynamicProviderOptions}
              midSlot={providerContextParams.length > 0 ? (
                <>
                  {providerContextParams.map((p) => {
                    const pname = paramName(p);
                    const path = typeof p.ui?.options_path === "string" ? p.ui.options_path : "";
                    const emptyLabel = typeof p.ui?.empty_label === "string" ? p.ui.empty_label : "";
                    if (!pname || !path) return null;
                    return (
                      <ParamOptionsSelect
                        key={pname}
                        value={String(record[pname] ?? "")}
                        source={{ path, emptyLabel }}
                        bootstrap={options}
                        fieldName={pname}
                        label={resolveParamLabel(pname, typeof p.label === "string" ? p.label : undefined)}
                        sourceValue={record[pname]}
                        onChange={(v) => onPatch({ [pname]: v || undefined })}
                      />
                    );
                  })}
                </>
              ) : undefined}
              style={{ display: "flex", flexDirection: "column", gap: "4px" }}
            />
          </div>
        </PropGroup>
      ) : null}
      {/* ── MCP Call: server → config → catalog → tool → arguments → timeout ─ */}
      {isMcpCall && mcpServerParam ? (
        <PropGroup id={`native.${block.kind}.server`} title="Server" defaultOpen={true}>
          {renderParam(mcpServerParam)}
        </PropGroup>
      ) : null}

      {isMcpCall && isCustomServer && mcpServerConfigParam ? (
        mcpCfgSchema ? (
          <DynamicProviderOptionsGroup payload={mcpCfgSchema} record={record} onPatch={onPatch} fieldTooltipProps={tooltipProps} />
        ) : (
          <PropGroup id={`native.${block.kind}.serverConfig`} title="Connection" defaultOpen={true}>
            <p className="xblox-prop-empty" style={{ opacity: 0.6, fontSize: "0.8rem" }}>
              {mcpCfgSchemaQuery.isError
                ? String((mcpCfgSchemaQuery.error as Error)?.message ?? "Schema unavailable")
                : "Loading connection settings…"}
            </p>
          </PropGroup>
        )
      ) : null}

      {isMcpCall && mcpServerSelected && !isCustomServer ? (
        <PropGroup id={`native.${block.kind}.mcpCatalog`} title="Tool catalog" defaultOpen={false}>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <button
                type="button"
                disabled={catalogRefreshState.status === "loading"}
                onClick={() => void handleRefreshCatalog()}
                style={{ ...inputStyle, cursor: catalogRefreshState.status === "loading" ? "default" : "pointer", padding: "4px 10px", flex: "0 0 auto" }}
              >
                {catalogRefreshState.status === "loading" ? "Refreshing…" : "↺ Refresh tools"}
              </button>
              {catalogRefreshState.status === "ok" && (
                <span style={{ fontSize: "0.78rem", opacity: 0.6 }}>
                  {catalogRefreshState.serverCount} server{catalogRefreshState.serverCount !== 1 ? "s" : ""} refreshed
                </span>
              )}
            </div>
            {catalogRefreshState.status === "error" && (
              <p className="xblox-prop-empty" style={{ color: "var(--xblox-error, #f87171)", fontSize: "0.78rem", margin: 0 }}>
                {catalogRefreshState.error}
              </p>
            )}
            <p className="xblox-prop-empty" style={{ fontSize: "0.78rem", opacity: 0.5, margin: 0 }}>
              Refreshes tools/list from the profile server and updates the tool dropdown below.
            </p>
          </div>
        </PropGroup>
      ) : null}

      {isMcpCall && isCustomServer && mcpServerSelected ? (
        <PropGroup id={`native.${block.kind}.mcpLoadTools`} title="Tool catalog" defaultOpen={true}>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <button
                type="button"
                disabled={mcpProbeState.status === "loading"}
                onClick={() => void handleLoadMcpTools(false)}
                style={{ ...inputStyle, cursor: mcpProbeState.status === "loading" ? "default" : "pointer", padding: "4px 10px", flex: "0 0 auto" }}
              >
                {mcpProbeState.status === "loading" ? "Loading…" : "Load tools"}
              </button>
              {mcpProbeState.status === "loading" && (
                <button
                  type="button"
                  title="Cancel probe (the underlying connection will time out on its own)"
                  onClick={handleCancelMcpProbe}
                  style={{ ...inputStyle, cursor: "pointer", padding: "4px 8px", opacity: 0.7, flex: "0 0 auto" }}
                >
                  ✕
                </button>
              )}
              {mcpProbeState.status === "ok" && (
                <button
                  type="button"
                  title="Force re-probe (bypass cache)"
                  onClick={() => void handleLoadMcpTools(true)}
                  style={{ ...inputStyle, cursor: "pointer", padding: "4px 8px", opacity: 0.7, flex: "0 0 auto" }}
                >
                  ↺
                </button>
              )}
              {mcpProbeState.status === "ok" && (
                <span style={{ fontSize: "0.78rem", opacity: 0.6 }}>
                  {mcpProbeState.tools.length} tool{mcpProbeState.tools.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            {mcpProbeState.status === "error" && (
              <p className="xblox-prop-empty" style={{ color: "var(--xblox-error, #f87171)", fontSize: "0.78rem", margin: 0 }}>
                {mcpProbeState.error}
              </p>
            )}
            {mcpProbeState.status === "idle" && (
              <p className="xblox-prop-empty" style={{ fontSize: "0.78rem", opacity: 0.5, margin: 0 }}>
                Configure the connection above, then click Load tools.
              </p>
            )}
          </div>
        </PropGroup>
      ) : null}

      {isMcpCall && mcpServerSelected && mcpToolParam ? (
        <PropGroup id={`native.${block.kind}.tool`} title="Tool" defaultOpen={true}>
          {renderParam(mcpToolParam)}
        </PropGroup>
      ) : null}

      {!isMcpCall ? paramGroups.map((group) => (
        <PropGroup key={group.id} id={`native.${block.kind}.${group.id}`} title={group.title} defaultOpen={true}>
          {group.params.map(renderParam)}
        </PropGroup>
      )) : null}
      {/* ── provider_options dynamic schema (tool arguments) ─────────────── */}
      {dynamicSchema ? (
        <DynamicProviderOptionsGroup payload={dynamicSchema} record={record} onPatch={onPatch} fieldTooltipProps={tooltipProps} />
      ) : dynamicSchemaError ? (
        <PropGroup id={`native.${block.kind}.providerOptionsError`} title="Arguments" defaultOpen={true}>
          <p className="xblox-prop-empty">{dynamicSchemaError}</p>
        </PropGroup>
      ) : null}
      {isMcpCall && mcpTimeoutParam ? (
        <PropGroup id={`native.${block.kind}.timeouts`} title="Timeouts" defaultOpen={true}>
          {renderParam(mcpTimeoutParam)}
        </PropGroup>
      ) : null}
      <ParamTooltip tooltip={tooltipState} />
    </>
  );
}

const PROP_GROUP_STORAGE_KEY = "xblox.propGroups";

function readPropGroupOpen(id: string, defaultOpen: boolean): boolean {
  try {
    const raw = localStorage.getItem(`${PROP_GROUP_STORAGE_KEY}.${id}`);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch { /* */ }
  return defaultOpen;
}

function savePropGroupOpen(id: string, open: boolean) {
  try {
    localStorage.setItem(`${PROP_GROUP_STORAGE_KEY}.${id}`, open ? "1" : "0");
  } catch { /* */ }
}

function PropGroup({ id, title, children, defaultOpen = true }: { id: string; title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const initialOpen = useRef(readPropGroupOpen(id, defaultOpen));
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const el = detailsRef.current;
    if (!el) return;
    const handler = () => savePropGroupOpen(id, el.open);
    el.addEventListener("toggle", handler);
    return () => el.removeEventListener("toggle", handler);
  }, [id]);

  return (
    <details ref={detailsRef} className="xblox-prop-group" open={initialOpen.current}>
      <summary className="xblox-prop-group-title">
        <span className="xblox-prop-group-title__text">{title}</span>
      </summary>
      <div className="xblox-prop-group-body">{children}</div>
    </details>
  );
}

export function XbloxBlockPropertyEditor({
  block,
  onPatch,
  nativeParams,
  nativeExec,
  searchQuery,
  cliCommands,
  appCommands,
  options,
  variableOptions: variableOptionsProp,
  focusedPropertyKey,
  onFocusedPropertyKeyHandled,
  scopeContextValue,
  onScopeContextChange,
}: XbloxBlockPropertyEditorProps) {
  const contextVariables = useVariableOptions();
  const variableOptions = variableOptionsProp?.length ? variableOptionsProp : contextVariables;
  const editorRef = useRef<HTMLDivElement | null>(null);
  const onFocusedPropertyKeyHandledRef = useRef(onFocusedPropertyKeyHandled);
  onFocusedPropertyKeyHandledRef.current = onFocusedPropertyKeyHandled;

  useEffect(() => {
    if (!focusedPropertyKey) return;
    let attempts = 0;
    let frame = 0;
    const tryFocus = () => {
      if (focusXbloxPropertyField(editorRef.current, focusedPropertyKey)) {
        onFocusedPropertyKeyHandledRef.current?.();
        return;
      }
      attempts += 1;
      if (attempts < 10) frame = window.requestAnimationFrame(tryFocus);
      else onFocusedPropertyKeyHandledRef.current?.();
    };
    frame = window.requestAnimationFrame(tryFocus);
    return () => window.cancelAnimationFrame(frame);
  }, [focusedPropertyKey]);

  if (!block) return <p className="xblox-prop-empty">Select a block to edit properties.</p>;
  const blockProps = block as XbloxBlock & { enabled?: boolean; storeAs?: string; continueOnError?: boolean; background?: boolean };
  const scopeBlockId = blockIdFromBlock(block);
  const continueOnErrorDefault = false;
  // For native blocks the manifest declares the execution model. JS-side blocks
  // have no manifest, so default to permissive (show the Background toggle).
  const supportsBackground = nativeExec ? nativeExec.supports_background === true : true;

  const visibleNativeParams = (nativeParams ?? []).filter((param) => {
    const name = paramName(param);
    if (!name || name === "kind" || genericParamHidden.has(name)) return false;
    if (param.hidden === true) return false;
    return true;
  });

  const editorBody = (
    <div ref={editorRef} className="xblox-property-editor">

      {/* ── Block actions toolbar (contrib registry) ─── */}
      <BlockContribToolbar block={block} onPatch={onPatch} />

      {/* ── General ─────────────────────────────────── */}
      <PropGroup id="general" title="General" defaultOpen={false}>
        <PropVariableBool
          label="Enabled"
          value={blockProps.enabled ?? true}
          fallback={true}
          onChange={(next) => onPatch({ enabled: next })}
          fieldName="enabled"
          sourceValue={blockProps.enabled ?? true}
        />
        <PropVariableBool
          label="Continue on Error"
          value={blockProps.continueOnError ?? continueOnErrorDefault}
          fallback={continueOnErrorDefault}
          onChange={(next) => onPatch({
            continueOnError: typeof next === "boolean"
              ? unsetWhenDefault(next, continueOnErrorDefault)
              : next,
          })}
          fieldName="continueOnError"
          sourceValue={blockProps.continueOnError ?? continueOnErrorDefault}
        />
        {supportsBackground ? (
          <PropVariableBool
            label="Background"
            value={blockProps.background ?? false}
            onChange={(next) => onPatch({
              background: typeof next === "boolean" ? unsetWhenDefault(next, false) : next,
            })}
            fieldName="background"
            sourceValue={blockProps.background ?? false}
          />
        ) : null}
        <label data-xblox-param="storeAs">
          Store as
          <PropVariableInput
            value={blockProps.storeAs ?? ""}
            variables={variableOptions}
            onChange={(value) => onPatch({ storeAs: value || undefined })}
            inputStyle={inputStyle}
            fieldName="storeAs"
            sourceValue={blockProps.storeAs}
          />
        </label>
        {nativeExec?.iterable ? (
          <p className="xblox-prop-hint" style={{ fontSize: "0.75rem", color: "var(--xblox-muted)", margin: "0.3rem 0 0" }}>
            iterable (can feed child blocks)
          </p>
        ) : null}
      </PropGroup>

      {visibleNativeParams.length > 0 ? (
        <GenericNativeParamEditor
          block={block}
          params={visibleNativeParams}
          onPatch={onPatch}
          searchQuery={searchQuery}
          cliCommands={cliCommands}
          appCommands={appCommands}
          options={options}
        />
      ) : null}
    </div>
  );

  return (
    <VariableOptionsContext.Provider value={variableOptions || []}>
      {onScopeContextChange ? (
        <VariableBuilderScopeContext.Provider
          value={{
            contextValue: scopeContextValue ?? "{}",
            onContextChange: onScopeContextChange,
            blockId: scopeBlockId,
          }}
        >
          {editorBody}
        </VariableBuilderScopeContext.Provider>
      ) : editorBody}
    </VariableOptionsContext.Provider>
  );
}

export function XbloxPropertyPanel({
  block,
  onPatch,
  nativeParams,
  nativeExec,
  searchQuery,
  cliCommands,
  appCommands,
  variableOptions,
  options,
  focusedPropertyKey,
  onFocusedPropertyKeyHandled,
  scopeContextValue,
  onScopeContextChange,
  rootScopeDraft,
  rootScopeError,
  onRootScopeDraftChange,
  onApplyRootScopeDraft,
  canEditRootScope,
  collapsed,
  onToggleCollapse,
}: XbloxPropertyPanelProps) {
  const [activeTab, setActiveTab] = useState("props");

  useEffect(() => {
    if (focusedPropertyKey) setActiveTab("props");
  }, [focusedPropertyKey]);

  return (
    <VariableOptionsContext.Provider value={variableOptions || []}>
    <VariableBuilderScopeContext.Provider
      value={{
        contextValue: scopeContextValue ?? rootScopeDraft ?? "{}",
        onContextChange: onScopeContextChange,
        blockId: block ? blockIdFromBlock(block) : undefined,
      }}
    >
    <HoverPeekPanel
      className="xblox-property-panel"
      collapsedClassName="xblox-property-panel--collapsed"
      peekClassName="xblox-property-panel--peek"
      buttonClassName="xblox-panel-collapse-btn"
      arcClassName="xblox-panel-arc"
      collapsed={Boolean(collapsed)}
      side="right"
      title="Expand properties panel"
      ariaLabel="Expand properties panel"
      onToggle={onToggleCollapse}
    >
      <Tabs value={activeTab} onValueChange={setActiveTab} className="xblox-property-tabs">
        <TabsList className="xblox-property-tabs-list">
          <button
            type="button"
            className="xblox-panel-collapse-btn xblox-panel-collapse-btn--inline xblox-panel-collapse-btn--leading"
            onClick={onToggleCollapse}
            title="Collapse properties panel"
            aria-label="Collapse properties panel"
            aria-expanded={true}
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M8 2L4 6l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <TabsTrigger className="xblox-property-tabs-trigger" value="props">
            Props
          </TabsTrigger>
          <TabsTrigger className="xblox-property-tabs-trigger" value="variables">
            Variables
          </TabsTrigger>
        </TabsList>
        <TabsContent className="xblox-property-tabs-content" value="props">
          <section className="xblox-property-section">
            <XbloxBlockPropertyEditor
              block={block}
              onPatch={onPatch}
              nativeParams={nativeParams}
              nativeExec={nativeExec}
              searchQuery={searchQuery}
              cliCommands={cliCommands}
              appCommands={appCommands}
              options={options}
              focusedPropertyKey={focusedPropertyKey}
              onFocusedPropertyKeyHandled={onFocusedPropertyKeyHandled}
            />
          </section>
        </TabsContent>
        <TabsContent className="xblox-property-tabs-content xblox-property-tabs-content--variables" value="variables">
          {activeTab === "variables" ? (
            <Variables
              value={rootScopeDraft}
              error={rootScopeError}
              onChange={onRootScopeDraftChange}
              onApply={onApplyRootScopeDraft}
              canEdit={canEditRootScope}
              inputStyle={inputStyle}
              variableOptions={variableOptions}
              paramByName={paramsFromBlockBindings(
                block as Record<string, unknown> | null,
                nativeParams,
              )}
              onPickPath={pickCommandPath}
              onLoadOptions={(path) => loadSelectOptions(path).then((options) => (
                options
                  .map((option) => {
                    const optionValue = typeof option.value === "string" ? option.value : "";
                    const optionLabel = typeof option.label === "string" && option.label ? option.label : optionValue;
                    return optionValue ? { value: optionValue, label: optionLabel } : null;
                  })
                  .filter((item): item is { value: string; label: string } => item != null)
              ))}
            />
          ) : null}
        </TabsContent>
      </Tabs>
    </HoverPeekPanel>
    </VariableBuilderScopeContext.Provider>
    </VariableOptionsContext.Provider>
  );
}
