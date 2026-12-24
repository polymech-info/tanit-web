import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, CircleHelp, Copy, Globe, Lock, Settings, Trash2 } from "lucide-react";

import type { CommandVariableOption } from "../customCommands/types";
import { VariableInputField, VariableTextField } from "../customCommands/VariableBuilder";
import {
  ManifestParamFields,
  type ManifestLoadOptions,
  type ManifestParamPickKind,
} from "./ManifestParamFields";
import { paramKind, type BlockManifestParam } from "./manifest";
import { resolveParamLabel } from "./paramLabel";
import { sortVariableOptionsScopeFirst } from "./variableScope";
import "./VariablesEditor.css";

export const XBLOX_VARIABLE_DESCRIPTION_KEY = "variable-description";
export const XBLOX_VARIABLE_PUBLIC_KEY = "variable-public";

const RESERVED_CONTEXT_KEYS = new Set([
  XBLOX_VARIABLE_DESCRIPTION_KEY,
  XBLOX_VARIABLE_PUBLIC_KEY,
]);

export type JsonBrowserHandle = {
  copySelection: () => void;
  getJqPath: () => string;
  focus: () => void;
};

export type JsonTreeRenderContext = {
  rowId: string;
  register: (handle: JsonBrowserHandle | null) => void;
};

export type XbloxVariablesPickerOptions = {
  /** Show rich/plain JSON preview for the picked variable. Default false. */
  showJSONViewer?: boolean;
  /** Show filter search above the variable list. Default true. */
  showSearchBar?: boolean;
  /** Minimal UI to add new root-scope variables. Requires onChange in picker mode. */
  variableManager?: boolean;
};

export type XbloxVariablesEditorProps = {
  value: string;
  error?: string | null;
  onChange: (value: string) => void;
  onApply: () => void;
  canEdit: boolean;
  inputStyle?: CSSProperties;
  title?: string;
  emptyText?: string;
  variableOptions?: CommandVariableOption[];
  renderJsonTree?: (data: unknown, rootLabel: string, ctx: JsonTreeRenderContext) => ReactNode;
  /** When set, renders a pick-list UI instead of the full scope editor. */
  pickerOptions?: XbloxVariablesPickerOptions;
  pickedName?: string | null;
  onPickName?: (name: string | null) => void;
  /** Double-click (or explicit pick-and-commit) on a variable. */
  onConfirmPick?: (name: string) => void;
  /** Hide +Add / Raw / Apply (e.g. command parameter dialog — edit values only). */
  showActions?: boolean;
  /** Hide public/private, settings, and delete on each row (e.g. command settings overrides). */
  showVariableRowActions?: boolean;
  /** Hide the type dropdown (parameter dialog: name + value only). */
  showKindSelect?: boolean;
  /** Resolved ParamDefs for context vars bound to block fields. */
  paramByName?: Record<string, BlockManifestParam>;
  onLoadOptions?: ManifestLoadOptions;
  onPickPath?: (kind: ManifestParamPickKind) => Promise<string | undefined>;
};

const defaultInputStyle: CSSProperties = {
  width: "100%",
  border: "1px solid var(--xblox-button-border, #cbd5e1)",
  borderRadius: 6,
  background: "var(--xblox-input-bg, #ffffff)",
  color: "var(--xblox-text, #0f172a)",
  padding: 8,
};

type VarKind = "text" | "number" | "boolean" | "json";

type VarRow = {
  id: string;
  name: string;
  kind: VarKind;
  text: string;
};

let rowSeq = 0;
const uid = () => `v${++rowSeq}_${Math.random().toString(36).slice(2, 8)}`;

function stripMarkdownFence(text: string) {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1] : text;
}

function readVariables(value: string): Record<string, unknown> | null {
  try {
    const parsed = value.trim() ? JSON.parse(value) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function readVariableDescriptions(obj: Record<string, unknown>): Record<string, string> {
  const raw = obj[XBLOX_VARIABLE_DESCRIPTION_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [name, desc] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof desc === "string" && desc.trim()) out[name] = desc;
  }
  return out;
}

function readVariablePublicFlags(obj: Record<string, unknown>): Record<string, boolean> {
  const raw = obj[XBLOX_VARIABLE_PUBLIC_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [name, flag] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof flag === "boolean") out[name] = flag;
  }
  return out;
}

function splitContext(obj: Record<string, unknown>): {
  variables: Record<string, unknown>;
  descriptions: Record<string, string>;
  publicFlags: Record<string, boolean>;
} {
  const descriptions = readVariableDescriptions(obj);
  const publicFlags = readVariablePublicFlags(obj);
  const variables: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (!RESERVED_CONTEXT_KEYS.has(key)) variables[key] = val;
  }
  return { variables, descriptions, publicFlags };
}

