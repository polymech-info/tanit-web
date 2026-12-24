/**
 * Public API surface for @pm/shared/search.
 * Import from this barrel; do not deep-import internal modules.
 */

// Widget
export { SearchWidget, resolveSearchWidgetFeatures } from "./SearchWidget";
export type { SearchWidgetPreset, SearchWidgetFeatures } from "./SearchWidget";

// Collect inline editor
export {
  SearchCollectInlineEditor,
  readAtTriggerFromEditor,
  collectEditorLength,
} from "./SearchCollectInlineEditor";

// Collect state hook
export { useSearchCollect } from "./useSearchCollect";
export type { UseSearchCollectReturn, UseSearchCollectConfig } from "./useSearchCollect";

// Collect entities
export {
  createCollectedEntity,
  createCollectedEntityFromExtra,
  collectEntityLabel,
  collectEntityDescription,
  collectEntityPath,
  extraItemPath,
  collectEntityIconStyle,
  resolveCollectEntityKind,
} from "./searchCollect";
export type { SearchCollectedEntity, SearchCollectEntityKind } from "./searchCollect";

// Collect document
export {
  createCollectDocument,
  createTextSegment,
  normalizeCollectSegments,
  insertCollectPill,
  insertCollectExtraItem,
  insertCollectEntity,
  removeCollectPill,
  collectDocumentLength,
  flatToAddress,
  addressToFlat,
  stepCollectCursorAddress,
  deleteBackwardAtCursor,
  deleteForwardAtCursor,
  updateTextSegment,
  collectPlainText,
  extractAtTriggerInSegment,
  removeAtTriggerInSegment,
} from "./searchCollectDocument";
export type {
  CollectSegment,
  CollectTextSegment,
  CollectPillSegment,
  CollectCaretAddress,
} from "./searchCollectDocument";

// Collect plain-text codec
export {
  serializeCollectPlainText,
  parseCollectPlainText,
  serializeCollectPillToken,
  formatCollectPlainTextReadable,
  insertSegmentsAtAddress,
  deleteTextRangeInSegment,
} from "./searchCollectPlainText";

// Extra items
export {
  resolveActiveExtraItems,
  filterExtraItems,
  isTypeaheadOpen,
  typeaheadRowCount,
  resolveTypeaheadSelection,
} from "./searchExtraItems";
export type {
  SearchExtraItem,
  SearchExtraItemsConfig,
  SearchExtraItemsContext,
} from "./searchExtraItems";

// Search options model
export {
  DEFAULT_SEARCH_OPTIONS,
  FILE_NAME_SEARCH_OPTIONS,
  DEFAULT_SEARCH_DOMAINS,
  parseMultilineList,
} from "./searchOptionsModel";
export type { SearchOptionsValue, SearchConfigDomains } from "./searchOptionsModel";

// Results / hits
export type { SearchHit, SearchResultPreset } from "./SearchResults";

// Typeahead overlay (used for embedded surfaces like chat)
export { SearchTypeaheadOverlay } from "./SearchTypeaheadOverlay";
export type { TypeaheadPlacement } from "./SearchTypeaheadOverlay";
export { placementsEqual } from "./typeaheadPlacement";
