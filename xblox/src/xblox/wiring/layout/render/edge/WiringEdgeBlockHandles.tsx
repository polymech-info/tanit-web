import { Handle } from "@xyflow/react";
import {
  wiringHandlePositionStyle,
  wiringHandleSideToPosition,
  type WiringHandlePosition,
} from "../../variant";
import type { WiringInputPort, WiringOutputPort } from "../../../types";
import {
  wiringEdgeGroupColorClass,
  wiringEdgeInputIsInactive,
  wiringEdgeOutputIsInactive,
} from "./wiringEdgePorts";

export type WiringEdgeBlockHandlesProps = {
  nodePath: string;
  inputPorts: WiringInputPort[];
  outputPorts: WiringOutputPort[];
  connectedOutputIds: ReadonlySet<string>;
  positions: WiringHandlePosition[];
  nodeWidth: number;
  inputGroupKeyByPortId: ReadonlyMap<string, string>;
  inputGroupOrder: readonly string[];
  onPortDoubleClick?: (blockPath: string, portId: string) => void;
  onPortHover?: (portId: string, target: HTMLElement) => void;
  onPortLeave?: () => void;
  onPortClick?: (portId: string, target: HTMLElement) => void;
};

export function WiringEdgeBlockHandles({
  nodePath,
  inputPorts,
  outputPorts,
  connectedOutputIds,
  positions,
  nodeWidth,
  inputGroupKeyByPortId,
  inputGroupOrder,
  onPortDoubleClick,
  onPortHover,
  onPortLeave,
  onPortClick,
}: WiringEdgeBlockHandlesProps) {
  const inputById = new Map(inputPorts.map((port) => [port.id, port]));
  const outputById = new Map(outputPorts.map((port) => [port.id, port]));

  return (
    <>
      {positions.map((entry) => {
        if (entry.id === "__empty__") return null;
        const inputPort = inputById.get(entry.id);
        const outputPort = outputById.get(entry.id);
        if (!inputPort && !outputPort) return null;

        const isInput = !!inputPort;
        const inactive = inputPort
          ? wiringEdgeInputIsInactive(inputPort)
          : outputPort
            ? wiringEdgeOutputIsInactive(outputPort, connectedOutputIds)
            : false;

        return (
          <Handle
            key={entry.id}
            id={entry.id}
            type={isInput ? "target" : "source"}
            position={wiringHandleSideToPosition(entry.side)}
            isConnectable
            isConnectableStart
            isConnectableEnd={isInput}
            className={[
              "xblox-wiring-handle--edge",
              inputPort
                ? wiringEdgeGroupColorClass(inputGroupKeyByPortId.get(entry.id), inputGroupOrder)
                : "xblox-wiring-edge-node__pin-label--group-out",
              inactive ? "xblox-wiring-handle--inactive" : "",
            ].filter(Boolean).join(" ")}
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
