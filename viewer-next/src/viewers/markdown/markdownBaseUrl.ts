import type { ViewerWebStatus } from "@/bridge/hostBridge";

function withAssetEpoch(href: string, assetEpoch?: number): string {
  if (assetEpoch == null || !Number.isFinite(assetEpoch) || assetEpoch <= 0) return href;
  if (!href.startsWith("http://") && !href.startsWith("https://")) return href;
  try {
    const resolved = new URL(href);
    resolved.searchParams.set("pmEpoch", String(Math.trunc(assetEpoch)));
    return resolved.href;
  } catch {
    return href;
  }
}

function sameOrigin(url: string, baseUrl: string): boolean {
  try {
    return new URL(url).origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}

/** Resolve relative markdown asset URLs against the document base. */
export function resolveMarkdownAssetUrl(
  url: string | undefined,
  baseUrl?: string,
  assetEpoch?: number,
): string {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("blob:")) {
    const keyed = url.indexOf("#__pm");
    return keyed > 0 ? url.slice(0, keyed) : url;
  }
  if (url.includes("${")) return url;
  if (url.startsWith("http://") || url.startsWith("https://")) {
    if (baseUrl && sameOrigin(url, baseUrl)) return withAssetEpoch(url, assetEpoch);
    return url;
  }
  if (!baseUrl) return url;
  try {
    return withAssetEpoch(new URL(url, baseUrl).href, assetEpoch);
  } catch {
    return url;
  }
}

/** Parent URL on the markdown-assets vhost for resolving relative links in Markdown mode. */
export function markdownBaseFromHostedUrl(url: string): string | undefined {
  if (!url) return undefined;
  const i = url.lastIndexOf("/");
  if (i <= 0) return undefined;
  return url.slice(0, i + 1);
}

/** Prefer host-provided base; fall back to the hosted file URL directory. */
export function resolveMarkdownBaseUrl(
  status: ViewerWebStatus,
  hostedUrl: string,
): string | undefined {
  const fromHost = status.features?.markdownBaseUrl;
  if (typeof fromHost === "string" && fromHost.length > 0) return fromHost;
  return markdownBaseFromHostedUrl(hostedUrl);
}
