import { parseFrontmatter } from "@/viewers/markdown/platform/frontmatter";

export type RichTextEditorSupport = {
  /** True when MDXEditor rich-text mode can load the document. */
  supported: boolean;
  reasons: string[];
};

type Blocker = {
  reason: string;
  test: (body: string) => boolean;
};

const EXTENDED_FENCE_LANGS = new Set(["math", "mermaid", "xblox", "chart", "csv"]);

/** Constructs that MDXEditor cannot round-trip (MDX parser / Lexical import limits). */
const PROSE_BLOCKERS: Blocker[] = [
  { reason: "Container directives (`:::type`)", test: (body) => /^:::[\w-]+/m.test(body) },
  { reason: "LaTeX math (`$…$` or `$$…$$`)", test: (body) => /\$\$[\s\S]+?\$\$|\$(?!\$)[^\n$]+\$/.test(body) },
  { reason: "Citations (`[@key`)", test: (body) => /\[@-?[\w:.@-]+/.test(body) },
  { reason: "Footnotes (`[^id`)", test: (body) => /\[\^[\w-]+\]/.test(body) },
  { reason: "Template variables (`{{name}}`)", test: (body) => /\{\{[\s\w.-]+\}\}/.test(body) },
  { reason: "Raw `<script>` tags", test: (body) => /<script\b/i.test(body) },
  { reason: "Raw HTML elements", test: looksLikeRawHtml },
];

const FENCE_OPEN_RE = /^( {0,3})(`{3,}|~{3,})(.*)$/;

/**
 * Walk CommonMark fences so nested / documented ```xblox inside ````markdown
 * or inside a plain ``` block does not look like a live widget.
 */
function scanMarkdownCode(body: string): { prose: string; topLevelFenceLangs: string[] } {
  const proseLines: string[] = [];
  const topLevelFenceLangs: string[] = [];
  let fenceMarker: string | null = null;
  let fenceLen = 0;

  for (const rawLine of body.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    const match = FENCE_OPEN_RE.exec(line);
    if (fenceMarker) {
      const closer = match && match[2][0] === fenceMarker && match[2].length >= fenceLen && !match[3].trim();
      if (closer) {
        fenceMarker = null;
        fenceLen = 0;
      }
      continue;
    }
    if (match) {
      fenceMarker = match[2][0];
      fenceLen = match[2].length;
      const lang = match[3].trim().split(/\s+/)[0]?.toLowerCase() ?? "";
      if (lang) topLevelFenceLangs.push(lang);
      continue;
    }
    proseLines.push(line.replace(/`[^`]*`/g, ""));
  }

  return { prose: proseLines.join("\n"), topLevelFenceLangs };
}

/**
 * `<path>`, `<name>`, `<user-uuid>` are CLI placeholders.
 * Treat as HTML only when it looks like a real tag (attrs, closer, or a known element).
 */
function looksLikeRawHtml(body: string): boolean {
  const re = /<\/?([a-z][\w-]*)([^>]*)>/gi;
  const known =
    /^(script|style|iframe|object|div|span|table|thead|tbody|tr|td|th|pre|img|br|hr|input|ul|ol|li|p|a|section|article|header|footer|nav|svg|video|audio|canvas)$/i;
  for (const match of body.matchAll(re)) {
    const name = match[1] ?? "";
    const rest = match[2] ?? "";
    const token = match[0];
    if (token.startsWith("</") || token.endsWith("/>")) return true;
    if (known.test(name)) return true;
    if (/[\w:-]=/.test(rest)) return true;
  }
  return false;
}

/**
 * Decide whether MDXEditor rich-text mode is safe for this markdown.
 * Scientific / extended documents should edit in source (Monaco) mode.
 */
export function assessRichTextEditorSupport(content: string): RichTextEditorSupport {
  const body = parseFrontmatter(content).body;
  const { prose, topLevelFenceLangs } = scanMarkdownCode(body);
  const reasons = PROSE_BLOCKERS.filter((blocker) => blocker.test(prose)).map((blocker) => blocker.reason);
  if (topLevelFenceLangs.some((lang) => EXTENDED_FENCE_LANGS.has(lang))) {
    reasons.push("Extended code fences (math, mermaid, xblox, …)");
  }
  return { supported: reasons.length === 0, reasons };
}

export function richTextUnsupportedMessage(reasons: string[]): string {
  if (reasons.length === 0) return "";
  if (reasons.length === 1) return `Visual editor unavailable: ${reasons[0]}. Use Source mode.`;
  return `Visual editor unavailable for this document (${reasons.slice(0, 3).join("; ")}${reasons.length > 3 ? "; …" : ""}). Use Source mode.`;
}
