import type { CSSProperties } from "react";
import { WIRING_INDENT_STEP_PX } from "../../blockPathDepth";
import {
  WIRING_NODE_LAYOUT,
  groupWiringInputs,
  isCollapsibleWiringGroup,
  type WiringInputGroup,
} from "../../nodeLayout";
import type { WiringInputPort } from "../../types";
import type { WiringEdgeDetailLevel } from "./edge/wiringEdgePorts";
import type { WiringBlockNodeData } from "../../toXYFlow";

export function wiringVisibleInputPorts(
  inputGroups: WiringInputGroup[],
  expandedGroups?: ReadonlySet<string>,
): WiringInputPort[] {
  const ports: WiringInputPort[] = [];
  for (const group of inputGroups) {
    const collapsible = isCollapsibleWiringGroup(group.ports.length);
    const expanded = !collapsible || (expandedGroups?.has(group.key) ?? false);
    if (expanded) ports.push(...group.ports);
  }
  return ports;
}

export function wiringSideInputGroups(
  inputs: WiringInputPort[],
  showGroup: boolean,
): WiringInputGroup[] {
  if (showGroup) return groupWiringInputs(inputs);
  if (!inputs.length) return [];
  return [{ key: "__flat__", label: "", ports: inputs }];
}

/** Side layout uses dedicated rows for types/values; detail toggles control those rows only. */
export function wiringBlockNodeInputGroups(inputs: WiringInputPort[]) {
  return groupWiringInputs(inputs);
}

export function wiringBlockNodeStyleVars(
  data: WiringBlockNodeData,
): CSSProperties {
  const { rowHeight, valueRowHeight, valueRowGap } = WIRING_NODE_LAYOUT;
  const portBlockHeight = rowHeight + valueRowGap + valueRowHeight;
  const depth = Math.max(0, data.depth ?? 0);

  return {
    "--xblox-wiring-depth": depth,
    "--xblox-wiring-indent-step": `${WIRING_INDENT_STEP_PX}px`,
    "--xblox-wiring-row-height": `${rowHeight}px`,
    "--xblox-wiring-port-block-height": `${portBlockHeight}px`,
    "--xblox-wiring-group-header-height": `${WIRING_NODE_LAYOUT.groupHeaderHeight}px`,
  } as CSSProperties;
}

export { WIRING_INDENT_STEP_PX, WIRING_NODE_LAYOUT };
