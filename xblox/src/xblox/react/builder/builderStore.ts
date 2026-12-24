import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { create } from "zustand";

import type { BlockNode, LoopSettings, SwitchItemNode } from "@/schema/blocks-file";
import type { DiagramExportOptions } from "@/xblox/diagram/diagram-export-options";
import type { XbloxFeatures } from "@/xblox/features";
import type { LucideIcon } from "lucide-react";
import type { BlockTreeToolbarPanelToggle } from "../BlockTreeToolbar";
import type { XbloxFieldOptions } from "../xblox-property-panel";
import type { ContextMenuState, DragItem, DropPlacement } from "../BlockUtils";
import type { FolderFrame, TreeRow } from "../BlockModel";
import type { PaletteInsertItem } from "../xblox-palette";
import {
  type BlockRunState,
  type CommandPaletteBlock,
  type NativePaletteBlock,
  type PanelWidths,
  type XbloxBuilderProps,
  defaultFeatures as defaultFeaturesValue,
} from "./builderTypes";
import type { BlockPaletteKind } from "../BlockModel";

export type InsertMenuRequest = {
  targetPath: string | null;
  placement: DropPlacement;
};

export type BuilderClipboardAction = {
  id: string;
  label: string;
  icon?: LucideIcon;
  shortcut?: string;
  disabled?: boolean;
};

export type BuilderActions = {
  selectRow: (path: string, event?: MouseEvent<HTMLDivElement>) => void;
  deselectAll: () => void;
  handleTreeKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  activateRow: (path: string) => void;
  toggleRow: (path: string) => void;
  handleDropLine: (targetPath: string, placement: DropPlacement, item: DragItem) => void;
  canDropOnRow: (targetPath: string, placement: DropPlacement, item: DragItem) => boolean;
  canDropInsideRow: (targetPath: string, item: DragItem) => boolean;
  patchRow: (path: string, patch: Partial<Record<string, unknown>>) => void;
  openRow: (path: string) => void;
  openBlockPropertiesAtPath?: (path: string, propertyKey?: string) => void;
  contextMenuRow: (path: string, event: MouseEvent<HTMLDivElement>) => void;
  dropIntoRoot: (item: DragItem) => void;
  updateSelected: (patch: Partial<Record<string, unknown>>) => void;
  onRootScopeDraftChange: (value: string) => void;
  applyRootScopeDraft: () => void;
  commitDescriptionChange: (value: string) => void;
  togglePaletteCollapsed: () => void;
  togglePropsCollapsed: () => void;
  setLogCollapsed: (value: boolean | ((prev: boolean) => boolean)) => void;
  setSearchQuery: (value: string) => void;
  setFocusedPropertyKey: (value: string | null) => void;
  startResize: (side: "palette" | "props", startX: number, startWidth: number) => void;
  startLogResize: (startY: number, startHeight: number) => void;
  insertPaletteItem: (item: PaletteInsertItem) => void;
  openPaletteProperties?: (item: PaletteInsertItem) => void;
  onPreviewKind: (kind: string) => void;
  executeAction: (actionId: string, context?: unknown) => Promise<void>;
  runSelected: () => void;
  runCurrentChain: () => void;
  runAll: () => void;
  deleteSelected: () => void;
  moveSelectedRows: (direction: -1 | 1) => void;
  enterSelectedBlock: () => void;
  navigateToParentBlock: () => void;
  undo: () => void;
  redo: () => void;
  onInsertMenuPick: (item: DragItem) => void;
  closeInsertMenu: () => void;
  closePropsDialog: () => void;
  insertPalettePreviewAndClose: () => void;
  updatePalettePreview: (patch: Partial<Record<string, unknown>>) => void;
  setContextMenu: (value: ContextMenuState | null) => void;
  setDiagramDialogOpen: (value: boolean) => void;
  setDiagramOptions: (value: DiagramExportOptions | ((prev: DiagramExportOptions) => DiagramExportOptions)) => void;
  openRowFromMenu: (path: string) => void;
  openBlockPropertiesFromMenu: (path: string) => void;
  runBlockFromMenu: (path: string, block: BlockNode | SwitchItemNode) => void;
  runChainFromMenu: (path: string) => void;
  moveRowsFromMenu: (path: string, direction: -1 | 1) => void;
  deleteFromMenu: () => void;
};

