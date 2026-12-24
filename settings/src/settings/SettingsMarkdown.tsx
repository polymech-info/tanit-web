import { useMemo, type MouseEvent } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";

import { cn } from "@pm/shared/lib/utils";
import { isSystemBrowserUrl, openUrlDefault } from "@pm/shared/web/externalUrl";

type Props = {
  markdown: string;
  className?: string;
  /** Resolve relative README hrefs (Hub model page, skill folder, …). */
  hrefBase?: string;
};

function resolveMarkdownHref(href: string, hrefBase?: string): string {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("mailto:"))
    return trimmed;
  if (isSystemBrowserUrl(trimmed))
    return trimmed;
  if (!hrefBase)
    return trimmed;
  try {
    const base = hrefBase.endsWith("/") ? hrefBase : `${hrefBase}/`;
    return new URL(trimmed, base).href;
  } catch {
    return trimmed;
  }
}

function stripYamlFrontmatter(markdown: string): string {
  const match = markdown.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  if (!match) return markdown;
  const body = markdown.slice(match[0].length);
  return body.trim().length > 0 ? body : markdown;
}

function renderMarkdown(markdown: string): string {
  const raw = marked.parse(stripYamlFrontmatter(markdown), { async: false }) as string;
  return DOMPurify.sanitize(raw, {
    USE_PROFILES: { html: true },
  });
}

export function SettingsMarkdown({ markdown, className, hrefBase }: Props) {
  const html = useMemo(() => renderMarkdown(markdown), [markdown]);

  function onClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element))
      return;
    const anchor = target.closest("a");
    if (!anchor)
      return;
    const href = resolveMarkdownHref(anchor.getAttribute("href") || "", hrefBase);
    if (!isSystemBrowserUrl(href))
      return;
    event.preventDefault();
    event.stopPropagation();
    openUrlDefault(href);
  }

  return (
    <div
      className={cn("pm-settings-md", className)}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={onClick}
    />
  );
}
