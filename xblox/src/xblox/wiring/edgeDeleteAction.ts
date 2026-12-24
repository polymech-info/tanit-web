import { scopeVariableNameFromNodeId } from "./scopeVariables";
import type { WiringEdge, WiringEdgeDeleteAction, WiringProjection } from "./types";

function parseInputParam(portId: string): string | null {
  const index = portId.lastIndexOf(":in:");
  if (index < 0) return null;
  return portId.slice(index + 4) || null;
}

export function inferEdgeDeleteAction(
  projection: WiringProjection,
  edge: WiringEdge | null | undefined,
): WiringEdgeDeleteAction | null {
  if (!edge) return null;
  if (edge.deleteAction?.kind === "binding") return edge.deleteAction;

  if (edge.kind === "previous") return null;

  const blockPath = edge.targetNodePath;
  if (!blockPath || blockPath.startsWith("scope:")) return null;

  const param = parseInputParam(edge.targetPortId);
  if (!param) return null;

  const node = projection.nodes.find((entry) => entry.path === blockPath);
  const input = node?.inputs.find((port) => port.id === edge.targetPortId || port.param === param);
  const binding = input?.binding;
  if (!binding || binding.kind === "previous") return null;

  if (edge.kind === "binding" && binding.kind === "blockOutput") {
    return { kind: "binding", blockPath, param };
  }

  if (edge.kind === "scope" && binding.kind === "scopeVariable") {
    return { kind: "binding", blockPath, param };
  }

  return null;
}

/** Toolbar remove is only enabled for real bindings (not inline scope references). */
export function edgeIsBindingRemovable(
  projection: WiringProjection,
  edge: WiringEdge | null | undefined,
): boolean {
  return inferEdgeDeleteAction(projection, edge)?.kind === "binding";
}

/** @deprecated use edgeIsBindingRemovable for toolbar; kept for edge.deletable flags in projection */
export function edgeIsDeletable(
  projection: WiringProjection,
  edge: WiringEdge | null | undefined,
): boolean {
  return edgeIsBindingRemovable(projection, edge);
}

export function inferEdgeRemovalAction(
  projection: WiringProjection,
  edge: WiringEdge | null | undefined,
): WiringEdgeDeleteAction | null {
  const bindingAction = inferEdgeDeleteAction(projection, edge);
  if (bindingAction) return bindingAction;

  if (!edge || edge.kind === "previous" || edge.kind === "execution") return null;

  if (edge.kind === "scope" && !edge.targetNodePath.startsWith("scope:")) {
    const param = parseInputParam(edge.targetPortId);
    if (param) {
      return {
        kind: "clearParam",
        blockPath: edge.targetNodePath,
        param,
        variable: scopeVariableNameFromNodeId(edge.sourceNodePath) ?? undefined,
      };
    }
  }

  if (edge.kind === "scopeWrite" && !edge.sourceNodePath.startsWith("scope:")) {
    return { kind: "clearStoreAs", blockPath: edge.sourceNodePath };
  }

  return null;
}

export function edgeIsRemovable(
  projection: WiringProjection,
  edge: WiringEdge | null | undefined,
): boolean {
  return inferEdgeRemovalAction(projection, edge) !== null;
}
