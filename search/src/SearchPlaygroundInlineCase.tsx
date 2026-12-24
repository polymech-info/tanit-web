import { useCallback, useState } from "react";

import { SearchCollectInlineEditor } from "@pm/shared/search/SearchCollectInlineEditor";
import type { SearchCollectedEntity } from "@pm/shared/search/searchCollect";
import { useSearchCollect } from "@pm/shared/search/useSearchCollect";
import type { SearchHit } from "@pm/shared/search/SearchResults";
import type { SearchExtraItem } from "@pm/shared/search/searchExtraItems";
import { SearchWidget } from "@pm/shared/search/SearchWidget";
import { DEFAULT_SEARCH_OPTIONS, type SearchOptionsValue } from "@pm/shared/search/searchOptionsModel";
import type { SearchIndexOptionsValue } from "@pm/shared/search/SearchIndexOptions";
import type { SearchIndexProgressState } from "@pm/shared/search/SearchIndexProgress";

import { MOCK_PLAYGROUND_HINTS, MOCK_WORKSPACE } from "@/mock_search_data";
import { PLAYGROUND_EXTRA_ITEMS } from "@/mock_search_extra_items";
import { type TypeaheadDebugEntry, usePlaygroundSearch } from "@/usePlaygroundSearch";

const PLAYGROUND_COLLECT = true;

const PLAYGROUND_COMPOSER_SEED =
  "add option - collect : that will capture the confirmed result as inline pill - with close icon button ";

const INLINE_PLAYGROUND_OPTIONS: SearchOptionsValue = {
  ...DEFAULT_SEARCH_OPTIONS,
  query: "",
  modes: ["name", "grep"],
  backends: ["exact", "vector"],
  contents: ["any"],
};

const EMPTY_INDEX_OPTIONS: SearchIndexOptionsValue = {
  inputsText: "", content: "any", backend: "vector", indexPolicy: "same-dir",
  indexDirText: "", adapter: "", fingerprint: "cheap", model: "", threads: 4,
  gpuLayers: -1, metaPrompt: "", reindex: false,
};

const EMPTY_INDEX_PROGRESS: SearchIndexProgressState = {
  taskId: "", running: false, status: "", done: 0, total: 0,
  lastPath: "", lastFileStatus: "", error: "", events: [],
};

type SearchPlaygroundInlineCaseProps = {
  theme: "light" | "dark";
  onDebugEntry: (entry: TypeaheadDebugEntry) => void;
};

