import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { pdfjs, Document, Page } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { useViewSurfacePane } from "@/bridge/viewSurfaceLifecycle";
import { fetchHostedArrayBuffer } from "@/bridge/hostedFileFetch";
import { usePdfViewerToolbar } from "@/viewers/documents/usePdfViewerToolbar";

/** Single-file Webpack embed cannot reliably bundle the worker path; use unpkg matching pdfjs.version. */
function ensurePdfWorker(): void {
  if (pdfjs.GlobalWorkerOptions.workerSrc) return;
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
}

export function PdfViewerPane({ status }: { status: ViewerWebStatus }) {
  const f = status.features ?? {};
  const selectionPath = status.selection?.[0] ?? "";
  const err = typeof f.hostedFileError === "string" ? f.hostedFileError : "";
  const url = typeof f.hostedFileUrl === "string" ? f.hostedFileUrl : "";
  const showAppToolbar = f.showToolbar !== false;

  const [numPages, setNumPages] = useState<number>();
  const [scale, setScale] = useState(1.0);
  const [containerWidth, setContainerWidth] = useState<number>();
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null);
  const [pdfLoadErr, setPdfLoadErr] = useState<string | null>(null);
  const [renderEpoch, setRenderEpoch] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const renderedPagesRef = useRef(new Set<number>());
  const loadedPathRef = useRef("");

  useEffect(() => {
    ensurePdfWorker();
  }, []);

  useEffect(() => {
    setNumPages(undefined);
    setPdfData(null);
    setPdfLoadErr(null);
    setRenderEpoch(0);
    pageRefs.current.clear();
    renderedPagesRef.current.clear();
    loadedPathRef.current = "";
  }, [url]);

  useEffect(() => {
    if (!url) return;
    const ac = new AbortController();
    loadedPathRef.current = "";
    (async () => {
      try {
        const buf = await fetchHostedArrayBuffer(url, ac.signal);
        loadedPathRef.current = selectionPath;
        setPdfData(buf);
        setPdfLoadErr(null);
      } catch (e) {
        if (ac.signal.aborted) return;
        setPdfData(null);
        setPdfLoadErr(e instanceof Error ? e.message : "Failed to load PDF bytes");
      }
    })();
    return () => ac.abort();
  }, [url, selectionPath]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) setContainerWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const applyLocate = useCallback(
    (request: NonNullable<ViewerWebStatus["features"]>["locate"]): boolean => {
      if (!request || request.primary.kind !== "pdf" || !numPages) return false;
      if (loadedPathRef.current !== selectionPath) return false;
      const page = Math.min(numPages, Math.max(1, Math.trunc(request.primary.page)));
      if (!renderedPagesRef.current.has(page)) return false;
      const pageElement = pageRefs.current.get(page);
      if (!pageElement) return false;
      pageElement.scrollIntoView({ block: "start", inline: "nearest" });
      if (request.primary.search) {
        // react-pdf exposes rendered text spans but no stable match-to-text-item API here.
        // Page navigation is reliable; search is deliberately a safe no-op rather than
        // inventing browser fragments or mutating text-layer spans.
      }
      return true;
    },
    [numPages, renderEpoch, selectionPath],
  );

  useViewSurfacePane({
    status,
    effectiveKind: "pdf",
    ready: Boolean(pdfData && numPages && renderEpoch > 0),
    apply: applyLocate,
    retryKey: renderEpoch,
  });

  const zoomOut = useCallback(() => setScale((value) => Math.max(0.5, +(value - 0.2).toFixed(2))), []);
  const zoomIn = useCallback(() => setScale((value) => Math.min(3, +(value + 0.2).toFixed(2))), []);
  const { actions: fallbackToolbarActions } = usePdfViewerToolbar({
    showAppToolbar: showAppToolbar && !err && Boolean(url),
    numPages,
    scale,
    onZoomIn: zoomIn,
    onZoomOut: zoomOut,
  });

  if (err) {
    const fsz = typeof f.hostedFileSizeBytes === "number" ? f.hostedFileSizeBytes : 0;
    const maxB = typeof f.hostedFileMaxBytes === "number" ? f.hostedFileMaxBytes : 0;
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center text-center text-slate-600 dark:text-slate-400">
        <p className="mb-2 text-sm">{err}</p>
        {fsz > 0 && maxB > 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-500">
            ({(fsz / (1024 * 1024)).toFixed(2)} MB / max {(maxB / (1024 * 1024)).toFixed(0)} MB)
          </p>
        ) : null}
      </div>
    );
  }

  if (!url) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No PDF loaded.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-transparent">
      {!showAppToolbar ? (
        <div className="flex shrink-0 items-center justify-end gap-1 border-b px-2 py-1" style={{ borderColor: "var(--border)" }}>
          {fallbackToolbarActions}
        </div>
      ) : null}
      <div
        ref={containerRef}
        className="pm-scroll min-h-0 flex-1 overflow-auto"
      >
        <div className="flex flex-col items-center gap-2">
          {pdfLoadErr ? (
            <div className="text-sm text-red-500">{pdfLoadErr}</div>
          ) : !pdfData ? (
            <div className="flex items-center gap-2 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading PDF…</span>
            </div>
          ) : (
            <Document
              key={url}
              file={pdfData}
              onLoadSuccess={({ numPages: n }) => setNumPages(n)}
              loading={
                <div className="flex items-center gap-2 text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span className="text-sm">Rendering PDF…</span>
                </div>
              }
              error={<div className="text-sm text-red-500">Failed to load PDF.</div>}
            >
              {numPages
                ? Array.from({ length: numPages }, (_, i) => (
                    <div
                      key={i + 1}
                      ref={(element) => {
                        if (element) pageRefs.current.set(i + 1, element);
                        else pageRefs.current.delete(i + 1);
                      }}
                      data-pdf-page={i + 1}
                    >
                      <Page
                        pageNumber={i + 1}
                        scale={scale}
                        width={containerWidth}
                        renderTextLayer
                        renderAnnotationLayer
                        renderForms
                        className="shadow-lg"
                        onRenderSuccess={() => {
                          renderedPagesRef.current.add(i + 1);
                          setRenderEpoch((epoch) => epoch + 1);
                        }}
                      />
                    </div>
                  ))
                : null}
            </Document>
          )}
        </div>
      </div>
    </div>
  );
}
