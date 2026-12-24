import { cloneElement, isValidElement, Suspense, useCallback, useMemo, type ReactNode } from "react";

import type { BlockNode } from "@/schema/blocks-file";
import type { XbloxFeatures } from "@/xblox/features";
import { WiringBridgeProvider, type WiringInsertMenuRequest } from "@/xblox/wiring/WiringBridge";

import type { BlockPaletteKind } from "../../BlockModel";
import { syncBlockTreeSelectedPaths } from "../../BlockTreeStore";
import type { DropPlacement, DragItem } from "../../BlockUtils";
import type { CommandPaletteBlock, NativePaletteBlock } from "../builderTypes";
import { defaultPalette } from "../builderTypes";
import type { BuilderSelectionApi } from "./useBuilderSelection";

type UseBuilderWiringBridgeArgs = {
  value: BlockNode[];
  treePreview?: ReactNode;
  treePreviewBridge: boolean;
  palette: BlockPaletteKind[];
  nativePalette: NativePaletteBlock[];
  commandPalette: CommandPaletteBlock[];
  theme: "dark" | "light";
  actions: XbloxFeatures["actions"];
  commitChange: (next: BlockNode[]) => void;
  onChange: (next: BlockNode[]) => void;
  onContextMenu: (path: string, x: number, y: number) => void;
  openBlockPropertiesAtPath?: (path: string, propertyKey?: string) => void;
  selection: Pick<
    BuilderSelectionApi,
    | "selectedPaths"
    | "setSelectedPaths"
    | "setAnchorPath"
    | "publishSelection"
    | "openRow"
    | "deleteSelectionForWiring"
    | "canOpenBlockAtPath"
    | "moveRowsAtPath"
    | "moveTreeLevelAtPath"
    | "navigateToParentBlock"
    | "runBlockAtPath"
    | "runChainFromPath"
    | "runSelected"
    | "runCurrentChain"
  >;
  insertBlockRelative: (targetPath: string, placement: DropPlacement, item: DragItem) => void;
  openInsertMenu: (request: WiringInsertMenuRequest) => void;
  copySelected: () => Promise<void>;
  pasteClipboard: (context?: { afterSelection?: boolean }) => Promise<void>;
  undo: () => void;
  redo: () => void;
};

export function useBuilderWiringBridge({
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
  onContextMenu,
  openBlockPropertiesAtPath,
  selection: {
    selectedPaths,
    setSelectedPaths,
    setAnchorPath,
    publishSelection,
    openRow,
    deleteSelectionForWiring,
    canOpenBlockAtPath,
    moveRowsAtPath,
    moveTreeLevelAtPath,
    navigateToParentBlock,
    runBlockAtPath,
    runChainFromPath,
    runSelected,
    runCurrentChain,
  },
  insertBlockRelative,
  openInsertMenu,
  copySelected,
  pasteClipboard,
  undo,
  redo,
}: UseBuilderWiringBridgeArgs) {
  const openContextMenuAt = useCallback((path: string, x: number, y: number) => {
    if (!selectedPaths.has(path)) {
      setSelectedPaths(new Set([path]));
      setAnchorPath(path);
      syncBlockTreeSelectedPaths(new Set([path]));
      publishSelection(path, { immediate: true });
    }
    onContextMenu(path, x, y);
  }, [onContextMenu, publishSelection, selectedPaths, setAnchorPath, setSelectedPaths]);

  const wiringBridgeValue = useMemo(
    () => (treePreviewBridge ? {
      blocks: value,
      commitChange,
      insertBlockRelative,
      openInsertMenu,
      insertPalette: {
        palette: palette ?? defaultPalette,
        nativePalette,
        commandPalette,
        theme,
      },
      allowedActions: {
        ...actions,
        propertiesDialog: actions.propertiesDialog,
      },
      openBlockProperties: actions.propertiesDialog ? openBlockPropertiesAtPath : undefined,
      openBlock: actions.navigate ? openRow : undefined,
      canOpenBlock: canOpenBlockAtPath,
      deleteSelectedBlock: actions.delete ? deleteSelectionForWiring : undefined,
      moveBlockAtPath: actions.move ? moveRowsAtPath : undefined,
      moveBlockLevelAtPath: actions.move ? moveTreeLevelAtPath : undefined,
      navigateToParentBlock: actions.navigate ? navigateToParentBlock : undefined,
      runBlockAtPath: actions.run ? runBlockAtPath : undefined,
      runChainFromPath: actions.runChain ? runChainFromPath : undefined,
      runSelectedBlock: actions.run ? runSelected : undefined,
      runCurrentChain: actions.runChain ? runCurrentChain : undefined,
      openContextMenu: openContextMenuAt,
      copySelectedBlock: actions.clipboard ? () => { void copySelected(); } : undefined,
      pasteBlocks: actions.clipboard ? () => { void pasteClipboard({ afterSelection: true }); } : undefined,
      undo: actions.undoRedo ? undo : undefined,
      redo: actions.undoRedo ? redo : undefined,
    } : null),
    [
      treePreviewBridge,
      value,
      commitChange,
      insertBlockRelative,
      openInsertMenu,
      palette,
      nativePalette,
      commandPalette,
      theme,
      actions,
      openBlockPropertiesAtPath,
      openRow,
      canOpenBlockAtPath,
      deleteSelectionForWiring,
      moveRowsAtPath,
      moveTreeLevelAtPath,
      navigateToParentBlock,
      runBlockAtPath,
      runChainFromPath,
      runSelected,
      runCurrentChain,
      openContextMenuAt,
      copySelected,
      pasteClipboard,
      undo,
      redo,
    ],
  );

  const renderedTreePreview = useMemo(() => {
    if (!treePreview) return undefined;
    const preview = treePreviewBridge && isValidElement(treePreview)
      ? cloneElement(treePreview, { commitChange, onBlocksChange: onChange })
      : treePreview;
    const body = (
      <Suspense fallback={<div className="xblox-preview-empty">Loading preview...</div>}>
        {preview}
      </Suspense>
    );
    if (!wiringBridgeValue) return body;
    return <WiringBridgeProvider value={wiringBridgeValue}>{body}</WiringBridgeProvider>;
  }, [treePreview, treePreviewBridge, commitChange, onChange, wiringBridgeValue]);

  return { renderedTreePreview, openContextMenuAt };
}
