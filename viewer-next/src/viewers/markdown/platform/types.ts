import type { ComponentType, ReactNode } from "react";
import type { Components } from "react-markdown";
import type { PluggableList } from "unified";

/** Parsed YAML frontmatter exposed to renderer and editor. */
export type DocumentFrontmatter = {
  title?: string;
  subtitle?: string;
  description?: string;
  author?: string;
  authors?: string[] | string;
  date?: string;
  modified?: string;
  tags?: string[] | string;
  language?: string;
  status?: string;
  template?: string;
  toc?: boolean | string;
  bibliography?: string;
  permissions?: string;
  [key: string]: unknown;
};

export type ParsedMarkdownDocument = {
  frontmatter: DocumentFrontmatter;
  body: string;
};

export type MarkdownBlockContext = {
  theme?: "dark" | "light";
  baseUrl?: string;
  variables?: Record<string, unknown>;
};

export type MarkdownBlockDefinition<TOptions = Record<string, unknown>> = {
  /** Fence language aliases, e.g. `["mermaid", "mmd"]`. */
  languages: readonly string[];
  /** Lazy React renderer for fenced block content. */
  render: ComponentType<{ source: string; options?: TOptions } & MarkdownBlockContext>;
  /** Optional editor toolbar hook (Phase 2). */
  editor?: unknown;
  /** Optional export handler (Phase 2). */
  export?: unknown;
};

export type DirectiveVariant = "note" | "tip" | "warning" | "danger" | "info";

export type DirectiveDefinition = {
  name: string;
  /** Semantic category for styling and search indexing. */
  category: "admonition" | "scientific" | "education" | "meta";
  component: ComponentType<{ title?: string; children?: ReactNode }>;
};

export type MarkdownPipelineOptions = {
  /** Enable math (remark-math + rehype-katex). Default true. */
  math?: boolean;
  /** Enable container directives. Default true. */
  directives?: boolean;
  /** Enable citation syntax [@key]. Default true. */
  citations?: boolean;
};

export type MarkdownRendererPlatform = {
  remarkPlugins: PluggableList;
  rehypePlugins: PluggableList;
  components: Components;
  parseDocument: (content: string) => ParsedMarkdownDocument;
};
