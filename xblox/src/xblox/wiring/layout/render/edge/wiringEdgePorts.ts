import type { WiringInputPort, WiringOutputPort } from "../../../types";
import { wiringPortHasValue } from "../../../wiringPortUi";

/** Show inline pin labels per edge when port count on that side is below this. */
export const WIRING_EDGE_MAX_NAMED_PORTS = 7;

/** Distinct subtle label colors for param groups. */
export const WIRING_EDGE_GROUP_COLOR_COUNT = 7;

/** Edge layout parameter visibility presets (toolbar). */
export type WiringEdgeParamPreset = "wired" | "all";

export const WIRING_DEFAULT_EDGE_PARAM_PRESET: WiringEdgeParamPreset = "wired";

/** Inline label detail toggles for the active param preset. */
export type WiringEdgeDetailLevel = {
  showTypes: boolean;
  showValues: boolean;
  showGroup: boolean;
};

export const WIRING_DEFAULT_EDGE_DETAIL_LEVEL: WiringEdgeDetailLevel = {
  showTypes: false,
  showValues: false,
  showGroup: false,
};

export type WiringEdgeDetailKey = keyof WiringEdgeDetailLevel;

export function wiringEdgeShouldNamePorts(portCount: number): boolean {
  return portCount > 0 && portCount < WIRING_EDGE_MAX_NAMED_PORTS;
}

export function wiringEdgeShowPortSummary(portCount: number): boolean {
  return portCount >= WIRING_EDGE_MAX_NAMED_PORTS;
}

/** Max characters shown per label line before ellipsis. */
export const WIRING_EDGE_LABEL_MAX_CHARS = 11;

