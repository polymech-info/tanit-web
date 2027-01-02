/**
 * Split assistant markdown into HTML chunks and mermaid fences so diagrams
 * can live as stable React children (not wiped by dangerouslySetInnerHTML).
 */
import { ensureMarkdownConfigured, linkifyLocalPathsInHtml, stripAssistantRunPrefix } from "./markdownSetup";
import DOMPurify from "dompurify";
import { marked } from "marked";

export type AssistantMdSegment =
  | { type: "html"; html: string }
  | { type: "mermaid"; chart: string; complete: boolean; key: string };

const MERMAID_FENCE_RE = /```(mermaid|mmd)[ \t]*\r?\n([\s\S]*?)```/gi;
const MERMAID_OPEN_RE = /```(mermaid|mmd)[ \t]*\r?\n([\s\S]*)$/i;

function renderMdHtml(body: string, folderHint?: string, linkify = true): string {
  ensureMarkdownConfigured();
  if (!body) return "";
  const raw = marked.parse(body) as string;
  const clean = DOMPurify.sanitize(raw);
  return linkify ? linkifyLocalPathsInHtml(clean, folderHint) : clean;
}

/** Parse assistant text into interleaved HTML / mermaid segments. */
export function splitAssistantMarkdownSegments(
  text: string,
  folderHint?: string,
  options?: { linkifyLocalPaths?: boolean },
): AssistantMdSegment[] {
  const linkify = options?.linkifyLocalPaths !== false;
  const { body } = stripAssistantRunPrefix(text);
  if (!body) return [];

  const segments: AssistantMdSegment[] = [];
  let last = 0;
  let mermaidIndex = 0;
  MERMAID_FENCE_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = MERMAID_FENCE_RE.exec(body)) !== null) {
    if (m.index > last) {
      const html = renderMdHtml(body.slice(last, m.index), folderHint, linkify);
      if (html) segments.push({ type: "html", html });
    }
    const chart = (m[2] ?? "").trim();
    if (chart) {
      segments.push({
        type: "mermaid",
        chart,
        complete: true,
        key: `mermaid-${mermaidIndex++}`,
      });
    }
    last = m.index + m[0].length;
  }

  const rest = body.slice(last);
  if (rest) {
    const open = MERMAID_OPEN_RE.exec(rest);
    if (open && open.index === 0) {
      // Streaming: fence opened but not closed yet — keep as plain code until complete.
      const chart = open[2] ?? "";
      const html = renderMdHtml("```mermaid\n" + chart, folderHint, linkify);
      if (html) segments.push({ type: "html", html });
    } else {
      const html = renderMdHtml(rest, folderHint, linkify);
      if (html) segments.push({ type: "html", html });
    }
  }

  return segments;
}
