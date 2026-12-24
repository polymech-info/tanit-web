import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ExternalLink, Maximize2, X } from "lucide-react";
import { handleSystemBrowserLinkClick } from "@pm/shared/web/externalUrl";
import { useMarkdownHost } from "@/viewers/markdown/MarkdownHost";
import { useResolvedCaption } from "@/viewers/markdown/mediaCaption";
import {
  isRemoteMarkdownHref,
  looksLikeCommandVariablePath,
  resolveLocalMarkdownLinkPath,
  type ParsedMarkdownMediaLink,
} from "@/viewers/markdown/mediaLinkProfile";

type MarkdownMediaLinkProps = {
  profile: ParsedMarkdownMediaLink;
  resolvedHref: string;
  documentPath?: string;
  children: ReactNode;
  className?: string;
};

export function MarkdownMediaLink({
  profile,
  resolvedHref,
  documentPath,
  children,
  className,
}: MarkdownMediaLinkProps) {
  const host = useMarkdownHost();
  const title = useResolvedCaption(
    { defaultValue: profile.title, variants: profile.titles ?? {} },
  );
  const [lightbox, setLightbox] = useState(false);
  const ownsNativeFullscreenRef = useRef(false);
  const localPath = resolveLocalMarkdownLinkPath(profile.href, documentPath);
  const canLightbox = profile.viewer === "image" || profile.viewer === "video";
  const useNativeVideo = Boolean(host.openNativeVideo) && profile.viewer === "video" && (
    looksLikeCommandVariablePath(profile.href) || (profile.player ?? "native") === "native"
  );
  const nativeVideoSource = useNativeVideo
    ? localPath ?? (isRemoteMarkdownHref(profile.href) ? profile.href : undefined)
    : undefined;
  const fullMedia = profile.fullscreen === "full";

  const enterNativeFullscreen = (preset: "frame" | "immersive") => {
    ownsNativeFullscreenRef.current = true;
    requestAnimationFrame(() => host.startFullscreen?.(preset));
  };

  const closeLightbox = () => {
    setLightbox(false);
    if (ownsNativeFullscreenRef.current) {
      ownsNativeFullscreenRef.current = false;
      requestAnimationFrame(() => host.stopFullscreen?.());
    }
  };

  useEffect(() => {
    if (!lightbox) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeLightbox();
    };
    const removeHostListener = host.onFullscreenChanged?.((active) => {
      if (active !== false) return;
      if (!ownsNativeFullscreenRef.current) return;
      ownsNativeFullscreenRef.current = false;
      requestAnimationFrame(() => setLightbox(false));
    });
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("keydown", close);
      removeHostListener?.();
      if (ownsNativeFullscreenRef.current) {
        ownsNativeFullscreenRef.current = false;
        requestAnimationFrame(() => host.stopFullscreen?.());
      }
    };
  }, [host, lightbox]);

  const openLightbox = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    setLightbox(true);
    if (profile.fullscreen && profile.fullscreen !== "none") {
      enterNativeFullscreen(profile.fullscreen === "full" ? "immersive" : profile.fullscreen);
    }
  };

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (profile.protocol === "tanit") {
      event.preventDefault();
      host.openProtocolUri?.(profile.href);
      return;
    }

    if (profile.viewer === "video" && nativeVideoSource && host.openNativeVideo && profile.open !== "browser") {
      event.preventDefault();
      host.openNativeVideo({
        source: nativeVideoSource,
        open: profile.open,
        fullscreen: profile.fullscreen,
        subs: {
          mode: profile.sub,
          slang: profile.slang,
          subAuto: profile.subAuto,
          file: profile.subFile
            ? resolveLocalMarkdownLinkPath(profile.subFile, documentPath) ?? profile.subFile
            : undefined,
        },
      });
      return;
    }

    if (profile.viewer === "video" && !useNativeVideo && profile.open !== "browser") {
      openLightbox(event);
      return;
    }

    if (profile.open === "lightbox" && canLightbox) {
      openLightbox(event);
      return;
    }

    if ((profile.open === "viewer" || profile.open === "default") && localPath && host.openPathInternal) {
      event.preventDefault();
      host.openPathInternal(localPath);
      if (profile.fullscreen && profile.fullscreen !== "none") {
        host.startFullscreen?.(profile.fullscreen === "full" ? "immersive" : profile.fullscreen);
      }
      return;
    }

    if (profile.open === "viewer" && isRemoteMarkdownHref(profile.href) && canLightbox) {
      openLightbox(event);
      return;
    }

    handleSystemBrowserLinkClick(profile.href, event);
  };

  return (
    <>
      <a
        href={resolvedHref}
        title={title || undefined}
        target={isRemoteMarkdownHref(profile.href) ? "_blank" : undefined}
        rel={isRemoteMarkdownHref(profile.href) ? "noopener noreferrer" : undefined}
        onClick={handleClick}
        className={className}
      >
        {children}
        {profile.open === "lightbox" ? (
          <Maximize2 className="ml-1 inline h-3.5 w-3.5 align-[-0.1em]" aria-hidden="true" />
        ) : profile.open === "browser" && isRemoteMarkdownHref(profile.href) ? (
          <ExternalLink className="ml-1 inline h-3.5 w-3.5 align-[-0.1em]" aria-hidden="true" />
        ) : null}
      </a>
      {lightbox ? (
        <span
          role="dialog"
          aria-modal="true"
          aria-label={title || profile.label || "Media preview"}
          className={`fixed inset-0 z-[100] flex items-center justify-center bg-black/90 ${fullMedia ? "p-0" : "p-4"}`}
          onClick={closeLightbox}
        >
          {host.startFullscreen ? (
            <button
              type="button"
              className="absolute right-16 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/80 bg-black/90 text-white shadow-2xl hover:bg-black"
              onClick={(event) => {
                event.stopPropagation();
                enterNativeFullscreen("immersive");
              }}
              aria-label="Enter native fullscreen"
              title="Enter native fullscreen"
            >
              <Maximize2 className="h-5 w-5" />
            </button>
          ) : null}
          <button
            type="button"
            className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/80 bg-black/90 text-white shadow-2xl hover:bg-black"
            onClick={closeLightbox}
            aria-label="Close media preview"
          >
            <X className="h-5 w-5" />
          </button>
          {profile.viewer === "video" ? (
            <video
              src={resolvedHref}
              title={title || profile.label}
              controls
              autoPlay
              playsInline
              className="h-full w-full bg-black object-contain"
              onClick={(event) => event.stopPropagation()}
            />
          ) : (
            <img
              src={resolvedHref}
              alt={profile.label}
              className="h-full w-full object-contain"
              onClick={(event) => event.stopPropagation()}
            />
          )}
        </span>
      ) : null}
    </>
  );
}
