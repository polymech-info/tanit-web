import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from "react";
import { useDrop } from "react-dnd";
import { Plus } from "lucide-react";

import { formatT, useT } from "@pm/shared/i18n/I18nContext";
import { isKeyboardTypingContext } from "@pm/shared/keyboard";
import type { BlockRunState, CommandPaletteBlock, NativePaletteBlock } from "./xblox-builder";
import { BlockInsertMenu } from "./BlockInsertMenu";
import { blockDisplayKind, blockLabel, type BlockPaletteKind, type FolderFrame, type TreeRow, type XbloxBlock } from "./BlockModel";
import { DND_TYPE, type DragItem, type DropPlacement } from "./BlockUtils";
import { BlockRow } from "./BlockRow";
import { configureBlockTreeStore, useBlockTreeStore } from "./BlockTreeStore";

export type { BlockTreeToolbarAction, BlockTreeToolbarAllowedActions } from "./BlockTreeToolbar";

export type BlockTreeViewProps = {
  rows: TreeRow[];
  currentRootListPath: string;
  selectedPaths: Set<string>;
  open: Set<string>;
  runState?: Record<string, BlockRunState>;
  selection: string | null;
  treeRef: Ref<HTMLDivElement>;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onSelectRow: (path: string, event?: MouseEvent<HTMLDivElement>) => void;
  /** Clicking empty space in the tree clears the selection. */
  onDeselect?: () => void;
  onActivateRow: (path: string) => void;
  onToggleRow: (path: string) => void;
  onDropLine: (targetPath: string, placement: DropPlacement, item: DragItem) => void;
  onCanDropOnRow: (targetPath: string, placement: DropPlacement, item: DragItem) => boolean;
  onCanDropInside: (targetPath: string, item: DragItem) => boolean;
  onPatchRow: (path: string, patch: Partial<Record<string, unknown>>) => void;
  onOpenRow: (path: string) => void;
  /** Enter / double-click on a row opens block properties when set. */
  onOpenBlockProperties?: (path: string) => void;
  onContextMenuRow: (path: string, event: MouseEvent<HTMLDivElement>) => void;
  onDropIntoRoot: (item: DragItem) => void;
  searchQuery: string;
  treePreview?: ReactNode;
  palette?: BlockPaletteKind[];
  nativePalette?: NativePaletteBlock[];
  commandPalette?: CommandPaletteBlock[];
  theme?: "dark" | "light";
};

const TREE_SCROLL_DEBOUNCE_MS = 32;

function scrollTreeRowIntoView(container: HTMLElement, row: HTMLElement): void {
  const rowRect = row.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  if (rowRect.top >= containerRect.top && rowRect.bottom <= containerRect.bottom) return;
  row.scrollIntoView({ block: "nearest", inline: "nearest" });
}

