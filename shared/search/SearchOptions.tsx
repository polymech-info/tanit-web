import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Bug, Database, FileSearch, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import type { SearchConfigDomains, SearchOptionsValue } from "./searchOptionsModel";
import { toggleListValue } from "./searchOptionsModel";

export type SearchTypeaheadNav = {
  hitCount: number;
  selectedIndex: number;
  minQueryLength?: number;
  onSelectIndex: (index: number) => void;
  onActivateSelected?: () => void;
};

type SearchOptionsProps = {
  value: SearchOptionsValue;
  domains: SearchConfigDomains;
  running?: boolean;
  disableHostActions?: boolean;
  requestFocusToken?: number;
  foundStores?: string[];
  indexPanelOpen?: boolean;
  indexing?: boolean;
  sessionInfo?: {
    currentFolder: string;
    currentFile: string;
    contextOrigin: string;
    workspace: string;
    adapters: string[];
    stores: string[];
    eventLog: string[];
  };
  onChange: (next: SearchOptionsValue) => void;
  onSubmit: () => void;
  onToggleIndexPanel?: () => void;
  onCancel?: () => void;
  typeaheadNav?: SearchTypeaheadNav;
  ui?: {
    showToolbar?: boolean;
    showQueryInput?: boolean;
    showQueryToggles?: boolean;
    showInlineCaseMatch?: boolean;
    showInlineWordMatch?: boolean;
    showInlineRegex?: boolean;
    /** Pill toolbar under query (overlay UX): Contents + Aa / word / regex. */
    showPillToolbar?: boolean;
    showAdvanced?: boolean;
    showDebugToggle?: boolean;
    showPresets?: boolean;
    showContentFilters?: boolean;
    showIndexToggle?: boolean;
    /** Hide Search/Cancel; container debounces query submission. */
    typeahead?: boolean;
  };
};

const MODE_LABELS: Record<string, string> = {
  auto: "Auto",
  name: "Names",
  grep: "Contents",
  semantic: "Semantic",
  metadata: "Metadata",
  fingerprint: "Index",
};

const BACKEND_LABELS: Record<string, string> = {
  auto: "Auto",
  exact: "Plain",
  "image-meta": "Image Meta",
  vector: "Vector",
  fingerprint: "Fingerprint",
  catalog: "Catalog",
};

const CONTENT_LABELS: Record<string, string> = {
  any: "All",
  text: "Text",
  code: "Code",
  image: "Images",
  document: "Docs",
  office: "Office",
  pdf: "PDFs",
  catalog: "Catalog",
};

const CONTENT_TITLES: Record<string, string> = {
  any: "Search all supported content types",
  text: "Plain text and lightweight text-like files",
  code: "Source code files, indexed with code-aware heuristics",
  image: "Images via OCR and image metadata stores",
  document: "Documents: plain text plus office-style document extraction",
  office: "Office files only, such as Word, Excel, and PowerPoint",
  pdf: "PDF documents",
  catalog: "Internal catalog backend",
};

const SEARCH_PRESETS = [
  {
    id: "quick",
    title: "Best match",
    description: "Names, file contents, and indexes",
    modes: ["name", "grep", "fingerprint"],
    backends: ["auto"],
    contents: ["any"],
  },
  {
    id: "names",
    title: "File names",
    description: "Fast path and filename search",
    modes: ["name"],
    backends: ["exact"],
    contents: ["any"],
  },
  {
    id: "contents",
    title: "Inside files",
    description: "Text matches in readable files",
    modes: ["grep"],
    backends: ["exact"],
    contents: ["any"],
  },
  {
    id: "indexed",
    title: "Indexed data",
    description: "Embeddings and fingerprints",
    modes: ["fingerprint"],
    backends: ["fingerprint"],
    contents: ["any"],
  },
];