const noop = () => undefined;
const noopAsync = async () => undefined;

export const defaultBuilderActions: BuilderActions = {
  selectRow: noop,
  deselectAll: noop,
  handleTreeKeyDown: noop,
  activateRow: noop,
  toggleRow: noop,
  handleDropLine: noop,
  canDropOnRow: () => false,
  canDropInsideRow: () => false,
  patchRow: noop,
  openRow: noop,
  contextMenuRow: noop,
  dropIntoRoot: noop,
  updateSelected: noop,
  onRootScopeDraftChange: noop,
  applyRootScopeDraft: noop,
  commitDescriptionChange: noop,
  togglePaletteCollapsed: noop,
  togglePropsCollapsed: noop,
  setLogCollapsed: noop,
  setSearchQuery: noop,
  setFocusedPropertyKey: noop,
  startResize: noop,
  startLogResize: noop,
  insertPaletteItem: noop,
  onPreviewKind: noop,
  executeAction: noopAsync,
  runSelected: noop,
  runCurrentChain: noop,
  runAll: noop,
  deleteSelected: noop,
  moveSelectedRows: noop,
  enterSelectedBlock: noop,
  navigateToParentBlock: noop,
  undo: noop,
  redo: noop,
  onInsertMenuPick: noop,
  closeInsertMenu: noop,
  closePropsDialog: noop,
  insertPalettePreviewAndClose: noop,
  updatePalettePreview: noop,
  setContextMenu: noop,
  setDiagramDialogOpen: noop,
  setDiagramOptions: noop,
  openRowFromMenu: noop,
  openBlockPropertiesFromMenu: noop,
  runBlockFromMenu: noop,
  runChainFromMenu: noop,
  moveRowsFromMenu: noop,
  deleteFromMenu: noop,
};

export type BuilderPropsSlice = {
  value: BlockNode[];
  rootScope: Record<string, unknown>;
  runState?: Record<string, BlockRunState>;
  documentDescription: string;
  running: boolean;
  theme: "dark" | "light";
  palette: BlockPaletteKind[];
  nativePalette: NativePaletteBlock[];
  commandPalette: CommandPaletteBlock[];
  cliCommands: XbloxBuilderProps["cliCommands"];
  appCommands: XbloxBuilderProps["appCommands"];
  variableOptions: XbloxBuilderProps["variableOptions"];
  options?: XbloxFieldOptions;
  logEvents: unknown[];
  documentPath?: string;
  exportDocument?: XbloxBuilderProps["exportDocument"];
  toolbarViewControl?: XbloxBuilderProps["toolbarViewControl"];
  toolbarViewLabel?: XbloxBuilderProps["toolbarViewLabel"];
  treePreview?: XbloxBuilderProps["treePreview"];
  treePreviewBridge: boolean;
  variablesPane: boolean;
  className?: string;
  onSave?: XbloxBuilderProps["onSave"];
  saveDisabled: boolean;
  onRunBlock?: XbloxBuilderProps["onRunBlock"];
  onRunChain?: XbloxBuilderProps["onRunChain"];
  onStopRun?: XbloxBuilderProps["onStopRun"];
  onClearLog?: XbloxBuilderProps["onClearLog"];
  onRootScopeChange?: XbloxBuilderProps["onRootScopeChange"];
  onDocumentDescriptionChange?: XbloxBuilderProps["onDocumentDescriptionChange"];
  onToggleTheme?: XbloxBuilderProps["onToggleTheme"];
  loop?: LoopSettings;
  onLoopChange?: XbloxBuilderProps["onLoopChange"];
  onClearRunState?: XbloxBuilderProps["onClearRunState"];
};

