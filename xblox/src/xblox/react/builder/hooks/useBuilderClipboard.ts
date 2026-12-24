import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, ClipboardPaste } from "lucide-react";

import { COPY_ACTION_ID, PASTE_ACTION_ID } from "@pm/shared/actions/default-actions";
import { actionStore } from "@pm/shared/actions/store";
import { isKeyboardTypingContext } from "@pm/shared/keyboard";
import type { BlockNode } from "@/schema/blocks-file";
import {
  collectStableBlockIds,
  regenerateBlockIds,
} from "@/schema/normalize-blocks-file";
import type { XbloxFeatures } from "@/xblox/features";

import {
  canInsertIntoList,
  getBlockAtPath,
  getListAtPath,
  insertIntoList,
  itemPath,
  parseItemPath,
  primaryChildKey,
  type TreeRow,
} from "../../BlockModel";
import {
  cloneBlock,
  parseClipboardText,
  selectedClipboardBlocks,
  serializeClipboard,
  type BlockClipboard,
  type ClipboardActionContext,
} from "../../BlockUtils";
import type { BuilderSelectionApi } from "./useBuilderSelection";

type UseBuilderClipboardArgs = {
  value: BlockNode[];
  rows: TreeRow[];
  treePreviewBridge: boolean;
  actions: XbloxFeatures["actions"];
  commitChange: (next: BlockNode[]) => void;
  selection: Pick<
    BuilderSelectionApi,
    | "treeSelection"
    | "selectedPaths"
    | "currentRootListPath"
    | "setOpen"
    | "setSelectedPaths"
    | "setAnchorPath"
    | "publishSelection"
    | "refocusTree"
  >;
};

