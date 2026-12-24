import type { WiringEdge, WiringNode, WiringScopeVariable } from "./types";

function paramFromPortId(portId: string): string | null {
  const index = portId.lastIndexOf(":in:");
  if (index < 0) return null;
  return portId.slice(index + 4) || null;
}

function inputPortLabel(node: WiringNode | undefined, portId: string): string {
  if (!node) return portId;
  const param = paramFromPortId(portId);
  const input = node.inputs.find((port) => port.id === portId || port.param === param);
  return input?.label ?? input?.param ?? param ?? portId;
}

function outputPortLabel(node: WiringNode | undefined, portId: string): string {
  if (!node) return portId;
  const output = node.outputs.find((port) => port.id === portId);
  return output?.label ?? output?.slot ?? portId;
}

function scopeLabel(scopeVariables: WiringScopeVariable[], scopeNodePath: string): string {
  const scope = scopeVariables.find((entry) => entry.id === scopeNodePath);
  return scope?.name ?? scopeNodePath.replace(/^scope:/, "");
}

export function buildPortConnectionHintsForNode(
  nodePath: string,
  edges: WiringEdge[],
  nodes: WiringNode[],
  scopeVariables: WiringScopeVariable[] = [],
): Record<string, string[]> {
  const nodeByPath = new Map(nodes.map((node) => [node.path, node]));
  const hints: Record<string, string[]> = {};

  const push = (portId: string, line: string) => {
    if (!hints[portId]) hints[portId] = [];
    hints[portId].push(line);
  };

  for (const edge of edges) {
    const sourceNode = edge.sourceNodePath.startsWith("scope:")
      ? undefined
      : nodeByPath.get(edge.sourceNodePath);
    const targetNode = nodeByPath.get(edge.targetNodePath);
    const sourceName = edge.sourceNodePath.startsWith("scope:")
      ? scopeLabel(scopeVariables, edge.sourceNodePath)
      : sourceNode?.label ?? edge.sourceNodePath;
    const targetName = targetNode?.label ?? edge.targetNodePath;

    if (edge.targetNodePath === nodePath) {
      if (edge.kind === "previous") {
        push(edge.targetPortId, `← PREVIOUS from ${sourceName}`);
      } else if (edge.kind === "binding") {
        push(edge.targetPortId, `← ${sourceName} · ${outputPortLabel(sourceNode, edge.sourcePortId)}`);
      } else if (edge.kind === "scope") {
        push(edge.targetPortId, `← scope \${${sourceName}}`);
      }
    }

    if (edge.sourceNodePath === nodePath) {
      if (edge.kind === "previous") {
        push(edge.sourcePortId, `→ PREVIOUS on ${targetName} · ${inputPortLabel(targetNode, edge.targetPortId)}`);
      } else if (edge.kind === "binding") {
        push(edge.sourcePortId, `→ ${targetName} · ${inputPortLabel(targetNode, edge.targetPortId)}`);
      } else if (edge.kind === "scope") {
        push(edge.sourcePortId, `→ scope \${${scopeLabel(scopeVariables, edge.targetNodePath)}}`);
      } else if (edge.kind === "scopeWrite") {
        push(edge.sourcePortId, `→ stores as ${scopeLabel(scopeVariables, edge.targetNodePath)}`);
      }
    }
  }

  return hints;
}
