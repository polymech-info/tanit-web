import type { Edge, Node, ReactFlowInstance } from "@xyflow/react";
import type { BlockRunState } from "@/xblox/react/xblox-builder";
import type { WiringPinLayoutVariant } from "./layout";
import { WIRING_EDGE_NODE_GAP_Y, wiringNodeHeightEdge } from "./layout/nodeLayoutEdge";
import { wiringEdgeNodeWidth } from "./layout/render/edge/wiringEdgeLayout";
import {
  wiringEdgeFilterInputs,
  wiringEdgeFilterOutputs,
  WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  WIRING_DEFAULT_EDGE_PARAM_PRESET,
  type WiringEdgeDetailLevel,
  type WiringEdgeParamPreset,
} from "./layout/render/edge/wiringEdgePorts";
import { buildPortConnectionHintsForNode } from "./portConnectionHints";
import { blockInputHandleTop, blockOutputHandleTop } from "./wiringPortHandleLayout";
import type { WiringEdge, WiringEdgeDeleteAction, WiringProjection, WiringScopeVariable } from "./types";
import { wiringNodeHeight } from "./nodeLayout";
import { WIRING_DEFAULT_PIN_LAYOUT } from "./layout";
import { WIRING_INDENT_STEP_PX, WIRING_BLOCK_NODE_WIDTH_PX } from "./blockPathDepth";
import {
  WIRING_FLOW_MAX_ZOOM,
  WIRING_FLOW_MIN_ZOOM,
  WIRING_NODE_FOCUS_PADDING,
  WIRING_NODE_FOCUS_ZOOM,
  WIRING_NODE_TYPE,
  WIRING_SCOPE_NODE_TYPE,
} from "./wiringFlowConstants";

export { WIRING_NODE_TYPE, WIRING_SCOPE_NODE_TYPE };

const BLOCK_NODE_X = 220;
const SCOPE_NODE_X = 0;
/** Matches `.xblox-wiring-scope` min-width (6.5rem) for layout ↔ handle alignment. */
const SCOPE_NODE_WIDTH = 104;
const SCOPE_OUT_SIDE_GAP = 20;
const SCOPE_IN_SIDE_GAP = 44;
export const SCOPE_NODE_SIDE_IN_SUFFIX = "#in";
export const SCOPE_NODE_SIDE_OUT_SUFFIX = "#out";
const BLOCK_NODE_WIDTH = WIRING_BLOCK_NODE_WIDTH_PX;
const NODE_GAP_Y = 48;
const SCOPE_NODE_HEIGHT = 44;
const SCOPE_NODE_VALUE_ROW = 17;
const SCOPE_TEMPLATE_NODE_HEIGHT = 58;
const SCOPE_NODE_GAP_Y = 16;

export type WiringBlockNodeData = {
  path: string;
  kind: string;
  label: string;
  enabled: boolean;
  depth: number;
  inputs: WiringProjection["nodes"][number]["inputs"];
  outputs: WiringProjection["nodes"][number]["outputs"];
  runState?: BlockRunState;
  connectedInputPortIds?: string[];
  connectedOutputPortIds?: string[];
  portConnectionHints?: Record<string, string[]>;
};

export type WiringScopeVariableNodeData = {
  scopeId: string;
  name: string;
  fullLabel?: string;
  type: string;
  group?: string;
  template?: boolean;
  members?: string[];
  displayValue?: string;
  hasIncomingWrite?: boolean;
  /** Side column when split scope layout is active (inputs left, outputs right). */
  side?: "in" | "out";
};

export type WiringFlowEdgeData = {
  deletable?: boolean;
  deleteAction?: WiringEdgeDeleteAction;
};

