import { useCallback, useMemo, type MouseEvent } from "react";
import type { WiringInputPort, WiringOutputPort } from "../../../types";
import type { useWiringNodePortTooltips } from "../../../useWiringNodePortTooltips";
import { useWiringFlowContext } from "../../../WiringFlowContext";
import { wiringPortPropertyDoubleClick } from "../../../wiringPortPropertyOpen";
import type { WiringEdgeDetailLevel } from "./wiringEdgePorts";
import { wiringEdgeLayoutOptions, wiringEdgeBodyHeight } from "./wiringEdgeLayout";
import {
  wiringEdgeGroupColorClass,
  wiringEdgeInputGroupSections,
  wiringEdgeInputIsInactive,
  wiringEdgeOutputIsInactive,
  wiringEdgePortDisplayLabel,
  wiringEdgePortLabelSegments,
} from "./wiringEdgePorts";
import { WiringEdgeGroupSectionHeader } from "./WiringEdgeGroupSectionHeader";
import { WiringEdgePinLabel } from "./WiringEdgePinLabel";

export type WiringBlockNodeEdgeBodyProps = {
  nodePath: string;
  inputs: WiringInputPort[];
  outputs: WiringOutputPort[];
  connectedOutputIds: ReadonlySet<string>;
  inputGroupKeyByPortId: Map<string, string>;
  inputGroupLabelByPortId: Map<string, string>;
  inputGroupOrder: string[];
  edgeDetailLevel: WiringEdgeDetailLevel;
  positions: Array<{ id: string; side: string; left?: number }>;
  nodeWidth: number;
  portTooltipHandlers: ReturnType<typeof useWiringNodePortTooltips>["portTooltipHandlers"];
};

function pinLabelLeft(left: number | undefined, index: number, count: number, nodeWidth: number): number {
  if (left != null) return left;
  if (count <= 1) return nodeWidth / 2;
  const pad = 28;
  const span = nodeWidth - pad * 2;
  const step = span / (count - 1);
  return pad + step * index;
}

export function WiringBlockNodeEdgeBody({
  nodePath,
  inputs,
  outputs,
  connectedOutputIds,
  inputGroupKeyByPortId,
  inputGroupLabelByPortId,
  inputGroupOrder,
  edgeDetailLevel,
  positions,
  nodeWidth,
  portTooltipHandlers,
}: WiringBlockNodeEdgeBodyProps) {
  const flow = useWiringFlowContext();
  const onPortPropertyDoubleClick = useCallback((portId: string, event: MouseEvent<HTMLElement>) => {
    wiringPortPropertyDoubleClick(event, nodePath, portId, flow?.openBlockPropertyField);
  }, [flow, nodePath]);
  const layout = wiringEdgeLayoutOptions(inputs.length, outputs.length);
  const bodyHeight = wiringEdgeBodyHeight(inputs.length, outputs.length, edgeDetailLevel);
  const positionById = useMemo(
    () => new Map(positions.map((entry) => [entry.id, entry.left])),
    [positions],
  );
  const groupSections = useMemo(
    () => wiringEdgeInputGroupSections(
      inputs,
      inputGroupKeyByPortId,
      inputGroupLabelByPortId,
      positionById,
      nodeWidth,
    ),
    [inputs, inputGroupKeyByPortId, inputGroupLabelByPortId, positionById, nodeWidth],
  );
  const showGroupSections = edgeDetailLevel.showGroup && layout.showInputNames;

  return (
    <div className="xblox-wiring-edge-node__body" style={{ height: bodyHeight }}>
      {showGroupSections ? groupSections.map((section) => (
        <WiringEdgeGroupSectionHeader
          key={section.groupKey + section.left}
          section={section}
          inputGroupOrder={inputGroupOrder}
        />
      )) : null}

      {layout.showInputNames ? inputs.map((port, index) => {
        const groupLabel = inputGroupLabelByPortId.get(port.id);
        const segments = wiringEdgePortLabelSegments(port, edgeDetailLevel, groupLabel, {
          includeGroup: !showGroupSections,
        });
        return (
          <span
            key={port.id}
            className={[
              "xblox-wiring-edge-node__pin-label",
              "xblox-wiring-edge-node__pin-label--in",
              "xblox-wiring-edge-node__pin-label--interactive",
              "xblox-wiring-edge-node__pin-label--stacked",
              wiringEdgeGroupColorClass(inputGroupKeyByPortId.get(port.id), inputGroupOrder),
            ].filter(Boolean).join(" ")}
            style={{ left: pinLabelLeft(positionById.get(port.id), index, inputs.length, nodeWidth) }}
            title={wiringEdgePortDisplayLabel(port, edgeDetailLevel, groupLabel)}
            onDoubleClick={(event) => onPortPropertyDoubleClick(port.id, event)}
            {...portTooltipHandlers(port.id)}
          >
            <WiringEdgePinLabel
              segments={segments}
              side="in"
              muted={wiringEdgeInputIsInactive(port)}
              groupHeaderSpacer={showGroupSections}
            />
          </span>
        );
      }) : null}

      {layout.showInputSummary ? (
        <div className="xblox-wiring-edge-node__summary xblox-wiring-edge-node__summary--in">
          {inputs.length} inputs
        </div>
      ) : null}

      {layout.showOutputSummary ? (
        <div className="xblox-wiring-edge-node__summary xblox-wiring-edge-node__summary--out">
          {outputs.length} outputs
        </div>
      ) : null}

      {layout.showOutputNames ? outputs.map((port, index) => {
        const segments = wiringEdgePortLabelSegments(port, edgeDetailLevel);
        return (
          <span
            key={port.id}
            className={[
              "xblox-wiring-edge-node__pin-label",
              "xblox-wiring-edge-node__pin-label--out",
              "xblox-wiring-edge-node__pin-label--interactive",
              "xblox-wiring-edge-node__pin-label--stacked",
              "xblox-wiring-edge-node__pin-label--group-out",
            ].filter(Boolean).join(" ")}
            style={{ left: pinLabelLeft(positionById.get(port.id), index, outputs.length, nodeWidth) }}
            title={wiringEdgePortDisplayLabel(port, edgeDetailLevel)}
            onDoubleClick={(event) => onPortPropertyDoubleClick(port.id, event)}
            {...portTooltipHandlers(port.id)}
          >
            <WiringEdgePinLabel
              segments={segments}
              side="out"
              muted={wiringEdgeOutputIsInactive(port, connectedOutputIds)}
            />
          </span>
        );
      }) : null}
    </div>
  );
}
