export type {
  DocumentFrontmatter,
  MarkdownBlockContext,
  MarkdownBlockDefinition,
  MarkdownPipelineOptions,
  MarkdownRendererPlatform,
  ParsedMarkdownDocument,
} from "@/viewers/markdown/platform/types";

export { slugify, parseHeadingId, headingSlug } from "@/viewers/markdown/platform/slugify";
export { parseFrontmatter, formatAuthors, shouldShowToc } from "@/viewers/markdown/platform/frontmatter";
export { registerBlock, getBlock, isBlockLanguage, isBlockCodeClass } from "@/viewers/markdown/platform/registries/blockRegistry";
export { registerDirective, getDirective, listDirectives } from "@/viewers/markdown/platform/registries/directiveRegistry";
export { createMarkdownPipeline, ensurePlatformBootstrapped } from "@/viewers/markdown/platform/pipeline";
export { createMarkdownComponents, MarkdownMathStyles, useMarkdownComponents } from "@/viewers/markdown/platform/createMarkdownComponents";
export { extractDocumentModel } from "@/viewers/markdown/platform/extractDocumentModel";
export type { SemanticDocumentModel, DocumentModelSection } from "@/viewers/markdown/platform/extractDocumentModel";
