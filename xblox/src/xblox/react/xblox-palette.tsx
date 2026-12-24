import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { useDrag } from "react-dnd";
import { CircleHelp, Moon, Sun } from "lucide-react";

import { HoverPeekPanel } from "@pm/shared/components/HoverPeekPanel";
import { PALETTE_GROUPS_STORAGE_KEY } from "@/xblox/prototype/constants";
import type { BlockPaletteKind } from "./BlockModel";
import { DND_TYPE, type DragItem } from "./BlockUtils";
import type { CommandPaletteBlock, NativePaletteBlock } from "./xblox-builder";

type PaletteInsertItem = Extract<DragItem, { source: "palette" } | { source: "command" }>;
export type { PaletteInsertItem };

type PaletteGroup = {
  id: string;
  label: string;
  kinds: BlockPaletteKind[];
  defaultOpen?: boolean;
};

export type XbloxPaletteProps = {
  palette: BlockPaletteKind[];
  nativePalette: NativePaletteBlock[];
  commandPalette: CommandPaletteBlock[];
  theme: "dark" | "light";
  onToggleTheme?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  /** Called when a palette item is clicked — previews help without inserting. */
  onPreviewKind?: (kind: string) => void;
  /** Called on double-click — inserts after the current tree selection (or appends to the open folder). */
  onInsertItem?: (item: PaletteInsertItem) => void;
  /** Opens the block properties dialog for this palette item. */
  onOpenProperties?: (item: PaletteInsertItem) => void;
};

const PALETTE_KNOWN_GROUPS_STORAGE_KEY = `${PALETTE_GROUPS_STORAGE_KEY}.known`;
const PALETTE_CLICK_DELAY_MS = 220;

function usePaletteItemClick(onPreview?: () => void, onInsert?: () => void) {
  const clickTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
  }, []);

  const onClick = useCallback(() => {
    if (!onPreview) return;
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      onPreview();
    }, PALETTE_CLICK_DELAY_MS);
  }, [onPreview]);

  const onDoubleClick = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onInsert?.();
  }, [onInsert]);

  return { onClick, onDoubleClick };
}

const paletteGroups: PaletteGroup[] = [
  {
    id: "network",
    label: "Network",
    kinds: ["fetch", "network", "httpRequest"],
  },
  {
    id: "data",
    label: "Data",
    kinds: ["Parse", "parse"],
  },
  {
    id: "shell",
    label: "Shell",
    kinds: ["shell", "Shell"],
  },
  {
    id: "commands",
    label: "Commands",
    kinds: ["command", "runScript"],
  },
  {
    id: "logic",
    label: "Logic",
    kinds: ["if", "for", "while", "switch", "case", "switchDefault", "break"],
  },
  {
    id: "context",
    label: "Context",
    kinds: ["setVariable", "getVariable", "log", "wait"],
  },
];

const buttonStyle = {
  width: "100%",
  border: "1px solid var(--xblox-soft-border, rgba(255, 255, 255, 0.08))",
  borderRadius: "0.45rem",
  background: "var(--xblox-row-bg, rgba(0, 0, 0, 0.34))",
  color: "var(--xblox-button-text, #d7dee9)",
  padding: "var(--xblox-palette-item-pad, 8px)",
  textAlign: "left" as const,
  cursor: "grab",
};

