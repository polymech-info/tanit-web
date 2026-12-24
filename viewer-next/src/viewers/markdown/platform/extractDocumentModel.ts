import { parseFrontmatter } from "@/viewers/markdown/platform/frontmatter";
import { extractHeadings } from "@/viewers/markdown/toc";
import type { DocumentFrontmatter } from "@/viewers/markdown/platform/types";

export type DocumentModelSection = {
  kind: "heading" | "directive" | "code" | "citation" | "math" | "figure";
  title?: string;
  slug?: string;
  depth?: number;
  language?: string;
  directive?: string;
  citeKey?: string;
  text?: string;
};

export type SemanticDocumentModel = {
  frontmatter: DocumentFrontmatter;
  sections: DocumentModelSection[];
  headings: ReturnType<typeof extractHeadings>;
  tags: string[];
};

function normalizeTags(tags: DocumentFrontmatter["tags"]): string[] {
  if (Array.isArray(tags)) return tags.filter((tag): tag is string => typeof tag === "string");
  if (typeof tags === "string") return tags.split(/[,;]\s*/).filter(Boolean);
  return [];
}

/** Lightweight structural index for search, navigation, and future export pipelines. */
export function extractDocumentModel(content: string): SemanticDocumentModel {
  const { frontmatter, body } = parseFrontmatter(content);
  const headings = extractHeadings(content);
  const sections: DocumentModelSection[] = headings.map((heading) => ({
    kind: "heading",
    title: heading.text,
    slug: heading.slug,
    depth: heading.depth,
  }));

  for (const match of body.matchAll(/^:::([\w-]+)(?:\s+(.+))?\n([\s\S]*?)\n:::/gm)) {
    sections.push({
      kind: "directive",
      directive: match[1].toLowerCase(),
      title: match[2]?.trim(),
      text: match[3]?.trim(),
    });
  }

  for (const match of body.matchAll(/```([\w-]+)\n([\s\S]*?)```/g)) {
    sections.push({
      kind: "code",
      language: match[1].toLowerCase(),
      text: match[2].trim(),
    });
  }

  for (const match of body.matchAll(/\[@(-?)([\w:.@-]+)(?:,\s*([^\]]+))?\]/g)) {
    sections.push({
      kind: "citation",
      citeKey: match[2],
      text: match[3]?.trim(),
    });
  }

  if (/\$\$[\s\S]+?\$\$|\$(?!\$)[^\n$]+\$|\\ce\{/.test(body)) {
    sections.push({ kind: "math" });
  }

  return {
    frontmatter,
    headings,
    sections,
    tags: normalizeTags(frontmatter.tags),
  };
}
