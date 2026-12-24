import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  attachHostMessageListener,
  callSearchAdaptersGet,
  callSearchCancel,
  callSearchConfigGet,
  callSearchStoresGet,
  callSearchThumbnailGet,
  hasWebviewHost,
  installPolyMechHostApi,
  peekLastHostTheme,
  type HostSearchEvent,
} from "@pm/shared/web/hostBridge";
import {
  DEFAULT_SEARCH_DOMAINS,
  DEFAULT_SEARCH_OPTIONS,
  FILE_NAME_SEARCH_OPTIONS,
  type SearchConfigDomains,
  type SearchOptionsValue,
} from "@pm/shared/search/searchOptionsModel";
import type { SearchIndexOptionsValue } from "@pm/shared/search/SearchIndexOptions";
import { SearchWidget, type SearchHit } from "@pm/shared/search/SearchWidget";
import { collectDisplayRoots } from "@pm/shared/search/searchPathDisplay";
import type { ViewerLocateRequest, ViewerTextRange } from "@pm/shared/viewer/locate";
import {
  buildSearchInputsFromScopes,
  buildSearchScopesFromPresets,
  folderPathsFromPresets,
  parseTypeaheadPresets,
  type TypeaheadPreset,
} from "@pm/shared/search/typeaheadPresets";

import "@/search.css";
import "@/styles-app.css";
import "@pm/shared/search/search-widget.css";

import {
  displayPath,
  isInstallOrBuildOutputDir,
  patchIndexOptionsFromHost,
  patchOptionsFromHost,
  pickCurrentFile,
  pickCurrentFolder,
  resolveWorkspaceFallback,
  safeLocalStorageGet,
  safeLocalStorageSet,
  type HostContextView,
} from "@/searchAppHelpers";
import { useSearchSession } from "@/hooks/useSearchSession";
import { useSearchIndexing } from "@/hooks/useSearchIndexing";

type PrototypeTheme = "light" | "dark";
type SearchUiVariant = "full" | "overlay";

const HOSTED_BY_NATIVE = hasWebviewHost();
const THEME_STORAGE_KEY = "search-theme";

const DEFAULT_INDEX_OPTIONS: SearchIndexOptionsValue = {
  inputsText: "", content: "any", backend: "vector", indexPolicy: "same-dir",
  indexDirText: "", adapter: "", fingerprint: "cheap", model: "", threads: 4,
  gpuLayers: -1, metaPrompt: "", reindex: false,
};

