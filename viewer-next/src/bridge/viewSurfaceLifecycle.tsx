import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { ViewerLocateRequest } from "@pm/shared/viewer/locate";
import type { ViewSurfaceMessage, ViewSurfacePhase } from "@pm/shared/viewer/surfaceLifecycle";
import { viewSurfaceMessageKey } from "@pm/shared/viewer/surfaceLifecycle";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import {
  // Diag (vhost / folder-switch media hang):
  // getLastAcceptedViewerSelectionPath,
  getViewerStatusEpoch,
  postToHost,
  // postViewerWebHostLog,
  subscribeViewerStatusEpoch,
  type ViewerStatusEpoch,
} from "@/bridge/hostBridge";
import {
  useViewerLocate,
} from "@/bridge/useViewerLocate";

type LocateApply = (request: ViewerLocateRequest) => boolean | Promise<boolean>;

export type ViewSurfaceFailedArgs = {
  reason: string;
  detail?: string;
  path?: string;
  kind?: string;
};

type ViewSurfaceLifecycleContextValue = {
  reportReady: () => void;
  reportNavigating: (path: string, kind: string) => number;
  reportReadyNavigated: (args: {
    path: string;
    kind: string;
    locateRequestId?: string;
  }) => void;
  reportFailed: (args: ViewSurfaceFailedArgs) => void;
  currentGeneration: () => number;
  epochKey: string;
};

const ViewSurfaceLifecycleContext = createContext<ViewSurfaceLifecycleContextValue | null>(null);

const lastFailedKeyRef = { current: "" };

function postViewSurface(
  phase: ViewSurfacePhase,
  epoch: ViewerStatusEpoch,
  fields: Omit<
    Parameters<typeof viewSurfaceMessageKey>[0],
    "phase" | "requestEpoch" | "documentEpoch"
  > = {},
): void {
  postToHost({
    t: "vw_view_surface",
    phase,
    ...(epoch.requestEpoch !== undefined ? { requestEpoch: epoch.requestEpoch } : {}),
    ...(epoch.documentEpoch !== undefined ? { documentEpoch: epoch.documentEpoch } : {}),
    ...(fields.generation !== undefined ? { generation: fields.generation } : {}),
    ...(fields.path ? { path: fields.path } : {}),
    ...(fields.kind ? { kind: fields.kind } : {}),
    ...(fields.locateRequestId ? { locateRequestId: fields.locateRequestId } : {}),
    ...(fields.reason ? { reason: fields.reason } : {}),
    ...(fields.detail ? { detail: fields.detail } : {}),
  });
}

/** Post `view-failed` once per unique failure key for the current epoch. */
export function reportViewFailed(args: ViewSurfaceFailedArgs): void {
  const epoch = getViewerStatusEpoch();
  const message: ViewSurfaceMessage = {
    t: "vw_view_surface",
    phase: "view-failed",
    ...(epoch.requestEpoch !== undefined ? { requestEpoch: epoch.requestEpoch } : {}),
    ...(epoch.documentEpoch !== undefined ? { documentEpoch: epoch.documentEpoch } : {}),
    reason: args.reason,
    detail: args.detail,
    path: args.path,
    kind: args.kind,
  };
  const key = viewSurfaceMessageKey(message);
  if (lastFailedKeyRef.current === key) return;
  lastFailedKeyRef.current = key;
  postViewSurface("view-failed", epoch, {
    reason: args.reason,
    detail: args.detail,
    path: args.path,
    kind: args.kind,
  });
}

/** Drop host status when this shell cannot render the requested viewer kind. */
export function rejectHostStatusIfKindMismatch(
  status: ViewerWebStatus,
  allowedKinds: readonly string[],
): boolean {
  const kind = status.viewerKind;
  if (!kind || allowedKinds.includes(kind)) return false;
  reportViewFailed({
    reason: "kind_mismatch",
    kind,
    path: status.selection?.[0],
    detail: `shell accepts ${allowedKinds.join("|")}; host sent ${kind}`,
  });
  return true;
}

