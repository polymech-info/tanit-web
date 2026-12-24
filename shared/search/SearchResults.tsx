import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { ArrowDownAZ, Clock3, FolderOpen, ListFilter, Tags } from "lucide-react";

import { SearchExtraItemRow } from "./SearchExtraItemRow";
import { SearchResultItem } from "./SearchResultItem";
import type { SearchExtraItem } from "./searchExtraItems";
import { collectDisplayRoots, relativeToBestRoot } from "./searchPathDisplay";
import type { ViewerTextLocate, ViewerTextRange } from "../viewer/locate";

export type SearchResultPreset = "standard" | "minimal";

function nearestScrollport(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const overflowY = getComputedStyle(node).overflowY;
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") return node;
    node = node.parentElement;
  }
  return null;
}

/** Keyboard nav: keep the selected row clear of sticky group labels (e.g. This Directory). */
function scrollSelectedRowIntoView(selected: HTMLElement, selectedIndex: number) {
  const port = nearestScrollport(selected);
  if (!port) {
    selected.scrollIntoView({ block: "nearest" });
    return;
  }

  if (selectedIndex === 0) {
    port.scrollTop = 0;
    return;
  }

  const portRect = port.getBoundingClientRect();
  const sel = selected.getBoundingClientRect();
  const group = selected.closest<HTMLElement>(".pm-search-result-group");
  const label = group?.querySelector<HTMLElement>(".pm-search-result-group-label");

  // Row is above the viewport — bring its section header to the top so a later
  // sticky label (This Directory) releases instead of covering Files items.
  if (sel.top < portRect.top) {
    const anchor = label ?? selected;
    port.scrollTop += anchor.getBoundingClientRect().top - portRect.top;
    return;
  }

  let occludedTop = portRect.top;
  for (const stuck of port.querySelectorAll<HTMLElement>(".pm-search-result-group-label")) {
    const r = stuck.getBoundingClientRect();
    if (r.height > 0 && r.top <= portRect.top + 2 && r.bottom > portRect.top + 2) {
      occludedTop = Math.max(occludedTop, r.bottom);
    }
  }
  if (label) occludedTop = Math.max(occludedTop, portRect.top + label.offsetHeight);

  if (sel.top < occludedTop) {
    port.scrollTop -= occludedTop - sel.top;
    return;
  }
  if (sel.bottom > portRect.bottom) {
    port.scrollTop += sel.bottom - portRect.bottom;
  }
}

export type SearchScopeGroup = {
  id: string;
  label: string;
  extraItems?: SearchExtraItem[];
  hitIndices: number[];
  /** Nested typeahead sections (e.g. Recent → Files / Outputs). */
  subgroups?: SearchScopeGroup[];
};

export type SearchHit = {
  path?: string;
  title?: string;
  snippet?: string;
  source?: string;
  kind?: string;
  score?: number;
  line?: number;
  column?: number;
  range?: ViewerTextRange;
  ranges?: ViewerTextRange[];
  locate?: ViewerTextLocate;
  contentType?: string;
  mtimeMs?: number;
  metadata?: Record<string, unknown>;
  /** Scope id injected by C++ on_hit for chat-typeahead searches. */
  scope_id?: string;
};

type SearchResultsProps = {
  hits: SearchHit[];
  extraItems?: SearchExtraItem[];
  selectedIndex: number;
  running?: boolean;
  taskId?: string;
  statusText?: string;
  basePath?: string;
  /** cwd + bookmark roots for relative path labels (longest match wins). */
  pathRoots?: string[];
  sort?: string;
  groupBy?: "folder" | "source";
  /** When set, renders hits/extras under fixed scope labels (e.g. This Directory / Bookmark …). */
  scopeGroups?: SearchScopeGroup[];
  totalAvailable?: number;
  onLoadMore?: () => void;
  onSelectIndex: (index: number) => void;
  onActivateHit?: (hit: SearchHit, index: number) => void;
  onActivateExtraItem?: (item: SearchExtraItem, index: number) => void;
  onOpenInExplorer?: (path: string) => void;
  onOpenFolder?: (path: string) => void;
  onReferenceInChat?: (path: string) => void;
  onSortChange?: (sort: string) => void;
  onGroupByChange?: (groupBy: "folder" | "source") => void;
  onLoadThumbnail?: (path: string) => Promise<string | null>;
  /** Flat row index activation (scope-group typeahead). */
  onActivateRow?: (rowIndex: number) => void;
  ui?: {
    showToolbar?: boolean;
    showGrouping?: boolean;
    showSorting?: boolean;
    showTotals?: boolean;
    typeahead?: boolean;
    resultPreset?: SearchResultPreset;
  };
};

