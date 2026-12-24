import type { WiringInputGroup } from "../nodeLayout";
import type { WiringHandlePosition } from "./variant";
import {
  wiringEdgeHandleLayout,
  wiringEdgeInputHandleTop,
  wiringNodeHeightEdge,
  WIRING_EDGE_NODE_GAP_Y,
} from "./render/edge/wiringEdgeLayout";

export {
  WIRING_EDGE_NODE_GAP_Y,
  wiringEdgeInputHandleTop,
  wiringNodeHeightEdge,
  wiringEdgeHandleLayout,
};

/**
 * Top/bottom pin layout for vertical renderer.
 */
export function wiringHandlePositionsEdge(
  inputGroups: WiringInputGroup[],
  outputs: { id: string }[],
  expandedGroups?: ReadonlySet<string>,
): WiringHandlePosition[] {
  void expandedGroups;
  const inputs = inputGroups.flatMap((group) => group.ports);
  return wiringEdgeHandleLayout(inputs, outputs, {
    showInputNames: inputs.length > 0 && inputs.length < 7,
    showOutputNames: outputs.length > 0 && outputs.length < 7,
    showInputSummary: inputs.length >= 7,
    showOutputSummary: outputs.length >= 7,
  });
}

/** Compact body height for edge layout. */
export function wiringNodeBodyHeightEdge(
  inputCount: number,
  outputCount: number,
): number {
  return wiringNodeHeightEdge(inputCount, outputCount);
}
