/** Top-level search widget — presets, typeahead nav, collect mode, extra-item rows. */
import { SearchIndexOptions, type SearchIndexOptionsValue } from "./SearchIndexOptions";
import { SearchIndexProgress, type SearchIndexProgressState } from "./SearchIndexProgress";
import { SearchOptions } from "./SearchOptions";
import { SearchResults, type SearchHit, type SearchResultPreset, type SearchScopeGroup } from "./SearchResults";
import {
  isTypeaheadOpen,
  resolveActiveExtraItems,
  resolveTypeaheadSelection,
  typeaheadRowCount,
  type SearchExtraItem,
  type SearchExtraItemsConfig,
  type SearchExtraItemsContext,
} from "./searchExtraItems";
import { resolveScopedTypeaheadSelection, scopeGroupRowCount } from "./typeaheadScopeGroups";
import type { SearchConfigDomains, SearchOptionsValue } from "./searchOptionsModel";

export type { SearchHit, SearchResultPreset, SearchScopeGroup } from "./SearchResults";
export type { SearchExtraItem, SearchExtraItemsConfig, SearchExtraItemsContext } from "./searchExtraItems";

export type SearchWidgetPreset = "full" | "compact" | "minimal";

export type SearchWidgetFeatures = {
  showToolbar: boolean;
  showQueryInput: boolean;
  showQueryToggles: boolean;
  showInlineCaseMatch: boolean;
  showInlineWordMatch: boolean;
  showInlineRegex: boolean;
  /** Compact pill row under the query (overlay): Contents + match toggles. */
  showPillToolbar: boolean;
  showAdvanced: boolean;
  showDebug: boolean;
  showPresets: boolean;
  showContentFilters: boolean;
  showIndexToggle: boolean;
  showIndexPanel: boolean;
  showResults: boolean;
  showResultsToolbar: boolean;
  showResultsGrouping: boolean;
  showResultsSorting: boolean;
  showResultsTotals: boolean;
  resultPreset: SearchResultPreset;
};

const SEARCH_WIDGET_PRESETS: Record<SearchWidgetPreset, SearchWidgetFeatures> = {
  full: {
    showToolbar: true,
    showQueryInput: true,
    showQueryToggles: true,
    showInlineCaseMatch: true,
    showInlineWordMatch: true,
    showInlineRegex: true,
    showPillToolbar: false,
    showAdvanced: true,
    showDebug: true,
    showPresets: true,
    showContentFilters: true,
    showIndexToggle: true,
    showIndexPanel: true,
    showResults: true,
    showResultsToolbar: true,
    showResultsGrouping: true,
    showResultsSorting: true,
    showResultsTotals: true,
    resultPreset: "standard",
  },
  compact: {
    showToolbar: true,
    showQueryInput: true,
    showQueryToggles: true,
    showInlineCaseMatch: true,
    showInlineWordMatch: true,
    showInlineRegex: true,
    showPillToolbar: false,
    showAdvanced: true,
    showDebug: false,
    showPresets: false,
    showContentFilters: true,
    showIndexToggle: false,
    showIndexPanel: false,
    showResults: true,
    showResultsToolbar: true,
    showResultsGrouping: false,
    showResultsSorting: true,
    showResultsTotals: true,
    resultPreset: "standard",
  },
  minimal: {
    showToolbar: true,
    showQueryInput: true,
    showQueryToggles: false,
    showInlineCaseMatch: false,
    showInlineWordMatch: false,
    showInlineRegex: false,
    showPillToolbar: false,
    showAdvanced: false,
    showDebug: false,
    showPresets: false,
    showContentFilters: false,
    showIndexToggle: false,
    showIndexPanel: false,
    showResults: true,
    showResultsToolbar: false,
    showResultsGrouping: false,
    showResultsSorting: false,
    showResultsTotals: true,
    resultPreset: "minimal",
  },
};

export function resolveSearchWidgetFeatures(
  preset: SearchWidgetPreset = "full",
  overrides?: Partial<SearchWidgetFeatures>,
): SearchWidgetFeatures {
  return { ...SEARCH_WIDGET_PRESETS[preset], ...overrides };
}

// ─── Grouped prop shapes ───────────────────────────────────────────────────

/** Search state and query callbacks. */
export type SearchWidgetSearchProps = {
  options: SearchOptionsValue;
  domains: SearchConfigDomains;
  running: boolean;
  hits: SearchHit[];
  selectedIndex: number;
  taskId: string;
  statusText: string;
  basePath: string;
  /** cwd + bookmark roots for relative directory labels. */
  pathRoots?: string[];
  sort?: string;
  groupBy?: "folder" | "source";
  scopeGroups?: SearchScopeGroup[];
  totalAvailable?: number;
  onOptionsChange: (next: SearchOptionsValue) => void;
  onSubmitSearch: () => void;
  onCancelSearch?: () => void;
  onSelectIndex: (index: number) => void;
  onActivateHit: (hit: SearchHit) => void;
  onSortChange: (sort: string) => void;
  onGroupByChange: (groupBy: "folder" | "source") => void;
  onLoadMore?: () => void;
};

