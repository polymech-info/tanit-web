import { resolveParamLabel } from "@pm/shared/xblox/paramLabel";
import { wiringHandlePositionsSide } from "./layout/nodeLayoutSide";
import type { WiringPinLayoutVariant } from "./layout";
import type { WiringEdgeDetailLevel, WiringEdgeParamPreset } from "./layout/render/edge/wiringEdgePorts";
import { blockInputHandleTop } from "./wiringPortHandleLayout";
import type { WiringInputPort, WiringOutputPort } from "./types";

export const WIRING_NODE_LAYOUT = {
  headerHeight: 42,
  groupHeaderHeight: 22,
  groupDividerHeight: 9,
  rowHeight: 34,
  valueRowHeight: 16,
  valueRowGap: 1,
  bodyPaddingY: 8,
  minWidth: 500,
} as const;

/** Groups with this many ports or more get a collapsible header (default collapsed). */
export const WIRING_GROUP_COLLAPSE_MIN = 3;

const UNCATEGORIZED_GROUP_KEY = "__uncategorized__";

const GROUP_LABEL: Record<string, string> = {
  [UNCATEGORIZED_GROUP_KEY]: "Uncategorized",
  input: "Input",
  output: "Output",
  options: "Options",
  advanced: "Advanced",
  key_overlay: "Key Overlay",
  cursor: "Cursor",
  camera_overlay: "Camera Overlay",
  beauty: "Beauty",
  frame: "Frame",
  background: "Background",
  virtual_camera: "Virtual Camera",
  viewport: "Viewport",
  recording: "Recording",
  audio: "Audio",
  idle: "Idle",
  captions: "Captions",
  capture_options: "Capture",
  mode: "Mode",
  output_file: "Output file",
};

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");
}

export type WiringInputGroup = {
  key: string;
  label: string;
  ports: WiringInputPort[];
};

export function groupWiringInputs(inputs: WiringInputPort[]): WiringInputGroup[] {
  const order: string[] = [];
  const map = new Map<string, WiringInputPort[]>();

  for (const port of inputs) {
    const key = port.group?.trim() ? port.group : UNCATEGORIZED_GROUP_KEY;
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(port);
  }

  return order.map((key) => ({
    key,
    label: GROUP_LABEL[key] ?? capitalize(key),
    ports: map.get(key) ?? [],
  }));
}

export function isCollapsibleWiringGroup(portCount: number): boolean {
  return portCount >= WIRING_GROUP_COLLAPSE_MIN;
}

export function wiringInlinePortLabel(group: WiringInputGroup, port: WiringInputPort): string {
  return `${group.label} / ${resolveParamLabel(port.param, port.label)}`;
}

export function wiringInputPortBlockHeight(
  _port: WiringInputPort,
  detail?: WiringEdgeDetailLevel,
): number {
  const { rowHeight, valueRowHeight, valueRowGap } = WIRING_NODE_LAYOUT;
  if (detail && !detail.showValues) return rowHeight;
  return rowHeight + valueRowGap + valueRowHeight;
}

export function wiringInputPortLabelCenterOffset(): number {
  return WIRING_NODE_LAYOUT.rowHeight / 2;
}

function isGroupExpanded(
  group: WiringInputGroup,
  expandedGroups?: ReadonlySet<string>,
): boolean {
  if (!isCollapsibleWiringGroup(group.ports.length)) return true;
  return expandedGroups?.has(group.key) ?? false;
}

export function wiringGroupHeight(
  group: WiringInputGroup,
  expandedGroups?: ReadonlySet<string>,
  detail?: WiringEdgeDetailLevel,
): number {
  const { groupHeaderHeight } = WIRING_NODE_LAYOUT;
  const showGroup = detail?.showGroup ?? true;
  const portHeight = (port: WiringInputPort) => wiringInputPortBlockHeight(port, detail);
  if (!showGroup || group.key === "__flat__") {
    return group.ports.reduce((sum, port) => sum + portHeight(port), 0);
  }
  if (!isCollapsibleWiringGroup(group.ports.length)) {
    return group.ports.reduce((sum, port) => sum + portHeight(port), 0);
  }
  if (!isGroupExpanded(group, expandedGroups)) return groupHeaderHeight;
  return groupHeaderHeight + group.ports.reduce(
    (sum, port) => sum + portHeight(port),
    0,
  );
}

export function wiringNodeBodyHeight(
  inputGroups: WiringInputGroup[],
  outputCount: number,
  expandedGroups?: ReadonlySet<string>,
  detail?: WiringEdgeDetailLevel,
): number {
  const { groupDividerHeight, rowHeight, bodyPaddingY } = WIRING_NODE_LAYOUT;
  const showGroup = detail?.showGroup ?? true;

  let inputHeight = 0;
  if (!inputGroups.length) {
    inputHeight = rowHeight;
  } else {
    inputGroups.forEach((group, index) => {
      if (showGroup && group.key !== "__flat__" && index > 0) inputHeight += groupDividerHeight;
      inputHeight += wiringGroupHeight(group, expandedGroups, detail);
    });
  }

  let outputLeadHeight = 0;
  if (inputGroups.length) {
    inputGroups.forEach((group, index) => {
      if (showGroup && group.key !== "__flat__" && index > 0) outputLeadHeight += groupDividerHeight;
      outputLeadHeight += wiringGroupHeight(group, expandedGroups, detail);
    });
  }
  const outputHeight = Math.max(outputCount, 0) * rowHeight;
  const outputColumnHeight = outputLeadHeight + outputHeight;

  return Math.max(inputHeight, outputColumnHeight, rowHeight) + bodyPaddingY * 2;
}

export function wiringNodeHeight(
  inputs: WiringInputPort[],
  outputCount: number,
  expandedGroups?: ReadonlySet<string>,
  detail?: WiringEdgeDetailLevel,
): number {
  const showGroup = detail?.showGroup ?? true;
  const groups = showGroup ? groupWiringInputs(inputs) : (inputs.length
    ? [{ key: "__flat__", label: "", ports: inputs }]
    : []);
  return WIRING_NODE_LAYOUT.headerHeight + wiringNodeBodyHeight(groups, outputCount, expandedGroups, detail);
}

export type WiringHandlePosition = {
  id: string;
  side: "left" | "right";
  top: number;
};

/** @deprecated Prefer wiringHandlePositionsForLayout from ./layout */
export function wiringHandlePositions(
  inputGroups: WiringInputGroup[],
  outputs: { id: string }[],
  expandedGroups?: ReadonlySet<string>,
): WiringHandlePosition[] {
  return wiringHandlePositionsSide(inputGroups, outputs, expandedGroups) as WiringHandlePosition[];
}

export function inputPortHandleTop(
  inputs: WiringInputPort[],
  portId: string,
  expandedGroups?: ReadonlySet<string>,
  pinLayout: WiringPinLayoutVariant = "side",
  edgeParamPreset: WiringEdgeParamPreset = "wired",
  edgeDetailLevel: WiringEdgeDetailLevel = {
    showTypes: false,
    showValues: false,
    showGroup: false,
  },
  outputs: WiringOutputPort[] = [],
  connectedInputPortIds?: readonly string[],
  connectedOutputPortIds?: readonly string[],
): number | null {
  return blockInputHandleTop({
    inputs,
    outputs,
    pinLayout,
    edgeParamPreset,
    edgeDetailLevel,
    expandedGroups,
    connectedInputPortIds,
    connectedOutputPortIds,
  }, portId);
}
