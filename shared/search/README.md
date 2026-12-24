# SearchWidget

`SearchWidget` is the portable, modular wrapper around the shared search UI.

Use it when you want one import surface for:

- full standalone search UX
- compact embedded search UX
- minimal query/results UX
- custom UI feature toggles + option overrides

## Import

```tsx
import { SearchWidget } from "@pm/shared/search/SearchWidget";
```

## Presets

- `full` - current standalone search behavior
- `compact` - lighter controls, no debug/index panel
- `minimal` - query + essential results only

## Quick Usage

`SearchWidget` is a presentational/composition layer. It expects state + callbacks from your container (for host RPC, task events, context, etc.).

```tsx
<SearchWidget
  preset="full"
  options={options}
  domains={domains}
  running={running}
  disableHostActions={!hostedByNative}
  requestFocusToken={focusToken}
  foundStores={stores}
  indexPanelOpen={indexPanelOpen}
  indexing={indexing}
  sessionInfo={sessionInfo}
  onOptionsChange={setOptions}
  onSubmitSearch={() => void startSearch(true)}
  onToggleIndexPanel={() => setIndexPanelOpen((open) => !open)}
  onCancelSearch={running ? () => void cancelSearch() : undefined}
  indexOptions={indexOptions}
  adapters={adapters}
  currentFolder={currentFolder}
  currentFile={currentFile}
  onIndexOptionsChange={setIndexOptions}
  onSubmitIndex={() => void startIndex()}
  onCancelIndex={indexing ? () => void cancelIndex() : undefined}
  indexProgress={indexProgress}
  hits={hits}
  selectedIndex={selectedIndex}
  taskId={activeTaskId}
  statusText={statusText}
  basePath={basePath}
  sort={options.sort}
  groupBy={groupBy}
  totalAvailable={totalMatches}
  onSelectIndex={setSelectedIndex}
  onActivateHit={openHit}
  onOpenInExplorer={revealHit}
  onOpenFolder={openFolder}
  onReferenceInChat={referenceHitInChat}
  onSortChange={(sort) => setOptions((previous) => ({ ...previous, sort }))}
  onGroupByChange={setGroupBy}
  onLoadThumbnail={loadThumbnail}
  onLoadMore={onLoadMore}
/>
```

## Compact Example

```tsx
<SearchWidget
  preset="compact"
  // ...same state + callbacks
/>
```

## Minimal Example

```tsx
<SearchWidget
  preset="minimal"
  // ...same state + callbacks
/>
```

## Custom Feature Overrides

Use `featureOverrides` to customize any preset.

```tsx
<SearchWidget
  preset="compact"
  featureOverrides={{
    showPresets: true,
    showResultsGrouping: true,
    showResultsTotals: false,
    showIndexPanel: false,
    showQueryToggles: true,
    showInlineCaseMatch: true,
    showInlineWordMatch: false,
    showInlineRegex: true,
    resultPreset: "minimal",
  }}
  // ...same state + callbacks
/>
```

## Result row preset

Separate from the widget preset — controls how each hit row renders:

- `standard` — full rows (snippet, context, meta, grouped list)
- `minimal` — one row: icon · title · truncated muted parent path (flat list)

The `minimal` widget preset defaults to `resultPreset: "minimal"`. Override anytime:

```tsx
<SearchWidget
  preset="full"
  featureOverrides={{ resultPreset: "minimal" }}
  // ...
/>
```

## Option Overrides

Use overrides when a host surface should enforce a fixed search/index config.

```tsx
<SearchWidget
  preset="minimal"
  optionOverrides={{
    modes: ["name"],
    backends: ["exact"],
    contents: ["any"],
    regex: false,
  }}
  indexOptionOverrides={{
    backend: "vector",
    indexPolicy: "same-dir",
  }}
  // ...same state + callbacks
/>
```

## Notes

- `SearchWidget` does not own host RPC/event wiring; keep that in your app-level container.
- For the existing search app, use `preset="full"` to preserve behavior.
- If you need a new house style, add a new preset in `SearchWidget.tsx` and keep feature flags backward-compatible.

## Future: custom query surfaces (not implemented)

The current `typeahead` mode is built around the built-in query `<Input>`. Later we may embed search in other React surfaces — textarea, chat composer, rich text — where activation uses a different trigger (`@`, `/`, etc.) instead of typing into the search field directly.

Likely shape when we test this:

- **Container** still owns `options`, debounced search, `hits`, `selectedIndex`, and `onTypeaheadEnter` / `onCollectHit`.
- **Custom query component** is passed in (or composed beside `SearchWidget`) and reports `{ query, triggerActive }` back to the container.
- **`SearchResults` + `typeaheadNav`** stay reusable; only the input/trigger layer changes.
- **`collect`** captures confirmed hits as inline pills via `SearchCollectComposer` + `SearchCollectPill` (file/folder icons today; more entity types later).
- **Clipboard wire format** — copy/cut/paste round-trips through plain text with embedded pill tokens: `«kind:label|description»` (escapes: `\\`, `\|`, `\»`). Example: `fix «file:SearchWidget.tsx|apps/shared/search» bug`. Ctrl/Cmd+A selects the whole composer; copy serializes all segments; paste parses tokens back into pills.
- **`SearchTypeaheadOverlay`** accepts `boundaryRef` + `anchorRef` and uses `computeTypeaheadPlacement()` to pick above/below placement and max-height inside the reference container.
- **Trigger config** per surface, e.g. `{ prefix: "@", minLength: 2 }` or `{ prefix: "/", minLength: 1 }`.

Playground (`/playground`) is the right place to prototype alternate triggers once we add a `querySlot` / `renderQuery` hook to `SearchWidget`.

The Tanit search app ([`../../search`](../../search/README.md)) uses `preset="full"`. Playground lives at `/playground` in that app.
