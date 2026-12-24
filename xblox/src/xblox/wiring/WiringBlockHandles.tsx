import { Handle } from "@xyflow/react";
import {
  wiringHandlePositionStyle,
  wiringHandleSideToPosition,
  type WiringHandlePosition,
} from "./layout";
import { WIRING_NODE_LAYOUT } from "./nodeLayout";
import type { WiringInputPort, WiringOutputPort } from "./types";

export type WiringBlockHandlesProps = {
  nodePath: string;
  inputPorts: WiringInputPort[];
  outputPorts: WiringOutputPort[];
  positions: WiringHandlePosition[];
  onPortDoubleClick?: (blockPath: string, portId: string) => void;
  onPortHover?: (portId: string, target: HTMLElement) => void;
  onPortLeave?: () => void;
  onPortClick?: (portId: string, target: HTMLElement) => void;
};

export function WiringBlockHandles({
  nodePath,
  inputPorts,
  outputPorts,
  positions,
  onPortDoubleClick,
  onPortHover,
  onPortLeave,
  onPortClick,
}: WiringBlockHandlesProps) {
  const inputIds = new Set(inputPorts.map((port) => port.id));
  const outputIds = new Set(outputPorts.map((port) => port.id));
  const nodeWidth = WIRING_NODE_LAYOUT.minWidth;

  return (
    <>
      {positions.map((entry) => {
        if (entry.id === "__empty__") return null;
        const isInput = inputIds.has(entry.id);
        const isOutput = outputIds.has(entry.id);
        if (!isInput && !isOutput) return null;

        return (
          <Handle
            key={entry.id}
            id={entry.id}
            type={isInput ? "target" : "source"}
            position={wiringHandleSideToPosition(entry.side)}
            isConnectable
            isConnectableStart
            isConnectableEnd={isInput}
            style={wiringHandlePositionStyle(entry, nodeWidth)}
            onMouseEnter={(event) => {
              onPortHover?.(entry.id, event.currentTarget);
            }}
            onMouseLeave={() => {
              onPortLeave?.();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onPortClick?.(entry.id, event.currentTarget);
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              onPortDoubleClick?.(nodePath, entry.id);
            }}
          />
        );
      })}
    </>
  );
}