export function wiringEdgeTruncateText(text: string, max = WIRING_EDGE_LABEL_MAX_CHARS): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(1, max - 1))}…`;
}

export function wiringEdgePortLabel(port: WiringInputPort | WiringOutputPort): string {
  if ("param" in port) {
    return port.label?.trim() || port.param;
  }
  return port.label?.trim() || port.slot;
}

export function wiringEdgePortDisplayLabel(
  port: WiringInputPort | WiringOutputPort,
  detail: WiringEdgeDetailLevel,
  groupLabel?: string,
): string {
  return wiringEdgePortFullLabelSegments(port, detail, groupLabel)
    .map((segment) => segment.text)
    .join(" · ");
}

export type WiringEdgePortLabelSegmentKind = "group" | "name" | "type" | "value";

export type WiringEdgePortLabelSegment = {
  kind: WiringEdgePortLabelSegmentKind;
  text: string;
  kindToken?: string;
};

export type WiringEdgePortLabelOptions = {
  /** When false, omit group line (used for deduplicated group sections). */
  includeGroup?: boolean;
};

export function wiringEdgePortLabelSegments(
  port: WiringInputPort | WiringOutputPort,
  detail: WiringEdgeDetailLevel,
  groupLabel?: string,
  options?: WiringEdgePortLabelOptions,
): WiringEdgePortLabelSegment[] {
  return wiringEdgePortFullLabelSegments(port, detail, groupLabel, options).map((segment) => ({
    ...segment,
    text: wiringEdgeTruncateText(segment.text),
  }));
}

export type WiringEdgeInputGroupSection = {
  groupKey: string;
  label: string;
  left: number;
  width: number;
  portIds: string[];
};

export function wiringEdgeInputGroupSections(
  inputs: WiringInputPort[],
  inputGroupKeyByPortId: Map<string, string>,
  inputGroupLabelByPortId: Map<string, string>,
  positionById: Map<string, number | undefined>,
  nodeWidth: number,
): WiringEdgeInputGroupSection[] {
  if (!inputs.length) return [];

  const groupedPorts: Array<{
    groupKey: string;
    label: string;
    ports: WiringInputPort[];
    firstLeft: number;
    lastLeft: number;
  }> = [];
  let currentKey = inputGroupKeyByPortId.get(inputs[0].id);
  let currentPorts: WiringInputPort[] = [inputs[0]];

  const flush = () => {
    if (!currentPorts.length || !currentKey) return;
    const positions = currentPorts
      .map((port) => positionById.get(port.id))
      .filter((left): left is number => left != null);
    if (!positions.length) return;

    const label = inputGroupLabelByPortId.get(currentPorts[0].id) ?? currentKey;
    groupedPorts.push({
      groupKey: currentKey,
      label,
      ports: [...currentPorts],
      firstLeft: Math.min(...positions),
      lastLeft: Math.max(...positions),
    });
  };

  for (let index = 1; index < inputs.length; index += 1) {
    const port = inputs[index];
    const groupKey = inputGroupKeyByPortId.get(port.id);
    if (groupKey === currentKey) {
      currentPorts.push(port);
      continue;
    }
    flush();
    currentKey = groupKey;
    currentPorts = [port];
  }
  flush();

  const outerInset = 28;
  const sectionGap = 12;

  return groupedPorts.map((group, index) => {
    const previous = groupedPorts[index - 1];
    const next = groupedPorts[index + 1];
    const rawLeft = previous
      ? (previous.lastLeft + group.firstLeft) / 2
      : outerInset;
    const rawRight = next
      ? (group.lastLeft + next.firstLeft) / 2
      : nodeWidth - outerInset;
    const left = rawLeft + (previous ? sectionGap / 2 : 0);
    const right = rawRight - (next ? sectionGap / 2 : 0);

    return {
      groupKey: group.groupKey,
      label: group.label,
      left,
      width: Math.max(right - left, 24),
      portIds: group.ports.map((port) => port.id),
    };
  });
}

/** @deprecated Per-port layout; use wiringEdgeInputGroupSections for headers. */
export type WiringEdgeInputGroupLayout = {
  isGroupStart: boolean;
  dividerLeft?: number;
};

export function wiringEdgeInputGroupLayout(
  inputs: WiringInputPort[],
  inputGroupKeyByPortId: Map<string, string>,
  positionById: Map<string, number | undefined>,
): Map<string, WiringEdgeInputGroupLayout> {
  const layout = new Map<string, WiringEdgeInputGroupLayout>();

  inputs.forEach((port, index) => {
    const groupKey = inputGroupKeyByPortId.get(port.id);
    const prevGroupKey = index > 0 ? inputGroupKeyByPortId.get(inputs[index - 1].id) : undefined;
    const isGroupStart = index === 0 || groupKey !== prevGroupKey;
    layout.set(port.id, { isGroupStart });
  });

  return layout;
}

function wiringEdgePortFullLabelSegments(
  port: WiringInputPort | WiringOutputPort,
  detail: WiringEdgeDetailLevel,
  groupLabel?: string,
  options?: WiringEdgePortLabelOptions,
): WiringEdgePortLabelSegment[] {
  const segments: WiringEdgePortLabelSegment[] = [];
  const includeGroup = detail.showGroup && groupLabel && (options?.includeGroup ?? true);

  if (includeGroup) {
    segments.push({ kind: "group", text: groupLabel });
  }

  segments.push({ kind: "name", text: wiringEdgePortLabel(port) });

  if (detail.showTypes) {
    const fallbackKind = port.kind ?? "unknown";
    const displayedKind = !("param" in port) && port.dynamic && port.supportedKinds?.length
      ? port.supportedKinds.join(" | ")
      : fallbackKind;
    if (displayedKind && displayedKind !== "unknown") {
      segments.push({
        kind: "type",
        text: displayedKind,
        kindToken: String(fallbackKind),
      });
    }
  }

  if (detail.showValues) {
    if ("param" in port) {
      if (wiringPortHasValue(port)) {
        segments.push({ kind: "value", text: port.displayValue! });
      } else if (port.valueState === "default" && port.tooltip) {
        segments.push({ kind: "value", text: port.tooltip });
      }
    } else if (port.exportName) {
      segments.push({ kind: "value", text: port.exportName });
    }
  }

  return segments;
}

export function wiringEdgeDetailLineCount(detail: WiringEdgeDetailLevel): number {
  let lines = 1;
  if (detail.showGroup) lines += 1;
  if (detail.showTypes) lines += 1;
  if (detail.showValues) lines += 1;
  return lines;
}

export function wiringEdgeDetailLevelActive(detail: WiringEdgeDetailLevel): boolean {
  return detail.showTypes || detail.showValues || detail.showGroup;
}

export function wiringEdgeFilterInputs(
  inputs: WiringInputPort[],
  preset: WiringEdgeParamPreset,
  connectedPortIds?: ReadonlySet<string>,
): WiringInputPort[] {
  if (preset === "all") return inputs;
  if (!connectedPortIds?.size) return [];
  return inputs.filter((port) => connectedPortIds.has(port.id));
}

export function wiringEdgeFilterOutputs(
  outputs: WiringOutputPort[],
  _preset: WiringEdgeParamPreset,
  _connectedPortIds?: ReadonlySet<string>,
): WiringOutputPort[] {
  // Outputs stay visible so new out→in bindings and store-as wiring remain reachable.
  return outputs;
}

/** Unset or still at manifest default — dim like side layout. */
export function wiringEdgeInputIsInactive(port: WiringInputPort): boolean {
  return port.valueState === "unset" || port.valueState === "default";
}

/** Output not referenced by any edge. */
export function wiringEdgeOutputIsInactive(
  port: WiringOutputPort,
  connectedPortIds?: ReadonlySet<string>,
): boolean {
  return !connectedPortIds?.has(port.id);
}

export function wiringEdgeInputGroupOrder(
  inputGroups: ReadonlyArray<{ key: string }>,
): string[] {
  return inputGroups.map((group) => group.key);
}

export function wiringEdgeGroupColorIndex(groupKey: string | undefined, groupOrder: readonly string[]): number {
  if (!groupKey) return 0;
  const index = groupOrder.indexOf(groupKey);
  if (index < 0) return 0;
  return index % WIRING_EDGE_GROUP_COLOR_COUNT;
}

export function wiringEdgeGroupColorClass(groupKey: string | undefined, groupOrder: readonly string[]): string {
  const index = wiringEdgeGroupColorIndex(groupKey, groupOrder);
  return `xblox-wiring-edge-node__pin-label--group-${index}`;
}
