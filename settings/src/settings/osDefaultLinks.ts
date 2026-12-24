import { isSystemBrowserUrl, openUrlDefault } from "@pm/shared/web/externalUrl";

/** Send http(s) anchors to the OS default browser instead of navigating Settings. */
export function installOsDefaultLinkClicks(): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented)
      return;
    const target = event.target;
    if (!(target instanceof Element))
      return;
    const anchor = target.closest("a");
    if (!anchor)
      return;
    const href = (anchor.getAttribute("href") || "").trim();
    if (!isSystemBrowserUrl(href))
      return;
    event.preventDefault();
    openUrlDefault(href);
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}
