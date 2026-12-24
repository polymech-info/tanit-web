import { useLayoutEffect, useMemo, useRef } from "react";

import { ChatMermaidBlock } from "./ChatMermaidBlock";
import { splitAssistantMarkdownSegments } from "./assistantMarkdownSegments";
import { highlightMarkdownCodeBlocks } from "./highlightChatMarkdown";
import { stripAssistantRunPrefix } from "./markdownSetup";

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
 * While a turn is still streaming, the bubble stays plain text so incomplete
 * markdown and path-link rewrites do not flash on every token.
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
  const streamBody = useMemo(() => stripAssistantRunPrefix(text).body, [text]);
  const segments = useMemo(
    () => (streaming ? [] : splitAssistantMarkdownSegments(text, folderHint)),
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

  if (streaming) {
    return (
      <div
        ref={rootRef}
        className={className}
        aria-live={ariaLive}
        aria-busy={ariaBusy || undefined}
      >
        <div className="whitespace-pre-wrap">{streamBody}</div>
      </div>
    );
  }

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
