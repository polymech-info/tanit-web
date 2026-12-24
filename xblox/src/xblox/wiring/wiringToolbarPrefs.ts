import {
  WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  WIRING_DEFAULT_EDGE_PARAM_PRESET,
  WIRING_DEFAULT_PIN_LAYOUT,
  type WiringEdgeDetailLevel,
  type WiringEdgeParamPreset,
  type WiringPinLayoutVariant,
} from "./wiringFlowConstants";

export type WiringToolbarPrefs = {
  pinLayout: WiringPinLayoutVariant;
  edgeParamPreset: WiringEdgeParamPreset;
  edgeDetailLevel: WiringEdgeDetailLevel;
  showCompleteFlow: boolean;
  showScopeVariables: boolean;
};

const STORAGE_KEY = "pm.xblox.wiringToolbarPrefs.v1";

export const DEFAULT_WIRING_TOOLBAR_PREFS: WiringToolbarPrefs = {
  pinLayout: WIRING_DEFAULT_PIN_LAYOUT,
  edgeParamPreset: WIRING_DEFAULT_EDGE_PARAM_PRESET,
  edgeDetailLevel: WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  showCompleteFlow: false,
  showScopeVariables: true,
};

export function loadWiringToolbarPrefs(): WiringToolbarPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_WIRING_TOOLBAR_PREFS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WIRING_TOOLBAR_PREFS };
    const parsed = JSON.parse(raw) as Partial<WiringToolbarPrefs>;
    return {
      ...DEFAULT_WIRING_TOOLBAR_PREFS,
      ...parsed,
      edgeDetailLevel: {
        ...DEFAULT_WIRING_TOOLBAR_PREFS.edgeDetailLevel,
        ...parsed.edgeDetailLevel,
      },
    };
  } catch {
    return { ...DEFAULT_WIRING_TOOLBAR_PREFS };
  }
}

export function saveWiringToolbarPrefs(partial: Partial<WiringToolbarPrefs>): void {
  if (typeof window === "undefined") return;
  const next = { ...loadWiringToolbarPrefs(), ...partial };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}