/** Index panel state and callbacks. Optional — pass undefined to hide the index panel. */
export type SearchWidgetIndexProps = {
  options: SearchIndexOptionsValue;
  adapters: string[];
  currentFolder: string;
  currentFile: string;
  progress: SearchIndexProgressState;
  indexing: boolean;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOptionsChange: (next: SearchIndexOptionsValue) => void;
  onSubmit: () => void;
  onCancel?: () => void;
};

/** Host-action callbacks surfaced on each result row. */
export type SearchWidgetResultsProps = {
  onOpenInExplorer?: (path: string) => void;
  onOpenFolder?: (path: string) => void;
  onReferenceInChat?: (path: string) => void;
  onLoadThumbnail?: (path: string) => Promise<string | null>;
};

/** Session / host context shown in debug / advanced panels. */
export type SearchWidgetSessionProps = {
  disableHostActions: boolean;
  requestFocusToken: number;
  foundStores: string[];
  info: {
    currentFolder: string;
    currentFile: string;
    contextOrigin: string;
    workspace: string;
    adapters: string[];
    stores: string[];
    eventLog: string[];
  };
};

/** Collect mode callbacks — required when collect feature is active. */
export type SearchWidgetCollectProps = {
  onCollectHit?: (hit: SearchHit, index: number) => void;
  onCollectExtraItem?: (item: SearchExtraItem, index: number) => void;
};

/** Typeahead mode and trigger-sourced extra rows. */
export type SearchWidgetExtrasProps = {
  typeahead?: boolean;
  onTypeaheadEnter?: (hit: SearchHit, index: number) => void;
  items?: SearchExtraItemsConfig[];
  context?: SearchExtraItemsContext | null;
  onActivate?: (item: SearchExtraItem, index: number) => void;
};

// ─── Main widget props ─────────────────────────────────────────────────────

type SearchWidgetProps = {
  preset?: SearchWidgetPreset;
  featureOverrides?: Partial<SearchWidgetFeatures>;
  optionOverrides?: Partial<SearchOptionsValue>;
  indexOptionOverrides?: Partial<SearchIndexOptionsValue>;
  search: SearchWidgetSearchProps;
  index?: SearchWidgetIndexProps;
  results: SearchWidgetResultsProps;
  session: SearchWidgetSessionProps;
  collect?: SearchWidgetCollectProps;
  extras?: SearchWidgetExtrasProps;
};

const MIN_SEARCH_QUERY_LENGTH = 2;

