import { visit } from "unist-util-visit";
import type { Root, Text, PhrasingContent } from "mdast";

export type CitationRef = {
  key: string;
  pages?: string;
  suppressAuthor?: boolean;
};

const CITATION_PATTERN = /\[@(-?)([\w:.@-]+)(?:,\s*([^\]]+))?\]/g;

type CitationNode = {
  type: "pmCitation";
  key: string;
  pages?: string;
  suppressAuthor?: boolean;
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
  };
};

function parseCitation(match: RegExpExecArray): CitationRef {
  return {
    suppressAuthor: match[1] === "-",
    key: match[2],
    pages: match[3]?.trim() || undefined,
  };
}

function splitCitations(text: string): PhrasingContent[] | null {
  const nodes: PhrasingContent[] = [];
  let lastIndex = 0;
  let found = false;

  for (const match of text.matchAll(CITATION_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push({ type: "text", value: text.slice(lastIndex, index) });
    }
    const parsed = parseCitation(match);
    nodes.push({
      type: "pmCitation",
      key: parsed.key,
      pages: parsed.pages,
      suppressAuthor: parsed.suppressAuthor,
    } as unknown as PhrasingContent);
    lastIndex = index + match[0].length;
    found = true;
  }

  if (!found) return null;
  if (lastIndex < text.length) nodes.push({ type: "text", value: text.slice(lastIndex) });
  return nodes;
}

/** Parse `[@smith2025]`, `[@smith2025, p.17]`, and `[-@smith2025]`. */
export function remarkCitations() {
  return (tree: Root) => {
    visit(tree, "text", (node: Text, index, parent) => {
      if (!parent || typeof index !== "number") return;
      const replacement = splitCitations(node.value);
      if (!replacement) return;
      parent.children.splice(index, 1, ...replacement);
    });
  };
}

export function remarkCitationToHtml() {
  return (tree: Root) => {
    visit(tree, "pmCitation", (node) => {
      const citation = node as CitationNode;
      const data = (citation.data ??= {});
      data.hName = "cite";
      data.hProperties = {
        dataCite: citation.key,
        ...(citation.pages ? { dataPages: citation.pages } : {}),
        ...(citation.suppressAuthor ? { dataSuppressAuthor: "true" } : {}),
        className: ["pm-citation"],
      };
    });
  };
}
