import { WIRING_NODE_LAYOUT } from "../../../nodeLayout";
import type { WiringHandlePosition } from "../../variant";
import {
  wiringEdgeShouldNamePorts,
  wiringEdgeShowPortSummary,
  wiringEdgeDetailLineCount,
  type WiringEdgeDetailLevel,
} from "./wiringEdgePorts";

export const WIRING_EDGE_NODE_GAP_Y = 120;
/** Includes title padding; keeps a clear gap before input metadata. */
export const WIRING_EDGE_TITLE_HEIGHT = 46;
export const WIRING_EDGE_PIN_PAD = 10;
export const WIRING_EDGE_LABEL_ROW = 17;
export const WIRING_EDGE_LABEL_LINE_H = 14;
export const WIRING_EDGE_LABEL_LINE_GAP = 2;
export const WIRING_EDGE_SUMMARY_ROW = 14;
export const WIRING_EDGE_SEGMENT_PAD = 28;
export const WIRING_EDGE_MIN_PIN_SPACING = 20;

export type WiringEdgeLayoutOptions = {
  showInputNames: boolean;
  showOutputNames: boolean;
  showInputSummary: boolean;
  showOutputSummary: boolean;
};

export function wiringEdgeLayoutOptions(inputCount: number, outputCount: number): WiringEdgeLayoutOptions {
  return {
    showInputNames: wiringEdgeShouldNamePorts(inputCount),
    showOutputNames: wiringEdgeShouldNamePorts(outputCount),
    showInputSummary: wiringEdgeShowPortSummary(inputCount),
    showOutputSummary: wiringEdgeShowPortSummary(outputCount),
  };
}

function distributeWithinSpan(count: number, spanStart: number, spanWidth: number, inset: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [spanStart + spanWidth / 2];
  const usable = Math.max(spanWidth - inset * 2, 1);
  const step = usable / (count - 1);
  return Array.from({ length: count }, (_, index) => spanStart + inset + step * index);
}

export function wiringEdgeHandleLayout(
  inputPorts: { id: string }[],
  outputPorts: { id: string }[],
  layout: WiringEdgeLayoutOptions,
  nodeWidth = WIRING_NODE_LAYOUT.minWidth,
): WiringHandlePosition[] {
  const positions: WiringHandlePosition[] = [];
  const topY = wiringEdgeTopPinY(layout.showInputNames);
  const span = nodeWidth - WIRING_EDGE_SEGMENT_PAD * 2;

  const inputXs = distributeWithinSpan(inputPorts.length, WIRING_EDGE_SEGMENT_PAD, span, 10);
  inputPorts.forEach((port, index) => {
    positions.push({
      id: port.id,
      side: "top",
      left: inputXs[index],
      top: topY,
    });
  });

  const outputXs = distributeWithinSpan(outputPorts.length, WIRING_EDGE_SEGMENT_PAD, span, 10);
  outputPorts.forEach((port, index) => {
    positions.push({
      id: port.id,
      side: "bottom",
      left: outputXs[index],
    });
  });

  return positions;
}

export function wiringEdgeNodeWidth(inputCount: number, outputCount: number): number {
  const pinCount = Math.max(inputCount, outputCount);
  if (pinCount <= 1) return WIRING_NODE_LAYOUT.minWidth;
  const requiredWidth = WIRING_EDGE_SEGMENT_PAD * 2
    + 20
    + (pinCount - 1) * WIRING_EDGE_MIN_PIN_SPACING;
  return Math.max(WIRING_NODE_LAYOUT.minWidth, requiredWidth);
}

export function wiringEdgeTopPinY(showInputNames: boolean): number {
  return WIRING_EDGE_TITLE_HEIGHT + WIRING_EDGE_PIN_PAD + (showInputNames ? WIRING_EDGE_LABEL_ROW : 0) - 4;
}

export function wiringEdgeLabelStackHeight(lineCount: number): number {
  if (lineCount <= 1) return WIRING_EDGE_LABEL_ROW;
  return lineCount * WIRING_EDGE_LABEL_LINE_H + (lineCount - 1) * WIRING_EDGE_LABEL_LINE_GAP;
}

export function wiringEdgeBodyHeight(
  inputCount: number,
  outputCount: number,
  detail: WiringEdgeDetailLevel = { showTypes: false, showValues: false, showGroup: false },
): number {
  const layout = wiringEdgeLayoutOptions(inputCount, outputCount);
  const detailLines = wiringEdgeDetailLineCount(detail);
  const labelStackHeight = wiringEdgeLabelStackHeight(detailLines);
  let height = WIRING_EDGE_PIN_PAD * 2;

  if (layout.showInputNames) height += labelStackHeight;
  else if (layout.showInputSummary) height += WIRING_EDGE_SUMMARY_ROW;

  if (layout.showOutputNames) height += labelStackHeight;
  else if (layout.showOutputSummary) height += WIRING_EDGE_SUMMARY_ROW;

  if ((layout.showInputNames || layout.showInputSummary) && (layout.showOutputNames || layout.showOutputSummary)) {
    height += 6;
  }

  return height;
}

export function wiringNodeHeightEdge(
  inputCount: number,
  outputCount: number,
  detail: WiringEdgeDetailLevel = { showTypes: false, showValues: false, showGroup: false },
): number {
  return WIRING_EDGE_TITLE_HEIGHT + wiringEdgeBodyHeight(inputCount, outputCount, detail);
}

export function wiringEdgeInputHandleTop(inputCount: number): number {
  return wiringEdgeTopPinY(wiringEdgeShouldNamePorts(inputCount));
}
