import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Import, ChevronDown, ChevronRight, ChevronsDown, ChevronsUp } from "lucide-react";
import { popOverlayTrap, pushOverlayTrap } from "@pm/shared/ui/overlayTrap";
import type { CommandTreeSelection } from "@pm/shared/customCommands/commandTransfer";
import { pickLocalizedString, uiContentLocale } from "@pm/shared/customCommands/localizedStrings";
import type { CliCommandDocNode } from "@pm/shared/customCommands/types";
import { useT, formatT } from "@/i18n/I18nContext";
import { useDragContainerAutoScroll } from "./dragAutoScroll";
import { commandTreeLabel } from "./helpers";
import type { CustomCommandGroup, CustomCommandItem } from "./types";

export type { CommandTreeSelection };

export type CommandTreeAction =
  | "group"
  | "button"
  | "dropdown"
  | "separator"
  | "child"
  | "duplicate"
  | "remove"
  | "copy"
  | "export"
  | "import"
  | "reload"
  | "rename";

export type CommandTreeActions =
  | boolean
  | CommandTreeAction[]
  | Partial<Record<CommandTreeAction, boolean>>;

export type CommandTreeSelectable = "all" | "group" | "command";
export type CommandTreeDropZone = "before" | "onto" | "after";

export type CommandTreeExpansion = {
  groups: Record<string, boolean>;
  dropdowns: Record<string, boolean>;
};

export type ResolvedCommandSelection =
  | { kind: "group"; groupIndex: number; group: CustomCommandGroup }
  | { kind: "item"; groupIndex: number; itemIndex: number; group: CustomCommandGroup; item: CustomCommandItem }
  | { kind: "child"; groupIndex: number; itemIndex: number; childIndex: number; group: CustomCommandGroup; parent: CustomCommandItem; item: CustomCommandItem };

const ALL_TREE_ACTIONS: CommandTreeAction[] = [
  "group", "button", "dropdown", "separator", "child",
  "duplicate", "remove", "copy", "export", "import", "reload", "rename",
];

export function resolveCommandTreeActions(enableActions?: CommandTreeActions): Record<CommandTreeAction, boolean> {
  const resolved = Object.fromEntries(ALL_TREE_ACTIONS.map((key) => [key, false])) as Record<CommandTreeAction, boolean>;
  if (enableActions === true) {
    for (const key of ALL_TREE_ACTIONS) resolved[key] = true;
    return resolved;
  }
  if (Array.isArray(enableActions)) {
    for (const key of enableActions) resolved[key] = true;
    return resolved;
  }
  if (enableActions && typeof enableActions === "object") {
    for (const key of ALL_TREE_ACTIONS) {
      if (enableActions[key]) resolved[key] = true;
    }
  }
  return resolved;
}

export function commandTreeSelectionsEqual(a: CommandTreeSelection, b: CommandTreeSelection): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "group" && b.kind === "group") return a.groupIndex === b.groupIndex;
  if (a.kind === "item" && b.kind === "item") return a.groupIndex === b.groupIndex && a.itemIndex === b.itemIndex;
  if (a.kind === "child" && b.kind === "child") {
    return a.groupIndex === b.groupIndex && a.itemIndex === b.itemIndex && a.childIndex === b.childIndex;
  }
  if (a.kind === "cli" && b.kind === "cli") return a.id === b.id;
  return false;
}

export function resolveCommandSelection(
  groups: CustomCommandGroup[],
  selection: CommandTreeSelection,
): ResolvedCommandSelection | null {
  if (selection.kind === "cli") return null;
  const group = groups[selection.groupIndex] || groups[0];
  const groupIndex = groups[selection.groupIndex] ? selection.groupIndex : 0;
  if (!group) return null;
  if (selection.kind === "group") return { kind: "group", groupIndex, group };
  const item = group.items?.[selection.itemIndex];
  if (!item) return { kind: "group", groupIndex, group };
  if (selection.kind === "item") return { kind: "item", groupIndex, itemIndex: selection.itemIndex, group, item };
  const child = item.items?.[selection.childIndex];
  if (!child) return { kind: "item", groupIndex, itemIndex: selection.itemIndex, group, item };
  return {
    kind: "child",
    groupIndex,
    itemIndex: selection.itemIndex,
    childIndex: selection.childIndex,
    group,
    parent: item,
    item: child,
  };
}

export function findSelectionByCommandId(
  groups: CustomCommandGroup[],
  commandId: string,
): { selection: CommandTreeSelection; groupKey: string; dropdownKey?: string } | null {
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    const groupKey = group.id || String(groupIndex);
    for (let itemIndex = 0; itemIndex < (group.items || []).length; itemIndex += 1) {
      const item = group.items?.[itemIndex];
      if (!item) continue;
      if (item.id === commandId) {
        return { selection: { kind: "item", groupIndex, itemIndex }, groupKey };
      }
      for (let childIndex = 0; childIndex < (item.items || []).length; childIndex += 1) {
        const child = item.items?.[childIndex];
        if (child?.id === commandId) {
          return {
            selection: { kind: "child", groupIndex, itemIndex, childIndex },
            groupKey,
            dropdownKey: item.id || `${groupIndex}-${itemIndex}`,
          };
        }
      }
    }
  }
  return null;
}

function groupExpandKey(group: CustomCommandGroup, groupIndex: number) {
  return group.id || String(groupIndex);
}

function dropdownExpandKey(item: CustomCommandItem, groupIndex: number, itemIndex: number) {
  return item.id || `${groupIndex}-${itemIndex}`;
}

