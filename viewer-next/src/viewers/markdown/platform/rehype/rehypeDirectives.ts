import { visit } from "unist-util-visit";
import type { Root } from "mdast";
import { isKnownDirective } from "@/viewers/markdown/platform/registries/directiveRegistry";

type DirectiveNode = {
  type: "containerDirective" | "leafDirective" | "textDirective";
  name: string;
  attributes?: Record<string, string>;
  children?: unknown[];
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
  };
};

/** Convert registered directives to semantic HTML wrappers for React mapping. */
export function remarkDirectiveRehype() {
  return (tree: Root) => {
    visit(tree, (node) => {
      const directive = node as DirectiveNode;
      if (
        directive.type !== "containerDirective" &&
        directive.type !== "leafDirective" &&
        directive.type !== "textDirective"
      ) {
        return;
      }

      if (!isKnownDirective(directive.name)) {
        // Security: unknown directives are not rendered as components.
        return;
      }

      const data = (directive.data ??= {});
      data.hName = "div";
      data.hProperties = {
        dataDirective: directive.name.toLowerCase(),
        ...(directive.attributes?.title ? { dataDirectiveTitle: directive.attributes.title } : {}),
        className: ["pm-directive", `pm-directive--${directive.name.toLowerCase()}`],
      };
    });
  };
}
