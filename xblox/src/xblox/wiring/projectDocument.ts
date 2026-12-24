import type { BlockNode } from "@/schema/blocks-file";
import type { BlockManifestParam } from "@pm/shared/xblox/manifest";
import type { BlockManifestOutput } from "@pm/shared/xblox/manifest";
import { paramKind } from "@pm/shared/xblox/manifest";
import {
  wiringTypeMismatchMessage,
} from "@pm/shared/xblox/wiringKindCompatibility";
import type { NativePaletteBlock } from "@/xblox/react/xblox-builder";
import { formatWiringParamValue, resolveWiringParamPresentation } from "./paramDisplayValue";
import type {
  WiringBinding,
  WiringDiagnostic,
  WiringEdge,
  WiringInputPort,
  WiringNode,
  WiringOutputPort,
  WiringProjection,
  WiringScopeVariable,
} from "./types";
import {
  collectUsedScopeVariables,
  scopeInputPortId,
  scopeOutputPortId,
  scopeVariableNodeId,
} from "./scopeVariables";
import { wiringBlockDepth } from "./blockPathDepth";
import {
  WIRING_EXECUTION_SOURCE_HANDLE,
  WIRING_EXECUTION_TARGET_HANDLE,
} from "./wiringFlowConstants";

const EXCLUDED_KINDS = new Set(["stdout"]);
const OUTPUT_PARAM_GROUPS = new Set(["output"]);
const OUTPUT_PARAM_NAMES = new Set(["storeAs", "storeVariable", "storeResult"]);

type ManifestLookup = Map<string, NativePaletteBlock>;

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function childrenArray(record: Record<string, unknown>, key: string): BlockNode[] {
  return Array.isArray(record[key]) ? record[key] as BlockNode[] : [];
}

function blockKind(block: BlockNode): string {
  const record = objectRecord(block);
  return typeof record?.kind === "string" ? record.kind : "";
}

