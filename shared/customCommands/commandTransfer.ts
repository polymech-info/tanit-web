import type { CustomCommandGroup, CustomCommandItem } from "./types";
import { newId } from "./helpers";

export type CommandTreeSelection =
  | { kind: "group"; groupIndex: number }
  | { kind: "item"; groupIndex: number; itemIndex: number }
  | { kind: "child"; groupIndex: number; itemIndex: number; childIndex: number }
  | { kind: "cli"; id: string };

export type ParsedCommandImport =
  | { kind: "group"; group: CustomCommandGroup }
  | { kind: "items"; items: CustomCommandItem[] };

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export const UNCATEGORIZED_GROUP_LABEL = "Uncategorized";

function isCommandShaped(value: unknown): value is CustomCommandItem {
  if (!isRecord(value)) return false;
  if (value.type === "button" || value.type === "dropdown" || value.type === "separator") return true;
  if (isRecord(value.externalCommand)) return true;
  return typeof value.cliCommand === "string"
    || typeof value.appCommand === "string"
    || typeof value.ribbonCommand === "string";
}

function isCommandItem(value: unknown): value is CustomCommandItem {
  if (isCommandShaped(value)) return true;
  if (!isRecord(value)) return false;
  return typeof value.label === "string"
    || typeof value.id === "string"
    || typeof value.cliCommand === "string"
    || typeof value.appCommand === "string"
    || typeof value.ribbonCommand === "string";
}

function groupLabelOf(group: CustomCommandGroup): string {
  return typeof group.label === "string" ? group.label.trim() : "";
}

function isUncategorizedLabel(label: string): boolean {
  return label.toLowerCase() === UNCATEGORIZED_GROUP_LABEL.toLowerCase();
}

/** A ribbon group has items and is not itself a command. A button with label+id is a command. */
function isCommandGroup(value: unknown): value is CustomCommandGroup {
  if (!isRecord(value) || isCommandShaped(value)) return false;
  if (Array.isArray(value.items)) return true;
  return typeof value.label === "string" && typeof value.id === "string";
}

export function serializeCommandJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function exportCommandSelection(
  groups: CustomCommandGroup[],
  selection: CommandTreeSelection,
): unknown {
  if (selection.kind === "group") {
    const group = groups[selection.groupIndex];
    if (!group) throw new Error("No group selected");
    return cloneJson(group);
  }
  if (selection.kind === "item") {
    const item = groups[selection.groupIndex]?.items?.[selection.itemIndex];
    if (!item) throw new Error("No command selected");
    return cloneJson(item);
  }
  if (selection.kind === "cli") {
    throw new Error("Built-in CLI commands cannot be exported.");
  }
  const child = groups[selection.groupIndex]?.items?.[selection.itemIndex]?.items?.[selection.childIndex];
  if (!child) throw new Error("No command selected");
  return cloneJson(child);
}

export function exportCommandNode(
  groups: CustomCommandGroup[],
  node: CommandTreeSelection,
): unknown {
  return exportCommandSelection(groups, node);
}

export function parseCommandImport(json: string): ParsedCommandImport {
  const trimmed = json.trim();
  if (!trimmed) throw new Error("JSON is empty");
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error("Invalid JSON");
  }

  if (Array.isArray(parsed)) {
    if (!parsed.length) throw new Error("Expected a non-empty array");
    if (!parsed.every(isCommandItem)) throw new Error("Array must contain command objects");
    return { kind: "items", items: parsed as CustomCommandItem[] };
  }

  if (isCommandShaped(parsed)) {
    return { kind: "items", items: [parsed] };
  }

  if (isCommandGroup(parsed)) {
    return { kind: "group", group: parsed };
  }

  if (isCommandItem(parsed)) {
    return { kind: "items", items: [parsed] };
  }

  if (isRecord(parsed) && Array.isArray(parsed.items) && parsed.items.every(isCommandItem)) {
    if (typeof parsed.label === "string" || typeof parsed.id === "string" || typeof parsed.tab === "string") {
      return { kind: "group", group: parsed as CustomCommandGroup };
    }
    return { kind: "items", items: parsed.items as CustomCommandItem[] };
  }

  throw new Error("Unrecognized command JSON shape");
}

export function reassignCommandIds(item: CustomCommandItem): CustomCommandItem {
  const next = cloneJson(item);
  if (next.type === "dropdown") next.id = newId("custom.dropdown");
  else if (next.type !== "separator") next.id = newId("custom.command");
  if (Array.isArray(next.items)) {
    next.items = next.items.map(reassignCommandIds);
  }
  return next;
}

export function reassignGroupIds(group: CustomCommandGroup): CustomCommandGroup {
  const next = cloneJson(group);
  next.id = newId("group");
  next.items = (next.items || []).map(reassignCommandIds);
  return next;
}

/**
 * Commands stored as groups, and groups with no name, become items of one Uncategorized group.
 * A single already-named Uncategorized group is left as-is.
 */
