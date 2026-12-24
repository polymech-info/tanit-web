import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { isAppFeatureEnabled } from "@/bridge/appFeatures";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { installPmViewerHost, onHostMessage, postToHost, requestReferenceInChat, requestViewerReload } from "@/bridge/hostBridge";
import { storePageEditPath, storedPageEditMatches, viewerFileChanged } from "@/bridge/pageEditSession";
import {
  useViewSurfaceBootReady,
  useViewSurfaceNavigationTarget,
  ViewSurfaceLifecycleProvider,
} from "@/bridge/viewSurfaceLifecycle";
import { isEditorEligibleHostStatus } from "@/bridge/resolveHostedTextSource";
import { onPixlwizAuthChange, type PixlwizAuthPayload } from "@pm/shared/web/hostBridge";
import { ToolbarAnchoredMenu } from "@/shell/ToolbarAnchoredMenu";
import { ViewerToolbarProvider, useViewerToolbar } from "@/shell/ViewerToolbarContext";
import {
  formatShell,
  getShellLocaleRev,
  setShellLocale,
  subscribeShellLocale,
  tShell,
} from "@/shell/i18n";
import { HostI18nProvider } from "@pm/shared/i18n/I18nContext";
import { ChevronDown, FileText, FileCode, FileSpreadsheet, FileVideo, FileBox, Globe, PenLine, Image, Newspaper, FolderOpen, MessageCirclePlus, Music, RotateCw } from "lucide-react";

// All viewer plugins are lazy — each becomes a separate chunk (viewer.[name].js).
// The chunk is fetched only when the user opens a file of that kind.
const PdfViewerPane = lazy(() =>
  import(/* webpackChunkName: "pdf" */ "@/viewers/documents/PdfViewerPane").then((m) => ({ default: m.PdfViewerPane })),
);
const OfficeCliViewerPane = lazy(() =>
  import(/* webpackChunkName: "office" */ "@/viewers/documents/OfficeCliViewerPane").then((m) => ({ default: m.OfficeCliViewerPane })),
);
const SpreadsheetViewerPane = lazy(() =>
  import(/* webpackChunkName: "spreadsheet" */ "@/viewers/documents/SpreadsheetViewerPane").then((m) => ({ default: m.SpreadsheetViewerPane })),
);
const TextViewerPane = lazy(() =>
  import(/* webpackChunkName: "text" */ "@/viewers/text/TextViewerPane").then((m) => ({ default: m.TextViewerPane })),
);
const VideoViewerPane = lazy(() =>
  import(/* webpackChunkName: "video" */ "@/viewers/video/VideoViewerPane").then((m) => ({ default: m.VideoViewerPane })),
);
const AudioViewerPane = lazy(() =>
  import(/* webpackChunkName: "audio" */ "@/viewers/audio/AudioViewerPane").then((m) => ({ default: m.AudioViewerPane })),
);
const HtmlViewerPane = lazy(() =>
  import(/* webpackChunkName: "html" */ "@/viewers/html/HtmlViewerPane").then((m) => ({ default: m.HtmlViewerPane })),
);
const ImageViewerPane = lazy(() =>
  import(/* webpackChunkName: "image" */ "@/viewers/image/ImageViewerPane").then((m) => ({ default: m.ImageViewerPane })),
);
const MonacoEditorPane = lazy(() =>
  import(/* webpackChunkName: "editor" */ "@/viewers/editor/MonacoEditorPane").then((m) => ({ default: m.MonacoEditorPane })),
);
const ThreeDViewerPane = lazy(() =>
  import(/* webpackChunkName: "threed" */ "@/viewers/three/ThreeDViewer").then((m) => ({ default: m.ThreeDViewerPane })),
);
const PageViewerPane = lazy(() =>
  import(/* webpackChunkName: "userpages" */ "@/pages/PageViewerPane").then((m) => ({ default: m.PageViewerPane })),
);
const MarkdownViewer = lazy(() =>
  import(/* webpackChunkName: "markdown" */ "@/viewers/markdown/MarkdownViewer").then((m) => ({ default: m.MarkdownViewer })),
);

function defaultViewerKind() {
  if (typeof window !== "undefined") {
    const path = window.location.pathname.replace(/\/+$/, "");
    const params = new URLSearchParams(window.location.search);
    if (path === "/viewer/page" || params.get("viewer") === "page") return "page";
  }
  return "markdown";
}

