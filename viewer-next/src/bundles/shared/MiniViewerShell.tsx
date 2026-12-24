import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { installPmViewerHost, onHostMessage, postToHost, requestReferenceInChat, requestViewerReload } from "@/bridge/hostBridge";
import { isEditorEligibleHostStatus } from "@/bridge/resolveHostedTextSource";
import {
  useViewSurfaceBootReady,
  useViewSurfaceNavigationTarget,
  ViewSurfaceLifecycleProvider,
  rejectHostStatusIfKindMismatch,
} from "@/bridge/viewSurfaceLifecycle";
import { ToolbarAnchoredMenu } from "@/shell/ToolbarAnchoredMenu";
import { ViewerToolbarProvider, useViewerToolbar } from "@/shell/ViewerToolbarContext";
import { ChevronDown, FolderOpen, MessageCirclePlus, PenLine, RotateCw } from "lucide-react";

const MonacoEditorPane = lazy(() =>
  import(/* webpackChunkName: "editor" */ "@/viewers/editor/MonacoEditorPane").then((m) => ({
    default: m.MonacoEditorPane,
  })),
);

export type MiniViewerOption = {
  id: string;
  label: string;
  icon: ReactNode;
  description?: string;
};

export type MiniViewerShellProps = {
  automationId: string;
  defaultViewerKind: string;
  options: MiniViewerOption[];
  renderBody: (effectiveKind: string, status: ViewerWebStatus) => ReactNode;
  resolveHostKind?: (status: ViewerWebStatus) => string;
  /** When set, stale status from other bundles is ignored. Include preview kinds only (not "editor"). */
  acceptedHostKinds?: readonly string[];
  /** Show Monaco overlay + "Open in editor" for non-binary files (`features.editable`). */
  enableEditor?: boolean;
  logTag?: string;
};

const editorOption: MiniViewerOption = {
  id: "editor",
  label: "Editor",
  icon: <PenLine className="h-3.5 w-3.5" />,
  description: "Monaco code / text editor",
};