export function SearchOptions(props: SearchOptionsProps) {
  const {
    value,
    domains,
    running = false,
    disableHostActions = false,
    requestFocusToken = 0,
    indexPanelOpen = false,
    indexing = false,
    sessionInfo,
    onChange,
    onSubmit,
    onToggleIndexPanel,
    onCancel,
    typeaheadNav,
    ui,
  } = props;
  const showToolbar = ui?.showToolbar ?? true;
  const showQueryInput = ui?.showQueryInput ?? true;
  const showQueryToggles = ui?.showQueryToggles ?? true;
  const showInlineCaseMatch = ui?.showInlineCaseMatch ?? showQueryToggles;
  const showInlineWordMatch = ui?.showInlineWordMatch ?? showQueryToggles;
  const showInlineRegex = ui?.showInlineRegex ?? showQueryToggles;
  const showInlineToggles = showQueryToggles && (showInlineCaseMatch || showInlineWordMatch || showInlineRegex);
  const showPillToolbar = ui?.showPillToolbar ?? false;
  const contentModeOn = value.modes.includes("grep");
  const setContentMode = (enabled: boolean) => {
    // Overlay default is filename-only; Contents adds grep alongside name.
    let modes = value.modes.filter((mode) => mode !== "grep");
    if (!modes.includes("name")) modes = ["name", ...modes];
    if (enabled) modes = [...modes, "grep"];
    if (!modes.length) modes = ["name"];
    onChange({ ...value, modes });
  };
  const showAdvanced = ui?.showAdvanced ?? true;
  const showDebugToggle = ui?.showDebugToggle ?? true;
  const showPresets = ui?.showPresets ?? true;
  const showContentFilters = ui?.showContentFilters ?? true;
  const showIndexToggle = ui?.showIndexToggle ?? true;
  const typeahead = ui?.typeahead ?? false;
  const showToolbarTools = showAdvanced || showDebugToggle || showIndexToggle;
  const showSearchActions = !typeahead;
  const showActionsRow = showToolbar && (showSearchActions || showToolbarTools);
  const typeaheadNavActive = Boolean(
    typeahead
    && typeaheadNav
    && value.query.trim().length >= (typeaheadNav.minQueryLength ?? 2)
    && typeaheadNav.hitCount >= 1,
  );
  const [advancedOpen, setAdvancedOpen] = useState(true);
  const [debugOpen, setDebugOpen] = useState(false);
  const queryInputRef = useRef<HTMLInputElement | null>(null);

  const patch = (partial: Partial<SearchOptionsValue>) => onChange({ ...value, ...partial });
  const available = (wanted: string[], domain: string[], fallback: string[]) => {
    const picked = wanted.filter((entry) => domain.includes(entry));
    return picked.length ? picked : fallback;
  };
  const arraysMatch = (left: string[], right: string[]) =>
    left.length === right.length && left.every((entry) => right.includes(entry));
  const applyPreset = (preset: (typeof SEARCH_PRESETS)[number]) => {
    const modes = available(preset.modes, domains.modes, value.modes);
    const backends = available(preset.backends, domains.backends, value.backends);
    const contents = available(preset.contents, domains.contents, value.contents);
    onChange({
      ...value,
      modes,
      backends,
      contents,
      fingerprint: value.fingerprint || "cheap",
    });
  };
  const activePreset = SEARCH_PRESETS.find((preset) =>
    arraysMatch(value.modes, available(preset.modes, domains.modes, value.modes))
    && arraysMatch(value.backends, available(preset.backends, domains.backends, value.backends))
    && arraysMatch(value.contents, available(preset.contents, domains.contents, value.contents)),
  )?.id;
  const toggleMode = (name: string, enabled: boolean) => {
    const modes = toggleListValue(value.modes, name, enabled);
    let backends = value.backends;
    if (name === "fingerprint" && enabled && domains.backends.includes("fingerprint")) {
      backends = toggleListValue(backends, "fingerprint", true);
    }
    onChange({ ...value, modes, backends });
  };
  const toggleBackend = (name: string, enabled: boolean) => {
    const backends = toggleListValue(value.backends, name, enabled);
    let modes = value.modes;
    if (name === "fingerprint") {
      modes = toggleListValue(modes, "fingerprint", enabled);
    }
    onChange({ ...value, modes, backends });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  const onQueryKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!typeaheadNavActive || !typeaheadNav) return;
    const { hitCount, selectedIndex, onSelectIndex, onActivateSelected } = typeaheadNav;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      onSelectIndex(Math.min(hitCount - 1, selectedIndex + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      onSelectIndex(Math.max(0, selectedIndex - 1));
      return;
    }
    if (event.key === "Enter" && onActivateSelected) {
      event.preventDefault();
      onActivateSelected();
    }
  };

  useEffect(() => {
    if (!queryInputRef.current) return;
    queryInputRef.current.focus();
    queryInputRef.current.select();
  }, [requestFocusToken]);

  const narrowModes = domains.modes.filter((mode) => ["name", "grep", "fingerprint"].includes(mode));
  const modes = narrowModes.length ? narrowModes : domains.modes;
  // Catalog is still supported by the engine/debug path, but it is not useful
  // enough yet to expose as a normal search scope.
  const visibleContents = domains.contents.filter((content) => content !== "catalog");
  return (
    <form
      id="search-options-form"
      onSubmit={submit}
      className={typeahead ? "pm-search-options pm-search-options--typeahead" : "pm-search-options"}
    >
      {showQueryInput ? (
      <div className={`pm-search-options-row pm-search-options-row--query${showPillToolbar ? " pm-search-options-row--query-pills" : ""}`}>
        <div className="pm-search-query-wrap">
          <Input
            id="search-query-input"
            ref={queryInputRef}
            className="pm-search-query-input"
            placeholder="Search files ..."
            value={value.query}
            onChange={(event) => patch({ query: event.target.value })}
            onKeyDown={onQueryKeyDown}
            role={typeaheadNavActive ? "combobox" : undefined}
            aria-autocomplete={typeaheadNavActive ? "list" : undefined}
            aria-expanded={typeaheadNavActive ? true : undefined}
            aria-controls={typeaheadNavActive ? "search-results-listbox" : undefined}
            aria-activedescendant={
              typeaheadNavActive ? `search-hit-${typeaheadNav?.selectedIndex ?? 0}` : undefined
            }
          />
          {running ? (
            <span className="pm-search-running-dot" aria-hidden />
          ) : null}
          {showInlineToggles ? (
            <span className="pm-search-query-toggles" aria-label="Search matching options">
              {showInlineCaseMatch ? (
                <button
                  id="search-case-toggle"
                  type="button"
                  className={`pm-search-query-toggle ${value.caseSensitive ? "pm-search-query-toggle--active" : ""}`}
                  aria-pressed={value.caseSensitive}
                  title="Match case"
                  onClick={() => patch({ caseSensitive: !value.caseSensitive })}
                >
                  Aa
                </button>
              ) : null}
              {showInlineWordMatch ? (
                <button
                  id="search-word-toggle"
                  type="button"
                  className={`pm-search-query-toggle ${value.wholeWord ? "pm-search-query-toggle--active" : ""}`}
                  aria-pressed={value.wholeWord}
                  title="Match whole word"
                  onClick={() => patch({ wholeWord: !value.wholeWord })}
                >
                  ab
                </button>
              ) : null}
              {showInlineRegex ? (
                <button
                  id="search-regex-toggle"
                  type="button"
                  className={`pm-search-query-toggle ${value.regex ? "pm-search-query-toggle--active" : ""}`}
                  aria-pressed={value.regex}
                  title="Use regular expression"
                  onClick={() => patch({ regex: !value.regex })}
                >
                  .*
                </button>
              ) : null}
            </span>
          ) : null}
        </div>
        {showPillToolbar ? (
          <div className="pm-search-pill-toolbar" aria-label="Search options">
            <div className="pm-search-pill-group" role="group" aria-label="Search scope">
              <button
                type="button"
                className={`pm-search-pill${contentModeOn ? " pm-search-pill--active" : ""}`}
                aria-pressed={contentModeOn}
                title={contentModeOn ? "Searching file names and contents" : "Search inside file contents"}
                onClick={() => setContentMode(!contentModeOn)}
              >
                <FileSearch aria-hidden="true" />
                <span>Contents</span>
              </button>
            </div>
            <div className="pm-search-pill-group" role="group" aria-label="Match options">
              <button
                type="button"
                className={`pm-search-pill pm-search-pill--compact${value.caseSensitive ? " pm-search-pill--active" : ""}`}
                aria-pressed={value.caseSensitive}
                title="Match case"
                onClick={() => patch({ caseSensitive: !value.caseSensitive })}
              >
                <span>Aa</span>
              </button>
              <button
                type="button"
                className={`pm-search-pill pm-search-pill--compact${value.wholeWord ? " pm-search-pill--active" : ""}`}
                aria-pressed={value.wholeWord}
                title="Match whole word"
                onClick={() => patch({ wholeWord: !value.wholeWord })}
              >
                <span>ab</span>
              </button>
              <button
                type="button"
                className={`pm-search-pill pm-search-pill--compact${value.regex ? " pm-search-pill--active" : ""}`}
                aria-pressed={value.regex}
                title="Use regular expression"
                onClick={() => patch({ regex: !value.regex })}
              >
                <span>.*</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
      ) : null}
      {showActionsRow ? (
        <div className="pm-search-options-row pm-search-options-row--actions pm-search-options-strip">
          {showSearchActions ? (
            <div className="pm-search-options-actions-main">
              <Button
                id="search-submit-btn"
                type="submit"
                disabled={running || disableHostActions}
                className="pm-search-btn pm-search-btn--primary"
              >
                <Search size={15} />
                <span className="pm-search-btn-label">Search</span>
              </Button>
              <Button
                id="search-cancel-btn"
                type="button"
                disabled={!running || !onCancel}
                onClick={onCancel}
                variant="outline"
                className="pm-search-btn pm-search-btn--ghost"
              >
                <X size={15} />
                <span className="pm-search-btn-label">Cancel</span>
              </Button>
            </div>
          ) : null}
          {showToolbarTools ? (
            <div className="pm-search-options-actions-tools">
            {showAdvanced ? (
              <Button
                id="search-advanced-toggle"
                type="button"
                variant="outline"
                className="pm-search-btn pm-search-btn--icon"
                onClick={() => setAdvancedOpen((open) => !open)}
                title={advancedOpen ? "Hide advanced options" : "Show advanced options"}
                aria-label={advancedOpen ? "Hide advanced options" : "Show advanced options"}
              >
                <SlidersHorizontal size={15} />
              </Button>
            ) : null}
            {showDebugToggle ? (
              <Button
                type="button"
                variant="outline"
                className={`pm-search-btn pm-search-btn--icon ${debugOpen ? "pm-search-btn--primary" : ""}`}
                onClick={() => {
                  setDebugOpen((open) => !open);
                  setAdvancedOpen(true);
                }}
                title={debugOpen ? "Hide debug details" : "Show debug details"}
                aria-label={debugOpen ? "Hide debug details" : "Show debug details"}
              >
                <Bug size={15} />
              </Button>
            ) : null}
            {showIndexToggle ? (
              <Button
                id="search-index-panel-toggle"
                type="button"
                variant="outline"
                className={`pm-search-btn ${indexPanelOpen ? "pm-search-btn--primary" : "pm-search-btn--ghost"}`}
                onClick={onToggleIndexPanel}
                title={indexPanelOpen ? "Hide indexing tools" : "Show indexing tools"}
                aria-label={indexPanelOpen ? "Hide indexing tools" : "Show indexing tools"}
              >
                <Database size={15} />
                <span className="pm-search-btn-label">{indexing ? "Indexing" : "Index"}</span>
              </Button>
            ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {showAdvanced && advancedOpen ? (
        <div className="pm-search-advanced">
          {showPresets ? (
            <div className="pm-search-options-strip">
              <div className="pm-search-toggle-group">
              <span className="pm-search-toggle-label">Preset</span>
                <div className="pm-search-toggle-list" aria-label="Search presets">
                  {SEARCH_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`pm-search-toggle ${activePreset === preset.id ? "pm-search-toggle--active" : ""}`}
                      title={preset.description}
                      onClick={() => applyPreset(preset)}
                    >
                      {preset.title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {showContentFilters ? (
            <div className="pm-search-options-strip">
              <ListToggleGroupCompact
                label="Look in"
                idPrefix="search-content"
                options={visibleContents}
                selected={value.contents}
                labels={CONTENT_LABELS}
                titles={CONTENT_TITLES}
                onToggle={(name, enabled) => patch({ contents: toggleListValue(value.contents, name, enabled) })}
              />
            </div>
          ) : null}

          {showDebugToggle && debugOpen ? (
          <div className="pm-search-engine-details">
            <div className="pm-search-card-title">Debug</div>
            <div className="pm-search-options-strip">
              <ListToggleGroupCompact
                label="Find"
                idPrefix="search-mode"
                options={modes}
                selected={value.modes}
                labels={MODE_LABELS}
                onToggle={toggleMode}
              />
              <ListToggleGroupCompact
                label="Backend"
                idPrefix="search-backend"
                options={domains.backends}
                selected={value.backends}
                labels={BACKEND_LABELS}
                onToggle={toggleBackend}
              />
            </div>
            <div className="pm-search-advanced-grid">
              <label className="pm-search-field">
                <span className="pm-search-field-label">Inputs</span>
                <Input
                  id="search-inputs-textarea"
                  className="pm-search-field-input"
                  placeholder="Current folder"
                  value={value.inputsText}
                  onChange={(event) => patch({ inputsText: event.target.value })}
                />
              </label>
              <label className="pm-search-field">
                <span className="pm-search-field-label">Index dirs</span>
                <Input
                  id="search-index-dirs-textarea"
                  className="pm-search-field-input"
                  placeholder="Auto"
                  value={value.indexDirsText}
                  onChange={(event) => patch({ indexDirsText: event.target.value })}
                />
              </label>
            </div>
            {sessionInfo ? (
              <div id="search-session-info-card" className="pm-search-advanced-session">
                <div className="pm-search-card-title">Session Info</div>
                <div className="pm-search-muted">
                  <div id="search-current-folder">Current folder: {sessionInfo.currentFolder || "n/a"}</div>
                  <div id="search-current-file">Current file: {sessionInfo.currentFile || "n/a"}</div>
                  <div id="search-context-origin">Context origin: {sessionInfo.contextOrigin}</div>
                  <div id="search-workspace">Workspace: {sessionInfo.workspace || "n/a"}</div>
                  <div id="search-adapters">Adapters: {sessionInfo.adapters.length ? sessionInfo.adapters.join(", ") : "n/a"}</div>
                  <div id="search-stores">Stores: {sessionInfo.stores.length ? sessionInfo.stores.join(", ") : "n/a"}</div>
                  <div id="search-event-log-label">Event Log:</div>
                  <ul id="search-event-log" className="pm-search-log-list">
                    {sessionInfo.eventLog.length
                      ? sessionInfo.eventLog.map((line, index) => <li id={`search-event-log-item-${index}`} key={`${line}-${index}`}>{line}</li>)
                      : <li id="search-event-log-empty">No events</li>}
                  </ul>
                </div>
              </div>
            ) : null}
          </div>
          ) : null}
        </div>
      ) : null}      
    </form>
  );
}

function CompactToggle(props: {
  label: string;
  id?: string;
  title?: string;
  active: boolean;
  onClick: () => void;
}) {
  const { label, id, title, active, onClick } = props;
  return (
    <button
      id={id}
      type="button"
      title={title}
      onClick={onClick}
      className={`pm-search-toggle ${active ? "pm-search-toggle--active" : ""}`}
    >
      {label}
    </button>
  );
}

function ListToggleGroupCompact(props: {
  label: string;
  idPrefix: string;
  options: string[];
  selected: string[];
  labels?: Record<string, string>;
  titles?: Record<string, string>;
  onToggle: (name: string, enabled: boolean) => void;
}) {
  const { label, idPrefix, options, selected, labels = {}, titles = {}, onToggle } = props;
  return (
    <div className="pm-search-toggle-group">
      <span className="pm-search-toggle-label">{label}</span>
      <div className="pm-search-toggle-list">
        {options.map((name) => (
          <CompactToggle
            key={name}
            id={`${idPrefix}-${name}`}
            label={labels[name] ?? name}
            title={titles[name]}
            active={selected.includes(name)}
            onClick={() => onToggle(name, !selected.includes(name))}
          />
        ))}
      </div>
    </div>
  );
}