function readOpenPaletteGroups(): Set<string> | null {
  try {
    const raw = window.localStorage.getItem(PALETTE_GROUPS_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
  return null;
}

function defaultOpenPaletteGroups(): Set<string> {
  return new Set();
}

function readKnownPaletteGroups(): Set<string> {
  try {
    const raw = window.localStorage.getItem(PALETTE_KNOWN_GROUPS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
  return new Set<string>();
}

function persistOpenPaletteGroups(groups: Set<string>) {
  try {
    window.localStorage.setItem(PALETTE_GROUPS_STORAGE_KEY, JSON.stringify([...groups]));
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

function persistKnownPaletteGroups(groups: Set<string>) {
  try {
    window.localStorage.setItem(PALETTE_KNOWN_GROUPS_STORAGE_KEY, JSON.stringify([...groups]));
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
}

function nativeGroupId(label: string) {
  return `native:${label}`;
}

function PaletteItemShell({
  insertItem,
  className,
  style,
  title,
  dragRef,
  onPreviewKind,
  onInsertItem,
  onOpenProperties,
  children,
}: {
  insertItem: PaletteInsertItem;
  className: string;
  style?: CSSProperties;
  title?: string;
  dragRef: (el: HTMLButtonElement | null) => void;
  onPreviewKind?: (kind: string) => void;
  onInsertItem?: (item: PaletteInsertItem) => void;
  onOpenProperties?: (item: PaletteInsertItem) => void;
  children: ReactNode;
}) {
  const previewKind = insertItem.source === "palette" ? insertItem.kind : String(insertItem.block.kind ?? "");
  const { onClick, onDoubleClick } = usePaletteItemClick(
    onPreviewKind ? () => onPreviewKind(previewKind) : undefined,
    onInsertItem ? () => onInsertItem(insertItem) : undefined,
  );

  return (
    <div className="xblox-palette-item-wrap">
      <button
        ref={dragRef}
        type="button"
        style={style}
        className={className}
        title={title}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
      >
        {children}
      </button>
      {onOpenProperties ? (
        <button
          type="button"
          className="xblox-palette-item-help"
          title="Open block properties"
          aria-label="Open block properties"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onOpenProperties(insertItem);
          }}
        >
          <CircleHelp aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

function PaletteButton({
  kind,
  onPreviewKind,
  onInsertItem,
  onOpenProperties,
}: {
  kind: BlockPaletteKind;
  onPreviewKind?: (kind: string) => void;
  onInsertItem?: (item: PaletteInsertItem) => void;
  onOpenProperties?: (item: PaletteInsertItem) => void;
}) {
  const insertItem = { source: "palette", kind } satisfies PaletteInsertItem;
  const [, dragRef] = useDrag(
    () => ({
      type: DND_TYPE,
      item: insertItem,
    }),
    [kind],
  );
  const ref = useCallback(
    (el: HTMLButtonElement | null) => {
      dragRef(el);
    },
    [dragRef],
  );
  return (
    <PaletteItemShell
      insertItem={insertItem}
      className="xblox-palette-item"
      style={buttonStyle}
      title="Click to preview · double-click to add"
      dragRef={ref}
      onPreviewKind={onPreviewKind}
      onInsertItem={onInsertItem}
      onOpenProperties={onOpenProperties}
    >
      {kind}
    </PaletteItemShell>
  );
}

function CommandPaletteButton({
  command,
  onPreviewKind,
  onInsertItem,
  onOpenProperties,
}: {
  command: CommandPaletteBlock;
  onPreviewKind?: (kind: string) => void;
  onInsertItem?: (item: PaletteInsertItem) => void;
  onOpenProperties?: (item: PaletteInsertItem) => void;
}) {
  const insertItem = { source: "command", block: command.block } satisfies PaletteInsertItem;
  const [, dragRef] = useDrag(
    () => ({
      type: DND_TYPE,
      item: insertItem,
    }),
    [command],
  );
  const ref = useCallback(
    (el: HTMLButtonElement | null) => {
      dragRef(el);
    },
    [dragRef],
  );
  return (
    <PaletteItemShell
      insertItem={insertItem}
      className="xblox-palette-item xblox-command-palette-item"
      style={buttonStyle}
      title={["Click to preview · double-click to add", command.id, command.description].filter(Boolean).join("\n")}
      dragRef={ref}
      onPreviewKind={onPreviewKind}
      onInsertItem={onInsertItem}
      onOpenProperties={onOpenProperties}
    >
      <span className="xblox-palette-item-title">{command.label}</span>
      {command.description ? <small>{command.description}</small> : null}
    </PaletteItemShell>
  );
}

function NativePaletteButton({
  item,
  onPreviewKind,
  onInsertItem,
  onOpenProperties,
}: {
  item: NativePaletteBlock;
  onPreviewKind?: (kind: string) => void;
  onInsertItem?: (item: PaletteInsertItem) => void;
  onOpenProperties?: (item: PaletteInsertItem) => void;
}) {
  const insertItem = { source: "command", block: item.block } satisfies PaletteInsertItem;
  const [, dragRef] = useDrag(
    () => ({
      type: DND_TYPE,
      item: insertItem,
    }),
    [item],
  );
  const ref = useCallback(
    (el: HTMLButtonElement | null) => {
      dragRef(el);
    },
    [dragRef],
  );
  const paramSummary = Array.isArray(item.params)
    ? item.params
        .filter((param) => param?.hidden !== true)
        .map((param) => String(param?.name ?? ""))
        .filter(Boolean)
        .join(", ")
    : "";
  const colorStyle = item.color
    ? { ...buttonStyle, borderLeft: `3px solid ${item.color}` }
    : buttonStyle;
  return (
    <PaletteItemShell
      insertItem={insertItem}
      className="xblox-palette-item xblox-native-palette-item"
      style={colorStyle}
      title={["Click to preview · double-click to add", item.kind, paramSummary ? `params: ${paramSummary}` : "", item.description].filter(Boolean).join("\n")}
      dragRef={ref}
      onPreviewKind={onPreviewKind}
      onInsertItem={onInsertItem}
      onOpenProperties={onOpenProperties}
    >
      <span className="xblox-palette-item-title">{item.label || item.kind}</span>
      {item.description ? <small>{item.description}</small> : null}
    </PaletteItemShell>
  );
}

export function XbloxPalette({ palette, nativePalette, commandPalette, theme, onToggleTheme, collapsed, onToggleCollapse, onPreviewKind, onInsertItem, onOpenProperties }: XbloxPaletteProps) {
  const [paletteQuery, setPaletteQuery] = useState("");
  const [openPaletteGroups, setOpenPaletteGroups] = useState<Set<string>>(
    () => readOpenPaletteGroups() ?? defaultOpenPaletteGroups()
  );
  const [knownPaletteGroups, setKnownPaletteGroups] = useState<Set<string>>(readKnownPaletteGroups);
  const normalizedPaletteQuery = paletteQuery.trim().toLowerCase();

  useEffect(() => {
    persistOpenPaletteGroups(openPaletteGroups);
  }, [openPaletteGroups]);

  useEffect(() => {
    persistKnownPaletteGroups(knownPaletteGroups);
  }, [knownPaletteGroups]);

  const groupedPalette = useMemo(() => {
    const enabled = new Set(palette);
    const used = new Set<BlockPaletteKind>();
    const groups = paletteGroups
      .map((group) => {
        const kinds = group.kinds.filter((kind) => enabled.has(kind) && (!normalizedPaletteQuery || kind.toLowerCase().includes(normalizedPaletteQuery)));
        kinds.forEach((kind) => used.add(kind));
        return { ...group, kinds };
      })
      .filter((group) => group.kinds.length);
    const other = palette.filter((kind) => !used.has(kind) && (!normalizedPaletteQuery || kind.toLowerCase().includes(normalizedPaletteQuery)));
    return other.length ? [...groups, { id: "other", label: "Other", kinds: other }] : groups;
  }, [normalizedPaletteQuery, palette]);

  const filteredCommandPalette = useMemo(() => {
    if (!normalizedPaletteQuery) return commandPalette;
    return commandPalette.filter((command) => {
      const haystack = `${command.label} ${command.id} ${command.description ?? ""}`.toLowerCase();
      return haystack.includes(normalizedPaletteQuery);
    });
  }, [commandPalette, normalizedPaletteQuery]);

  const groupedNativePalette = useMemo(() => {
    const groups = new Map<string, NativePaletteBlock[]>();
    for (const item of nativePalette) {
      if (item.paletteVisible === false) continue;
      if (!item.label) continue; // skip internal aliases with empty label
      const haystack = `${item.kind} ${item.label ?? ""} ${item.group ?? ""}`.toLowerCase();
      if (normalizedPaletteQuery && !haystack.includes(normalizedPaletteQuery)) continue;
      const group = item.group || "Native";
      groups.set(group, [...(groups.get(group) ?? []), item]);
    }
    return [...groups.entries()].map(([label, items]) => ({ label, items }));
  }, [nativePalette, normalizedPaletteQuery]);

  const searchExpandedGroupIds = useMemo(() => {
    if (!normalizedPaletteQuery) return null;
    const ids = new Set<string>();
    groupedNativePalette.forEach((group) => ids.add(nativeGroupId(group.label)));
    groupedPalette.forEach((group) => ids.add(group.id));
    if (filteredCommandPalette.length) ids.add("command-library");
    return ids;
  }, [filteredCommandPalette.length, groupedNativePalette, groupedPalette, normalizedPaletteQuery]);

  const isPaletteGroupOpen = useCallback((groupId: string) => {
    if (searchExpandedGroupIds?.has(groupId)) return true;
    return openPaletteGroups.has(groupId);
  }, [openPaletteGroups, searchExpandedGroupIds]);

  useEffect(() => {
    const visibleGroupIds = [
      ...groupedNativePalette.map((group) => nativeGroupId(group.label)),
      ...groupedPalette.map((group) => group.id),
      ...(commandPalette.length ? ["command-library"] : []),
    ];
    const unseenGroupIds = visibleGroupIds.filter((id) => !knownPaletteGroups.has(id));
    if (!unseenGroupIds.length) return;
    setKnownPaletteGroups((current) => new Set([...current, ...unseenGroupIds]));
  }, [commandPalette.length, groupedNativePalette, groupedPalette, knownPaletteGroups]);

  const togglePaletteGroup = useCallback((groupId: string, isOpen: boolean) => {
    setKnownPaletteGroups((current) => new Set(current).add(groupId));
    setOpenPaletteGroups((current) => {
      const next = new Set(current);
      if (isOpen) next.add(groupId);
      else next.delete(groupId);
      return next;
    });
  }, []);

  const paletteBody = (
    <>
      <div className="xblox-palette-head">
        <h3>Block Palette</h3>
        <div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
          {onToggleTheme ? (
            <button
              type="button"
              onClick={onToggleTheme}
              className="xblox-palette-theme-toggle"
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </button>
          ) : null}
          <button
            type="button"
            className="xblox-palette-theme-toggle"
            onClick={onToggleCollapse}
            title="Collapse block palette"
            aria-label="Collapse block palette"
            aria-expanded={true}
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M4 2l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      <label className="xblox-palette-search">
        <input value={paletteQuery} onChange={(event) => setPaletteQuery(event.target.value)} placeholder="Filter blocks or commands..." type="search" />
      </label>
      <div className="xblox-palette-scroll">
        {groupedNativePalette.map((group) => {
          const groupId = nativeGroupId(group.label);
          return (
          <details
            key={groupId}
            className="xblox-palette-group xblox-native-palette-group"
            open={isPaletteGroupOpen(groupId)}
            onToggle={(event) => togglePaletteGroup(groupId, event.currentTarget.open)}
          >
            <summary>
              <span>{group.label}</span>
              <small>{group.items.length}</small>
            </summary>
            <div className="xblox-palette-group-list">
              {group.items.map((item) => (
                <NativePaletteButton key={`${group.label}:${item.kind}`} item={item} onPreviewKind={onPreviewKind} onInsertItem={onInsertItem} onOpenProperties={onOpenProperties} />
              ))}
            </div>
          </details>
        );
        })}
        {groupedPalette.map((group) => (
          <details
            key={group.id}
            className="xblox-palette-group"
            open={isPaletteGroupOpen(group.id)}
              onToggle={(event) => togglePaletteGroup(group.id, event.currentTarget.open)}
          >
            <summary>
              <span>{group.label}</span>
              <small>{group.kinds.length}</small>
            </summary>
            <div className="xblox-palette-group-list">
              {group.kinds.map((kind) => (
                <PaletteButton key={kind} kind={kind} onPreviewKind={onPreviewKind} onInsertItem={onInsertItem} onOpenProperties={onOpenProperties} />
              ))}
            </div>
          </details>
        ))}
        {!groupedNativePalette.length && !groupedPalette.length && !(commandPalette.length && filteredCommandPalette.length) ? (
          <p className="xblox-palette-empty">No matching blocks.</p>
        ) : null}
        {commandPalette.length && (!normalizedPaletteQuery || filteredCommandPalette.length) ? (
          <details
            className="xblox-palette-group xblox-command-palette-group"
            open={isPaletteGroupOpen("command-library")}
            onToggle={(event) => togglePaletteGroup("command-library", event.currentTarget.open)}
          >
            <summary>
              <span>Command Library</span>
              <small>{filteredCommandPalette.length}</small>
            </summary>
            <div className="xblox-command-palette-list">
              {filteredCommandPalette.map((command) => (
                <CommandPaletteButton key={command.id} command={command} onPreviewKind={onPreviewKind} onInsertItem={onInsertItem} onOpenProperties={onOpenProperties} />
              ))}
              {!filteredCommandPalette.length ? <p className="xblox-palette-empty">No matching commands.</p> : null}
            </div>
          </details>
        ) : null}
      </div>
    </>
  );

  return (
    <HoverPeekPanel
      className="xblox-palette"
      collapsedClassName="xblox-palette--collapsed"
      peekClassName="xblox-palette--peek"
      buttonClassName="xblox-palette-collapse-btn"
      collapsed={Boolean(collapsed)}
      side="left"
      title="Expand block palette"
      ariaLabel="Expand block palette"
      onToggle={onToggleCollapse}
    >
      {paletteBody}
    </HoverPeekPanel>
  );
}
