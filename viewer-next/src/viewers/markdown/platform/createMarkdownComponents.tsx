import React, { useCallback, useMemo } from "react";
import type { Components } from "react-markdown";
import Prism from "prismjs";
import { postToHost } from "@/bridge/hostBridge";
import { handleSystemBrowserLinkClick, isSystemBrowserUrl } from "@pm/shared/web/externalUrl";
import { resolveMarkdownAssetUrl } from "@/viewers/markdown/markdownBaseUrl";
import { headingSlug } from "@/viewers/markdown/platform/slugify";
import { getDirective } from "@/viewers/markdown/platform/registries/directiveRegistry";
import { getBlock, isBlockCodeClass, isBlockLanguage } from "@/viewers/markdown/platform/registries/blockRegistry";
import { Citation } from "@/viewers/markdown/platform/components/Citation";
import { renderRegisteredBlock, type BlockRenderOptions } from "@/viewers/markdown/platform/bootstrapBlocks";
import { useKatexCss } from "@/viewers/markdown/platform/components/MathBlock";
import { MarkdownMedia } from "@/viewers/markdown/MarkdownMedia";
import type { ParsedMarkdownImage } from "@/viewers/markdown/mediaProfile";
import { MarkdownMediaLink } from "@/viewers/markdown/MarkdownMediaLink";
import { looksLikeCommandVariablePath, type ParsedMarkdownMediaLink } from "@/viewers/markdown/mediaLinkProfile";

const getPlainText = (children: React.ReactNode): string => {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(getPlainText).join("");
  if (React.isValidElement(children)) return getPlainText((children.props as { children?: React.ReactNode }).children);
  return "";
};

function pasteCodeInConsole(text: string) {
  const code = text.replace(/\n$/, "");
  if (!code.trim()) return;
  postToHost({
    t: "cweb_bus",
    payload: { t: "cweb_host", cmd: "pasteInConsole", text: code },
  });
}

function sendCodeToChat(text: string) {
  const code = text.replace(/\n$/, "");
  if (!code.trim()) return;
  postToHost({
    t: "cweb_bus",
    payload: { t: "cweb_host", cmd: "insertInChat", text: code },
  });
}

function copyCodeToClipboard(text: string) {
  const code = text.replace(/\n$/, "");
  if (!code) return;
  void navigator.clipboard?.writeText(code).catch(() => {
    const ta = document.createElement("textarea");
    ta.value = code;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch {
      /* clipboard unavailable */
    } finally {
      ta.remove();
    }
  });
}

function KatexCssLoader() {
  useKatexCss();
  return null;
}

export type CreateMarkdownComponentsOptions = BlockRenderOptions & {
  baseUrl?: string;
  /** Host `requestEpoch` — cache-busts vhost asset URLs across folder remaps. */
  assetEpoch?: number;
  /** Number of source lines removed before react-markdown parses the body (frontmatter). */
  sourceLineOffset?: number;
  /** Parsed image/video profiles keyed by their per-instance source fragment. */
  mediaProfiles?: ParsedMarkdownImage[];
  /** Parsed media-aware links keyed by their per-instance href fragment. */
  mediaLinks?: ParsedMarkdownMediaLink[];
  /** Absolute local Markdown path for resolving internal viewer links. */
  documentPath?: string;
};

