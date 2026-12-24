import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Send } from "lucide-react";

import { SearchCollectInlineEditor, readAtTriggerFromEditor } from "@pm/shared/search/SearchCollectInlineEditor";
import {
  addressToFlat,
  extractAtTriggerInSegment,
  flatToAddress,
  insertCollectExtraItem,
  insertCollectPill,
  removeAtTriggerInSegment,
  updateTextSegment,
  type CollectSegment,
} from "@pm/shared/search/searchCollectDocument";
import type { SearchCollectedEntity } from "@pm/shared/search/searchCollect";
import type { SearchExtraItem } from "@pm/shared/search/searchExtraItems";
import type { SearchHit } from "@pm/shared/search/SearchResults";
import { useSearchCollect } from "@pm/shared/search/useSearchCollect";
import { SearchTypeaheadOverlay, type TypeaheadPlacement } from "@pm/shared/search/SearchTypeaheadOverlay";
import { placementsEqual } from "@pm/shared/search/typeaheadPlacement";
import { SearchWidget } from "@pm/shared/search/SearchWidget";
import { DEFAULT_SEARCH_OPTIONS, type SearchOptionsValue } from "@pm/shared/search/searchOptionsModel";
import type { SearchIndexOptionsValue } from "@pm/shared/search/SearchIndexOptions";
import type { SearchIndexProgressState } from "@pm/shared/search/SearchIndexProgress";

import { MOCK_WORKSPACE } from "@/mock_search_data";
import { CHAT_AT_EXTRA_ITEMS } from "@/mock_search_extra_items";
import { type TypeaheadDebugEntry, usePlaygroundSearch } from "@/usePlaygroundSearch";

const CHAT_PLAYGROUND_OPTIONS: SearchOptionsValue = {
  ...DEFAULT_SEARCH_OPTIONS,
  query: "",
  modes: ["name", "grep"],
  backends: ["exact", "vector"],
  contents: ["any"],
};

const CHAT_COMPOSER_SEED =
  "Reference files with @playground — the typeahead should open upward inside the 70/30 shell.";

const CHAT_SHELL_WIDTH_PX = 480;
const CHAT_SHELL_HEIGHT_PX = 400;
const CHAT_MAIN_RATIO = 0.7;
const CHAT_COMPOSER_RATIO = 0.3;

const CHAT_PLACEMENT_OPTIONS = { gap: 8, maxHeight: 240, minHeight: 96, padding: 8 } as const;

const EMPTY_INDEX_OPTIONS: SearchIndexOptionsValue = {
  inputsText: "", content: "any", backend: "vector", indexPolicy: "same-dir",
  indexDirText: "", adapter: "", fingerprint: "cheap", model: "", threads: 4,
  gpuLayers: -1, metaPrompt: "", reindex: false,
};

const EMPTY_INDEX_PROGRESS: SearchIndexProgressState = {
  taskId: "", running: false, status: "", done: 0, total: 0,
  lastPath: "", lastFileStatus: "", error: "", events: [],
};

type SearchPlaygroundChatCaseProps = {
  theme: "light" | "dark";
  onDebugEntry: (entry: TypeaheadDebugEntry) => void;
};

