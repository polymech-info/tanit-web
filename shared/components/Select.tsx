import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { popOverlayTrap, pushOverlayTrap } from "../ui/overlayTrap";

const NONE = "__pm_select_none__";
const SEARCHABLE_MIN_OPTIONS = 12;

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
  /** Extra text included in typeahead matching. Not shown in the row. */
  keywords?: string;
};

export type SelectSize = "default" | "sm";

type SelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  contentClassName?: string;
  size?: SelectSize;
  /** Filter box in the dropdown. Defaults on when there are 12+ options. */
  searchable?: boolean;
  /** A typed query that is not already an option can be committed. Implies typeahead. */
  creatable?: boolean;
  searchPlaceholder?: string;
  emptyLabel?: string;
  /** Ungrouped lists, and items inside a group. Default keeps the given order. */
  order?: "given" | "alpha";
  id?: string;
  title?: string;
};

const selectTriggerBase = [
  "flex min-w-0 cursor-pointer items-center justify-between overflow-hidden rounded-md border border-input bg-background text-foreground ring-offset-background outline-none transition-colors",
  "hover:bg-accent hover:text-accent-foreground  focus-visible:ring-offset-2",
  "disabled:cursor-not-allowed disabled:opacity-50",
  "[&>span:first-child]:min-w-0 [&>span:first-child]:flex-1 [&>span:first-child]:truncate [&>span:first-child]:text-left [&>span:first-child]:whitespace-nowrap",
].join(" ");

const selectTriggerSize: Record<SelectSize, string> = {
  default: "h-9 w-full max-w-full gap-2 px-3 text-sm",
  sm: "h-7 w-auto max-w-full gap-1 px-2 text-xs",
};

const contentClassName = [
  "pm-radix-select-content",
  "z-[9999] max-h-80 min-w-[var(--radix-select-trigger-width)] max-w-[min(420px,calc(100vw_-_32px))] overflow-hidden rounded-md border border-input bg-popover text-popover-foreground shadow-md",
].join(" ");

const comboboxContentClassName = [
  "pm-radix-select-content",
  "z-[9999] overflow-hidden rounded-md border border-input bg-popover text-popover-foreground shadow-md",
].join(" ");

const selectItemBase = [
  "relative flex min-w-0 max-w-full w-full cursor-pointer select-none items-center overflow-hidden rounded-sm outline-none",
  "data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
].join(" ");

const selectItemSize: Record<SelectSize, string> = {
  default: "min-h-8 py-1.5 pl-7 pr-2 text-sm",
  sm: "min-h-7 py-1 pl-6 pr-1.5 text-xs",
};

const selectViewportSize: Record<SelectSize, string> = {
  default: "p-0.5",
  sm: "p-0.5",
};

function selectTriggerClass(size: SelectSize, className?: string) {
  return [selectTriggerBase, selectTriggerSize[size], className].filter(Boolean).join(" ");
}

function selectItemClass(size: SelectSize) {
  return [selectItemBase, selectItemSize[size]].join(" ");
}

function selectChevronClass(size: SelectSize) {
  return size === "sm" ? "h-2.5 w-2.5 shrink-0 opacity-70" : "h-3 w-3 shrink-0 opacity-70";
}

const groupLabelClassName = "px-2 py-1.5 text-xs font-medium text-muted-foreground";

const searchInputClassName = [
  "h-8 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none",
  "placeholder:text-muted-foreground ",
].join(" ");

function optionMatches(option: SelectOption, query: string) {
  if (!query) return true;
  const q = query.toLocaleLowerCase();
  return [option.label, option.value, option.group, option.keywords]
    .some((part) => part && part.toLocaleLowerCase().includes(q));
}

function compareOptionLabel(a: SelectOption, b: SelectOption) {
  const byLabel = a.label.trim().localeCompare(b.label.trim(), undefined, { sensitivity: "base" });
  if (byLabel) return byLabel;
  return a.value.localeCompare(b.value, undefined, { sensitivity: "base" });
}

