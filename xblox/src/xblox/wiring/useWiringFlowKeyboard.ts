import { useCallback, useEffect, type MutableRefObject } from "react";

import { isKeyboardTypingContext } from "@pm/shared/keyboard";
import {
  adjacentBlockPath,
  adjacentLinkedScopeVarId,
  blockPathForScopeOutVar,
  blockPathForScopeVar,
  scopeOutVarsForBlock,
  scopeVarsForBlock,
} from "./keyboardNav";
import { inferEdgeRemovalAction } from "./edgeDeleteAction";
import type { WiringProjection } from "./types";
import { useWiringBridge } from "./WiringBridge";
import { wiringToolbarShortcutIndex } from "./wiringToolbarShortcuts";

function wiringOverlayBlocksKeyboard(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  return Boolean(element.closest(
    ".xblox-root-add-menu, .xblox-props-dialog-backdrop, .xblox-context-menu, .xblox-wiring-link-bar input",
  ));
}

export function useWiringFlowKeyboard({
  projection,
  selectedPath,
  selectedEdgeId,
  selectedScopeId,
  showScopeVariables,
  splitScopeSides = false,
  scopeReturnBlockRef,
  onSelectPath,
  onKeyboardSelectPath,
  setSelectedScopeId,
  syncSelectedEdge,
  deleteSelectedEdge,
  enterScope,
  exitScopeToBlock,
  onFocusSelection,
  onViewportZoomStep,
  onToolbarShortcut,
}: {
  projection: WiringProjection;
  selectedPath?: string | null;
  selectedEdgeId: string | null;
  selectedScopeId: string | null;
  showScopeVariables: boolean;
  splitScopeSides?: boolean;
  scopeReturnBlockRef: MutableRefObject<string | null>;
  onSelectPath?: (path: string | null) => void;
  onKeyboardSelectPath?: (path: string) => void;
  setSelectedScopeId: (id: string | null) => void;
  syncSelectedEdge: (edgeId: string | null, deleteAction: import("./types").WiringEdgeDeleteAction | null) => void;
  deleteSelectedEdge: () => void;
  enterScope: (scopeId: string, returnBlock: string | null) => void;
  exitScopeToBlock: () => void;
  onFocusSelection?: () => void;
  onViewportZoomStep?: (direction: 1 | -1) => void;
  onToolbarShortcut?: (index: number) => void;
}) {
  const bridge = useWiringBridge();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isKeyboardTypingContext(event.target) || wiringOverlayBlocksKeyboard(event.target)) return;

      const actions = bridge?.allowedActions;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key;

      if (actions?.undoRedo && mod && key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        bridge?.undo?.();
        return;
      }

      if (actions?.undoRedo && mod && (key.toLowerCase() === "y" || (key.toLowerCase() === "z" && event.shiftKey))) {
        event.preventDefault();
        event.stopPropagation();
        bridge?.redo?.();
        return;
      }

      if (actions?.runChain && mod && key.toLowerCase() === "r") {
        event.preventDefault();
        event.stopPropagation();
        if (selectedPath) bridge?.runChainFromPath?.(selectedPath);
        else bridge?.runCurrentChain?.();
        return;
      }

      if (actions?.clipboard && mod && key.toLowerCase() === "c") {
        if (!selectedPath) return;
        event.preventDefault();
        event.stopPropagation();
        bridge?.copySelectedBlock?.();
        return;
      }

      if (actions?.clipboard && mod && key.toLowerCase() === "v") {
        event.preventDefault();
        event.stopPropagation();
        bridge?.pasteBlocks?.();
        return;
      }

      if (mod && !event.shiftKey && !event.altKey) {
        const toolbarIndex = wiringToolbarShortcutIndex(event);
        if (toolbarIndex != null) {
          event.preventDefault();
          event.stopPropagation();
          onToolbarShortcut?.(toolbarIndex);
          return;
        }
      }

      if (actions?.run && !mod && key.toLowerCase() === "r") {
        event.preventDefault();
        event.stopPropagation();
        if (selectedPath) bridge?.runBlockAtPath?.(selectedPath);
        else bridge?.runSelectedBlock?.();
        return;
      }

      if (key === "Delete") {
        if (selectedEdgeId) {
          const projectionEdge = projection.edges.find((entry) => entry.id === selectedEdgeId);
          if (!inferEdgeRemovalAction(projection, projectionEdge)) return;
          event.preventDefault();
          event.stopPropagation();
          deleteSelectedEdge();
          return;
        }
        if (selectedPath && actions?.delete) {
          event.preventDefault();
          event.stopPropagation();
          bridge?.deleteSelectedBlock?.();
        }
        return;
      }

      if (key === "Backspace") {
        if (selectedEdgeId) {
          const projectionEdge = projection.edges.find((entry) => entry.id === selectedEdgeId);
          if (!inferEdgeRemovalAction(projection, projectionEdge)) return;
          event.preventDefault();
          event.stopPropagation();
          deleteSelectedEdge();
          return;
        }
        if (actions?.navigate && selectedPath && !selectedScopeId) {
          event.preventDefault();
          event.stopPropagation();
          bridge?.navigateToParentBlock?.();
        }
        return;
      }

      if (event.shiftKey && !mod && onViewportZoomStep) {
        if (key === "+" || key === "=" || key === "Add") {
          event.preventDefault();
          event.stopPropagation();
          onViewportZoomStep(1);
          return;
        }
        if (key === "-" || key === "Subtract") {
          event.preventDefault();
          event.stopPropagation();
          onViewportZoomStep(-1);
          return;
        }
      }

      if (key === " " && !mod && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        onFocusSelection?.();
        return;
      }

      if (key === "Enter" && !event.shiftKey && !event.altKey) {
        if (selectedEdgeId || selectedScopeId || !selectedPath) return;
        if (mod && actions?.navigate && bridge?.canOpenBlock?.(selectedPath)) {
          event.preventDefault();
          event.stopPropagation();
          bridge?.openBlock?.(selectedPath);
          return;
        }
        if (!mod && actions?.propertiesDialog && bridge?.openBlockProperties) {
          event.preventDefault();
          event.stopPropagation();
          bridge.openBlockProperties(selectedPath);
          return;
        }
        if (!mod && actions?.navigate && !actions?.propertiesDialog && bridge?.canOpenBlock?.(selectedPath)) {
          event.preventDefault();
          event.stopPropagation();
          bridge?.openBlock?.(selectedPath);
        }
        return;
      }

      if (event.altKey && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;

      if (mod && actions?.move && selectedPath && !selectedEdgeId && !selectedScopeId) {
        if (key === "ArrowUp") {
          event.preventDefault();
          event.stopPropagation();
          bridge?.moveBlockAtPath?.(selectedPath, -1);
          return;
        }
        if (key === "ArrowDown") {
          event.preventDefault();
          event.stopPropagation();
          bridge?.moveBlockAtPath?.(selectedPath, 1);
          return;
        }
        if (key === "ArrowLeft") {
          event.preventDefault();
          event.stopPropagation();
          bridge?.moveBlockLevelAtPath?.(selectedPath, "out");
          return;
        }
        if (key === "ArrowRight") {
          event.preventDefault();
          event.stopPropagation();
          bridge?.moveBlockLevelAtPath?.(selectedPath, "in");
          return;
        }
      }

      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      syncSelectedEdge(null, null);

      if (key === "ArrowUp" || key === "ArrowDown") {
        const direction = key === "ArrowUp" ? "up" : "down";
        const nextPath = adjacentBlockPath(projection, selectedPath, direction);
        if (!nextPath) return;
        setSelectedScopeId(null);
        scopeReturnBlockRef.current = null;
        if (onKeyboardSelectPath) onKeyboardSelectPath(nextPath);
        else onSelectPath?.(nextPath);
        return;
      }

      if (key === "ArrowLeft") {
        if (!showScopeVariables) return;
        if (selectedScopeId) {
          const returnBlock = scopeReturnBlockRef.current;
          if (!returnBlock) {
            exitScopeToBlock();
            return;
          }
          const prevScope = adjacentLinkedScopeVarId(
            projection,
            returnBlock,
            selectedScopeId,
            "left",
            splitScopeSides,
          );
          if (prevScope) setSelectedScopeId(prevScope);
          return;
        }
        if (!selectedPath) return;
        const linked = scopeVarsForBlock(projection, selectedPath, splitScopeSides);
        if (!linked.length) return;
        enterScope(linked[0], selectedPath);
        return;
      }

      if (key === "ArrowRight") {
        if (!showScopeVariables) return;
        if (selectedScopeId) {
          const returnBlock = scopeReturnBlockRef.current;
          if (returnBlock) {
            const nextScope = adjacentLinkedScopeVarId(
              projection,
              returnBlock,
              selectedScopeId,
              "right",
              splitScopeSides,
            );
            if (nextScope) {
              setSelectedScopeId(nextScope);
              return;
            }
          }
          exitScopeToBlock();
          return;
        }
        if (!selectedPath) {
          const firstScope = projection.scopeVariables[0]?.id;
          if (!firstScope) return;
          const returnBlock = blockPathForScopeVar(projection, firstScope);
          enterScope(firstScope, returnBlock);
          return;
        }
        const linked = splitScopeSides
          ? scopeOutVarsForBlock(projection, selectedPath, true)
          : scopeVarsForBlock(projection, selectedPath, false);
        if (!linked.length) return;
        enterScope(linked[linked.length - 1], selectedPath);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    bridge,
    deleteSelectedEdge,
    enterScope,
    exitScopeToBlock,
    onKeyboardSelectPath,
    onFocusSelection,
    onSelectPath,
    onToolbarShortcut,
    onViewportZoomStep,
    projection,
    scopeReturnBlockRef,
    selectedEdgeId,
    selectedPath,
    selectedScopeId,
    setSelectedScopeId,
    showScopeVariables,
    splitScopeSides,
    syncSelectedEdge,
  ]);
}

