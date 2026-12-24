import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { ProviderModelPicker } from "../components/provider";
import { VariableInputField, VariableSelectField, VariableTextField } from "../customCommands/VariableBuilder";
import type { CommandVariableOption } from "../customCommands/types";
import {
  isPathKind,
  paramKind,
  pathPickModeForParam,
  type BlockManifestParam,
} from "./manifest";
import { formatParamTooltipText } from "./paramHelpText";
import { resolveParamLabel } from "./paramLabel";

export type ManifestParamValues = Record<string, unknown>;

export type ManifestParamPickKind = "file" | "folder";

export type ManifestParamOption = {
  value: string;
  label: string;
};

export type ManifestLoadOptions = (path: string) => Promise<ManifestParamOption[]>;

export type ManifestParamFieldChrome = (props: {
  name: string;
  label: string;
  title?: string;
  wide?: boolean;
  children: ReactNode;
}) => ReactNode;

function asRecord(value: unknown): ManifestParamValues {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as ManifestParamValues;
  return {};
}

function storedParamText(values: ManifestParamValues, name: string): string {
  const value = values[name];
  return value == null ? "" : String(value);
}

function isInheritSelectToken(value: unknown): boolean {
  if (value == null) return true;
  const text = String(value).trim().toLowerCase();
  return text === "" || text === "auto" || text === "default" || text === "inherit";
}

function isPlaceholderOptionValue(value: unknown): boolean {
  if (isInheritSelectToken(value)) return true;
  if (typeof value === "boolean") return true;
  const text = String(value).trim().toLowerCase();
  if (text === "true" || text === "false") return true;
  return text !== "" && Number.isFinite(Number(text)) && !/[a-z]/i.test(text);
}

function selectDisplayValue(value: unknown): string {
  return isPlaceholderOptionValue(value) ? "" : String(value ?? "");
}

function usesOptionList(param: BlockManifestParam): boolean {
  const kind = paramKind(param);
  return kind === "device_name"
    || kind === "video_input"
    || typeof param.ui?.options_path === "string"
    || typeof param.ui?.options_path_template === "string"
    || typeof param.dynamic_schema?.options_path_template === "string";
}

function stringParamPlaceholder(param: BlockManifestParam, fallback?: string): string | undefined {
  if (typeof param.ui?.placeholder === "string" && param.ui.placeholder)
    return param.ui.placeholder;
  if (typeof param.default === "string" && param.default)
    return param.default;
  return fallback;
}

function asBool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1) return true;
  if (value === "false" || value === 0 || value === "") return false;
  if (typeof fallback === "boolean") return fallback;
  return Boolean(value);
}

function resolveOptionsPath(param: BlockManifestParam, values: ManifestParamValues): string {
  const template = param.ui?.options_path_template || param.dynamic_schema?.options_path_template || "";
  if (template) {
    const resolved = template.replace(/\{(\w+)\}/g, (_match, field: string) => String(values[field] ?? ""));
    return resolved.includes("{") ? "" : resolved;
  }
  return typeof param.ui?.options_path === "string" ? param.ui.options_path : "";
}

function OptionsPathSelect({
  path,
  value,
  emptyLabel,
  loadOptions,
  onChange,
  variables,
  fieldName,
  label,
}: {
  path: string;
  value: string;
  emptyLabel: string;
  loadOptions: ManifestLoadOptions;
  onChange: (next: string) => void;
  variables?: CommandVariableOption[];
  fieldName?: string;
  label?: string;
}) {
  const [options, setOptions] = useState<ManifestParamOption[]>([]);
  useEffect(() => {
    let live = true;
    if (!path) {
      setOptions([]);
      return;
    }
    void loadOptions(path).then((next) => {
      if (live) setOptions(next);
    }).catch(() => {
      if (live) setOptions([]);
    });
    return () => {
      live = false;
    };
  }, [loadOptions, path]);
  const display = selectDisplayValue(value);
  const list = display && !options.some((option) => option.value === display)
    ? [{ value: display, label: `${display} (current)` }, ...options]
    : options;
  return (
    <VariableSelectField
      value={display}
      onChange={onChange}
      variables={variables}
      fieldName={fieldName}
      label={label}
      sourceValue={value}
      searchable
      options={[{ value: "", label: emptyLabel }, ...list]}
    />
  );
}

