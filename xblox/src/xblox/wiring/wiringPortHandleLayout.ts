import { wiringHandlePositionsForLayout, type WiringPinLayoutVariant } from "./layout";
import { wiringSideInputGroups } from "./layout/render/shared";
import {
  wiringEdgeFilterInputs,
  wiringEdgeFilterOutputs,
  type WiringEdgeDetailLevel,
  type WiringEdgeParamPreset,
} from "./layout/render/edge/wiringEdgePorts";
import type { WiringHandlePosition } from "./layout/variant";
import type { WiringInputPort, WiringOutputPort } from "./types";

export type BlockHandleLayoutParams = {
  inputs: WiringInputPort[];
  outputs: WiringOutputPort[];
  pinLayout: WiringPinLayoutVariant;
  edgeParamPreset: WiringEdgeParamPreset;
  edgeDetailLevel: WiringEdgeDetailLevel;
  expandedGroups?: ReadonlySet<string>;
  connectedInputPortIds?: readonly string[];
  connectedOutputPortIds?: readonly string[];
};

export function resolveBlockHandlePositions(
  params: BlockHandleLayoutParams,
): WiringHandlePosition[] {
  const connectedInputIds = new Set(params.connectedInputPortIds ?? []);
  const connectedOutputIds = new Set(params.connectedOutputPortIds ?? []);
  const filteredInputs = wiringEdgeFilterInputs(
    params.inputs,
    params.edgeParamPreset,
    connectedInputIds,
  );
  const filteredOutputs = wiringEdgeFilterOutputs(
    params.outputs,
    params.edgeParamPreset,
    connectedOutputIds,
  );
  const inputGroups = wiringSideInputGroups(filteredInputs, params.edgeDetailLevel.showGroup);

  return wiringHandlePositionsForLayout(
    params.pinLayout,
    inputGroups,
    filteredOutputs,
    params.expandedGroups,
    params.edgeDetailLevel,
  );
}

export function blockInputHandleTop(
  params: BlockHandleLayoutParams,
  portId: string,
): number | null {
  return resolveBlockHandlePositions(params).find(
    (entry) => entry.id === portId && (entry.side === "left" || entry.side === "top"),
  )?.top ?? null;
}

export function blockOutputHandleTop(
  params: BlockHandleLayoutParams,
  portId: string,
  nodeHeight?: number,
): number | null {
  const entry = resolveBlockHandlePositions(params).find(
    (candidate) => candidate.id === portId && (candidate.side === "right" || candidate.side === "bottom"),
  );
  if (!entry) return null;
  if (entry.top != null) return entry.top;
  if (entry.side === "bottom" && nodeHeight != null) return nodeHeight;
  return null;
}
