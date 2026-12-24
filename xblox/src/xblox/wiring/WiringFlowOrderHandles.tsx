import { Handle, Position } from "@xyflow/react";
import {
  WIRING_EXECUTION_SOURCE_HANDLE,
  WIRING_EXECUTION_TARGET_HANDLE,
} from "./wiringFlowConstants";

/** Hidden anchors for read-only execution-order overlay edges (all pin layouts). */
export function WiringFlowOrderHandles() {
  return (
    <>
      <Handle
        id={WIRING_EXECUTION_TARGET_HANDLE}
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="xblox-wiring-flow-handle"
      />
      <Handle
        id={WIRING_EXECUTION_SOURCE_HANDLE}
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="xblox-wiring-flow-handle"
      />
    </>
  );
}
