import {
  displayPageSrc,
  pageSrcFromLocation,
  resolveHostedPageFetchUrl,
} from "@/UserPage/pageData";
import { useEffect, useMemo, useRef, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import "@/pages.css";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { postToHost } from "@/bridge/hostBridge";
import { reportViewFailed } from "@/bridge/viewSurfaceLifecycle";
import type { PixlwizAuthPayload } from "@pm/shared/web/hostBridge";
import { fetchHostedText } from "@/bridge/hostedFileFetch";
import { setLocalPagePayload } from "@/page-shims/client-pages";
import { queryClient } from "@/lib/queryClient";
import UserPage from "@/modules/pages/UserPage";
import { CommandRuntimeProvider } from "@pm/shared/widgets/CommandRuntimeProvider";
import { registerAllWidgets } from "@/modules/pages/widgets/registerPageWidgets";
import type { Page, UserProfile } from "@/modules/pages/types";
import { PageAssetBaseProvider, type PageAssetBase } from "@/pages/pageAssetBase";

type UserPagePayload = {
  page: Page;
  userProfile?: UserProfile | null;
  childPages?: { id: string; title: string; slug: string }[];
  userVariables?: Record<string, unknown>;
};

function homeDebug(_event: string, _detail?: unknown) {}

function isHomePageFileName(name: string): boolean {
  return name.toLowerCase() === "home.page";
}

let widgetsRegistered = false;

export function PageViewerPane({
  status,
  editMode = false,
  auth,
  onEditModeChange,
}: {
  status: ViewerWebStatus;
  editMode?: boolean;
  auth?: PixlwizAuthPayload;
  onEditModeChange?: (editMode: boolean) => void;
}) {
  if (!widgetsRegistered) {
    registerAllWidgets();
    widgetsRegistered = true;
  }

  useEffect(() => {
    document.body.classList.add("pm-pages-active");
    return () => document.body.classList.remove("pm-pages-active");
  }, []);

  return (
    <PageViewerInner
      status={status}
      editMode={editMode}
      auth={auth}
      onEditModeChange={onEditModeChange}
    />
  );
}

function PageViewerInner({
  status,
  editMode: initialEditMode,
  auth: _auth,
  onEditModeChange,
}: {
  status: ViewerWebStatus;
  editMode: boolean;
  auth?: PixlwizAuthPayload;
  onEditModeChange?: (editMode: boolean) => void;
}) {
  const [editMode, setEditMode] = useState(initialEditMode);
  const editBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    homeDebug("PageViewerPane editMode prop sync", {
      initialEditMode,
      localEditMode: editMode,
    });
    setEditMode(initialEditMode);
  }, [initialEditMode]);

  const enterEditMode = () => {
    homeDebug("PageViewerPane enterEditMode", {
      hadCallback: typeof onEditModeChange === "function",
      before: editMode,
    });
    setEditMode(true);
    onEditModeChange?.(true);
  };
  const leaveEditMode = () => {
    setEditMode(false);
    onEditModeChange?.(false);
  };
  const features = status.features ?? {};
  const hostedError = typeof features.hostedFileError === "string" ? features.hostedFileError : "";
  const hostedUrl = typeof features.hostedFileUrl === "string" ? features.hostedFileUrl : "";
  const inlineText =
    typeof features.hostedFileText === "string"
      ? features.hostedFileText
      : typeof features.markdownText === "string"
        ? features.markdownText
        : undefined;
  const fileName = typeof features.hostedFileName === "string" ? features.hostedFileName : "page.page";
  const routeSrc = pageSrcFromLocation();
  const fetchUrl = resolveHostedPageFetchUrl(hostedUrl, routeSrc);

  const hasInlineText = typeof inlineText === "string" && inlineText.length > 0;
  const [content, setContent] = useState<string | null>(hasInlineText ? inlineText : null);
  const [loading, setLoading] = useState(!hasInlineText && !!fetchUrl);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (hasInlineText) {
      homeDebug("PageViewerPane inline text", {
        textLen: inlineText?.length ?? 0,
        hostedFileName: fileName,
      });
      setContent(inlineText);
      setLoading(false);
      setLoadError(null);
      return;
    }

    if (!fetchUrl) {
      setLoading(false);
      setLoadError(null);
      return;
    }

    homeDebug("PageViewerPane fetch start", { url: fetchUrl, hostedUrl: !!hostedUrl, routeSrc: !!routeSrc });
    const ac = new AbortController();
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const text = hostedUrl
          ? await fetchHostedText(fetchUrl, ac.signal)
          : await fetch(fetchUrl, { signal: ac.signal, cache: "no-store" }).then((response) => {
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
              return response.text();
            });
        setContent(text);
        homeDebug("PageViewerPane fetch success", { url: fetchUrl, textLen: text.length });
      } catch (error) {
        if (ac.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : "Failed to load page");
        homeDebug("PageViewerPane fetch error", {
          url: fetchUrl,
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => {
      ac.abort();
      homeDebug("PageViewerPane fetch abort", { url: fetchUrl });
    };
  }, [hasInlineText, hostedUrl, inlineText, fetchUrl, routeSrc]);

  const parsed = useMemo(() => parsePagePayload(content), [content]);
  const selectionPath = status.selection?.[0] ?? "";

  useEffect(() => {
    if (loading) return;
    if (hostedError) {
      reportViewFailed({
        reason: "hosted_error",
        detail: hostedError,
        path: selectionPath,
        kind: "page",
      });
      return;
    }
    if (loadError) {
      reportViewFailed({
        reason: "load_error",
        detail: loadError,
        path: selectionPath,
        kind: "page",
      });
      return;
    }
    if (content != null && !parsed.ok) {
      const detail = "error" in parsed ? parsed.error : undefined;
      reportViewFailed({
        reason: "parse_error",
        detail: detail ?? "invalid page payload",
        path: selectionPath,
        kind: "page",
      });
    }
  }, [loading, hostedError, loadError, content, parsed, selectionPath]);

  useEffect(() => {
    homeDebug("PageViewerPane state", {
      loading,
      hasContent: !!content,
      parseOk: parsed.ok,
      loadError: loadError ?? "",
      hostedError,
    });
  }, [loading, content, parsed.ok, loadError, hostedError]);

  // All hooks must run unconditionally — hoist payload-dependent ones above early returns.
  const payload = parsed.ok ? parsed.payload : null;
  const page = useMemo(() => (payload ? withPageDefaults(payload.page) : null), [payload]);
  const localPayload = useMemo(() => (payload && page ? { ...payload, page } : null), [payload, page]);
  useEffect(() => {
    if (localPayload) setLocalPagePayload(localPayload);
  }, [localPayload]);

  const homeReadySentRef = useRef(false);
  useEffect(() => {
    if (homeReadySentRef.current || loading || !parsed.ok || !page) return;
    if (!isHomePageFileName(fileName)) return;

    homeReadySentRef.current = true;
    homeDebug("emit homeReady");
    postToHost({ kind: "homeReady" });
  }, [loading, parsed.ok, page, fileName]);

  const userId = page?.owner || payload?.userProfile?.id || "local";
  const assetBase = useMemo<PageAssetBase>(() => {
    const base = features.markdownBaseUrl;
    const documentPath = status.selection?.[0];
    return {
      baseUrl: typeof base === "string" && base.length > 0 ? base : undefined,
      documentPath: documentPath || undefined,
      assetEpoch: status.requestEpoch,
    };
  }, [features.markdownBaseUrl, status.selection, status.requestEpoch]);

  if (hostedError) return <CenteredMessage message={hostedError} tone="error" />;
  if (loading) return <CenteredMessage message="Loading page..." />;
  if (loadError) return <CenteredMessage message={loadError} detail={hostedUrl ? fileName : displayPageSrc(routeSrc)} tone="error" />;
  if (!parsed.ok || !page || !localPayload) {
    if (!content && !loadError && !hostedError && !fetchUrl && !hasInlineText) {
      return <CenteredMessage message="Waiting for page data..." detail={fileName} />;
    }
    return <CenteredMessage message={parsed.ok ? "No page data loaded" : (parsed.error ?? "No page data loaded")} detail={fileName} tone="error" />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/viewer/page/${encodeURIComponent(page.slug || page.id)}`]}>
        <PageAssetBaseProvider value={assetBase}>
        <CommandRuntimeProvider>
          <div className="pm-pages-root relative h-full min-h-0 overflow-hidden text-foreground flex flex-col">
            {/* Bottom-right: top of the viewer web surface has a native breadcrumb hit offset. */}
            {!editMode && (
              <button
                ref={editBtnRef}
                type="button"
                data-automation-id="page-inline-edit"
                title="Edit page"
                className="absolute bottom-2 right-2 z-[99999] inline-flex items-center gap-1.5 px-3 h-9 min-w-[4.5rem] text-xs font-medium text-foreground bg-background/95 border border-border shadow-md rounded-md hover:bg-accent cursor-pointer pointer-events-auto"
                onPointerEnter={() => homeDebug("PageViewerPane edit btn pointerenter")}
                onPointerDown={(ev) => {
                  homeDebug("PageViewerPane edit btn pointerdown", {
                    x: Math.round(ev.clientX),
                    y: Math.round(ev.clientY),
                    pointerType: ev.pointerType,
                  });
                  // Stop page widgets under the floating control from eating the gesture.
                  ev.stopPropagation();
                }}
                onClick={(ev) => {
                  homeDebug("PageViewerPane edit btn click", {
                    x: Math.round(ev.clientX),
                    y: Math.round(ev.clientY),
                    detail: ev.detail,
                  });
                  ev.stopPropagation();
                  enterEditMode();
                }}
              >
                ✏ Edit
              </button>
            )}
            <div className="flex-1 min-h-0 overflow-hidden">
            <UserPage
              embedded
              initialPage={page}
              userId={userId}
              slug={page.slug}
              showSidebar
              initialEditMode={editMode}
              onEditModeChange={leaveEditMode}
              ActionsComponent={() => null}
            />
            </div>
          </div>
        </CommandRuntimeProvider>
        </PageAssetBaseProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function parsePagePayload(content: string | null): { ok: true; payload: UserPagePayload } | { ok: false; error?: string } {
  if (!content) return { ok: false };
  try {
    const parsed = JSON.parse(content) as unknown;
    if (isUserPagePayload(parsed)) return { ok: true, payload: parsed as UserPagePayload };
    if (isPage(parsed)) return { ok: true, payload: { page: parsed } };
    return { ok: false, error: "JSON does not look like a PixlWiz page payload." };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? `Invalid JSON: ${error.message}` : "Invalid JSON" };
  }
}

function isUserPagePayload(value: unknown): value is UserPagePayload {
  return typeof value === "object" && value !== null && isPage((value as { page?: unknown }).page);
}

function isPage(value: unknown): value is Page {
  return typeof value === "object" && value !== null && typeof (value as { id?: unknown }).id === "string";
}

function withPageDefaults(page: Page): Page {
  return {
    ...page,
    slug: page.slug || page.id,
    title: page.title || page.slug || page.id,
    is_public: page.is_public ?? true,
    visible: page.visible ?? true,
    updated_at: page.updated_at || page.created_at || new Date().toISOString(),
  };
}

function CenteredMessage({ message, detail, tone }: { message: string; detail?: string; tone?: "error" }) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
      <div className={`text-sm ${tone === "error" ? "text-red-500" : "text-slate-500 dark:text-slate-400"}`}>{message}</div>
      {detail ? <div className="max-w-xl break-all text-xs text-slate-500 dark:text-slate-500">{detail}</div> : null}
    </div>
  );
}