export function createMarkdownComponents(options: CreateMarkdownComponentsOptions): Components {
  const resolveUrl = (url: string | undefined) =>
    resolveMarkdownAssetUrl(url, options.baseUrl, options.assetEpoch);
  const sourcePositionProps = (node: unknown) => {
    const position = (node as { position?: { start?: { line?: number }; end?: { line?: number } } } | undefined)?.position;
    const start = position?.start?.line;
    const end = position?.end?.line;
    const offset = options.sourceLineOffset ?? 0;
    return {
      ...(typeof start === "number" ? { "data-pm-source-start": start + offset } : {}),
      ...(typeof end === "number" ? { "data-pm-source-end": end + offset } : {}),
    };
  };

  const heading = (Tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6") => {
    const Comp = ({
      children,
      id,
      node,
      ...props
    }: React.HTMLAttributes<HTMLHeadingElement> & { node?: unknown }) => {
      const text = getPlainText(children);
      const resolvedId = id || headingSlug(text);
      return (
        <Tag id={resolvedId} {...sourcePositionProps(node)} {...props}>
          {children}
        </Tag>
      );
    };
    Comp.displayName = Tag;
    return Comp;
  };

  const hasImageInTree = (n: unknown): boolean => {
    if (!n || typeof n !== "object") return false;
    const o = n as { type?: string; tagName?: string; children?: unknown[] };
    if (o.type === "element" && o.tagName === "img") return true;
    if (Array.isArray(o.children)) return o.children.some(hasImageInTree);
    return false;
  };

  return {
    h1: heading("h1"),
    h2: heading("h2"),
    h3: heading("h3"),
    h4: heading("h4"),
    h5: heading("h5"),
    h6: heading("h6"),
    a: ({ href, children, ...props }) => {
      if (!href) return <span {...props}>{children}</span>;
      const mediaLink = options.mediaLinks?.find((link) => link.keyedHref === href);
      if (mediaLink) {
        return (
          <MarkdownMediaLink
            profile={mediaLink}
                resolvedHref={mediaLink.protocol || looksLikeCommandVariablePath(mediaLink.href)
              ? mediaLink.href
              : resolveUrl(mediaLink.href)}
            documentPath={options.documentPath}
            className={props.className}
          >
            {children}
          </MarkdownMediaLink>
        );
      }
      const resolved = resolveUrl(href);
      const ext =
        isSystemBrowserUrl(href) ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("data:") ||
        href.startsWith("#");
      return (
        <a
          href={resolved}
          target={ext ? "_blank" : undefined}
          rel={ext ? "noopener noreferrer" : undefined}
          onClick={(e) => handleSystemBrowserLinkClick(href, e)}
          {...props}
        >
          {children}
        </a>
      );
    },
    img: ({ src, alt, className, ...props }) => {
      const profile = options.mediaProfiles?.find((image) => image.src === src)?.profile;
      if (profile) {
        return (
          <MarkdownMedia
            src={src ?? ""}
            alt={alt ?? ""}
            profile={profile}
            resolveUrl={resolveUrl}
              documentPath={options.documentPath}
            className={className}
          />
        );
      }
      const resolved = resolveUrl(src);
      const embedded = resolved.startsWith("data:") || resolved.startsWith("blob:");
      return <img src={resolved} alt={alt ?? ""} loading={embedded ? "eager" : "lazy"} className={className} {...props} />;
    },
    p: ({ node, children, ...props }) => {
      if (hasImageInTree(node)) return <div {...sourcePositionProps(node)} {...props}>{children}</div>;
      return <p {...sourcePositionProps(node)} {...props}>{children}</p>;
    },
    blockquote: ({ node, ...props }) => <blockquote {...sourcePositionProps(node)} {...props} />,
    ul: ({ node, ...props }) => <ul {...sourcePositionProps(node)} {...props} />,
    ol: ({ node, ...props }) => <ol {...sourcePositionProps(node)} {...props} />,
    li: ({ node, checked: _checked, ...props }) => <li {...sourcePositionProps(node)} {...props} />,
    input: ({ node: _node, checked, ...props }) => {
      if (props.type === "checkbox") {
        return <input {...props} checked={Boolean(checked)} readOnly />;
      }
      return <input {...props} />;
    },
    table: ({ node, ...props }) => (
      <div className="my-2 overflow-x-auto" {...sourcePositionProps(node)}>
        <table {...props} />
      </div>
    ),
    cite: ({ children, ...props }) => {
      const citeKey = (props as { dataCite?: string }).dataCite ?? "";
      const pages = (props as { dataPages?: string }).dataPages;
      const suppressAuthor = (props as { dataSuppressAuthor?: string }).dataSuppressAuthor === "true";
      if (citeKey) return <Citation citeKey={citeKey} pages={pages} suppressAuthor={suppressAuthor} />;
      return <cite {...props}>{children}</cite>;
    },
    div: ({ children, ...props }) => {
      const directive = (props as { dataDirective?: string }).dataDirective;
      const title = (props as { dataDirectiveTitle?: string }).dataDirectiveTitle;
      if (directive) {
        const definition = getDirective(directive);
        if (definition) {
          const Component = definition.component;
          return <Component title={title}>{children}</Component>;
        }
      }
      return <div {...props}>{children}</div>;
    },
    code: ({ className: cn, children, ...props }) => {
      const match = /language-([\w-]+)/.exec(cn || "");
      const language = match ? match[1] : "";
      if (!match) {
        return (
          <code className={cn} {...props}>
            {children}
          </code>
        );
      }
      const text = String(children).replace(/\n$/, "");

      if (isBlockLanguage(language)) {
        return renderRegisteredBlock(language, text, options);
      }

      let prismLang = language;
      if (language === "ts" || language === "tsx") prismLang = "typescript";
      if (language === "js" || language === "jsx") prismLang = "javascript";
      if (language === "sh" || language === "shell") prismLang = "bash";
      if (language === "html" || language === "xml") prismLang = "markup";
      if (language === "c" || language === "h") prismLang = "cpp";

      if (Prism.languages[prismLang]) {
        try {
          const html = Prism.highlight(text, Prism.languages[prismLang], prismLang);
          return <code className={cn} {...props} dangerouslySetInnerHTML={{ __html: html }} />;
        } catch {
          /* fall through */
        }
      }
      return (
        <code className={cn} {...props}>
          {children}
        </code>
      );
    },
    pre: ({ node, children, ...props }) => {
      const text = getPlainText(children);
      const child = Array.isArray(children) ? children[0] : children;
      if (React.isValidElement(child)) {
        const childProps = child.props as { className?: unknown };
        const cn = typeof childProps.className === "string" ? childProps.className : "";
        if (isBlockCodeClass(cn)) {
          const match = /\blanguage-([\w-]+)\b/.exec(cn);
          const language = match?.[1] ?? "";
          const block = getBlock(language);
          if (block) {
            return renderRegisteredBlock(language, text.replace(/\n$/, ""), options);
          }
        }
      }
      return (
        <div className="pm-code-block" {...sourcePositionProps(node)}>
          <div className="pm-code-actions">
            <button
              type="button"
              className="pm-code-action-btn"
              title="Stage in console"
              aria-label="Stage code in console"
              onClick={() => pasteCodeInConsole(text)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m7 8 4 4-4 4" />
                <path d="M13 17h4" />
                <path d="M4 5h16v14H4z" />
              </svg>
            </button>
            <button
              type="button"
              className="pm-code-action-btn"
              title="Send to chat"
              aria-label="Send code to chat"
              onClick={() => sendCodeToChat(text)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 6h14v9H8l-3 3z" />
                <path d="m13 9 3 2-3 2" />
                <path d="M9 11h6" />
              </svg>
            </button>
            <button
              type="button"
              className="pm-code-action-btn"
              title="Copy code"
              aria-label="Copy code"
              onClick={() => copyCodeToClipboard(text)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8 8h10v12H8z" />
                <path d="M6 16H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
              </svg>
            </button>
          </div>
          <pre {...props} className={props.className}>
            {children}
          </pre>
        </div>
      );
    },
  };
}

/** Invisible helper rendered alongside markdown when math may appear. */
export function MarkdownMathStyles() {
  return <KatexCssLoader />;
}

export function useMarkdownComponents(options: CreateMarkdownComponentsOptions): Components {
  return useMemo(
    () => createMarkdownComponents(options),
    [options.assetEpoch, options.baseUrl, options.documentPath, options.mediaLinks, options.mediaProfiles, options.mermaid, options.sourceLineOffset, options.theme, options.xblox],
  );
}

export function useResolveMarkdownUrl(baseUrl?: string, assetEpoch?: number) {
  return useCallback(
    (url: string | undefined) => resolveMarkdownAssetUrl(url, baseUrl, assetEpoch),
    [assetEpoch, baseUrl],
  );
}
