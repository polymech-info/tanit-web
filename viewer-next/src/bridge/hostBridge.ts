import { ENGINE } from "@/bridge/engine";
import {
  attachHostMessageListener,
  hasWebviewHost,
  postToHost as sharedPostToHost,
  type HostMessage,
  type ViewerLocateRequest,
} from "@pm/shared/web/hostBridge";

/**
 * Win32 host calls `window.pmViewer.setStatus({ selection, folder, viewerKind, … })`.
 * Add fields only in sync with `viewer_web_contract.hpp` + `CViewerWebPanel::FlushContextToWeb`.
 */
export type ViewerWebStatus = {
  selection: string[];
  folder: string;
  viewerKind?: string;
  /** Monotonic host request identifier; echoed by viewer surface lifecycle messages. */
  requestEpoch?: number;
  /** Identifier for the WebView document targeted by this status. */
  documentEpoch?: number;
  /** Host-driven flags — keep in sync with `viewer_web_contract.hpp` + `FlushContextToWeb`. */
  features?: {
    /** Raw UTF-8 markdown when the host renders client-side (WebView2 + react-markdown). */
    markdownText?: string;
    /** Base URL for resolving relative links/images (e.g. markdown assets vhost + `/`). */
    markdownBaseUrl?: string;
    /** Legacy: full HTTPS URL of server-generated markdown HTML (iframe). */
    markdownEmbedUrl?: string;
    /** HTTPS URL of the model file (markdown assets vhost → file parent folder). */
    threeModelUrl?: string;
    threeFileName?: string;
    threeFileSizeBytes?: number;
    threeMaxBytes?: number;
    /** Host-side validation (e.g. file too large for in-web preview). */
    threeError?: string;
    /** Raw OpenSCAD source text for parameter parsing in the OpenSCAD viewer. */
    openscadSourceText?: string;
    /** PDF / spreadsheet / audio / video / image / plain-text: HTTPS URL on markdown-assets vhost (file parent folder). */
    hostedFileUrl?: string;
    /** Plain-text / page JSON from host; when set, skip `fetch(hostedFileUrl)`. */
    hostedFileText?: string;
    hostedFileName?: string;
    hostedFileSizeBytes?: number;
    hostedFileMaxBytes?: number;
    hostedFileError?: string;
    /** Office reader markdown. Spreadsheets also send `officeCells`. */
    officeMarkdown?: string;
    officeCells?: Array<{ sheet?: string; ref?: string; value?: string }>;
    /** True after the host read finishes, including an empty document. */
    officeReady?: boolean;
    officeFileName?: string;
    officeSourceKind?: "docx" | "xlsx" | "pptx" | "odt" | "ods" | "odp" | string;
    officeError?: string;
    /** Host theme: 'dark' | 'light' — drives default viewer theme before user override. */
    theme?: "dark" | "light";
    /**
     * Whether the current file can be opened in the built-in code editor (any
     * non-binary file: SVG, DXF/SCAD, JSON, markdown-as-source, …). Computed by
     * the host (`pmui::is_editor_eligible`); when present it is authoritative and
     * the web should not re-derive editability from the file extension.
     */
    editable?: boolean;
    /**
     * One-shot intent from the host (`--edit` / `edit` command): start this file in
     * the editor. The host still loads the natural previewer (so its data is
     * present in this same status), so the editor is an overlay — toggling it off
     * returns to `viewerKind` instantly, client-side. Applied once per file load.
     */
    requestEditor?: boolean;
    /** Canonical host locate request; consumers deduplicate by requestId. */
    locate?: ViewerLocateRequest;
    /**
     * When `false`, the viewer's top toolbar (kind picker, edit button, stats) is hidden.
     * Default: `true` (shown). Set by the host via `CViewerWebPanel::SetShowToolbar(false)`.
     */
    showToolbar?: boolean;
    /** Latest pending ChangeStore record for the open path (metadata only). */
    pendingChange?: {
      id?: string;
      session_id?: string;
      tool?: string;
      state?: string;
      plus?: number;
      minus?: number;
      pending_count?: number;
    };
  } & Record<string, unknown>;
};

export type ViewerHostApi = {
  setStatus: (s: ViewerWebStatus) => void;
  setLocale?: (tag: string) => void;
  setFontExtraPt?: (n: number) => void;
};

export type ViewerStatusEpoch = Readonly<{
  requestEpoch?: number;
  documentEpoch?: number;
  key: string;
}>;

