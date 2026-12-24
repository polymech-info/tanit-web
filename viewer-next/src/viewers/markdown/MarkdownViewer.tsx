import { VIEWER_RELOAD_EVENT, type ViewerWebStatus } from "@/bridge/hostBridge";
import { isCommandLlmEnabled } from "@/bridge/appFeatures";
import {
  sanitizeViewerLocateRequest,
  viewerLocateRequestKey,
} from "@/bridge/useViewerLocate";
import { useViewSurfacePane } from "@/bridge/viewSurfaceLifecycle";
import {
  ChangeReviewBanner,
  ChangeReviewToolbar,
  MarkdownReviewChrome,
  applyMarkdownReviewHighlights,
  useChangeReview,
} from "@/viewers/editor/changeReview";
import { scrollMarkdownReviewActive } from "@/viewers/editor/changeReview/markdownReviewHighlights";
import { useViewerToolbarActions } from "@/shell/ViewerToolbarContext";
import { DocumentMeta } from "@/viewers/markdown/DocumentMeta";
import { MarkdownRenderer } from "@/viewers/markdown/MarkdownRenderer";
import { TableOfContents } from "@/viewers/markdown/TableOfContents";
import { extractHeadings } from "@/viewers/markdown/toc";
import { parseFrontmatter, shouldShowToc } from "@/viewers/markdown/platform";
import { usePreserveMarkdownScroll } from "@/viewers/markdown/usePreserveMarkdownScroll";
import { useTocOpenPreference } from "@/viewers/markdown/useTocOpenPreference";
import { useViewerDomCaret } from "@/viewers/markdown/useViewerDomCaret";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const markdownMermaidOptions = {
  renderer: import.meta.env.VITE_VIEWER_MARKDOWN_MERMAID_RENDERER === "beautiful" ? "beautiful" : "standard",
} as const;

function nearestSourceBlock(root: HTMLElement, line: number): HTMLElement | null {
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>("[data-pm-source-start][data-pm-source-end]"),
  );
  let best: HTMLElement | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const block of blocks) {
    const start = Number(block.dataset.pmSourceStart);
    const end = Number(block.dataset.pmSourceEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const distance = line < start ? start - line : line > end ? line - end : 0;
    if (distance < bestDistance) {
      best = block;
      bestDistance = distance;
    }
  }
  return best;
}