export function BlockTreeView({
  rows,
  currentRootListPath,
  selectedPaths,
  open,
  runState,
  selection,
  treeRef,
  onKeyDown,
  onSelectRow,
  onDeselect,
  onActivateRow,
  onToggleRow,
  onDropLine,
  onCanDropOnRow,
  onCanDropInside,
  onPatchRow,
  onOpenRow,
  onOpenBlockProperties,
  onContextMenuRow,
  onDropIntoRoot,
  searchQuery,
  treePreview,
  palette = [],
  nativePalette = [],
  commandPalette = [],
  theme = "dark",
}: BlockTreeViewProps) {
  const t = useT();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const treeCallbacksRef = useRef({
    onSelectRow,
    onActivateRow,
    onToggleRow,
    onDropLine,
    onCanDropOnRow,
    onCanDropInside,
    onPatchRow,
    onOpenRow,
    onContextMenuRow,
    onDropIntoRoot,
  });
  treeCallbacksRef.current = {
    onSelectRow,
    onActivateRow,
    onToggleRow,
    onDropLine,
    onCanDropOnRow,
    onCanDropInside,
    onPatchRow,
    onOpenRow,
    onContextMenuRow,
    onDropIntoRoot,
  };

  // Filter rows by search query (kind + label match)
  const filteredRows = searchQuery
    ? rows.filter((r) => {
        const q = searchQuery.toLowerCase();
        return (
          r.block.kind.toLowerCase().includes(q) ||
          blockDisplayKind(r.block).toLowerCase().includes(q) ||
          blockLabel(r.block).toLowerCase().includes(q)
        );
      })
    : rows;
  const openRowAction = onOpenBlockProperties ?? onOpenRow;
  const stableOpenRowAction = useCallback((path: string) => {
    const open = onOpenBlockProperties ?? treeCallbacksRef.current.onOpenRow;
    open(path);
  }, [onOpenBlockProperties]);
  const handleTreeKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (
        onOpenBlockProperties
        && event.key === "Enter"
        && !event.ctrlKey
        && !event.metaKey
        && !event.shiftKey
        && !event.altKey
        && selection
        && !isKeyboardTypingContext(event.target)
      ) {
        event.preventDefault();
        onOpenBlockProperties(selection);
        return;
      }
      onKeyDown(event);
    },
    [onKeyDown, onOpenBlockProperties, selection],
  );

  const stableStoreActions = useMemo(
    () => ({
      selectRow: (path: string, event?: MouseEvent<HTMLDivElement>) =>
        treeCallbacksRef.current.onSelectRow(path, event),
      activateRow: (path: string) => treeCallbacksRef.current.onActivateRow(path),
      toggleRow: (path: string) => treeCallbacksRef.current.onToggleRow(path),
      dropLine: (targetPath: string, placement: DropPlacement, item: DragItem) =>
        treeCallbacksRef.current.onDropLine(targetPath, placement, item),
      canDropOnRow: (targetPath: string, placement: DropPlacement, item: DragItem) =>
        treeCallbacksRef.current.onCanDropOnRow(targetPath, placement, item),
      canDropInside: (targetPath: string, item: DragItem) =>
        treeCallbacksRef.current.onCanDropInside(targetPath, item),
      patchRow: (path: string, patch: Partial<Record<string, unknown>>) =>
        treeCallbacksRef.current.onPatchRow(path, patch),
      openRow: (path: string) => stableOpenRowAction(path),
      contextMenuRow: (path: string, event: MouseEvent<HTMLDivElement>) =>
        treeCallbacksRef.current.onContextMenuRow(path, event),
      dropIntoRoot: (item: DragItem) => treeCallbacksRef.current.onDropIntoRoot(item),
    }),
    [stableOpenRowAction],
  );

  useEffect(() => {
    configureBlockTreeStore({
      rows,
      selectedPaths,
      open,
      runState,
      ...stableStoreActions,
    });
  }, [open, rows, runState, selectedPaths, stableStoreActions]);

  useEffect(() => {
    if (!selection) return;
    const timer = window.setTimeout(() => {
      const container = panelRef.current?.querySelector<HTMLElement>(".xblox-tree-scroll");
      const row = document.getElementById(`xblox:${selection}`);
      if (container && row) scrollTreeRowIntoView(container, row);
    }, TREE_SCROLL_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [open, rows, searchQuery, selection]);

  return (
    <div ref={panelRef} className="xblox-tree-panel">
      {currentRootListPath ? <p className="xblox-folder-path">{formatT(t.xbloxCurrentPath, currentRootListPath)}</p> : null}
      {treePreview ?? (
        <div
          ref={treeRef}
          id="xblox-tree"
          role="tree"
          aria-label="XBlox blocks"
          tabIndex={0}
          onKeyDown={handleTreeKeyDown}
          onClick={(event) => {
            // Only treat clicks on the empty tree background (not rows) as deselect.
            if (event.target === event.currentTarget) onDeselect?.();
          }}
          style={{ outline: "none" }}
          className="xblox-tree-scroll"
        >
          {filteredRows.map((row) => (
            <BlockRow key={row.path} row={row} />
          ))}
          <RootDropZone palette={palette} nativePalette={nativePalette} commandPalette={commandPalette} theme={theme} />
        </div>
      )}
    </div>
  );
}

type RootDropZoneProps = {
  palette: BlockPaletteKind[];
  nativePalette: NativePaletteBlock[];
  commandPalette: CommandPaletteBlock[];
  theme: "dark" | "light";
};

function RootDropZone({ palette, nativePalette, commandPalette, theme }: RootDropZoneProps) {
  const t = useT();
  const dropIntoRoot = useBlockTreeDropIntoRoot();
  const [menuOpen, setMenuOpen] = useState(false);
  const addButtonRef = useRef<HTMLButtonElement | null>(null);
  const [{ isOver }, dropRef] = useDrop(
    () => ({
      accept: DND_TYPE,
      drop: dropIntoRoot,
      collect: (monitor) => ({ isOver: monitor.isOver({ shallow: true }) }),
    }),
    [dropIntoRoot],
  );
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      dropRef(el);
    },
    [dropRef],
  );
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    addButtonRef.current?.focus();
  }, []);
  const pick = useCallback(
    (item: DragItem) => {
      dropIntoRoot(item);
      setMenuOpen(false);
    },
    [dropIntoRoot],
  );

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isKeyboardTypingContext(event.target)) return;
      if (document.querySelector(".pm-variable-builder-overlay")) return;
      event.preventDefault();
      setMenuOpen(true);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="xblox-root-add">
      <div
        ref={ref}
        className={`xblox-root-drop ${isOver ? "is-over" : ""}`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          setMenuOpen(true);
        }}
      >
        <button
          ref={addButtonRef}
          type="button"
          className="xblox-root-add-btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={t.xbloxAddRootTitle}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Plus aria-hidden="true" />
        </button>
        <span className="xblox-root-add-hint">{t.xbloxRootDropHint}</span>
      </div>
      {menuOpen ? (
        <BlockInsertMenu
          palette={palette}
          nativePalette={nativePalette}
          commandPalette={commandPalette}
          theme={theme}
          anchorRef={addButtonRef}
          onPick={pick}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
}

function useBlockTreeDropIntoRoot() {
  return useBlockTreeStore((state) => state.dropIntoRoot);
}
