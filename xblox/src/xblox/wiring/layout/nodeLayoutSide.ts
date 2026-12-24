import type { WiringInputGroup } from "../nodeLayout";
import {
  WIRING_NODE_LAYOUT,
  isCollapsibleWiringGroup,
  wiringGroupHeight,
  wiringInputPortBlockHeight,
  wiringInputPortLabelCenterOffset,
} from "../nodeLayout";
import type { WiringEdgeDetailLevel } from "./render/edge/wiringEdgePorts";
import type { WiringHandlePosition } from "./variant";

function isGroupExpanded(
  group: WiringInputGroup,
  expandedGroups?: ReadonlySet<string>,
): boolean {
  if (group.key === "__flat__") return true;
  if (!isCollapsibleWiringGroup(group.ports.length)) return true;
  return expandedGroups?.has(group.key) ?? false;
}

/** Left/right pin positions aligned to port rows (current default). */
export function wiringHandlePositionsSide(
  inputGroups: WiringInputGroup[],
  outputs: { id: string }[],
  expandedGroups?: ReadonlySet<string>,
  detail?: WiringEdgeDetailLevel,
): WiringHandlePosition[] {
  const {
    headerHeight,
    groupHeaderHeight,
    groupDividerHeight,
    rowHeight,
    bodyPaddingY,
  } = WIRING_NODE_LAYOUT;
  const labelCenter = wiringInputPortLabelCenterOffset();
  const showGroup = detail?.showGroup ?? true;
  const positions: WiringHandlePosition[] = [];
  let y = headerHeight + bodyPaddingY;

  if (!inputGroups.length) {
    positions.push({
      id: "__empty__",
      side: "left",
      top: y + rowHeight / 2,
    });
  } else {
    inputGroups.forEach((group, index) => {
      if (showGroup && group.key !== "__flat__" && index > 0) y += groupDividerHeight;

      const collapsible = showGroup && group.key !== "__flat__" && isCollapsibleWiringGroup(group.ports.length);
      const expanded = isGroupExpanded(group, expandedGroups);

      if (collapsible) {
        y += groupHeaderHeight;
        if (expanded) {
          for (const port of group.ports) {
            positions.push({
              id: port.id,
              side: "left",
              top: y + labelCenter,
            });
            y += wiringInputPortBlockHeight(port, detail);
          }
        }
      } else {
        for (const port of group.ports) {
          positions.push({
            id: port.id,
            side: "left",
            top: y + labelCenter,
          });
          y += wiringInputPortBlockHeight(port, detail);
        }
      }
    });
  }

  let outY = headerHeight + bodyPaddingY;
  if (inputGroups.length) {
    inputGroups.forEach((group, index) => {
      if (showGroup && group.key !== "__flat__" && index > 0) outY += groupDividerHeight;
      outY += wiringGroupHeight(group, expandedGroups, detail);
    });
  }
  for (const port of outputs) {
    positions.push({
      id: port.id,
      side: "right",
      top: outY + rowHeight / 2,
    });
    outY += rowHeight;
  }

  return positions;
}
