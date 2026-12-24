import type { ComponentType } from "react";
import type { WiringPinLayoutVariant } from "../variant";
import { WiringBlockNodeEdge } from "./edge/WiringBlockNodeEdge";
import { WiringBlockNodeSide } from "./side/WiringBlockNodeSide";
import type { WiringBlockNodeRenderProps } from "./types";

const WIRING_BLOCK_NODE_RENDERERS: Record<
  WiringPinLayoutVariant,
  ComponentType<WiringBlockNodeRenderProps>
> = {
  side: WiringBlockNodeSide,
  edge: WiringBlockNodeEdge,
};

export function wiringBlockNodeRenderer(
  variant: WiringPinLayoutVariant,
): ComponentType<WiringBlockNodeRenderProps> {
  return WIRING_BLOCK_NODE_RENDERERS[variant];
}