function mergeContext(
  variables: Record<string, unknown>,
  descriptions: Record<string, string>,
  publicFlags: Record<string, boolean>,
): Record<string, unknown> {
  const obj: Record<string, unknown> = { ...variables };
  const cleanedDescriptions = Object.fromEntries(
    Object.entries(descriptions).filter(([, desc]) => desc.trim()),
  );
  if (Object.keys(cleanedDescriptions).length) obj[XBLOX_VARIABLE_DESCRIPTION_KEY] = cleanedDescriptions;
  const cleanedPublicFlags = Object.fromEntries(
    Object.entries(publicFlags).filter(([, flag]) => flag),
  );
  if (Object.keys(cleanedPublicFlags).length) obj[XBLOX_VARIABLE_PUBLIC_KEY] = cleanedPublicFlags;
  return obj;
}

function kindFromParam(param?: BlockManifestParam): VarKind | null {
  if (!param) return null;
  const kind = paramKind(param);
  if (kind === "boolean") return "boolean";
  if (kind === "integer" || kind === "float" || kind === "duration_ms") return "number";
  if (kind === "json_value" || kind === "args_list" || kind === "flags") return "json";
  return "text";
}

function inferKind(v: unknown): VarKind {
  if (typeof v === "number") return "number";
  if (typeof v === "boolean") return "boolean";
  if (v !== null && typeof v === "object") return "json";
  return "text";
}

function toText(kind: VarKind, v: unknown): string {
  if (kind === "json") return JSON.stringify(v ?? null, null, 2);
  if (v == null) return "";
  return String(v);
}

function rowsFromObject(
  obj: Record<string, unknown>,
  previous: VarRow[] = [],
  paramByName?: Record<string, BlockManifestParam>,
): VarRow[] {
  const idByName = new Map(previous.map((row) => [row.name, row.id]));
  return Object.entries(obj).map(([name, v]) => {
    const kind = kindFromParam(paramByName?.[name]) ?? inferKind(v);
    return {
      id: idByName.get(name) ?? uid(),
      name,
      kind,
      text: toText(kind, v),
    };
  });
}

function hasVariableReference(text: string): boolean {
  const trimmed = text.trim();
  return /\$\{|\$[A-Za-z_]/.test(trimmed) || trimmed === "PREVIOUS";
}

function coerceValue(kind: VarKind, text: string): { value: unknown; error: string | null } {
  switch (kind) {
    case "number": {
      if (text.trim() === "") return { value: text, error: "Enter a number" };
      if (hasVariableReference(text)) return { value: text, error: null };
      const n = Number(text);
      return Number.isNaN(n) ? { value: text, error: "Invalid number" } : { value: n, error: null };
    }
    case "boolean": {
      if (hasVariableReference(text)) return { value: text, error: null };
      if (text === "true") return { value: true, error: null };
      if (text === "false") return { value: false, error: null };
      if (text.trim() === "") return { value: false, error: null };
      return { value: text, error: null };
    }
    case "json":
      if (hasVariableReference(text)) return { value: text, error: null };
      try {
        return { value: JSON.parse(stripMarkdownFence(text)), error: null };
      } catch {
        return { value: text, error: "Invalid JSON" };
      }
    default:
      return { value: text, error: null };
  }
}

function serializeRows(rows: VarRow[]): { variables: Record<string, unknown>; errors: Record<string, string> } {
  const variables: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  for (const r of rows) {
    const name = r.name.trim();
    if (!name) {
      errors[r.id] = "Name required";
      continue;
    }
    if (seen.has(name)) errors[r.id] = "Duplicate name";
    seen.add(name);
    const { value, error } = coerceValue(r.kind, r.text);
    if (error && !errors[r.id]) errors[r.id] = error;
    variables[name] = value;
  }
  return { variables, errors };
}

function serializeContext(
  rows: VarRow[],
  descriptions: Record<string, string>,
  publicFlags: Record<string, boolean>,
): { json: string; errors: Record<string, string> } {
  const { variables, errors } = serializeRows(rows);
  const merged = mergeContext(variables, descriptions, publicFlags);
  return { json: JSON.stringify(merged, null, 2), errors };
}

const KIND_LABELS: Record<VarKind, string> = {
  text: "Text",
  number: "Number",
  boolean: "Boolean",
  json: "JSON",
};

function migrateMetadataKey<T>(
  map: Record<string, T>,
  oldName: string,
  newName: string,
): Record<string, T> {
  if (!oldName || oldName === newName || map[oldName] === undefined) return map;
  const next = { ...map };
  next[newName] = next[oldName];
  delete next[oldName];
  return next;
}

function resolvePickerOptions(options?: XbloxVariablesPickerOptions) {
  return {
    showJSONViewer: options?.showJSONViewer === true,
    showSearchBar: options?.showSearchBar !== false,
    variableManager: options?.variableManager === true,
  };
}

function appendContextVariable(contextJson: string, name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed || RESERVED_CONTEXT_KEYS.has(trimmed)) return null;
  const parsed = readVariables(contextJson);
  const base = parsed ?? {};
  const split = splitContext(base);
  if (Object.prototype.hasOwnProperty.call(split.variables, trimmed)) return null;
  const next = mergeContext(
    { ...split.variables, [trimmed]: "" },
    split.descriptions,
    split.publicFlags,
  );
  return JSON.stringify(next, null, 2);
}

