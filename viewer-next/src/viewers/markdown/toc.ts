import { marked } from "marked";
import { parseFrontmatter } from "@/viewers/markdown/platform/frontmatter";
import { headingSlug, parseHeadingId } from "@/viewers/markdown/platform/slugify";

export interface MarkdownHeading {
  depth: number;
  slug: string;
  text: string;
}

export interface TocItem extends MarkdownHeading {
  children: TocItem[];
}

export interface TocOptions {
  minHeadingLevel?: number;
  maxHeadingLevel?: number;
}

export { slugify, parseHeadingId, headingSlug } from "@/viewers/markdown/platform/slugify";

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_]{1,3}(.+?)[*_]{1,3}/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s*\{#[\w-]+\}\s*$/, "");
}

export function extractHeadings(content: string): MarkdownHeading[] {
  const { body } = parseFrontmatter(content);
  const tokens = marked.lexer(body);
  const headings: MarkdownHeading[] = [];

  marked.walkTokens(tokens, (token) => {
    if (token.type !== "heading") return;
    const raw = stripInlineMarkdown(token.text);
    const { text, id } = parseHeadingId(raw);
    headings.push({
      depth: token.depth,
      text,
      slug: headingSlug(raw, id),
    });
  });

  return headings;
}

export function generateToc(
  headings: MarkdownHeading[],
  { minHeadingLevel = 2, maxHeadingLevel = 6 }: TocOptions = {},
): TocItem[] {
  const toc: TocItem[] = [];
  for (const heading of headings) {
    if (heading.depth < minHeadingLevel || heading.depth > maxHeadingLevel) continue;
    injectChild(toc, { ...heading, children: [] });
  }
  return toc;
}

function injectChild(items: TocItem[], item: TocItem): void {
  const lastItem = items.at(-1);
  if (!lastItem || lastItem.depth >= item.depth) {
    items.push(item);
    return;
  }
  injectChild(lastItem.children, item);
}
