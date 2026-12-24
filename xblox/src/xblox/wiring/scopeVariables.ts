import { paramKind } from "@pm/shared/xblox/manifest";
import type { BlockNode } from "@/schema/blocks-file";
import type { NativePaletteBlock } from "@/xblox/react/xblox-builder";
import type { WiringBinding, WiringScopeVariable } from "./types";
import { formatWiringParamValue } from "./paramDisplayValue";

const VAR_REF_RE = /\$\{([^}]+)\}/g;
const RESERVED_SCOPE_NAMES = new Set(["PREVIOUS"]);
const TEMPLATE_LABEL_MAX = 42;

export function scopeVariableNodeId(name: string): string {
  return `scope:${name}`;
}

export function scopeTemplateNodeId(targetPath: string, param: string): string {
  return `scope:tpl:${targetPath}:${param}`;
}

export function scopeOutputPortId(scopeId: string): string {
  return `${scopeId}:out`;
}

export function scopeInputPortId(scopeId: string): string {
  return `${scopeId}:in`;
}

export function scopeVariableOutputPortId(name: string): string {
  return scopeOutputPortId(scopeVariableNodeId(name));
}

export function isWiringScopeNodeId(nodeId: string): boolean {
  return nodeId.startsWith("scope:");
}

export function stripScopeNodeSideSuffix(nodeId: string): string {
  if (nodeId.endsWith("#in")) return nodeId.slice(0, -3);
  if (nodeId.endsWith("#out")) return nodeId.slice(0, -4);
  return nodeId;
}

export function isScopeTemplateNodeId(nodeId: string): boolean {
  return stripScopeNodeSideSuffix(nodeId).startsWith("scope:tpl:");
}

export function scopeVariableNameFromNodeId(nodeId: string): string | null {
  const base = stripScopeNodeSideSuffix(nodeId);
  if (!base.startsWith("scope:") || base.startsWith("scope:tpl:")) return null;
  const name = base.slice("scope:".length);
  return name || null;
}

export function isScopeOutputHandle(portId: string): boolean {
  return portId.startsWith("scope:") && portId.endsWith(":out") && !portId.includes(":out:");
}

export function isScopeInputHandle(portId: string): boolean {
  return portId.startsWith("scope:") && portId.endsWith(":in") && !portId.includes(":in:");
}

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function inferValueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "json";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (typeof value === "object") return "json";
  if (typeof value === "string") return "string";
  return "unknown";
}

function readContextValue(name: string, context: Record<string, unknown>): unknown {
  const parts = name.split(".").map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return undefined;
  let cursor: unknown = context;
  for (const part of parts) {
    const record = objectRecord(cursor);
    if (!record || !(part in record)) return undefined;
    cursor = record[part];
  }
  return cursor;
}

function extractVarNames(value: string): string[] {
  const names: string[] = [];
  for (const match of value.matchAll(VAR_REF_RE)) {
    const name = match[1]?.trim();
    if (name && !RESERVED_SCOPE_NAMES.has(name)) names.push(name);
  }
  return names;
}

function truncateTemplateLabel(template: string): string {
  const compact = template.replace(/\s+/g, " ").trim();
  if (compact.length <= TEMPLATE_LABEL_MAX) return compact;
  return `${compact.slice(0, TEMPLATE_LABEL_MAX - 1)}…`;
}

type StringUsage =
  | { kind: "none" }
  | { kind: "single"; varName: string }
  | { kind: "composite"; template: string; vars: string[] };

function classifyStringUsage(value: string): StringUsage {
  const vars = extractVarNames(value);
  if (!vars.length) return { kind: "none" };
  if (vars.length === 1 && value.trim() === `\${${vars[0]}}`) {
    return { kind: "single", varName: vars[0] };
  }
  if (vars.length >= 2) {
    return { kind: "composite", template: value, vars };
  }
  return { kind: "single", varName: vars[0] };
}

function manifestForKind(
  kind: string,
  block: BlockNode,
  lookup: Map<string, NativePaletteBlock>,
): NativePaletteBlock | undefined {
  const direct = lookup.get(kind);
  if (direct) return direct;
  if (kind !== "runScript") return undefined;
  const method = typeof objectRecord(block)?.method === "string" ? objectRecord(block)!.method as string : "";
  return method ? lookup.get(method) : undefined;
}

export type ScopeVariableRef = {
  scopeId: string;
  displayName: string;
  type: string;
  targetPath: string;
  targetPortId: string;
  composite?: boolean;
  members?: string[];
  deletable?: boolean;
};

