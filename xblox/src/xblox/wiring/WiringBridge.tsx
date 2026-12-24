import { createContext, useContext, type ReactNode } from "react";
import type { BlockNode } from "@/schema/blocks-file";
import type { CommandPaletteBlock, NativePaletteBlock } from "@/xblox/react/xblox-builder";
import type { BlockPaletteKind } from "@/xblox/react/BlockModel";
import type { BlockTreeToolbarAllowedActions } from "@/xblox/react/BlockTreeToolbar";
import type { DragItem, DropPlacement } from "@/xblox/react/BlockUtils";

export type WiringInsertPalette = {
  palette: BlockPaletteKind[];
  nativePalette: NativePaletteBlock[];
  commandPalette: CommandPaletteBlock[];
  theme: "dark" | "light";
};

export type WiringBridgeAllowedActions = BlockTreeToolbarAllowedActions & {
  propertiesDialog?: boolean;
};

export type WiringInsertMenuRequest = {
  targetPath: string | null;
  placement: DropPlacement;
  anchorEl?: HTMLElement | null;
};

export type WiringBridgeValue = {
  blocks: BlockNode[];
  commitChange: (next: BlockNode[]) => void;
  insertBlockRelative?: (targetPath: string, placement: DropPlacement, item: DragItem) => void;
  openInsertMenu?: (request: WiringInsertMenuRequest) => void;
  insertPalette?: WiringInsertPalette;
  allowedActions?: WiringBridgeAllowedActions;
  openBlockProperties?: (path: string, propertyKey?: string) => void;
  openBlock?: (path: string) => void;
  canOpenBlock?: (path: string) => boolean;
  deleteSelectedBlock?: () => void;
  moveBlockAtPath?: (path: string, direction: -1 | 1) => void;
  moveBlockLevelAtPath?: (path: string, direction: "in" | "out") => void;
  navigateToParentBlock?: () => void;
  runBlockAtPath?: (path: string) => void;
  runChainFromPath?: (path: string) => void;
  runSelectedBlock?: () => void;
  runCurrentChain?: () => void;
  openContextMenu?: (path: string, x: number, y: number) => void;
  copySelectedBlock?: () => void;
  pasteBlocks?: () => void;
  undo?: () => void;
  redo?: () => void;
};

const WiringBridgeContext = createContext<WiringBridgeValue | null>(null);

export function WiringBridgeProvider({
  value,
  children,
}: {
  value: WiringBridgeValue;
  children: ReactNode;
}) {
  return (
    <WiringBridgeContext.Provider value={value}>
      {children}
    </WiringBridgeContext.Provider>
  );
}

export function useWiringBridge(): WiringBridgeValue | null {
  return useContext(WiringBridgeContext);
}
