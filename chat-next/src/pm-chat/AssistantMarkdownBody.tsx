import { lazy, Suspense, useLayoutEffect, useMemo, useRef } from "react";

import { ChatMermaidBlock } from "./ChatMermaidBlock";
import { splitAssistantMarkdownSegments } from "./assistantMarkdownSegments";
import { highlightMarkdownCodeBlocks } from "./highlightChatMarkdown";

const LazyGenerativeUIInline = lazy(() => import("./GenerativeUIInline"));

type Props = {
  text: string;
  className?: string;
  streaming?: boolean;
  folderHint?: string;
  "aria-live"?: "polite" | "off" | "assertive";
  "aria-busy"?: boolean;
};

/**
 * Assistant markdown with stable React mermaid mounts (xblox-style MermaidBlock).
 * Mermaid fences are peeled out so streaming HTML updates do not remount diagrams.
 * Markdown renders immediately while streaming; local-path linkification and code
 * highlighting run once the turn finishes so partial tokens do not flash or thrash.
 */
export function AssistantMarkdownBody({
  text,
  className,
  streaming,
  folderHint,
  "aria-live": ariaLive,
  "aria-busy": ariaBusy,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const segments = useMemo(
    () => splitAssistantMarkdownSegments(text, folderHint, { linkifyLocalPaths: !streaming, streaming }),
    [text, folderHint, streaming],
  );
  const highlightKey = useMemo(
    () => segments.filter((s) => s.type === "html").map((s) => s.html).join("\0"),
    [segments],
  );

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || streaming) return;
    void highlightMarkdownCodeBlocks(el);
  }, [highlightKey, streaming]);

  return (
    <div
      ref={rootRef}
      className={className}
      aria-live={ariaLive}
      aria-busy={ariaBusy || undefined}
    >
      {segments.map((seg, i) => {
        if (seg.type === "mermaid") {
          return <ChatMermaidBlock key={seg.key} chart={seg.chart} />;
        }
        if (seg.type === "a2ui-pending") {
          return (
            <div key={seg.key} className="pm-a2ui-fallback inline-flex items-center gap-2">
              <span
                className="inline-block h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-blue-500 dark:border-slate-600 dark:border-t-blue-400"
                aria-hidden
              />
              <span>Rendering UI…</span>
            </div>
          );
        }
        if (seg.type === "a2ui") {
          return (
            <Suspense
              key={seg.key}
              fallback={<div className="pm-a2ui-fallback">Loading UI…</div>}
            >
              <LazyGenerativeUIInline raw={seg.raw} />
            </Suspense>
          );
        }
        return (
          <div
            key={`html-${i}`}
            className="pm-md-html"
            dangerouslySetInnerHTML={{ __html: seg.html }}
          />
        );
      })}
    </div>
  );
}
