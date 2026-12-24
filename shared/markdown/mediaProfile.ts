import { collectLocalizedAttrs } from "./mediaCaption";

export type ImageFormat = "avif" | "webp" | "png" | "jpeg";
export type ImageRenderTarget = {
  original?: boolean;
  maxWidth?: number;
  format?: ImageFormat;
};

export type MarkdownMediaProfile = {
  kind: "image" | "video" | "animated-webp";
  renderer: "native" | "video-card";
  format?: "original" | "mp4" | "webm" | "hls";
  maxWidth?: number;
  preset?: string;
  poster?: ImageRenderTarget;
  posterSrc?: string;
  mobileSrc?: string;
  fit?: "contain" | "cover";
  autoplay?: boolean;
  autoplayInView?: boolean;
  muted?: boolean;
  loop?: boolean;
  controls?: boolean;
  mode?: "inline" | "banner" | "banner-full";
  overlay?: "light" | "medium" | "dark" | "none";
  minHeight?: number;
  preload?: "none" | "metadata" | "auto";
  playToggle?: boolean;
  fullscreen?: "none" | "frame" | "immersive" | "full";
  player?: "native" | "web";
  open?: "default" | "viewer" | "lightbox" | "browser";
  sub?: "auto" | "off" | "on";
  slang?: string;
  subAuto?: "no" | "exact" | "fuzzy" | "all";
  subFile?: string;
};

export type MarkdownImageProfile = {
  inline: ImageRenderTarget;
  lightbox: ImageRenderTarget;
  caption?: string | null;
  captions?: Record<string, string>;
  className?: string;
  media?: MarkdownMediaProfile;
};

export type ParsedMarkdownImage = {
  alt: string;
  src: string;
  profile: MarkdownImageProfile;
};

const IMAGE_RE = /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)(?:\s*\{([^}]+)\})?/g;
const PROFILE_FRAGMENT_RE = /#__pm\d+$/;
const VIDEO_EXT_RE = /\.(?:mp4|webm|ogg|mov|mkv|m3u8)(?:[?#].*)?$/i;
const IMAGE_FORMATS = new Set<ImageFormat>(["avif", "webp", "png", "jpeg"]);

export function stripMediaProfileFragment(src: string): string {
  return src.replace(PROFILE_FRAGMENT_RE, "");
}

function parseBoolean(value: string): boolean | undefined {
  if (/^(?:true|1|yes|on)$/i.test(value)) return true;
  if (/^(?:false|0|no|off)$/i.test(value)) return false;
  return undefined;
}

function parseTarget(raw: string): ImageRenderTarget | undefined {
  const text = raw.trim().toLowerCase();
  if (!text) return undefined;
  const out: ImageRenderTarget = {};
  if (text.includes("=") || text.includes(";")) {
    for (const part of text.split(/[;\s]+/).filter(Boolean)) {
      const [key, value = ""] = part.split("=", 2);
      if ((key === "original" || key === "full") && (!value || /^(?:true|1)$/.test(value))) out.original = true;
      if ((key === "width" || key === "maxwidth") && Number.parseInt(value, 10) > 0) {
        out.maxWidth = Number.parseInt(value, 10);
      }
      if (key === "format" && IMAGE_FORMATS.has(value as ImageFormat)) out.format = value as ImageFormat;
    }
    return Object.keys(out).length ? out : undefined;
  }
  const tokens = text.split(/\s+/);
  if (tokens[0] === "full" || tokens[0] === "original") {
    out.original = true;
  } else {
    const width = Number.parseInt(tokens[0] ?? "", 10);
    if (width > 0) out.maxWidth = width;
    else if (IMAGE_FORMATS.has(tokens[0] as ImageFormat)) out.format = tokens[0] as ImageFormat;
  }
  const format = tokens[1] as ImageFormat | undefined;
  if (format && IMAGE_FORMATS.has(format)) out.format = format;
  return Object.keys(out).length ? out : undefined;
}

function attrValue(attrs: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}="([^"]*)"`, "i").exec(attrs)?.[1];
}

