import type { CSSProperties } from "react";
import { Position } from "@xyflow/react";

/** Where block param pins sit relative to the node card. */
export type WiringPinLayoutVariant = "side" | "edge";

export const WIRING_DEFAULT_PIN_LAYOUT: WiringPinLayoutVariant = "side";

export type WiringHandleSide = "left" | "right" | "top" | "bottom";

export type WiringHandlePosition = {
  id: string;
  side: WiringHandleSide;
  /** Vertical offset for left/right pins (px from node top). */
  top?: number;
  /** Horizontal offset for top/bottom pins (px from node left). */
  left?: number;
};

export function wiringHandleSideToPosition(side: WiringHandleSide): Position {
  switch (side) {
    case "left":
      return Position.Left;
    case "right":
      return Position.Right;
    case "top":
      return Position.Top;
    case "bottom":
      return Position.Bottom;
    default:
      return Position.Left;
  }
}

export function wiringHandlePositionStyle(
  entry: WiringHandlePosition,
  nodeWidth: number,
): CSSProperties {
  if (entry.side === "top" || entry.side === "bottom") {
    const left = entry.left ?? nodeWidth / 2;
    return { left, ...(entry.side === "top" ? { top: 0 } : { bottom: 0 }) };
  }
  return {
    top: entry.top ?? 0,
    transform: "translateY(-50%)",
  };
}

export function wiringNodeLayoutClass(variant: WiringPinLayoutVariant): string {
  return variant === "edge"
    ? "xblox-wiring-node--layout-edge"
    : "xblox-wiring-node--layout-side";
}
