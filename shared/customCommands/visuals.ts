import { COLOR_PRESETS } from "./helpers";
import type { CustomCommandItem } from "./types";

export type CommandButtonKind = "button" | "icon-button" | "dropdown-button";

export type CommandButtonVisual = {
  kind: CommandButtonKind;
  label?: string;
  tooltip?: string;
  icon?: string;
  tint?: string;
};

export const COMMAND_BUTTON_KIND_OPTIONS = [
  { value: "button", label: "Button" },
  { value: "icon-button", label: "Icon Button" },
  { value: "dropdown-button", label: "Dropdown Button" },
] as const;

export const COMMAND_VISUAL_COLOR_PRESETS = COLOR_PRESETS;

export const DEFAULT_COMMAND_BUTTON_VISUAL: CommandButtonVisual = {
  kind: "button",
  label: "Button",
  icon: "settings",
  tint: COLOR_PRESETS[0],
};

export function commandVisualFromItem(item: Partial<CustomCommandItem> = {}): CommandButtonVisual {
  return {
    kind: item.type === "dropdown" ? "dropdown-button" : "button",
    label: item.label || DEFAULT_COMMAND_BUTTON_VISUAL.label,
    tooltip: item.tooltip,
    icon: item.icon || DEFAULT_COMMAND_BUTTON_VISUAL.icon,
    tint: item.tint || DEFAULT_COMMAND_BUTTON_VISUAL.tint,
  };
}
