import { useCallback, useEffect, useState } from "react";

import { isKeyboardTypingContext } from "@pm/shared/keyboard";
import type { BlockNode } from "@/schema/blocks-file";
import {
  collectStableBlockIds,
  regenerateBlockIds,
} from "@/schema/normalize-blocks-file";
import type { WiringInsertMenuRequest } from "@/xblox/wiring/WiringBridge";

import {
  canInsertIntoList,
  createDefaultBlock,
  getBlockAtPath,
  getListAtPath,
  insertIntoList,
  itemPath,
  parseItemPath,
  primaryChildKey,
  removeAtPath,
} from "../../BlockModel";
import { cloneBlock, type DragItem, type DropPlacement } from "../../BlockUtils";
import type { PaletteInsertItem } from "../../xblox-palette";
import { builderRefs, setInsertMenuAnchor } from "../builderRefs";
import type { InsertMenuRequest } from "../builderStore";
import type { BuilderSelectionApi } from "./useBuilderSelection";

type UseBuilderDragDropArgs = {
  value: BlockNode[];
  commitChange: (next: BlockNode[]) => void;
  selection: Pick<
    BuilderSelectionApi,
    | "treeSelection"
    | "currentRootListPath"
    | "setOpen"
    | "setSelectedPaths"
    | "setAnchorPath"
    | "publishSelection"
    | "refocusTree"
    | "selectRow"
  >;
  onPaletteInsert?: () => void;
};