function jsonText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function patchJsonValue(name: string, text: string, onPatch: (patch: ManifestParamValues) => void) {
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

export function visibleManifestParams(
  params: BlockManifestParam[] | undefined,
  values: ManifestParamValues,
): BlockManifestParam[] {
  return (params || []).filter((param) => {
    if (!param.name || param.hidden) return false;
    const when = param.ui?.visible_when;
    if (!when || typeof when !== "object") return true;
    return Object.entries(when).every(([key, expected]) => {
      if (Array.isArray(expected)) return expected.some((value) => values[key] === value);
      return values[key] === expected;
    });
  });
}

/** XBlox-style record: `userData[name]`, then positional `args[i]`, then default. */
export function manifestValuesFromCommand(
  item: { args?: string[]; userData?: unknown },
  params: BlockManifestParam[] | undefined,
): ManifestParamValues {
  const ud = asRecord(item.userData);
  const values: ManifestParamValues = {};
  const list = params || [];
  for (let i = 0; i < list.length; i += 1) {
    const param = list[i];
    const raw = ud[param.name] !== undefined
      ? ud[param.name]
      : item.args?.[i] !== undefined
        ? item.args[i]
        : param.default;
    if (raw === undefined) continue;
    if (usesOptionList(param) && isPlaceholderOptionValue(raw))
      continue;
    values[param.name] = raw;
  }
  const firstArg = item.args?.[0];
  if (list.length > 1 && typeof firstArg === "string" && firstArg.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(firstArg) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const obj = parsed as ManifestParamValues;
        for (const param of list) {
          if (ud[param.name] !== undefined || obj[param.name] === undefined)
            continue;
          if (usesOptionList(param) && isPlaceholderOptionValue(obj[param.name]))
            continue;
          values[param.name] = obj[param.name];
        }
      }
    } catch {
      // keep positional fallback
    }
  }
  return values;
}

export function applyManifestParamPatch(
  item: { args?: string[]; userData?: unknown },
  params: BlockManifestParam[] | undefined,
  patch: ManifestParamValues,
): { args: string[]; userData: ManifestParamValues } {
  const list = (params || []).filter((param) => param.name && !param.hidden);
  const values = { ...manifestValuesFromCommand(item, list), ...patch };
  const userData: ManifestParamValues = { ...asRecord(item.userData) };
  const named: ManifestParamValues = {};
  const positional: string[] = [];
  for (const param of list) {
    const value = values[param.name];
    const empty = value === undefined || value === null || value === ""
      || (usesOptionList(param) && isPlaceholderOptionValue(value));
    if (empty) {
      delete userData[param.name];
      continue;
    }
    userData[param.name] = value;
    named[param.name] = value;
    positional.push(typeof value === "string" ? value : JSON.stringify(value));
  }
  const objectArgs = list.some((param) => paramKind(param) === "json_value") && Object.keys(named).length > 0;
  const args = objectArgs ? [JSON.stringify(named)] : positional;
  userData.args = args;
  return { args, userData };
}

function defaultFieldChrome({
  name,
  label,
  title,
  wide,
  children,
}: {
  name: string;
  label: string;
  title?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      key={name}
      data-xblox-param={name}
      className={`xblox-param-field${wide ? " xblox-prop-wide" : ""}`}
      title={title}
    >
      {label}
      {children}
    </label>
  );
}

/**
 * Shared ParameterDef / BlockManifestParam field renderer.
 * Same widget mapping as the XBlox property panel for the common kinds.
 * Hosts supply chrome (`renderField`) so settings and XBlox can share controls
 * before the full dyn UI moves here.
 */
