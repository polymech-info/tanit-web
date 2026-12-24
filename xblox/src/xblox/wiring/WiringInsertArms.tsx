import { useMemo } from "react";

import { Plus } from "lucide-react";

import { ViewportPortal, useStore, type Node } from "@xyflow/react";

import type { DropPlacement } from "@/xblox/react/BlockUtils";

import { WIRING_BLOCK_NODE_WIDTH_PX } from "./blockPathDepth";

import { WIRING_DEFAULT_PIN_LAYOUT } from "./layout";

import { WIRING_EDGE_NODE_GAP_Y, WIRING_NODE_TYPE } from "./wiringFlowConstants";

import { useWiringBridge } from "./WiringBridge";

import { useWiringFlowContext } from "./WiringFlowContext";

const NODE_GAP_SIDE = 48;
const INSERT_ARM_RIGHT_PAD = 10;

type InsertSlot = {
  key: string;
  targetPath: string;
  placement: DropPlacement;
  x: number;
  y: number;
};

function blockNodeWidth(node: Node): number {
  return node.measured?.width ?? node.width ?? WIRING_BLOCK_NODE_WIDTH_PX;
}

function blockNodeHeight(node: Node): number {
  return node.measured?.height ?? node.height ?? 120;
}

/** Right edge of the react-flow node box (insert arms sit in the gap to the right). */
function blockNodeRightX(node: Node): number {
  return node.position.x + blockNodeWidth(node);
}

function insertSlotLabel(placement: DropPlacement): string {
  return placement === "before" ? "Insert block before" : "Insert block after";
}

function buildInsertSlots(blockNodes: Node[], nodeGapY: number): InsertSlot[] {
  if (!blockNodes.length) return [];

  const slots: InsertSlot[] = [];
  const first = blockNodes[0];
  const anchorX = blockNodeRightX(first) + INSERT_ARM_RIGHT_PAD;

  slots.push({
    key: `before:${first.id}`,
    targetPath: String(first.id),
    placement: "before",
    x: anchorX,
    y: Math.max(8, first.position.y - nodeGapY * 0.45),
  });

  for (let index = 0; index < blockNodes.length; index += 1) {
    const node = blockNodes[index];
    const next = blockNodes[index + 1];
    const anchorNode = next ?? node;
    const gapCenter = next
      ? node.position.y + blockNodeHeight(node)
        + (next.position.y - node.position.y - blockNodeHeight(node)) * 0.5
      : node.position.y + blockNodeHeight(node) + nodeGapY * 0.45;

    slots.push({
      key: `after:${node.id}`,
      targetPath: String(node.id),
      placement: "after",
      x: blockNodeRightX(anchorNode) + INSERT_ARM_RIGHT_PAD,
      y: gapCenter,
    });
  }

  return slots;
}

export function WiringInsertArms() {
  const bridge = useWiringBridge();
  const flow = useWiringFlowContext();
  const pinLayout = flow?.pinLayout ?? WIRING_DEFAULT_PIN_LAYOUT;
  const nodeGapY = pinLayout === "edge" ? WIRING_EDGE_NODE_GAP_Y : NODE_GAP_SIDE;

  const blockNodes = useStore((state) =>
    state.nodes
      .filter((node) => node.type === WIRING_NODE_TYPE)
      .slice()
      .sort((a, b) => a.position.y - b.position.y));

  const slots = useMemo(
    () => buildInsertSlots(blockNodes, nodeGapY),
    [blockNodes, nodeGapY],
  );

  const openInsertMenu = bridge?.openInsertMenu;
  if (!openInsertMenu || !slots.length) return null;

  return (
    <ViewportPortal>
      {slots.map((slot) => {
        const label = insertSlotLabel(slot.placement);
        return (
          <div
            key={slot.key}
            className="xblox-wiring-insert-arm"
            style={{
              position: "absolute",
              left: slot.x,
              top: slot.y,
              transform: "translate(-100%, -50%)",
            }}
          >
            <span className="xblox-wiring-insert-arm__line" aria-hidden="true" />
            <button
              type="button"
              className="xblox-wiring-insert-arm__btn"
              aria-label={label}
              title={label}
              aria-haspopup="dialog"
              onPointerDown={(event) => {
                event.stopPropagation();
              }}
              onClick={(event) => {
                event.stopPropagation();
                openInsertMenu({
                  targetPath: slot.targetPath,
                  placement: slot.placement,
                  anchorEl: event.currentTarget,
                });
              }}
            >
              <Plus aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </ViewportPortal>
  );
}
