import paletteJson from "virtual:xblox-palette";
import type { BlockNode } from "@/schema/blocks-file";

export type StaticNativePaletteBlock = {
  kind: string;
  label: string;
  description?: string;
  group: string;
  color?: string;
  icon?: string;
  helpMd?: string;
  params?: unknown[];
  childLists?: unknown[];
  execFlags?: unknown;
  paletteVisible: boolean;
  block: BlockNode;
};

type StaticPaletteBlock = {
  kind?: string;
  label?: string;
  description?: string;
  group?: string;
  color?: string;
  icon?: string;
  helpMd?: string;
  params?: unknown[];
  childLists?: unknown[];
  execFlags?: unknown;
  paletteVisible?: boolean;
  default_block?: unknown;
  block?: unknown;
};

function blockRecord(value: unknown): BlockNode | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as BlockNode
    : null;
}

export function staticNativePalette(): StaticNativePaletteBlock[] {
  const blocks = Array.isArray((paletteJson as { blocks?: unknown[] }).blocks)
    ? (paletteJson as { blocks: StaticPaletteBlock[] }).blocks
    : [];

  return blocks.flatMap((item): StaticNativePaletteBlock[] => {
    const block = blockRecord(item.block) ?? blockRecord(item.default_block);
    const kind = typeof item.kind === "string" ? item.kind : typeof block?.kind === "string" ? block.kind : "";
    if (!kind || !block) return [];
    return [{
      kind,
      label: item.label ?? kind,
      description: item.description,
      group: item.group ?? "Blocks",
      color: item.color,
      icon: item.icon,
      helpMd: item.helpMd,
      params: item.params,
      childLists: item.childLists,
      execFlags: item.execFlags,
      paletteVisible: item.paletteVisible !== false,
      block,
    }];
  });
}
