import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

import type { BlockNode } from "@/schema/blocks-file";
import type { XbloxFeatures } from "@/xblox/features";

import {
  blockDisplayKind,
  blockLabel,
  deleteSelectedFromList,
  flatten,
  flattenGroup,
  getBlockAtPath,
  getChildren,
  getListAtPath,
  hasSelectedAncestor,
  listContext,
  moveSelectedAcrossLists,
  moveSelectedIntoPreviousSibling,
  moveSelectedOutOfList,
  parentPathForList,
  parseItemPath,
  type FolderFrame,
} from "../../BlockModel";
import { syncBlockTreeSelectedPaths } from "../../BlockTreeStore";
import { useSettledSelection } from "../../useSettledSelection";
import { builderRefs } from "../builderRefs";
import type { XbloxBuilderProps } from "../builderTypes";

type UseBuilderSelectionArgs = {
  value: BlockNode[];
  selectedPath?: string | null;
  onSelectionChange?: XbloxBuilderProps["onSelectionChange"];
  searchQuery: string;
  actions: XbloxFeatures["actions"];
  commitChange: (next: BlockNode[]) => void;
  onRunBlock?: XbloxBuilderProps["onRunBlock"];
  onRunChain?: XbloxBuilderProps["onRunChain"];
  onRunAll?: XbloxBuilderProps["onRunAll"];
  onSave?: XbloxBuilderProps["onSave"];
  saveDisabled: boolean;
  undo: () => void;
  redo: () => void;
};