const viewerStatusEpochListeners = new Set<() => void>();
const initialDocumentEpoch = (() => {
  if (typeof window === "undefined") return undefined;
  const raw = new URLSearchParams(window.location.search).get("pmEpoch");
  if (raw == null) return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
})();
let viewerStatusEpoch: ViewerStatusEpoch =
  initialDocumentEpoch === undefined
    ? { key: "\n" }
    : { documentEpoch: initialDocumentEpoch, key: `\n${initialDocumentEpoch}` };

/** Path from the last accepted `setStatus.selection[0]` (for lifecycle race diagnostics). */
let lastAcceptedViewerSelectionPath = "";
// Diag (vhost / folder-switch media hang):
// /** Folder from the last accepted `setStatus.folder`. */
// let lastAcceptedViewerFolder = "";

function statusEpoch(status: ViewerWebStatus): ViewerStatusEpoch {
  const requestEpoch = Number.isFinite(status.requestEpoch) ? status.requestEpoch : undefined;
  const documentEpoch = Number.isFinite(status.documentEpoch) ? status.documentEpoch : undefined;
  return {
    ...(requestEpoch !== undefined ? { requestEpoch } : {}),
    ...(documentEpoch !== undefined ? { documentEpoch } : {}),
    key: `${requestEpoch ?? ""}\n${documentEpoch ?? ""}`,
  };
}

function acceptViewerStatusEpoch(status: ViewerWebStatus): void {
  const next = statusEpoch(status);
  const sel0 = typeof status.selection?.[0] === "string" ? status.selection[0] : "";
  // Diag (vhost / folder-switch media hang):
  // const folder = typeof status.folder === "string" ? status.folder : "";
  // if (folder && lastAcceptedViewerFolder && folder !== lastAcceptedViewerFolder) {
  //   postViewerWebHostLog(
  //     "warn",
  //     `[bridge] FOLDER-CHANGE reqEpoch=${status.requestEpoch ?? "(none)"} ` +
  //       `prev="${lastAcceptedViewerFolder}" next="${folder}" sel0=${sel0 || "(none)"} ` +
  //       `hostedUrl=${typeof status.features?.hostedFileUrl === "string" ? status.features.hostedFileUrl : "(none)"}`,
  //   );
  // }
  // lastAcceptedViewerFolder = folder;
  lastAcceptedViewerSelectionPath = sel0;
  if (next.key === viewerStatusEpoch.key) return;
  viewerStatusEpoch = next;
  viewerStatusEpochListeners.forEach((listener) => listener());
}

function viewerStatusIsCurrent(status: ViewerWebStatus): boolean {
  const nextRequest = status.requestEpoch;
  const currentRequest = viewerStatusEpoch.requestEpoch;
  return (
    !Number.isFinite(nextRequest) ||
    !Number.isFinite(currentRequest) ||
    (nextRequest as number) >= (currentRequest as number)
  );
}

/** Epoch pair from the latest `setStatus` successfully accepted by the viewer shell. */
export function getViewerStatusEpoch(): ViewerStatusEpoch {
  return viewerStatusEpoch;
}

/** Latest accepted centre selection path (`setStatus.selection[0]`), or empty. */
export function getLastAcceptedViewerSelectionPath(): string {
  return lastAcceptedViewerSelectionPath;
}

/** Subscribe to accepted viewer status epoch changes. */
export function subscribeViewerStatusEpoch(listener: () => void): () => void {
  viewerStatusEpochListeners.add(listener);
  return () => viewerStatusEpochListeners.delete(listener);
}

declare global {
  interface Window {
    pmViewer?: ViewerHostApi;
  }
}