export function SearchPlaygroundChatCase(props: SearchPlaygroundChatCaseProps) {
  const { theme, onDebugEntry } = props;

  const boundaryRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  const [clipOverflow, setClipOverflow] = useState(true);
  const [placementInfo, setPlacementInfo] = useState<TypeaheadPlacement | null>(null);

  // collect state — chat uses low-level `update` to strip the @trigger before inserting
  const collect = useSearchCollect({ seed: CHAT_COMPOSER_SEED });

  const atTrigger = useMemo(
    () => readAtTriggerFromEditor(collect.segments, collect.cursor),
    [collect.segments, collect.cursor],
  );
  const extraItemsContext = atTrigger ? { trigger: "@", query: atTrigger.query } : null;

  const search = usePlaygroundSearch({
    initialOptions: CHAT_PLAYGROUND_OPTIONS,
    theme,
    runName: "search-playground-chat",
    extraItems: CHAT_AT_EXTRA_ITEMS,
    extraItemsContext,
  });

  const syncAtTrigger = useCallback(
    (text: string, offset: number) => {
      const trigger = extractAtTriggerInSegment(text, offset);
      search.setOptions((prev) => {
        if (!trigger || trigger.query.length < 2) {
          return prev.query ? { ...prev, query: "" } : prev;
        }
        return prev.query !== trigger.query ? { ...prev, query: trigger.query } : prev;
      });
    },
    [search.setOptions],
  );

  const handleCaretContextChange = useCallback((text: string, offset: number) => {
    syncAtTrigger(text, offset);
    collect.onCaretContextChange(text, offset, 0);
  }, [syncAtTrigger, collect]);

  /** Strip `@query` trigger from text segment, then insert pill at stripped cursor. */
  const stripTriggerAndInsert = useCallback(
    (
      doInsert: (segments: CollectSegment[], at: number) => { segments: CollectSegment[]; cursor: number },
    ) => {
      // Use ref-based snapshot so this is never stale regardless of render timing.
      const { segments: snap, cursor: snapCursor } = collect.getSnapshot();
      let working = snap;
      let insertAt = snapCursor;
      const trigger = readAtTriggerFromEditor(snap, snapCursor);
      if (trigger) {
        const address = flatToAddress(snap, snapCursor);
        const segment = snap[address.segmentIndex];
        if (segment?.type === "text") {
          const stripped = removeAtTriggerInSegment(segment.value, address.offset);
          if (stripped) {
            working = updateTextSegment(snap, address.segmentIndex, stripped.text);
            insertAt = addressToFlat(working, { segmentIndex: address.segmentIndex, offset: stripped.cursor });
          }
        }
      }
      const inserted = doInsert(working, insertAt);
      collect.update(inserted.segments, inserted.cursor);
      collect.requestFocus();
    },
    // getSnapshot / update / requestFocus are all stable (useCallback with [] deps in the hook).
    [collect.getSnapshot, collect.update, collect.requestFocus],
  );

  const handleCollectHit = useCallback((hit: SearchHit, index: number) => {
    onDebugEntry({ at: new Date().toLocaleTimeString(), index, hit });
    stripTriggerAndInsert((segs, at) => insertCollectPill(segs, at, hit));
    search.pm.log("info", "[playground/chat] collect", { index, path: hit.path, title: hit.title });
    search.closeTypeahead();
  }, [onDebugEntry, search, stripTriggerAndInsert]);

  const handleCollectExtraItem = useCallback((item: SearchExtraItem, index: number) => {
    stripTriggerAndInsert((segs, at) => insertCollectExtraItem(segs, at, item));
    search.pm.log("info", "[playground/chat] collect extra", { index, kind: item.kind, label: item.label });
    search.closeTypeahead();
  }, [search, stripTriggerAndInsert]);

  const handlePillClick = useCallback((entity: SearchCollectedEntity) => {
    if (entity.extraItem) {
      search.pm.log("info", "[playground/chat] extra pill click", {
        kind: entity.extraItem.kind,
        label: entity.extraItem.label,
      });
      return;
    }
    search.pm.log("info", "[playground/chat] pill click", { path: entity.hit?.path });
    search.pm.openPathInternal(entity.hit?.path || "");
  }, [search]);

  const handlePlacementChange = useCallback((next: TypeaheadPlacement | null) => {
    setPlacementInfo((prev) => (placementsEqual(prev, next) ? prev : next));
  }, []);

  const onComposerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (search.handleTypeaheadKeyDown(event, handleCollectHit, handleCollectExtraItem)) return;
    if (event.key === "Escape" && search.typeaheadActive) {
      event.preventDefault();
      search.closeTypeahead();
    }
  };

  const mainHeightPx = Math.round(CHAT_SHELL_HEIGHT_PX * CHAT_MAIN_RATIO);
  const composerHeightPx = Math.round(CHAT_SHELL_HEIGHT_PX * CHAT_COMPOSER_RATIO);

  const searchWidget = (
    <SearchWidget
      preset="minimal"
      featureOverrides={{
        showToolbar: false,
        showQueryInput: false,
        showQueryToggles: false,
        showPresets: false,
        showContentFilters: false,
        showAdvanced: false,
        showResultsToolbar: false,
        showResultsGrouping: false,
        showResultsTotals: false,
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
        onSortChange: () => {},
        onGroupByChange: () => {},
        onLoadMore: search.hits.length < search.totalMatches && !search.running ? search.loadMore : undefined,
      }}
      session={{
        disableHostActions: false,
        requestFocusToken: 0,
        foundStores: [],
        info: {
          currentFolder: "src",
          currentFile: "SearchPlayground.tsx",
          contextOrigin: "playground-chat",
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
        currentFile: `${MOCK_WORKSPACE}\\src\\SearchPlayground.tsx`,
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
      extras={{ typeahead: true, items: CHAT_AT_EXTRA_ITEMS, context: extraItemsContext }}
      collect={{ onCollectHit: handleCollectHit, onCollectExtraItem: handleCollectExtraItem }}
    />
  );

  return (
    <section className="search-playground-case search-playground-case--chat" aria-label="Chat composer example">
      <div className="search-playground-case-head">
        <div>
          <strong>Chat Composer Example</strong>
          <p className="search-playground-case-copy">
            70/30 split shell ({CHAT_SHELL_WIDTH_PX}×{CHAT_SHELL_HEIGHT_PX}px): composer dock at bottom, typeahead
            anchored to the textarea and positioned inside the reference container via{" "}
            <code>SearchTypeaheadOverlay</code>. Type <code>@query</code> for pinned refs + search; extra rows appear immediately.
          </p>
        </div>
        <label className="search-playground-clip-toggle">
          <input
            type="checkbox"
            checked={clipOverflow}
            onChange={(event) => setClipOverflow(event.target.checked)}
          />
          Clip overflow
        </label>
      </div>

      <div
        ref={boundaryRef}
        className={`search-playground-chat-shell ${clipOverflow ? "search-playground-chat-shell--clip" : "search-playground-chat-shell--visible"}`}
        style={{ width: CHAT_SHELL_WIDTH_PX, height: CHAT_SHELL_HEIGHT_PX }}
        aria-label="Reference container for typeahead placement"
      >
        <div className="search-playground-chat-split">
          <div
            className="search-playground-chat-pane search-playground-chat-pane--main"
            style={{ flexBasis: `${CHAT_MAIN_RATIO * 100}%`, minHeight: mainHeightPx }}
          >
            <div className="search-playground-chat-pane-label">Main · 70%</div>
            <div className="search-playground-chat-transcript">
              <p>Mock transcript pane — scrollable content above the composer dock.</p>
              <p>
                When the composer sits at the bottom, the overlay measures space above vs below the anchor and should
                prefer opening <strong>upward</strong> (like Cursor @ menu).
              </p>
              <p className="search-playground-chat-transcript-fade">…older messages…</p>
            </div>
          </div>

          <div
            className="search-playground-chat-pane search-playground-chat-pane--composer"
            style={{ flexBasis: `${CHAT_COMPOSER_RATIO * 100}%`, minHeight: composerHeightPx }}
          >
            <div className="search-playground-chat-pane-label">Composer dock · 30%</div>
            <div className="search-playground-chat-composer-card">
              <div className="search-playground-chat-composer-body" onKeyDown={onComposerKeyDown}>
                <SearchCollectInlineEditor
                  editorRef={anchorRef}
                  segments={collect.segments}
                  cursor={collect.cursor}
                  onSegmentsChange={collect.onSegmentsChange}
                  onCursorChange={collect.onCursorChange}
                  onCaretContextChange={handleCaretContextChange}
                  onRemovePill={collect.removePill}
                  onPillClick={handlePillClick}
                  focusRequestToken={collect.focusRequestToken}
                  multiline
                  placeholder="Message… (@file to reference)"
                  className="search-playground-chat-inline-editor"
                />
              </div>
              <div className="search-playground-chat-toolbar">
                <span className="search-playground-chat-toolbar-hint">Ctrl+Enter send (mock)</span>
                <button type="button" className="search-playground-chat-send" aria-label="Send message">
                  <Send size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>

        <SearchTypeaheadOverlay
          open={search.typeaheadActive}
          boundaryRef={boundaryRef}
          anchorRef={anchorRef}
          className="search-playground-chat-typeahead"
          placementOptions={CHAT_PLACEMENT_OPTIONS}
          onPlacementChange={handlePlacementChange}
        >
          {searchWidget}
        </SearchTypeaheadOverlay>
      </div>

      <p className="search-playground-chat-footnote">
        Ref {CHAT_SHELL_WIDTH_PX}×{CHAT_SHELL_HEIGHT_PX}px · overflow {clipOverflow ? "hidden" : "visible"}
        {placementInfo ? (
          <>
            {" · "}
            placement <strong>{placementInfo.side}</strong>
            {" · "}
            max-h {Math.round(placementInfo.maxHeight)}px
            {" · "}
            ↑{Math.round(placementInfo.availableAbove)}px / ↓{Math.round(placementInfo.availableBelow)}px
          </>
        ) : null}
        {" · "}
        {search.statusText}
      </p>
    </section>
  );
}