export function collectUsedScopeVariables(
  flat: Array<{ path: string; block: BlockNode; kind: string }>,
  lookup: Map<string, NativePaletteBlock>,
  context: Record<string, unknown> = {},
): { variables: WiringScopeVariable[]; refs: ScopeVariableRef[] } {
  const variableById = new Map<string, WiringScopeVariable>();
  const refs: ScopeVariableRef[] = [];

  const ensureSingleVar = (name: string) => {
    const id = scopeVariableNodeId(name);
    if (variableById.has(id)) return id;
    const contextValue = readContextValue(name, context);
    const type = contextValue !== undefined ? inferValueType(contextValue) : "unknown";
    const displayValue = formatWiringParamValue(contextValue) ?? undefined;
    const isRootContext = !name.includes(".") && Object.prototype.hasOwnProperty.call(context, name);
    variableById.set(id, {
      id,
      name,
      type,
      group: isRootContext ? "Context" : "Scope",
      displayValue,
    });
    return id;
  };

  const ensureTemplateVar = (
    targetPath: string,
    paramName: string,
    template: string,
    members: string[],
  ) => {
    const id = scopeTemplateNodeId(targetPath, paramName);
    if (!variableById.has(id)) {
      variableById.set(id, {
        id,
        name: truncateTemplateLabel(template),
        fullLabel: template,
        type: "template",
        group: "Scope",
        template: true,
        members,
      });
    }
    return id;
  };

  const addSingleRef = (
    name: string,
    targetPath: string,
    targetPortId: string,
    deletable = false,
  ) => {
    const scopeId = ensureSingleVar(name);
    refs.push({
      scopeId,
      displayName: name,
      type: variableById.get(scopeId)?.type ?? "unknown",
      targetPath,
      targetPortId,
      deletable,
    });
  };

  const addCompositeRef = (
    template: string,
    members: string[],
    targetPath: string,
    targetPortId: string,
    paramName: string,
  ) => {
    const scopeId = ensureTemplateVar(targetPath, paramName, template, members);
    refs.push({
      scopeId,
      displayName: truncateTemplateLabel(template),
      type: "template",
      targetPath,
      targetPortId,
      composite: true,
      members,
    });
  };

  for (const { path, block, kind } of flat) {
    const record = objectRecord(block) ?? {};
    const manifest = manifestForKind(kind, block, lookup);
    const bindings = readBindings(block);

    for (const [paramName, binding] of Object.entries(bindings)) {
      if (binding.kind === "scopeVariable" && binding.variable) {
        addSingleRef(binding.variable, path, `${path}:in:${paramName}`, true);
      }
    }

    const params = manifest?.params ?? [];
    for (const param of params) {
      if (param.hidden) continue;
      const paramName = param.name;
      const portId = `${path}:in:${paramName}`;
      const explicit = bindings[paramName];

      if (!explicit && param.source === "variable" && typeof param.source_ref === "string" && param.source_ref.trim()) {
        addSingleRef(param.source_ref, path, portId);
      }

      if (paramKind(param) === "variable_ref") {
        const raw = record[paramName];
        if (typeof raw === "string" && raw.trim()) addSingleRef(raw.trim(), path, portId);
      }

      const value = record[paramName];
      if (typeof value === "string" && value.includes("${")) {
        const usage = classifyStringUsage(value);
        if (usage.kind === "single") {
          addSingleRef(usage.varName, path, portId);
        } else if (usage.kind === "composite") {
          addCompositeRef(value, usage.vars, path, portId, paramName);
        }
      }
      if (Array.isArray(value)) {
        for (const entry of value) {
          if (typeof entry !== "string" || !entry.includes("${")) continue;
          const usage = classifyStringUsage(entry);
          if (usage.kind === "single") {
            addSingleRef(usage.varName, path, portId);
          } else if (usage.kind === "composite") {
            addCompositeRef(entry, usage.vars, path, portId, paramName);
          }
        }
      }
    }

    // Manifest-less / extra string fields still produce scope links.
    const seenParams = new Set(params.map((param) => param.name));
    for (const [field, value] of Object.entries(record)) {
      if (seenParams.has(field) || field === "kind" || field === "blockId" || field === "bindings") {
        continue;
      }
      if (typeof value !== "string" || !value.includes("${")) continue;
      const portId = `${path}:in:${field}`;
      const usage = classifyStringUsage(value);
      if (usage.kind === "single") addSingleRef(usage.varName, path, portId);
      else if (usage.kind === "composite") addCompositeRef(value, usage.vars, path, portId, field);
    }
  }

  return {
    variables: [...variableById.values()].sort((a, b) => a.name.localeCompare(b.name)),
    refs,
  };
}

function readBindings(block: BlockNode): Record<string, WiringBinding> {
  const record = objectRecord(block);
  const raw = record?.bindings;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, WiringBinding> = {};
  for (const [param, value] of Object.entries(raw as Record<string, unknown>)) {
    const binding = objectRecord(value);
    const kind = typeof binding?.kind === "string" ? binding.kind : "";
    if (
      kind !== "blockOutput"
      && kind !== "scopeVariable"
      && kind !== "previous"
      && kind !== "parameterOperation"
    ) {
      continue;
    }
    out[param] = {
      kind: kind as WiringBinding["kind"],
      blockId: typeof binding?.blockId === "string" ? binding.blockId : undefined,
      output: typeof binding?.output === "string" ? binding.output : undefined,
      variable: typeof binding?.variable === "string"
        ? binding.variable
        : typeof binding?.name === "string"
          ? binding.name
          : undefined,
      operation: objectRecord(binding?.operation) ?? undefined,
    };
  }
  return out;
}
