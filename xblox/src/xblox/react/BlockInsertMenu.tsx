import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";

import { useT } from "@pm/shared/i18n/I18nContext";
import type { CommandPaletteBlock, NativePaletteBlock } from "./xblox-builder";
import type { BlockPaletteKind } from "./BlockModel";
import type { DragItem } from "./BlockUtils";

type AddEntry = {
  key: string;
  label: string;
  sub?: string;
  group?: string;
  color?: string;
  haystack: string;
  item: DragItem;
};

export type BlockInsertMenuProps = {
  palette: BlockPaletteKind[];
  nativePalette: NativePaletteBlock[];
  commandPalette: CommandPaletteBlock[];
  theme: "dark" | "light";
  anchorRef: RefObject<HTMLElement | null>;
  onPick: (item: DragItem) => void;
  onClose: () => void;
  ariaLabel?: string;
};

export function BlockInsertMenu({
  palette,
  nativePalette,
  commandPalette,
  theme,
  anchorRef,
  onPick,
  onClose,
  ariaLabel,
}: BlockInsertMenuProps) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const entries = useMemo<AddEntry[]>(() => {
    const out: AddEntry[] = [];
    for (const item of nativePalette) {
      if (!item.label) continue;
      out.push({
        key: `n:${item.kind}`,
        label: item.label || item.kind,
        sub: item.description,
        group: item.group || t.xbloxGroupNative,
        color: item.color,
        haystack: `${item.kind} ${item.label ?? ""} ${item.group ?? ""} ${item.description ?? ""}`.toLowerCase(),
        item: { source: "command", block: item.block },
      });
    }
    for (const kind of palette) {
      out.push({
        key: `k:${kind}`,
        label: kind,
        group: t.xbloxGroupBlocks,
        haystack: kind.toLowerCase(),
        item: { source: "palette", kind },
      });
    }
    for (const command of commandPalette) {
      out.push({
        key: `c:${command.id}`,
        label: command.label,
        sub: command.description,
        group: t.xbloxGroupCommands,
        haystack: `${command.label} ${command.id} ${command.description ?? ""}`.toLowerCase(),
        item: { source: "command", block: command.block },
      });
    }
    return out;
  }, [commandPalette, nativePalette, palette, t.xbloxGroupBlocks, t.xbloxGroupCommands, t.xbloxGroupNative]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => entry.haystack.includes(q));
  }, [entries, query]);

  useEffect(() => {
    setActiveIndex((index) => (index >= filtered.length ? Math.max(0, filtered.length - 1) : index));
  }, [filtered.length]);

  useLayoutEffect(() => {
    const focusSearch = () => {
      searchRef.current?.focus({ preventScroll: true });
      searchRef.current?.select();
    };
    focusSearch();
    const id = window.requestAnimationFrame(focusSearch);
    return () => window.cancelAnimationFrame(id);
  }, []);

  useLayoutEffect(() => {
    let retryFrame = 0;
    const reposition = () => {
      const anchor = anchorRef.current;
      const popover = popoverRef.current;
      if (!anchor || !popover) {
        retryFrame = window.requestAnimationFrame(reposition);
        return;
      }
      const margin = 8;
      const rect = anchor.getBoundingClientRect();
      const width = popover.offsetWidth || 340;
      const height = popover.offsetHeight || 360;
      let left = rect.left + rect.width / 2 - width / 2;
      left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
      let top = rect.bottom + margin;
      if (top + height > window.innerHeight - margin) {
        top = Math.max(margin, rect.top - height - margin);
      }
      setPos({ left, top });
    };
    reposition();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.cancelAnimationFrame(retryFrame);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [anchorRef, filtered.length]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (popoverRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [anchorRef, onClose]);

  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const commit = useCallback(
    (index: number) => {
      const entry = filtered[index];
      if (entry) onPick(entry.item);
    },
    [filtered, onPick],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      event.stopPropagation();
      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          setActiveIndex((index) => (filtered.length ? (index + 1) % filtered.length : 0));
          break;
        case "ArrowUp":
          event.preventDefault();
          setActiveIndex((index) => (filtered.length ? (index - 1 + filtered.length) % filtered.length : 0));
          break;
        case "Home":
          event.preventDefault();
          setActiveIndex(0);
          break;
        case "End":
          event.preventDefault();
          setActiveIndex(Math.max(0, filtered.length - 1));
          break;
        case "Enter":
          event.preventDefault();
          commit(activeIndex);
          break;
        case "Escape":
          event.preventDefault();
          onClose();
          break;
        default:
          break;
      }
    },
    [activeIndex, commit, filtered.length, onClose],
  );

  const menu = (
    <div
      ref={popoverRef}
      className={`xblox-root-add-menu xblox-theme-${theme}`}
      role="dialog"
      aria-label={ariaLabel ?? t.xbloxAddRootAria}
      onKeyDown={onKeyDown}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" }}
    >
      <label className="xblox-palette-search xblox-root-add-search">
        <input
          ref={searchRef}
          type="search"
          autoFocus
          value={query}
          placeholder={t.xbloxAddSearchPlaceholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
        />
      </label>
      <div ref={listRef} className="xblox-root-add-list xblox-palette-scroll" role="listbox">
        {filtered.map((entry, index) => {
          const previous = filtered[index - 1];
          const showGroup = Boolean(entry.group && entry.group !== previous?.group);
          return (
            <div key={entry.key} className="xblox-root-add-row">
              {showGroup ? <div className="xblox-root-add-group">{entry.group}</div> : null}
              <button
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                data-index={index}
                data-active={index === activeIndex}
                className="xblox-root-add-item xblox-palette-item"
                style={entry.color ? { borderLeft: `3px solid ${entry.color}` } : undefined}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => commit(index)}
              >
                <span className="xblox-root-add-item-label">{entry.label}</span>
                {entry.sub ? <small className="xblox-root-add-item-sub">{entry.sub}</small> : null}
              </button>
            </div>
          );
        })}
        {!filtered.length ? <p className="xblox-palette-empty">{t.xbloxNoMatchingBlocks}</p> : null}
      </div>
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(menu, document.body);
}