export function ManifestParamFields({
  params,
  values,
  onPatch,
  variableOptions,
  onPickPath,
  onLoadOptions,
  inputStyle,
  renderField,
}: {
  params: BlockManifestParam[] | undefined;
  values: ManifestParamValues;
  onPatch: (patch: ManifestParamValues) => void;
  variableOptions?: CommandVariableOption[];
  onPickPath?: (kind: ManifestParamPickKind) => Promise<string | undefined>;
  onLoadOptions?: ManifestLoadOptions;
  inputStyle?: CSSProperties;
  renderField?: ManifestParamFieldChrome;
}) {
  const visible = visibleManifestParams(params, values);
  const chrome = renderField || defaultFieldChrome;

  return (
    <>
      {visible.map((param) => {
        const name = param.name;
        const kind = paramKind(param);
        const value = values[name] ?? param.default;
        const title = formatParamTooltipText(param, values[name]);
        const label = `${resolveParamLabel(name, param.label)}${param.required ? " *" : ""}`;
        const wide = param.ui?.wide === true || kind === "json_value" || kind === "prompt" || kind === "args_list" || kind === "stt_route";
        const control = typeof param.ui?.control === "string" ? param.ui.control : "";
        const placeholder = typeof param.ui?.placeholder === "string" ? param.ui.placeholder : undefined;

        const wrap = (fieldWide: boolean, children: ReactNode) =>
          chrome({ name, label, title, wide: fieldWide || wide, children });

        if (control === "textarea" || control === "variable_text" || kind === "prompt") {
          return wrap(true, (
            <VariableTextField
              value={storedParamText(values, name)}
              variables={variableOptions}
              onChange={(next) => onPatch({ [name]: next })}
              rows={typeof param.ui?.rows === "number" ? param.ui.rows : 3}
              inputStyle={inputStyle}
              placeholder={stringParamPlaceholder(param, placeholder)}
            />
          ));
        }

        if (kind === "boolean") {
          const checked = asBool(value, typeof param.default === "boolean" ? param.default : false);
          return chrome({
            name,
            label,
            title,
            wide,
            children: (
              <input
                type="checkbox"
                checked={checked}
                onChange={(event) => onPatch({ [name]: event.target.checked })}
              />
            ),
          });
        }

        const optionsPath = resolveOptionsPath(param, values)
          || (kind === "device_name"
            ? (name.toLowerCase().includes("desktop") || name.toLowerCase().includes("loop")
              ? "audio.devices.loopback"
              : name.toLowerCase().includes("output") || name.toLowerCase().includes("speaker")
                ? "audio.devices.output"
                : "audio.devices.input")
            : kind === "video_input"
              ? "video.sources.live"
              : "");
        if (onLoadOptions && (optionsPath || param.ui?.control === "select") && kind !== "enum") {
          const emptyLabel = typeof param.ui?.empty_label === "string" && param.ui.empty_label
            ? param.ui.empty_label
            : "(default)";
          return wrap(false, (
            <OptionsPathSelect
              path={optionsPath}
              value={value == null ? "" : String(value)}
              emptyLabel={emptyLabel}
              loadOptions={onLoadOptions}
              variables={variableOptions}
              fieldName={name}
              label={label}
              onChange={(next) => onPatch({ [name]: next || undefined })}
            />
          ));
        }

        if (kind === "enum" || ((kind === "device_name" || kind === "video_input")
            && Array.isArray(param.enum_values) && param.enum_values.length > 0
            && !onLoadOptions)) {
          const options = Array.isArray(param.enum_values) ? param.enum_values : [];
          return wrap(false, (
            <VariableSelectField
              value={value == null ? "" : String(value)}
              variables={variableOptions}
              fieldName={name}
              label={label}
              sourceValue={value}
              searchable
              onChange={(next) => onPatch({ [name]: next || undefined })}
              options={[
                ...(!param.required ? [{ value: "", label: "(default)" }] : []),
                ...options.map((opt) => ({ value: opt, label: opt })),
              ]}
            />
          ));
        }

        if (kind === "integer" || kind === "float" || kind === "duration_ms") {
          return wrap(false, (
            <input
              type="number"
              inputMode={kind === "float" ? "decimal" : "numeric"}
              value={value == null ? "" : String(value)}
              min={typeof param.min === "number" ? param.min : undefined}
              max={typeof param.max === "number" ? param.max : undefined}
              step={kind === "float" ? "any" : 1}
              placeholder={kind === "duration_ms" ? "ms" : placeholder}
              style={inputStyle}
              onChange={(event) => {
                const raw = event.target.value;
                if (!raw) {
                  onPatch({ [name]: undefined });
                  return;
                }
                const parsed = kind === "float" ? Number.parseFloat(raw) : Number.parseInt(raw, 10);
                onPatch({ [name]: Number.isFinite(parsed) ? parsed : undefined });
              }}
            />
          ));
        }

        if (kind === "stt_route") {
          const obj = asRecord(value);
          const provider = String(obj.provider ?? "");
          const model = String(obj.model ?? "");
          return wrap(true, (
            <ProviderModelPicker
              mode="stt"
              providerValue={provider}
              modelValue={model}
              variables={variableOptions}
              onProviderChange={(v) => onPatch({ [name]: { ...obj, provider: v || "" } })}
              onModelChange={(v) => onPatch({ [name]: { ...obj, model: v || "" } })}
              style={{ display: "flex", flexDirection: "column", gap: "4px" }}
            />
          ));
        }

        if (kind === "json_value") {
          return wrap(true, (
            <VariableTextField
              value={jsonText(value)}
              variables={variableOptions}
              onChange={(next) => patchJsonValue(name, next, onPatch)}
              rows={typeof param.ui?.rows === "number" ? param.ui.rows : 4}
              inputStyle={inputStyle}
              placeholder={placeholder}
            />
          ));
        }

        const isPath = isPathKind(kind) || control === "path_picker";
        const pickKind = pathPickModeForParam(kind, param.ui) === "folder" ? "folder" : "file";
        return wrap(isPath, (
          <div style={isPath && onPickPath ? { display: "flex", gap: "0.3rem" } : undefined}>
            <VariableInputField
              value={storedParamText(values, name)}
              variables={variableOptions}
              onChange={(next) => onPatch({ [name]: next })}
              inputStyle={isPath && onPickPath ? { ...inputStyle, flex: "1" } : inputStyle}
              placeholder={stringParamPlaceholder(param, placeholder)}
            />
            {isPath && onPickPath ? (
              <button
                type="button"
                className="btn"
                title="Pick a path"
                onClick={() => {
                  void onPickPath(pickKind).then((path) => {
                    if (path) onPatch({ [name]: path });
                  });
                }}
                style={inputStyle ? { ...inputStyle, padding: "0 0.5rem", cursor: "pointer", flex: "0 0 auto" } : undefined}
              >
                …
              </button>
            ) : null}
          </div>
        ));
      })}
    </>
  );
}
