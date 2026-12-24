import { Handle, Position, type NodeProps } from "@xyflow/react";
import { ArrowRight } from "lucide-react";
import type { WiringScopeVariableNodeData } from "./toXYFlow";
import { scopeInputPortId, scopeOutputPortId } from "./scopeVariables";

function kindClass(kind: string): string {
  const safe = kind.replace(/[^a-z0-9_-]/gi, "");
  return safe ? `xblox-wiring-scope__type--${safe}` : "";
}

export function WiringScopeVariableNode({ data, selected }: NodeProps) {
  const nodeData = data as WiringScopeVariableNodeData;
  const title = nodeData.fullLabel ?? nodeData.name;
  const memberHint = nodeData.template && nodeData.members?.length
    ? `${nodeData.members.length} vars`
    : undefined;
  const side = nodeData.side;
  const connectable = !nodeData.template;
  const showWriteTarget = side === "out" || (side == null && (nodeData.hasIncomingWrite || connectable));
  const showReadSource = side === "in" || side == null;

  return (
    <div
      className={[
        "xblox-wiring-scope",
        nodeData.template ? "xblox-wiring-scope--template" : "",
        side === "in" ? "xblox-wiring-scope--side-in" : "",
        side === "out" ? "xblox-wiring-scope--side-out" : "",
        selected ? "xblox-wiring-scope--selected" : "",
      ].filter(Boolean).join(" ")}
    >
      <span className="xblox-wiring-scope__name" title={title}>{nodeData.name}</span>
      <span className={["xblox-wiring-scope__type", kindClass(nodeData.type)].filter(Boolean).join(" ")}>
        {memberHint ?? nodeData.type}
      </span>
      {!nodeData.template ? (
        <div
          className={[
            "xblox-wiring-scope__value",
            nodeData.displayValue ? "" : "xblox-wiring-scope__value--empty",
          ].filter(Boolean).join(" ")}
          title={nodeData.displayValue}
          aria-hidden={nodeData.displayValue ? undefined : true}
        >
          {nodeData.displayValue ? (
            <>
              <ArrowRight className="xblox-wiring-scope__value-icon" aria-hidden="true" />
              <span className="xblox-wiring-scope__value-text">{nodeData.displayValue}</span>
            </>
          ) : null}
        </div>
      ) : null}
      {showWriteTarget ? (
        <Handle
          id={scopeInputPortId(nodeData.scopeId)}
          type="target"
          position={side === "out" ? Position.Left : Position.Top}
          isConnectable={connectable}
          isConnectableStart={false}
          isConnectableEnd={connectable}
          style={side === "out" ? { top: "50%" } : { left: "50%" }}
        />
      ) : null}
      {showReadSource ? (
        <Handle
          id={scopeOutputPortId(nodeData.scopeId)}
          type="source"
          position={side === "in" ? Position.Right : Position.Bottom}
          isConnectable={connectable}
          isConnectableStart={connectable}
          isConnectableEnd={connectable}
          style={side === "in" ? { top: "50%" } : { left: "50%" }}
        />
      ) : null}
    </div>
  );
}