export function SearchPlaygroundInlineCase(props: SearchPlaygroundInlineCaseProps) {
  const { theme, onDebugEntry } = props;

  const search = usePlaygroundSearch({
    initialOptions: INLINE_PLAYGROUND_OPTIONS,
    theme,
    runName: "search-playground-inline",
    extraItems: PLAYGROUND_EXTRA_ITEMS,
  });

  const [focusToken, setFocusToken] = useState(0);

  const collect = useSearchCollect({
    seed: PLAYGROUND_COMPOSER_SEED,
    onAfterCollectHit: (hit, index) => {
      onDebugEntry({ at: new Date().toLocaleTimeString(), index, hit });
      search.pm.log("info", "[playground/inline] collect", { index, path: hit.path, title: hit.title });
      search.closeTypeahead();
    },
    onAfterCollectExtraItem: (item, index) => {
      search.pm.log("info", "[playground/inline] collect extra", { index, kind: item.kind, label: item.label });
      search.closeTypeahead();
    },
  });

  const applyHint = useCallback((hint: (typeof MOCK_PLAYGROUND_HINTS)[number]) => {
    search.setOptions((prev) => ({
      ...prev,
      query: hint.query,
      modes: hint.modes ?? prev.modes,
      contents: hint.contents ?? prev.contents,
    }));
    setFocusToken((t) => t + 1);
  }, [search]);

  const handlePillClick = useCallback((entity: SearchCollectedEntity) => {
    if (entity.extraItem) {
      search.pm.log("info", "[playground/inline] extra pill click", {
        kind: entity.extraItem.kind,
        label: entity.extraItem.label,
        payload: entity.extraItem.payload,
      });
      return;
    }
    search.pm.log("info", "[playground/inline] pill click", { path: entity.hit?.path, title: entity.hit?.title });
    search.pm.openPathInternal(entity.hit?.path || "");
  }, [search]);

  const handleCollectHit = useCallback((hit: SearchHit, index: number) => {
    collect.collectHit(hit, index);
  }, [collect]);

  const handleCollectExtraItem = useCallback((item: SearchExtraItem, index: number) => {
    collect.collectExtraItem(item, index);
  }, [collect]);

  return (
    <section className="search-playground-case search-playground-case--inline" aria-label="Inline collector example">
      <div className="search-playground-hints" role="toolbar" aria-label="Sample queries">
        {MOCK_PLAYGROUND_HINTS.map((hint) => (
          <button
            key={hint.label}
            type="button"
            className="search-playground-hint"
            onClick={() => applyHint(hint)}
          >
            {hint.label}
          </button>
        ))}
      </div>

      <div className="pm-search-layout">
        <div className="pm-search-main">
          {PLAYGROUND_COLLECT ? (
            <div className="search-collect-composer" aria-label="Collected items composer">
              <SearchCollectInlineEditor
                segments={collect.segments}
                cursor={collect.cursor}
                onSegmentsChange={collect.onSegmentsChange}
                onCursorChange={collect.onCursorChange}
                onRemovePill={collect.removePill}
                onPillClick={handlePillClick}
                focusRequestToken={collect.focusRequestToken}
              />
            </div>
          ) : null}

          <SearchWidget
            preset="minimal"
            featureOverrides={{
              showToolbar: false,
              showPresets: false,
              showContentFilters: false,
              showAdvanced: false,
              showQueryToggles: true,
              showInlineCaseMatch: false,
              showInlineWordMatch: true,
              showInlineRegex: true,
              showResultsToolbar: true,
              showResultsGrouping: false,
            }}
            search={{
              options: search.options,
              domains: search.domains,
              running: search.running,
              hits: search.hits,
              selectedIndex: search.selectedIndex,
              taskId: search.activeTaskId,
              statusText: search.statusText,
              basePath: MOCK_WORKSPACE,
              sort: search.options.sort,
              totalAvailable: search.totalMatches,
              onOptionsChange: search.setOptions,
              onSubmitSearch: () => void search.startSearch(true),
              onSelectIndex: search.setSelectedIndex,
              onActivateHit: (hit) => search.pm.openPathInternal(hit.path || ""),
              onSortChange: (sort) => search.setOptions((prev) => ({ ...prev, sort: sort as SearchOptionsValue["sort"] })),
              onGroupByChange: () => {},
              onLoadMore: search.hits.length < search.totalMatches && !search.running ? search.loadMore : undefined,
            }}
            session={{
              disableHostActions: false,
              requestFocusToken: focusToken,
              foundStores: [],
              info: {
                currentFolder: "src",
                currentFile: "SearchApp.tsx",
                contextOrigin: "playground",
                workspace: MOCK_WORKSPACE,
                adapters: ["auto", "ripgrep", "vector-local"],
                stores: [".pm-search\\vector"],
                eventLog: search.eventLog,
              },
            }}
            index={{
              options: EMPTY_INDEX_OPTIONS,
              adapters: ["auto", "ripgrep", "vector-local"],
              currentFolder: `${MOCK_WORKSPACE}\\src`,
              currentFile: `${MOCK_WORKSPACE}\\src\\SearchApp.tsx`,
              progress: EMPTY_INDEX_PROGRESS,
              indexing: false,
              panelOpen: false,
              onTogglePanel: () => {},
              onOptionsChange: () => {},
              onSubmit: () => {},
            }}
            results={{
              onOpenInExplorer: (path) => search.pm.revealPathInExplorer(path),
              onOpenFolder: (path) => search.pm.openFolderInExplorer(path),
              onReferenceInChat: (path) => search.pm.addContextPaths([path]),
              onLoadThumbnail: async () => null,
            }}
            extras={{ typeahead: true, items: PLAYGROUND_EXTRA_ITEMS }}
            collect={{
              onCollectHit: handleCollectHit,
              onCollectExtraItem: handleCollectExtraItem,
            }}
          />
        </div>
      </div>
    </section>
  );
}
