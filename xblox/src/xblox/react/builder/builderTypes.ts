import type { ReactNode } from "react";

import type {
  AppCommandOption,
  CliCommandOption,
  CommandVariableOption,
} from "@pm/shared/customCommands/types";
import type { BlockManifest } from "@pm/shared/xblox/manifest";
import type { BlockNode, LoopSettings, SwitchItemNode, BlocksFile } from "@/schema/blocks-file";
import type { XbloxFeatures } from "@/xblox/features";
import type { DiagramExportOptions } from "@/xblox/diagram/diagram-export-options";
import type { BlockPaletteKind } from "../BlockModel";
import type { XbloxFieldOptions } from "../xblox-property-panel";

export type BlockRunStatus = "idle" | "running" | "ok" | "error" | "skipped";
export type BlockRunState = {
  status: BlockRunStatus;
  error?: string;
};

export type CommandPaletteBlock = {
  id: string;
  label: string;
  description?: string;
  block: BlockNode;
};

export type NativePaletteBlock = Omit<BlockManifest, "block"> & {
  helpMd?: string;
  block: BlockNode;
};

export interface XbloxBuilderProps {
  value: BlockNode[];
  onChange: (value: BlockNode[]) => void;
  rootScope?: Record<string, unknown>;
  onRootScopeChange?: (value: Record<string, unknown>) => void;
  runState?: Record<string, BlockRunState>;
  onRunBlock?: (block: BlockNode | SwitchItemNode, path: string) => void | Promise<void>;
  onRunChain?: (blocks: BlockNode[], listPath: string, startIndex?: number) => void | Promise<void>;
  onRunAll?: () => void | Promise<void>;
  onStopRun?: () => void;
  onClearRunState?: () => void;
  loop?: LoopSettings;
  onLoopChange?: (next: Partial<LoopSettings>) => void;
  documentDescription?: string;
  onDocumentDescriptionChange?: (value: string) => void;
  running?: boolean;
  selectedPath?: string | null;
  onSelectionChange?: (path: string | null, block: BlockNode | SwitchItemNode | null) => void;
  onSave?: () => void;
  saveDisabled?: boolean;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
  palette?: BlockPaletteKind[];
  nativePalette?: NativePaletteBlock[];
  commandPalette?: CommandPaletteBlock[];
  cliCommands?: CliCommandOption[];
  appCommands?: AppCommandOption[];
  variableOptions?: CommandVariableOption[];
  options?: XbloxFieldOptions;
  logEvents?: unknown[];
  onClearLog?: () => void;
  documentPath?: string;
  documentDirty?: boolean;
  exportDocument?: BlocksFile;
  diagramOptions?: DiagramExportOptions;
  onDiagramOptionsChange?: (next: DiagramExportOptions) => void;
  toolbarViewControl?: ReactNode;
  toolbarViewLabel?: string;
  treePreview?: ReactNode;
  /** When true, treePreview is wrapped with WiringBridgeProvider for binding edits. */
  treePreviewBridge?: boolean;
  /** Center pane shows the same context Variables editor as the props/bottom panes. */
  variablesPane?: boolean;
  features?: XbloxFeatures;
  initialCollapsedPanels?: {
    palette?: boolean;
    properties?: boolean;
    runLog?: boolean;
  };
  className?: string;
}

export const PANEL_WIDTHS_STORAGE_KEY = "pm.xblox.panelWidths.v1";
export const PALETTE_COLLAPSED_STORAGE_KEY = "pm.xblox.paletteCollapsed.v1";
export const PROPS_COLLAPSED_STORAGE_KEY = "pm.xblox.propsCollapsed.v1";
export const PALETTE_STUCK_STORAGE_KEY = "pm.xblox.paletteStuck.v1";
export const PROPS_STUCK_STORAGE_KEY = "pm.xblox.propsStuck.v1";
export const LOG_COLLAPSED_STORAGE_KEY = "pm.xblox.logCollapsed.v1";
export const LOG_HEIGHT_STORAGE_KEY = "pm.xblox.logHeight.v1";
export const PALETTE_MIN_WIDTH = 180;
export const PALETTE_MAX_WIDTH = 550;
export const PROPS_MIN_WIDTH = 240;
export const PROPS_MAX_WIDTH = 730;
export const BUILDER_CENTER_MIN_WIDTH = 180;
export const BUILDER_RESIZE_CHROME_WIDTH = 16;
export const LOG_MIN_HEIGHT = 120;
/** Design baseline at 1x HDPI; side panels auto-collapse below proportional breakpoints. */
export const BUILDER_REFERENCE_WIDTH = 1400;
export const BUILDER_HIDE_PALETTE_BELOW = Math.round(BUILDER_REFERENCE_WIDTH * 0.86);
export const BUILDER_HIDE_PROPS_BELOW = Math.round(BUILDER_REFERENCE_WIDTH * 0.7);

export const defaultPalette: BlockPaletteKind[] = [
  "command",
  "setVariable",
  "getVariable",
  "log",
  "runScript",
  "wait",
  "if",
  "elseIf",
  "else",
  "for",
  "while",
  "switch",
  "case",
  "switchDefault",
  "break",
];

export type PanelWidths = {
  palette: number;
  props: number;
};

