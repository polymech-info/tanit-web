import { createContext, useContext } from "react";
import type { WiringPinLayoutVariant } from "./layout";
import { WIRING_DEFAULT_PIN_LAYOUT } from "./layout";
import type { WiringEdgeDetailKey, WiringEdgeDetailLevel, WiringEdgeParamPreset } from "./layout/render/edge/wiringEdgePorts";
import type { WiringProjection } from "./types";

export type WiringFlowContextValue = {
  projection: WiringProjection;
  pinLayout: WiringPinLayoutVariant;
  edgeParamPreset: WiringEdgeParamPreset;
  edgeDetailLevel: WiringEdgeDetailLevel;
  toggleEdgeDetail: (key: WiringEdgeDetailKey) => void;
  expandedGroupsByNode: Record<string, ReadonlySet<string>>;
  toggleGroup: (nodePath: string, groupKey: string) => void;
  openScopePicker: (blockPath: string, portId: string) => void;
  openBlockPropertyField: (blockPath: string, portId: string) => void;
};

const WiringFlowContext = createContext<WiringFlowContextValue | null>(null);

export function WiringFlowProvider({
  value,
  children,
}: {
  value: WiringFlowContextValue;
  children: React.ReactNode;
}) {
  return (
    <WiringFlowContext.Provider value={value}>
      {children}
    </WiringFlowContext.Provider>
  );
}

export function useWiringFlowContext(): WiringFlowContextValue | null {
  return useContext(WiringFlowContext);
}

/** @deprecated Use useWiringFlowContext().projection */
export function useWiringFlowProjection(): WiringProjection | null {
  return useContext(WiringFlowContext)?.projection ?? null;
}