export type BuilderUiState = {
  props: BuilderPropsSlice;
  actions: BuilderActions;
  rows: TreeRow[];
  currentRootListPath: string;
  currentLevelBlocks: BlockNode[];
  treeSelection: string | null;
  treeSelectedBlock: BlockNode | SwitchItemNode | null;
  settledSelectedBlock: BlockNode | SwitchItemNode | null;
  settledNativeBlock?: NativePaletteBlock;
  effectiveNativeBlock?: NativePaletteBlock;
  effectiveBlockKind?: string;
  effectiveBlockLabel?: string;
  selectedPaths: Set<string>;
  open: Set<string>;
  folderStack: FolderFrame[];
  searchQuery: string;
  panelWidths: PanelWidths;
  paletteCollapsed: boolean;
  propsCollapsed: boolean;
  logCollapsed: boolean;
  logHeight: number;
  paletteStuck: boolean;
  propsStuck: boolean;
  canUndo: boolean;
  canRedo: boolean;
  rootScopeDraft: string;
  rootScopeError: string | null;
  focusedPropertyKey: string | null;
  palettePreviewKind: string | null;
  /** True only while inserting from the palette (not when editing a selected block). */
  palettePreviewActive: boolean;
  propsDialogBlock: BlockNode | null;
  propsDialogNativeBlock?: NativePaletteBlock;
  propsDialogOpen: boolean;
  propsDialogEditor: ReactNode;
  contextMenu: ContextMenuState | null;
  contextMenuBlock: BlockNode | SwitchItemNode | null;
  contextMenuCanOpen: boolean;
  insertMenuRequest: InsertMenuRequest | null;
  diagramOptions: DiagramExportOptions;
  diagramDialogOpen: boolean;
  diagramBusy: boolean;
  clipboardActions: BuilderClipboardAction[];
  panelToggles: BlockTreeToolbarPanelToggle[];
  centerTreePreview?: ReactNode;
  treeListVisible: boolean;
  showPalettePanel: boolean;
  showPropertiesPanel: boolean;
  showRunLogPanel: boolean;
  panels: XbloxFeatures["panels"];
  actionsAllowed: XbloxFeatures["actions"];
  diagramExportControl: ReactNode;
  shellStyle: React.CSSProperties;
  panelsStyle: React.CSSProperties;
  centerStackStyle: React.CSSProperties;
};

type BuilderStore = BuilderUiState & {
  patch: (partial: Partial<BuilderUiState>) => void;
  setActions: (partial: Partial<BuilderActions>) => void;
};

const initialProps: BuilderPropsSlice = {
  value: [],
  rootScope: {},
  documentDescription: "",
  running: false,
  theme: "dark",
  palette: [],
  nativePalette: [],
  commandPalette: [],
  cliCommands: [],
  appCommands: [],
  variableOptions: [],
  logEvents: [],
  saveDisabled: false,
  treePreviewBridge: false,
  variablesPane: false,
};

export const useBuilderStore = create<BuilderStore>((set) => ({
  props: initialProps,
  actions: defaultBuilderActions,
  rows: [],
  currentRootListPath: "",
  currentLevelBlocks: [],
  treeSelection: null,
  treeSelectedBlock: null,
  settledSelectedBlock: null,
  selectedPaths: new Set(),
  open: new Set(),
  folderStack: [],
  searchQuery: "",
  panelWidths: { palette: 210, props: 280 },
  paletteCollapsed: false,
  propsCollapsed: false,
  logCollapsed: true,
  logHeight: 170,
  paletteStuck: false,
  propsStuck: false,
  canUndo: false,
  canRedo: false,
  rootScopeDraft: "{}",
  rootScopeError: null,
  focusedPropertyKey: null,
  palettePreviewKind: null,
  palettePreviewActive: false,
  propsDialogBlock: null,
  propsDialogOpen: false,
  propsDialogEditor: null,
  contextMenu: null,
  contextMenuBlock: null,
  contextMenuCanOpen: false,
  insertMenuRequest: null,
  diagramOptions: { theme: "dark" } as DiagramExportOptions,
  diagramDialogOpen: false,
  diagramBusy: false,
  clipboardActions: [],
  panelToggles: [],
  treeListVisible: true,
  showPalettePanel: true,
  showPropertiesPanel: true,
  showRunLogPanel: true,
  panels: defaultFeaturesValue.panels,
  actionsAllowed: defaultFeaturesValue.actions,
  diagramExportControl: null,
  shellStyle: {},
  panelsStyle: {},
  centerStackStyle: {},
  patch: (partial) => set((state) => ({ ...state, ...partial })),
  setActions: (partial) => set((state) => ({ actions: { ...state.actions, ...partial } })),
}));

export function configureBuilderActions(partial: Partial<BuilderActions>) {
  useBuilderStore.getState().setActions(partial);
}

export function patchBuilderStore(partial: Partial<BuilderUiState>) {
  useBuilderStore.getState().patch(partial);
}