export function ViewSurfaceLifecycleProvider({ children }: { children: ReactNode }) {
  const generationRef = useRef(0);
  const readyPostedRef = useRef(false);
  const lastNavigatedKeyRef = useRef("");
  const epochKey = useSyncExternalStore(
    subscribeViewerStatusEpoch,
    () => getViewerStatusEpoch().key,
    () => getViewerStatusEpoch().key,
  );
  const generationEpochKeyRef = useRef(epochKey);

  const scopeToCurrentEpoch = useCallback((): ViewerStatusEpoch => {
    const epoch = getViewerStatusEpoch();
    if (generationEpochKeyRef.current !== epoch.key) {
      generationEpochKeyRef.current = epoch.key;
      generationRef.current = 0;
      lastNavigatedKeyRef.current = "";
      lastFailedKeyRef.current = "";
    }
    return epoch;
  }, []);

  const reportReady = useCallback(() => {
    if (readyPostedRef.current) return;
    readyPostedRef.current = true;
    postViewSurface("view-ready", scopeToCurrentEpoch());
  }, [scopeToCurrentEpoch]);

  const reportNavigating = useCallback((path: string, kind: string) => {
    const epoch = scopeToCurrentEpoch();
    generationRef.current += 1;
    lastNavigatedKeyRef.current = "";
    const generation = generationRef.current;
    postViewSurface("view-navigating", epoch, { generation, path, kind });
    return generation;
  }, [scopeToCurrentEpoch]);

  const reportReadyNavigated = useCallback(
    ({ path, kind, locateRequestId }: { path: string; kind: string; locateRequestId?: string }) => {
      const epoch = scopeToCurrentEpoch();
      const message: ViewSurfaceMessage = {
        t: "vw_view_surface",
        phase: "view-ready-navigated",
        ...(epoch.requestEpoch !== undefined ? { requestEpoch: epoch.requestEpoch } : {}),
        ...(epoch.documentEpoch !== undefined ? { documentEpoch: epoch.documentEpoch } : {}),
        generation: generationRef.current,
        path,
        kind,
        locateRequestId,
      };
      const key = viewSurfaceMessageKey(message);
      if (lastNavigatedKeyRef.current === key) return;
      lastNavigatedKeyRef.current = key;
      postViewSurface("view-ready-navigated", epoch, {
        generation: generationRef.current,
        path,
        kind,
        locateRequestId,
      });
    },
    [scopeToCurrentEpoch],
  );

  const reportFailed = useCallback((args: ViewSurfaceFailedArgs) => {
    scopeToCurrentEpoch();
    reportViewFailed(args);
  }, [scopeToCurrentEpoch]);

  const value = useMemo<ViewSurfaceLifecycleContextValue>(
    () => ({
      reportReady,
      reportNavigating,
      reportReadyNavigated,
      reportFailed,
      currentGeneration: () => {
        scopeToCurrentEpoch();
        return generationRef.current;
      },
      epochKey,
    }),
    [epochKey, reportFailed, reportNavigating, reportReady, reportReadyNavigated, scopeToCurrentEpoch],
  );

  return (
    <ViewSurfaceLifecycleContext.Provider value={value}>{children}</ViewSurfaceLifecycleContext.Provider>
  );
}

export function useViewSurfaceLifecycle(): ViewSurfaceLifecycleContextValue {
  const ctx = useContext(ViewSurfaceLifecycleContext);
  if (!ctx) {
    throw new Error("useViewSurfaceLifecycle must be used within ViewSurfaceLifecycleProvider");
  }
  return ctx;
}

/** Call once when ViewerApp mounts — posts `view-ready` to the native host. */
export function useViewSurfaceBootReady(): void {
  const { reportReady } = useViewSurfaceLifecycle();
  useEffect(() => {
    reportReady();
  }, [reportReady]);
}

/** Posts `view-navigating` when the centre surface target changes. */
export function useViewSurfaceNavigationTarget(path: string, kind: string): void {
  const { epochKey, reportNavigating } = useViewSurfaceLifecycle();
  const lastTargetRef = useRef("");

  useEffect(() => {
    if (!path) return;
    const targetKey = `${epochKey}\n${path}\n${kind}`;
    if (lastTargetRef.current === targetKey) return;
    lastTargetRef.current = targetKey;
    // Diag (epoch-leads-React race / vhost media hang):
    // const acceptedSel0 = getLastAcceptedViewerSelectionPath();
    // const epoch = getViewerStatusEpoch();
    // if (acceptedSel0 && path !== acceptedSel0) {
    //   postViewerWebHostLog(
    //     "warn",
    //     `[bridge] view-nav STALE-PATH epochKey=${epochKey} path=${path} acceptedSel0=${acceptedSel0} ` +
    //       `reqEpoch=${epoch.requestEpoch ?? "(none)"} docEpoch=${epoch.documentEpoch ?? "(none)"} kind=${kind}`,
    //   );
    // } else {
    //   postViewerWebHostLog(
    //     "warn",
    //     `[bridge] view-nav-post epochKey=${epochKey} path=${path} kind=${kind} ` +
    //       `reqEpoch=${epoch.requestEpoch ?? "(none)"} docEpoch=${epoch.documentEpoch ?? "(none)"}`,
    //   );
    // }
    reportNavigating(path, kind);
  }, [epochKey, kind, path, reportNavigating]);
}

type UseViewSurfacePaneOptions = {
  status: ViewerWebStatus;
  effectiveKind: string;
  ready: boolean;
  apply: LocateApply;
  retryKey?: number;
};

/**
 * Unified pane hook: locate apply + `view-ready-navigated` when content is ready
 * (with or without a pending locate request).
 */
export function useViewSurfacePane({
  status,
  effectiveKind,
  ready,
  apply,
  retryKey = 0,
}: UseViewSurfacePaneOptions): void {
  const { reportReadyNavigated } = useViewSurfaceLifecycle();
  const selectionPath = status.selection?.[0] ?? "";
  const hasLocate = status.features?.locate != null;

  const onApplied = useCallback(
    (request: NonNullable<ViewerLocateRequest>) => {
      if (!selectionPath) return;
      reportReadyNavigated({
        path: selectionPath,
        kind: effectiveKind,
        locateRequestId: request.requestId,
      });
    },
    [effectiveKind, reportReadyNavigated, selectionPath],
  );

  useViewerLocate({
    status,
    ready,
    apply,
    retryKey,
    onApplied,
  });

  useEffect(() => {
    if (!ready || !selectionPath || hasLocate) return;
    reportReadyNavigated({ path: selectionPath, kind: effectiveKind });
  }, [
    effectiveKind,
    hasLocate,
    ready,
    reportReadyNavigated,
    selectionPath,
    status.documentEpoch,
    status.requestEpoch,
  ]);
}