function readUrlParam(name: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

function readThemeFromUrl(): PrototypeTheme | null {
  const param = readUrlParam("theme");
  if (param === "dark" || param === "light") return param;
  return null;
}

function readUiVariantFromUrl(): SearchUiVariant {
  const param = readUrlParam("variant");
  return param === "overlay" ? "overlay" : "full";
}

function postHostClose() {
  try {
    const wv = (window as unknown as { chrome?: { webview?: { postMessage?: (m: string) => void } } }).chrome?.webview;
    wv?.postMessage?.(JSON.stringify({ t: "cweb_close" }));
  } catch {
    /* ignore */
  }
}

function themeFromHostPayload(rawTheme: unknown): PrototypeTheme | null {
  if (rawTheme === "dark" || rawTheme === "light") return rawTheme;
  if (!rawTheme || typeof rawTheme !== "object" || Array.isArray(rawTheme)) return null;
  const record = rawTheme as Record<string, unknown>;
  if (record.mode === "dark" || record.mode === "light") return record.mode;
  if (typeof record.dark === "boolean") return record.dark ? "dark" : "light";
  if (typeof record.windows_dark_os === "boolean") return record.windows_dark_os ? "dark" : "light";
  return null;
}

function readInitialTheme(isOverlay: boolean): PrototypeTheme {
  const fromUrl = readThemeFromUrl();
  if (fromUrl) return fromUrl;

  // Hosted / overlay: follow the host only — never localStorage (shared WebView2
  // profile often still has a leftover "search-theme=dark" from prototype runs).
  if (HOSTED_BY_NATIVE || isOverlay) {
    const peeked = peekLastHostTheme();
    if (peeked) {
      const fromHost = themeFromHostPayload(peeked.theme);
      if (fromHost) return fromHost;
    }
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  return safeLocalStorageGet(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
}

function applyHostThemeCssVars(value: unknown) {
  if (typeof document === "undefined" || !value || typeof value !== "object" || Array.isArray(value)) return;
  const cssVars = (value as Record<string, unknown>).cssVars;
  if (!cssVars || typeof cssVars !== "object" || Array.isArray(cssVars)) return;
  for (const [key, raw] of Object.entries(cssVars)) {
    if (!key.startsWith("--pm-cweb-") || typeof raw !== "string") continue;
    document.documentElement.style.setProperty(key, raw);
  }
}

function applyHostTheme(rawTheme: unknown, setTheme: (t: PrototypeTheme) => void) {
  if (rawTheme && typeof rawTheme === "object" && !Array.isArray(rawTheme)) {
    applyHostThemeCssVars(rawTheme);
  }
  const next = themeFromHostPayload(rawTheme);
  if (next) setTheme(next);
}

function useHostPreferredTheme(enabled: boolean, setTheme: (t: PrototypeTheme) => void) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setTheme(query.matches ? "dark" : "light");
    apply();
    query.addEventListener?.("change", apply);
    return () => query.removeEventListener?.("change", apply);
  }, [enabled, setTheme]);
}

function normalizeSearchEvent(event: HostSearchEvent, message: Record<string, unknown>): HostSearchEvent {
  if (event && typeof event === "object" && !Array.isArray(event) && ("event" in event || "taskId" in event)) {
    return event;
  }
  return message as HostSearchEvent;
}