export type UndoSnapshot = {
  blocks: BlockNode[];
  description: string;
};

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function constrainPanelWidths(widths: PanelWidths, builderWidth: number, preserveSide?: keyof PanelWidths): PanelWidths {
  const availableForPanels = Math.max(PALETTE_MIN_WIDTH + PROPS_MIN_WIDTH, builderWidth - BUILDER_CENTER_MIN_WIDTH - BUILDER_RESIZE_CHROME_WIDTH);
  let palette = clamp(widths.palette, PALETTE_MIN_WIDTH, PALETTE_MAX_WIDTH);
  let props = clamp(widths.props, PROPS_MIN_WIDTH, PROPS_MAX_WIDTH);

  if (palette + props <= availableForPanels) return { palette, props };

  if (preserveSide === "props") {
    props = clamp(props, PROPS_MIN_WIDTH, Math.min(PROPS_MAX_WIDTH, availableForPanels - PALETTE_MIN_WIDTH));
    palette = clamp(palette, PALETTE_MIN_WIDTH, availableForPanels - props);
    return { palette, props };
  }

  if (preserveSide === "palette") {
    palette = clamp(palette, PALETTE_MIN_WIDTH, Math.min(PALETTE_MAX_WIDTH, availableForPanels - PROPS_MIN_WIDTH));
    props = clamp(props, PROPS_MIN_WIDTH, availableForPanels - palette);
    return { palette, props };
  }

  const paletteExcess = Math.max(0, palette - PALETTE_MIN_WIDTH);
  const propsExcess = Math.max(0, props - PROPS_MIN_WIDTH);
  const overflow = palette + props - availableForPanels;
  const shrinkable = paletteExcess + propsExcess;
  if (shrinkable <= 0) return { palette, props };

  palette -= overflow * (paletteExcess / shrinkable);
  props -= overflow * (propsExcess / shrinkable);
  return {
    palette: clamp(Math.round(palette), PALETTE_MIN_WIDTH, PALETTE_MAX_WIDTH),
    props: clamp(Math.round(props), PROPS_MIN_WIDTH, PROPS_MAX_WIDTH),
  };
}

export function readPaletteCollapsed(): boolean {
  try {
    return window.localStorage.getItem(PALETTE_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistPaletteCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(PALETTE_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

export function readPropsCollapsed(): boolean {
  try {
    return window.localStorage.getItem(PROPS_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistPropsCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(PROPS_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

export function readPaletteStuck(): boolean {
  try {
    return window.localStorage.getItem(PALETTE_STUCK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistPaletteStuck(stuck: boolean) {
  try {
    window.localStorage.setItem(PALETTE_STUCK_STORAGE_KEY, stuck ? "1" : "0");
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

export function readPropsStuck(): boolean {
  try {
    return window.localStorage.getItem(PROPS_STUCK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistPropsStuck(stuck: boolean) {
  try {
    window.localStorage.setItem(PROPS_STUCK_STORAGE_KEY, stuck ? "1" : "0");
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

export function readLogCollapsed(): boolean {
  try {
    const raw = window.localStorage.getItem(LOG_COLLAPSED_STORAGE_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function persistLogCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(LOG_COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

export function readLogHeight(): number {
  try {
    const raw = window.localStorage.getItem(LOG_HEIGHT_STORAGE_KEY);
    const parsed = raw == null ? NaN : Number(raw);
    if (Number.isFinite(parsed)) return Math.max(LOG_MIN_HEIGHT, parsed);
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
  return 170;
}

export function persistLogHeight(height: number) {
  try {
    window.localStorage.setItem(LOG_HEIGHT_STORAGE_KEY, String(height));
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

export function readPanelWidths(): PanelWidths {
  try {
    const raw = window.localStorage.getItem(PANEL_WIDTHS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      return {
        palette: clamp(Number(parsed.palette) || 220, PALETTE_MIN_WIDTH, PALETTE_MAX_WIDTH),
        props: clamp(Number(parsed.props) || 320, PROPS_MIN_WIDTH, PROPS_MAX_WIDTH),
      };
    }
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
  return { palette: 210, props: 280 };
}

export function persistPanelWidths(widths: PanelWidths) {
  try {
    window.localStorage.setItem(PANEL_WIDTHS_STORAGE_KEY, JSON.stringify(widths));
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

export const styles = {
  shell: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--xblox-builder-gap, 12px)",
    minHeight: 480,
    color: "var(--xblox-text, #d7dee9)",
  },
  panels: {
    display: "grid",
    gridTemplateColumns: "var(--xblox-builder-columns, 220px minmax(320px, 1fr) 320px)",
    gap: "var(--xblox-builder-gap, 12px)",
    minHeight: 0,
    minWidth: 0,
    flex: "1 1 auto",
  },
  panel: {
    border: "1px solid var(--xblox-button-border, #334155)",
    borderRadius: "var(--xblox-panel-radius, 12px)",
    background: "var(--xblox-panel-bg, #0f172a)",
    padding: "var(--xblox-panel-pad, 12px)",
    minHeight: 0,
  },
};

export const defaultFeatures: XbloxFeatures = {
  panels: {
    commandStrip: true,
    debug: true,
    palette: true,
    properties: true,
    runLog: true,
    help: true,
    mermaid: true,
    wiring: true,
  },
  actions: {
    save: true,
    run: true,
    runChain: true,
    stop: true,
    clearRunState: true,
    loop: true,
    undoRedo: true,
    clipboard: true,
    delete: true,
    move: true,
    navigate: true,
    search: true,
    theme: true,
    mermaidFullscreen: true,
    propertiesDialog: true,
  },
};