function listedItems(options: SelectOption[]) {
  return options.filter((option) => option.value !== "" && !option.disabled);
}

function groupedItems(items: SelectOption[], alpha: boolean): { group: string; items: SelectOption[] }[] {
  const hasGroups = items.some((option) => option.group);
  if (!hasGroups) {
    const list = alpha ? [...items].sort(compareOptionLabel) : items;
    return [{ group: "", items: list }];
  }
  const order: string[] = [];
  const grouped = new Map<string, SelectOption[]>();
  for (const option of items) {
    const group = option.group || "";
    if (!grouped.has(group)) {
      grouped.set(group, []);
      order.push(group);
    }
    grouped.get(group)!.push(option);
  }
  if (alpha) {
    for (const list of grouped.values())
      list.sort(compareOptionLabel);
  }
  return order.map((group) => ({ group, items: grouped.get(group)! }));
}

function renderRadixItem(option: SelectOption, size: SelectSize, value = option.value) {
  const checkClass = size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3";
  return (
    <SelectPrimitive.Item key={option.value || value} value={value} disabled={option.disabled} className={selectItemClass(size)}>
      <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className={checkClass} strokeWidth={3} />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>
        <span className="block min-w-0 truncate whitespace-nowrap">{option.label}</span>
      </SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

function renderRadixItems(items: SelectOption[], alpha: boolean, size: SelectSize) {
  return groupedItems(items, alpha).map(({ group, items: groupItems }) => (
    group ? (
      <SelectPrimitive.Group key={group}>
        <SelectPrimitive.Label className={groupLabelClassName}>{group}</SelectPrimitive.Label>
        {groupItems.map((option) => renderRadixItem(option, size))}
      </SelectPrimitive.Group>
    ) : (
      <div key="__ungrouped">{groupItems.map((option) => renderRadixItem(option, size))}</div>
    )
  ));
}

function OptionRow({
  option,
  selected,
  highlighted,
  onPick,
  onHighlight,
  itemClass,
  checkClass,
}: {
  option: SelectOption;
  selected: boolean;
  highlighted: boolean;
  onPick: (value: string) => void;
  onHighlight: () => void;
  itemClass: string;
  checkClass: string;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-highlighted={highlighted ? "true" : undefined}
      className={itemClass}
      onMouseEnter={onHighlight}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onPick(option.value)}
    >
      <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
        {selected ? <Check className={checkClass} strokeWidth={3} /> : null}
      </span>
      <span className="block min-w-0 truncate whitespace-nowrap text-left">{option.label}</span>
    </button>
  );
}

function SearchableSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className,
  contentClassName: customContentClassName,
  searchPlaceholder,
  emptyLabel,
  order,
  creatable,
  id,
  title,
  size = "default",
}: Omit<SelectProps, "searchable"> & { searchPlaceholder: string; emptyLabel: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuBox, setMenuBox] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const focusSearch = () => {
    const node = searchRef.current;
    if (!node) return;
    node.focus();
  };

  const setSearchNode = useCallback((node: HTMLInputElement | null) => {
    searchRef.current = node;
    if (node) node.focus();
  }, []);

  const placeMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const gap = 4;
    const margin = 8;
    const preferred = 320;
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - gap - margin);
    const spaceAbove = Math.max(0, rect.top - gap - margin);
    const openUp = spaceBelow < Math.min(preferred, 220) && spaceAbove > spaceBelow;
    const maxHeight = Math.min(preferred, openUp ? spaceAbove : spaceBelow);
    const width = Math.min(Math.max(rect.width, 180), window.innerWidth - margin * 2);
    let left = rect.left;
    if (left + width > window.innerWidth - margin)
      left = Math.max(margin, window.innerWidth - margin - width);
    setMenuBox(openUp
      ? { bottom: window.innerHeight - rect.top + gap, left, width, maxHeight }
      : { top: rect.bottom + gap, left, width, maxHeight });
  };

  const toggleOpen = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      setQuery("");
      setMenuBox(null);
      triggerRef.current?.focus();
      return;
    }
    placeMenu();
    setOpen(true);
  };

  const noneOption = options.find((option) => option.value === "");
  const items = listedItems(options);
  const effectivePlaceholder = noneOption?.label ?? placeholder ?? "Select...";
  const selected = options.find((option) => option.value === value);
  const alpha = order === "alpha";
  const queryText = query.trim();
  const visibleNone = noneOption && !noneOption.disabled && optionMatches(noneOption, query) ? noneOption : null;
  const visibleItems = queryText ? items.filter((option) => optionMatches(option, query)) : items;
  const groups = groupedItems(visibleItems, alpha);
  const customOption: SelectOption | null = creatable && queryText && !options.some((option) => option.value === queryText)
    ? { value: queryText, label: queryText }
    : null;
  const flat: SelectOption[] = [
    ...(visibleNone ? [visibleNone] : []),
    ...groups.flatMap((group) => group.items),
    ...(customOption ? [customOption] : []),
  ];
  const hasVisible = flat.length > 0;
  const highlightIndex = Math.min(highlight, Math.max(0, flat.length - 1));
  const itemClass = selectItemClass(size);
  const checkClass = size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3";

  const close = () => {
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  };

  const pick = (next: string) => {
    onChange(next);
    close();
  };

  useLayoutEffect(() => {
    if (!open) {
      setMenuBox(null);
      return;
    }
    placeMenu();
    focusSearch();
    const frame = window.requestAnimationFrame(focusSearch);
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open]);

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector("[data-highlighted='true']")?.scrollIntoView({ block: "nearest" });
  }, [open, highlightIndex, query]);

  useEffect(() => {
    if (!open) return;
    pushOverlayTrap();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setOpen(false);
      setQuery("");
      setMenuBox(null);
      triggerRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      popOverlayTrap();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
        return;
      setOpen(false);
      setQuery("");
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!flat.length) return;
      setHighlight((current) => Math.min(current + 1, flat.length - 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!flat.length) return;
      setHighlight((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const option = flat[highlightIndex];
      if (option) pick(option.value);
    }
  };

  let optionIndex = -1;
  const menu: ReactNode = open && menuBox && typeof document !== "undefined"
    ? createPortal(
      <div
        ref={menuRef}
        className={[comboboxContentClassName, customContentClassName].filter(Boolean).join(" ")}
        style={{
          position: "fixed",
          top: menuBox.top,
          bottom: menuBox.bottom,
          left: menuBox.left,
          width: Math.min(menuBox.width, Math.min(420, window.innerWidth - 32)),
          maxHeight: menuBox.maxHeight,
          zIndex: 9999,
          display: "flex",
          flexDirection: "column",
        }}
        role="listbox"
        data-state="open"
      >
        <div className="shrink-0 bg-popover p-1.5">
          <input
            ref={setSearchNode}
            className={searchInputClassName}
            type="text"
            value={query}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            autoComplete="off"
            autoFocus
            spellCheck={false}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={onSearchKeyDown}
          />
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto ${selectViewportSize[size]} text-sm`}>
          {hasVisible ? (
            <>
              {visibleNone ? (() => {
                optionIndex += 1;
                const index = optionIndex;
                return (
                  <OptionRow
                    key="__none"
                    option={visibleNone}
                    selected={value === ""}
                    highlighted={index === highlightIndex}
                    onPick={pick}
                    onHighlight={() => setHighlight(index)}
                    itemClass={itemClass}
                    checkClass={checkClass}
                  />
                );
              })() : null}
              {groups.map(({ group, items: groupItems }) => (
                <div key={group || "__ungrouped"}>
                  {group ? <div className={groupLabelClassName}>{group}</div> : null}
                  {groupItems.map((option) => {
                    optionIndex += 1;
                    const index = optionIndex;
                    return (
                      <OptionRow
                        key={option.value}
                        option={option}
                        selected={option.value === value}
                        highlighted={index === highlightIndex}
                        onPick={pick}
                        onHighlight={() => setHighlight(index)}
                        itemClass={itemClass}
                        checkClass={checkClass}
                      />
                    );
                  })}
                </div>
              ))}
              {customOption ? (() => {
                optionIndex += 1;
                const index = optionIndex;
                return (
                  <OptionRow
                    key="__custom"
                    option={customOption}
                    selected={customOption.value === value}
                    highlighted={index === highlightIndex}
                    onPick={pick}
                    onHighlight={() => setHighlight(index)}
                    itemClass={itemClass}
                    checkClass={checkClass}
                  />
                );
              })() : null}
            </>
          ) : (
            <div className="px-2 py-3 text-center text-sm text-muted-foreground">{emptyLabel}</div>
          )}
        </div>
      </div>,
      document.body,
    )
    : null;

  return (
    <div className="min-w-0 w-full flex-1">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        title={title}
        className={selectTriggerClass(size, className)}
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          toggleOpen();
        }}
        onClick={(event) => {
          if (event.detail !== 0) return;
          toggleOpen();
        }}
      >
        <span className={`min-w-0 flex-1 truncate text-left whitespace-nowrap${selected?.label ? "" : " text-muted-foreground"}`}>
          {selected?.label || value || effectivePlaceholder}
        </span>
        <ChevronDown className={selectChevronClass(size)} strokeWidth={2.5} />
      </button>
      {menu}
    </div>
  );
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className,
  contentClassName: customContentClassName,
  searchable,
  creatable,
  searchPlaceholder = "Search…",
  emptyLabel = "No matches",
  order = "given",
  size = "default",
  id,
  title,
}: SelectProps) {
  const items = listedItems(options);
  const noneOption = options.find((option) => option.value === "");
  const listedCount = items.length + (noneOption && !noneOption.disabled ? 1 : 0);
  const showSearch = creatable || (searchable ?? listedCount >= SEARCHABLE_MIN_OPTIONS);

  if (showSearch) {
    return (
      <SearchableSelect
        value={value}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
        contentClassName={customContentClassName}
        searchPlaceholder={searchPlaceholder}
        emptyLabel={emptyLabel}
        order={order}
        creatable={creatable}
        id={id}
        title={title}
        size={size}
      />
    );
  }

  const toRadix = (v: string) => (v === "" ? NONE : v);
  const fromRadix = (v: string) => (v === NONE ? "" : v);
  const effectivePlaceholder = noneOption?.label ?? placeholder ?? "Select...";
  const selected = options.find((option) => option.value === value);
  const alpha = order === "alpha";

  return (
    <SelectPrimitive.Root
      value={toRadix(value)}
      onValueChange={(v: string) => onChange(fromRadix(v))}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger id={id} title={title} className={selectTriggerClass(size, className)}>
        <SelectPrimitive.Value placeholder={effectivePlaceholder} className="min-w-0 flex-1 truncate text-left whitespace-nowrap">
          {selected?.label || undefined}
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className={selectChevronClass(size)} strokeWidth={2.5} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          className={[contentClassName, customContentClassName].filter(Boolean).join(" ")}
          position="popper"
          sideOffset={4}
          avoidCollisions
        >
          <SelectPrimitive.ScrollUpButton className="flex cursor-default items-center justify-center py-1 text-muted-foreground">
            <ChevronUp className="h-3 w-3" strokeWidth={2.5} />
          </SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className={selectViewportSize[size]}>
            {noneOption && !noneOption.disabled ? renderRadixItem(noneOption, size, NONE) : null}
            {renderRadixItems(items, alpha, size)}
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="flex cursor-default items-center justify-center py-1 text-muted-foreground">
            <ChevronDown className="h-3 w-3" strokeWidth={2.5} />
          </SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