export function normalizeCommandGroups(groups: CustomCommandGroup[]): CustomCommandGroup[] {
  const orphans: CustomCommandItem[] = [];
  const kept: CustomCommandGroup[] = [];
  let uncategorized: CustomCommandGroup | null = null;
  let changed = false;

  for (const entry of groups as unknown[]) {
    if (Array.isArray(entry)) {
      orphans.push(...entry.filter(isCommandItem));
      changed = true;
      continue;
    }
    if (isCommandShaped(entry)) {
      orphans.push(entry);
      changed = true;
      continue;
    }
    if (!isRecord(entry)) {
      changed = true;
      continue;
    }
    const group = entry as CustomCommandGroup;
    const label = groupLabelOf(group);
    if (!label) {
      orphans.push(...(group.items || []).filter(isCommandItem));
      changed = true;
      continue;
    }
    if (isUncategorizedLabel(label)) {
      if (uncategorized) {
        orphans.push(...(group.items || []).filter(isCommandItem));
        changed = true;
        continue;
      }
      uncategorized = group;
      kept.push(group);
      continue;
    }
    kept.push(group);
  }

  if (!changed) return groups;
  if (!orphans.length) return kept;

  if (uncategorized) {
    const index = kept.indexOf(uncategorized);
    kept[index] = {
      ...uncategorized,
      label: groupLabelOf(uncategorized) || UNCATEGORIZED_GROUP_LABEL,
      items: [...(uncategorized.items || []), ...orphans],
    };
    return kept;
  }

  kept.push({
    id: newId("group"),
    label: UNCATEGORIZED_GROUP_LABEL,
    items: orphans,
  });
  return kept;
}

function ensureUncategorizedGroup(groups: CustomCommandGroup[]): number {
  const index = groups.findIndex((group) => isUncategorizedLabel(groupLabelOf(group)) && !isCommandShaped(group));
  if (index >= 0) return index;
  groups.push({
    id: newId("group"),
    label: UNCATEGORIZED_GROUP_LABEL,
    items: [],
  });
  return groups.length - 1;
}

function insertItemsAfter(
  group: CustomCommandGroup,
  itemIndex: number,
  items: CustomCommandItem[],
) {
  const rows = group.items || [];
  rows.splice(itemIndex + 1, 0, ...items);
  group.items = rows;
}

export type CommandImportResult = {
  groups: CustomCommandGroup[];
  selection: CommandTreeSelection;
};

export function applyCommandImport(
  groups: CustomCommandGroup[],
  selection: CommandTreeSelection,
  json: string,
): CommandImportResult {
  const parsed = parseCommandImport(json);
  const next = groups.map((group) => ({
    ...group,
    items: (group.items || []).map((item) => ({
      ...item,
      items: item.items ? item.items.map((child) => ({ ...child })) : undefined,
    })),
  }));

  if (parsed.kind === "group") {
    const group = reassignGroupIds(parsed.group);
    const insertAt = selection.kind === "group"
      ? Math.min(selection.groupIndex + 1, next.length)
      : next.length;
    next.splice(insertAt, 0, group);
    return {
      groups: next,
      selection: { kind: "group", groupIndex: insertAt },
    };
  }

  const items = parsed.items.map(reassignCommandIds);
  if (!items.length) throw new Error("Nothing to import");

  const placeInUncategorized = (): CommandImportResult => {
    const groupIndex = ensureUncategorizedGroup(next);
    const group = next[groupIndex];
    const start = (group.items || []).length;
    group.items = [...(group.items || []), ...items];
    return {
      groups: next,
      selection: {
        kind: "item",
        groupIndex,
        itemIndex: start + items.length - 1,
      },
    };
  };

  if (selection.kind === "child") {
    const parent = next[selection.groupIndex]?.items?.[selection.itemIndex];
    if (parent?.type === "dropdown") {
      parent.items = [...(parent.items || []), ...items];
      return {
        groups: next,
        selection: {
          kind: "child",
          groupIndex: selection.groupIndex,
          itemIndex: selection.itemIndex,
          childIndex: (parent.items?.length || 1) - 1,
        },
      };
    }
    const host = next[selection.groupIndex];
    if (!host) return placeInUncategorized();
    insertItemsAfter(host, selection.itemIndex, items);
    return {
      groups: next,
      selection: {
        kind: "item",
        groupIndex: selection.groupIndex,
        itemIndex: selection.itemIndex + 1,
      },
    };
  }

  if (selection.kind === "item") {
    const current = next[selection.groupIndex]?.items?.[selection.itemIndex];
    if (current?.type === "dropdown" && items.length === 1 && items[0].type !== "dropdown") {
      current.items = [...(current.items || []), ...items];
      return {
        groups: next,
        selection: {
          kind: "child",
          groupIndex: selection.groupIndex,
          itemIndex: selection.itemIndex,
          childIndex: (current.items?.length || 1) - 1,
        },
      };
    }
    const host = next[selection.groupIndex];
    if (!host) return placeInUncategorized();
    insertItemsAfter(host, selection.itemIndex, items);
    return {
      groups: next,
      selection: {
        kind: "item",
        groupIndex: selection.groupIndex,
        itemIndex: selection.itemIndex + items.length,
      },
    };
  }

  const group = next[selection.groupIndex];
  if (!group) return placeInUncategorized();
  group.items = [...(group.items || []), ...items];
  return {
    groups: next,
    selection: {
      kind: "item",
      groupIndex: selection.groupIndex,
      itemIndex: (group.items?.length || 1) - 1,
    },
  };
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (!text) return;
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

export function downloadJsonFile(filename: string, json: string): void {
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function commandExportFilename(selection: CommandTreeSelection, payload: unknown): string {
  if (isRecord(payload) && typeof payload.id === "string" && payload.id.trim()) {
    return `${payload.id.trim()}.json`;
  }
  return `command-${selection.kind}.json`;
}
