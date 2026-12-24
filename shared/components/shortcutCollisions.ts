import type { CustomCommandItem, CustomCommandsDocument } from "../customCommands/types";

export type ShortcutSource = "app" | "command";

export type ShortcutOccupant = {
  id: string;
  label: string;
  source: ShortcutSource;
  global?: boolean;
};

export type CustomShortcutBinding = ShortcutOccupant & { shortcut: string };

const MOD_ALIASES: Record<string, string> = {
  ctrl: "Ctrl",
  control: "Ctrl",
  ctl: "Ctrl",
  alt: "Alt",
  option: "Alt",
  opt: "Alt",
  shift: "Shift",
  win: "Win",
  meta: "Win",
  cmd: "Win",
  command: "Win",
  super: "Win",
};

const KEY_ALIASES: Record<string, string> = {
  " ": "Space",
  space: "Space",
  esc: "Escape",
  escape: "Escape",
  arrowup: "Up",
  up: "Up",
  arrowdown: "Down",
  down: "Down",
  arrowleft: "Left",
  left: "Left",
  arrowright: "Right",
  right: "Right",
  return: "Enter",
  del: "Delete",
};

/** Canonical "Ctrl+Alt+Shift+Win+Key" form for compare / search. */
export function normalizeShortcut(raw: string): string {
  const parts = raw.split("+").map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return "";
  const mods = new Set<string>();
  let key = "";
  for (const part of parts) {
    const lower = part.toLowerCase();
    const mod = MOD_ALIASES[lower];
    if (mod) {
      mods.add(mod);
      continue;
    }
    key = KEY_ALIASES[lower] || (part.length === 1 ? part.toUpperCase() : part);
  }
  const ordered = ["Ctrl", "Alt", "Shift", "Win"].filter((mod) => mods.has(mod));
  if (!key) return ordered.join("+");
  return [...ordered, key].join("+");
}

export function customCommandOccupantId(item: CustomCommandItem): string {
  return `cmd:${item.id || item.uuid || item.label || "unknown"}`;
}

function walkCommandItems(items: CustomCommandItem[] | undefined, out: CustomShortcutBinding[]) {
  for (const item of items || []) {
    if (item.type === "separator") continue;
    const shortcut = item.shortcut?.trim() || "";
    if (shortcut) {
      out.push({
        id: customCommandOccupantId(item),
        label: (item.label || item.id || shortcut).trim(),
        shortcut,
        source: "command",
        global: !!item.shortcutGlobal,
      });
    }
    if (item.type === "dropdown")
      walkCommandItems(item.items, out);
  }
}

function patchCommandItems(
  items: CustomCommandItem[] | undefined,
  occupantId: string,
  shortcut: string,
): CustomCommandItem[] | undefined {
  if (!items) return items;
  return items.map((item) => {
    if (item.type === "separator") return item;
    if (customCommandOccupantId(item) === occupantId) {
      const next = { ...item };
      if (shortcut.trim()) next.shortcut = shortcut.trim();
      else delete next.shortcut;
      return next;
    }
    if (item.type === "dropdown")
      return { ...item, items: patchCommandItems(item.items, occupantId, shortcut) };
    return item;
  });
}

export function setCustomCommandShortcut(
  doc: CustomCommandsDocument,
  occupantId: string,
  shortcut: string,
): CustomCommandsDocument {
  return {
    ...doc,
    ribbon: {
      ...doc.ribbon,
      groups: (doc.ribbon?.groups || []).map((group) => ({
        ...group,
        items: patchCommandItems(group.items, occupantId, shortcut),
      })),
    },
  };
}

export function listCustomCommandShortcuts(doc: CustomCommandsDocument | undefined): CustomShortcutBinding[] {
  const out: CustomShortcutBinding[] = [];
  if (!doc)
    return out;
  for (const group of doc.ribbon?.groups || [])
    walkCommandItems(group.items, out);
  return out;
}

export function shortcutOccupantsByCombo(
  app: Array<{ id: string; label: string; shortcut: string }>,
  commands: CustomShortcutBinding[],
): Map<string, ShortcutOccupant[]> {
  const map = new Map<string, ShortcutOccupant[]>();
  const add = (combo: string, occupant: ShortcutOccupant) => {
    const key = normalizeShortcut(combo);
    if (!key) return;
    const row = map.get(key);
    if (row) row.push(occupant);
    else map.set(key, [occupant]);
  };
  for (const cmd of app)
    add(cmd.shortcut, { id: cmd.id, label: cmd.label, source: "app" });
  for (const cmd of commands)
    add(cmd.shortcut, cmd);
  return map;
}
