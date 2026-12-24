import yaml from "js-yaml";
import type { DocumentFrontmatter, ParsedMarkdownDocument } from "@/viewers/markdown/platform/types";

/** Browser-safe frontmatter split (gray-matter uses Node `Buffer`). */
const FRONTMATTER_RE = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function stripFrontmatterBlock(content: string): { yaml: string; body: string } | null {
  const match = FRONTMATTER_RE.exec(content);
  if (!match) return null;
  return {
    yaml: match[1],
    body: content.slice(match[0].length).trimStart(),
  };
}

export function parseFrontmatter(content: string): ParsedMarkdownDocument {
  const stripped = stripFrontmatterBlock(content);
  if (!stripped) {
    return { frontmatter: {}, body: content };
  }

  try {
    const parsed = yaml.load(stripped.yaml);
    const frontmatter =
      parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as DocumentFrontmatter) : {};
    return { frontmatter, body: stripped.body };
  } catch {
    // Invalid YAML still must not reach the markdown parser (--- triggers setext headings).
    return { frontmatter: {}, body: stripped.body };
  }
}

export function formatAuthors(authors: DocumentFrontmatter["authors"]): string | undefined {
  if (!authors) return undefined;
  if (typeof authors === "string") return authors;
  if (Array.isArray(authors) && authors.length > 0) return authors.join(", ");
  return undefined;
}

export function shouldShowToc(frontmatter: DocumentFrontmatter, headingCount: number): boolean {
  if (frontmatter.toc === false || frontmatter.toc === "false") return false;
  if (frontmatter.toc === true || frontmatter.toc === "true") return headingCount > 0;
  return headingCount > 0;
}

export function formatFrontmatterValue(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((item) => formatFrontmatterValue(item)).filter(Boolean).join(", ");
  return undefined;
}