function connectedPortsByNode(edges: WiringEdge[]): Map<string, { inputs: string[]; outputs: string[] }> {
  const map = new Map<string, { inputs: string[]; outputs: string[] }>();
  for (const edge of edges) {
    const target = map.get(edge.targetNodePath) ?? { inputs: [], outputs: [] };
    if (!target.inputs.includes(edge.targetPortId)) target.inputs.push(edge.targetPortId);
    map.set(edge.targetNodePath, target);

    const source = map.get(edge.sourceNodePath) ?? { inputs: [], outputs: [] };
    if (!source.outputs.includes(edge.sourcePortId)) source.outputs.push(edge.sourcePortId);
    map.set(edge.sourceNodePath, source);
  }
  return map;
}

function scopeNodeHeight(variable: Pick<WiringScopeVariable, "template">): number {
  const base = variable.template ? SCOPE_TEMPLATE_NODE_HEIGHT : SCOPE_NODE_HEIGHT;
  if (variable.template) return base;
  // Reserve value-row space even when unset so scope nodes stay aligned with block ports.
  return base + SCOPE_NODE_VALUE_ROW;
}

function useSplitScopeSides(
  pinLayout: WiringPinLayoutVariant,
  showScopeVariables: boolean,
): boolean {
  return showScopeVariables && (pinLayout === "side" || pinLayout === "edge");
}

export function scopeSideNodeId(scopeId: string, side: "in" | "out"): string {
  return `${scopeId}${side === "in" ? SCOPE_NODE_SIDE_IN_SUFFIX : SCOPE_NODE_SIDE_OUT_SUFFIX}`;
}

export function baseScopeNodeId(nodeId: string): string {
  if (nodeId.endsWith(SCOPE_NODE_SIDE_IN_SUFFIX)) {
    return nodeId.slice(0, -SCOPE_NODE_SIDE_IN_SUFFIX.length);
  }
  if (nodeId.endsWith(SCOPE_NODE_SIDE_OUT_SUFFIX)) {
    return nodeId.slice(0, -SCOPE_NODE_SIDE_OUT_SUFFIX.length);
  }
  return nodeId;
}

function blockHandleLayoutParams(
  blockNode: Node<WiringBlockNodeData>,
  pinLayout: WiringPinLayoutVariant,
  edgeParamPreset: WiringEdgeParamPreset,
  edgeDetailLevel: WiringEdgeDetailLevel,
  expandedGroups?: ReadonlySet<string>,
) {
  return {
    inputs: blockNode.data.inputs,
    outputs: blockNode.data.outputs,
    pinLayout,
    edgeParamPreset,
    edgeDetailLevel,
    expandedGroups,
    connectedInputPortIds: blockNode.data.connectedInputPortIds,
    connectedOutputPortIds: blockNode.data.connectedOutputPortIds,
  };
}

function scopeEdgeSortKey(
  edge: WiringEdge,
  blockNodes: Node<WiringBlockNodeData>[],
): [number, number, string] {
  const blockById = new Map(blockNodes.map((node) => [node.id, node]));
  if (edge.kind === "scopeWrite") {
    const source = blockById.get(edge.sourceNodePath);
    return [source?.position.y ?? 0, 0, edge.sourcePortId];
  }
  const target = blockById.get(edge.targetNodePath);
  return [target?.position.y ?? 0, 0, edge.targetPortId];
}