function selectionIdentity(selection: CommandTreeSelection): string {
  if (selection.kind === "group") return `group:${selection.groupIndex}`;
  if (selection.kind === "item") return `item:${selection.groupIndex}:${selection.itemIndex}`;
  if (selection.kind === "cli") return `cli:${selection.id}`;
  return `child:${selection.groupIndex}:${selection.itemIndex}:${selection.childIndex}`;
}

function buildTreePathExpansion(
  groups: CustomCommandGroup[],
  selection: CommandTreeSelection | null,
  revealCommandId?: string,
): { groups: Record<string, true>; dropdowns: Record<string, true> } {
  const out = { groups: {} as Record<string, true>, dropdowns: {} as Record<string, true> };
  if (selection && (selection.kind === "item" || selection.kind === "child")) {
    const selectedGroup = groups[selection.groupIndex];
    if (selectedGroup) {
      out.groups[groupExpandKey(selectedGroup, selection.groupIndex)] = true;
      const item = selectedGroup.items?.[selection.itemIndex];
      if (item?.type === "dropdown") {
        out.dropdowns[dropdownExpandKey(item, selection.groupIndex, selection.itemIndex)] = true;
      }
    }
  }
  const revealId = revealCommandId?.trim();
  if (revealId) {
    const target = findSelectionByCommandId(groups, revealId);
    if (target) {
      out.groups[target.groupKey] = true;
      if (target.dropdownKey) out.dropdowns[target.dropdownKey] = true;
    }
  }
  return out;
}

function scrollChildIntoContainer(container: HTMLElement, row: HTMLElement): boolean {
  if (container.clientHeight < 64) return false;
  const cRect = container.getBoundingClientRect();
  const rRect = row.getBoundingClientRect();
  const slack = 8;
  if (rRect.top >= cRect.top - slack && rRect.bottom <= cRect.bottom + slack)
    return true;
  let delta = 0;
  if (rRect.top < cRect.top) delta = rRect.top - cRect.top;
  else if (rRect.bottom > cRect.bottom) delta = rRect.bottom - cRect.bottom;
  if (delta === 0 || (delta < 0 && container.scrollTop <= 0))
    return true;
  container.scrollTop = Math.max(0, container.scrollTop + delta);
  return true;
}

function TreeChevron({ expanded }: { expanded: boolean }) {
  return expanded
    ? <ChevronDown className="pm-custom-tree-chevron" aria-hidden />
    : <ChevronRight className="pm-custom-tree-chevron" aria-hidden />;
}

type DropIndicator = { node: CommandTreeSelection; zone: CommandTreeDropZone } | null;

function dropIndicatorsEqual(a: DropIndicator, b: DropIndicator): boolean {
  if (a === b) return true;
  if (!a || !b) return !a && !b;
  return a.zone === b.zone && commandTreeSelectionsEqual(a.node, b.node);
}

function canSelectNode(selectable: CommandTreeSelectable, kind: CommandTreeSelection["kind"]): boolean {
  if (selectable === "all") return true;
  if (selectable === "group") return kind === "group";
  return kind === "item" || kind === "child" || kind === "cli";
}

export type CommandTreeProps = {
  groups: CustomCommandGroup[];
  selection: CommandTreeSelection;
  onSelect: (selection: CommandTreeSelection) => void;
  enableSearch?: boolean;
  enableDrag?: boolean;
  enableActions?: CommandTreeActions;
  selectable?: CommandTreeSelectable;
  busy?: boolean;
  transferNote?: string;
  contentLocale?: string;
  className?: string;
  /** Read-only built-in CLI command documentation tree (from
   *  `settingsCommandTreeGet`). Hidden until the tree search matches a node;
   *  clicking a hit selects `{ kind: "cli", id }` so the host panel can
   *  render its markdown. */
  cliTree?: CliCommandDocNode[];
  showHeader?: boolean;
  /** Expand and scroll to this command id when it appears in the tree. */
  revealCommandId?: string;
  /** Remembered expand/collapse map. Uncontrolled when omitted. */
  expansion?: CommandTreeExpansion;
  onExpansionChange?: (next: CommandTreeExpansion) => void;
  onAddGroup?: () => void;
  onAddItem?: (groupIndex: number, kind: "button" | "dropdown" | "separator") => void;
  onAddChild?: (groupIndex: number, itemIndex: number) => void;
  onRemoveGroup?: (groupIndex: number) => void;
  onRemoveItem?: (groupIndex: number, itemIndex: number) => void;
  onRemoveChild?: (groupIndex: number, itemIndex: number, childIndex: number) => void;
  onDuplicateItem?: (groupIndex: number, itemIndex: number) => void;
  onDuplicateChild?: (groupIndex: number, itemIndex: number, childIndex: number) => void;
  onRename?: (node: CommandTreeSelection, label: string) => void;
  onMove?: (src: CommandTreeSelection, dst: CommandTreeSelection, zone: CommandTreeDropZone) => void;
  onCopyNode?: (node: CommandTreeSelection) => void;
  onCopySelection?: () => void;
  onExportSelection?: () => void;
  onImport?: () => void;
  onReload?: () => void;
  /** Localized heading for the built-in CLI section. */
  cliSectionLabel?: string;
};