/** Append a new root-scope variable name (empty value). Returns updated JSON or null on failure. */
export function appendScopeVariableToContextJson(contextJson: string, name: string): string | null {
  return appendContextVariable(contextJson, name);
}

function contextVariableNames(contextJson: string): Set<string> {
  const parsed = readVariables(contextJson);
  if (!parsed) return new Set();
  return new Set(Object.keys(splitContext(parsed).variables));
}

/** Pick a scope variable name for a block field: field name, or `{blockId}_{field}` on collision. */
export function resolveScopeVariableNameForField(
  contextJson: string,
  fieldName: string,
  blockId?: string,
): string {
  const field = fieldName.trim();
  const names = contextVariableNames(contextJson);
  if (field && !names.has(field)) return field;
  const blockPrefix = blockId?.trim();
  if (blockPrefix) {
    const prefixed = `${blockPrefix}_${field}`;
    if (!names.has(prefixed)) return prefixed;
    for (let i = 2; i < 1000; i++) {
      const candidate = `${prefixed}_${i}`;
      if (!names.has(candidate)) return candidate;
    }
    return `${prefixed}_${Date.now()}`;
  }
  for (let i = 2; i < 1000; i++) {
    const candidate = `${field}_${i}`;
    if (!names.has(candidate)) return candidate;
  }
  return `${field}_${Date.now()}`;
}

/** Create or replace a root-scope variable with a typed value. Returns updated JSON or null on failure. */
export function upsertScopeVariableInContextJson(
  contextJson: string,
  name: string,
  value: unknown,
): string | null {
  const trimmed = name.trim();
  if (!trimmed || RESERVED_CONTEXT_KEYS.has(trimmed)) return null;
  const parsed = readVariables(contextJson);
  const base = parsed ?? {};
  const split = splitContext(base);
  const next = mergeContext(
    { ...split.variables, [trimmed]: value },
    split.descriptions,
    split.publicFlags,
  );
  return JSON.stringify(next, null, 2);
}

function mergePickerVariableOptions(
  variableOptions: CommandVariableOption[],
  contextVars: Record<string, unknown> | null,
): CommandVariableOption[] {
  const merged = new Map<string, CommandVariableOption>();
  for (const option of variableOptions) {
    const name = option.name?.trim();
    if (name) merged.set(name, option);
  }
  if (contextVars) {
    for (const key of Object.keys(contextVars)) {
      if (!key.trim() || merged.has(key)) continue;
      merged.set(key, {
        name: key,
        group: "Context",
        description: "Root scope variable from the document context.",
      });
    }
  }
  return sortVariableOptionsScopeFirst(Array.from(merged.values()));
}

function groupedVariableOptions(variables: CommandVariableOption[]) {
  const groups = variables.reduce<Record<string, CommandVariableOption[]>>((acc, variable) => {
    const group = variable.group || "Other";
    acc[group] = acc[group] || [];
    acc[group].push(variable);
    return acc;
  }, {});
  return Object.entries(groups);
}

function resolveRowDescription(
  name: string,
  descriptions: Record<string, string>,
  options: CommandVariableOption[],
): string {
  const key = name.trim();
  if (!key) return "";
  const fromMeta = descriptions[key]?.trim();
  if (fromMeta) return fromMeta;
  const userToken = `USER:${key}`;
  for (const option of options) {
    if (option.name === key || option.name === userToken) {
      return option.description?.trim() || "";
    }
  }
  return "";
}

function previewValueForName(
  context: Record<string, unknown> | null,
  name: string,
): unknown {
  if (!context || !name) return undefined;
  if (name.startsWith("USER:")) return context[name.slice(5)];
  return context[name];
}

