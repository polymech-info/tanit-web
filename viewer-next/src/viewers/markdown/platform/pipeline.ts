import "@/viewers/markdown/platform/katexSetup";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkDirective from "remark-directive";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import type { PluggableList } from "unified";
import { parseFrontmatter } from "@/viewers/markdown/platform/frontmatter";
import { markdownSanitizeSchema } from "@/viewers/markdown/platform/sanitizeSchema";
import { remarkCitationToHtml, remarkCitations } from "@/viewers/markdown/platform/remark/remarkCitations";
import { remarkHeadingIds } from "@/viewers/markdown/platform/remark/remarkHeadingIds";
import { remarkDirectiveRehype } from "@/viewers/markdown/platform/rehype/rehypeDirectives";
import { bootstrapBlockRegistry } from "@/viewers/markdown/platform/bootstrapBlocks";
import { bootstrapDirectiveRegistry } from "@/viewers/markdown/platform/components/Directives";
import { createMarkdownComponents } from "@/viewers/markdown/platform/createMarkdownComponents";
import type { CreateMarkdownComponentsOptions } from "@/viewers/markdown/platform/createMarkdownComponents";
import type { MarkdownPipelineOptions, MarkdownRendererPlatform } from "@/viewers/markdown/platform/types";

let platformBootstrapped = false;

function ensurePlatformBootstrapped(): void {
  if (platformBootstrapped) return;
  platformBootstrapped = true;
  bootstrapDirectiveRegistry();
  bootstrapBlockRegistry();
}

export function createMarkdownPipeline(
  componentOptions: CreateMarkdownComponentsOptions,
  pipelineOptions: MarkdownPipelineOptions = {},
): MarkdownRendererPlatform {
  ensurePlatformBootstrapped();

  const math = pipelineOptions.math !== false;
  const directives = pipelineOptions.directives !== false;
  const citations = pipelineOptions.citations !== false;

  const remarkPlugins: PluggableList = [
    remarkGfm,
    remarkHeadingIds,
    ...(math ? [remarkMath] : []),
    ...(directives ? [remarkDirective, remarkDirectiveRehype] : []),
    ...(citations ? [remarkCitations, remarkCitationToHtml] : []),
  ];

  const rehypePlugins: PluggableList = [
    rehypeRaw,
    ...(math ? ([[rehypeKatex, { strict: "ignore", trust: false, throwOnError: false }]] as PluggableList) : []),
    [rehypeSanitize, markdownSanitizeSchema] as PluggableList[number],
  ];

  return {
    remarkPlugins,
    rehypePlugins,
    components: createMarkdownComponents(componentOptions),
    parseDocument: parseFrontmatter,
  };
}

export { ensurePlatformBootstrapped };
