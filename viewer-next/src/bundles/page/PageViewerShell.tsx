import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { installPmViewerHost, postToHost } from "@/bridge/hostBridge";
import { storePageEditPath, storedPageEditMatches, viewerFileChanged } from "@/bridge/pageEditSession";
import {
  useViewSurfaceBootReady,
  useViewSurfaceNavigationTarget,
  ViewSurfaceLifecycleProvider,
  rejectHostStatusIfKindMismatch,
} from "@/bridge/viewSurfaceLifecycle";
import { isEditorEligibleHostStatus } from "@/bridge/resolveHostedTextSource";
import {
  onPixlwizAuthChange,
  type PixlwizAuthPayload,
} from "@pm/shared/web/hostBridge";
import { HostI18nProvider } from "@pm/shared/i18n/I18nContext";
import { PageViewerPane } from "@/pages/PageViewerPane";

const MonacoEditorPane = lazy(() =>
  import(/* webpackChunkName: "editor" */ "@/viewers/editor/MonacoEditorPane").then((m) => ({
    default: m.MonacoEditorPane,
  })),
);

const defaultStatus: ViewerWebStatus = {
  selection: [],
  folder: "",
  viewerKind: "page",
  features: {},
};

function readPageEditMode(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("edit") === "1" || params.get("edit") === "true";
}

function PageViewerShellInner() {
  useViewSurfaceBootReady();
  const [status, setStatus] = useState<ViewerWebStatus>(defaultStatus);
  const [pageEditMode, setPageEditMode] = useState(readPageEditMode);
  const [sourceEditorActive, setSourceEditorActive] = useState(false);
  const [auth, setAuth] = useState<PixlwizAuthPayload | undefined>();
  const lastSelectionPathRef = useRef("");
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
        if (rejectHostStatusIfKindMismatch(s, ["page"])) return;
        const newPath = Array.isArray(s.selection) && s.selection.length > 0 ? s.selection[0] : "";
        const previousPath = lastSelectionPathRef.current;
        if (newPath) lastSelectionPathRef.current = newPath;
        setStatus({
          ...defaultStatus,
          ...s,
          viewerKind: "page",
          selection: Array.isArray(s.selection) ? s.selection : [],
          features:
            s.features !== undefined && s.features !== null && typeof s.features === "object"
              ? { ...defaultStatus.features, ...s.features }
              : defaultStatus.features,
        });
        // Same-file status flushes and document remounts (empty → path) must not
        // drop edit mode. A real navigation to another file does.
        if (viewerFileChanged(previousPath, newPath)) {
          setSourceEditorActive(false);
          applyPageEditMode(false);
          editorRequestedPathRef.current = "";
        } else if (newPath && storedPageEditMatches(newPath) && !pageEditModeRef.current) {
          applyPageEditMode(true);
        }
        if (s.features?.requestEditor && newPath && editorRequestedPathRef.current !== newPath) {
          editorRequestedPathRef.current = newPath;
          setSourceEditorActive(true);
        }
      },
    });
  }, []);

  const currentPath = Array.isArray(status.selection) && status.selection.length > 0 ? status.selection[0] : "";
  const effectiveKind = sourceEditorActive ? "editor" : "page";
  useViewSurfaceNavigationTarget(currentPath, effectiveKind);

  useEffect(() => {
    postToHost({ t: "vw_editor_mode", active: sourceEditorActive || pageEditMode });
  }, [
    sourceEditorActive,
    pageEditMode,
    effectiveKind,
    currentPath,
    status.features?.showToolbar,
    status.features?.editable,
    status.features?.requestEditor,
    auth?.logged_in,
    auth?.app_user_id,
  ]);

  useEffect(() => onPixlwizAuthChange(setAuth), []);

  useEffect(() => {
    const hostTheme = status.features?.theme;
    const theme = hostTheme === "dark" || hostTheme === "light" ? hostTheme : null;
    const resolved =
      theme ??
      (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light");
    document.documentElement.classList.toggle("dark", resolved === "dark");
    document.documentElement.classList.toggle("light", resolved === "light");
  }, [status.features?.theme]);

  const showSourceEditor = sourceEditorActive && isEditorEligibleHostStatus(status);

  return (
    <div
      className="flex h-full min-h-0 min-h-dvh flex-1 flex-col bg-slate-50 text-slate-900 antialiased dark:bg-[#101010] dark:text-zinc-200"
      data-automation-id="viewer-page-app"
      data-viewer-kind={effectiveKind}
    >
      {showSourceEditor ? (
        <Suspense
          fallback={
            <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
              Loading editor…
            </div>
          }
        >
          <MonacoEditorPane status={status} />
        </Suspense>
      ) : (
        <PageViewerPane
          status={status}
          auth={auth}
          editMode={pageEditMode}
          onEditModeChange={applyPageEditMode}
        />
      )}
    </div>
  );
}

export function PageViewerShell() {
  return (
    <ViewSurfaceLifecycleProvider>
      <HostI18nProvider>
        <PageViewerShellInner />
      </HostI18nProvider>
    </ViewSurfaceLifecycleProvider>
  );
}