function normalizePath(path?: string): string {
  return String(path || "").replace(/\//g, "\\").replace(/\\+$/, "");
}

function parentPath(path?: string): string {
  const value = normalizePath(path);
  const idx = value.lastIndexOf("\\");
  return idx > 0 ? value.slice(0, idx) : "";
}

function displayPath(path: string, basePath?: string, pathRoots?: string[]): string {
  const value = normalizePath(path);
  if (!value) return "";
  const roots = collectDisplayRoots([...(pathRoots ?? []), basePath]);
  if (!roots.length) return value;
  return relativeToBestRoot(value, roots);
}

function groupLabel(hit: SearchHit, groupBy: "folder" | "source", basePath?: string, pathRoots?: string[]): string {
  if (groupBy === "source") return hit.source || hit.contentType || "unknown source";
  return displayPath(parentPath(hit.path), basePath, pathRoots) || ".";
}

function groupedHits(hits: SearchHit[], groupBy: "folder" | "source", basePath?: string, pathRoots?: string[]) {
  const groups: Array<{ label: string; rows: Array<{ hit: SearchHit; index: number }> }> = [];
  const byLabel = new Map<string, { label: string; rows: Array<{ hit: SearchHit; index: number }> }>();
  hits.forEach((hit, index) => {
    const label = groupLabel(hit, groupBy, basePath, pathRoots);
    let group = byLabel.get(label);
    if (!group) {
      group = { label, rows: [] };
      byLabel.set(label, group);
      groups.push(group);
    }
    group.rows.push({ hit, index });
  });
  return groups;
}

export function SearchResults(props: SearchResultsProps) {
  const {
    hits,
    extraItems = [],
    selectedIndex,
    running = false,
    taskId,
    statusText,
    basePath,
    pathRoots,
    sort,
    groupBy = "folder",
    scopeGroups,
    totalAvailable,
    onSelectIndex,
    onActivateHit,
    onActivateExtraItem,
    onOpenInExplorer,
    onOpenFolder,
    onReferenceInChat,
    onSortChange,
    onGroupByChange,
    onLoadThumbnail,
    onLoadMore,
    onActivateRow,
    ui,
  } = props;
  const showToolbar = ui?.showToolbar ?? true;
  const showGrouping = ui?.showGrouping ?? true;
  const showSorting = ui?.showSorting ?? true;
  const showTotals = ui?.showTotals ?? true;
  const showHeader = showToolbar || showTotals;
  const typeahead = ui?.typeahead ?? false;
  const resultPreset = ui?.resultPreset ?? "standard";
  const useFlatList = resultPreset === "minimal" || (!showGrouping && !scopeGroups?.length);
  const useScopeGroups = Boolean(scopeGroups?.length);
  const extraCount = extraItems.length;
  const scopedRowCount = useScopeGroups
    ? (scopeGroups ?? []).reduce((n, g) => {
        const walk = (group: SearchScopeGroup): number =>
          (group.extraItems?.filter((i) => !i.virtual).length ?? 0)
          + group.hitIndices.length
          + (group.subgroups ?? []).reduce((m, sub) => m + walk(sub), 0);
        return n + walk(g);
      }, 0)
    : 0;
  const listboxRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const root = listboxRef.current;
    if (!root || selectedIndex < 0) return;
    const selected = useScopeGroups
      ? root.querySelector<HTMLElement>(`#search-scoped-row-${selectedIndex}`)
      : selectedIndex < extraCount
        ? root.querySelector<HTMLElement>(`#search-extra-${selectedIndex}`)
        : root.querySelector<HTMLElement>(`#search-hit-${selectedIndex - extraCount}`);
    if (selected) scrollSelectedRowIntoView(selected, selectedIndex);
  }, [extraCount, selectedIndex, hits.length, groupBy, useScopeGroups, scopeGroups]);

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (typeahead || !hits.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      onSelectIndex(Math.min(hits.length - 1, selectedIndex + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      onSelectIndex(Math.max(0, selectedIndex - 1));
      return;
    }
    if (event.key === "Enter" && onActivateHit && hits[selectedIndex]) {
      event.preventDefault();
      onActivateHit(hits[selectedIndex], selectedIndex);
    }
  };

  if (!running && hits.length === 0 && extraCount === 0 && scopedRowCount === 0) return null;

  let scopedFlatIndex = 0;
  const nextScopedIndex = () => scopedFlatIndex++;

  return (
    <section
      id="search-results-section"
      className={resultPreset === "minimal" ? "pm-search-results pm-search-results--minimal" : "pm-search-results"}
    >
      {showHeader ? (
        <header className="pm-search-results-head">
          {showToolbar ? (
            <div className="pm-search-results-head-actions">
              {showGrouping && onGroupByChange ? (
                <span className="pm-search-toolbar-block">
                  <span className="pm-search-toolbar-label">Group</span>
                  <span className="pm-search-toolbar-group" aria-label="Group results">
                    <button
                      type="button"
                      className={`pm-search-sort-btn ${groupBy === "folder" ? "pm-search-sort-btn--active" : ""}`}
                      title="Group by folder"
                      aria-label="Group by folder"
                      onClick={() => onGroupByChange("folder")}
                    >
                      <FolderOpen size={14} />
                    </button>
                    <button
                      type="button"
                      className={`pm-search-sort-btn ${groupBy === "source" ? "pm-search-sort-btn--active" : ""}`}
                      title="Group by source"
                      aria-label="Group by source"
                      onClick={() => onGroupByChange("source")}
                    >
                      <Tags size={14} />
                    </button>
                  </span>
                </span>
              ) : null}
              {showSorting && onSortChange ? (
                <span className="pm-search-toolbar-block">
                  <span className="pm-search-toolbar-label">Sort</span>
                  <span className="pm-search-toolbar-group" aria-label="Sort results">
                    <button
                      type="button"
                      className={`pm-search-sort-btn ${sort === "score" ? "pm-search-sort-btn--active" : ""}`}
                      title="Sort by score"
                      aria-label="Sort by score"
                      onClick={() => onSortChange("score")}
                    >
                      <ListFilter size={14} />
                    </button>
                    <button
                      type="button"
                      className={`pm-search-sort-btn ${sort === "name" || sort === "path" ? "pm-search-sort-btn--active" : ""}`}
                      title="Sort by name"
                      aria-label="Sort by name"
                      onClick={() => onSortChange("name")}
                    >
                      <ArrowDownAZ size={14} />
                    </button>
                    <button
                      type="button"
                      className={`pm-search-sort-btn ${sort === "mtime_desc" ? "pm-search-sort-btn--active" : ""}`}
                      title="Sort by modified time"
                      aria-label="Sort by modified time"
                      onClick={() => onSortChange("mtime_desc")}
                    >
                      <Clock3 size={14} />
                    </button>
                  </span>
                </span>
              ) : null}
            </div>
          ) : null}
          {showTotals ? (
            <div className="pm-search-results-head-summary pm-search-muted">
              <span id="search-hits-count" className="pm-search-strong">{hits.length}</span>
              {totalAvailable != null && totalAvailable > hits.length
                ? <>{" "}<span className="pm-search-muted-dim pm-search-results-head-total">of {totalAvailable}</span></>
                : null}
            </div>
          ) : null}
        </header>
      ) : null}

      <div
        id="search-results-listbox"
        ref={listboxRef}
        className="pm-search-results-body"
        onKeyDown={onListKeyDown}
        tabIndex={typeahead ? -1 : 0}
        role="listbox"
        aria-label="Search results"
      >
        {hits.length === 0 && extraCount === 0 && scopedRowCount === 0 ? (
          <div className="pm-search-results-empty">
            {running ? "Waiting for streamed hits..." : "No results yet. Start a search to populate this list."}
          </div>
        ) : useScopeGroups ? (
          <ul className="pm-search-results-list">
            {(scopeGroups ?? []).map((group) => {
              const renderGroup = (scope: SearchScopeGroup, nested: boolean) => {
                const groupExtras = scope.extraItems?.filter((i) => !i.virtual) ?? [];
                const nestedGroups = (scope.subgroups ?? [])
                  .map((sub) => renderGroup(sub, true))
                  .filter(Boolean);
                const hasRows = groupExtras.length > 0 || scope.hitIndices.length > 0 || nestedGroups.length > 0;
                if (!hasRows) return null;
                const count = groupExtras.length + scope.hitIndices.length
                  + (scope.subgroups ?? []).reduce((n, sub) => {
                    const walk = (g: SearchScopeGroup): number =>
                      (g.extraItems?.filter((i) => !i.virtual).length ?? 0)
                      + g.hitIndices.length
                      + (g.subgroups ?? []).reduce((m, s) => m + walk(s), 0);
                    return n + walk(sub);
                  }, 0);
                return (
                  <li
                    key={scope.id}
                    className={nested ? "pm-search-result-group pm-search-result-group--inner" : "pm-search-result-group"}
                  >
                    <div className="pm-search-result-group-label">
                      <span>{scope.label}</span>
                      <span>{count}</span>
                    </div>
                    {groupExtras.length > 0 || scope.hitIndices.length > 0 ? (
                      <ul className="pm-search-result-group-list">
                        {groupExtras.map((item) => {
                          const rowIndex = nextScopedIndex();
                          return (
                            <SearchExtraItemRow
                              key={`${scope.id}-extra-${item.id}`}
                              item={item}
                              index={rowIndex}
                              selected={rowIndex === selectedIndex}
                              onSelect={onSelectIndex}
                              onActivate={onActivateRow ? () => onActivateRow(rowIndex) : onActivateExtraItem ? () => onActivateExtraItem(item, rowIndex) : undefined}
                              rowId={`search-scoped-row-${rowIndex}`}
                            />
                          );
                        })}
                        {scope.hitIndices.map((hitIndex) => {
                          const hit = hits[hitIndex];
                          if (!hit) return null;
                          const rowIndex = nextScopedIndex();
                          return (
                            <SearchResultItem
                              key={`${scope.id}-hit-${hitIndex}`}
                              hit={hit}
                              index={hitIndex}
                              selected={rowIndex === selectedIndex}
                              basePath={basePath}
                              pathRoots={pathRoots}
                              preset={resultPreset}
                              onSelect={() => onSelectIndex(rowIndex)}
                              onActivate={onActivateRow ? () => onActivateRow(rowIndex) : onActivateHit ? (rowHit) => onActivateHit(rowHit, hitIndex) : undefined}
                              onOpenInExplorer={onOpenInExplorer}
                              onOpenFolder={onOpenFolder}
                              onReferenceInChat={onReferenceInChat}
                              onLoadThumbnail={onLoadThumbnail}
                              rowId={`search-scoped-row-${rowIndex}`}
                            />
                          );
                        })}
                      </ul>
                    ) : null}
                    {nestedGroups.length ? (
                      <ul className="pm-search-result-group-list">{nestedGroups}</ul>
                    ) : null}
                  </li>
                );
              };
              return renderGroup(group, false);
            })}
          </ul>
        ) : useFlatList ? (
          <ul className="pm-search-results-list pm-search-results-list--flat">
            {extraItems.map((item, index) => (
              <SearchExtraItemRow
                key={`extra-${item.id}`}
                item={item}
                index={index}
                selected={index === selectedIndex}
                onSelect={onSelectIndex}
                onActivate={onActivateExtraItem}
              />
            ))}
            {hits.map((hit, index) => (
              <SearchResultItem
                key={`${hit.path ?? "hit"}-${index}`}
                hit={hit}
                index={index}
                selected={extraCount + index === selectedIndex}
                basePath={basePath}
                pathRoots={pathRoots}
                preset={resultPreset}
                onSelect={() => onSelectIndex(extraCount + index)}
                onActivate={onActivateHit ? (rowHit) => onActivateHit(rowHit, index) : undefined}
                onOpenInExplorer={onOpenInExplorer}
                onOpenFolder={onOpenFolder}
                onReferenceInChat={onReferenceInChat}
                onLoadThumbnail={onLoadThumbnail}
              />
            ))}
          </ul>
        ) : (
          <ul className="pm-search-results-list">
            {groupedHits(hits, groupBy, basePath, pathRoots).map((group) => (
              <li key={group.label} className="pm-search-result-group">
                <div className="pm-search-result-group-label">
                  <span>{group.label}</span>
                  <span>{group.rows.length}</span>
                </div>
                <ul className="pm-search-result-group-list">
                  {group.rows.map(({ hit, index }) => {
                    const selected = index === selectedIndex;
                    return (
                      <SearchResultItem
                        key={`${hit.path ?? "hit"}-${index}`}
                        hit={hit}
                        index={index}
                        selected={selected}
                        basePath={basePath}
                        pathRoots={pathRoots}
                        preset={resultPreset}
                        onSelect={onSelectIndex}
                        onActivate={onActivateHit}
                        onOpenInExplorer={onOpenInExplorer}
                        onOpenFolder={onOpenFolder}
                        onReferenceInChat={onReferenceInChat}
                        onLoadThumbnail={onLoadThumbnail}
                      />
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
      {onLoadMore ? (
        <footer className="pm-search-results-more">
          <button type="button" className="pm-search-more-btn" onClick={onLoadMore}>
            Load {totalAvailable != null ? totalAvailable - hits.length : "more"} more
          </button>
        </footer>
      ) : null}
    </section>
  );
}
