import { useMemo } from "react";

import { useWiringFlowContext } from "../../../WiringFlowContext";

import { useWiringNodePortTooltips } from "../../../useWiringNodePortTooltips";

import { wiringBlockNodeInputGroups } from "../shared";

import type { WiringBlockNodeRenderProps } from "../types";

import { WiringBlockNodeEdgeBody } from "./WiringBlockNodeEdgeBody";

import { WiringBlockNodeEdgeShell } from "./WiringBlockNodeEdgeShell";

import { WiringEdgeBlockHandles } from "./WiringEdgeBlockHandles";

import { wiringEdgeHandleLayout, wiringEdgeLayoutOptions, wiringEdgeNodeWidth } from "./wiringEdgeLayout";

import {
  WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  WIRING_DEFAULT_EDGE_PARAM_PRESET,
  wiringEdgeFilterInputs,
  wiringEdgeFilterOutputs,
  wiringEdgeInputGroupOrder,
} from "./wiringEdgePorts";

export function WiringBlockNodeEdge({
  id,
  data,
  selected,
  openScopePicker,
}: WiringBlockNodeRenderProps) {
  const flowContext = useWiringFlowContext();
  const edgeParamPreset = flowContext?.edgeParamPreset ?? WIRING_DEFAULT_EDGE_PARAM_PRESET;
  const edgeDetailLevel = flowContext?.edgeDetailLevel ?? WIRING_DEFAULT_EDGE_DETAIL_LEVEL;



  const connectedInputIds = useMemo(

    () => new Set(data.connectedInputPortIds ?? []),

    [data.connectedInputPortIds],

  );

  const connectedOutputIds = useMemo(

    () => new Set(data.connectedOutputPortIds ?? []),

    [data.connectedOutputPortIds],

  );



  const inputs = useMemo(

    () => wiringEdgeFilterInputs(data.inputs, edgeParamPreset, connectedInputIds),

    [data.inputs, edgeParamPreset, connectedInputIds],

  );

  const outputs = useMemo(

    () => wiringEdgeFilterOutputs(data.outputs, edgeParamPreset, connectedOutputIds),

    [data.outputs, edgeParamPreset, connectedOutputIds],

  );
  const nodeWidth = wiringEdgeNodeWidth(inputs.length, outputs.length);



  const inputGroups = wiringBlockNodeInputGroups(data.inputs);

  const inputGroupOrder = useMemo(() => wiringEdgeInputGroupOrder(inputGroups), [inputGroups]);



  const inputGroupByPortId = useMemo(() => {

    const map = new Map<string, string>();

    for (const group of inputGroups) {

      for (const port of group.ports) {

        map.set(port.id, group.label);

      }

    }

    return map;

  }, [inputGroups]);



  const inputGroupKeyByPortId = useMemo(() => {

    const map = new Map<string, string>();

    for (const group of inputGroups) {

      for (const port of group.ports) {

        map.set(port.id, group.key);

      }

    }

    return map;

  }, [inputGroups]);



  const { revealPortTooltip, hideTooltip, portTooltipHandlers, TooltipPortal } = useWiringNodePortTooltips(

    data,

    inputGroupByPortId,

  );



  const positions = useMemo(

    () => wiringEdgeHandleLayout(

      inputs,

      outputs,

      wiringEdgeLayoutOptions(inputs.length, outputs.length),
      nodeWidth,

    ),

    [inputs, nodeWidth, outputs],

  );



  return (

    <WiringBlockNodeEdgeShell

      id={id}

      data={data}

      selected={selected}
      nodeWidth={nodeWidth}

      body={(

        <WiringBlockNodeEdgeBody

          nodePath={id}

          inputs={inputs}

          outputs={outputs}

          connectedOutputIds={connectedOutputIds}

          inputGroupKeyByPortId={inputGroupKeyByPortId}
          inputGroupLabelByPortId={inputGroupByPortId}
          inputGroupOrder={inputGroupOrder}
          edgeDetailLevel={edgeDetailLevel}
          positions={positions}
          nodeWidth={nodeWidth}

          portTooltipHandlers={portTooltipHandlers}

        />

      )}

      handles={(

        <WiringEdgeBlockHandles

          nodePath={id}

          inputPorts={inputs}

          outputPorts={outputs}

          connectedOutputIds={connectedOutputIds}

          positions={positions}
          nodeWidth={nodeWidth}
          inputGroupKeyByPortId={inputGroupKeyByPortId}
          inputGroupOrder={inputGroupOrder}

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