function scopeNodeYForVariable(
  variable: WiringScopeVariable,
  scopeEdges: WiringEdge[],
  blockNodes: Node<WiringBlockNodeData>[],
  expandedGroupsByNode: Record<string, ReadonlySet<string>> = {},
  pinLayout: WiringPinLayoutVariant = WIRING_DEFAULT_PIN_LAYOUT,
  edgeParamPreset: WiringEdgeParamPreset = WIRING_DEFAULT_EDGE_PARAM_PRESET,
  edgeDetailLevel: WiringEdgeDetailLevel = WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  side: "in" | "out" | "legacy" = "legacy",
): number {
  const related = scopeEdges.filter((edge) => {
    if (side === "in") {
      return edge.kind === "scope" && edge.sourceNodePath === variable.id;
    }
    if (side === "out") {
      return edge.kind === "scopeWrite" && edge.targetNodePath === variable.id;
    }
    return edge.sourceNodePath === variable.id || edge.targetNodePath === variable.id;
  });
  if (!related.length) return 40;

  const primaryEdge = [...related].sort(
    (a, b) => {
      const [ay, , aPort] = scopeEdgeSortKey(a, blockNodes);
      const [by, , bPort] = scopeEdgeSortKey(b, blockNodes);
      return ay - by || aPort.localeCompare(bPort);
    },
  )[0];

  const blockById = new Map(blockNodes.map((node) => [node.id, node]));
  const height = scopeNodeHeight(variable);
  let handleTop: number | null = null;

  if (primaryEdge.kind === "scopeWrite") {
    const sourceNode = blockById.get(primaryEdge.sourceNodePath);
    if (sourceNode) {
      const layoutParams = blockHandleLayoutParams(
        sourceNode,
        pinLayout,
        edgeParamPreset,
        edgeDetailLevel,
        expandedGroupsByNode[primaryEdge.sourceNodePath],
      );
      const sourceHeight = typeof sourceNode.height === "number" ? sourceNode.height : 0;
      handleTop = pinLayout === "edge"
        ? blockOutputHandleTop(layoutParams, primaryEdge.sourcePortId, sourceHeight)
        : blockOutputHandleTop(layoutParams, primaryEdge.sourcePortId);
      if (handleTop != null) {
        return Math.max(24, sourceNode.position.y + handleTop - height / 2);
      }
      return Math.max(24, sourceNode.position.y + sourceHeight - height / 2);
    }
  }

  const blockNode = blockById.get(primaryEdge.targetNodePath);
  if (blockNode) {
    const layoutParams = blockHandleLayoutParams(
      blockNode,
      pinLayout,
      edgeParamPreset,
      edgeDetailLevel,
      expandedGroupsByNode[primaryEdge.targetNodePath],
    );
    handleTop = blockInputHandleTop(layoutParams, primaryEdge.targetPortId);
    if (handleTop != null) {
      return Math.max(24, blockNode.position.y + handleTop - height / 2);
    }
  }

  return 40;
}

function layoutScopeVariableNodes(
  scopeVariables: WiringScopeVariable[],
  scopeEdges: WiringEdge[],
  blockNodes: Node<WiringBlockNodeData>[],
  expandedGroupsByNode: Record<string, ReadonlySet<string>> = {},
  pinLayout: WiringPinLayoutVariant = WIRING_DEFAULT_PIN_LAYOUT,
  edgeParamPreset: WiringEdgeParamPreset = WIRING_DEFAULT_EDGE_PARAM_PRESET,
  edgeDetailLevel: WiringEdgeDetailLevel = WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  splitSides = false,
): Node<WiringScopeVariableNodeData>[] {
  if (!splitSides) {
    return layoutScopeVariableColumn(
      scopeVariables,
      scopeEdges,
      blockNodes,
      expandedGroupsByNode,
      pinLayout,
      edgeParamPreset,
      edgeDetailLevel,
      "legacy",
    );
  }

  const inIds = new Set(
    scopeEdges
      .filter((edge) => edge.kind === "scope")
      .map((edge) => edge.sourceNodePath),
  );
  const outIds = new Set(
    scopeEdges
      .filter((edge) => edge.kind === "scopeWrite")
      .map((edge) => edge.targetNodePath),
  );

  const leftNodes = layoutScopeVariableColumn(
    scopeVariables.filter((variable) => inIds.has(variable.id)),
    scopeEdges,
    blockNodes,
    expandedGroupsByNode,
    pinLayout,
    edgeParamPreset,
    edgeDetailLevel,
    "in",
  );
  const rightNodes = layoutScopeVariableColumn(
    scopeVariables.filter((variable) => outIds.has(variable.id)),
    scopeEdges,
    blockNodes,
    expandedGroupsByNode,
    pinLayout,
    edgeParamPreset,
    edgeDetailLevel,
    "out",
  );

  return [...leftNodes, ...rightNodes];
}

