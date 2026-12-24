import { useCallback, useEffect, useState } from "react";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { postViewerWebHostLog } from "@/bridge/hostBridge";
import { useViewSurfacePane } from "@/bridge/viewSurfaceLifecycle";
import { fetchHostedText } from "@/bridge/hostedFileFetch";
import { resolveMarkdownAssetUrl } from "@/viewers/markdown/markdownBaseUrl";

/**
 * Centre preview for local HTML files.
 *
 * The host maps the file's parent folder to the markdown-assets virtual host
 * (`hostedFileUrl` = `https://<vhost>/file.html`) and often embeds the body as
 * `hostedFileText`. Prefer the inline text / `vw_hosted_read` bridge — raw
 * `fetch(pm-md)` from the `pm-vw` shell is CORS-fragile and breaks after the
 * centre browser tears down (and remaps) the assets vhost.
 *
 * Render via `srcdoc` with a `<base href>` pointing at the folder so:
 *   - relative CSS/images/scripts still resolve on the assets vhost
 *   - the iframe is same-origin with the viewer shell (unlike `src=pm-md.localhost`,
 *     which is cross-origin and opaque to browser-use)
 *
 * `<base href>` cannot carry `?pmEpoch=` (relatives drop the query), so resolved
 * local `src` / `href` / `srcset` / CSS `url()` get the epoch explicitly.
 *
 * `data-tanit-content-url` exposes the logical page URL to browser-use.
 */
function folderBaseUrl(fileUrl: string): string {
  try {
    const u = new URL(fileUrl);
    const path = u.pathname.endsWith("/") ? u.pathname : u.pathname.replace(/[^/]+$/, "");
    return `${u.origin}${path}`;
  } catch {
    const trimmed = fileUrl.replace(/[#?].*$/, "");
    const slash = trimmed.lastIndexOf("/");
    return slash >= 0 ? trimmed.slice(0, slash + 1) : trimmed;
  }
}

function withBaseHref(html: string, baseHref: string): string {
  const baseTag = `<base href="${baseHref.replace(/"/g, "&quot;")}">`;
  if (/<head[\s>]/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
  }
  if (/<html[\s>]/i.test(html)) {
    return html.replace(/<html([^>]*)>/i, `<html$1><head>${baseTag}</head>`);
  }
  return `<!DOCTYPE html><html><head>${baseTag}</head><body>${html}</body></html>`;
}

function rewriteCssUrls(css: string, baseHref: string, assetEpoch?: number): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote: string, raw: string) => {
    const href = raw.trim();
    if (!href || href.startsWith("data:") || href.startsWith("#")) return full;
    return `url(${quote}${resolveMarkdownAssetUrl(href, baseHref, assetEpoch)}${quote})`;
  });
}

function rewriteSrcset(srcset: string, baseHref: string, assetEpoch?: number): string {
  return srcset
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return part;
      const split = trimmed.search(/\s/);
      const href = split === -1 ? trimmed : trimmed.slice(0, split);
      const desc = split === -1 ? "" : trimmed.slice(split);
      return resolveMarkdownAssetUrl(href, baseHref, assetEpoch) + desc;
    })
    .join(", ");
}

/** Cache-bust local vhost relatives. `<base href="…/?pmEpoch=">` does not propagate. */
function rewriteHtmlAssetUrls(html: string, baseHref: string, assetEpoch?: number): string {
  if (!baseHref || assetEpoch == null || assetEpoch <= 0) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const el of doc.querySelectorAll("[src], [href], [poster], [srcset]")) {
    if (el instanceof HTMLBaseElement) continue;
    const href = el.getAttribute("href");
    if (href && !href.startsWith("#") && !href.startsWith("mailto:") && !href.startsWith("javascript:")) {
      el.setAttribute("href", resolveMarkdownAssetUrl(href, baseHref, assetEpoch));
    }
    const src = el.getAttribute("src");
    if (src) el.setAttribute("src", resolveMarkdownAssetUrl(src, baseHref, assetEpoch));
    const poster = el.getAttribute("poster");
    if (poster) el.setAttribute("poster", resolveMarkdownAssetUrl(poster, baseHref, assetEpoch));
    const srcset = el.getAttribute("srcset");
    if (srcset) el.setAttribute("srcset", rewriteSrcset(srcset, baseHref, assetEpoch));
  }
  for (const el of doc.querySelectorAll("[style]")) {
    const style = el.getAttribute("style");
    if (style) el.setAttribute("style", rewriteCssUrls(style, baseHref, assetEpoch));
  }
  for (const el of doc.querySelectorAll("style")) {
    if (el.textContent) el.textContent = rewriteCssUrls(el.textContent, baseHref, assetEpoch);
  }
  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}

