import { hasWebviewHost, openProtocolUri, postToHost } from "./hostBridge";

/** Absolute http(s) links that should open in the system browser inside WebView2. */
export function isSystemBrowserUrl(href: string): boolean {
  return href.startsWith("http://") || href.startsWith("https://");
}

/** Registered `tanit://` protocol URI (same length/null checks as `openProtocolUri`). */
export function isProtocolUri(href: string): boolean {
  const trimmed = href.trim();
  return trimmed.startsWith("tanit://") && trimmed.length <= 4096 && !trimmed.includes("\0");
}

export function openUrlDefault(url: string): void {
  const trimmed = url.trim();
  if (!trimmed || !isSystemBrowserUrl(trimmed)) return;

  if (hasWebviewHost()) {
    postToHost({ kind: "openUrlDefault", url: trimmed });
    return;
  }

  if (typeof window !== "undefined") {
    window.open(trimmed, "_blank", "noopener,noreferrer");
  }
}

/**
 * Intercept http(s) link clicks in the embedded host so WebView2 does not navigate
 * in-place. Returns true when the click was handled.
 */
export function handleSystemBrowserLinkClick(
  href: string,
  e: { preventDefault: () => void },
  onCustomClick?: (href: string, e: { preventDefault: () => void }) => void,
): boolean {
  if (!isSystemBrowserUrl(href)) {
    onCustomClick?.(href, e);
    return Boolean(onCustomClick);
  }

  if (!hasWebviewHost()) return false;

  e.preventDefault();
  openUrlDefault(href);
  return true;
}

/**
 * User-clicked app link: `tanit://` goes through the registered OS handler;
 * absolute http(s) opens in the system browser. Returns true when handled.
 */
export function handleAppLinkClick(
  href: string,
  e: { preventDefault: () => void },
): boolean {
  const trimmed = href.trim();
  if (isProtocolUri(trimmed)) {
    e.preventDefault();
    openProtocolUri(trimmed);
    return true;
  }
  return handleSystemBrowserLinkClick(trimmed, e);
}
