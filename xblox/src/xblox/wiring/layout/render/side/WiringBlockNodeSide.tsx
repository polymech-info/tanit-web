import { useMemo } from "react";
import {
  WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  WIRING_DEFAULT_EDGE_PARAM_PRESET,
  wiringEdgeFilterInputs,
  wiringEdgeFilterOutputs,
} from "../edge/wiringEdgePorts";
import { useWiringNodePortTooltips } from "../../../useWiringNodePortTooltips";
import { useWiringFlowContext } from "../../../WiringFlowContext";
import { WiringBlockHandles } from "../../../WiringBlockHandles";
import { resolveBlockHandlePositions } from "../../../wiringPortHandleLayout";
import { WiringBlockNodeShell } from "../WiringBlockNodeShell";
import { wiringBlockNodeInputGroups, wiringSideInputGroups, wiringVisibleInputPorts } from "../shared";
import type { WiringBlockNodeRenderProps } from "../types";
import { WiringBlockNodeSideBody } from "./WiringBlockNodeSideBody";

export function WiringBlockNodeSide({
  id,
  data,
  selected,
  expandedGroups,
  toggleGroup,
  openScopePicker,
}: WiringBlockNodeRenderProps) {
  const flow = useWiringFlowContext();
  const edgeParamPreset = flow?.edgeParamPreset ?? WIRING_DEFAULT_EDGE_PARAM_PRESET;
  const edgeDetailLevel = flow?.edgeDetailLevel ?? WIRING_DEFAULT_EDGE_DETAIL_LEVEL;

  const connectedInputIds = useMemo(
    () => new Set(data.connectedInputPortIds ?? []),
    [data.connectedInputPortIds],
  );
  const connectedOutputIds = useMemo(
    () => new Set(data.connectedOutputPortIds ?? []),
    [data.connectedOutputPortIds],
  );

  const filteredInputs = useMemo(
    () => wiringEdgeFilterInputs(data.inputs, edgeParamPreset, connectedInputIds),
    [connectedInputIds, data.inputs, edgeParamPreset],
  );
  const filteredOutputs = useMemo(
    () => wiringEdgeFilterOutputs(data.outputs, edgeParamPreset, connectedOutputIds),
    [connectedOutputIds, data.outputs, edgeParamPreset],
  );

  const inputGroups = useMemo(
    () => wiringSideInputGroups(filteredInputs, edgeDetailLevel.showGroup),
    [edgeDetailLevel.showGroup, filteredInputs],
  );
  const visibleInputs = wiringVisibleInputPorts(inputGroups, expandedGroups);
  const handlePositions = resolveBlockHandlePositions({
    inputs: data.inputs,
    outputs: data.outputs,
    pinLayout: "side",
    edgeParamPreset,
    edgeDetailLevel,
    expandedGroups,
    connectedInputPortIds: data.connectedInputPortIds,
    connectedOutputPortIds: data.connectedOutputPortIds,
  });

  const inputGroupByPortId = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of wiringBlockNodeInputGroups(filteredInputs)) {
      for (const port of group.ports) {
        map.set(port.id, group.label);
      }
    }
    return map;
  }, [filteredInputs]);

  const { revealPortTooltip, hideTooltip, portTooltipHandlers, TooltipPortal } = useWiringNodePortTooltips(
    data,
    inputGroupByPortId,
  );

  return (
    <WiringBlockNodeShell
      id={id}
      data={data}
      selected={selected}
      pinLayout="side"
      body={(
        <WiringBlockNodeSideBody
          nodePath={id}
          outputs={filteredOutputs}
          inputGroups={inputGroups}
          edgeDetailLevel={edgeDetailLevel}
          expandedGroups={expandedGroups}
          onToggleGroup={toggleGroup}
          portTooltipHandlers={portTooltipHandlers}
        />
      )}
      handles={(
        <WiringBlockHandles
          nodePath={id}
          inputPorts={visibleInputs}
          outputPorts={filteredOutputs}
          positions={handlePositions}
          onPortDoubleClick={openScopePicker}
          onPortHover={(portId, target) => revealPortTooltip(portId, target, false)}
          onPortLeave={hideTooltip}
          onPortClick={(portId, target) => revealPortTooltip(portId, target, true)}
        />
      )}
      tooltipPortal={<TooltipPortal />}
    />
  );
}