export function SearchWidget(props: SearchWidgetProps) {
  const {
    preset = "full",
    featureOverrides,
    optionOverrides,
    indexOptionOverrides,
    search,
    index,
    results,
    session,
    collect,
    extras = {},
  } = props;

  const { typeahead = false, items: extraItems, context: extraItemsContext = null, onActivate: onActivateExtraItem, onTypeaheadEnter } = extras;
  const collectMode = !!collect;

  const features = resolveSearchWidgetFeatures(preset, featureOverrides);

  const effectiveOptions: SearchOptionsValue = { ...search.options, ...optionOverrides };

  const effectiveIndexOptions: SearchIndexOptionsValue | undefined = index
    ? { ...index.options, ...indexOptionOverrides }
    : undefined;

  const handleOptionsChange = (next: SearchOptionsValue) => {
    search.onOptionsChange({ ...next, ...optionOverrides });
  };

  const handleIndexOptionsChange = (next: SearchIndexOptionsValue) => {
    index?.onOptionsChange({ ...next, ...indexOptionOverrides });
  };

  const activeExtraItems = resolveActiveExtraItems(effectiveOptions.query, extraItems, extraItemsContext);
  const scopedGroups = search.scopeGroups ?? [];
  const rowCount = scopedGroups.length
    ? scopeGroupRowCount(scopedGroups)
    : typeaheadRowCount(search.hits.length, activeExtraItems.length);
  const typeaheadOpen = typeahead && isTypeaheadOpen({
    optionsQuery: effectiveOptions.query,
    minSearchQueryLength: MIN_SEARCH_QUERY_LENGTH,
    hitCount: search.hits.length,
    extraItemCount: scopedGroups.length ? rowCount : activeExtraItems.length,
  });

  const handleRowActivate = (rowIndex: number) => {
    if (scopedGroups.length) {
      const selection = resolveScopedTypeaheadSelection(rowIndex, scopedGroups, search.hits);
      if (!selection) return;
      if (selection.type === "extra") {
        if (typeahead && collectMode && collect?.onCollectExtraItem) {
          collect.onCollectExtraItem(selection.item, selection.index);
          return;
        }
        onActivateExtraItem?.(selection.item, selection.index);
        return;
      }
      if (typeahead && collectMode && collect?.onCollectHit) {
        collect.onCollectHit(selection.hit, selection.index);
        return;
      }
      if (typeahead && onTypeaheadEnter) {
        onTypeaheadEnter(selection.hit, selection.index);
        return;
      }
      search.onActivateHit(selection.hit);
      return;
    }
    const selection = resolveTypeaheadSelection(rowIndex, activeExtraItems, search.hits);
    if (!selection) return;
    if (selection.type === "extra") {
      if (typeahead && collectMode && collect?.onCollectExtraItem) {
        collect.onCollectExtraItem(selection.item, selection.index);
        return;
      }
      onActivateExtraItem?.(selection.item, selection.index);
      return;
    }
    if (typeahead && collectMode && collect?.onCollectHit) {
      collect.onCollectHit(selection.hit, selection.index);
      return;
    }
    if (typeahead && onTypeaheadEnter) {
      onTypeaheadEnter(selection.hit, selection.index);
      return;
    }
    search.onActivateHit(selection.hit);
  };

  return (
    <>
      <SearchOptions
        value={effectiveOptions}
        domains={search.domains}
        running={search.running}
        disableHostActions={session.disableHostActions}
        requestFocusToken={session.requestFocusToken}
        foundStores={session.foundStores}
        indexPanelOpen={index?.panelOpen ?? false}
        indexing={index?.indexing ?? false}
        sessionInfo={session.info}
        onChange={handleOptionsChange}
        onSubmit={search.onSubmitSearch}
        onToggleIndexPanel={index?.onTogglePanel ?? (() => {})}
        onCancel={search.onCancelSearch}
        typeaheadNav={
          typeahead && typeaheadOpen
            ? {
                hitCount: rowCount,
                selectedIndex: search.selectedIndex,
                minQueryLength: MIN_SEARCH_QUERY_LENGTH,
                onSelectIndex: search.onSelectIndex,
                onActivateSelected: () => handleRowActivate(search.selectedIndex),
              }
            : undefined
        }
        ui={{
          showToolbar: features.showToolbar,
          showQueryInput: features.showQueryInput,
          showQueryToggles: features.showQueryToggles,
          showInlineCaseMatch: features.showInlineCaseMatch,
          showInlineWordMatch: features.showInlineWordMatch,
          showInlineRegex: features.showInlineRegex,
          showPillToolbar: features.showPillToolbar,
          showAdvanced: features.showAdvanced,
          showDebugToggle: features.showDebug,
          showPresets: features.showPresets,
          showContentFilters: features.showContentFilters,
          showIndexToggle: features.showIndexToggle,
          typeahead,
        }}
      />

      {features.showIndexPanel && index?.panelOpen ? (
        <>
          <SearchIndexOptions
            value={effectiveIndexOptions!}
            domains={search.domains}
            adapters={index.adapters}
            currentFolder={index.currentFolder}
            currentFile={index.currentFile}
            foundStores={session.foundStores}
            running={index.indexing}
            disabled={session.disableHostActions}
            onChange={handleIndexOptionsChange}
            onSubmit={index.onSubmit}
            onCancel={index.onCancel}
          />
          <SearchIndexProgress progress={index.progress} />
        </>
      ) : null}

      {features.showResults ? (
        <SearchResults
          hits={search.hits}
          extraItems={activeExtraItems}
          selectedIndex={search.selectedIndex}
          running={search.running}
          taskId={search.taskId}
          statusText={search.statusText}
          basePath={search.basePath}
          pathRoots={search.pathRoots}
          sort={search.sort}
          groupBy={search.groupBy ?? "folder"}
          scopeGroups={scopedGroups.length ? scopedGroups : undefined}
          totalAvailable={search.totalAvailable}
          onSelectIndex={search.onSelectIndex}
          onActivateHit={(hit, idx) => handleRowActivate(activeExtraItems.length + idx)}
          onActivateExtraItem={(item, idx) => handleRowActivate(idx)}
          onOpenInExplorer={results.onOpenInExplorer}
          onOpenFolder={results.onOpenFolder}
          onReferenceInChat={results.onReferenceInChat}
          onSortChange={search.onSortChange}
          onGroupByChange={search.onGroupByChange}
          onLoadThumbnail={results.onLoadThumbnail}
          onLoadMore={search.onLoadMore}
          onActivateRow={scopedGroups.length ? handleRowActivate : undefined}
          ui={{
            showToolbar: features.showResultsToolbar,
            showGrouping: features.showResultsGrouping,
            showSorting: features.showResultsSorting,
            showTotals: features.showResultsTotals,
            typeahead,
            resultPreset: features.resultPreset,
          }}
        />
      ) : null}
    </>
  );
}