export function useBuilderSelection({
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
}: UseBuilderSelectionArgs) {
  const [internalSelectedPath, setInternalSelectedPath] = useState<string | null>(value.length ? "0" : null);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set(value.length ? ["0"] : []));
  const [anchorPath, setAnchorPath] = useState<string | null>(value.length ? "0" : null);
  const [open, setOpen] = useState<Set<string>>(() => new Set(["1", "1/consequent/1", "2", "2/items/0", "2/items/1", "4"]));
  const [folderStack, setFolderStack] = useState<FolderFrame[]>([]);

  const locallyPublishedSelectionRef = useRef<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onSelectionChangeRef = useRef(onSelectionChange);
  onSelectionChangeRef.current = onSelectionChange;

  const {
    settled: settledSelectionPath,
    schedule: scheduleSettledSelection,
    flush: flushSettledSelection,
  } = useSettledSelection<string | null>({
    initial: internalSelectedPath,
    delayMs: 150,
    onSettle: (path) => {
      const notify = onSelectionChangeRef.current;
      if (!notify) return;
      const block = path ? getBlockAtPath(valueRef.current, path) : null;
      startTransition(() => {
        notify(path, block);
      });
    },
  });

  const treeSelection = internalSelectedPath;
  const selectionRef = useRef<string | null>(treeSelection);
  selectionRef.current = treeSelection;

  const currentRootListPath = folderStack[folderStack.length - 1]?.listPath ?? "";
  const rows = useMemo(
    () =>
      currentRootListPath
        ? flattenGroup(getListAtPath(value, currentRootListPath), open, 0, currentRootListPath, listContext(value, currentRootListPath))
        : flatten(value, open),
    [currentRootListPath, open, value],
  );
  const currentLevelBlocks = useMemo(() => {
    const list = currentRootListPath ? getListAtPath(value, currentRootListPath) : value;
    return list as BlockNode[];
  }, [currentRootListPath, value]);
  const treeSelectedBlock = treeSelection ? getBlockAtPath(value, treeSelection) : null;
  const settledSelectedBlock = settledSelectionPath ? getBlockAtPath(value, settledSelectionPath) : null;

  const refocusTree = useCallback(() => {
    window.requestAnimationFrame(() => {
      builderRefs.tree.current?.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    if (selectedPath === undefined) return;
    if (selectedPath === null) {
      setInternalSelectedPath(null);
      const empty = new Set<string>();
      syncBlockTreeSelectedPaths(empty);
      setSelectedPaths(empty);
      setAnchorPath(null);
      flushSettledSelection(null);
      return;
    }
    setInternalSelectedPath(selectedPath);
    selectionRef.current = selectedPath;
    if (locallyPublishedSelectionRef.current === selectedPath) {
      locallyPublishedSelectionRef.current = null;
      return;
    }
    flushSettledSelection(selectedPath);
    const next = new Set([selectedPath]);
    syncBlockTreeSelectedPaths(next);
    setSelectedPaths((current) => (current.has(selectedPath) ? current : next));
    setAnchorPath(selectedPath);
  }, [selectedPath, flushSettledSelection]);

  const publishSelection = useCallback(
    (path: string | null, options?: { immediate?: boolean }) => {
      locallyPublishedSelectionRef.current = path;
      selectionRef.current = path;
      setInternalSelectedPath(path);
      scheduleSettledSelection(path, options?.immediate ?? false);
    },
    [scheduleSettledSelection],
  );

  const applySingleSelection = useCallback(
    (path: string | null, options?: { immediate?: boolean }) => {
      if (path) {
        const nextSelected = new Set([path]);
        syncBlockTreeSelectedPaths(nextSelected);
        setSelectedPaths(nextSelected);
        setAnchorPath(path);
      } else {
        const empty = new Set<string>();
        syncBlockTreeSelectedPaths(empty);
        setSelectedPaths(empty);
        setAnchorPath(null);
      }
      publishSelection(path, options);
    },
    [publishSelection],
  );

  const selectRow = useCallback(
    (path: string, event?: MouseEvent<HTMLDivElement>) => {
      if (event?.shiftKey && anchorPath) {
        const from = rows.findIndex((row) => row.path === anchorPath);
        const to = rows.findIndex((row) => row.path === path);
        if (from >= 0 && to >= 0) {
          const [start, end] = from < to ? [from, to] : [to, from];
          const next = new Set(rows.slice(start, end + 1).map((row) => row.path));
          setSelectedPaths(next);
          publishSelection(path, { immediate: true });
          return;
        }
      }

      if (event?.ctrlKey || event?.metaKey) {
        setSelectedPaths((current) => {
          const next = new Set(current);
          if (next.has(path)) next.delete(path);
          else next.add(path);
          return next.size ? next : new Set([path]);
        });
        setAnchorPath(path);
        publishSelection(path, { immediate: true });
        return;
      }

      if (selectedPaths.size === 1 && selectedPaths.has(path) && treeSelection === path) {
        applySingleSelection(null, { immediate: true });
        return;
      }

      applySingleSelection(path, { immediate: true });
    },
    [anchorPath, applySingleSelection, publishSelection, rows, selectedPaths, treeSelection],
  );

  const deselectAll = useCallback(() => {
    if (treeSelection === null && selectedPaths.size === 0) return;
    setSelectedPaths(new Set());
    setAnchorPath(null);
    publishSelection(null, { immediate: true });
  }, [publishSelection, selectedPaths, treeSelection]);

  const moveSelection = useCallback(
    (delta: number) => {
      if (!rows.length) return;
      const current = selectionRef.current;
      const index = Math.max(0, rows.findIndex((row) => row.path === current));
      applySingleSelection(rows[(index + delta + rows.length) % rows.length].path);
    },
    [applySingleSelection, rows],
  );

  const selectAllVisibleRows = useCallback(() => {
    const targetRows = searchQuery
      ? rows.filter((row) => {
          const q = searchQuery.toLowerCase();
          return (
            row.block.kind.toLowerCase().includes(q)
            || blockDisplayKind(row.block).toLowerCase().includes(q)
            || blockLabel(row.block).toLowerCase().includes(q)
          );
        })
      : rows;
    if (!targetRows.length) return;

    const nextSelected = new Set(targetRows.map((row) => row.path));
    syncBlockTreeSelectedPaths(nextSelected);
    setSelectedPaths(nextSelected);
    setAnchorPath(targetRows[0].path);
    publishSelection(targetRows[targetRows.length - 1].path, { immediate: true });
    refocusTree();
  }, [publishSelection, refocusTree, rows, searchQuery]);

  const extendKeyboardSelection = useCallback(
    (delta: number) => {
      if (!rows.length) return;
      const current = selectionRef.current;
      const focusIndex = Math.max(0, rows.findIndex((row) => row.path === current));
      const anchorIndex = anchorPath ? rows.findIndex((row) => row.path === anchorPath) : focusIndex;
      const nextFocusIndex = Math.max(0, Math.min(rows.length - 1, focusIndex + delta));
      const resolvedAnchorIndex = anchorIndex >= 0 ? anchorIndex : focusIndex;
      const [start, end] =
        resolvedAnchorIndex < nextFocusIndex ? [resolvedAnchorIndex, nextFocusIndex] : [nextFocusIndex, resolvedAnchorIndex];
      const nextPath = rows[nextFocusIndex].path;
      const nextSelected = new Set(rows.slice(start, end + 1).map((row) => row.path));
      syncBlockTreeSelectedPaths(nextSelected);
      setSelectedPaths(nextSelected);
      if (!anchorPath) setAnchorPath(rows[resolvedAnchorIndex].path);
      selectionRef.current = nextPath;
      publishSelection(nextPath);
    },
    [anchorPath, publishSelection, rows],
  );

  const runSelected = useCallback(() => {
    if (!actions.run || !onRunBlock) return;
    const targets = rows
      .filter((row) => selectedPaths.has(row.path) && !hasSelectedAncestor(row.path, selectedPaths))
      .map((row) => ({ path: row.path, block: row.block }));
    if (!targets.length && treeSelection && treeSelectedBlock) {
      targets.push({ path: treeSelection, block: treeSelectedBlock });
    }
    void (async () => {
      for (const target of targets) {
        await onRunBlock(target.block, target.path);
      }
    })();
  }, [actions.run, onRunBlock, rows, treeSelectedBlock, selectedPaths, treeSelection]);

  const runCurrentChain = useCallback(() => {
    if (!actions.runChain || !onRunChain || !currentLevelBlocks.length) return;
    const startIndex = treeSelectedBlock
      ? Math.max(0, currentLevelBlocks.indexOf(treeSelectedBlock as BlockNode))
      : 0;
    const blocksToRun = startIndex > 0 ? currentLevelBlocks.slice(startIndex) : currentLevelBlocks;
    void onRunChain(blocksToRun, currentRootListPath, startIndex);
  }, [actions.runChain, currentLevelBlocks, currentRootListPath, onRunChain, treeSelectedBlock]);

  const runAll = useCallback(() => {
    if (!actions.runChain || !onRunAll) return;
    void onRunAll();
  }, [actions.runChain, onRunAll]);

  const runChainFromPath = useCallback((path: string) => {
    if (!actions.runChain || !onRunChain) return;
    const parsed = parseItemPath(path);
    const listBlocks = getListAtPath(value, parsed.listPath);
    const startIndex = Math.max(0, parsed.index);
    const blocksToRun = listBlocks.slice(startIndex);
    if (!blocksToRun.length) return;
    void onRunChain(blocksToRun, parsed.listPath, startIndex);
  }, [actions.runChain, onRunChain, value]);

  const moveRowsAtPath = useCallback((path: string, direction: -1 | 1) => {
    const { nextBlocks, nextSelected } = moveSelectedAcrossLists(value, path, new Set([path]), direction);
    commitChange(nextBlocks);
    setSelectedPaths(nextSelected);
    const nextPath = [...nextSelected][direction < 0 ? 0 : nextSelected.size - 1] ?? null;
    setAnchorPath(nextPath);
    publishSelection(nextPath);
    refocusTree();
  }, [commitChange, publishSelection, refocusTree, value]);

  const moveTreeLevelAtPath = useCallback((path: string, direction: "in" | "out") => {
    const result =
      direction === "out"
        ? { ...moveSelectedOutOfList(value, path, new Set([path])), openPath: null as string | null }
        : moveSelectedIntoPreviousSibling(value, path, new Set([path]));
    commitChange(result.nextBlocks);
    setSelectedPaths(result.nextSelected);
    const nextPath = [...result.nextSelected][0] ?? null;
    setAnchorPath(nextPath);
    if (result.openPath) setOpen((current) => new Set(current).add(result.openPath!));
    publishSelection(nextPath);
    refocusTree();
  }, [commitChange, publishSelection, refocusTree, value]);

  const runBlockAtPath = useCallback((path: string) => {
    if (!actions.run || !onRunBlock) return;
    const block = getBlockAtPath(value, path);
    if (!block) return;
    void onRunBlock(block, path);
  }, [actions.run, onRunBlock, value]);

  const enterSelectedBlock = useCallback(() => {
    if (!treeSelection || !treeSelectedBlock) return;
    const childGroups = getChildren(treeSelectedBlock);
    if (!childGroups.length) return;

    setOpen((current) => new Set(current).add(treeSelection));
    const firstChildGroup = childGroups.find((group) => group.blocks.length > 0) ?? childGroups[0];
    const nextRootListPath = `${treeSelection}/${firstChildGroup.key}`;
    setFolderStack((current) => [...current, { listPath: nextRootListPath, entryPath: treeSelection }]);

    const childPath = firstChildGroup.blocks.length ? `${nextRootListPath}/0` : null;
    setSelectedPaths(childPath ? new Set([childPath]) : new Set());
    setAnchorPath(childPath);
    publishSelection(childPath, { immediate: true });
    refocusTree();
  }, [publishSelection, refocusTree, treeSelectedBlock, treeSelection]);

  const navigateToParentBlock = useCallback(() => {
    if (folderStack.length) {
      const frame = folderStack[folderStack.length - 1];
      setFolderStack((current) => current.slice(0, -1));
      setSelectedPaths(new Set([frame.entryPath]));
      setAnchorPath(frame.entryPath);
      publishSelection(frame.entryPath, { immediate: true });
      refocusTree();
      return;
    }

    if (!treeSelection) return;
    const parentPath = parentPathForList(parseItemPath(treeSelection).listPath);
    if (!parentPath) return;
    setSelectedPaths(new Set([parentPath]));
    setAnchorPath(parentPath);
    publishSelection(parentPath, { immediate: true });
    refocusTree();
  }, [folderStack, publishSelection, refocusTree, treeSelection]);

  const selectSinglePath = useCallback(
    (path: string) => {
      applySingleSelection(path);
      refocusTree();
    },
    [applySingleSelection, refocusTree],
  );

  const moveRightThroughTree = useCallback(() => {
    const current = selectionRef.current;
    if (!current) return;
    const block = getBlockAtPath(value, current);
    const childGroups = block ? getChildren(block) : [];
    const firstChildGroup = childGroups.find((group) => group.blocks.length > 0);

    if (firstChildGroup) {
      setOpen((openSet) => new Set(openSet).add(current));
      selectSinglePath(`${current}/${firstChildGroup.key}/0`);
      return;
    }

    const index = rows.findIndex((row) => row.path === current);
    if (index >= 0 && index < rows.length - 1) selectSinglePath(rows[index + 1].path);
  }, [rows, selectSinglePath, value]);

  const moveLeftThroughTree = useCallback(() => {
    const current = selectionRef.current;
    if (!current) return;
    const block = getBlockAtPath(value, current);
    const childGroups = block ? getChildren(block) : [];
    const hasVisibleChildren = childGroups.some((group) => group.blocks.length > 0);

    if (hasVisibleChildren && open.has(current)) {
      setOpen((currentOpen) => {
        const next = new Set(currentOpen);
        next.delete(current);
        return next;
      });
      return;
    }

    const index = rows.findIndex((row) => row.path === current);
    if (index > 0) selectSinglePath(rows[index - 1].path);
  }, [open, rows, selectSinglePath, value]);

  const focusInlineEditor = useCallback(() => {
    if (!treeSelection || !builderRefs.tree.current) return;
    const controls = Array.from(builderRefs.tree.current.querySelectorAll<HTMLElement>("[data-xblox-inline-path]"));
    const editor = controls.find((control) => control.dataset.xbloxInlinePath === treeSelection);
    editor?.focus();
    if (editor instanceof HTMLInputElement) editor.select();
  }, [treeSelection]);

  const deleteSelected = useCallback(() => {
    if (!selectedPaths.size) return;
    const prevRows = currentRootListPath
      ? flattenGroup(getListAtPath(value, currentRootListPath), open, 0, currentRootListPath)
      : flatten(value, open);
    const deletedIndices = prevRows
      .map((r, i) => (selectedPaths.has(r.path) ? i : -1))
      .filter((i) => i >= 0);
    const lowestDeleted = deletedIndices.length ? Math.min(...deletedIndices) : -1;

    const nextBlocks = deleteSelectedFromList(value, "", selectedPaths) as BlockNode[];
    commitChange(nextBlocks);
    const nextRows = currentRootListPath
      ? flattenGroup(getListAtPath(nextBlocks, currentRootListPath), open, 0, currentRootListPath)
      : flatten(nextBlocks, open);
    const landIndex = Math.min(lowestDeleted, nextRows.length - 1);
    const nextPath = nextRows[landIndex]?.path ?? nextRows[nextRows.length - 1]?.path ?? null;
    setSelectedPaths(nextPath ? new Set([nextPath]) : new Set());
    setAnchorPath(nextPath);
    publishSelection(nextPath, { immediate: true });
  }, [commitChange, currentRootListPath, open, publishSelection, selectedPaths, value]);

  const moveSelectedRows = useCallback(
    (direction: -1 | 1) => {
      const activePath = treeSelection ?? [...selectedPaths][0];
      if (!activePath) return;
      const { nextBlocks, nextSelected } = moveSelectedAcrossLists(value, activePath, selectedPaths, direction);
      commitChange(nextBlocks);
      setSelectedPaths(nextSelected);
      const nextPath = [...nextSelected][direction < 0 ? 0 : nextSelected.size - 1] ?? null;
      setAnchorPath(nextPath);
      publishSelection(nextPath, { immediate: true });
    },
    [commitChange, publishSelection, selectedPaths, treeSelection, value],
  );

  const moveSelectedTreeLevel = useCallback(
    (direction: "out" | "in") => {
      const activePath = treeSelection ?? [...selectedPaths][0];
      if (!activePath) return;
      const result =
        direction === "out"
          ? { ...moveSelectedOutOfList(value, activePath, selectedPaths), openPath: null as string | null }
          : moveSelectedIntoPreviousSibling(value, activePath, selectedPaths);
      commitChange(result.nextBlocks);
      setSelectedPaths(result.nextSelected);
      const nextPath = [...result.nextSelected][0] ?? null;
      setAnchorPath(nextPath);
      const openPath = result.openPath;
      if (openPath) setOpen((current) => new Set(current).add(openPath));
      publishSelection(nextPath, { immediate: true });
    },
    [commitChange, publishSelection, selectedPaths, treeSelection, value],
  );

  const activateRow = useCallback(
    (path: string) => {
      setSelectedPaths(new Set([path]));
      setAnchorPath(path);
      publishSelection(path);
    },
    [publishSelection],
  );

  const toggleRow = useCallback((path: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const openRow = useCallback(
    (path: string) => {
      activateRow(path);
      const block = getBlockAtPath(value, path);
      const childGroups = block ? getChildren(block) : [];
      if (!block || !childGroups.length) return;
      setOpen((current) => new Set(current).add(path));
      const firstChildGroup = childGroups.find((group) => group.blocks.length > 0) ?? childGroups[0];
      const nextRootListPath = `${path}/${firstChildGroup.key}`;
      setFolderStack((current) => [...current, { listPath: nextRootListPath, entryPath: path }]);
      const childPath = firstChildGroup.blocks.length ? `${nextRootListPath}/0` : null;
      setSelectedPaths(childPath ? new Set([childPath]) : new Set());
      setAnchorPath(childPath);
      publishSelection(childPath, { immediate: true });
    },
    [activateRow, publishSelection, value],
  );

  const deleteSelectionForWiring = useCallback(() => {
    const activePath = treeSelection ?? [...selectedPaths][0] ?? null;
    if (!activePath) return;
    if (!selectedPaths.has(activePath)) {
      setSelectedPaths(new Set([activePath]));
      setAnchorPath(activePath);
    }
    deleteSelected();
  }, [deleteSelected, selectedPaths, treeSelection]);

  const canOpenBlockAtPath = useCallback((path: string) => {
    const block = getBlockAtPath(value, path);
    return Boolean(block && getChildren(block).length);
  }, [value]);

  const handleTreeKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (actions.undoRedo && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (actions.undoRedo && (event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === "y" || (event.key.toLowerCase() === "z" && event.shiftKey))) {
        event.preventDefault();
        redo();
      } else if (actions.save && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (onSave && !saveDisabled) onSave();
      } else if (actions.runChain && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r") {
        event.preventDefault();
        runCurrentChain();
      } else if (actions.delete && event.key === "Delete") {
        event.preventDefault();
        deleteSelected();
      } else if (event.key === "F2") {
        event.preventDefault();
        focusInlineEditor();
      } else if (actions.navigate && event.key === "Backspace") {
        event.preventDefault();
        navigateToParentBlock();
      } else if (event.key === "Home") {
        event.preventDefault();
        if (rows.length) selectSinglePath(rows[0].path);
      } else if (event.key === "End") {
        event.preventDefault();
        if (rows.length) selectSinglePath(rows[rows.length - 1].path);
      } else if (actions.move && (event.ctrlKey || event.metaKey) && event.key === "ArrowUp") {
        event.preventDefault();
        moveSelectedRows(-1);
      } else if (actions.move && (event.ctrlKey || event.metaKey) && event.key === "ArrowDown") {
        event.preventDefault();
        moveSelectedRows(1);
      } else if (actions.move && (event.ctrlKey || event.metaKey) && event.key === "ArrowLeft") {
        event.preventDefault();
        moveSelectedTreeLevel("out");
      } else if (actions.move && (event.ctrlKey || event.metaKey) && event.key === "ArrowRight") {
        event.preventDefault();
        moveSelectedTreeLevel("in");
      } else if (event.shiftKey && event.key === "ArrowDown") {
        event.preventDefault();
        extendKeyboardSelection(1);
      } else if (event.shiftKey && event.key === "ArrowUp") {
        event.preventDefault();
        extendKeyboardSelection(-1);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        moveSelection(1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        moveSelection(-1);
      } else if (event.key === "ArrowRight" && treeSelection) {
        event.preventDefault();
        moveRightThroughTree();
      } else if (event.key === "ArrowLeft" && treeSelection) {
        event.preventDefault();
        moveLeftThroughTree();
      } else if (actions.navigate && (event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        enterSelectedBlock();
      } else if (actions.navigate && !actions.propertiesDialog && event.key === "Enter") {
        event.preventDefault();
        enterSelectedBlock();
      } else if (actions.run && event.key.toLowerCase() === "r") {
        event.preventDefault();
        runSelected();
      }
    },
    [
      actions,
      deleteSelected,
      enterSelectedBlock,
      extendKeyboardSelection,
      focusInlineEditor,
      moveLeftThroughTree,
      moveRightThroughTree,
      moveSelectedRows,
      moveSelectedTreeLevel,
      moveSelection,
      navigateToParentBlock,
      onSave,
      redo,
      rows,
      runSelected,
      runCurrentChain,
      saveDisabled,
      selectSinglePath,
      treeSelection,
      undo,
    ],
  );

  return {
    open,
    setOpen,
    folderStack,
    selectedPaths,
    setSelectedPaths,
    setAnchorPath,
    treeSelection,
    settledSelectionPath,
    rows,
    currentRootListPath,
    currentLevelBlocks,
    treeSelectedBlock,
    settledSelectedBlock,
    refocusTree,
    publishSelection,
    applySingleSelection,
    selectRow,
    deselectAll,
    selectAllVisibleRows,
    runSelected,
    runCurrentChain,
    runAll,
    runChainFromPath,
    runBlockAtPath,
    moveRowsAtPath,
    moveTreeLevelAtPath,
    enterSelectedBlock,
    navigateToParentBlock,
    deleteSelected,
    moveSelectedRows,
    activateRow,
    toggleRow,
    openRow,
    deleteSelectionForWiring,
    canOpenBlockAtPath,
    handleTreeKeyDown,
  };
}

export type BuilderSelectionApi = ReturnType<typeof useBuilderSelection>;