function normalizedWindowsPath(path?: string): string {
  return String(path || "").replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

function isValidTextRange(range: ViewerTextRange | undefined): range is ViewerTextRange {
  if (!range) return false;
  const { start, end } = range;
  if (![start.line, start.column, end.line, end.column].every((value) => Number.isInteger(value) && value >= 1)) {
    return false;
  }
  return end.line > start.line || (end.line === start.line && end.column >= start.column);
}

function isTextSearchHit(hit: SearchHit): boolean {
  if (!hit.path || /\.pdf$/i.test(hit.path) || hit.source === "adapter-grep") return false;
  const kind = String(hit.contentType || hit.kind || "").toLowerCase();
  return !["pdf", "image", "document", "office", "catalog"].includes(kind);
}

function primaryTextRange(hit: SearchHit): ViewerTextRange | undefined {
  if (isValidTextRange(hit.range)) return hit.range;
  if (!Number.isInteger(hit.line) || (hit.line ?? 0) < 1) return undefined;
  const column = Number.isInteger(hit.column) && (hit.column ?? 0) >= 1 ? hit.column! : 1;
  return {
    start: { line: hit.line!, column },
    end: { line: hit.line!, column },
  };
}

export function SearchApp() {
  const pm = useMemo(() => installPolyMechHostApi(), []);
  const uiVariant = useMemo(() => readUiVariantFromUrl(), []);
  const isOverlay = uiVariant === "overlay";
  const [hostedByNative, setHostedByNative] = useState(HOSTED_BY_NATIVE);
  const [theme, setTheme] = useState<PrototypeTheme>(() => readInitialTheme(isOverlay));
  const [options, setOptions] = useState<SearchOptionsValue>(
    isOverlay ? FILE_NAME_SEARCH_OPTIONS : DEFAULT_SEARCH_OPTIONS,
  );
  const [indexOptions, setIndexOptions] = useState<SearchIndexOptionsValue>(DEFAULT_INDEX_OPTIONS);
  const [domains, setDomains] = useState<SearchConfigDomains>(DEFAULT_SEARCH_DOMAINS);
  const [adapters, setAdapters] = useState<string[]>([]);
  const [stores, setStores] = useState<string[]>([]);
  const [groupBy, setGroupBy] = useState<"folder" | "source">("folder");
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [focusToken, setFocusToken] = useState(() => (isOverlay ? 1 : 0));
  const [typeaheadPresets, setTypeaheadPresets] = useState<TypeaheadPreset[]>([]);
  // Overlay must wait for hostSearch (folder + bookmarks) — launch.cwd is often the
  // install/build output tree and must not be searched as the project root.
  const [hostContextReady, setHostContextReady] = useState(!isOverlay || !HOSTED_BY_NATIVE);
  const installDir = (() => {
    const paths = pm.systemContext?.paths;
    if (paths && typeof paths === "object" && !Array.isArray(paths)) {
      const dir = (paths as Record<string, unknown>).installDir;
      if (typeof dir === "string") return dir;
    }
    const launch = pm.systemContext?.launch;
    if (launch && typeof launch === "object" && !Array.isArray(launch)) {
      const dir = (launch as Record<string, unknown>).installDir;
      if (typeof dir === "string") return dir;
    }
    return "";
  })();
  const [hostContext, setHostContext] = useState<HostContextView>(() => {
    const launchCwd = pm.args().cwd || "";
    const folder = pm.context.folder || "";
    const workspace = resolveWorkspaceFallback(folder, "", launchCwd, installDir)
      || (pm.context.workspace && !isInstallOrBuildOutputDir(pm.context.workspace, installDir)
        ? pm.context.workspace
        : "");
    return {
      selection: [...pm.context.selection],
      explorerSelection: [...pm.context.explorerSelection],
      contextExtra: [...pm.context.contextExtra],
      folder,
      workspace,
      path: "",
    };
  });

  const appendLog = useCallback((line: string) => {
    setEventLog((prev) => [`${new Date().toLocaleTimeString()} ${line}`, ...prev].slice(0, 16));
  }, []);

  useHostPreferredTheme(!hostedByNative && !isOverlay, setTheme);

  // Same scope rules as chat typeahead: cwd + folder bookmarks from host presets.
  const searchScopes = useMemo(() => {
    const file = pickCurrentFile(hostContext);
    let folder = pickCurrentFolder(hostContext, file);
    if (isInstallOrBuildOutputDir(folder, installDir)) folder = "";
    return buildSearchScopesFromPresets(folder, typeaheadPresets);
  }, [hostContext, installDir, typeaheadPresets]);
  const defaultSearchInputs = useMemo(
    () => buildSearchInputsFromScopes(searchScopes),
    [searchScopes],
  );
  // Display roots include bookmarks nested under cwd (skipped as search inputs).
  const pathRoots = useMemo(() => {
    const file = pickCurrentFile(hostContext);
    let folder = pickCurrentFolder(hostContext, file);
    if (isInstallOrBuildOutputDir(folder, installDir)) folder = "";
    return collectDisplayRoots([
      folder,
      hostContext.workspace,
      ...folderPathsFromPresets(typeaheadPresets),
    ]);
  }, [hostContext, installDir, typeaheadPresets]);

  const session = useSearchSession({
    pm: pm as Parameters<typeof useSearchSession>[0]["pm"],
    options,
    hostContext,
    theme,
    hostedByNative,
    appendLog,
    defaultSearchInputs,
    // Overlay defaults to FILE_NAME_SEARCH_OPTIONS; Contents pill can add grep.
    surface: isOverlay ? "search-overlay" : "search-app",
    searchReady: !isOverlay || hostContextReady,
  });

  const indexing = useSearchIndexing({
    pm: pm as Parameters<typeof useSearchIndexing>[0]["pm"],
    indexOptions,
    hostContext,
    theme,
    appendLog,
    onStoresRefresh: setStores,
  });
  const pendingHostIndexStartRef = (indexing as unknown as { _pendingHostIndexStartRef: React.MutableRefObject<SearchIndexOptionsValue | null> })._pendingHostIndexStartRef;

  // ─── Theme persistence (standalone only) ──────────────────────────────────
  useEffect(() => {
    if (hostedByNative || isOverlay) return;
    safeLocalStorageSet(THEME_STORAGE_KEY, theme);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("theme", theme);
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, [hostedByNative, isOverlay, theme]);

  useEffect(() => {
    const cls = `xblox-theme-${theme}` as const;
    document.documentElement.classList.add(cls);
    document.documentElement.classList.remove(theme === "dark" ? "xblox-theme-light" : "xblox-theme-dark");
    return () => document.documentElement.classList.remove(cls);
  }, [theme]);

  // ─── Host theme push (replays last theme if it arrived before mount) ──────
  useEffect(() => {
    if (!hostedByNative && !isOverlay) return;
    return attachHostMessageListener({
      onTheme: (rawTheme) => applyHostTheme(rawTheme, setTheme),
    });
  }, [hostedByNative, isOverlay]);

  // ─── Webview host detection polling ──────────────────────────────────────
  useEffect(() => {
    if (hostedByNative) return;
    const deadline = Date.now() + 2_000;
    const timer = window.setInterval(() => {
      if (hasWebviewHost()) { setHostedByNative(true); window.clearInterval(timer); }
      else if (Date.now() > deadline) { window.clearInterval(timer); }
    }, 50);
    return () => window.clearInterval(timer);
  }, [hostedByNative]);

  // ─── Context sync ─────────────────────────────────────────────────────────
  useEffect(() => {
    return pm.onContextChange((ctx) => {
      setHostContext({
        selection: [...ctx.selection],
        explorerSelection: [...ctx.explorerSelection],
        contextExtra: [...ctx.contextExtra],
        folder: ctx.folder || "",
        workspace: ctx.workspace || pm.args().cwd || "",
        path: "",
      });
    });
  }, [pm]);

  // ─── Host message handler ─────────────────────────────────────────────────
  useEffect(() => {
    return pm.host.onMessage((message) => {
      const kind = typeof message.kind === "string" ? message.kind : "";
      if (kind === "hostSearchOptions") {
        const patch = patchOptionsFromHost((message as Record<string, unknown>).options);
        if (Object.keys(patch).length) {
          setOptions((prev) => ({ ...prev, ...patch }));
          appendLog("search options updated from host");
        }
        return;
      }
      if (kind === "hostSearchIndex") {
        const rawOptions = (message as Record<string, unknown>).options;
        if (rawOptions && typeof rawOptions === "object" && !Array.isArray(rawOptions)
          && (rawOptions as Record<string, unknown>).cancel === true) {
          const taskId = indexing.activeIndexTaskId;
          if (taskId) {
            void callSearchCancel(pm.host.rpc as Parameters<typeof callSearchCancel>[0], { taskId });
            appendLog(`index cancel requested from host: ${taskId}`);
          }
          return;
        }
        const { patch, start } = patchIndexOptionsFromHost(rawOptions);
        if (Object.keys(patch).length || start) {
          indexing.setIndexPanelOpen(true);
          setIndexOptions((prev) => {
            const next = { ...prev, ...patch };
            if (start && pendingHostIndexStartRef) pendingHostIndexStartRef.current = next;
            return next;
          });
          appendLog(start ? "index options updated from host; start requested" : "index options updated from host");
        }
        return;
      }
      if (kind !== "hostSearch" && kind !== "hostSearchContext") return;
      const selection = Array.isArray(message.selection)
        ? message.selection.filter((v): v is string => typeof v === "string") : [];
      const folder = typeof message.folder === "string" ? message.folder : "";
      const path = typeof message.path === "string" ? message.path : "";
      const workspace = resolveWorkspaceFallback(folder, path, pm.args().cwd || "", installDir);
      setHostContext((prev) => ({
        selection, explorerSelection: selection, contextExtra: prev.contextExtra,
        folder,
        // Prefer host folder/path; never keep a stale install/build-output workspace.
        workspace: workspace || prev.workspace,
        path,
      }));
      if ("typeahead_presets" in message) {
        const presets = parseTypeaheadPresets(message.typeahead_presets);
        setTypeaheadPresets(presets);
        appendLog(`typeahead presets: ${presets.length} (cwd + bookmarks)`);
      }
      setHostContextReady(true);
    });
  }, [appendLog, indexing, installDir, isOverlay, pendingHostIndexStartRef, pm]);

  // ─── Focus shortcut / overlay Esc ─────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isOverlay && event.key === "Escape") {
        event.preventDefault();
        postHostClose();
        return;
      }
      // Docked panel only: Ctrl+Space focuses the query. Overlay toggle is the
      // native app shortcut (togglesearchoverlay) — do not steal it here.
      if (!isOverlay && (event.metaKey || event.ctrlKey) && event.code === "Space") {
        event.preventDefault();
        setFocusToken((v) => v + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOverlay]);

  // Overlay: focus the query field once the host surface is ready.
  useEffect(() => {
    if (!isOverlay) return;
    setFocusToken((v) => v + 1);
  }, [isOverlay, hostedByNative]);

  // ─── Config + adapters + stores fetch ────────────────────────────────────
  useEffect(() => {
    if (!pm.host.available) return;
    let cancelled = false;
    (async () => {
      const [cfg, adapterRes, storesRes] = await Promise.all([
        callSearchConfigGet(pm.host.rpc as Parameters<typeof callSearchConfigGet>[0]),
        callSearchAdaptersGet(pm.host.rpc as Parameters<typeof callSearchAdaptersGet>[0]),
        callSearchStoresGet(pm.host.rpc as Parameters<typeof callSearchStoresGet>[0]),
      ]);
      if (cancelled) return;
      if (cfg.ok && cfg.data?.domains && typeof cfg.data.domains === "object") {
        const d = cfg.data.domains as Record<string, unknown>;
        const stringDomain = (plural: string, singular: string, fallback: string[]) => {
          const value = Array.isArray(d[plural]) ? d[plural] : d[singular];
          return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : fallback;
        };
        setDomains({
          contents: stringDomain("contents", "content", DEFAULT_SEARCH_DOMAINS.contents),
          modes: stringDomain("modes", "mode", DEFAULT_SEARCH_DOMAINS.modes),
          backends: stringDomain("backends", "backend", DEFAULT_SEARCH_DOMAINS.backends),
          sorts: stringDomain("sorts", "sort", DEFAULT_SEARCH_DOMAINS.sorts) as SearchConfigDomains["sorts"],
        });
      }
      if (adapterRes.ok) {
        const rows = Array.isArray(adapterRes.data?.adapters) ? adapterRes.data.adapters : [];
        setAdapters(rows.map((e) => (e && typeof e === "object" ? (e as Record<string, unknown>).id : undefined)).filter((id): id is string => typeof id === "string"));
      }
      if (storesRes.ok) {
        const rows = Array.isArray(storesRes.data?.stores) ? storesRes.data.stores : [];
        setStores(rows.map((e) => (e && typeof e === "object" ? (e as Record<string, unknown>).path : undefined)).filter((p): p is string => typeof p === "string"));
      }
    })().catch((err: unknown) => appendLog(`failed to fetch search config: ${String(err)}`));
    return () => { cancelled = true; };
  }, [appendLog, pm.host]);

  // ─── Stores refresh on context change ────────────────────────────────────
  useEffect(() => {
    if (!pm.host.available) return;
    const currentFile = pickCurrentFile(hostContext);
    const currentFolder = pickCurrentFolder(hostContext, currentFile);
    if (!currentFolder) return;
    let cancelled = false;
    void callSearchStoresGet(pm.host.rpc as Parameters<typeof callSearchStoresGet>[0], { roots: [currentFolder] }).then((res) => {
      if (cancelled || !res.ok) return;
      const rows = Array.isArray(res.data?.stores) ? res.data.stores : [];
      setStores(rows.filter((e) => e && typeof e === "object" && (e as Record<string, unknown>).ok === true).map((e) => (e as Record<string, unknown>).path).filter((p): p is string => typeof p === "string"));
    }).catch((err: unknown) => appendLog(`failed to fetch stores: ${String(err)}`));
    return () => { cancelled = true; };
  }, [appendLog, hostContext, pm.host]);

  // ─── Unified search/index event listener ─────────────────────────────────
  useEffect(() => {
    return pm.host.onSearchEvent((event, message) => {
      const payload = normalizeSearchEvent(event, message as unknown as Record<string, unknown>);
      const taskId = typeof payload.taskId === "string" ? payload.taskId : "";
      const eventName = typeof payload.event === "string" ? payload.event : "";
      if (!eventName) return;
      const taskKind = typeof payload.taskKind === "string" ? payload.taskKind : "";
      const isIndexEvent = taskKind === "index" || eventName.startsWith("index-");
      if (isIndexEvent) {
        indexing.handleIndexEvent(eventName, taskId, payload as Record<string, unknown>);
      } else {
        session.handleSearchEvent(eventName, taskId, payload as Record<string, unknown>);
      }
    });
  }, [indexing, session, pm.host]);

  // ─── Derived context ──────────────────────────────────────────────────────
  const currentFile = pickCurrentFile(hostContext);
  const currentFolder = pickCurrentFolder(hostContext, currentFile);
  const contextOrigin = hostContext.explorerSelection.length
    ? "explorer"
    : hostContext.selection.length || hostContext.contextExtra.length || hostContext.path || hostContext.folder
      ? "startup/context" : "none";

  const loadThumbnail = useCallback(async (path: string) => {
    const reply = await callSearchThumbnailGet(pm.host.rpc as Parameters<typeof callSearchThumbnailGet>[0], { path, size: 96 });
    return reply.ok ? reply.data?.dataUrl || null : null;
  }, [pm.host.rpc]);

  const openHit = useCallback((hit: SearchHit) => {
    if (!hit?.path) return;
    const primaryRange = isTextSearchHit(hit) ? primaryTextRange(hit) : undefined;
    if (primaryRange) {
      const pathKey = normalizedWindowsPath(hit.path);
      const rangeKey = (range: ViewerTextRange) =>
        `${range.start.line}:${range.start.column}-${range.end.line}:${range.end.column}`;
      const primaryKey = rangeKey(primaryRange);
      const seen = new Set<string>([primaryKey]);
      const highlights: ViewerLocateRequest["highlights"] = [];
      const candidates = [hit, ...session.hits.filter((candidate) => candidate !== hit)];
      for (const candidate of candidates) {
        if (highlights.length >= 256) break;
        if (!isTextSearchHit(candidate) || normalizedWindowsPath(candidate.path) !== pathKey) continue;
        const ranges = candidate.ranges?.length ? candidate.ranges : [primaryTextRange(candidate)];
        for (const range of ranges) {
          if (highlights.length >= 256) break;
          if (!isValidTextRange(range)) continue;
          const key = rangeKey(range);
          if (!seen.add(key)) continue;
          highlights.push({ kind: "text", range });
        }
      }
      const request: ViewerLocateRequest = {
        targetPath: hit.path,
        primary: { kind: "text", range: primaryRange },
        highlights,
        mode: "decorate",
      };
      pm.openPathInternal(hit.path, request);
    } else {
      pm.openPathInternal(hit.path);
    }
    if (isOverlay) postHostClose();
  }, [isOverlay, pm, session.hits]);

  const revealHit = useCallback((path: string) => {
    if (!path) return;
    pm.revealPathInExplorer(path);
  }, [pm]);

  const openFolder = useCallback((path: string) => {
    if (!path) return;
    pm.openFolderInExplorer(path);
  }, [pm]);

  const referenceHitInChat = useCallback((path: string) => {
    if (!path) return;
    if (pm.host.available) { pm.host.post({ t: "vw_reference_in_chat", path }); return; }
    pm.addContextPaths([path]);
  }, [pm]);

  return (
    <main
      id="search-app-root"
      className={`xblox-app xblox-theme-${theme} pm-search-app ${
        hostedByNative ? "xblox-app--host search-app--host" : "xblox-app--standalone search-app--standalone"
      }${isOverlay ? " search-app--overlay" : ""}`}
    >
      <div className="pm-search-shell">
        <div className="pm-search-layout">
          <div className="pm-search-main">
            <SearchWidget
              preset={isOverlay ? "minimal" : "full"}
              featureOverrides={isOverlay ? {
                showToolbar: true,
                showQueryInput: true,
                showQueryToggles: false,
                showInlineCaseMatch: false,
                showInlineWordMatch: false,
                showInlineRegex: false,
                showPillToolbar: true,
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
              } : undefined}
              search={{
                options,
                domains,
                running: session.running,
                hits: session.hits,
                selectedIndex: session.selectedIndex,
                taskId: session.activeTaskId,
                statusText: session.statusText,
                basePath: currentFolder || hostContext.workspace,
                pathRoots,
                sort: options.sort,
                groupBy: isOverlay ? undefined : groupBy,
                totalAvailable: session.totalMatches,
                onOptionsChange: setOptions,
                onSubmitSearch: () => void session.startSearch(true),
                onCancelSearch: session.running ? () => void session.cancelSearch() : undefined,
                onSelectIndex: session.setSelectedIndex,
                onActivateHit: openHit,
                onSortChange: (sort) => setOptions((prev) => ({ ...prev, sort: sort as SearchOptionsValue["sort"] })),
                onGroupByChange: setGroupBy,
                onLoadMore: session.hits.length < session.totalMatches && !session.running ? session.loadMore : undefined,
              }}
              index={isOverlay ? undefined : {
                options: indexOptions,
                adapters,
                currentFolder,
                currentFile,
                progress: indexing.indexProgress,
                indexing: indexing.indexing,
                panelOpen: indexing.indexPanelOpen,
                onTogglePanel: () => indexing.setIndexPanelOpen((open) => !open),
                onOptionsChange: setIndexOptions,
                onSubmit: () => void indexing.startIndex(),
                onCancel: indexing.indexing ? () => void indexing.cancelIndex() : undefined,
              }}
              results={{
                onOpenInExplorer: isOverlay ? () => {} : revealHit,
                onOpenFolder: isOverlay ? () => {} : openFolder,
                onReferenceInChat: isOverlay ? () => {} : referenceHitInChat,
                onLoadThumbnail: isOverlay ? async () => null : loadThumbnail,
              }}
              session={{
                disableHostActions: !hostedByNative,
                requestFocusToken: focusToken,
                foundStores: isOverlay ? [] : stores,
                info: {
                  currentFolder: displayPath(currentFolder, hostContext.workspace) || "",
                  currentFile: displayPath(currentFile, currentFolder || hostContext.workspace) || "",
                  contextOrigin,
                  workspace: displayPath(hostContext.workspace, hostContext.workspace) || hostContext.workspace || "",
                  adapters: isOverlay ? [] : adapters,
                  stores: isOverlay ? [] : stores.map((store) => displayPath(store, currentFolder || hostContext.workspace)),
                  eventLog: isOverlay ? [] : eventLog,
                },
              }}
              extras={isOverlay ? { typeahead: true } : undefined}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
