export {
  WIRING_DEFAULT_PIN_LAYOUT,
  wiringHandlePositionStyle,
  wiringHandleSideToPosition,
  wiringNodeLayoutClass,
  type WiringHandlePosition,
  type WiringHandleSide,
  type WiringPinLayoutVariant,
} from "./variant";

export { wiringHandlePositionsSide } from "./nodeLayoutSide";
export { wiringHandlePositionsEdge, wiringNodeBodyHeightEdge } from "./nodeLayoutEdge";

export {
  wiringBlockNodeRenderer,
  WiringBlockNodeByLayout,
  type WiringBlockNodeRenderProps,
} from "./render";

import type { WiringInputGroup } from "../nodeLayout";
import type { WiringEdgeDetailLevel } from "./render/edge/wiringEdgePorts";
import type { WiringHandlePosition, WiringPinLayoutVariant } from "./variant";
import { wiringHandlePositionsEdge } from "./nodeLayoutEdge";
import { wiringHandlePositionsSide } from "./nodeLayoutSide";

export function wiringHandlePositionsForLayout(
  variant: WiringPinLayoutVariant,
  inputGroups: WiringInputGroup[],
  outputs: { id: string }[],
  expandedGroups?: ReadonlySet<string>,
  detail?: WiringEdgeDetailLevel,
): WiringHandlePosition[] {
  return variant === "edge"
    ? wiringHandlePositionsEdge(inputGroups, outputs, expandedGroups)
    : wiringHandlePositionsSide(inputGroups, outputs, expandedGroups, detail);
}