export function installPmViewerHost(api: ViewerHostApi): void {
  const wrappedApi: ViewerHostApi = {
    ...api,
    setStatus: (s: ViewerWebStatus) => {
      if (!viewerStatusIsCurrent(s)) {
        postViewerWebHostLog(
          "warn",
          `[bridge] dropped stale setStatus requestEpoch=${s.requestEpoch ?? "(none)"} current=${viewerStatusEpoch.requestEpoch ?? "(none)"}`,
        );
        return;
      }
      // Diag (vhost / folder-switch media hang):
      // const locate = s.features?.locate;
      // const locateLine =
      //   locate && typeof locate === "object" && locate.primary && typeof locate.primary === "object"
      //     ? locate.primary.kind === "text"
      //       ? `text:L${locate.primary.range?.start?.line ?? "?"}`
      //       : locate.primary.kind === "pdf"
      //         ? `pdf:P${locate.primary.page ?? "?"}`
      //         : "?"
      //     : "(none)";
      // const sel0 = typeof s.selection?.[0] === "string" ? s.selection[0] : "";
      // postViewerWebHostLog(
      //   "warn",
      //   `[bridge] setStatus kind=${s.viewerKind ?? "(none)"} folder="${s.folder ?? ""}" sel=${s.selection?.length ?? 0} ` +
      //     `sel0=${sel0 || "(none)"} reqEpoch=${s.requestEpoch ?? "(none)"} docEpoch=${s.documentEpoch ?? "(none)"} ` +
      //     `hostedUrl=${s.features?.hostedFileUrl ?? "(none)"} hostedErr=${s.features?.hostedFileError ?? "(none)"} ` +
      //     `locate=${locateLine} requestEditor=${s.features?.requestEditor ? "1" : "0"}`,
      // );
      api.setStatus(s);
      acceptViewerStatusEpoch(s);
    },
  };
  window.pmViewer = wrappedApi;
  (window as unknown as { __PM_MARKDOWN_ENGINE?: string }).__PM_MARKDOWN_ENGINE = ENGINE;
  postViewerWebHostLog("warn", `[bridge] installPmViewerHost — engine=${ENGINE}`);
}

type VwConsoleLevel = "warn" | "error";

/**
 * Same JSON shape as the injected console bridge in `ViewerWebPanel.cpp` (`t: "vw_console"`).
 * Native host forwards to the C++ `vw_console` bridge → default logger (`vweb_log_warn` / `vweb_log_error`).
 */
export function postViewerWebHostLog(level: VwConsoleLevel, msg: string): void {
  if (!hasWebviewHost()) return;
  const clipped = msg.length > 1800 ? msg.slice(0, 1800) : msg;
  sharedPostToHost({ t: "vw_console", level, msg: clipped });
}

export const VIEWER_RELOAD_EVENT = "pm-viewer-reload";

/** Add the current viewer file to chat context (`vw_reference_in_chat`). */
export function requestReferenceInChat(path?: string): void {
  const trimmed = typeof path === "string" ? path.trim() : "";
  postToHost(trimmed ? { t: "vw_reference_in_chat", path: trimmed } : { t: "vw_reference_in_chat" });
}

/** Ask the host to reload the current centre viewer file from disk. */
export function requestViewerReload(): void {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(VIEWER_RELOAD_EVENT));
  postToHost({ t: "vw_reload" });
  if (!hasWebviewHost() && typeof window !== "undefined")
    window.location.reload();
}

/** Post any JSON message to the Win32 host (`PostWebMessageAsString`). No-op outside WebView2. */
export function postToHost(msg: Record<string, unknown>): void {
  const epoch = getViewerStatusEpoch();
  sharedPostToHost({
    ...(epoch.requestEpoch !== undefined ? { requestEpoch: epoch.requestEpoch } : {}),
    ...(epoch.documentEpoch !== undefined ? { documentEpoch: epoch.documentEpoch } : {}),
    ...msg,
  });
}

/** Subscribe to messages posted from the Win32 host. Returns a cleanup function. */
export function onHostMessage(listener: (data: Record<string, unknown>) => void): () => void {
  return attachHostMessageListener({
    onMessage: (message: HostMessage) => listener(message as Record<string, unknown>),
  });
}

// Re-export shared host primitives so viewer code and widgets share one bridge surface.
export {
  attachHostMessageListener,
  callHostFolderContextGet,
  callHostFolderList,
  callAiGatewayBalanceGet,
  callAiGatewaySpendGet,
  callAiGatewaySpendLogsGet,
  callAiGatewaySpendRollupGet,
  callPixlwizAuthGet,
  callPixlwizCreditGet,
  hasWebviewHost,
  installPolyMechHostApi,
  onPixlwizAuthChange,
  onPixlwizCreditChange,
  openProtocolUri,
  startAppFullscreen,
  stopAppFullscreen,
  toggleAppFullscreen,
} from "@pm/shared/web/hostBridge";

export type {
  FullscreenChromeOptions,
  HostFolderContextReply,
  HostFolderListEntry,
  HostFolderListReply,
  HostFolderListRequest,
} from "@pm/shared/web/hostBridge";
export {
  parseChangesUpdated,
  requestPendingChange,
  resolvePendingChange,
} from "@pm/shared/web/changesBridge";
export type {
  ChangesGetResult,
  ChangesResolveResult,
  ChangesUpdatedEvent,
  PendingChangeSummary,
} from "@pm/shared/web/changesBridge";
