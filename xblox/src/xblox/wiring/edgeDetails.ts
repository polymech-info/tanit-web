import { resolveParamLabel } from "@pm/shared/xblox/paramLabel";
import { edgeIsBindingRemovable, edgeIsRemovable } from "./edgeDeleteAction";
import type { WiringEdge, WiringEdgeKind, WiringProjection } from "./types";
export type WiringLinkEndpoint = {
  nodeLabel: string;
  nodeKind?: string;
  portLabel: string;
  portKind: string;
};

export type WiringLinkDetails = {
  edgeKind: WiringEdgeKind;
  edgeKindLabel: string;
  source: WiringLinkEndpoint;
  target: WiringLinkEndpoint;
  deletable: boolean;
  removable: boolean;
  readOnly?: boolean;
  typeMismatch?: string;
  readOnlyReason?: string;
};

const EDGE_KIND_LABEL: Record<WiringEdgeKind, string> = {
  scope: "Scope",
  scopeWrite: "Scope write",
  binding: "Binding",
  previous: "PREVIOUS",
  execution: "Execution order",
};

function parseInputParam(portId: string): string | null {
  const index = portId.lastIndexOf(":in:");
  if (index < 0) return null;
  return portId.slice(index + 4) || null;
}

function parseOutputSlot(portId: string): string | null {
  const index = portId.lastIndexOf(":out:");
  if (index < 0) return null;
  return portId.slice(index + 5) || null;
}

function findBlockNode(projection: WiringProjection, path: string) {
  return projection.nodes.find((node) => node.path === path);
}

function findScopeVariable(projection: WiringProjection, scopeId: string) {
  return projection.scopeVariables.find((entry) => entry.id === scopeId);
}

function resolveSourceEndpoint(
  projection: WiringProjection,
  edge: WiringEdge,
): WiringLinkEndpoint {
  if (edge.sourceNodePath.startsWith("scope:")) {
    const scope = findScopeVariable(projection, edge.sourceNodePath);
    if (scope) {
      return {
        nodeLabel: scope.template ? "Template" : "Scope",
        nodeKind: scope.group,
        portLabel: scope.fullLabel ?? scope.name,
        portKind: scope.type,
      };
    }
    return {
      nodeLabel: "Scope",
      portLabel: edge.sourceNodePath.replace(/^scope:/, ""),
      portKind: "unknown",
    };
  }

  const block = findBlockNode(projection, edge.sourceNodePath);
  const slot = parseOutputSlot(edge.sourcePortId);
  const output = block?.outputs.find((port) => port.id === edge.sourcePortId || port.slot === slot);
  return {
    nodeLabel: block?.label ?? edge.sourceNodePath,
    nodeKind: block?.kind,
    portLabel: resolveParamLabel(output?.slot ?? slot ?? "result", output?.label),
    portKind: output?.kind ?? "value",
  };
}

function resolveTargetEndpoint(
  projection: WiringProjection,
  edge: WiringEdge,
): WiringLinkEndpoint {
  if (edge.targetNodePath.startsWith("scope:")) {
    const scope = findScopeVariable(projection, edge.targetNodePath);
    return {
      nodeLabel: "Scope",
      nodeKind: scope?.group,
      portLabel: scope?.fullLabel ?? scope?.name ?? edge.targetNodePath.replace(/^scope:/, ""),
      portKind: scope?.type ?? "unknown",
    };
  }

  const block = findBlockNode(projection, edge.targetNodePath);
  const param = parseInputParam(edge.targetPortId);
  const input = block?.inputs.find((port) => port.id === edge.targetPortId || port.param === param);
  return {
    nodeLabel: block?.label ?? edge.targetNodePath,
    nodeKind: block?.kind,
    portLabel: resolveParamLabel(input?.param ?? param ?? "input", input?.label),
    portKind: input?.kind ?? "unknown",
  };
}

export function describeWiringEdge(
  projection: WiringProjection,
  edge: WiringEdge | null | undefined,
): WiringLinkDetails | null {
  if (!edge) return null;
  const deletable = edgeIsBindingRemovable(projection, edge);
  const removable = edgeIsRemovable(projection, edge);
  return {
    edgeKind: edge.kind,
    edgeKindLabel: EDGE_KIND_LABEL[edge.kind],
    source: resolveSourceEndpoint(projection, edge),
    target: resolveTargetEndpoint(projection, edge),
    deletable,
    removable,
    readOnly: !removable,
    readOnlyReason: !removable && edge.kind === "previous"
      ? "PREVIOUS flow is implicit and cannot be removed here"
      : !removable
        ? "This link is derived from the document and cannot be removed here"
        : !deletable && removable
          ? "Delete clears the field value; use Remove for bindings"
          : undefined,
    typeMismatch: edge.typeMismatch ? edge.diagnostic : undefined,
  };
}

export function formatWiringLinkPath(details: WiringLinkDetails): string {
  const source = `${details.source.nodeLabel} · ${details.source.portLabel} (${details.source.portKind})`;
  const target = `${details.target.nodeLabel} · ${details.target.portLabel} (${details.target.portKind})`;
  return `${source} → ${target}`;
}