export function HtmlViewerPane({ status }: { status: ViewerWebStatus }) {
  const f = status.features ?? {};
  const err = typeof f.hostedFileError === "string" ? f.hostedFileError : "";
  const url = typeof f.hostedFileUrl === "string" ? f.hostedFileUrl : "";
  const inlineText = typeof f.hostedFileText === "string" ? f.hostedFileText : "";
  const fileName =
    typeof f.hostedFileName === "string" ? f.hostedFileName : "HTML file";

  const [srcDoc, setSrcDoc] = useState<string>("");
  const [loadError, setLoadError] = useState<string>("");
  const assetEpoch = status.requestEpoch;

  const applyLocate = useCallback(() => false, []);
  useViewSurfacePane({
    status,
    effectiveKind: "html",
    ready: Boolean(srcDoc) && !err && !loadError,
    apply: applyLocate,
  });

  useEffect(() => {
    postViewerWebHostLog(
      "warn",
      `[HtmlViewerPane] render kind=${status.viewerKind} url="${url}" inline=${inlineText.length} err="${err}" fileName="${fileName}"`,
    );
  }, [url, inlineText.length, err, fileName, status.viewerKind]);

  useEffect(() => {
    if (err) {
      setSrcDoc("");
      setLoadError("");
      return;
    }
    // Need a base URL for relative assets even when the body is inlined.
    if (!url && !inlineText) {
      setSrcDoc("");
      setLoadError("");
      return;
    }
    let cancelled = false;
    const ac = new AbortController();
    setSrcDoc("");
    setLoadError("");
    (async () => {
      try {
        const html =
          inlineText.length > 0
            ? inlineText
            : await fetchHostedText(url, ac.signal);
        if (cancelled) return;
        const base = url ? folderBaseUrl(url) : "";
        const withBase = base ? withBaseHref(html, base) : html;
        const doc = base ? rewriteHtmlAssetUrls(withBase, base, assetEpoch) : withBase;
        setSrcDoc(doc);
        postViewerWebHostLog(
          "warn",
          `[HtmlViewerPane] srcdoc ready url="${url}" inline=${inlineText.length > 0} bytes=${html.length}`,
        );
      } catch (e) {
        if (cancelled || (e instanceof DOMException && e.name === "AbortError")) return;
        const message = e instanceof Error ? e.message : String(e);
        setLoadError(message);
        postViewerWebHostLog(
          "error",
          `[HtmlViewerPane] load failed url="${url}" err="${message}"`,
        );
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [assetEpoch, err, inlineText, url]);

  if (err) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center p-6 text-center text-slate-600 dark:text-slate-400">
        <p className="mb-1 text-sm font-medium">Cannot preview HTML file</p>
        <p className="text-xs text-slate-500 dark:text-slate-500">{err}</p>
      </div>
    );
  }

  if (!url && !inlineText) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
        No HTML file loaded.
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center p-6 text-center text-slate-600 dark:text-slate-400">
        <p className="mb-1 text-sm font-medium">Cannot load HTML file</p>
        <p className="text-xs text-slate-500 dark:text-slate-500">{loadError}</p>
      </div>
    );
  }

  if (!srcDoc) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
        Loading {fileName}…
      </div>
    );
  }

  return (
    <iframe
      key={url}
      srcDoc={srcDoc}
      title={fileName}
      data-tanit-content-url={url}
      className="h-full w-full flex-1 border-0 bg-white"
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      onLoad={() =>
        postViewerWebHostLog("warn", `[HtmlViewerPane] iframe onLoad url="${url}" (srcdoc)`)
      }
      onError={() =>
        postViewerWebHostLog("error", `[HtmlViewerPane] iframe onError url="${url}"`)
      }
    />
  );
}
