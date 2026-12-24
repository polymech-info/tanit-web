import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Maximize2, Pause, Play, X } from "lucide-react";
import { createPortal } from "react-dom";
import { isRemoteMarkdownHref, looksLikeCommandVariablePath, resolveLocalMarkdownLinkPath } from "@/viewers/markdown/mediaLinkProfile";
import { useMarkdownHost } from "@/viewers/markdown/MarkdownHost";
import { useResolvedCaption } from "@/viewers/markdown/mediaCaption";
import {
  stripMediaProfileFragment,
  type MarkdownImageProfile,
  type MarkdownMediaProfile,
} from "@/viewers/markdown/mediaProfile";

function useMediaCaption(profile: MarkdownImageProfile): string | null {
  return useResolvedCaption(
    { defaultValue: profile.caption ?? undefined, variants: profile.captions ?? {} },
  );
}

type MarkdownMediaProps = {
  src: string;
  sourceHref?: string;
  alt: string;
  profile: MarkdownImageProfile;
  resolveUrl: (url: string | undefined) => string;
  documentPath?: string;
  className?: string;
};

function mediaStyle(profile: MarkdownImageProfile): CSSProperties {
  const maxWidth = profile.media?.maxWidth ?? profile.inline.maxWidth;
  return maxWidth ? { maxWidth: `${maxWidth}px` } : {};
}

function overlayClass(overlay: MarkdownMediaProfile["overlay"]): string {
  if (overlay === "none") return "";
  if (overlay === "light") return "bg-black/15";
  if (overlay === "dark") return "bg-black/60";
  return "bg-black/35";
}

function playCoverScrim(overlay: MarkdownMediaProfile["overlay"]): string {
  if (overlay === "none") return "bg-transparent group-hover:bg-black/15";
  if (overlay === "light") return "bg-black/20 group-hover:bg-black/30";
  if (overlay === "dark") return "bg-black/65 group-hover:bg-black/75";
  return "bg-black/40 group-hover:bg-black/50";
}

function MarkdownPlayCover({
  label,
  overlay,
  title,
  onClick,
}: {
  label: string;
  overlay: MarkdownMediaProfile["overlay"];
  title?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="group absolute inset-0 z-[3] flex items-center justify-center border-0 bg-transparent p-0"
      onClick={onClick}
      aria-label={`Play ${label}`}
      title={title ?? "Play"}
    >
      <span className={`absolute inset-0 transition-colors ${playCoverScrim(overlay)}`} />
      <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-white/95 text-slate-950 shadow-2xl ring-1 ring-black/10 transition-transform group-hover:scale-105">
        <Play className="ml-1 h-10 w-10 fill-current" />
      </span>
    </button>
  );
}