/** Read-only picker. Use `selectable="group"` to pick a ribbon group. */
export function CommandTreePicker({
  enableSearch = true,
  selectable = "group",
  ...props
}: Omit<CommandTreeProps, "enableActions" | "enableDrag"> & {
  enableSearch?: boolean;
  selectable?: CommandTreeSelectable;
}) {
  return (
    <CommandTree
      {...props}
      enableSearch={enableSearch}
      selectable={selectable}
      enableDrag={false}
      enableActions={false}
    />
  );
}

export function CommandTree({
  groups,
  selection,
  onSelect,
  enableSearch = false,
  enableDrag = false,
  enableActions,
  selectable = "all",
  busy = false,
  transferNote,
  contentLocale,
  className,
  showHeader = true,
  revealCommandId,
  expansion: expansionProp,
  onExpansionChange,
  onAddGroup,
  onAddItem,
  onAddChild,
  onRemoveGroup,
  onRemoveItem,
  onRemoveChild,
  onDuplicateItem,
  onDuplicateChild,
  onRename,
  onMove,
  onCopyNode,
  onCopySelection,
  onExportSelection,
  onImport,
  onReload,
  cliTree,
  cliSectionLabel,
}: CommandTreeProps) {
  const tr = useT();
  const locale = contentLocale || uiContentLocale();
  const actions = useMemo(() => resolveCommandTreeActions(enableActions), [enableActions]);
  const showToolbar = actions.group || actions.button || actions.dropdown || actions.separator
    || actions.copy || actions.export || actions.import || actions.reload;
  const selectedGroupIndex = groups[selection.groupIndex] ? selection.groupIndex : 0;

  const [internalExpansion, setInternalExpansion] = useState<CommandTreeExpansion>({
    groups: {},
    dropdowns: {},
  });
  const expansion = expansionProp ?? internalExpansion;
  const expandedGroups = expansion.groups;
  const expandedDropdowns = expansion.dropdowns;
  const commitExpansion = (next: CommandTreeExpansion) => {
    onExpansionChange?.(next);
    if (!expansionProp) setInternalExpansion(next);
  };
  const patchExpansion = (patch: Partial<CommandTreeExpansion>) => {
    commitExpansion({
      groups: patch.groups ?? expansion.groups,
      dropdowns: patch.dropdowns ?? expansion.dropdowns,
    });
  };
  const [treeQuery, setTreeQuery] = useState("");
  const treeSearchRef = useRef<HTMLInputElement>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator>(null);
  const [renaming, setRenaming] = useState<CommandTreeSelection | null>(null);
  const [isTreeDragging, setIsTreeDragging] = useState(false);
  const dragSrcRef = useRef<CommandTreeSelection | null>(null);
  const dragCancelledRef = useRef(false);
  const dropIndicatorPendingRef = useRef<DropIndicator>(null);
  const dropIndicatorRafRef = useRef(0);
  const treeScrollRef = useRef<HTMLDivElement>(null);
  const lastRevealCommandIdRef = useRef("");
  const lastEnsuredSelectionRef = useRef("");
  const appliedRevealIdRef = useRef("");
  const revealScrollDoneRef = useRef(false);
  const { edge: treeScrollEdge, updateFromClientY: updateTreeDragScroll, stop: stopTreeDragScroll } =
    useDragContainerAutoScroll(treeScrollRef, isTreeDragging);

  const clearTreeSearch = () => {
    setTreeQuery("");
    treeSearchRef.current?.blur();
  };

  useEffect(() => {
    let seen = false;
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      if (!seen) {
        seen = true;
        return;
      }
      clearTreeSearch();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  useEffect(() => {
    if (!revealCommandId?.trim()) return;
    clearTreeSearch();
  }, [revealCommandId]);

  function scheduleDropIndicator(next: DropIndicator) {
    if (dropIndicatorsEqual(dropIndicatorPendingRef.current, next)) return;
    dropIndicatorPendingRef.current = next;
    if (dropIndicatorRafRef.current) return;
    dropIndicatorRafRef.current = window.requestAnimationFrame(() => {
      dropIndicatorRafRef.current = 0;
      const pending = dropIndicatorPendingRef.current;
      setDropIndicator((current) => (dropIndicatorsEqual(current, pending) ? current : pending));
    });
  }

  function clearDropIndicator() {
    dropIndicatorPendingRef.current = null;
    if (dropIndicatorRafRef.current) {
      window.cancelAnimationFrame(dropIndicatorRafRef.current);
      dropIndicatorRafRef.current = 0;
    }
    setDropIndicator((current) => (current == null ? current : null));
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || !dragSrcRef.current) return;
      dragCancelledRef.current = true;
      clearDropIndicator();
      stopTreeDragScroll();
      setIsTreeDragging(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stopTreeDragScroll]);

  useEffect(() => {
    if (!isTreeDragging) return;
    pushOverlayTrap();
    return () => popOverlayTrap();
  }, [isTreeDragging]);

  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const expansionRef = useRef(expansion);
  expansionRef.current = expansion;
  const commitExpansionRef = useRef(commitExpansion);
  commitExpansionRef.current = commitExpansion;
  useEffect(() => {
    const selectionKey = selectionIdentity(selection);
    const revealId = revealCommandId?.trim() || "";
    const selectionChanged = selectionKey !== lastEnsuredSelectionRef.current;
    const revealChanged = revealId !== appliedRevealIdRef.current;
    const ensureSelection = selectionChanged && (selection.kind === "item" || selection.kind === "child");
    if (!ensureSelection && !revealChanged) return;
    lastEnsuredSelectionRef.current = selectionKey;
    if (revealChanged) appliedRevealIdRef.current = revealId;
    const path = buildTreePathExpansion(
      groupsRef.current,
      ensureSelection ? selection : null,
      revealChanged ? revealId : undefined,
    );
    if (!Object.keys(path.groups).length && !Object.keys(path.dropdowns).length) return;
    const current = expansionRef.current;
    let groupsChanged = false;
    let dropdownsChanged = false;
    const nextGroups = { ...current.groups };
    const nextDropdowns = { ...current.dropdowns };
    for (const key of Object.keys(path.groups)) {
      if (nextGroups[key] !== true) {
        nextGroups[key] = true;
        groupsChanged = true;
      }
    }
    for (const key of Object.keys(path.dropdowns)) {
      if (nextDropdowns[key] !== true) {
        nextDropdowns[key] = true;
        dropdownsChanged = true;
      }
    }
    if (!groupsChanged && !dropdownsChanged) return;
    commitExpansionRef.current({
      groups: groupsChanged ? nextGroups : current.groups,
      dropdowns: dropdownsChanged ? nextDropdowns : current.dropdowns,
    });
  }, [selection, revealCommandId]);

  useEffect(() => {
    const targetId = revealCommandId?.trim() || "";
    if (targetId !== lastRevealCommandIdRef.current) {
      lastRevealCommandIdRef.current = targetId;
      revealScrollDoneRef.current = false;
    }
    if (!targetId || revealScrollDoneRef.current) return;
    if (!findSelectionByCommandId(groups, targetId)) return;

    let cancelled = false;
    let attempts = 0;
    let lastHeight = 0;
    let stableFrames = 0;
    let frame = 0;
    const tryScroll = () => {
      if (cancelled || revealScrollDoneRef.current) return;
      const container = treeScrollRef.current;
      const height = container?.clientHeight ?? 0;
      if (height >= 64 && Math.abs(height - lastHeight) <= 1) stableFrames += 1;
      else stableFrames = 0;
      lastHeight = height;
      const row = container?.querySelector<HTMLElement>(
        `[data-command-id="${CSS.escape(targetId)}"]`,
      );
      if (container && row && stableFrames >= 2 && scrollChildIntoContainer(container, row)) {
        revealScrollDoneRef.current = true;
        return;
      }
      attempts += 1;
      if (attempts < 24) frame = window.requestAnimationFrame(tryScroll);
    };
    frame = window.requestAnimationFrame(tryScroll);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [revealCommandId, groups, expansion]);

  const normalizedTreeQuery = treeQuery.trim().toLocaleLowerCase();
  const textMatchesTreeQuery = (...values: Array<unknown>) =>
    !normalizedTreeQuery
    || values.some((value) => String(value ?? "").toLocaleLowerCase().includes(normalizedTreeQuery));
  const itemMatchesTreeQuery = (item: CustomCommandItem) => {
    const rec = item as Record<string, unknown>;
    const ext = item.externalCommand;
    return textMatchesTreeQuery(
      item.label,
      pickLocalizedString(rec, "label", locale, ""),
      item.id,
      item.description,
      pickLocalizedString(rec, "description", locale, ""),
      item.cliCommand,
      item.appCommand,
      item.ribbonCommand,
      item.url,
      item.path,
      ext?.command,
      ext?.shellLine,
      ext?.cwd,
      ext?.mode,
      ...(ext?.args || []),
    );
  };
  const cliNodeMatchesTreeQuery = (node: CliCommandDocNode): boolean =>
    !!normalizedTreeQuery && (
      textMatchesTreeQuery(node.id, node.label, node.description, node.usage, node.group)
      || (node.children?.some(cliNodeMatchesTreeQuery) ?? false)
    );
  const cliNodeHasMatch = (node: CliCommandDocNode): boolean => cliNodeMatchesTreeQuery(node);
  const isGroupExpanded = (group: CustomCommandGroup, groupIndex: number) =>
    expandedGroups[groupExpandKey(group, groupIndex)] === true;
  const toggleGroupExpanded = (group: CustomCommandGroup, groupIndex: number) => {
    const key = groupExpandKey(group, groupIndex);
    patchExpansion({ groups: { ...expandedGroups, [key]: !isGroupExpanded(group, groupIndex) } });
  };
  const isDropdownExpanded = (item: CustomCommandItem, groupIndex: number, itemIndex: number) => {
    const key = dropdownExpandKey(item, groupIndex, itemIndex);
    return expandedDropdowns[key] === true;
  };
  const toggleDropdownExpanded = (item: CustomCommandItem, groupIndex: number, itemIndex: number) => {
    const key = dropdownExpandKey(item, groupIndex, itemIndex);
    patchExpansion({ dropdowns: { ...expandedDropdowns, [key]: !isDropdownExpanded(item, groupIndex, itemIndex) } });
  };

  function expandAllTree() {
    const nextGroups: Record<string, boolean> = {};
    const nextDropdowns: Record<string, boolean> = {};
    groups.forEach((group, groupIndex) => {
      nextGroups[groupExpandKey(group, groupIndex)] = true;
      (group.items || []).forEach((item, itemIndex) => {
        if (item.type === "dropdown") {
          nextDropdowns[dropdownExpandKey(item, groupIndex, itemIndex)] = true;
        }
      });
    });
    const walkCli = (nodes: CliCommandDocNode[] | undefined) => {
      if (!nodes) return;
      for (const node of nodes) {
        if (node.children?.length) {
          nextGroups[cliExpandKey(node)] = true;
          walkCli(node.children);
        }
      }
    };
    walkCli(cliTree);
    commitExpansion({ groups: nextGroups, dropdowns: nextDropdowns });
  }

  function collapseAllTree() {
    commitExpansion({ groups: {}, dropdowns: {} });
  }

  function selectNode(node: CommandTreeSelection) {
    if (canSelectNode(selectable, node.kind)) onSelect(node);
  }

  function commitRename(node: CommandTreeSelection, value: string) {
    const label = value.trim();
    if (label) onRename?.(node, label);
    setRenaming(null);
  }

  function isRenaming(node: CommandTreeSelection) {
    return !!renaming && commandTreeSelectionsEqual(renaming, node);
  }

  function onDragStart(e: React.DragEvent<HTMLElement>, node: CommandTreeSelection) {
    if (!enableDrag) return;
    e.stopPropagation();
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("application/x-pm-command-node", JSON.stringify(node));
    dragCancelledRef.current = false;
    dragSrcRef.current = node;
    setIsTreeDragging(true);
  }

  function computeZone(e: React.DragEvent<HTMLElement>, allowOnto: boolean): CommandTreeDropZone {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const ratio = rect.height > 0 ? y / rect.height : 0.5;
    if (allowOnto) {
      if (ratio < 0.33) return "before";
      if (ratio > 0.67) return "after";
      return "onto";
    }
    return ratio < 0.5 ? "before" : "after";
  }

  function onTreeContainerDragOver(e: React.DragEvent<HTMLElement>) {
    if (!enableDrag) return;
    e.preventDefault();
    if (dragCancelledRef.current) return;
    updateTreeDragScroll(e.clientY);
  }

  function onRowDragOver(e: React.DragEvent<HTMLElement>, node: CommandTreeSelection, allowOnto: boolean) {
    if (!enableDrag) return;
    e.preventDefault();
    e.stopPropagation();
    if (dragCancelledRef.current) return;
    updateTreeDragScroll(e.clientY);
    scheduleDropIndicator({ node, zone: computeZone(e, allowOnto) });
  }

  function onRowDragLeave(e: React.DragEvent<HTMLElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) clearDropIndicator();
  }

  function onRowDrop(e: React.DragEvent<HTMLElement>, node: CommandTreeSelection, allowOnto: boolean) {
    if (!enableDrag) return;
    e.preventDefault();
    e.stopPropagation();
    clearDropIndicator();
    if (dragCancelledRef.current) return;
    const raw = e.dataTransfer.getData("application/x-pm-command-node");
    if (!raw) return;
    try {
      onMove?.(JSON.parse(raw) as CommandTreeSelection, node, computeZone(e, allowOnto));
    } catch {
      // Ignore malformed drag payloads.
    }
  }

  function onTreeDragEnd() {
    clearDropIndicator();
    stopTreeDragScroll();
    dragSrcRef.current = null;
    dragCancelledRef.current = false;
    setIsTreeDragging(false);
  }

  function onDropNode(e: React.DragEvent<HTMLElement>, node: CommandTreeSelection) {
    if (!enableDrag) return;
    e.preventDefault();
    e.stopPropagation();
    clearDropIndicator();
    if (dragCancelledRef.current) return;
    const raw = e.dataTransfer.getData("application/x-pm-command-node");
    if (!raw) return;
    try {
      onMove?.(JSON.parse(raw) as CommandTreeSelection, node, "onto");
    } catch {
      // Ignore malformed drag payloads.
    }
  }

  function dropIndicatorClass(node: CommandTreeSelection): string {
    if (!dropIndicator || !commandTreeSelectionsEqual(dropIndicator.node, node)) return "";
    return `drop-${dropIndicator.zone}`;
  }

  const dragProps = (node: CommandTreeSelection, allowOnto: boolean) => enableDrag ? {
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => onDragStart(e, node),
    onDragOver: (e: React.DragEvent<HTMLElement>) => onRowDragOver(e, node, allowOnto),
    onDragLeave: onRowDragLeave,
    onDrop: (e: React.DragEvent<HTMLElement>) => onRowDrop(e, node, allowOnto),
  } : {};

  const cliExpandKey = (node: CliCommandDocNode) => `cli:${node.id}`;
  const isCliExpanded = (node: CliCommandDocNode) =>
    normalizedTreeQuery ? true : expandedGroups[cliExpandKey(node)] === true;
  const toggleCliExpanded = (node: CliCommandDocNode) => {
    const key = cliExpandKey(node);
    patchExpansion({ groups: { ...expandedGroups, [key]: !isCliExpanded(node) } });
  };

  function renderCliNode(node: CliCommandDocNode, depth: number): React.ReactNode {
    if (!cliNodeHasMatch(node)) return null;
    const hasChildren = (node.children?.length ?? 0) > 0;
    const expanded = isCliExpanded(node);
    const cliNode: CommandTreeSelection = { kind: "cli", id: node.id };
    const active = selection.kind === "cli" && selection.id === node.id;
    return (
      <div key={node.id} className={`pm-custom-tree-group cli ${expanded ? "expanded" : "collapsed"}`} style={depth > 0 ? { marginLeft: depth * 12 } : undefined}>
        <button
          className={`pm-custom-tree-row item cli ${active ? "active" : ""} ${node.available === false ? "is-disabled" : ""}`}
          type="button"
          data-command-id={node.id || undefined}
          onClick={() => {
            selectNode(cliNode);
            if (hasChildren) toggleCliExpanded(node);
          }}
        >
          <span className="pm-custom-tree-label">
            {hasChildren ? <TreeChevron expanded={expanded} /> : <span className="pm-custom-tree-icon pm-custom-tree-icon--leaf" aria-hidden />}
            <span className="pm-custom-tree-text">{node.label || node.id}</span>
          </span>
          <span className="pm-custom-node-meta">
            {node.available === false && <small className="pm-custom-badge off">{tr.cmdBadgeOff}</small>}
            {hasChildren ? <small>{node.children!.length}</small> : null}
          </span>
        </button>
        {hasChildren && expanded
          ? node.children!.map((child) => renderCliNode(child, depth + 1))
          : null}
      </div>
    );
  }

  const visibleCliNodes = cliTree?.filter(cliNodeHasMatch) ?? [];

  return (
    <aside className={`pm-custom-tree ${className || ""}`.trim()} aria-label={tr.panelTreeAria}>
      {showHeader ? (
        <div className="pm-custom-tree-head">
          <strong>{tr.panelLblCommands}</strong>
          <div className="pm-custom-tree-head-meta">
            <div className="pm-custom-tree-head-actions">
              <button
                type="button"
                className="pm-custom-tree-head-btn"
                title={tr.panelTitleCollapseAll}
                aria-label={tr.panelTitleCollapseAll}
                onClick={collapseAllTree}
                disabled={!groups.length}
              >
                <ChevronsUp className="size-3.5" aria-hidden />
              </button>
              <button
                type="button"
                className="pm-custom-tree-head-btn"
                title={tr.panelTitleExpandAll}
                aria-label={tr.panelTitleExpandAll}
                onClick={expandAllTree}
                disabled={!groups.length}
              >
                <ChevronsDown className="size-3.5" aria-hidden />
              </button>
            </div>
            <span>{formatT(tr.panelLblGroupCount, groups.length)}</span>
          </div>
        </div>
      ) : null}
      {transferNote ? (
        <div className="pm-custom-tree-transfer-note" role="status">{transferNote}</div>
      ) : null}
      {enableSearch ? (
        <input
          ref={treeSearchRef}
          className="pm-custom-tree-search"
          type="search"
          value={treeQuery}
          onChange={(event) => setTreeQuery(event.currentTarget.value)}
          placeholder={tr.panelPhSearchCommands}
          aria-label={tr.panelSearchAria}
        />
      ) : null}
      <div
        ref={treeScrollRef}
        className="pm-custom-tree-scroll"
        onDragOver={onTreeContainerDragOver}
        onDragEnd={onTreeDragEnd}
      >
        {isTreeDragging && treeScrollEdge === "up" ? (
          <div className="pm-custom-tree-scroll-edge pm-custom-tree-scroll-edge--up" aria-hidden />
        ) : null}
        {isTreeDragging && treeScrollEdge === "down" ? (
          <div className="pm-custom-tree-scroll-edge pm-custom-tree-scroll-edge--down" aria-hidden />
        ) : null}
        {groups.map((group, groupIndex) => {
          const groupTreeLabel = pickLocalizedString(
            group as Record<string, unknown>,
            "label",
            locale,
            group.label || "",
          ) || tr.grpUncategorized;
          const groupDirectMatch = textMatchesTreeQuery(groupTreeLabel, group.label, group.id, group.tab);
          const visibleItems = (group.items || [])
            .map((item, itemIndex) => {
              const itemDirectMatch = itemMatchesTreeQuery(item);
              const matchingChildIndexes = new Set(
                (item.items || [])
                  .map((child, childIndex) => itemMatchesTreeQuery(child) ? childIndex : -1)
                  .filter((childIndex) => childIndex >= 0),
              );
              return { item, itemIndex, itemDirectMatch, matchingChildIndexes };
            })
            .filter(({ itemDirectMatch, matchingChildIndexes }) =>
              !normalizedTreeQuery || groupDirectMatch || itemDirectMatch || matchingChildIndexes.size > 0);
          if (normalizedTreeQuery && !groupDirectMatch && visibleItems.length === 0) return null;
          const expanded = normalizedTreeQuery ? true : isGroupExpanded(group, groupIndex);
          const groupNode: CommandTreeSelection = { kind: "group", groupIndex };
          return (
            <div
              key={group.id || groupIndex}
              className={`pm-custom-tree-group ${expanded ? "expanded" : "collapsed"}`}
              {...dragProps(groupNode, true)}
            >
              <button
                className={`pm-custom-tree-row group ${selection.kind === "group" && selection.groupIndex === groupIndex ? "active" : ""} ${dropIndicatorClass(groupNode)}`}
                type="button"
                onClick={() => {
                  selectNode(groupNode);
                  toggleGroupExpanded(group, groupIndex);
                }}
                onDoubleClick={(e) => {
                  if (!actions.rename || !onRename) return;
                  e.stopPropagation();
                  setRenaming(groupNode);
                }}
              >
                <span className="pm-custom-tree-label">
                  <TreeChevron expanded={expanded} />
                  <span className="pm-custom-tree-text">
                  {isRenaming(groupNode)
                    ? (
                      <input
                        className="pm-custom-inline-rename"
                        autoFocus
                        defaultValue={group.label || ""}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={(e) => commitRename(groupNode, e.currentTarget.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename(groupNode, e.currentTarget.value);
                          if (e.key === "Escape") setRenaming(null);
                        }}
                      />
                    )
                    : groupTreeLabel}
                  </span>
                </span>
                <span className="pm-custom-node-meta">
                  <small className="pm-custom-badge tab">
                    {group.showInAllTabs ? "all" : (group.tab ?? "home")}
                  </small>
                  <small>{(group.items || []).length}</small>
                  {actions.button || actions.remove || actions.copy ? (
                    <span className="pm-custom-node-actions">
                      {actions.button && onAddItem ? (
                        <span title={tr.panelTitleAddButton} onClick={(e) => { e.stopPropagation(); onAddItem(groupIndex, "button"); }}>＋</span>
                      ) : null}
                      {actions.copy && onCopyNode ? (
                        <span title={tr.panelTitleCopyJson} onClick={(e) => { e.stopPropagation(); onCopyNode(groupNode); }}><Copy className="size-3" aria-hidden /></span>
                      ) : null}
                      {actions.remove && onRemoveGroup ? (
                        <span title={tr.panelTitleRemoveGroup} onClick={(e) => { e.stopPropagation(); onRemoveGroup(groupIndex); }}>×</span>
                      ) : null}
                    </span>
                  ) : null}
                </span>
              </button>
              {expanded ? visibleItems.map(({ item, itemIndex, itemDirectMatch, matchingChildIndexes }) => {
                const itemNode: CommandTreeSelection = { kind: "item", groupIndex, itemIndex };
                const isDropdown = item.type === "dropdown";
                const dropdownExpanded = normalizedTreeQuery
                  ? true
                  : isDropdownExpanded(item, groupIndex, itemIndex);
                return (
                  <div
                    key={`${item.id || itemIndex}-${itemIndex}`}
                    {...dragProps(itemNode, isDropdown)}
                  >
                    <button
                      className={`pm-custom-tree-row item ${selection.kind === "item" && selection.groupIndex === groupIndex && selection.itemIndex === itemIndex ? "active" : ""} ${dropIndicatorClass(itemNode)} ${item.visible === false ? "is-hidden" : ""} ${item.enabled === false ? "is-disabled" : ""}`}
                      type="button"
                      data-command-id={item.id || undefined}
                      onClick={() => {
                        selectNode(itemNode);
                        if (isDropdown) toggleDropdownExpanded(item, groupIndex, itemIndex);
                      }}
                      onDoubleClick={(e) => {
                        if (!actions.rename || !onRename) return;
                        e.stopPropagation();
                        setRenaming(itemNode);
                      }}
                    >
                      <span className="pm-custom-tree-label">
                        {isDropdown ? (
                          <TreeChevron expanded={dropdownExpanded} />
                        ) : item.type === "separator" ? (
                          <span className="pm-custom-tree-icon pm-custom-tree-icon--separator" aria-hidden>─</span>
                        ) : (
                          <span className="pm-custom-tree-icon pm-custom-tree-icon--leaf" aria-hidden />
                        )}
                        <span className="pm-custom-tree-text">
                        {isRenaming(itemNode)
                          ? (
                            <input
                              className="pm-custom-inline-rename"
                              autoFocus
                              defaultValue={item.label || ""}
                              onClick={(e) => e.stopPropagation()}
                              onBlur={(e) => commitRename(itemNode, e.currentTarget.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitRename(itemNode, e.currentTarget.value);
                                if (e.key === "Escape") setRenaming(null);
                              }}
                            />
                          )
                          : commandTreeLabel(item, `${tr.cmdLblItemPrefix} ${itemIndex + 1}`, locale)}
                        </span>
                      </span>
                      <span className="pm-custom-node-meta">
                        {item.visible === false && <small className="pm-custom-badge hidden">{tr.cmdBadgeHidden}</small>}
                        {item.enabled === false && <small className="pm-custom-badge off">{tr.cmdBadgeOff}</small>}
                        {actions.child || actions.copy || actions.duplicate || actions.remove ? (
                          <span className="pm-custom-node-actions">
                            {isDropdown && actions.child && onAddChild ? (
                              <span title={tr.panelTitleAddChild} onClick={(e) => { e.stopPropagation(); onAddChild(groupIndex, itemIndex); }}>＋</span>
                            ) : null}
                            {actions.copy && onCopyNode ? (
                              <span title={tr.panelTitleCopyJson} onClick={(e) => { e.stopPropagation(); onCopyNode(itemNode); }}><Copy className="size-3" aria-hidden /></span>
                            ) : null}
                            {actions.duplicate && onDuplicateItem ? (
                              <span title={tr.cmdTitleDuplicate} onClick={(e) => { e.stopPropagation(); onDuplicateItem(groupIndex, itemIndex); }}>⧉</span>
                            ) : null}
                            {actions.remove && onRemoveItem ? (
                              <span title={tr.panelTitleRemove} onClick={(e) => { e.stopPropagation(); onRemoveItem(groupIndex, itemIndex); }}>×</span>
                            ) : null}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    {item.type === "dropdown" && dropdownExpanded && (
                      <>
                        {(item.items || []).map((child, childIndex) => {
                          if (
                            normalizedTreeQuery
                            && !groupDirectMatch
                            && !itemDirectMatch
                            && !matchingChildIndexes.has(childIndex)
                          ) return null;
                          const childNode: CommandTreeSelection = { kind: "child", groupIndex, itemIndex, childIndex };
                          return (
                            <button
                              key={`${child.id || childIndex}-${childIndex}`}
                              className={`pm-custom-tree-row child ${selection.kind === "child" && selection.groupIndex === groupIndex && selection.itemIndex === itemIndex && selection.childIndex === childIndex ? "active" : ""} ${dropIndicatorClass(childNode)} ${child.visible === false ? "is-hidden" : ""} ${child.enabled === false ? "is-disabled" : ""}`}
                              type="button"
                              data-command-id={child.id || undefined}
                              {...dragProps(childNode, false)}
                              onClick={() => selectNode(childNode)}
                              onDoubleClick={(e) => {
                                if (!actions.rename || !onRename) return;
                                e.stopPropagation();
                                setRenaming(childNode);
                              }}
                            >
                              <span className="pm-custom-tree-label">
                                <span className="pm-custom-tree-icon pm-custom-tree-icon--leaf" aria-hidden />
                                <span className="pm-custom-tree-text">
                                {isRenaming(childNode)
                                  ? (
                                    <input
                                      className="pm-custom-inline-rename"
                                      autoFocus
                                      defaultValue={child.label || ""}
                                      onClick={(e) => e.stopPropagation()}
                                      onBlur={(e) => commitRename(childNode, e.currentTarget.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") commitRename(childNode, e.currentTarget.value);
                                        if (e.key === "Escape") setRenaming(null);
                                      }}
                                    />
                                  )
                                  : commandTreeLabel(child, `${tr.cmdLblChildPrefix} ${childIndex + 1}`, locale)}
                                </span>
                              </span>
                              <span className="pm-custom-node-meta">
                                {child.visible === false && <small className="pm-custom-badge hidden">{tr.cmdBadgeHidden}</small>}
                                {child.enabled === false && <small className="pm-custom-badge off">{tr.cmdBadgeOff}</small>}
                                {actions.copy || actions.duplicate || actions.remove ? (
                                  <span className="pm-custom-node-actions">
                                    {actions.copy && onCopyNode ? (
                                      <span title={tr.panelTitleCopyJson} onClick={(e) => { e.stopPropagation(); onCopyNode(childNode); }}><Copy className="size-3" aria-hidden /></span>
                                    ) : null}
                                    {actions.duplicate && onDuplicateChild ? (
                                      <span title={tr.cmdTitleDuplicate} onClick={(e) => { e.stopPropagation(); onDuplicateChild(groupIndex, itemIndex, childIndex); }}>⧉</span>
                                    ) : null}
                                    {actions.remove && onRemoveChild ? (
                                      <span title={tr.panelTitleRemove} onClick={(e) => { e.stopPropagation(); onRemoveChild(groupIndex, itemIndex, childIndex); }}>×</span>
                                    ) : null}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          );
                        })}
                        {enableDrag ? (
                          <div
                            className="pm-custom-tree-drop-zone"
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              updateTreeDragScroll(e.clientY);
                              e.currentTarget.classList.add("drag-over");
                            }}
                            onDragLeave={(e) => { e.currentTarget.classList.remove("drag-over"); }}
                            onDrop={(e) => {
                              e.currentTarget.classList.remove("drag-over");
                              onDropNode(e, { kind: "child", groupIndex, itemIndex, childIndex: (item.items || []).length });
                            }}
                          />
                        ) : null}
                      </>
                    )}
                  </div>
                );
              }) : null}
            </div>
          );
        })}
        {visibleCliNodes.length > 0 ? (
          <div className="pm-custom-tree-cli-section" aria-label={cliSectionLabel || tr.panelLblCommands}>
            <div className="pm-custom-tree-cli-section-head">{cliSectionLabel || tr.panelLblCommands}</div>
            {visibleCliNodes.map((node) => renderCliNode(node, 0))}
          </div>
        ) : null}
      </div>
      {showToolbar ? (
        <div className="pm-custom-tree-toolbar" aria-label={tr.panelTreeActionsAria}>
          {actions.group && onAddGroup ? (
            <button type="button" title={tr.panelTitleAddGroup} onClick={onAddGroup}>＋</button>
          ) : null}
          {actions.button && onAddItem ? (
            <button type="button" title={tr.panelTitleAddButton} onClick={() => onAddItem(selectedGroupIndex, "button")} disabled={!groups[selectedGroupIndex]}>●</button>
          ) : null}
          {actions.dropdown && onAddItem ? (
            <button type="button" title={tr.panelTitleAddDropdown} onClick={() => onAddItem(selectedGroupIndex, "dropdown")} disabled={!groups[selectedGroupIndex]}>▾</button>
          ) : null}
          {actions.separator && onAddItem ? (
            <button type="button" title={tr.panelTitleAddSeparator} onClick={() => onAddItem(selectedGroupIndex, "separator")} disabled={!groups[selectedGroupIndex]}>│</button>
          ) : null}
          {actions.copy && onCopySelection ? (
            <button type="button" title={tr.panelTitleCopyJson} onClick={onCopySelection} disabled={!groups.length}><Copy className="size-3.5" aria-hidden /></button>
          ) : null}
          {actions.export && onExportSelection ? (
            <button type="button" title={tr.panelTitleExportJson} onClick={onExportSelection} disabled={!groups.length}><Download className="size-3.5" aria-hidden /></button>
          ) : null}
          {actions.import && onImport ? (
            <button type="button" title={tr.panelTitleImportJson} onClick={onImport}><Import className="size-3.5" aria-hidden /></button>
          ) : null}
          {actions.reload && onReload ? (
            <button type="button" title={tr.panelTitleReload} onClick={onReload} disabled={busy}>↻</button>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