function layoutScopeVariableColumn(
  scopeVariables: WiringScopeVariable[],
  scopeEdges: WiringEdge[],
  blockNodes: Node<WiringBlockNodeData>[],
  expandedGroupsByNode: Record<string, ReadonlySet<string>> = {},
  pinLayout: WiringPinLayoutVariant = WIRING_DEFAULT_PIN_LAYOUT,
  edgeParamPreset: WiringEdgeParamPreset = WIRING_DEFAULT_EDGE_PARAM_PRESET,
  edgeDetailLevel: WiringEdgeDetailLevel = WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  side: "in" | "out" | "legacy",
): Node<WiringScopeVariableNodeData>[] {
  const placed: Node<WiringScopeVariableNodeData>[] = [];
  const occupied: Array<{ y: number; height: number }> = [];

  const sorted = [...scopeVariables].sort((a, b) => {
    const ay = scopeNodeYForVariable(
      a, scopeEdges, blockNodes, expandedGroupsByNode, pinLayout, edgeParamPreset, edgeDetailLevel, side,
    );
    const by = scopeNodeYForVariable(
      b, scopeEdges, blockNodes, expandedGroupsByNode, pinLayout, edgeParamPreset, edgeDetailLevel, side,
    );
    return ay - by;
  });

  const blockById = new Map(blockNodes.map((node) => [node.id, node]));

  for (const variable of sorted) {
    const height = scopeNodeHeight(variable);
    let y = scopeNodeYForVariable(
      variable, scopeEdges, blockNodes, expandedGroupsByNode, pinLayout, edgeParamPreset, edgeDetailLevel, side,
    );

    for (const slot of occupied) {
      const overlaps = y < slot.y + slot.height + SCOPE_NODE_GAP_Y && y + height + SCOPE_NODE_GAP_Y > slot.y;
      if (overlaps) y = slot.y + slot.height + SCOPE_NODE_GAP_Y;
    }

    let x = SCOPE_NODE_X;
    if (side === "in") {
      const relatedBlocks = scopeEdges
        .filter((edge) => edge.kind === "scope" && edge.sourceNodePath === variable.id)
        .map((edge) => blockById.get(edge.targetNodePath))
        .filter((node): node is Node<WiringBlockNodeData> => Boolean(node));
      if (relatedBlocks.length) {
        const minBlockX = Math.min(...relatedBlocks.map((node) => node.position.x));
        x = minBlockX - SCOPE_NODE_WIDTH - SCOPE_IN_SIDE_GAP;
      }
    } else if (side === "out") {
      const relatedBlocks = scopeEdges
        .filter((edge) => edge.kind === "scopeWrite" && edge.targetNodePath === variable.id)
        .map((edge) => blockById.get(edge.sourceNodePath))
        .filter((node): node is Node<WiringBlockNodeData> => Boolean(node));
      if (relatedBlocks.length) {
        const maxRight = Math.max(
          ...relatedBlocks.map((node) => node.position.x + (typeof node.width === "number" ? node.width : BLOCK_NODE_WIDTH)),
        );
        x = maxRight + SCOPE_OUT_SIDE_GAP;
      }
    }

    occupied.push({ y, height });
    const nodeId = side === "legacy" ? variable.id : scopeSideNodeId(variable.id, side);
    placed.push({
      id: nodeId,
      type: WIRING_SCOPE_NODE_TYPE,
      position: { x, y },
      width: SCOPE_NODE_WIDTH,
      height,
      draggable: false,
      selectable: true,
      deletable: false,
      connectable: !variable.template,
      data: {
        scopeId: variable.id,
        name: variable.name,
        fullLabel: variable.fullLabel,
        type: variable.type,
        group: variable.group,
        template: variable.template,
        members: variable.members,
        displayValue: variable.displayValue,
        hasIncomingWrite: side === "legacy"
          ? scopeEdges.some((edge) => edge.kind === "scopeWrite" && edge.targetNodePath === variable.id)
          : side === "out",
        side: side === "legacy" ? undefined : side,
      },
    });
  }

  return placed;
}