export function useWiringScopeNavigation({
  projection,
  selectedScopeId,
  selectedPath,
  scopeReturnBlockRef,
  onSelectPath,
  setSelectedScopeId,
}: {
  projection: WiringProjection;
  selectedScopeId: string | null;
  selectedPath?: string | null;
  scopeReturnBlockRef: MutableRefObject<string | null>;
  onSelectPath?: (path: string | null) => void;
  setSelectedScopeId: (id: string | null) => void;
}) {
  const enterScope = useCallback((scopeId: string, returnBlock: string | null) => {
    if (returnBlock) scopeReturnBlockRef.current = returnBlock;
    setSelectedScopeId(scopeId);
    onSelectPath?.(null);
  }, [onSelectPath, scopeReturnBlockRef, setSelectedScopeId]);

  const exitScopeToBlock = useCallback(() => {
    const returnBlock = scopeReturnBlockRef.current
      ?? (selectedScopeId
        ? (blockPathForScopeOutVar(projection, selectedScopeId)
          ?? blockPathForScopeVar(projection, selectedScopeId))
        : null);
    setSelectedScopeId(null);
    if (returnBlock) onSelectPath?.(returnBlock);
  }, [onSelectPath, projection, scopeReturnBlockRef, selectedScopeId, setSelectedScopeId]);

  const onScopeNodeClick = useCallback((scopeNodeId: string) => {
    const returnBlock = selectedPath
      ?? blockPathForScopeOutVar(projection, scopeNodeId)
      ?? blockPathForScopeVar(projection, scopeNodeId);
    enterScope(scopeNodeId, returnBlock);
  }, [enterScope, projection, selectedPath]);

  return { enterScope, exitScopeToBlock, onScopeNodeClick };
}
