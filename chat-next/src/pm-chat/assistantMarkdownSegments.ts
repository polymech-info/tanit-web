/**
 * Split assistant markdown into HTML chunks and mermaid fences so diagrams
 * can live as stable React children (not wiped by dangerouslySetInnerHTML).
 */
import { ensureMarkdownConfigured, linkifyLocalPathsInHtml, stripAssistantRunPrefix } from "./markdownSetup";
import { PM_A2UI_ENABLED } from "./chatConstants";
import DOMPurify from "dompurify";
import { marked } from "marked";

export type AssistantMdSegment =
  | { type: "html"; html: string }
  | { type: "mermaid"; chart: string; complete: boolean; key: string }
  | { type: "a2ui"; raw: string; key: string }
  | { type: "a2ui-pending"; key: string };

const SPECIAL_FENCE_RE = /```(mermaid|mmd|a2ui)[ \t]*\r?\n([\s\S]*?)```/gi;
const SPECIAL_OPEN_RE = /```(mermaid|mmd|a2ui)[ \t]*\r?\n([\s\S]*)$/i;

function renderMdHtml(body: string, folderHint?: string, linkify = true): string {
  ensureMarkdownConfigured();
  if (!body) return "";
  const raw = marked.parse(body) as string;
  const clean = DOMPurify.sanitize(raw);
  return linkify ? linkifyLocalPathsInHtml(clean, folderHint) : clean;
}

/** Parse assistant text into interleaved HTML / mermaid / a2ui segments. */
export function splitAssistantMarkdownSegments(
  text: string,
  folderHint?: string,
  options?: { linkifyLocalPaths?: boolean; streaming?: boolean },
): AssistantMdSegment[] {
  const linkify = options?.linkifyLocalPaths !== false;
  const streaming = options?.streaming === true;
  const { body } = stripAssistantRunPrefix(text);
  if (!body) return [];

  const segments: AssistantMdSegment[] = [];
  let last = 0;
  let mermaidIndex = 0;
  let a2uiIndex = 0;
  SPECIAL_FENCE_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = SPECIAL_FENCE_RE.exec(body)) !== null) {
    const lang = (m[1] ?? "").toLowerCase();
    const isA2ui = lang === "a2ui";
    if (isA2ui && !PM_A2UI_ENABLED) continue;

    if (m.index > last) {
      const html = renderMdHtml(body.slice(last, m.index), folderHint, linkify);
      if (html) segments.push({ type: "html", html });
    }
    const content = (m[2] ?? "").trim();
    if (content) {
      if (isA2ui) {
        segments.push({
          type: "a2ui",
          raw: content,
          key: `a2ui-${a2uiIndex++}`,
        });
      } else {
        segments.push({
          type: "mermaid",
          chart: content,
          complete: true,
          key: `mermaid-${mermaidIndex++}`,
        });
      }
    }
    last = m.index + m[0].length;
  }

  const rest = body.slice(last);
  if (rest) {
    const open = SPECIAL_OPEN_RE.exec(rest);
    if (open) {
      const lang = (open[1] ?? "mermaid").toLowerCase();
      const content = open[2] ?? "";
      if (open.index > 0) {
        const beforeHtml = renderMdHtml(rest.slice(0, open.index), folderHint, linkify);
        if (beforeHtml) segments.push({ type: "html", html: beforeHtml });
      }
      if (lang === "a2ui" && PM_A2UI_ENABLED) {
        if (streaming) {
          segments.push({ type: "a2ui-pending", key: `a2ui-${a2uiIndex++}` });
        } else if (content.trim()) {
          segments.push({ type: "a2ui", raw: content.trim(), key: `a2ui-${a2uiIndex++}` });
        }
      } else {
        const html = renderMdHtml("```" + lang + "\n" + content, folderHint, linkify);
        if (html) segments.push({ type: "html", html });
      }
    } else {
      const html = renderMdHtml(rest, folderHint, linkify);
      if (html) segments.push({ type: "html", html });
    }
  }

  return segments;
}
