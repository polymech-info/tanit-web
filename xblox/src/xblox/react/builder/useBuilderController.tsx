import { useCallback, useEffect, useMemo, useState, type MouseEvent } from "react";

import { actionStore } from "@pm/shared/actions/store";
import { useT } from "@pm/shared/i18n/I18nContext";
import { isKeyboardTypingContext } from "@pm/shared/keyboard";
import type { BlockNode, SwitchItemNode } from "@/schema/blocks-file";
import {
  loadDiagramExportOptions,
  type DiagramExportOptions,
} from "@/xblox/diagram/diagram-export-options";
import { prefetchBlockHelpKinds } from "@/xblox/react/blockHelpCache";

import { createDefaultBlock, getBlockAtPath, getChildren, updateAtPath } from "../BlockModel";
import { cloneBlock, type ContextMenuState } from "../BlockUtils";
import { syncBlockTreeSelectedPaths } from "../BlockTreeStore";
import { DiagramExportToolbarButton } from "../DiagramExportDialog";
import { type BlockTreeToolbarPanelToggle } from "../BlockTreeToolbar";
import { XbloxBlockPropertyEditor } from "../xblox-property-panel";
import { Variables } from "../Variables";
import type { PaletteInsertItem } from "../xblox-palette";
import { builderRefs } from "./builderRefs";
import { defaultFeatures, defaultPalette, type XbloxBuilderProps } from "./builderTypes";
import { type BuilderActions } from "./builderStore";
import { useBuilderClipboard } from "./hooks/useBuilderClipboard";
import { useBuilderDragDrop } from "./hooks/useBuilderDragDrop";
import { useBuilderPanelLayout } from "./hooks/useBuilderPanelLayout";
import { useBuilderSelection } from "./hooks/useBuilderSelection";
import { useBuilderStoreSync } from "./hooks/useBuilderStoreSync";
import { useBuilderUndo } from "./hooks/useBuilderUndo";
import { useBuilderWiringBridge } from "./hooks/useBuilderWiringBridge";

