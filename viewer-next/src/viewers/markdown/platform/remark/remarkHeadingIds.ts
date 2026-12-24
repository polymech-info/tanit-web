import { visit } from "unist-util-visit";
import type { Root } from "mdast";
import { parseHeadingId } from "@/viewers/markdown/platform/slugify";

type HeadingNode = {
  type: "heading";
  depth: number;
  children: Array<{ type: string; value?: string }>;
  data?: {
    id?: string;
    hProperties?: { id?: string };
  };
};

/** Support `## Title {#stable-id}` for TOC and cross-references. */
export function remarkHeadingIds() {
  return (tree: Root) => {
    visit(tree, "heading", (node) => {
      const heading = node as HeadingNode;
      const raw = heading.children
        .filter((child) => child.type === "text" && typeof child.value === "string")
        .map((child) => child.value)
        .join("");

      const { text, id } = parseHeadingId(raw);
      if (id) {
        heading.data = heading.data ?? {};
        heading.data.id = id;
        heading.data.hProperties = { ...(heading.data.hProperties ?? {}), id };
        const textNode = heading.children.find((child) => child.type === "text");
        if (textNode) textNode.value = text;
      }
    });
  };
}