function stableBlockId(block: BlockNode, path: string): string {
  const record = objectRecord(block);
  return typeof record?.blockId === "string" && record.blockId.trim()
    ? record.blockId
    : path;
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
      kind,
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

function isBindableParam(param: BlockManifestParam): boolean {
  if (param.hidden) return false;
  if (param.group && OUTPUT_PARAM_GROUPS.has(param.group)) return false;
  if (OUTPUT_PARAM_NAMES.has(param.name)) return false;
  return true;
}

function defaultLabel(block: BlockNode, manifest?: NativePaletteBlock): string {
  if (manifest?.label) return manifest.label;
  const record = objectRecord(block);
  const kind = blockKind(block);
  if (kind === "runScript" && typeof record?.method === "string") return record.method;
  if (kind === "command") return "command";
  return kind || "block";
}

function defaultOutputs(kind: string, block: BlockNode, manifest?: NativePaletteBlock): WiringOutputPort[] {
  const manifestOutputs = manifest?.outputs;
  if (manifestOutputs?.length) {
    const record = objectRecord(block);
    const storeAs = typeof record?.storeAs === "string" && record.storeAs ? record.storeAs : undefined;
    return manifestOutputs.map((output: BlockManifestOutput) => {
      const exportBase = output.exportFromParam && typeof record?.[output.exportFromParam] === "string"
        ? (record[output.exportFromParam] as string).trim()
        : "";
      const parameterExportName = exportBase && exportBase !== "PREVIOUS"
        ? `${exportBase}${output.exportSuffix ?? ""}`
        : undefined;
      return {
        id: output.slot,
        slot: output.slot,
        label: output.label ?? output.slot,
        kind: typeof output.kind === "string" ? output.kind : "json_value",
        primary: output.primary,
        writesPrevious: output.writesPrevious,
        scopeExport: output.scopeExport,
        exportName: output.exportName ?? parameterExportName ?? (output.primary ? storeAs : undefined),
        exportFromParam: output.exportFromParam,
        exportSuffix: output.exportSuffix,
        conditional: output.conditional,
        dynamic: output.dynamic,
        supportedKinds: output.supportedKinds,
      };
    });
  }

  const record = objectRecord(block);
  const storeAs = typeof record?.storeAs === "string" && record.storeAs ? record.storeAs : undefined;
  const outputs: WiringOutputPort[] = [{
    id: "result",
    slot: "result",
    label: "result",
    kind: "json_value",
    primary: true,
    exportName: storeAs,
  }];
  if (manifest?.params) {
    for (const param of manifest.params) {
      if (!OUTPUT_PARAM_GROUPS.has(param.group ?? "") && !OUTPUT_PARAM_NAMES.has(param.name)) continue;
      if (param.name === "storeAs" || param.name === "storeVariable" || param.name === "storeResult") continue;
    }
  }
  void kind;
  return outputs;
}

function inputPortsForBlock(
  block: BlockNode,
  path: string,
  manifest?: NativePaletteBlock,
): WiringInputPort[] {
  const bindings = readBindings(block);
  const record = objectRecord(block) ?? {};
  const params = manifest?.params ?? [];
  const bindable = params.filter(isBindableParam);
  if (!bindable.length) return [];

  return bindable.map((param) => {
    const paramName = param.name;
    const rawValue = record[paramName];
    const presentation = resolveWiringParamPresentation(param, rawValue, bindings[paramName]);
    const declaresPrevious = param.uses_previous || param.source === "previous";
    const usesImplicitPrevious = declaresPrevious && (
      rawValue === undefined
      || rawValue === null
      || (typeof rawValue === "string"
        && (!rawValue.trim() || rawValue.trim() === "PREVIOUS"))
    );
    return {
      id: `${path}:in:${paramName}`,
      param: paramName,
      label: typeof param.label === "string" && param.label.trim() ? param.label : undefined,
      group: param.group,
      kind: paramKind(param),
      required: param.required,
      usesPrevious: usesImplicitPrevious,
      binding: bindings[paramName],
      displayValue: presentation.displayValue,
      valueState: presentation.valueState,
      tooltip: presentation.tooltip,
    };
  });
}

function outputPortsForBlock(block: BlockNode, path: string, manifest?: NativePaletteBlock): WiringOutputPort[] {
  const kind = blockKind(block);
  return defaultOutputs(kind, block, manifest).map((port) => ({
    ...port,
    id: `${path}:out:${port.slot}`,
  }));
}

export type FlatDocumentBlock = {
  path: string;
  block: BlockNode;
  kind: string;
};

export function flattenDocumentBlocks(blocks: readonly BlockNode[]): FlatDocumentBlock[] {
  const flat: FlatDocumentBlock[] = [];

  const emitList = (items: readonly BlockNode[], listPath: string, inLoop: boolean) => {
    for (let i = 0; i < items.length; i += 1) {
      const block = items[i];
      const record = objectRecord(block);
      if (!record) continue;
      const kind = blockKind(block);
      if (EXCLUDED_KINDS.has(kind)) continue;
      const path = listPath ? `${listPath}/${i}` : String(i);

      if (kind === "if") {
        let first = true;
        for (; i < items.length; i += 1) {
          const member = items[i];
          const memberRecord = objectRecord(member);
          const memberKind = blockKind(member);
          if (!first && memberKind !== "elseIf" && memberKind !== "else") break;
          const memberPath = listPath ? `${listPath}/${i}` : String(i);
          if (EXCLUDED_KINDS.has(memberKind)) {
            first = false;
            continue;
          }
          if (memberKind === "if" || memberKind === "elseIf") {
            flat.push({ path: memberPath, block: member, kind: memberKind });
            emitList(
              childrenArray(memberRecord ?? {}, memberKind === "if" ? "consequent" : "items"),
              memberKind === "if" ? `${memberPath}/consequent` : `${memberPath}/items`,
              inLoop,
            );
          } else {
            flat.push({ path: memberPath, block: member, kind: memberKind });
            emitList(childrenArray(memberRecord ?? {}, "items"), `${memberPath}/items`, inLoop);
            i += 1;
            break;
          }
          first = false;
        }
        i -= 1;
        continue;
      }

      if (kind === "switch") {
        flat.push({ path, block, kind });
        const switchItems = childrenArray(record, "items");
        switchItems.forEach((item, index) => {
          const itemRecord = objectRecord(item) ?? {};
          emitList(childrenArray(itemRecord, "consequent"), `${path}/items/${index}/consequent`, inLoop);
        });
        continue;
      }

      if (kind === "while" || kind === "for") {
        flat.push({ path, block, kind });
        emitList(childrenArray(record, "items"), `${path}/items`, true);
        continue;
      }

      if (kind === "break" && inLoop) {
        flat.push({ path, block, kind });
        continue;
      }

      flat.push({ path, block, kind });
      emitList(childrenArray(record, "items"), `${path}/items`, inLoop);
    }
  };

  emitList(blocks, "", false);
  return flat;
}

function manifestLookup(nativePalette: readonly NativePaletteBlock[]): ManifestLookup {
  return new Map(nativePalette.map((entry) => [entry.kind, entry]));
}

function projectBindingEdges(
  nodes: WiringNode[],
  diagnostics: WiringDiagnostic[],
): WiringEdge[] {
  const byBlockId = new Map(nodes.map((node) => [node.blockId, node]));
  const edges: WiringEdge[] = [];

  const annotateMismatch = (
    edge: WiringEdge,
    sourceKind: string | undefined,
    targetKind: string | undefined,
    supportedKinds?: string[],
  ) => {
    const message = wiringTypeMismatchMessage(sourceKind, targetKind, { sourceSupportedKinds: supportedKinds });
    if (!message) return edge;
    diagnostics.push({
      severity: "warning",
      code: "type_mismatch",
      message,
      path: edge.targetNodePath,
      param: paramFromPortId(edge.targetPortId) ?? undefined,
    });
    return {
      ...edge,
      diagnostic: message,
      typeMismatch: true,
    };
  };

  for (const node of nodes) {
    for (const input of node.inputs) {
      const binding = input.binding;
      if (!binding || binding.kind === "previous") continue;

      if (binding.kind === "scopeVariable") {
        continue;
      }

      if (binding.kind === "blockOutput") {
        const sourceBlockId = binding.blockId ?? "";
        const sourceNode = byBlockId.get(sourceBlockId);
        const outputSlot = binding.output ?? "result";
        const sourcePortId = sourceNode ? `${sourceNode.path}:out:${outputSlot}` : "";
        if (!sourceNode) {
          diagnostics.push({
            severity: "error",
            code: "missing_source",
            message: `Binding for ${input.param} references unknown block ${sourceBlockId || "(empty)"}`,
            path: node.path,
            param: input.param,
          });
          continue;
        }
        const sourcePort = sourceNode.outputs.find((port) => port.slot === outputSlot);
        if (!sourcePort) {
          diagnostics.push({
            severity: "error",
            code: "missing_output",
            message: `Binding for ${input.param} references missing output ${outputSlot}`,
            path: node.path,
            param: input.param,
          });
          continue;
        }
        edges.push(annotateMismatch({
          id: `${sourcePort.id}->${input.id}`,
          kind: "binding",
          sourceNodePath: sourceNode.path,
          sourcePortId: sourcePort.id,
          targetNodePath: node.path,
          targetPortId: input.id,
          deletable: true,
          deleteAction: {
            kind: "binding",
            blockPath: node.path,
            param: input.param,
          },
        }, sourcePort.kind, input.kind, sourcePort.supportedKinds));
      }
    }
  }

  return edges;
}

function projectPreviousEdges(nodes: WiringNode[]): WiringEdge[] {
  const edges: WiringEdge[] = [];
  for (let index = 1; index < nodes.length; index += 1) {
    const node = nodes[index];
    const previous = nodes[index - 1];
    const previousResult = previous.outputs.find((port) => port.primary || port.slot === "result");
    if (!previousResult) continue;

    for (const input of node.inputs) {
      if (!input.usesPrevious) continue;
      if (input.binding && input.binding.kind !== "previous") continue;
      edges.push({
        id: `${previousResult.id}->${input.id}:previous`,
        kind: "previous",
        sourceNodePath: previous.path,
        sourcePortId: previousResult.id,
        targetNodePath: node.path,
        targetPortId: input.id,
      });
    }
  }
  return edges;
}

function paramFromPortId(portId: string): string | null {
  const index = portId.lastIndexOf(":in:");
  if (index < 0) return null;
  return portId.slice(index + 4) || null;
}

function annotateInputBindingMismatches(
  nodes: WiringNode[],
  scopeVariables: WiringScopeVariable[],
): void {
  const byBlockId = new Map(nodes.map((node) => [node.blockId, node]));

  for (const node of nodes) {
    for (const input of node.inputs) {
      const binding = input.binding;
      if (!binding || binding.kind === "previous") continue;

      let sourceKind: string | undefined;
      let supportedKinds: string[] | undefined;

      if (binding.kind === "blockOutput") {
        const source = byBlockId.get(binding.blockId ?? "");
        const slot = binding.output ?? "result";
        const output = source?.outputs.find((port) => port.slot === slot);
        sourceKind = output?.kind;
        supportedKinds = output?.supportedKinds;
      } else if (binding.kind === "scopeVariable") {
        const scope = scopeVariables.find((entry) => entry.name === binding.variable);
        sourceKind = scope?.type;
      }

      const message = wiringTypeMismatchMessage(sourceKind, input.kind, { sourceSupportedKinds: supportedKinds });
      if (message) input.typeMismatch = message;
    }
  }
}

export type ProjectDocumentOptions = {
  /** Include read-only execution-order and output-to-scope-write overlays. */
  completeFlow?: boolean;
};

function projectExecutionEdges(nodes: WiringNode[]): WiringEdge[] {
  const siblingsByList = new Map<string, WiringNode[]>();

  for (const node of nodes) {
    const segments = node.path.split("/");
    segments.pop();
    const listPath = segments.join("/");
    const siblings = siblingsByList.get(listPath) ?? [];
    siblings.push(node);
    siblingsByList.set(listPath, siblings);
  }

  const edges: WiringEdge[] = [];
  for (const siblings of siblingsByList.values()) {
    for (let index = 1; index < siblings.length; index += 1) {
      const source = siblings[index - 1];
      const target = siblings[index];
      edges.push({
        id: `execution:${source.path}->${target.path}`,
        kind: "execution",
        sourceNodePath: source.path,
        sourcePortId: WIRING_EXECUTION_SOURCE_HANDLE,
        targetNodePath: target.path,
        targetPortId: WIRING_EXECUTION_TARGET_HANDLE,
      });
    }
  }
  return edges;
}

function projectScopeWriteEdges(
  nodes: WiringNode[],
  scopeVariables: WiringScopeVariable[],
  context: Record<string, unknown>,
): WiringEdge[] {
  const variableById = new Map(scopeVariables.map((variable) => [variable.id, variable]));
  const edges: WiringEdge[] = [];

  for (const node of nodes) {
    for (const output of node.outputs) {
      const variableName = output.exportName?.trim();
      if (!variableName) continue;

      const scopeId = scopeVariableNodeId(variableName);
      if (!variableById.has(scopeId)) {
        const contextValue = context[variableName];
        const variable: WiringScopeVariable = {
          id: scopeId,
          name: variableName,
          type: output.kind ?? "unknown",
          group: Object.prototype.hasOwnProperty.call(context, variableName) ? "Context" : "Scope",
          displayValue: formatWiringParamValue(contextValue) ?? undefined,
        };
        variableById.set(scopeId, variable);
        scopeVariables.push(variable);
      }

      edges.push({
        id: `scope-write:${output.id}->${scopeId}`,
        kind: "scopeWrite",
        sourceNodePath: node.path,
        sourcePortId: output.id,
        targetNodePath: scopeId,
        targetPortId: scopeInputPortId(scopeId),
      });
    }
  }

  return edges;
}

export function projectDocument(
  blocks: readonly BlockNode[],
  nativePalette: readonly NativePaletteBlock[] = [],
  context: Record<string, unknown> = {},
  options: ProjectDocumentOptions = {},
): WiringProjection {
  const lookup = manifestLookup(nativePalette);
  const diagnostics: WiringDiagnostic[] = [];
  const flat = flattenDocumentBlocks(blocks);
  const { variables: collectedScopeVariables, refs: scopeRefs } = collectUsedScopeVariables(flat, lookup, context);
  const scopeVariables = [...collectedScopeVariables];

  const nodes: WiringNode[] = flat.map(({ path, block, kind }) => {
    const manifest = lookup.get(kind);
    if (!manifest && kind === "runScript") {
      const record = objectRecord(block);
      const method = typeof record?.method === "string" ? record.method : "";
      if (method && !lookup.has(method)) {
        diagnostics.push({
          severity: "warning",
          code: "missing_manifest",
          message: `No manifest for runScript method ${method}`,
          path,
        });
      }
    } else if (!manifest && !["if", "elseIf", "else", "switch", "for", "while", "break", "log", "setVariable", "getVariable", "command"].includes(kind)) {
      diagnostics.push({
        severity: "warning",
        code: "missing_manifest",
        message: `No manifest for block kind ${kind}`,
        path,
      });
    }

    const manifestEntry = manifest ?? (kind === "runScript"
      ? lookup.get(typeof objectRecord(block)?.method === "string" ? objectRecord(block)!.method as string : "")
      : undefined);

    return {
      blockId: stableBlockId(block, path),
      path,
      kind,
      label: defaultLabel(block, manifestEntry),
      enabled: objectRecord(block)?.enabled !== false,
      depth: wiringBlockDepth(path),
      inputs: inputPortsForBlock(block, path, manifestEntry),
      outputs: outputPortsForBlock(block, path, manifestEntry),
    };
  });

  annotateInputBindingMismatches(nodes, scopeVariables);

  const bindingEdges = projectBindingEdges(nodes, diagnostics);
  const previousEdges = projectPreviousEdges(nodes);
  const scopeEdges: WiringEdge[] = [];
  const seenScopeEdges = new Set<string>();
  const byPath = new Map(nodes.map((node) => [node.path, node]));
  for (const ref of scopeRefs) {
    const edgeId = `${scopeOutputPortId(ref.scopeId)}->${ref.targetPortId}`;
    if (seenScopeEdges.has(edgeId)) continue;
    seenScopeEdges.add(edgeId);
    const param = paramFromPortId(ref.targetPortId);
    const targetNode = byPath.get(ref.targetPath);
    const targetInput = targetNode?.inputs.find((port) => port.id === ref.targetPortId || port.param === param);
    const scope = scopeVariables.find((entry) => entry.id === ref.scopeId);
    let edge: WiringEdge = {
      id: edgeId,
      kind: "scope",
      sourceNodePath: ref.scopeId,
      sourcePortId: scopeOutputPortId(ref.scopeId),
      targetNodePath: ref.targetPath,
      targetPortId: ref.targetPortId,
      deletable: ref.deletable === true && !!param,
      deleteAction: ref.deletable && param
        ? { kind: "binding", blockPath: ref.targetPath, param }
        : undefined,
    };
    const mismatch = wiringTypeMismatchMessage(scope?.type, targetInput?.kind);
    if (mismatch) {
      diagnostics.push({
        severity: "warning",
        code: "type_mismatch",
        message: mismatch,
        path: ref.targetPath,
        param: param ?? undefined,
      });
      edge = { ...edge, diagnostic: mismatch, typeMismatch: true };
      if (targetInput) targetInput.typeMismatch = mismatch;
    }
    scopeEdges.push(edge);
  }

  const completeFlowEdges = options.completeFlow
    ? [
        ...projectScopeWriteEdges(nodes, scopeVariables, context),
        ...projectExecutionEdges(nodes),
      ]
    : [];

  return {
    nodes,
    scopeVariables,
    edges: [...scopeEdges, ...bindingEdges, ...previousEdges, ...completeFlowEdges],
    diagnostics,
  };
}