export function useBuilderController({
  value,
  onChange,
  rootScope = {},
  onRootScopeChange,
  runState,
  onRunBlock,
  onRunChain,
  onRunAll,
  onStopRun,
  onClearRunState,
  loop,
  onLoopChange,
  documentDescription = "",
  onDocumentDescriptionChange,
  running = false,
  selectedPath,
  onSelectionChange,
  onSave,
  saveDisabled = false,
  theme = "dark",
  onToggleTheme,
  palette = defaultPalette,
  nativePalette = [],
  commandPalette = [],
  cliCommands = [],
  appCommands = [],
  variableOptions = [],
  options,
  logEvents = [],
  onClearLog,
  documentPath,
  exportDocument,
  diagramOptions: controlledDiagramOptions,
  onDiagramOptionsChange,
  toolbarViewControl,
  toolbarViewLabel,
  treePreview,
  treePreviewBridge = false,
  variablesPane = false,
  features = defaultFeatures,
  initialCollapsedPanels,
  className,
}: XbloxBuilderProps): void {
  const t = useT();
  const panels = features.panels;
  const actions = features.actions;
  const showPalettePanel = panels.palette;
  const showPropertiesPanel = panels.properties;
  const showRunLogPanel = panels.runLog || panels.help || Boolean(onDocumentDescriptionChange) || Boolean(onRootScopeChange);

  const [propsDialogOpen, setPropsDialogOpen] = useState(false);
  const [palettePreviewKind, setPalettePreviewKind] = useState<string | null>(null);
  const [palettePreviewBlock, setPalettePreviewBlock] = useState<BlockNode | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [focusedPropertyKey, setFocusedPropertyKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [internalDiagramOptions, setInternalDiagramOptions] = useState<DiagramExportOptions>(() => loadDiagramExportOptions(theme));
  const [diagramDialogOpen, setDiagramDialogOpen] = useState(false);
  const [diagramBusy, setDiagramBusy] = useState(false);

  const rootScopeJson = useMemo(() => JSON.stringify(rootScope, null, 2), [rootScope]);
  const [rootScopeDraft, setRootScopeDraft] = useState(rootScopeJson);
  const [rootScopeError, setRootScopeError] = useState<string | null>(null);

  const diagramOptions = controlledDiagramOptions ?? internalDiagramOptions;
  const setDiagramOptions = onDiagramOptionsChange ?? setInternalDiagramOptions;

  const closePropsDialog = useCallback(() => {
    setPropsDialogOpen(false);
    setPalettePreviewBlock(null);
    setPalettePreviewKind(null);
  }, []);

  const {
    canUndo,
    canRedo,
    undo,
    redo,
    commitChange,
    commitDescriptionChange,
  } = useBuilderUndo({
    value,
    documentDescription,
    documentPath,
    onChange,
    onDocumentDescriptionChange,
  });

  const {
    panelWidths,
    paletteCollapsed,
    propsCollapsed,
    logCollapsed,
    setLogCollapsed,
    logHeight,
    paletteStuck,
    propsStuck,
    shellStyle,
    panelsStyle,
    centerStackStyle,
    togglePaletteCollapsed,
    togglePropsCollapsed,
    expandPropsPanel,
    startResize,
    startLogResize,
  } = useBuilderPanelLayout({
    showPalettePanel,
    showPropertiesPanel,
    initialCollapsedPanels,
  });

  const selection = useBuilderSelection({
    value,
    selectedPath,
    onSelectionChange,
    searchQuery,
    actions,
    commitChange,
    onRunBlock,
    onRunChain,
    onRunAll,
    onSave,
    saveDisabled,
    undo,
    redo,
  });

  const { copySelected, pasteClipboard, clipboardActions } = useBuilderClipboard({
    value,
    rows: selection.rows,
    treePreviewBridge,
    actions,
    commitChange,
    selection,
  });

  const dragDrop = useBuilderDragDrop({
    value,
    commitChange,
    selection,
    onPaletteInsert: () => {
      setPalettePreviewKind(null);
      setPalettePreviewBlock(null);
    },
  });

  const openBlockPropertiesAtPath = useCallback(
    (path: string, propertyKey?: string) => {
      setPalettePreviewBlock(null);
      setPalettePreviewKind(null);
      selection.setSelectedPaths(new Set([path]));
      selection.setAnchorPath(path);
      syncBlockTreeSelectedPaths(new Set([path]));
      selection.publishSelection(path, { immediate: true });
      if (propertyKey) {
        setFocusedPropertyKey(propertyKey);
        if (showPropertiesPanel && propsCollapsed) {
          expandPropsPanel();
        }
      }
      if (actions.propertiesDialog) {
        setPropsDialogOpen(true);
      }
    },
    [actions.propertiesDialog, expandPropsPanel, propsCollapsed, selection, showPropertiesPanel],
  );

  const { renderedTreePreview } = useBuilderWiringBridge({
    value,
    treePreview,
    treePreviewBridge,
    palette,
    nativePalette,
    commandPalette,
    theme,
    actions,
    commitChange,
    onChange,
    onContextMenu: (path, x, y) => setContextMenu({ x, y, path }),
    openBlockPropertiesAtPath: actions.propertiesDialog ? openBlockPropertiesAtPath : undefined,
    selection,
    insertBlockRelative: dragDrop.insertBlockRelative,
    openInsertMenu: dragDrop.openInsertMenu,
    copySelected,
    pasteClipboard,
    undo,
    redo,
  });

  useEffect(() => {
    (setDiagramOptions as (value: DiagramExportOptions | ((prev: DiagramExportOptions) => DiagramExportOptions)) => void)(
      (current) => ({ ...current, theme }),
    );
  }, [setDiagramOptions, theme]);

  useEffect(() => {
    if (!panels.help) return;
    const kinds = new Set<string>();
    for (const row of selection.rows) {
      const kind = row.block?.kind;
      if (typeof kind === "string" && kind) kinds.add(kind);
    }
    const lang = (window as Window & { SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } } })
      .SYSTEM_CONTEXT?.language?.displayLanguage ?? "en";
    prefetchBlockHelpKinds(kinds, lang);
  }, [panels.help, selection.rows]);

  useEffect(() => {
    if (selection.treeSelection !== null) setPalettePreviewKind(null);
  }, [selection.treeSelection]);

  useEffect(() => {
    if (!selection.settledSelectedBlock && !palettePreviewBlock) setPropsDialogOpen(false);
  }, [palettePreviewBlock, selection.settledSelectedBlock]);

  useEffect(() => {
    if (!propsDialogOpen) return;
    builderRefs.propsDialog.current?.focus({ preventScroll: true });
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".pm-variable-builder-overlay")) return;
      event.preventDefault();
      event.stopPropagation();
      closePropsDialog();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [closePropsDialog, propsDialogOpen]);

  useEffect(() => {
    setRootScopeDraft(rootScopeJson);
    setRootScopeError(null);
  }, [rootScopeJson]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", close);
    };
  }, [contextMenu]);

  const executeAction = useCallback(async (actionId: string, context?: unknown) => {
    const action = actionStore.getAction(actionId);
    if (!action || action.disabled) return;
    await action.handler(context);
  }, []);

  const openPaletteProperties = useCallback((item: PaletteInsertItem) => {
    const block = item.source === "palette" ? createDefaultBlock(item.kind) : cloneBlock(item.block);
    setPalettePreviewKind(item.source === "palette" ? item.kind : String(block.kind ?? ""));
    setPalettePreviewBlock(block);
    setPropsDialogOpen(true);
    selection.publishSelection(null);
    selection.setSelectedPaths(new Set());
    selection.setAnchorPath(null);
  }, [selection]);

  const updatePalettePreview = useCallback((patch: Partial<Record<string, unknown>>) => {
    setPalettePreviewBlock((current) => (current ? { ...current, ...patch } as BlockNode : current));
  }, []);

  const insertPalettePreviewAndClose = useCallback(() => {
    if (!palettePreviewBlock) return;
    dragDrop.insertBlockAtCurrentPosition(palettePreviewBlock);
    closePropsDialog();
  }, [closePropsDialog, dragDrop, palettePreviewBlock]);

  const contextMenuBlock = contextMenu ? getBlockAtPath(value, contextMenu.path) : null;
  const contextMenuCanOpen = Boolean(contextMenuBlock && getChildren(contextMenuBlock).length);

  const contextMenuRow = useCallback(
    (path: string, event: MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (!selection.selectedPaths.has(path)) {
        selection.setSelectedPaths(new Set([path]));
        selection.setAnchorPath(path);
        selection.publishSelection(path, { immediate: true });
      }
      setContextMenu({ x: event.clientX, y: event.clientY, path });
    },
    [selection],
  );

  const updateSelected = useCallback(
    (patch: Partial<Record<string, unknown>>) => {
      const path = selection.settledSelectionPath ?? selection.treeSelection;
      if (!path) return;
      commitChange(updateAtPath(value, path, patch));
    },
    [commitChange, selection.settledSelectionPath, selection.treeSelection, value],
  );

  const applyRootScopeDraft = useCallback(() => {
    if (!onRootScopeChange) return;
    try {
      const parsed = rootScopeDraft.trim() ? JSON.parse(rootScopeDraft) : {};
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setRootScopeError("Root scope must be a JSON object.");
        return;
      }
      setRootScopeError(null);
      onRootScopeChange(parsed as Record<string, unknown>);
    } catch (error) {
      setRootScopeError(error instanceof Error ? error.message : "Invalid JSON.");
    }
  }, [onRootScopeChange, rootScopeDraft]);

  const onRootScopeContextChange = useCallback((context: Record<string, unknown>) => {
    if (!onRootScopeChange) return;
    setRootScopeDraft(JSON.stringify(context, null, 2));
    setRootScopeError(null);
    onRootScopeChange(context);
  }, [onRootScopeChange]);

  const onRootScopeDraftChange = useCallback((draft: string) => {
    setRootScopeDraft(draft);
    setRootScopeError(null);
  }, []);

  const variablesCenterPreview = useMemo(() => {
    if (!variablesPane) return undefined;
    return (
      <div className="xblox-preview-panel xblox-preview-panel--variables">
        <Variables
          value={rootScopeDraft}
          error={rootScopeError}
          onChange={onRootScopeDraftChange}
          onApply={applyRootScopeDraft}
          canEdit={Boolean(onRootScopeChange)}
          variableOptions={variableOptions}
        />
      </div>
    );
  }, [
    variablesPane,
    rootScopeDraft,
    rootScopeError,
    onRootScopeDraftChange,
    applyRootScopeDraft,
    onRootScopeChange,
    variableOptions,
  ]);

  const centerTreePreview = variablesCenterPreview ?? renderedTreePreview;
  const treeListVisible = !centerTreePreview;

  useEffect(() => {
    if (!treeListVisible) return;
    const blockedByOverlay = () => Boolean(document.querySelector(
      ".xblox-props-dialog-backdrop, .pm-variable-builder-overlay, .xblox-root-add-menu, .xblox-context-menu",
    ));
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "a") return;
      if (isKeyboardTypingContext(event.target)) return;
      if (blockedByOverlay()) return;
      const builder = builderRefs.builder.current;
      if (!builder) return;
      if (!(event.target instanceof Node) || !builder.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      selection.selectAllVisibleRows();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [selection.selectAllVisibleRows, treeListVisible]);

  const settledNativeBlock = selection.settledSelectedBlock
    ? nativePalette.find((item) => item.kind === selection.settledSelectedBlock!.kind)
    : undefined;
  const effectiveNativeBlock = palettePreviewKind
    ? (nativePalette.find((item) => item.kind === palettePreviewKind) ?? settledNativeBlock)
    : settledNativeBlock;
  const effectiveBlockKind = (palettePreviewKind ?? (selection.settledSelectedBlock?.kind as string | undefined)) || undefined;
  const effectiveBlockLabel = (effectiveNativeBlock?.label ?? effectiveBlockKind) as string | undefined;
  const propsDialogBlock = palettePreviewBlock ?? selection.settledSelectedBlock;
  const propsDialogNativeBlock = palettePreviewBlock
    ? nativePalette.find((item) => item.kind === palettePreviewBlock.kind)
    : settledNativeBlock;
  const propsDialogEditor = (
    <XbloxBlockPropertyEditor
      block={propsDialogBlock}
      onPatch={palettePreviewBlock ? updatePalettePreview : updateSelected}
      nativeParams={propsDialogNativeBlock?.params}
      nativeExec={propsDialogNativeBlock?.execFlags}
      cliCommands={cliCommands}
      appCommands={appCommands}
      variableOptions={variableOptions}
      options={options}
      scopeContextValue={rootScopeDraft}
      onScopeContextChange={onRootScopeChange ? onRootScopeContextChange : undefined}
      focusedPropertyKey={focusedPropertyKey}
      onFocusedPropertyKeyHandled={() => setFocusedPropertyKey(null)}
    />
  );

  const panelToggles = useMemo((): BlockTreeToolbarPanelToggle[] => {
    const toggles: BlockTreeToolbarPanelToggle[] = [];
    if (showPalettePanel) {
      toggles.push({
        id: "palette",
        label: t.xbloxPanelPalette,
        title: `${paletteStuck && !paletteCollapsed
          ? t.xbloxPanelPalettePinned
          : paletteCollapsed
            ? t.xbloxPanelPaletteShow
            : t.xbloxPanelPaletteHide} (Alt+←)`,
        collapsed: paletteCollapsed,
        stuck: paletteStuck && !paletteCollapsed,
        onToggle: togglePaletteCollapsed,
      });
    }
    if (showRunLogPanel) {
      toggles.push({
        id: "run-log",
        label: t.xbloxPanelRunLog,
        title: `${logCollapsed ? t.xbloxExpandRunLog : t.xbloxCollapseRunLog} (Alt+↓)`,
        collapsed: logCollapsed,
        onToggle: () => setLogCollapsed((collapsed) => !collapsed),
      });
    }
    if (showPropertiesPanel) {
      toggles.push({
        id: "properties",
        label: t.xbloxPanelProperties,
        title: `${propsStuck && !propsCollapsed
          ? t.xbloxPanelPropertiesPinned
          : propsCollapsed
            ? t.xbloxPanelPropertiesShow
            : t.xbloxPanelPropertiesHide} (Alt+→)`,
        collapsed: propsCollapsed,
        stuck: propsStuck && !propsCollapsed,
        onToggle: togglePropsCollapsed,
      });
    }
    return toggles;
  }, [
    logCollapsed,
    paletteCollapsed,
    paletteStuck,
    propsCollapsed,
    propsStuck,
    showPalettePanel,
    showPropertiesPanel,
    showRunLogPanel,
    togglePaletteCollapsed,
    togglePropsCollapsed,
    t.xbloxCollapseRunLog,
    t.xbloxExpandRunLog,
    t.xbloxPanelPalette,
    t.xbloxPanelPaletteHide,
    t.xbloxPanelPalettePinned,
    t.xbloxPanelPaletteShow,
    t.xbloxPanelProperties,
    t.xbloxPanelPropertiesHide,
    t.xbloxPanelPropertiesPinned,
    t.xbloxPanelPropertiesShow,
    t.xbloxPanelRunLog,
  ]);

  useEffect(() => {
    const panelToggleIdForKey = (key: string): string | null => {
      if (key === "ArrowLeft") return "palette";
      if (key === "ArrowDown") return "run-log";
      if (key === "ArrowRight") return "properties";
      return null;
    };
    const blockedByOverlay = () => Boolean(document.querySelector(
      ".xblox-props-dialog-backdrop, .pm-variable-builder-overlay, .xblox-root-add-menu, .xblox-context-menu, .xblox-diagram-options-popover",
    ));
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const toggleId = panelToggleIdForKey(event.key);
      if (!toggleId) return;
      if (isKeyboardTypingContext(event.target)) return;
      if (blockedByOverlay()) return;
      const toggle = panelToggles.find((entry) => entry.id === toggleId);
      if (!toggle || toggle.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      toggle.onToggle();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [panelToggles]);

  const diagramExportControl =
    exportDocument && actions.save ? (
      <DiagramExportToolbarButton
        busy={diagramBusy}
        onOpenExport={() => setDiagramDialogOpen(true)}
      />
    ) : null;

  const openRowFromMenu = useCallback((path: string) => {
    setContextMenu(null);
    selection.openRow(path);
  }, [selection]);

  const openBlockPropertiesFromMenu = useCallback((path: string) => {
    setContextMenu(null);
    openBlockPropertiesAtPath(path);
  }, [openBlockPropertiesAtPath]);

  const runBlockFromMenu = useCallback((path: string, block: BlockNode | SwitchItemNode) => {
    setContextMenu(null);
    void onRunBlock?.(block, path);
  }, [onRunBlock]);

  const runChainFromMenu = useCallback((path: string) => {
    setContextMenu(null);
    selection.runChainFromPath(path);
  }, [selection]);

  const moveRowsFromMenu = useCallback((path: string, direction: -1 | 1) => {
    setContextMenu(null);
    selection.moveRowsAtPath(path, direction);
  }, [selection]);

  const deleteFromMenu = useCallback(() => {
    setContextMenu(null);
    selection.deleteSelected();
  }, [selection]);

  const onPreviewKindHandler = useCallback((kind: string) => {
    setPalettePreviewKind((prev) => (prev === kind ? null : kind));
    selection.publishSelection(null);
    selection.setSelectedPaths(new Set());
    selection.setAnchorPath(null);
  }, [selection]);

  useBuilderStoreSync(
    {
      props: {
        value,
        rootScope,
        runState,
        documentDescription,
        running,
        theme,
        palette,
        nativePalette,
        commandPalette,
        cliCommands,
        appCommands,
        variableOptions,
        options,
        logEvents,
        documentPath,
        exportDocument,
        toolbarViewControl,
        toolbarViewLabel,
        treePreview,
        treePreviewBridge,
        variablesPane,
        className,
        onSave,
        saveDisabled,
        onRunBlock,
        onRunChain,
        onStopRun,
        onClearLog,
        onRootScopeChange,
        onDocumentDescriptionChange,
        onToggleTheme,
        loop,
        onLoopChange,
        onClearRunState,
      },
      rows: selection.rows,
      currentRootListPath: selection.currentRootListPath,
      currentLevelBlocks: selection.currentLevelBlocks,
      treeSelection: selection.treeSelection,
      treeSelectedBlock: selection.treeSelectedBlock,
      settledSelectedBlock: selection.settledSelectedBlock,
      settledNativeBlock,
      effectiveNativeBlock,
      effectiveBlockKind,
      effectiveBlockLabel,
      selectedPaths: selection.selectedPaths,
      open: selection.open,
      folderStack: selection.folderStack,
      searchQuery,
      panelWidths,
      paletteCollapsed,
      propsCollapsed,
      logCollapsed,
      logHeight,
      paletteStuck,
      propsStuck,
      canUndo,
      canRedo,
      rootScopeDraft,
      rootScopeError,
      focusedPropertyKey,
      palettePreviewKind,
      palettePreviewActive: Boolean(palettePreviewBlock),
      propsDialogBlock,
      propsDialogNativeBlock,
      propsDialogOpen,
      propsDialogEditor,
      contextMenu,
      contextMenuBlock,
      contextMenuCanOpen,
      insertMenuRequest: dragDrop.insertMenuRequest,
      diagramOptions,
      diagramDialogOpen,
      diagramBusy,
      clipboardActions,
      panelToggles,
      centerTreePreview,
      treeListVisible,
      showPalettePanel,
      showPropertiesPanel,
      showRunLogPanel,
      panels,
      actionsAllowed: actions,
      diagramExportControl,
      shellStyle,
      panelsStyle,
      centerStackStyle,
    },
    {
      selectRow: selection.selectRow,
      deselectAll: selection.deselectAll,
      handleTreeKeyDown: selection.handleTreeKeyDown,
      activateRow: selection.activateRow,
      toggleRow: selection.toggleRow,
      handleDropLine: dragDrop.handleDropLine,
      canDropOnRow: dragDrop.canDropOnRow,
      canDropInsideRow: dragDrop.canDropInsideRow,
      patchRow: (path, patch) => commitChange(updateAtPath(value, path, patch)),
      openRow: selection.openRow,
      openBlockPropertiesAtPath: actions.propertiesDialog ? openBlockPropertiesAtPath : undefined,
      contextMenuRow,
      dropIntoRoot: dragDrop.dropIntoRoot,
      updateSelected,
      onRootScopeDraftChange,
      applyRootScopeDraft,
      commitDescriptionChange,
      togglePaletteCollapsed,
      togglePropsCollapsed,
      setLogCollapsed,
      setSearchQuery,
      setFocusedPropertyKey,
      startResize,
      startLogResize,
      insertPaletteItem: dragDrop.insertPaletteItem,
      openPaletteProperties: actions.propertiesDialog ? openPaletteProperties : undefined,
      onPreviewKind: onPreviewKindHandler,
      executeAction,
      runSelected: selection.runSelected,
      runCurrentChain: selection.runCurrentChain,
      runAll: selection.runAll,
      deleteSelected: selection.deleteSelected,
      moveSelectedRows: selection.moveSelectedRows,
      enterSelectedBlock: selection.enterSelectedBlock,
      navigateToParentBlock: selection.navigateToParentBlock,
      undo,
      redo,
      onInsertMenuPick: dragDrop.onInsertMenuPick,
      closeInsertMenu: dragDrop.closeInsertMenu,
      closePropsDialog,
      insertPalettePreviewAndClose,
      updatePalettePreview,
      setContextMenu,
      setDiagramDialogOpen,
      setDiagramOptions: setDiagramOptions as BuilderActions["setDiagramOptions"],
      openRowFromMenu,
      openBlockPropertiesFromMenu,
      runBlockFromMenu,
      runChainFromMenu,
      moveRowsFromMenu,
      deleteFromMenu,
    },
  );
}
