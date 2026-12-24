import type { NodeProps } from "@xyflow/react";
import { WIRING_DEFAULT_PIN_LAYOUT } from "./layout";
import { WiringBlockNodeByLayout } from "./layout/render";
import type { WiringBlockNodeData } from "./toXYFlow";
import { useWiringFlowContext } from "./WiringFlowContext";

export function WiringBlockNode({ id, data, selected }: NodeProps) {
  const nodeData = data as WiringBlockNodeData;
  const flow = useWiringFlowContext();
  const pinLayout = flow?.pinLayout ?? WIRING_DEFAULT_PIN_LAYOUT;

  return (
    <WiringBlockNodeByLayout
      variant={pinLayout}
      id={id}
      data={nodeData}
      selected={selected}
      expandedGroups={flow?.expandedGroupsByNode[id]}
      toggleGroup={flow?.toggleGroup}
      openScopePicker={flow?.openScopePicker}
    />
  );
}