export function wiringProjectionToXYFlow(
  projection: WiringProjection,
  runState: Record<string, BlockRunState> = {},
  expandedGroupsByNode: Record<string, ReadonlySet<string>> = {},
  pinLayout: WiringPinLayoutVariant = WIRING_DEFAULT_PIN_LAYOUT,
  edgeParamPreset: WiringEdgeParamPreset = WIRING_DEFAULT_EDGE_PARAM_PRESET,
  edgeDetailLevel: WiringEdgeDetailLevel = WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  showScopeVariables = true,
): { nodes: Node[]; edges: Edge<WiringFlowEdgeData>[] } {
  const nodeGapY = pinLayout === "edge" ? WIRING_EDGE_NODE_GAP_Y : NODE_GAP_Y;
  const connectedPorts = connectedPortsByNode(projection.edges);
  let y = 0;
  const blockNodes: Node<WiringBlockNodeData>[] = projection.nodes.map((node) => {
    const expanded = expandedGroupsByNode[node.path];
    const connected = connectedPorts.get(node.path) ?? { inputs: [], outputs: [] };
    const connectedInputIds = new Set(connected.inputs);
    const connectedOutputIds = new Set(connected.outputs);
    const filteredInputs = wiringEdgeFilterInputs(node.inputs, edgeParamPreset, connectedInputIds);
    const filteredOutputs = wiringEdgeFilterOutputs(node.outputs, edgeParamPreset, connectedOutputIds);
    const inputCount = filteredInputs.length;
    const outputCount = filteredOutputs.length;
    const sideDetail = edgeDetailLevel;
    const width = pinLayout === "edge"
      ? wiringEdgeNodeWidth(inputCount, outputCount)
      : BLOCK_NODE_WIDTH;
    const height = pinLayout === "edge"
      ? wiringNodeHeightEdge(inputCount, outputCount, edgeDetailLevel)
      : wiringNodeHeight(filteredInputs, outputCount, expanded, sideDetail);
    const position = {
      x: BLOCK_NODE_X + node.depth * WIRING_INDENT_STEP_PX,
      y,
    };
    y += height + nodeGapY;
    return {
      id: node.path,
      type: WIRING_NODE_TYPE,
      position,
      width,
      height,
      draggable: false,
      selectable: true,
      connectable: false,
      data: {
        path: node.path,
        kind: node.kind,
        label: node.label,
        enabled: node.enabled,
        depth: node.depth,
        inputs: node.inputs,
        outputs: node.outputs,
        // Match BlockRow: native execution events may key status by stable block ID
        // while editor-local runs key it by the current tree path.
        runState: runState[node.path] ?? runState[node.blockId],
        connectedInputPortIds: connected.inputs,
        connectedOutputPortIds: connected.outputs,
        portConnectionHints: buildPortConnectionHintsForNode(
          node.path,
          projection.edges,
          projection.nodes,
          projection.scopeVariables,
        ),
      },
    };
  });

  const splitScopeSides = useSplitScopeSides(pinLayout, showScopeVariables);
  const scopeEdges = projection.edges.filter(
    (edge) => edge.kind === "scope" || edge.kind === "scopeWrite",
  );
  const scopeNodes = showScopeVariables
    ? layoutScopeVariableNodes(
      projection.scopeVariables,
      scopeEdges,
      blockNodes,
      expandedGroupsByNode,
      pinLayout,
      edgeParamPreset,
      edgeDetailLevel,
      splitScopeSides,
    )
    : [];

  const visibleEdges = showScopeVariables
    ? projection.edges
    : projection.edges.filter((edge) => edge.kind !== "scope" && edge.kind !== "scopeWrite");
  const edges: Edge<WiringFlowEdgeData>[] = visibleEdges.map((edge: WiringEdge) => ({
    id: edge.id,
    source: splitScopeSides && edge.kind === "scope"
      ? scopeSideNodeId(edge.sourceNodePath, "in")
      : edge.sourceNodePath,
    target: splitScopeSides && edge.kind === "scopeWrite"
      ? scopeSideNodeId(edge.targetNodePath, "out")
      : edge.targetNodePath,
    sourceHandle: edge.sourcePortId,
    targetHandle: edge.targetPortId,
    animated: edge.kind === "previous",
    selectable: edge.kind !== "execution" && edge.kind !== "scopeWrite",
    focusable: edge.kind !== "execution" && edge.kind !== "scopeWrite",
    interactionWidth: edge.kind === "execution" || edge.kind === "scopeWrite" ? 8 : 20,
    className: [
      edge.kind === "previous"
        ? "xblox-wiring-edge--previous"
        : edge.kind === "scope"
          ? "xblox-wiring-edge--scope"
          : edge.kind === "scopeWrite"
            ? "xblox-wiring-edge--scope-write"
            : edge.kind === "execution"
              ? "xblox-wiring-edge--execution"
              : "xblox-wiring-edge--binding",
      edge.typeMismatch ? "xblox-wiring-edge--mismatch" : "",
      edge.deletable ? "xblox-wiring-edge--deletable" : "xblox-wiring-edge--readonly",
    ].filter(Boolean).join(" "),
    style: edge.typeMismatch
      ? { stroke: "#f59e0b", strokeDasharray: "7 4" }
      : edge.kind === "previous"
        ? { strokeDasharray: "6 4", opacity: 0.55 }
        : edge.kind === "scope"
          ? { strokeDasharray: "4 3", opacity: 0.8 }
          : edge.kind === "scopeWrite"
            ? { strokeDasharray: "2 4", opacity: 0.72 }
            : edge.kind === "execution"
              ? { strokeDasharray: "1 7", opacity: 0.38 }
              : undefined,
    data: {
      deletable: edge.deletable,
      deleteAction: edge.deleteAction,
      typeMismatch: edge.typeMismatch,
      diagnostic: edge.diagnostic,
    },
  }));

  return {
    nodes: [...scopeNodes, ...blockNodes],
    edges,
  };
}

