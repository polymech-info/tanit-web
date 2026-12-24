import type { WiringEdgeDetailKey, WiringEdgeParamPreset } from "./layout/render/edge/wiringEdgePorts";
import type { WiringPinLayoutVariant } from "./layout";

/** Bottom wiring toolbar shortcuts (Ctrl+1…9, Ctrl+0). */
export type WiringToolbarShortcutAction =
  | { kind: "pinLayout"; value: WiringPinLayoutVariant }
  | { kind: "toggleScopeVariables" }
  | { kind: "edgeParamPreset"; value: WiringEdgeParamPreset }
  | { kind: "toggleEdgeDetail"; key: WiringEdgeDetailKey }
  | { kind: "toggleCompleteFlow" }
  | { kind: "fitView" };

export const WIRING_TOOLBAR_SHORTCUT_ACTIONS: readonly WiringToolbarShortcutAction[] = [
  { kind: "pinLayout", value: "side" },
  { kind: "pinLayout", value: "edge" },
  { kind: "toggleScopeVariables" },
  { kind: "edgeParamPreset", value: "wired" },
  { kind: "edgeParamPreset", value: "all" },
  { kind: "toggleEdgeDetail", key: "showGroup" },
  { kind: "toggleEdgeDetail", key: "showTypes" },
  { kind: "toggleEdgeDetail", key: "showValues" },
  { kind: "toggleCompleteFlow" },
  { kind: "fitView" },
] as const;

export function wiringToolbarShortcutLabel(index: number): string | null {
  const labels = [
    "Side pins",
    "Vertical pins",
    "Show scope variables",
    "Wired params",
    "All params",
    "Show group",
    "Show types",
    "Show set values",
    "Show complete data flow",
    "Fit flow to view",
  ] as const;
  return labels[index] ?? null;
}

/** Returns 0-based action index, or null if not a wiring toolbar shortcut. */
export function wiringToolbarShortcutIndex(event: KeyboardEvent): number | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return null;
  if (event.key >= "1" && event.key <= "9") {
    return Number.parseInt(event.key, 10) - 1;
  }
  if (event.key === "0") {
    return WIRING_TOOLBAR_SHORTCUT_ACTIONS.length - 1;
  }
  const match = /^(?:Digit|Numpad)([0-9])$/.exec(event.code);
  if (!match) return null;
  const digit = Number.parseInt(match[1], 10);
  if (digit >= 1 && digit <= 9) return digit - 1;
  if (digit === 0) return WIRING_TOOLBAR_SHORTCUT_ACTIONS.length - 1;
  return null;
}

export function wiringToolbarShortcutHint(index: number): string {
  if (index === WIRING_TOOLBAR_SHORTCUT_ACTIONS.length - 1) return "Ctrl+0";
  return `Ctrl+${index + 1}`;
}
