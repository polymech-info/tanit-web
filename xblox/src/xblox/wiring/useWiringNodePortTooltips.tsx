import { useCallback, useMemo } from "react";
import type { MouseEvent, ReactNode } from "react";
import type { WiringBlockNodeData } from "./toXYFlow";
import { useWiringPortTooltip } from "./useWiringPortTooltip";
import {
  WiringPortTooltipContent,
  wiringInputPortTooltipModel,
  wiringOutputPortTooltipModel,
} from "./wiringPortTooltip";

export function useWiringNodePortTooltips(
  data: WiringBlockNodeData,
  inputGroupByPortId: Map<string, string> = new Map(),
) {
  const { showTooltip, hideTooltip, TooltipPortal } = useWiringPortTooltip();

  const revealPortTooltip = useCallback((portId: string, target: HTMLElement, immediate = false) => {
    const connections = data.portConnectionHints?.[portId];
    const input = data.inputs.find((port) => port.id === portId);
    if (input) {
      showTooltip(
        target,
        <WiringPortTooltipContent
          model={wiringInputPortTooltipModel(input, inputGroupByPortId.get(portId), connections)}
        />,
        immediate,
      );
      return;
    }
    const output = data.outputs.find((port) => port.id === portId);
    if (output) {
      showTooltip(
        target,
        <WiringPortTooltipContent model={wiringOutputPortTooltipModel(output, connections)} />,
        immediate,
      );
    }
  }, [data.inputs, data.outputs, data.portConnectionHints, inputGroupByPortId, showTooltip]);

  const portTooltipHandlers = useCallback((portId: string) => ({
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      revealPortTooltip(portId, event.currentTarget, false);
    },
    onMouseLeave: () => {
      hideTooltip();
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      event.stopPropagation();
      revealPortTooltip(portId, event.currentTarget, true);
    },
  }), [hideTooltip, revealPortTooltip]);

  return useMemo(() => ({
    revealPortTooltip,
    hideTooltip,
    portTooltipHandlers,
    TooltipPortal,
  }), [TooltipPortal, hideTooltip, portTooltipHandlers, revealPortTooltip]);
}