function safeClasses(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const classes = raw.trim().split(/\s+/).filter((token) => /^[a-zA-Z0-9_-]+$/.test(token));
  return classes.length ? classes.join(" ") : undefined;
}

function parsePoster(raw: string | undefined): { src?: string; target?: ImageRenderTarget } {
  const text = raw?.trim();
  if (!text) return {};
  const match = text.match(/^(\S+\.(?:png|jpe?g|webp|avif|gif)(?:\?[^\s]*)?)(?:\s+([\s\S]+))?$/i);
  if (match) return { src: match[1], target: match[2] ? parseTarget(match[2]) : undefined };
  return { target: parseTarget(text) };
}

function parseProfile(attrs: string, title: string | undefined, src: string): MarkdownImageProfile {
  const common = parseTarget(attrValue(attrs, "pm-profile") ?? "");
  const inline = common ?? parseTarget(attrValue(attrs, "pm-inline") ?? "") ?? { maxWidth: 1600 };
  const lightbox = common ?? parseTarget(attrValue(attrs, "pm-lightbox") ?? "") ?? {
    maxWidth: Math.max(inline.maxWidth ?? 1600, 2048),
    format: inline.format,
  };
  const explicitKind = attrValue(attrs, "pm-media")?.toLowerCase();
  const kind = explicitKind === "video" || explicitKind === "animated-webp" || explicitKind === "image"
    ? explicitKind
    : VIDEO_EXT_RE.test(src)
      ? "video"
      : "image";
  const rendererValue = attrValue(attrs, "pm-renderer")?.toLowerCase();
  const renderer = rendererValue === "video-card" ? "video-card" : "native";
  const width = Number.parseInt(attrValue(attrs, "pm-width") ?? "", 10);
  const minHeight = Number.parseInt(attrValue(attrs, "pm-min-height") ?? "", 10);
  const autoplayValue = attrValue(attrs, "pm-autoplay")?.toLowerCase();
  const formatValue = attrValue(attrs, "pm-format")?.toLowerCase();
  const modeValue = attrValue(attrs, "pm-mode")?.toLowerCase();
  const overlayValue = attrValue(attrs, "pm-overlay")?.toLowerCase();
  const preloadValue = attrValue(attrs, "pm-preload")?.toLowerCase();
  const fitValue = attrValue(attrs, "pm-fit")?.toLowerCase();
  const posterValue = attrValue(attrs, "pm-poster");
  const poster = parsePoster(posterValue);
  const presetValue = attrValue(attrs, "pm-preset");
  const mobileSrcValue = attrValue(attrs, "pm-mobile-src");
  const mutedValue = attrValue(attrs, "pm-muted");
  const loopValue = attrValue(attrs, "pm-loop");
  const controlsValue = attrValue(attrs, "pm-controls");
  const playToggleValue = attrValue(attrs, "pm-play-toggle");
  const fullscreenValue = attrValue(attrs, "pm-fullscreen")?.toLowerCase();
  const playerValue = (attrValue(attrs, "pm-player") ?? attrValue(attrs, "player"))?.toLowerCase();
  const openValue = attrValue(attrs, "pm-open")?.toLowerCase();
  const subValue = (attrValue(attrs, "pm-sub") ?? attrValue(attrs, "pm-subs"))?.toLowerCase();
  const slangValue = attrValue(attrs, "pm-slang");
  const subAutoValue = attrValue(attrs, "pm-sub-auto")?.toLowerCase();
  const subFileValue = attrValue(attrs, "pm-sub-file") ?? attrValue(attrs, "pm-sub-src");
  const localizedCaption = collectLocalizedAttrs(attrs, "pm-caption");
  const mediaNeeded = Boolean(
    explicitKind ||
    kind !== "image" ||
    rendererValue ||
    formatValue ||
    width > 0 ||
    presetValue ||
    posterValue ||
    mobileSrcValue ||
    fitValue ||
    autoplayValue ||
    mutedValue ||
    loopValue ||
    controlsValue ||
    modeValue ||
    overlayValue ||
    minHeight > 0 ||
    preloadValue ||
    playToggleValue
    || fullscreenValue
    || playerValue
    || openValue
    || subValue
    || slangValue
    || subAutoValue
    || subFileValue
  );
  const media: MarkdownMediaProfile | undefined = mediaNeeded ? {
    kind,
    renderer,
    format: formatValue === "original" || formatValue === "mp4" || formatValue === "webm" || formatValue === "hls"
      ? formatValue
      : undefined,
    maxWidth: width > 0 ? width : undefined,
    preset: presetValue,
    posterSrc: poster.src,
    poster: poster.target,
    mobileSrc: mobileSrcValue,
    fit: fitValue === "cover" || fitValue === "contain" ? fitValue : undefined,
    autoplay: autoplayValue === "inview" ? true : parseBoolean(autoplayValue ?? ""),
    autoplayInView: autoplayValue === "inview" || undefined,
    muted: parseBoolean(mutedValue ?? ""),
    loop: parseBoolean(loopValue ?? ""),
    controls: parseBoolean(controlsValue ?? ""),
    mode: modeValue === "banner" || modeValue === "banner-full" || modeValue === "inline" ? modeValue : undefined,
    overlay: overlayValue === "light" || overlayValue === "medium" || overlayValue === "dark" || overlayValue === "none"
      ? overlayValue
      : undefined,
    minHeight: minHeight > 0 ? minHeight : undefined,
    preload: preloadValue === "none" || preloadValue === "metadata" || preloadValue === "auto"
      ? preloadValue
      : undefined,
    playToggle: parseBoolean(playToggleValue ?? ""),
    fullscreen: fullscreenValue === "none" || fullscreenValue === "frame"
      || fullscreenValue === "immersive" || fullscreenValue === "full"
      ? fullscreenValue
      : undefined,
    player: playerValue === "native" || playerValue === "web" ? playerValue : undefined,
    open: openValue === "viewer" || openValue === "lightbox" || openValue === "browser" || openValue === "default"
      ? openValue
      : undefined,
    sub: subValue === "auto" || subValue === "on" || subValue === "true" || subValue === "yes"
      ? (subValue === "auto" ? "auto" : "on")
      : subValue === "off" || subValue === "false" || subValue === "no" || subValue === "none"
        ? "off"
        : undefined,
    slang: slangValue?.trim() || undefined,
    subAuto: subAutoValue === "no" || subAutoValue === "exact" || subAutoValue === "fuzzy" || subAutoValue === "all"
      ? subAutoValue
      : undefined,
    subFile: subFileValue?.trim() || undefined,
  } : undefined;
  return {
    inline,
    lightbox,
    caption: localizedCaption.defaultValue ?? (title?.trim() || null),
    captions: Object.keys(localizedCaption.variants).length ? localizedCaption.variants : undefined,
    className: safeClasses(attrValue(attrs, "pm-class")),
    media,
  };
}

export function preprocessMarkdownMedia(markdown: string): {
  markdown: string;
  images: ParsedMarkdownImage[];
} {
  const images: ParsedMarkdownImage[] = [];
  let index = 0;
  const output = markdown.replace(IMAGE_RE, (_full, alt, src, title, attrs) => {
    const keyedSrc = `${stripMediaProfileFragment(src)}#__pm${index++}`;
    const profile = parseProfile(attrs ?? "", title, src);
    images.push({ alt: alt ?? "", src: keyedSrc, profile });
    return profile.caption
      ? `![${alt}](${keyedSrc} "${profile.caption}")`
      : `![${alt}](${keyedSrc})`;
  });
  return { markdown: output, images };
}
