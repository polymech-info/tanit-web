import type { WiringProjection } from "./types";
import { baseScopeNodeId, scopeSideNodeId } from "./toXYFlow";

export function blockPaths(projection: WiringProjection): string[] {
  return projection.nodes.map((node) => node.path);
}

export function adjacentBlockPath(
  projection: WiringProjection,
  currentPath: string | null | undefined,
  direction: "up" | "down",
): string | null {
  const paths = blockPaths(projection);
  if (!paths.length) return null;

  if (!currentPath) {
    return direction === "down" ? paths[0] : paths[paths.length - 1];
  }

  const index = paths.indexOf(currentPath);
  if (index < 0) {
    return direction === "down" ? paths[0] : paths[paths.length - 1];
  }

  const nextIndex = direction === "up" ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= paths.length) return null;
  return paths[nextIndex];
}

export function scopeVarsForBlock(
  projection: WiringProjection,
  blockPath: string,
  splitScopeSides = false,
): string[] {
  const linked = projection.edges
    .filter((edge) => edge.kind === "scope" && edge.targetNodePath === blockPath)
    .map((edge) => (splitScopeSides ? scopeSideNodeId(edge.sourceNodePath, "in") : edge.sourceNodePath));
  return [...new Set(linked)];
}

export function scopeOutVarsForBlock(
  projection: WiringProjection,
  blockPath: string,
  splitScopeSides = false,
): string[] {
  const linked = projection.edges
    .filter((edge) => edge.kind === "scopeWrite" && edge.sourceNodePath === blockPath)
    .map((edge) => (splitScopeSides ? scopeSideNodeId(edge.targetNodePath, "out") : edge.targetNodePath));
  return [...new Set(linked)];
}

export function blockPathForScopeVar(
  projection: WiringProjection,
  scopeId: string,
): string | null {
  const baseId = baseScopeNodeId(scopeId);
  const edge = projection.edges.find(
    (entry) => entry.kind === "scope" && entry.sourceNodePath === baseId,
  );
  return edge?.targetNodePath ?? null;
}

export function blockPathForScopeOutVar(
  projection: WiringProjection,
  scopeId: string,
): string | null {
  const baseId = baseScopeNodeId(scopeId);
  const edge = projection.edges.find(
    (entry) => entry.kind === "scopeWrite" && entry.targetNodePath === baseId,
  );
  return edge?.sourceNodePath ?? null;
}

export function adjacentLinkedScopeVarId(
  projection: WiringProjection,
  blockPath: string,
  scopeId: string,
  direction: "left" | "right",
  splitScopeSides = false,
): string | null {
  const linked = scopeId.endsWith("#out")
    ? scopeOutVarsForBlock(projection, blockPath, splitScopeSides)
    : scopeVarsForBlock(projection, blockPath, splitScopeSides);
  const index = linked.indexOf(scopeId);
  if (index < 0) return null;
  const nextIndex = direction === "left" ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= linked.length) return null;
  return linked[nextIndex];
}