export function useBuilderDragDrop({
  value,
  commitChange,
  selection: {
    treeSelection,
    currentRootListPath,
    setOpen,
    setSelectedPaths,
    setAnchorPath,
    publishSelection,
    refocusTree,
    selectRow,
  },
  onPaletteInsert,
}: UseBuilderDragDropArgs) {
  const [insertMenuRequest, setInsertMenuRequest] = useState<InsertMenuRequest | null>(null);

  const dropIntoRoot = useCallback(
    (item: DragItem) => {
      if (item.source === "palette" || item.source === "command") {
        const template = item.source === "palette" ? createDefaultBlock(item.kind) : item.block;
        const block = regenerateBlockIds(
          [template],
          collectStableBlockIds(value),
        )[0];
        if (!canInsertIntoList(value, currentRootListPath, block)) return;
        const targetIndex = getListAtPath(value, currentRootListPath).length;
        commitChange(insertIntoList(value, currentRootListPath, targetIndex, block));
        selectRow(itemPath(currentRootListPath, targetIndex));
        refocusTree();
        return;
      }
      const removed = removeAtPath(value, item.path);
      if (!removed.removed || !canInsertIntoList(removed.nextBlocks, currentRootListPath, removed.removed)) return;
      const targetIndex = getListAtPath(removed.nextBlocks, currentRootListPath).length;
      const nextBlocks = insertIntoList(removed.nextBlocks, currentRootListPath, targetIndex, removed.removed);
      commitChange(nextBlocks);
      selectRow(itemPath(currentRootListPath, targetIndex));
      refocusTree();
    },
    [commitChange, currentRootListPath, refocusTree, selectRow, value],
  );

  const handleDropLine = useCallback(
    (targetPath: string, placement: DropPlacement, item: DragItem) => {
      const targetPosition = parseItemPath(targetPath);
      const targetList = targetPosition.listPath;
      const targetIndex = targetPosition.index + (placement === "after" ? 1 : 0);
      let movingBlock =
        item.source === "palette"
          ? regenerateBlockIds(
              [createDefaultBlock(item.kind)],
              collectStableBlockIds(value),
            )[0]
          : item.source === "command"
            ? regenerateBlockIds(
                [cloneBlock(item.block)],
                collectStableBlockIds(value),
              )[0]
            : getBlockAtPath(value, item.path);
      if (!movingBlock) return;

      let nextBlocks = value;
      let insertIndex = targetIndex;
      let nextTargetPath = targetPath;
      if (item.source === "tree") {
        if (item.path === targetPath) return;
        if (targetList === item.path || targetList.startsWith(`${item.path}/`) || targetPath.startsWith(`${item.path}/`)) return;
        const removed = removeAtPath(value, item.path);
        if (!removed.removed) return;
        movingBlock = removed.removed;
        nextBlocks = removed.nextBlocks;
        if (removed.listPath === targetList && removed.index < targetPosition.index) {
          nextTargetPath = itemPath(targetList, targetPosition.index - 1);
        }
        if (placement !== "inside" && removed.listPath === targetList && removed.index < targetIndex) insertIndex -= 1;
        if (placement !== "inside" && removed.listPath === targetList && (insertIndex === removed.index || insertIndex === removed.index + 1)) return;
      }

      if (placement === "inside") {
        const targetBlock = getBlockAtPath(nextBlocks, nextTargetPath);
        const childKey = targetBlock ? primaryChildKey(targetBlock) : null;
        const childListPath = childKey ? `${nextTargetPath}/${childKey}` : "";
        if (!targetBlock || !childKey || !canInsertIntoList(nextBlocks, childListPath, movingBlock)) return;
        insertIndex = getListAtPath(nextBlocks, childListPath).length;
        nextBlocks = insertIntoList(nextBlocks, childListPath, insertIndex, movingBlock);
        const nextPath = itemPath(childListPath, insertIndex);
        commitChange(nextBlocks);
        setOpen((current) => new Set(current).add(nextTargetPath));
        setSelectedPaths(new Set([nextPath]));
        setAnchorPath(nextPath);
        publishSelection(nextPath);
        refocusTree();
        return;
      }

      if (!canInsertIntoList(nextBlocks, targetList, movingBlock)) return;
      nextBlocks = insertIntoList(nextBlocks, targetList, insertIndex, movingBlock);
      const nextPath = itemPath(targetList, insertIndex);
      commitChange(nextBlocks);
      setSelectedPaths(new Set([nextPath]));
      setAnchorPath(nextPath);
      publishSelection(nextPath);
      refocusTree();
    },
    [commitChange, publishSelection, refocusTree, setAnchorPath, setOpen, setSelectedPaths, value],
  );

  const canDropInsideRow = useCallback(
    (targetPath: string, item: DragItem) => {
      if (item.source === "tree" && (item.path === targetPath || targetPath.startsWith(`${item.path}/`))) return false;
      const targetBlock = getBlockAtPath(value, targetPath);
      const childKey = targetBlock ? primaryChildKey(targetBlock) : null;
      if (!targetBlock || !childKey) return false;
      const movingBlock =
        item.source === "palette"
          ? createDefaultBlock(item.kind)
          : item.source === "command"
            ? item.block
            : getBlockAtPath(value, item.path);
      return Boolean(movingBlock && canInsertIntoList(value, `${targetPath}/${childKey}`, movingBlock));
    },
    [value],
  );

  const canDropOnRow = useCallback(
    (targetPath: string, placement: DropPlacement, item: DragItem) => {
      const targetPosition = parseItemPath(targetPath);
      const targetList = targetPosition.listPath;
      let movingBlock =
        item.source === "palette"
          ? createDefaultBlock(item.kind)
          : item.source === "command"
            ? item.block
            : getBlockAtPath(value, item.path);
      if (!movingBlock) return false;
      if (item.source === "tree") {
        if (item.path === targetPath) return false;
        if (targetList === item.path || targetList.startsWith(`${item.path}/`) || targetPath.startsWith(`${item.path}/`)) return false;
        const removed = removeAtPath(value, item.path);
        if (!removed.removed) return false;
        movingBlock = removed.removed;
        if (placement !== "inside") {
          const targetIndex = targetPosition.index + (placement === "after" ? 1 : 0);
          let insertIndex = targetIndex;
          if (removed.listPath === targetList && removed.index < targetIndex) insertIndex -= 1;
          if (removed.listPath === targetList && (insertIndex === removed.index || insertIndex === removed.index + 1)) return false;
          return canInsertIntoList(removed.nextBlocks, targetList, movingBlock);
        }
        const nextTargetPath = removed.listPath === targetList && removed.index < targetPosition.index ? itemPath(targetList, targetPosition.index - 1) : targetPath;
        const targetBlock = getBlockAtPath(removed.nextBlocks, nextTargetPath);
        const childKey = targetBlock ? primaryChildKey(targetBlock) : null;
        return Boolean(childKey && canInsertIntoList(removed.nextBlocks, `${nextTargetPath}/${childKey}`, movingBlock));
      }
      if (placement === "inside") return canDropInsideRow(targetPath, item);
      return canInsertIntoList(value, targetList, movingBlock);
    },
    [canDropInsideRow, value],
  );

  const insertBlockAtCurrentPosition = useCallback((block: BlockNode) => {
    const movingBlock = regenerateBlockIds([cloneBlock(block)], collectStableBlockIds(value))[0];
    const item: DragItem = { source: "command", block: movingBlock };
    if (treeSelection && canDropOnRow(treeSelection, "after", item)) {
      handleDropLine(treeSelection, "after", item);
      return;
    }
    if (!canInsertIntoList(value, currentRootListPath, movingBlock)) return;
    const targetIndex = getListAtPath(value, currentRootListPath).length;
    commitChange(insertIntoList(value, currentRootListPath, targetIndex, movingBlock));
    selectRow(itemPath(currentRootListPath, targetIndex));
    refocusTree();
  }, [canDropOnRow, commitChange, currentRootListPath, handleDropLine, refocusTree, selectRow, treeSelection, value]);

  const insertPaletteItem = useCallback((item: PaletteInsertItem) => {
    onPaletteInsert?.();
    const template = item.source === "palette" ? createDefaultBlock(item.kind) : item.block;
    insertBlockAtCurrentPosition(template);
  }, [insertBlockAtCurrentPosition, onPaletteInsert]);

  const insertBlockRelative = useCallback((targetPath: string, placement: DropPlacement, item: DragItem) => {
    if (canDropOnRow(targetPath, placement, item)) {
      handleDropLine(targetPath, placement, item);
    }
  }, [canDropOnRow, handleDropLine]);

  const resolveInsertMenuTarget = useCallback((placement: DropPlacement): InsertMenuRequest => {
    if (treeSelection) {
      return { targetPath: treeSelection, placement };
    }
    const list = getListAtPath(value, currentRootListPath);
    if (!list.length) {
      return { targetPath: null, placement: "after" };
    }
    if (placement === "after") {
      return { targetPath: itemPath(currentRootListPath, list.length - 1), placement: "after" };
    }
    return { targetPath: itemPath(currentRootListPath, 0), placement: "before" };
  }, [currentRootListPath, treeSelection, value]);

  const closeInsertMenu = useCallback(() => {
    setInsertMenuRequest(null);
    setInsertMenuAnchor(builderRefs.insertMenuKeyboardAnchor.current);
  }, []);

  const openInsertMenu = useCallback((request: WiringInsertMenuRequest) => {
    setInsertMenuAnchor(request.anchorEl ?? builderRefs.insertMenuKeyboardAnchor.current);
    setInsertMenuRequest({
      targetPath: request.targetPath,
      placement: request.placement,
    });
  }, []);

  const openInsertMenuRelative = useCallback((placement: DropPlacement) => {
    setInsertMenuAnchor(builderRefs.insertMenuKeyboardAnchor.current);
    setInsertMenuRequest(resolveInsertMenuTarget(placement));
  }, [resolveInsertMenuTarget]);

  const onInsertMenuPick = useCallback((item: DragItem) => {
    if (!insertMenuRequest) return;
    if (insertMenuRequest.targetPath === null) {
      dropIntoRoot(item);
    } else {
      insertBlockRelative(insertMenuRequest.targetPath, insertMenuRequest.placement, item);
    }
    closeInsertMenu();
  }, [closeInsertMenu, dropIntoRoot, insertBlockRelative, insertMenuRequest]);

  useEffect(() => {
    const insertMenuAlreadyOpen = () => Boolean(document.querySelector(".xblox-root-add-menu"));
    const blockedByOverlay = () => Boolean(document.querySelector(".xblox-props-dialog-backdrop, .pm-variable-builder-overlay"));
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isKeyboardTypingContext(event.target)) return;
      if (blockedByOverlay()) return;
      if (insertMenuAlreadyOpen()) return;
      const isPlus = event.key === "+" || event.key === "=" || event.code === "NumpadAdd";
      const isMinus = event.key === "-" || event.code === "NumpadSubtract";
      if (!isPlus && !isMinus) return;
      if (event.shiftKey && isMinus) return;
      event.preventDefault();
      event.stopPropagation();
      openInsertMenuRelative(isMinus ? "before" : "after");
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [openInsertMenuRelative]);

  return {
    insertMenuRequest,
    dropIntoRoot,
    handleDropLine,
    canDropInsideRow,
    canDropOnRow,
    insertBlockAtCurrentPosition,
    insertPaletteItem,
    insertBlockRelative,
    closeInsertMenu,
    openInsertMenu,
    onInsertMenuPick,
  };
}