function MiniViewerShellInner({
  automationId,
  defaultViewerKind,
  options,
  renderBody,
  resolveHostKind,
  acceptedHostKinds,
  enableEditor = false,
  logTag = "viewer",
}: MiniViewerShellProps) {
  const defaultStatus: ViewerWebStatus = {
    selection: [],
    folder: "",
    viewerKind: defaultViewerKind,
    features: {},
  };

  useViewSurfaceBootReady();
  const [status, setStatus] = useState<ViewerWebStatus>(defaultStatus);
  const [manualKind, setManualKind] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownAnchorRef = useRef<HTMLDivElement>(null);
  const lastSelectionPathRef = useRef("");
  const editorRequestedPathRef = useRef("");

  useEffect(() => {
    installPmViewerHost({
      setStatus: (s) => {
        if (acceptedHostKinds?.length && rejectHostStatusIfKindMismatch(s, acceptedHostKinds)) return;
        const newPath = Array.isArray(s.selection) && s.selection.length > 0 ? s.selection[0] : "";
        const fileChanged = newPath !== lastSelectionPathRef.current;
        lastSelectionPathRef.current = newPath;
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
        if (fileChanged) {
          setManualKind(null);
          editorRequestedPathRef.current = "";
        }
        if (
          enableEditor &&
          s.features?.requestEditor &&
          newPath &&
          editorRequestedPathRef.current !== newPath
        ) {
          editorRequestedPathRef.current = newPath;
          setManualKind("editor");
        }
      },
    });
  }, [acceptedHostKinds, defaultViewerKind, enableEditor]);

  const hostKind = resolveHostKind ? resolveHostKind(status) : status.viewerKind || defaultViewerKind;
  const effectiveKind = manualKind || hostKind;
  const hostEditorEligible = enableEditor && isEditorEligibleHostStatus(status);
  const currentPath = Array.isArray(status.selection) && status.selection.length > 0 ? status.selection[0] : "";

  useViewSurfaceNavigationTarget(currentPath, effectiveKind);

  const editorActive = enableEditor && effectiveKind === "editor";
  const canOpenEditor = hostEditorEligible || editorActive;

  const defaultViewerForFile = () => hostKind;

  const toggleEditor = () => {
    if (!enableEditor) return;
    if (editorActive) {
      setManualKind(defaultViewerForFile());
      return;
    }
    if (!hostEditorEligible) return;
    setManualKind("editor");
  };

  useEffect(() => {
    if (!enableEditor) return;
    postToHost({ t: "vw_editor_mode", active: effectiveKind === "editor" });
  }, [effectiveKind, enableEditor]);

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

  useEffect(() => {
    return onHostMessage((data) => {
      if (data.t !== "vw_tool_file_reloaded") return;
      const p = typeof data.path === "string" ? data.path : "";
      const name = p.replace(/\\/g, "/").split("/").pop() ?? p;
      console.info(`[${logTag}] reloaded by agent tool: ${name}`, p);
    });
  }, [logTag]);

  const { actions: viewerToolbarActions, secondary: viewerToolbarSecondary } = useViewerToolbar();
  const pickerOptions = enableEditor && canOpenEditor ? [...options, editorOption] : options;
  const currentOption =
    (editorActive ? editorOption : pickerOptions.find((v) => v.id === effectiveKind)) || options[0];
  const fileName = status.features?.hostedFileName || status.selection?.[0]?.split(/[/\\]/).pop() || "Viewer";
  const showToolbar = status.features?.showToolbar !== false;
  const showKindPicker = pickerOptions.length > 1;

  let body: ReactNode;
  if (editorActive) {
    body = (
      <PluginSuspense label="editor">
        <MonacoEditorPane status={status} />
      </PluginSuspense>
    );
  } else {
    body = renderBody(effectiveKind, status);
  }

  return (
    <div
      className="flex h-full min-h-0 min-h-dvh flex-1 flex-col bg-slate-50 text-slate-900 antialiased dark:bg-[#101010] dark:text-zinc-200"
      data-automation-id={automationId}
    >
      {showToolbar ? (
        <div className="flex shrink-0 flex-col border-b border-slate-200 shadow-sm dark:border-surface-mute/50 dark:bg-[#232323]">
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-slate-900 dark:text-zinc-200">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded">{currentOption.icon}</div>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{fileName}</div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {showKindPicker ? (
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
                      Select viewer
                    </div>
                    {pickerOptions.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setManualKind(option.id);
                          setDropdownOpen(false);
                        }}
                        className={`flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-white/8 ${
                          effectiveKind === option.id
                            ? "bg-blue-50/70 text-blue-700 dark:bg-white/10 dark:text-zinc-100"
                            : ""
                        }`}
                      >
                        <span className="flex h-4 w-4 items-center justify-center opacity-70">{option.icon}</span>
                        <div className="flex min-w-0 flex-col">
                          <span className="font-medium">{option.label}</span>
                          {option.description ? (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {option.description}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    ))}
                  </ToolbarAnchoredMenu>
                </div>
              ) : null}

              {canOpenEditor ? (
                <button
                  type="button"
                  aria-pressed={editorActive}
                  title={
                    editorActive
                      ? "Editing in the code editor (click to return to the preview)"
                      : "Open this file in the code editor"
                  }
                  aria-label={
                    editorActive
                      ? "Editing in the code editor (click to return to the preview)"
                      : "Open this file in the code editor"
                  }
                  onClick={toggleEditor}
                  className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                    editorActive
                      ? "border-blue-500 bg-blue-50/80 text-blue-700 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-200"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
                  }`}
                >
                  <PenLine className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2 text-xs text-slate-700 dark:text-slate-400">
              {viewerToolbarActions ? (
                <div className="flex items-center gap-1.5 border-r border-slate-200 pr-2 dark:border-surface-mute/50">
                  {viewerToolbarActions}
                </div>
              ) : null}
              <button
                type="button"
                title={currentPath ? "Reload current file" : "Reload current viewer file"}
                aria-label="Reload current file"
                onClick={() => requestViewerReload()}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={currentPath ? "Reveal current file in Explorer" : "Reveal current viewer file in Explorer"}
                aria-label="Reveal current file in Explorer"
                onClick={() => postToHost({ t: "vw_reveal_in_explorer" })}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={currentPath ? "Reference current file in Chat" : "Reference current viewer file in Chat"}
                aria-label="Reference current file in Chat"
                onClick={() => requestReferenceInChat(currentPath)}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed"
              >
                <MessageCirclePlus className="h-3.5 w-3.5" />
              </button>
              {status.features?.hostedFileSizeBytes ? (
                <span>{(status.features.hostedFileSizeBytes / 1024).toFixed(1)} KB</span>
              ) : null}
              {status.features?.threeFileSizeBytes ? (
                <span>{(status.features.threeFileSizeBytes / 1024).toFixed(1)} KB</span>
              ) : null}
            </div>
          </div>
          {viewerToolbarSecondary ? (
            <div className="border-t border-slate-200 dark:border-surface-mute/50">{viewerToolbarSecondary}</div>
          ) : null}
        </div>
      ) : null}

      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
        data-automation-id={`viewer-kind-${effectiveKind}`}
      >
        {body}
      </div>
    </div>
  );
}

export function MiniViewerShell(props: MiniViewerShellProps) {
  return (
    <ViewSurfaceLifecycleProvider>
      <ViewerToolbarProvider>
        <MiniViewerShellInner {...props} />
      </ViewerToolbarProvider>
    </ViewSurfaceLifecycleProvider>
  );
}

export function PluginSuspense({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
          Loading {label}…
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