function wiringNodeRect(node: Node): { x: number; y: number; width: number; height: number } {
  const isScope = node.type === WIRING_SCOPE_NODE_TYPE;
  const width = isScope
    ? SCOPE_NODE_WIDTH
    : typeof node.width === "number"
      ? node.width
      : BLOCK_NODE_WIDTH;
  const data = node.data as WiringBlockNodeData | WiringScopeVariableNodeData;
  const height = isScope
    ? scopeNodeHeight(data as WiringScopeVariableNodeData)
    : typeof node.height === "number"
      ? node.height
      : wiringNodeHeight(
        (data as WiringBlockNodeData).inputs,
        (data as WiringBlockNodeData).outputs.length,
      );
  const depth = isScope ? 0 : Math.max(0, (data as WiringBlockNodeData).depth ?? 0);
  const gutter = depth * WIRING_INDENT_STEP_PX;

  return {
    x: node.position.x - gutter,
    y: node.position.y,
    width: width + gutter,
    height,
  };
}

export function findWiringScopeNodeAt(
  layoutNodes: Node[],
  point: { x: number; y: number },
): Node | null {
  for (let index = layoutNodes.length - 1; index >= 0; index -= 1) {
    const node = layoutNodes[index];
    if (node.type !== WIRING_SCOPE_NODE_TYPE) continue;
    const rect = wiringNodeRect(node);
    if (
      point.x >= rect.x
      && point.x <= rect.x + rect.width
      && point.y >= rect.y
      && point.y <= rect.y + rect.height
    ) {
      return node;
    }
  }
  return null;
}

export function wiringParticipantsBounds(
  layoutNodes: Node[],
  participantIds: string[],
): { x: number; y: number; width: number; height: number } | null {
  const rects = participantIds
    .map((id) => layoutNodes.find((node) => node.id === id))
    .filter((node): node is Node => Boolean(node))
    .map((node) => wiringNodeRect(node));

  if (!rects.length) return null;

  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));

  return {
    x: minX,
    y: minY,
    width: Math.max(maxX - minX, 1),
    height: Math.max(maxY - minY, 1),
  };
}