function videoMime(src: string, format?: MarkdownMediaProfile["format"]): string | undefined {
  if (/\.webm(?:[?#]|$)/i.test(src)) return "video/webm";
  if (/\.(?:mp4|m4v|mov)(?:[?#]|$)/i.test(src)) return "video/mp4";
  if (/\.ogg?(?:[?#]|$)/i.test(src)) return "video/ogg";
  if (/\.m3u8(?:[?#]|$)/i.test(src)) return "application/x-mpegURL";
  if (format === "webm") return "video/webm";
  if (format === "mp4") return "video/mp4";
  if (format === "hls") return "application/x-mpegURL";
  return undefined;
}

function MarkdownImage({
  src,
  alt,
  profile,
  className,
}: Omit<MarkdownMediaProps, "resolveUrl">) {
  const host = useMarkdownHost();
  const caption = useMediaCaption(profile);
  const [lightbox, setLightbox] = useState(false);
  const ownsNativeFullscreenRef = useRef(false);
  const fullMedia = profile.media?.fullscreen === "full";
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

  const image = (
    <img
      src={src}
      alt={alt}
      title={caption || undefined}
      loading={src.startsWith("data:") || src.startsWith("blob:") ? "eager" : "lazy"}
      className={[
        "block h-auto max-w-full object-contain",
        profile.media?.fit === "cover" ? "aspect-video w-full object-cover" : "",
        className ?? "",
        profile.className ?? "",
      ].filter(Boolean).join(" ")}
      style={mediaStyle(profile)}
    />
  );

  return (
    <span className="my-4 block">
      <button
        type="button"
        className="group relative mx-auto block max-w-full cursor-zoom-in border-0 bg-transparent p-0 text-left"
        style={mediaStyle(profile)}
        onClick={() => {
          setLightbox(true);
          const fullscreen = profile.media?.fullscreen;
          if (fullscreen && fullscreen !== "none") {
            enterNativeFullscreen(fullscreen === "full" ? "immersive" : fullscreen);
          }
        }}
        title="Open image"
      >
        {image}
        <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-black/55 p-1.5 text-white opacity-0 transition-opacity group-hover:opacity-100">
          <Maximize2 className="h-4 w-4" />
        </span>
      </button>
      {caption ? (
        <span className="mt-2 block text-center text-sm italic text-slate-500 dark:text-slate-400">
          {caption}
        </span>
      ) : null}
      {lightbox ? (
        <span
          role="dialog"
          aria-modal="true"
          aria-label={alt || caption || "Image preview"}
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
            aria-label="Close image preview"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={src}
            alt={alt}
            className={fullMedia ? "h-full w-full object-contain" : "max-h-full max-w-full object-contain"}
            style={!fullMedia && profile.lightbox.maxWidth ? { maxWidth: `${profile.lightbox.maxWidth}px` } : undefined}
            onClick={(event) => event.stopPropagation()}
          />
        </span>
      ) : null}
    </span>
  );
}

function MarkdownVideo({
  src,
  sourceHref,
  alt,
  profile,
  resolveUrl,
  documentPath,
  className,
}: MarkdownMediaProps) {
  const host = useMarkdownHost();
  const caption = useMediaCaption(profile);
  const media = profile.media!;
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(Boolean(media.autoplay && !media.autoplayInView));
  const [fullscreenPlayback, setFullscreenPlayback] = useState(false);
  const ownsNativeFullscreenRef = useRef(false);
  const originalSource = sourceHref ?? stripMediaProfileFragment(src);
  const variableSource = looksLikeCommandVariablePath(originalSource);
  const localPath = resolveLocalMarkdownLinkPath(originalSource, documentPath);
  const nativeSource = localPath ?? (isRemoteMarkdownHref(originalSource) ? originalSource : undefined);
  const useNativePlayer = Boolean(host.openNativeVideo) && Boolean(nativeSource) && (
    variableSource || (media.player ?? "native") === "native"
  );
  const clickOpensNative = Boolean(
    useNativePlayer &&
    media.open !== "browser" &&
    (
      variableSource ||
      media.open === "lightbox" ||
      media.open === "viewer" ||
      (media.fullscreen != null && media.fullscreen !== "none")
    ),
  );
  const mobileSrc = variableSource ? "" : resolveUrl(media.mobileSrc);
  const posterSrc = resolveUrl(media.posterSrc);
  const autoplay = Boolean(media.autoplay);
  const muted = media.muted ?? autoplay;
  const isBanner = media.mode === "banner" || media.mode === "banner-full";
  const controls = media.controls ?? !isBanner;
  const ambientInline = Boolean((autoplay || media.autoplayInView) && !clickOpensNative);
  const wantsPlayCover = !isBanner && (
    variableSource ||
    (media.controls === false && !ambientInline) ||
    media.renderer === "video-card"
  );
  const [started, setStarted] = useState(!wantsPlayCover);
  const showPlayCover = wantsPlayCover && !started;
  const preload = variableSource
    ? "none"
    : media.preload
      ?? (media.autoplayInView ? "none" : (media.controls === false && !ambientInline ? "auto" : "metadata"));
  const fitClass = media.fit === "contain" ? "object-contain" : "object-cover";
  const minHeight = media.minHeight ?? (isBanner ? 500 : undefined);
  const framed = isBanner || wantsPlayCover;
  const playLabel = caption || alt || "video";

  const closeFullscreenPlayback = () => {
    setFullscreenPlayback(false);
    if (ownsNativeFullscreenRef.current) {
      ownsNativeFullscreenRef.current = false;
      requestAnimationFrame(() => host.stopFullscreen?.());
    }
  };

  const openNativePlayback = () => {
    if (!nativeSource || !host.openNativeVideo) return;
    host.openNativeVideo({
      source: nativeSource,
      open: media.open ?? "lightbox",
      fullscreen: media.fullscreen,
      play: media.autoplay !== false,
      subs: {
        mode: media.sub,
        slang: media.slang,
        subAuto: media.subAuto,
        file: media.subFile ? resolveLocalMarkdownLinkPath(media.subFile, documentPath) ?? media.subFile : undefined,
      },
    });
  };

  const openFullscreenPlayback = () => {
    videoRef.current?.pause();
    if (useNativePlayer && nativeSource) {
      openNativePlayback();
      return;
    }
    ownsNativeFullscreenRef.current = true;
    setFullscreenPlayback(true);
    requestAnimationFrame(() => host.startFullscreen?.("immersive"));
  };

  useEffect(() => {
    if (!fullscreenPlayback) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFullscreenPlayback();
    };
    const removeHostListener = host.onFullscreenChanged?.((active) => {
      if (active !== false) return;
      if (!ownsNativeFullscreenRef.current) return;
      ownsNativeFullscreenRef.current = false;
      requestAnimationFrame(() => setFullscreenPlayback(false));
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
  }, [fullscreenPlayback, host]);

  useEffect(() => {
    if (!media.autoplayInView || !containerRef.current) return;
    const video = videoRef.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (!video) return;
      if (entry?.isIntersecting) {
        void video.play().catch(() => {});
      } else {
        video.pause();
      }
    }, { threshold: 0.35 });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [media.autoplayInView]);

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  const activateCover = () => {
    if (clickOpensNative) {
      openNativePlayback();
      return;
    }
    setStarted(true);
    requestAnimationFrame(() => void videoRef.current?.play().catch(() => {}));
  };

  const video = (
    <video
      ref={videoRef}
      src={variableSource || mobileSrc ? undefined : src}
      poster={posterSrc || undefined}
      title={caption || alt || undefined}
      controls={controls && started}
      autoPlay={autoplay && !media.autoplayInView && started && !showPlayCover}
      muted={muted}
      loop={media.loop ?? false}
      playsInline
      preload={preload}
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onClick={() => {
        if (media.controls !== false || !started || clickOpensNative) return;
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) {
          void video.play().catch(() => {});
          return;
        }
        video.pause();
        setStarted(false);
      }}
      className={[
        "block max-w-full bg-black",
        framed ? `absolute inset-0 h-full w-full ${fitClass}` : `h-auto w-full ${fitClass}`,
        className ?? "",
      ].filter(Boolean).join(" ")}
    >
      {mobileSrc ? <source media="(max-width: 767px)" src={mobileSrc} type={videoMime(mobileSrc, media.format)} /> : null}
      {mobileSrc ? <source src={src} type={videoMime(src, media.format)} /> : null}
      Your browser does not support this video.
    </video>
  );

  return (
    <span
      className={[
        "my-4 block overflow-hidden not-prose",
        wantsPlayCover || media.renderer === "video-card"
          ? "rounded-xl border border-slate-200 bg-black shadow-sm dark:border-white/10"
          : "",
        profile.className ?? "",
      ].filter(Boolean).join(" ")}
      style={{ ...mediaStyle(profile), marginInline: "auto" }}
    >
      <span
        ref={containerRef}
        className={[
          "relative block w-full overflow-hidden",
          framed && !isBanner ? "aspect-video bg-black" : "",
          isBanner ? "flex flex-col justify-end bg-slate-900" : "",
        ].filter(Boolean).join(" ")}
        style={minHeight ? { minHeight: `${minHeight}px` } : undefined}
      >
        {video}
        {showPlayCover ? (
          <MarkdownPlayCover
            label={playLabel}
            overlay={media.overlay}
            title={clickOpensNative && media.fullscreen && media.fullscreen !== "none" ? "Play fullscreen" : "Play"}
            onClick={activateCover}
          />
        ) : null}
        {media.mode === "banner" ? (
          <>
            <span className={`pointer-events-none absolute inset-0 z-[2] ${overlayClass(media.overlay)}`} />
            {(alt || caption) ? (
              <span className="relative z-[3] mt-auto block bg-gradient-to-t from-black/80 to-transparent px-5 py-6 text-white sm:px-8">
                {alt ? <strong className="block text-2xl sm:text-3xl">{alt}</strong> : null}
                {caption ? <span className="mt-2 block text-sm text-white/85">{caption}</span> : null}
              </span>
            ) : null}
          </>
        ) : null}
        {!showPlayCover && (media.playToggle || (isBanner && autoplay)) ? (
          <button
            type="button"
            className="absolute right-14 top-3 z-[4] flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/70"
            onClick={togglePlayback}
            aria-label={playing ? "Pause video" : "Play video"}
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
          </button>
        ) : null}
        {!(showPlayCover && clickOpensNative) ? (
          <button
            type="button"
            className="absolute right-3 top-3 z-[5] flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/70"
            onClick={openFullscreenPlayback}
            aria-label={`Play ${playLabel} fullscreen`}
            title={useNativePlayer ? "Play in native fullscreen" : "Play in web fullscreen"}
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        ) : null}
      </span>
      {media.mode === "banner-full" && (alt || caption) ? (
        <span className="relative z-[3] block border-t border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#191919]">
          {alt ? <strong className="block text-sm text-slate-900 dark:text-zinc-100">{alt}</strong> : null}
          {caption ? <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{caption}</span> : null}
        </span>
      ) : media.mode !== "banner" && caption ? (
        <span className="block bg-white px-3 py-2 text-center text-sm italic text-slate-500 dark:bg-[#191919] dark:text-slate-400">
          {caption}
        </span>
      ) : null}
      {fullscreenPlayback && typeof document !== "undefined"
        ? createPortal(
            <span
              role="dialog"
              aria-modal="true"
              aria-label={caption || alt || "Fullscreen video"}
              className="fixed inset-0 z-[1000] flex h-screen w-screen items-center justify-center bg-black"
              onClick={closeFullscreenPlayback}
            >
              <button
                type="button"
                className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/80 bg-black/90 text-white shadow-2xl hover:bg-black"
                onClick={closeFullscreenPlayback}
                aria-label="Close fullscreen video"
              >
                <X className="h-5 w-5" />
              </button>
              <video
                src={variableSource || mobileSrc ? undefined : src}
                poster={posterSrc || undefined}
                title={caption || alt || undefined}
                controls
                autoPlay
                muted={media.muted ?? false}
                loop={media.loop ?? false}
                playsInline
                preload="auto"
                className="h-full w-full bg-black object-contain"
                onClick={(event) => event.stopPropagation()}
              >
                {mobileSrc ? <source media="(max-width: 767px)" src={mobileSrc} type={videoMime(mobileSrc, media.format)} /> : null}
                {mobileSrc ? <source src={src} type={videoMime(src, media.format)} /> : null}
                Your browser does not support this video.
              </video>
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

export function MarkdownMedia(props: MarkdownMediaProps) {
  const sourceHref = stripMediaProfileFragment(props.src);
  const resolvedSrc = props.resolveUrl(sourceHref);
  if (props.profile.media?.kind === "video") {
    return <MarkdownVideo {...props} src={resolvedSrc} sourceHref={sourceHref} />;
  }
  return <MarkdownImage {...props} src={resolvedSrc} />;
}