export function useBuilderClipboard({
  value,
  rows,
  treePreviewBridge,
  actions,
  commitChange,
  selection: {
    treeSelection,
    selectedPaths,
    currentRootListPath,
    setOpen,
    setSelectedPaths,
    setAnchorPath,
    publishSelection,
    refocusTree,
  },
}: UseBuilderClipboardArgs) {
  const [clipboard, setClipboard] = useState<BlockClipboard | null>(null);
  const clipboardRef = useRef<BlockClipboard | null>(null);

  useEffect(() => {
    clipboardRef.current = clipboard;
  }, [clipboard]);

  const copySelected = useCallback(
    async (context?: ClipboardActionContext) => {
      const contextPath = context?.path;
      const contextBlock = contextPath && !selectedPaths.has(contextPath) ? getBlockAtPath(value, contextPath) : null;
      const blocks = contextBlock
        ? [cloneBlock(contextBlock)]
        : selectedClipboardBlocks(value, rows, selectedPaths, treeSelection);
      if (!blocks.length) return;

      const nextClipboard = { blocks };
      setClipboard(nextClipboard);
      clipboardRef.current = nextClipboard;
      try {
        await navigator.clipboard?.writeText(serializeClipboard(blocks));
      } catch {
        /* Native clipboard writes are best-effort in WebView/dev contexts. */
      }
    },
    [rows, selectedPaths, treeSelection, value],
  );

  const pasteClipboard = useCallback(
    async (context?: ClipboardActionContext) => {
      let source = clipboardRef.current;
      if (!source) {
        try {
          const text = await navigator.clipboard?.readText();
          source = text ? parseClipboardText(text) : null;
        } catch {
          source = null;
        }
      }
      if (!source?.blocks.length) return;

      const pasteAfterSelection = treePreviewBridge || context?.afterSelection === true;
      const targetPath = context?.path ?? treeSelection;
      const targetBlock = targetPath ? getBlockAtPath(value, targetPath) : null;
      let targetListPath = currentRootListPath;
      let targetIndex = getListAtPath(value, targetListPath).length;
      let openPath: string | null = null;

      if (targetPath && targetBlock) {
        if (pasteAfterSelection) {
          const parsed = parseItemPath(targetPath);
          targetListPath = parsed.listPath;
          targetIndex = parsed.index + 1;
        } else {
          const childKey = primaryChildKey(targetBlock);
          const childListPath = childKey ? `${targetPath}/${childKey}` : null;
          if (childListPath && source.blocks.every((block) => canInsertIntoList(value, childListPath, block))) {
            targetListPath = childListPath;
            targetIndex = getListAtPath(value, childListPath).length;
            openPath = targetPath;
          } else {
            const parsed = parseItemPath(targetPath);
            targetListPath = parsed.listPath;
            targetIndex = parsed.index + 1;
          }
        }
      }

      if (!source.blocks.every((block) => canInsertIntoList(value, targetListPath, block))) return;
      const blocksToPaste = regenerateBlockIds(
        source.blocks.map((block) => cloneBlock(block)),
        collectStableBlockIds(value),
      );
      let nextBlocks = value;
      blocksToPaste.forEach((block, offset) => {
        nextBlocks = insertIntoList(nextBlocks, targetListPath, targetIndex + offset, block);
      });

      const nextSelected = new Set(blocksToPaste.map((_, offset) => itemPath(targetListPath, targetIndex + offset)));
      const nextPath = [...nextSelected][0] ?? null;
      commitChange(nextBlocks);
      if (openPath) setOpen((current) => new Set(current).add(openPath));
      setSelectedPaths(nextSelected);
      setAnchorPath(nextPath);
      publishSelection(nextPath, { immediate: true });
      refocusTree();
    },
    [
      commitChange,
      currentRootListPath,
      publishSelection,
      refocusTree,
      setAnchorPath,
      setOpen,
      setSelectedPaths,
      treePreviewBridge,
      treeSelection,
      value,
    ],
  );

  const hasClipboardSelection = Boolean(treeSelection) || selectedPaths.size > 0;

  const clipboardActions = useMemo(
    () => actions.clipboard ? [
      {
        id: COPY_ACTION_ID,
        label: "Copy",
        icon: Copy,
        shortcut: "ctrl+c",
        disabled: !hasClipboardSelection,
      },
      {
        id: PASTE_ACTION_ID,
        label: "Paste",
        icon: ClipboardPaste,
        shortcut: "ctrl+v",
        disabled: false,
      },
    ] : [],
    [actions.clipboard, hasClipboardSelection],
  );

  useEffect(() => {
    if (!actions.clipboard) {
      actionStore.unregisterAction(COPY_ACTION_ID);
      actionStore.unregisterAction(PASTE_ACTION_ID);
      return;
    }
    actionStore.registerAction({
      id: COPY_ACTION_ID,
      label: "Copy",
      icon: Copy,
      group: "Clipboard",
      shortcut: "ctrl+c",
      visibilities: { Toolbar: true, ContextMenu: true },
      disabled: !hasClipboardSelection,
      handler: copySelected,
    });
    actionStore.registerAction({
      id: PASTE_ACTION_ID,
      label: "Paste",
      icon: ClipboardPaste,
      group: "Clipboard",
      shortcut: "ctrl+v",
      visibilities: { Toolbar: true, ContextMenu: true },
      disabled: false,
      handler: pasteClipboard,
    });
    return () => {
      actionStore.unregisterAction(COPY_ACTION_ID);
      actionStore.unregisterAction(PASTE_ACTION_ID);
    };
  }, [actions.clipboard, copySelected, hasClipboardSelection, pasteClipboard]);

  useEffect(() => {
    if (!actions.clipboard) return;
    const blockedByOverlay = () => Boolean(document.querySelector(
      ".xblox-props-dialog-backdrop, .pm-variable-builder-overlay, .xblox-root-add-menu, .xblox-context-menu",
    ));
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (isKeyboardTypingContext(event.target)) return;
      if (blockedByOverlay()) return;
      const key = event.key.toLowerCase();
      if (key === "c") {
        if (!hasClipboardSelection) return;
        event.preventDefault();
        event.stopPropagation();
        void copySelected();
        return;
      }
      if (key === "v") {
        event.preventDefault();
        event.stopPropagation();
        void pasteClipboard(treePreviewBridge ? { afterSelection: true } : undefined);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [actions.clipboard, copySelected, hasClipboardSelection, pasteClipboard, treePreviewBridge]);

  return { copySelected, pasteClipboard, clipboardActions };
}
