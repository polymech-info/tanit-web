import type { ReactNode } from "react";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";

import type { BlockPaletteKind, XbloxBlock } from "./BlockModel";
import type {
  BlockRunState,
  BlockRunStatus,
  CommandPaletteBlock,
  NativePaletteBlock,
  XbloxBuilderProps,
} from "./builder/builderTypes";
import { BuilderShell } from "./builder/components/BuilderShell";
import { useBuilderController } from "./builder/useBuilderController";

export type { BlockPaletteKind, XbloxBlock } from "./BlockModel";
export type {
  BlockRunState,
  BlockRunStatus,
  CommandPaletteBlock,
  NativePaletteBlock,
  XbloxBuilderProps,
} from "./builder/builderTypes";

export function XbloxDndProvider({ children }: { children: ReactNode }) {
  return <DndProvider backend={HTML5Backend}>{children}</DndProvider>;
}

export function XbloxBuilder(props: XbloxBuilderProps) {
  useBuilderController(props);
  return <BuilderShell />;
}