export function focusWiringEdgeParticipants(
  instance: ReactFlowInstance,
  edgeId: string,
  projection: WiringProjection,
  layoutNodes: Node[],
  options?: { padding?: number; duration?: number },
): void {
  const edge = projection.edges.find((entry) => entry.id === edgeId);
  if (!edge) return;

  const splitScope = layoutNodes.some(
    (node) => node.id.endsWith(SCOPE_NODE_SIDE_IN_SUFFIX) || node.id.endsWith(SCOPE_NODE_SIDE_OUT_SUFFIX),
  );
  const resolveParticipantId = (nodePath: string) => {
    if (!splitScope || !nodePath.startsWith("scope:")) return nodePath;
    if (edge.kind === "scope" && nodePath === edge.sourceNodePath) {
      return scopeSideNodeId(nodePath, "in");
    }
    if (edge.kind === "scopeWrite" && nodePath === edge.targetNodePath) {
      return scopeSideNodeId(nodePath, "out");
    }
    return nodePath;
  };

  const participantIds = [edge.sourceNodePath, edge.targetNodePath]
    .map(resolveParticipantId)
    .filter((id, index, list) => list.indexOf(id) === index);
  const bounds = wiringParticipantsBounds(layoutNodes, participantIds);
  if (!bounds) return;

  void instance.fitBounds(bounds, {
    padding: options?.padding ?? WIRING_NODE_FOCUS_PADDING,
    duration: options?.duration ?? 200,
  });
}

export function applyWiringFlowSelection(
  layout: { nodes: Node[]; edges: Edge<WiringFlowEdgeData>[] },
  selectedPath?: string | null,
  selectedEdgeId?: string | null,
  selectedScopeId?: string | null,
): { nodes: Node[]; edges: Edge<WiringFlowEdgeData>[] } {
  const nodes = layout.nodes.map((node) => {
    const selected = node.id.startsWith("scope:")
      ? selectedScopeId === node.id
      : selectedPath === node.id && !selectedScopeId;
    if (node.selected === selected) return node;
    return { ...node, selected };
  });

  const edges = layout.edges.map((edge) => {
    const edgeSelected = selectedEdgeId === edge.id;
    const nextClassName = [
      edge.className?.replace(/\bxblox-wiring-edge--selected\b/g, "").trim(),
      edgeSelected ? "xblox-wiring-edge--selected" : "",
    ].filter(Boolean).join(" ");
    if (edge.selected === edgeSelected && edge.className === nextClassName) return edge;
    return {
      ...edge,
      selected: edgeSelected,
      className: nextClassName,
    };
  });

  return { nodes, edges };
}

export function wiringBlockNodeCenterX(node: Node): number {
  const rect = wiringNodeRect(node);
  return rect.x + rect.width / 2;
}

export function wiringFlowBlocksCenterX(nodes: Node[]): number {
  if (!nodes.length) return 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const node of nodes) {
    const rect = wiringNodeRect(node);
    minX = Math.min(minX, rect.x);
    maxX = Math.max(maxX, rect.x + rect.width);
  }
  return (minX + maxX) / 2;
}

export function wiringNodeFocusCenter(node: Node): { x: number; y: number } {
  const rect = wiringNodeRect(node);
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
}

export function centerWiringNodeInViewport(
  instance: ReactFlowInstance,
  nodeId: string,
  layoutNodes: Node[],
  options?: { zoom?: number; duration?: number },
): void {
  const node = layoutNodes.find((entry) => entry.id === nodeId);
  if (!node) return;
  const center = wiringNodeFocusCenter(node);
  void instance.setCenter(center.x, center.y, {
    zoom: options?.zoom ?? WIRING_NODE_FOCUS_ZOOM,
    duration: options?.duration ?? 200,
  });
}