export function MarkdownViewer({ status }: { status: ViewerWebStatus }) {
  const { tocOpen, toggleToc } = useTocOpenPreference();
  const [sourceBlockCount, setSourceBlockCount] = useState(0);
  const [overrideText, setOverrideText] = useState<string | null>(null);
  const markdownRootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectionPath = status.selection?.[0] ?? "";
  const hostedText =
    typeof status.features?.markdownText === "string"
      ? status.features.markdownText
      : typeof status.features?.hostedFileText === "string"
        ? status.features.hostedFileText
        : undefined;
  const text = overrideText ?? hostedText;

  useEffect(() => {
    setOverrideText(null);
  }, [selectionPath]);

  useEffect(() => {
    const clearOverride = () => setOverrideText(null);
    window.addEventListener(VIEWER_RELOAD_EVENT, clearOverride);
    return () => window.removeEventListener(VIEWER_RELOAD_EVENT, clearOverride);
  }, []);

  useViewerDomCaret(markdownRootRef, selectionPath, typeof text === "string" ? text : undefined);

  const review = useChangeReview({
    path: selectionPath,
    fileKey: selectionPath,
    pendingHint: status.features?.pendingChange,
    applyBuffer: setOverrideText,
  });
  const reviewForBar = useMemo(
    () => ({
      ...review,
      goChange: (delta: number) => {
        review.goChange(delta);
        requestAnimationFrame(() => scrollMarkdownReviewActive(markdownRootRef.current));
      },
    }),
    [review],
  );
  const showReviewBar =
    isCommandLlmEnabled() && (review.reviewOn || review.hasPendingHint);
  const toolbarActions = useMemo(
    () =>
      showReviewBar ? <ChangeReviewToolbar review={reviewForBar} variant="shell" /> : null,
    [reviewForBar, showReviewBar],
  );
  const toolbarSecondary = useMemo(
    () => <ChangeReviewBanner error={review.reviewErr} />,
    [review.reviewErr],
  );
  useViewerToolbarActions(toolbarActions, toolbarSecondary);

  const frontmatter = useMemo(
    () => (typeof text === "string" ? parseFrontmatter(text).frontmatter : {}),
    [text],
  );
  const headings = useMemo(() => (typeof text === "string" ? extractHeadings(text) : []), [text]);
  const sanitizedLocate = useMemo(
    () => sanitizeViewerLocateRequest(status.features?.locate),
    [status.features?.locate],
  );
  const locateIdentity = sanitizedLocate
    ? viewerLocateRequestKey(selectionPath, sanitizedLocate)
    : selectionPath;
  usePreserveMarkdownScroll(
    selectionPath,
    `${status.requestEpoch ?? ""}:${status.documentEpoch ?? ""}:${sourceBlockCount}:${typeof text === "string" ? text.length : 0}`,
    locateIdentity,
    scrollRef,
  );

  const clearMarkdownLocate = useCallback(() => {
    markdownRootRef.current
      ?.querySelectorAll(".pm-locate-markdown-block, .pm-locate-primary, .pm-locate-extra")
      .forEach((element) => {
        element.classList.remove("pm-locate-markdown-block", "pm-locate-primary", "pm-locate-extra");
      });
  }, []);

  useEffect(() => {
    clearMarkdownLocate();
  }, [clearMarkdownLocate, locateIdentity]);

  useEffect(() => () => clearMarkdownLocate(), [clearMarkdownLocate]);

  useEffect(() => {
    if (typeof text !== "string") {
      setSourceBlockCount(0);
      return;
    }
    const root = markdownRootRef.current;
    if (!root) return;
    const countBlocks = () =>
      root.querySelectorAll("[data-pm-source-start][data-pm-source-end]").length;
    setSourceBlockCount(countBlocks());
    const observer = new MutationObserver(() => setSourceBlockCount(countBlocks()));
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [text]);

  const applyLocate = useCallback(
    (request: NonNullable<typeof sanitizedLocate>): boolean => {
      if (request.primary.kind !== "text") return false;
      const root = markdownRootRef.current;
      if (!root) return false;
      clearMarkdownLocate();

      const primary = nearestSourceBlock(root, request.primary.range.start.line);
      if (!primary) return false;
      primary.classList.add("pm-locate-markdown-block", "pm-locate-primary");
      for (const highlight of request.highlights ?? []) {
        if (highlight.kind !== "text") continue;
        nearestSourceBlock(root, highlight.range.start.line)?.classList.add(
          "pm-locate-markdown-block",
          "pm-locate-extra",
        );
      }
      // Preview positions are block/line based; exact source columns are intentionally unsupported.
      primary.scrollIntoView({ block: "center", inline: "nearest" });
      return true;
    },
    [clearMarkdownLocate, sanitizedLocate],
  );

  useEffect(() => {
    applyMarkdownReviewHighlights(
      markdownRootRef.current,
      review.reviewOn ? review.hunks : [],
      review.hunkIndex,
      { scroll: false },
    );
  }, [review.hunkIndex, review.hunks, review.reviewOn, text, sourceBlockCount]);

  useViewSurfacePane({
    status,
    effectiveKind: "markdown",
    ready: typeof text === "string" && sourceBlockCount > 0,
    apply: applyLocate,
    retryKey: sourceBlockCount,
  });

  if (typeof text === "string") {
    const base = status.features?.markdownBaseUrl;
    const showToc = shouldShowToc(frontmatter, headings.filter((h) => h.depth >= 2 && h.depth <= 4).length);
    return (
      <div className={`pm-md-shell ${tocOpen && showToc ? "pm-md-shell--toc-open" : ""}`}>
        {showToc ? (
          <aside className="pm-md-toc-panel" aria-label="Markdown table of contents">
            <div className="pm-md-toc-head">
              <span>On this page</span>
              <button type="button" className="pm-md-toc-toggle" onClick={toggleToc} title="Hide table of contents">
                <PanelLeftClose aria-hidden="true" />
              </button>
            </div>
            <TableOfContents headings={headings} className="pm-md-toc" />
          </aside>
        ) : null}
        {showToc ? (
          <button
            type="button"
            className="pm-md-toc-fab"
            onClick={toggleToc}
            title={tocOpen ? "Hide table of contents" : "Show table of contents"}
            aria-label={tocOpen ? "Hide table of contents" : "Show table of contents"}
          >
            {tocOpen ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
          </button>
        ) : null}
        <div ref={scrollRef} className="pm-scroll pm-md-scroll min-h-0 flex-1 overflow-auto px-1 pb-4 pt-0.5 sm:px-2">
          <div ref={markdownRootRef}>
            <MarkdownReviewChrome review={reviewForBar} rootRef={markdownRootRef} embedToolbar={false} />
            <DocumentMeta frontmatter={frontmatter} />
            <MarkdownRenderer
              content={text}
              baseUrl={typeof base === "string" ? base : undefined}
              documentPath={selectionPath}
              assetEpoch={status.requestEpoch}
              mermaid={markdownMermaidOptions}
            />
          </div>
        </div>
      </div>
    );
  }

  const embed = status.features?.markdownEmbedUrl;
  if (typeof embed === "string" && embed.length > 0) {
    return (
      <iframe
        title="Markdown preview"
        src={embed}
        className="block h-[calc(100dvh-12px)] w-full rounded-md border-0 bg-[#0d0d0f]"
        sandbox="allow-scripts allow-same-origin"
      />
    );
  }

  return <div />;
}