function formatPickerPreview(value: unknown): string {
  if (value === undefined) return "—";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function VariablesPickerPanel({
  value,
  variableOptions = [],
  pickerOptions,
  pickedName,
  onPickName,
  onConfirmPick,
  onChange,
  emptyText,
  renderJsonTree,
}: {
  value: string;
  variableOptions?: CommandVariableOption[];
  pickerOptions?: XbloxVariablesPickerOptions;
  pickedName?: string | null;
  onPickName?: (name: string | null) => void;
  onConfirmPick?: (name: string) => void;
  onChange?: (value: string) => void;
  emptyText: string;
  renderJsonTree?: XbloxVariablesEditorProps["renderJsonTree"];
}) {
  const resolved = resolvePickerOptions(pickerOptions);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [managerError, setManagerError] = useState<string | null>(null);
  const parsedContext = readVariables(value);
  const contextVars = parsedContext ? splitContext(parsedContext).variables : null;
  const options = useMemo(
    () => mergePickerVariableOptions(variableOptions, contextVars),
    [contextVars, variableOptions],
  );
  const searchQuery = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!searchQuery) return options;
    return options.filter((variable) => {
      const haystack = `${variable.name} ${variable.group || ""} ${variable.description || ""}`.toLowerCase();
      return haystack.includes(searchQuery);
    });
  }, [options, searchQuery]);
  const groups = useMemo(() => groupedVariableOptions(filtered), [filtered]);
  const previewValue = pickedName ? previewValueForName(contextVars, pickedName) : undefined;
  const previewLabel = pickedName || "value";

  const addContextVariable = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setManagerError("Enter a variable name.");
      return;
    }
    if (RESERVED_CONTEXT_KEYS.has(trimmed)) {
      setManagerError("That name is reserved.");
      return;
    }
    if (contextVars && Object.prototype.hasOwnProperty.call(contextVars, trimmed)) {
      setManagerError("Variable already exists.");
      onPickName?.(trimmed);
      return;
    }
    if (!onChange) {
      setManagerError("Cannot add variables here.");
      return;
    }
    const nextJson = appendContextVariable(value, trimmed);
    if (!nextJson) {
      setManagerError("Could not add variable.");
      return;
    }
    setManagerError(null);
    setNewName("");
    onChange(nextJson);
    onPickName?.(trimmed);
  };

  return (
    <div className="xblox-variables-picker">
      {resolved.variableManager && onChange ? (
        <form
          className="xblox-variables-picker-manager"
          onSubmit={(event) => {
            event.preventDefault();
            addContextVariable();
          }}
        >
          <input
            className="xblox-variables-picker-manager-name"
            value={newName}
            onChange={(event) => {
              setNewName(event.target.value);
              if (managerError) setManagerError(null);
            }}
            placeholder="New variable name"
            aria-label="New variable name"
            spellCheck={false}
          />
          <button type="submit" className="xblox-variables-picker-manager-add">
            + Add
          </button>
          {managerError ? (
            <p className="xblox-variables-picker-manager-error">{managerError}</p>
          ) : null}
        </form>
      ) : null}
      {resolved.showSearchBar ? (
        <input
          className="xblox-variables-picker-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Filter variables…"
          aria-label="Filter variables"
        />
      ) : null}
      <div className={[
        "xblox-variables-picker-body",
        resolved.showJSONViewer ? "xblox-variables-picker-body--split" : "",
      ].filter(Boolean).join(" ")}>
        <div className="xblox-variables-picker-list pm-scroll" role="listbox" aria-label="Scope variables">
          {groups.length ? groups.map(([group, items]) => (
            <section key={group} className="xblox-variables-picker-group">
              <h4 className="xblox-variables-picker-group-label">{group}</h4>
              {items.map((variable) => (
                <button
                  key={variable.name}
                  type="button"
                  role="option"
                  aria-selected={pickedName === variable.name}
                  className={[
                    "xblox-variables-picker-choice",
                    pickedName === variable.name ? "xblox-variables-picker-choice--active" : "",
                  ].filter(Boolean).join(" ")}
                  title={variable.description || variable.name}
                  onClick={() => onPickName?.(variable.name)}
                  onDoubleClick={() => {
                    onPickName?.(variable.name);
                    onConfirmPick?.(variable.name);
                  }}
                >
                  <code className="xblox-variables-picker-choice-name">${"{" + variable.name + "}"}</code>
                  <span className="xblox-variables-picker-choice-desc">{variable.description || variable.name}</span>
                </button>
              ))}
            </section>
          )) : (
            <p className="xblox-palette-empty">{emptyText}</p>
          )}
        </div>
        {resolved.showJSONViewer ? (
          <div className="xblox-variables-picker-preview">
            <div className="xblox-variables-picker-preview-label">{previewLabel}</div>
            {renderJsonTree && previewValue !== undefined && typeof previewValue === "object" && previewValue !== null ? (
              <div className="xblox-variables-picker-preview-tree">
                {renderJsonTree(previewValue, previewLabel, {
                  rowId: `picker:${previewLabel}`,
                  register: () => {},
                })}
              </div>
            ) : (
              <pre className="xblox-variables-picker-preview-text pm-scroll">{formatPickerPreview(previewValue)}</pre>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function XbloxVariablesEditor({
  value,
  error,
  onChange,
  onApply,
  canEdit,
  inputStyle = defaultInputStyle,
  title = "Root Scope",
  emptyText = "No variables.",
  variableOptions,
  renderJsonTree,
  pickerOptions,
  pickedName,
  onPickName,
  onConfirmPick,
  showActions = true,
  showVariableRowActions = true,
  showKindSelect = true,
  paramByName,
  onLoadOptions,
  onPickPath,
}: XbloxVariablesEditorProps) {
  if (pickerOptions) {
    return (
      <section className="xblox-variables-panel xblox-variables-panel--picker">
        <VariablesPickerPanel
          value={value}
          variableOptions={variableOptions}
          pickerOptions={pickerOptions}
          pickedName={pickedName}
          onPickName={onPickName}
          onConfirmPick={onConfirmPick}
          onChange={pickerOptions?.variableManager ? onChange : undefined}
          emptyText={emptyText}
          renderJsonTree={renderJsonTree}
        />
        {error ? <p className="xblox-root-scope-error">{error}</p> : null}
      </section>
    );
  }

  const parsedContext = readVariables(value);
  const [rows, setRows] = useState<VarRow[]>(() => {
    if (!parsedContext) return [];
    return rowsFromObject(splitContext(parsedContext).variables, [], paramByName);
  });
  const [descriptions, setDescriptions] = useState<Record<string, string>>(() => (
    parsedContext ? readVariableDescriptions(parsedContext) : {}
  ));
  const [publicFlags, setPublicFlags] = useState<Record<string, boolean>>(() => (
    parsedContext ? readVariablePublicFlags(parsedContext) : {}
  ));
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [editingJson, setEditingJson] = useState<Set<string>>(() => new Set());
  const [rawMode, setRawMode] = useState<boolean>(() => readVariables(value) === null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [descPanelRowId, setDescPanelRowId] = useState<string | null>(null);
  const [jsonCopiedRowId, setJsonCopiedRowId] = useState<string | null>(null);
  const lastEmitted = useRef<string | null>(null);
  const focusedRowIdRef = useRef<string | null>(null);
  const jsonHandlesRef = useRef<Record<string, JsonBrowserHandle>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const listScrollHideTimer = useRef<number | null>(null);

  const onListScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    el.classList.add("xblox-variables-list--scrolling");
    if (listScrollHideTimer.current != null) window.clearTimeout(listScrollHideTimer.current);
    listScrollHideTimer.current = window.setTimeout(() => {
      listScrollHideTimer.current = null;
      el.classList.remove("xblox-variables-list--scrolling");
    }, 700);
  }, []);

  useEffect(() => () => {
    if (listScrollHideTimer.current != null) window.clearTimeout(listScrollHideTimer.current);
  }, []);
  const effectiveVariableOptions = useMemo(() => {
    const merged = new Map<string, CommandVariableOption>();
    for (const option of variableOptions || []) {
      if (option.name) merged.set(option.name, option);
    }
    for (const row of rows) {
      const name = row.name.trim();
      if (!name) continue;
      const token = `USER:${name}`;
      if (!merged.has(token)) {
        merged.set(token, {
          name: token,
          group: "User",
          description: descriptions[name] || "User variable from xblox root scope or settings.",
        });
      }
    }
    return Array.from(merged.values());
  }, [descriptions, rows, variableOptions]);

  useEffect(() => {
    if (value === lastEmitted.current) return;
    const parsed = readVariables(value);
    if (parsed) {
      const split = splitContext(parsed);
      setRows((current) => {
        const next = rowsFromObject(split.variables, current, paramByName);
        const focusedId = focusedRowIdRef.current;
        if (!focusedId) return next;
        const prev = current.find((row) => row.id === focusedId);
        if (!prev) return next;
        return next.map((row) => (
          row.id === focusedId ? { ...row, name: prev.name, text: prev.text, kind: prev.kind } : row
        ));
      });
      setDescriptions(readVariableDescriptions(parsed));
      setPublicFlags(readVariablePublicFlags(parsed));
      setRowErrors({});
      setRawMode(false);
    } else {
      setRawMode(true);
    }
  }, [paramByName, value]);

  useEffect(() => {
    const rowsSummary = rows.map((row) => {
      const name = row.name.trim();
      const param = name ? paramByName?.[name] : undefined;
      return {
        name,
        rowKind: row.kind,
        hasParam: !!param,
        paramKind: param ? paramKind(param) : undefined,
        widget: param ? "manifest" : row.kind === "boolean" ? "checkbox" : "text",
      };
    });
    console.info("[xblox-vars] rows", rowsSummary);
  }, [paramByName, rows]);

  const emit = (
    nextRows: VarRow[],
    nextDescriptions = descriptions,
    nextPublicFlags = publicFlags,
  ) => {
    setRows(nextRows);
    setDescriptions(nextDescriptions);
    setPublicFlags(nextPublicFlags);
    const { json, errors } = serializeContext(nextRows, nextDescriptions, nextPublicFlags);
    setRowErrors(errors);
    lastEmitted.current = json;
    onChange(json);
  };

  const patchRow = (id: string, patch: Partial<VarRow>) => {
    const current = rows.find((row) => row.id === id);
    let nextDescriptions = descriptions;
    let nextPublicFlags = publicFlags;
    if (current && patch.name !== undefined) {
      const oldName = current.name.trim();
      const newName = patch.name.trim();
      nextDescriptions = migrateMetadataKey(descriptions, oldName, newName);
      nextPublicFlags = migrateMetadataKey(publicFlags, oldName, newName);
    }
    emit(
      rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
      nextDescriptions,
      nextPublicFlags,
    );
  };

  const changeKind = (id: string, kind: VarKind) =>
    emit(
      rows.map((r) => {
        if (r.id !== id) return r;
        let text = r.text;
        if (kind === "boolean" && text !== "true" && text !== "false") text = "false";
        return { ...r, kind, text };
      }),
    );

  const addRow = () => {
    const names = new Set(rows.map((r) => r.name));
    let name = "newVar";
    for (let i = 1; names.has(name); i += 1) name = `newVar${i}`;
    const id = uid();
    emit([...rows, { id, name, kind: "text", text: "" }]);
    setSelectedRowId(id);
  };

  const deleteRow = (id: string) => {
    const row = rows.find((item) => item.id === id);
    const nextDescriptions = { ...descriptions };
    const nextPublicFlags = { ...publicFlags };
    if (row?.name.trim()) {
      delete nextDescriptions[row.name.trim()];
      delete nextPublicFlags[row.name.trim()];
    }
    emit(rows.filter((item) => item.id !== id), nextDescriptions, nextPublicFlags);
    if (selectedRowId === id) setSelectedRowId(null);
    if (descPanelRowId === id) setDescPanelRowId(null);
  };

  const patchDescription = (name: string, text: string) => {
    const key = name.trim();
    if (!key) return;
    const next = { ...descriptions };
    if (text.trim()) next[key] = text;
    else delete next[key];
    emit(rows, next, publicFlags);
  };

  const patchPublicFlag = (name: string, isPublic: boolean) => {
    const key = name.trim();
    if (!key) return;
    const next = { ...publicFlags };
    if (isPublic) next[key] = true;
    else delete next[key];
    emit(rows, descriptions, next);
    onApply();
  };

  const setJsonEditing = (id: string, editing: boolean) =>
    setEditingJson((prev) => {
      const next = new Set(prev);
      if (editing) next.add(id);
      else next.delete(id);
      return next;
    });

  const registerJsonHandle = useCallback((rowId: string, handle: JsonBrowserHandle | null) => {
    if (handle) jsonHandlesRef.current[rowId] = handle;
    else delete jsonHandlesRef.current[rowId];
  }, []);

  const copyJsonSelection = useCallback((rowId: string) => {
    jsonHandlesRef.current[rowId]?.copySelection();
    setJsonCopiedRowId(rowId);
    window.setTimeout(() => {
      setJsonCopiedRowId((current) => (current === rowId ? null : current));
    }, 1200);
  }, []);

  const enterRawMode = () => {
    const { json } = serializeContext(rows, descriptions, publicFlags);
    lastEmitted.current = json;
    onChange(json);
    setRawMode(true);
    setDescPanelRowId(null);
  };

  const exitRawMode = () => {
    const parsed = readVariables(value);
    if (!parsed) return;
    const split = splitContext(parsed);
    setRows((current) => rowsFromObject(split.variables, current, paramByName));
    setDescriptions(readVariableDescriptions(parsed));
    setPublicFlags(readVariablePublicFlags(parsed));
    setRowErrors({});
    setRawMode(false);
  };

  const descPanelRow = descPanelRowId ? rows.find((row) => row.id === descPanelRowId) : null;
  const descPanelName = descPanelRow?.name.trim() ?? "";
  const descPanelText = descPanelName
    ? resolveRowDescription(descPanelName, descriptions, effectiveVariableOptions)
    : "";

  return (
    <section className={`xblox-variables-panel xblox-root-scope-panel${showKindSelect ? "" : " xblox-variables-panel--params"}`}>
      {(title || showActions) ? (
        <div className="xblox-root-scope-head">
          {title ? <h3>{title}</h3> : null}
          {showActions ? (
            <div className="xblox-variables-actions">
              {canEdit && !rawMode ? (
                <button type="button" className="xblox-variables-add" onClick={addRow} title="Add a variable">
                  + Add
                </button>
              ) : null}
              <button
                type="button"
                className="xblox-variables-rawtoggle"
                onClick={rawMode ? exitRawMode : enterRawMode}
                title={rawMode ? "Edit as a table" : "Edit raw JSON"}
              >
                {rawMode ? "Table" : "Raw"}
              </button>
              {canEdit ? (
                <button type="button" onClick={onApply}>
                  Apply
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {rawMode ? (
        <textarea
          value={value}
          readOnly={!canEdit}
          onChange={(event) => {
            lastEmitted.current = event.target.value;
            onChange(event.target.value);
          }}
          onBlur={onApply}
          rows={12}
          spellCheck={false}
          style={inputStyle}
        />
      ) : (
        <div className={`xblox-variables-body${descPanelRow ? " xblox-variables-body--split" : ""}`}>
          <div ref={listRef} className="xblox-variables-list" onScroll={onListScroll}>
            {rows.length ? (
              rows.map((row) => {
                const rowError = rowErrors[row.id];
                const isJson = row.kind === "json";
                const jsonParsed = isJson ? coerceValue("json", row.text) : null;
                const jsonValid = !!jsonParsed && !jsonParsed.error;
                const showJsonRich = !!renderJsonTree && jsonValid && !editingJson.has(row.id);
                const showPlainJson = !showJsonRich;
                const rowName = row.name.trim();
                const rowParam = rowName ? paramByName?.[rowName] : undefined;
                const siblingValues = Object.fromEntries(
                  rows.flatMap((item) => {
                    const name = item.name.trim();
                    return name ? [[name, coerceValue(item.kind, item.text).value] as const] : [];
                  }),
                );
                const rowLabel = showVariableRowActions
                  ? row.name
                  : resolveParamLabel(rowName, rowParam?.label);
                const rowDescription = rowName
                  ? resolveRowDescription(rowName, descriptions, effectiveVariableOptions)
                  : "";
                const rowPublic = rowName ? publicFlags[rowName] === true : false;
                const selected = selectedRowId === row.id;
                const descOpen = descPanelRowId === row.id;

                return (
                  <div
                    key={row.id}
                    className={[
                      "xblox-variables-item",
                      selected ? "xblox-variables-item--selected" : "",
                      rowError ? "xblox-variables-row--invalid" : "",
                    ].filter(Boolean).join(" ")}
                    onClick={() => setSelectedRowId(row.id)}
                  >
                    <div className="xblox-variables-line">
                      <input
                        className="xblox-variables-name"
                        value={rowLabel}
                        title={rowName && rowLabel !== rowName ? rowName : undefined}
                        readOnly={!canEdit || !showVariableRowActions}
                        placeholder="name"
                        spellCheck={false}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(e) => patchRow(row.id, { name: e.target.value })}
                        onBlur={onApply}
                      />
                      {showKindSelect ? (
                        <select
                          className="xblox-variables-kind"
                          value={row.kind}
                          disabled={!canEdit || !showVariableRowActions}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(e) => changeKind(row.id, e.target.value as VarKind)}
                        >
                          {(Object.keys(KIND_LABELS) as VarKind[]).map((k) => (
                            <option key={k} value={k}>
                              {KIND_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {!isJson ? (
                        <div className="xblox-variables-inlineval">
                          {rowName && rowParam ? (
                            <ManifestParamFields
                              params={[rowParam]}
                              values={siblingValues}
                              variableOptions={effectiveVariableOptions}
                              onPickPath={onPickPath}
                              onLoadOptions={onLoadOptions}
                              inputStyle={inputStyle}
                              onPatch={(patch) => {
                                const next = patch[rowName];
                                const kind = kindFromParam(rowParam) ?? row.kind;
                                patchRow(row.id, { kind, text: toText(kind, next) });
                              }}
                              renderField={({ children }) => children}
                            />
                          ) : row.kind === "boolean" && !hasVariableReference(row.text) ? (
                            <input
                              type="checkbox"
                              className="xblox-variables-bool"
                              checked={row.text === "true"}
                              disabled={!canEdit}
                              onClick={(event) => event.stopPropagation()}
                              onChange={(event) => {
                                patchRow(row.id, { kind: "boolean", text: event.target.checked ? "true" : "false" });
                              }}
                              onBlur={onApply}
                            />
                          ) : (
                            <VariableInputField
                              value={row.text}
                              readOnly={!canEdit}
                              variables={effectiveVariableOptions}
                              onChange={(text) => patchRow(row.id, { text })}
                              onFocus={() => { focusedRowIdRef.current = row.id; }}
                              onBlur={() => {
                                focusedRowIdRef.current = null;
                                onApply();
                              }}
                              inputStyle={inputStyle}
                              placeholder={
                                row.kind === "boolean"
                                  ? "true / false / ${var}"
                                  : row.kind === "number"
                                    ? "0 / ${var}"
                                    : undefined
                              }
                            />
                          )}
                        </div>
                      ) : null}
                      <div
                        className="xblox-variables-row-actions"
                        role="group"
                        aria-label="Variable actions"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {isJson && renderJsonTree ? (
                          <>
                            <div
                              className="xblox-variables-jsonmode"
                              role="group"
                              aria-label="JSON view mode"
                            >
                              <button
                                type="button"
                                className={[
                                  "xblox-variables-jsonmode-btn",
                                  showPlainJson ? "xblox-variables-jsonmode-btn--active" : "",
                                ].filter(Boolean).join(" ")}
                                title="Plain JSON text"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setJsonEditing(row.id, true);
                                }}
                              >
                                Plain
                              </button>
                              <button
                                type="button"
                                className={[
                                  "xblox-variables-jsonmode-btn",
                                  showJsonRich ? "xblox-variables-jsonmode-btn--active" : "",
                                ].filter(Boolean).join(" ")}
                                title="Rich JSON browser"
                                disabled={!jsonValid}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (!jsonValid) return;
                                  setJsonEditing(row.id, false);
                                  requestAnimationFrame(() => jsonHandlesRef.current[row.id]?.focus());
                                }}
                              >
                                Rich
                              </button>
                            </div>
                            {showJsonRich ? (
                              <button
                                type="button"
                                className="xblox-variables-icon-btn"
                                title="Copy value at selected path"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  copyJsonSelection(row.id);
                                }}
                              >
                                {jsonCopiedRowId === row.id ? (
                                  <Check size={14} strokeWidth={1.8} aria-hidden="true" />
                                ) : (
                                  <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                                )}
                              </button>
                            ) : null}
                          </>
                        ) : null}
                        {canEdit && showVariableRowActions ? (
                          <button
                            type="button"
                            className={[
                              "xblox-variables-icon-btn",
                              "xblox-variables-icon-btn--visibility",
                              rowPublic ? "xblox-variables-icon-btn--public" : "",
                            ].filter(Boolean).join(" ")}
                            title={rowPublic ? "Public — click to make private" : "Private — click to make public"}
                            aria-pressed={rowPublic}
                            disabled={!rowName}
                            onClick={(event) => {
                              event.stopPropagation();
                              patchPublicFlag(rowName, !rowPublic);
                            }}
                          >
                            {rowPublic ? (
                              <Globe size={14} strokeWidth={1.8} aria-hidden="true" />
                            ) : (
                              <Lock size={14} strokeWidth={1.8} aria-hidden="true" />
                            )}
                          </button>
                        ) : null}
                        {canEdit && showVariableRowActions ? (
                          <button
                            type="button"
                            className={[
                              "xblox-variables-icon-btn",
                              descOpen ? "xblox-variables-icon-btn--active" : "",
                            ].filter(Boolean).join(" ")}
                            title={`Settings for ${row.name || "variable"}`}
                            aria-pressed={descOpen}
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedRowId(row.id);
                              setDescPanelRowId((current) => (current === row.id ? null : row.id));
                            }}
                          >
                            <Settings size={14} strokeWidth={1.8} aria-hidden="true" />
                          </button>
                        ) : null}
                        {!showVariableRowActions ? (
                          <button
                            type="button"
                            className={[
                              "xblox-variables-icon-btn",
                              descOpen ? "xblox-variables-icon-btn--active" : "",
                            ].filter(Boolean).join(" ")}
                            title={rowDescription || "No description"}
                            aria-pressed={descOpen}
                            aria-label={rowDescription ? `Help: ${row.name}` : `Help: ${row.name || "variable"}`}
                            disabled={!rowName}
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedRowId(row.id);
                              setDescPanelRowId((current) => (current === row.id ? null : row.id));
                            }}
                          >
                            <CircleHelp size={14} strokeWidth={1.8} aria-hidden="true" />
                          </button>
                        ) : null}
                        {canEdit && showVariableRowActions ? (
                          <button
                            type="button"
                            className="xblox-variables-icon-btn xblox-variables-icon-btn--delete"
                            title={`Delete ${row.name || "variable"}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              deleteRow(row.id);
                            }}
                          >
                            <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {rowDescription && showVariableRowActions ? (
                      <div className="xblox-variables-row-meta">
                        <div className="xblox-variables-desc-preview" title={rowDescription}>
                          {rowDescription}
                        </div>
                      </div>
                    ) : null}

                    {isJson ? (
                      <div className="xblox-variables-jsonrow">
                        {showJsonRich ? (
                          <div className="xblox-variables-json xblox-variables-json--tree">
                            {renderJsonTree!(jsonParsed!.value, row.name || "value", {
                              rowId: row.id,
                              register: (handle) => registerJsonHandle(row.id, handle),
                            })}
                          </div>
                        ) : (
                          <>
                            {!jsonValid && row.text.trim() ? (
                              <p className="xblox-variables-json-invalid">Invalid JSON — fix in plain mode to browse.</p>
                            ) : null}
                            <VariableTextField
                              value={row.text}
                              readOnly={!canEdit}
                              variables={effectiveVariableOptions}
                              rows={Math.min(12, Math.max(3, row.text.split("\n").length))}
                              inputStyle={inputStyle}
                              className="pm-scroll"
                              onChange={(text) => patchRow(row.id, { text })}
                              onFocus={() => { focusedRowIdRef.current = row.id; }}
                              onBlur={() => {
                                focusedRowIdRef.current = null;
                                onApply();
                              }}
                            />
                          </>
                        )}
                      </div>
                    ) : null}
                    {rowError ? <span className="xblox-variables-rowerror">{rowError}</span> : null}
                  </div>
                );
              })
            ) : (
              <p className="xblox-palette-empty">{emptyText} {canEdit && showActions ? "Use + Add to create one." : ""}</p>
            )}
          </div>

          {descPanelRow ? (
            <div className={[
              "xblox-variables-desc-panel",
              showVariableRowActions ? "" : "xblox-variables-desc-panel--readonly",
            ].filter(Boolean).join(" ")}>
              <label className="xblox-variables-desc-label">
                {showVariableRowActions ? "Description" : "Help"}
                {descPanelName ? <span className="xblox-variables-desc-target">{descPanelName}</span> : null}
              </label>
              {showVariableRowActions ? (
                <textarea
                  className="xblox-variables-desc-textarea"
                  value={descPanelName ? (descriptions[descPanelName] ?? "") : ""}
                  readOnly={!canEdit || !descPanelName}
                  rows={4}
                  spellCheck
                  placeholder={descPanelName ? "Describe this variable…" : "Name the variable first."}
                  onChange={(event) => patchDescription(descPanelName, event.target.value)}
                  onBlur={onApply}
                />
              ) : (
                <p className="xblox-variables-desc-readout">
                  {descPanelText || "No description."}
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
      {error ? <p className="xblox-root-scope-error">{error}</p> : null}
    </section>
  );
}