/** Pan to block center without changing the current zoom level. */
export function followWiringNodeInViewport(
  instance: ReactFlowInstance,
  nodeId: string,
  layoutNodes: Node[],
  options?: { duration?: number; onlyIfOutside?: boolean },
): void {
  if (options?.onlyIfOutside && isWiringNodeInViewport(instance, nodeId, layoutNodes)) {
    return;
  }
  const node = layoutNodes.find((entry) => entry.id === nodeId);
  if (!node) return;
  const center = wiringNodeFocusCenter(node);
  const { zoom } = instance.getViewport();
  void instance.setCenter(center.x, center.y, {
    zoom,
    duration: options?.duration ?? 200,
  });
}

export function stepWiringViewportZoom(
  instance: ReactFlowInstance,
  direction: 1 | -1,
  options?: { duration?: number },
): void {
  const factor = direction > 0 ? 1.12 : 1 / 1.12;
  const { zoom } = instance.getViewport();
  const next = Math.min(
    WIRING_FLOW_MAX_ZOOM,
    Math.max(WIRING_FLOW_MIN_ZOOM, zoom * factor),
  );
  void instance.zoomTo(next, { duration: options?.duration ?? 120 });
}

export function isWiringNodeInViewport(
  instance: ReactFlowInstance,
  nodeId: string,
  layoutNodes: Node[],
  marginPx = 40,
): boolean {
  const node = layoutNodes.find((entry) => entry.id === nodeId);
  if (!node) return false;

  const rect = wiringNodeRect(node);
  const { x: vx, y: vy, zoom } = instance.getViewport();
  const pane = document.querySelector(".xblox-wiring-canvas .react-flow__pane") as HTMLElement | null;
  if (!pane) return true;

  const { width: paneWidth, height: paneHeight } = pane.getBoundingClientRect();
  const margin = marginPx / zoom;
  const viewLeft = -vx / zoom;
  const viewTop = -vy / zoom;
  const viewRight = viewLeft + paneWidth / zoom;
  const viewBottom = viewTop + paneHeight / zoom;

  return (
    rect.x + rect.width >= viewLeft - margin
    && rect.x <= viewRight + margin
    && rect.y + rect.height >= viewTop - margin
    && rect.y <= viewBottom + margin
  );
}

export function wiringCanvasHeight(projection: WiringProjection): number {
  let total = 40;
  for (const node of projection.nodes) {
    total += wiringNodeHeight(node.inputs, node.outputs.length) + NODE_GAP_Y;
  }
  for (const variable of projection.scopeVariables) {
    total = Math.max(total, scopeNodeHeight(variable) + 60);
  }
  return Math.max(total, 240);
}

const FLOW_BOUNDS_MARGIN = 72;
const FLOW_X_PAN_SLACK = 1800;

export function wiringFlowBounds(nodes: Node[]): [[number, number], [number, number]] {
  if (!nodes.length) {
    return [[-FLOW_BOUNDS_MARGIN, -FLOW_BOUNDS_MARGIN], [520, 320]];
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    const isScope = node.type === WIRING_SCOPE_NODE_TYPE;
    const width = isScope
      ? SCOPE_NODE_WIDTH
      : typeof node.width === "number"
        ? node.width
        : BLOCK_NODE_WIDTH;
    const data = node.data as WiringBlockNodeData | WiringScopeVariableNodeData;
    const height = isScope
      ? scopeNodeHeight(data as WiringScopeVariableNodeData)
      : typeof node.height === "number"
        ? node.height
        : wiringNodeHeight(
          (data as WiringBlockNodeData).inputs,
          (data as WiringBlockNodeData).outputs.length,
        );

    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + width);
    maxY = Math.max(maxY, node.position.y + height);
  }

  return [
    [minX - FLOW_BOUNDS_MARGIN - FLOW_X_PAN_SLACK, minY - FLOW_BOUNDS_MARGIN],
    [maxX + FLOW_BOUNDS_MARGIN + FLOW_X_PAN_SLACK, maxY + FLOW_BOUNDS_MARGIN],
  ];
}
