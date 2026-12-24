import React, { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import {
  createMarkdownPipeline,
  MarkdownMathStyles,
  parseFrontmatter,
  type DocumentFrontmatter,
} from "@/viewers/markdown/platform";
import { preprocessMarkdownMedia } from "@/viewers/markdown/mediaProfile";
import { preprocessMarkdownMediaLinks } from "@/viewers/markdown/mediaLinkProfile";
import { MarkdownHostProvider } from "@/viewers/markdown/MarkdownHost";
import { tanitMarkdownHost } from "@/viewers/markdown/tanitMarkdownHost";
import type { MermaidBlockOptions, XbloxBlockOptions } from "@/viewers/markdown/MarkdownRenderer_Extensions";

// Prism grammars that use `extend()` must load after their base.
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-json";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-css";
import "prismjs/components/prism-markup";
import "prismjs/components/prism-python";
import "prismjs/components/prism-rust";

export type MarkdownRendererProps = {
  content: string;
  className?: string;
  variables?: Record<string, unknown>;
  theme?: "dark" | "light";
  baseUrl?: string;
  /** Absolute local path of the Markdown document, used for internal media links. */
  documentPath?: string;
  /** Host `requestEpoch` appended to resolved vhost asset URLs. */
  assetEpoch?: number;
  /** Mermaid behavior; the reusable renderer defaults to the standard engine. */
  mermaid?: MermaidBlockOptions;
  xblox?: XbloxBlockOptions;
  /** Enable inline/display math and KaTeX. Defaults to true. */
  math?: boolean;
  /** Called with parsed YAML frontmatter (if present). */
  onFrontmatter?: (meta: DocumentFrontmatter) => void;
};

function substituteVariables(content: string, variables?: Record<string, unknown>): string {
  if (!variables || Object.keys(variables).length === 0) return content;
  return content.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, key) => {
    const value = variables[key];
    if (value === null || value === undefined) return "";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
    return match;
  });
}

export function MarkdownRenderer({
  content,
  className = "",
  variables,
  theme,
  baseUrl,
  documentPath,
  assetEpoch,
  mermaid,
  xblox,
  math = true,
  onFrontmatter,
}: MarkdownRendererProps) {
  const host = useMemo(() => tanitMarkdownHost(), []);
  const xbloxOptions = useMemo(() => (theme ? { theme, ...xblox } : xblox), [theme, xblox]);
  const { frontmatter, body } = useMemo(() => parseFrontmatter(content), [content]);
  const sourceLineOffset = useMemo(() => {
    if (!body) return 0;
    const bodyOffset = content.indexOf(body);
    return bodyOffset > 0 ? (content.slice(0, bodyOffset).match(/\n/g)?.length ?? 0) : 0;
  }, [body, content]);

  const substitutedContent = useMemo(() => substituteVariables(body, variables), [body, variables]);
  const processedMedia = useMemo(
    () => preprocessMarkdownMedia(substitutedContent),
    [substitutedContent],
  );
  const processedLinks = useMemo(
    () => preprocessMarkdownMediaLinks(processedMedia.markdown),
    [processedMedia.markdown],
  );

  const { remarkPlugins, rehypePlugins, components } = useMemo(
    () =>
      createMarkdownPipeline({
        baseUrl,
        assetEpoch,
        mediaProfiles: processedMedia.images,
        mediaLinks: processedLinks.links,
        documentPath,
        mermaid,
        sourceLineOffset,
        xblox: xbloxOptions,
        theme,
      }, { math }),
    [assetEpoch, baseUrl, documentPath, math, mermaid, processedLinks.links, processedMedia.images, sourceLineOffset, theme, xbloxOptions],
  );

  const finalContent = processedLinks.markdown;

  React.useEffect(() => {
    onFrontmatter?.(frontmatter);
  }, [frontmatter, onFrontmatter]);

  const hasMath = useMemo(
    () => math && /\$\$[\s\S]+?\$\$|\$(?!\$)[^\n$]+\$|\\ce\{/.test(finalContent),
    [finalContent, math],
  );

  return (
    <MarkdownHostProvider host={host}>
      <div className={`pm-md max-w-none leading-relaxed ${className}`.trim()}>
        {hasMath ? <MarkdownMathStyles /> : null}
        <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
          {finalContent}
        </ReactMarkdown>
      </div>
    </MarkdownHostProvider>
  );
}

export type { DocumentFrontmatter };
