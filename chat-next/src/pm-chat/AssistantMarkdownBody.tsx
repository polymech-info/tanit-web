import { useLayoutEffect, useMemo, useRef } from "react";

import { ChatMermaidBlock } from "./ChatMermaidBlock";
import { splitAssistantMarkdownSegments } from "./assistantMarkdownSegments";
import { highlightMarkdownCodeBlocks } from "./highlightChatMarkdown";

type Props = {
  text: string;
  className?: string;
  "aria-live"?: "polite" | "off" | "assertive";
  "aria-busy"?: boolean;
};

/**
 * Assistant markdown with stable React mermaid mounts (xblox-style MermaidBlock).
 * Mermaid fences are peeled out so streaming HTML updates do not remount diagrams.
 */
export function AssistantMarkdownBody({
  text,
  className,
  "aria-live": ariaLive,
  "aria-busy": ariaBusy,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const segments = useMemo(() => splitAssistantMarkdownSegments(text), [text]);
  const highlightKey = useMemo(
    () => segments.filter((s) => s.type === "html").map((s) => s.html).join("\0"),
    [segments],
  );

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    void highlightMarkdownCodeBlocks(el);
  }, [highlightKey]);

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
