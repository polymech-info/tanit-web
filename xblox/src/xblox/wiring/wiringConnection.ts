import type { Connection } from "@xyflow/react";
import { wiringTypeMismatchMessage } from "@pm/shared/xblox/wiringKindCompatibility";
import {
  isScopeInputHandle,
  isScopeOutputHandle,
  isScopeTemplateNodeId,
  isWiringScopeNodeId,
  scopeInputPortId,
  scopeOutputPortId,
  scopeVariableNameFromNodeId,
  stripScopeNodeSideSuffix,
} from "./scopeVariables";
import type { WiringProjection } from "./types";

/** React Flow passes node ids as strings in `onConnect`, but as node objects in store state. */
export function normalizeNodeId(node: unknown): string | null {
  if (typeof node === "string") return node || null;
  if (typeof node === "number") return String(node);
  if (node && typeof node === "object") {
    const id = (node as { id?: unknown }).id;
    if (typeof id === "string" && id) return id;
    if (typeof id === "number") return String(id);
  }
  return null;
}

/** React Flow passes handle ids as strings in `onConnect`, but as handle objects in store state. */
export function normalizeHandleId(handle: unknown): string | null {
  if (typeof handle === "string") return handle || null;
  if (handle && typeof handle === "object") {
    const id = (handle as { id?: unknown }).id;
    if (typeof id === "string" && id) return id;
  }
  return null;
}

/** Accepts both `Connection` field names and React Flow store `connection` field names. */
export type WiringConnectionLike = {
  source?: unknown;
  target?: unknown;
  from?: unknown;
  to?: unknown;
  sourceHandle?: unknown;
  targetHandle?: unknown;
  fromHandle?: unknown;
  toHandle?: unknown;
};

export function normalizeWiringConnection(
  connection: WiringConnectionLike | null | undefined,
): Connection | null {
  if (!connection) return null;

  const source = normalizeNodeId(connection.source ?? connection.from);
  const target = normalizeNodeId(connection.target ?? connection.to);
  const sourceHandle = normalizeHandleId(connection.sourceHandle ?? connection.fromHandle);
  const targetHandle = normalizeHandleId(connection.targetHandle ?? connection.toHandle);

  if (!source || !target || !sourceHandle || !targetHandle) return null;

  const reversed = isInputLikeHandle(sourceHandle) && isOutputLikeHandle(targetHandle);
  if (reversed) {
    return {
      source: target,
      target: source,
      sourceHandle: targetHandle,
      targetHandle: sourceHandle,
    };
  }

  return { source, target, sourceHandle, targetHandle };
}

function isInputLikeHandle(portId: string): boolean {
  return portId.includes(":in:") || isScopeInputHandle(portId);
}

function isOutputLikeHandle(portId: string): boolean {
  return portId.includes(":out:") || isScopeOutputHandle(portId);
}

export function inferredScopeHandleForDrop(scopeNodeId: string, fromHandle: string): string {
  const base = stripScopeNodeSideSuffix(scopeNodeId);
  return fromHandle.includes(":out:")
    ? scopeInputPortId(base)
    : scopeOutputPortId(base);
}

export function parseWiringInputParam(portId: string): string | null {
  const index = portId.lastIndexOf(":in:");
  if (index < 0) return null;
  return portId.slice(index + 4) || null;
}

export function parseWiringOutputSlot(portId: string): string | null {
  const index = portId.lastIndexOf(":out:");
  if (index < 0) return null;
  return portId.slice(index + 5) || null;
}

export type WiringConnectionRejection = "same_block" | "invalid";

export function getWiringConnectionRejection(
  connection: WiringConnectionLike | null | undefined,
): WiringConnectionRejection | null {
  const normalized = normalizeWiringConnection(connection);
  if (!normalized) return "invalid";
  if (normalized.source === normalized.target) return "same_block";

  const sourceIsScope = isWiringScopeNodeId(normalized.source);
  const targetIsScope = isWiringScopeNodeId(normalized.target);
  if (sourceIsScope && targetIsScope) return "invalid";
  if (isScopeTemplateNodeId(normalized.source) || isScopeTemplateNodeId(normalized.target)) {
    return "invalid";
  }

  if (sourceIsScope) {
    if (!isScopeOutputHandle(normalized.sourceHandle)) return "invalid";
    if (!normalized.targetHandle.includes(":in:")) return "invalid";
    return null;
  }

  if (targetIsScope) {
    if (!isScopeInputHandle(normalized.targetHandle)) return "invalid";
    if (!normalized.sourceHandle.includes(":out:")) return "invalid";
    return null;
  }

  if (!normalized.sourceHandle.includes(":out:")) return "invalid";
  if (!normalized.targetHandle.includes(":in:")) return "invalid";
  return null;
}

export function isValidWiringConnection(connection: WiringConnectionLike | null | undefined): boolean {
  return getWiringConnectionRejection(connection) === null;
}

export type WiringConnectionKinds = {
  sourceKind?: string;
  targetKind?: string;
  supportedKinds?: string[];
  typeMismatch?: string;
  rejected?: boolean;
  rejection?: WiringConnectionRejection;
  rejectionMessage?: string;
};

export function resolveWiringConnectionKinds(
  projection: WiringProjection,
  connection: WiringConnectionLike | null | undefined,
): WiringConnectionKinds {
  const rejection = getWiringConnectionRejection(connection);
  if (rejection === "same_block") {
    return {
      rejected: true,
      rejection,
      rejectionMessage: "Cannot connect a block output to its own input",
    };
  }
  if (rejection) return { rejected: true, rejection, rejectionMessage: "Invalid connection" };

  const normalized = normalizeWiringConnection(connection);
  if (!normalized) return { rejected: true, rejection: "invalid" };

  const sourcePath = normalized.source;
  const targetPath = normalized.target;
  const sourceHandle = normalized.sourceHandle;
  const targetHandle = normalized.targetHandle;

  const sourceNode = projection.nodes.find((node) => node.path === sourcePath);
  const targetNode = projection.nodes.find((node) => node.path === targetPath);
  const outputSlot = parseWiringOutputSlot(sourceHandle);
  const inputParam = parseWiringInputParam(targetHandle);

  const sourceScopeName = scopeVariableNameFromNodeId(sourcePath);
  const targetScopeName = scopeVariableNameFromNodeId(targetPath);
  const sourceScope = sourceScopeName
    ? projection.scopeVariables.find((entry) => entry.name === sourceScopeName)
    : undefined;
  const targetScope = targetScopeName
    ? projection.scopeVariables.find((entry) => entry.name === targetScopeName)
    : undefined;

  const output = sourceNode?.outputs.find(
    (port) => port.id === sourceHandle || port.slot === outputSlot,
  );
  const input = targetNode?.inputs.find(
    (port) => port.id === targetHandle || port.param === inputParam,
  );

  const sourceKind = sourceScope?.type ?? output?.kind;
  const targetKind = targetScope?.type ?? input?.kind;
  const supportedKinds = output?.supportedKinds;
  const typeMismatch = wiringTypeMismatchMessage(sourceKind, targetKind, { sourceSupportedKinds: supportedKinds });

  return {
    sourceKind,
    targetKind,
    supportedKinds,
    typeMismatch,
  };
}