function PluginSuspense({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
          {formatShell(tShell("loadingViewer"), label)}
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

const defaultStatus: ViewerWebStatus = {
  selection: [],
  folder: "",
  viewerKind: defaultViewerKind(),
  features: {},
};

type ViewerKind = string;

interface ViewerOption {
  id: ViewerKind;
  label: string;
  icon: React.ReactNode;
  description?: string;
}

function viewerOptions(): ViewerOption[] {
  const options: ViewerOption[] = [
    { id: "markdown", label: tShell("viewerMarkdown"), icon: <FileText className="h-3.5 w-3.5" />, description: tShell("viewerMarkdownDesc") },
    { id: "text", label: tShell("viewerText"), icon: <FileCode className="h-3.5 w-3.5" />, description: tShell("viewerTextDesc") },
    { id: "pdf", label: tShell("viewerPdf"), icon: <FileText className="h-3.5 w-3.5" />, description: tShell("viewerPdfDesc") },
    ...(isAppFeatureEnabled("FEATURE_OFFICECLI_VIEWER")
      ? [{ id: "office", label: tShell("viewerOffice"), icon: <FileText className="h-3.5 w-3.5" />, description: tShell("viewerOfficeDesc") }]
      : []),
    { id: "spreadsheet", label: tShell("viewerSpreadsheet"), icon: <FileSpreadsheet className="h-3.5 w-3.5" />, description: tShell("viewerSpreadsheetDesc") },
    { id: "audio", label: tShell("viewerAudio"), icon: <Music className="h-3.5 w-3.5" />, description: tShell("viewerAudioDesc") },
    { id: "video", label: tShell("viewerVideo"), icon: <FileVideo className="h-3.5 w-3.5" />, description: tShell("viewerVideoDesc") },
    { id: "image", label: tShell("viewerImage"), icon: <Image className="h-3.5 w-3.5" />, description: tShell("viewerImageDesc") },
    { id: "html", label: tShell("viewerHtml"), icon: <Globe className="h-3.5 w-3.5" />, description: tShell("viewerHtmlDesc") },
    { id: "page", label: tShell("viewerPage"), icon: <Newspaper className="h-3.5 w-3.5" />, description: tShell("viewerPageDesc") },
    { id: "three", label: tShell("viewer3d"), icon: <FileBox className="h-3.5 w-3.5" />, description: tShell("viewer3dDesc") },
    { id: "openscad", label: tShell("viewerOpenscad"), icon: <FileBox className="h-3.5 w-3.5" />, description: tShell("viewerOpenscadDesc") },
    { id: "editor", label: tShell("viewerEditor"), icon: <PenLine className="h-3.5 w-3.5" />, description: tShell("viewerEditorDesc") },
  ];
  return options;
}

const PREFER_EDITOR_FOR_TEXT_KEY = "pm-viewer-prefer-editor-text";

function readPreferEditorForText(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(PREFER_EDITOR_FOR_TEXT_KEY) === "1";
}

function readPageEditMode(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("edit") === "1" || params.get("edit") === "true";
}

function readUrlTheme(): "dark" | "light" | "system" | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("theme");
  return value === "dark" || value === "light" || value === "system" ? value : null;
}

function resolveSystemTheme(): "dark" | "light" {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

/** Host kind with optional default-to-editor preference for editable source files. */
function resolveHostViewerKind(status: ViewerWebStatus, preferEditorForText: boolean): string {
  const kind = status.viewerKind || defaultViewerKind();
  if (kind !== "page" && preferEditorForText && isEditorEligibleHostStatus(status)) return "editor";
  return kind;
}

export function ViewerApp() {
  return (
    <ViewSurfaceLifecycleProvider>
      <HostI18nProvider>
        <ViewerToolbarProvider>
          <ViewerAppInner />
        </ViewerToolbarProvider>
      </HostI18nProvider>
    </ViewSurfaceLifecycleProvider>
  );
}

function ViewerAppInner() {
  useViewSurfaceBootReady();
  // Re-render toolbar copy when host locale changes.
  useSyncExternalStore(subscribeShellLocale, getShellLocaleRev, () => 0);
  const [status, setStatus] = useState<ViewerWebStatus>(defaultStatus);
  const [fontExtraPt, setFontExtraPt] = useState(0);
  const [manualKind, setManualKind] = useState<ViewerKind | null>(null);
  const [pageEditMode, setPageEditMode] = useState(readPageEditMode);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownAnchorRef = useRef<HTMLDivElement>(null);
  const [auth, setAuth] = useState<PixlwizAuthPayload | undefined>();
  // Global "default editable files to the editor" preference. Honored when set
  // (drives the host-kind default below); the toolbar button is a separate
  // per-file toggle and no longer mutates this. A dedicated setting UI is future.
  const [preferEditorForText] = useState(readPreferEditorForText);

  // Track the last selection path so we can distinguish a same-file reload
  // (tool write) from a genuine navigation to a new file.
  const lastSelectionPathRef = useRef("");
  // Path for which we've already honored the host's one-shot `requestEditor`
  // intent, so a later same-file re-push (e.g. OpenSCAD compile-done) doesn't yank
  // the user back into the editor after they've toggled it off.
  const editorRequestedPathRef = useRef("");
  const pageEditModeRef = useRef(pageEditMode);
  pageEditModeRef.current = pageEditMode;

  const applyPageEditMode = (next: boolean) => {
    pageEditModeRef.current = next;
    setPageEditMode(next);
    storePageEditPath(next ? lastSelectionPathRef.current : "");
  };

  useEffect(() => {
    installPmViewerHost({
      setStatus: (s) => {
        const newPath = Array.isArray(s.selection) && s.selection.length > 0
          ? s.selection[0]
          : "";
        const previousPath = lastSelectionPathRef.current;
        if (newPath) lastSelectionPathRef.current = newPath;
        setStatus({
          ...defaultStatus,
          ...s,
          selection: Array.isArray(s.selection) ? s.selection : [],
          viewerKind: s.viewerKind || defaultStatus.viewerKind,
          features:
            s.features !== undefined && s.features !== null && typeof s.features === "object"
              ? { ...defaultStatus.features, ...s.features }
              : defaultStatus.features,
        });
        // Only reset the manual viewer override when navigating to a different file.
        // Same-file reloads and document remounts keep page edit mode.
        if (viewerFileChanged(previousPath, newPath)) {
          setManualKind(null);
          pageEditModeRef.current = false;
          setPageEditMode(false);
          storePageEditPath("");
          editorRequestedPathRef.current = "";
        } else if (newPath && storedPageEditMatches(newPath) && !pageEditModeRef.current) {
          pageEditModeRef.current = true;
          setPageEditMode(true);
        }
        // Host asked to start this file in the editor (`--edit` / `edit`). The
        // natural previewer is loaded in this same status, so the editor is an
        // overlay; honor the intent once per file (it arrives on a follow-up flush
        // after the natural load).
        if (s.features?.requestEditor && newPath && editorRequestedPathRef.current !== newPath) {
          editorRequestedPathRef.current = newPath;
          setManualKind("editor");
        }
      },
      setLocale: (tag: string) => setShellLocale(tag),
      setFontExtraPt: (n: number) => setFontExtraPt(Number.isFinite(n) ? n : 0),
    });
  }, []);

  // Manual override wins; otherwise host kind (text → editor when preference is on).
  const hostKind = resolveHostViewerKind(status, preferEditorForText);
  const effectiveKind = manualKind || hostKind || defaultStatus.viewerKind;
  const hostEditorEligible = isEditorEligibleHostStatus(status);
  const currentPath = Array.isArray(status.selection) && status.selection.length > 0
    ? status.selection[0]
    : "";

  useViewSurfaceNavigationTarget(currentPath, effectiveKind || "text");

  const editorActive = effectiveKind === "editor";
  const pageEditorActive = effectiveKind === "page" && pageEditMode;
  const editButtonActive = editorActive || pageEditorActive;
  const canOpenEditor = effectiveKind === "page" || hostEditorEligible || editorActive;
  const editButtonTip = pageEditorActive
    ? tShell("editingPageTip")
    : editorActive
      ? tShell("editingEditorTip")
      : effectiveKind === "page"
        ? tShell("openPageEditorTip")
        : tShell("openFileEditorTip");

  // The previewer to fall back to when leaving the editor: the host always loads
  // and reports the natural previewer in `viewerKind`, so we pin that explicitly
  // (overriding any global prefer-editor default for this file).
  const defaultViewerForFile = (): ViewerKind =>
    (status.viewerKind && status.viewerKind !== "editor"
      ? status.viewerKind
      : defaultViewerKind()) as ViewerKind;

  // Per-file editor toggle. "Open in editor" overlays Monaco on the current
  // (editable) file; "Editing" returns to the natural previewer instantly — its
  // data was loaded alongside, so there is no reload. This is a per-file action.
  const toggleEditor = () => {
    if (effectiveKind === "page") {
      applyPageEditMode(!pageEditModeRef.current);
      return;
    }
    if (editorActive) {
      setManualKind(defaultViewerForFile());
      return;
    }
    if (!hostEditorEligible) return;
    setManualKind("editor");
  };

  // Notify the Win32 host when the editor is active so it can suppress
  // centre-preview arrow-key navigation (which would steal cursor movement).
  useEffect(() => {
    postToHost({ t: "vw_editor_mode", active: effectiveKind === "editor" || pageEditMode });
  }, [effectiveKind, pageEditMode]);

  // Apply host theme to <html> so Tailwind dark: classes activate.
  // Mirrors Win32 CViewerWebPanel::PushThemeToWeb — host is authoritative.
  // In browser dev, ?theme=dark|light|system provides a lightweight override.
  useEffect(() => {
    const hostTheme = status.features?.theme;
    const theme = hostTheme === "dark" || hostTheme === "light" ? hostTheme : readUrlTheme();
    const resolvedTheme = theme === "system" || theme === null ? resolveSystemTheme() : theme;
    document.documentElement.classList.toggle("dark", resolvedTheme === "dark");
    document.documentElement.classList.toggle("light", resolvedTheme === "light");
  }, [status.features?.theme]);

  // Log when the host confirms a file was reloaded because an agent tool wrote it.
  useEffect(() => {
    return onHostMessage((data) => {
      if (data.t !== "vw_tool_file_reloaded") return;
      const p = typeof data.path === "string" ? data.path : "";
      const name = p.replace(/\\/g, "/").split("/").pop() ?? p;
      console.info(`[viewer] reloaded by agent tool: ${name}`, p);
    });
  }, []);

  // Auth state pushed by Win32 host on login/logout and on connect.
  // Uses the centralized CWebViewManager::BroadcastAuthUpdate() path so all
  // web surfaces share one source of truth without viewer-specific plumbing.
  useEffect(() => onPixlwizAuthChange(setAuth), []);
  const basePt = 14 + (Math.min(4, Math.max(0, fontExtraPt)) - 2);
  
  // All viewers now use edge-to-edge layout with unified toolbar
  const edgeToEdgeShell = true;
  const showToolbar = status.features?.showToolbar !== false;
  const { actions: viewerToolbarActions, secondary: viewerToolbarSecondary } = useViewerToolbar();

  const options = viewerOptions();
  const currentOption = options.find((v) => v.id === effectiveKind) || options[0];
  const fileName =
    status.features?.hostedFileName ||
    status.selection?.[0]?.split(/[/\\]/).pop() ||
    tShell("viewerFallbackTitle");
  const loadLabel = currentOption.label;

  let body: ReactNode;
  if (effectiveKind === "three" || effectiveKind === "openscad") {
    body = (
      <PluginSuspense label={loadLabel}>
        <ThreeDViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "pdf") {
    body = (
      <PluginSuspense label={loadLabel}>
        <PdfViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "office") {
    body = (
      <PluginSuspense label={loadLabel}>
        <OfficeCliViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "video") {
    body = (
      <PluginSuspense label={loadLabel}>
        <VideoViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "audio") {
    body = (
      <PluginSuspense label={loadLabel}>
        <AudioViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "image") {
    body = (
      <PluginSuspense label={loadLabel}>
        <ImageViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "spreadsheet") {
    body = (
      <PluginSuspense label={loadLabel}>
        <SpreadsheetViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "text") {
    body = (
      <PluginSuspense label={loadLabel}>
        <TextViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "html") {
    body = (
      <PluginSuspense label={loadLabel}>
        <HtmlViewerPane status={status} />
      </PluginSuspense>
    );
  } else if (effectiveKind === "page") {
    body = (
      <PluginSuspense label={loadLabel}>
        <PageViewerPane
          key={currentPath}
          status={status}
          auth={auth}
          editMode={pageEditMode}
          onEditModeChange={applyPageEditMode}
        />
      </PluginSuspense>
    );
  } else if (effectiveKind === "editor") {
    body = (
      <PluginSuspense label={loadLabel}>
        <MonacoEditorPane status={status} />
      </PluginSuspense>
    );
  } else {
    body = (
      <PluginSuspense label={loadLabel}>
        <MarkdownViewer status={status} />
      </PluginSuspense>
    );
  }
  //style={{ fontSize: `${basePt}px` }}
  return (
    <div
      className={
        "flex h-full min-h-0 min-h-dvh flex-1 flex-col bg-slate-50 text-slate-900 antialiased dark:bg-[#101010] dark:text-zinc-200"
      }
      data-automation-id="viewer-app"
    >
      {/* Global Toolbar */}
      {showToolbar && (
      <div className="flex shrink-0 flex-col border-b border-slate-200 shadow-sm dark:border-surface-mute/50 dark:bg-[#232323]">
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-slate-900 dark:text-zinc-200">
        {/* Left: File info */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded">
            {currentOption.icon}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{fileName}</div>
          </div>
        </div>

        {/* Center: Viewer mode selector + text→editor default */}
        <div className="flex items-center gap-2">
          <div className="relative" ref={dropdownAnchorRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-200 dark:hover:bg-surface-dimmed"
            >
              <span className="flex items-center gap-1.5">
                {currentOption.icon}
                {currentOption.label}
              </span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${dropdownOpen ? "rotate-180" : ""}`} />
            </button>

            {dropdownOpen ? (
              <div className="fixed inset-0 z-40" onClick={() => setDropdownOpen(false)} />
            ) : null}
            <ToolbarAnchoredMenu
              open={dropdownOpen}
              anchorRef={dropdownAnchorRef}
              className="pm-toolbar-menu w-48 overflow-x-hidden overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg dark:border-surface-mute/50 dark:bg-surface-dimmed"
            >
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {tShell("selectViewer")}
              </div>
              {options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    setManualKind(option.id);
                    if (option.id !== "page") applyPageEditMode(false);
                    setDropdownOpen(false);
                  }}
                  className={`flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-white/10 ${
                    effectiveKind === option.id ? "bg-blue-50/70 text-blue-700 dark:bg-white/10 dark:text-zinc-100" : ""
                  }`}
                >
                  <span className="flex h-4 w-4 items-center justify-center opacity-70">
                    {option.icon}
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium">{option.label}</span>
                    {option.description && (
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {option.description}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </ToolbarAnchoredMenu>
          </div>

          {canOpenEditor ? (
          <button
            type="button"
            aria-pressed={editButtonActive}
            title={editButtonTip}
            aria-label={editButtonTip}
            onClick={toggleEditor}
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border transition-colors ${
              editButtonActive
                ? "border-blue-500 bg-blue-50/80 text-blue-700 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-200"
                : "border-slate-300 text-slate-700 hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
            }`}
          >
            <PenLine className="h-3.5 w-3.5" />
          </button>
          ) : null}
        </div>

        {/* Right: viewer actions + host shortcuts */}
        <div className="flex shrink-0 items-center gap-2 text-xs text-slate-700 dark:text-slate-400">
          {viewerToolbarActions ? (
            <div className="flex items-center gap-1.5 border-r border-slate-200 pr-2 dark:border-surface-mute/50">
              {viewerToolbarActions}
            </div>
          ) : null}
          <button
            type="button"
            title={currentPath ? tShell("reloadViewer") : tShell("reloadViewerGeneric")}
            aria-label={tShell("reloadViewer")}
            onClick={() => requestViewerReload()}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-300  text-slate-700 transition-colors hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={currentPath ? tShell("revealInExplorer") : tShell("revealInExplorerGeneric")}
            aria-label={tShell("revealInExplorer")}
            onClick={() => postToHost({ t: "vw_reveal_in_explorer" })}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-300  text-slate-700 transition-colors hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
          >
            <FolderOpen className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={currentPath ? tShell("referenceInChat") : tShell("referenceInChatGeneric")}
            aria-label={tShell("referenceInChat")}
            onClick={() => requestReferenceInChat(currentPath)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-300  text-slate-700 transition-colors hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
          >
            <MessageCirclePlus className="h-3.5 w-3.5" />
          </button>
          {status.features?.hostedFileSizeBytes && (
            <span>{(status.features.hostedFileSizeBytes / 1024).toFixed(1)} KB</span>
          )}
        </div>
      </div>
      {viewerToolbarSecondary ? (
        <div className="border-t border-slate-200 dark:border-surface-mute/50">
          {viewerToolbarSecondary}
        </div>
      ) : null}
      </div>
      )}

      {/* Content area — data-automation-id surfaces viewerKind to UIA (used by test-url-schemes-ui.mjs) */}
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden ${edgeToEdgeShell ? "p-0" : "p-2"}`}
        data-automation-id={`viewer-kind-${effectiveKind}`}
      >
        {body}
      </div>
    </div>
  );
}
