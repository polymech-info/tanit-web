import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { handleSystemBrowserLinkClick, isSystemBrowserUrl } from "../web/externalUrl";

export type ExternalLinkProps = AnchorHTMLAttributes<HTMLAnchorElement>;

/**
 * Anchor that opens absolute http(s) URLs in the OS default browser when running
 * inside the Win32 WebView2 host; falls back to a normal tab in plain browsers.
 */
export function ExternalLink({ href, onClick, target, rel, ...props }: ExternalLinkProps) {
  const external = typeof href === "string" && isSystemBrowserUrl(href);

  return (
    <a
      href={href}
      target={external ? "_blank" : target}
      rel={external ? "noopener noreferrer" : rel}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (href && handleSystemBrowserLinkClick(href, e)) return;
        onClick?.(e);
      }}
      {...props}
    />
  );
}
