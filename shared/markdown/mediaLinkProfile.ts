import { serializeMediaFragment, splitMediaTemporalPath } from "../viewer/locate";
import { collectLocalizedAttrs } from "./mediaCaption";

export type MarkdownLinkOpenMode = "default" | "viewer" | "lightbox" | "browser";
export type MarkdownLinkViewerKind = "image" | "video" | "audio" | "pdf";
export type MarkdownLinkFullscreen = "none" | "frame" | "immersive" | "full";

export type ParsedMarkdownMediaLink = {
  keyedHref: string;
  href: string;
  label: string;
  title?: string;
  titles?: Record<string, string>;
  open: MarkdownLinkOpenMode;
  viewer?: MarkdownLinkViewerKind;
  fullscreen?: MarkdownLinkFullscreen;
  protocol?: "tanit";
  player?: "native" | "web";
  sub?: "auto" | "off" | "on";
  slang?: string;
  subAuto?: "no" | "exact" | "fuzzy" | "all";
  subFile?: string;
};

const LINK_RE = /(?<!!)\[([^\]]+)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)(?:\s*\{([^}]+)\})?/g;
const LINK_FRAGMENT_RE = /#__pml\d+$/;

const IMAGE_EXTS = new Set(["avif", "bmp", "gif", "heic", "heif", "ico", "jfif", "jpeg", "jpg", "png", "svg", "tif", "tiff", "webp"]);
const VIDEO_EXTS = new Set(["avi", "flv", "m2ts", "m3u8", "m4v", "mkv", "mov", "mp4", "mpd", "mpeg", "mpg", "mts", "ogg", "ogv", "webm", "wmv", "3g2", "3gp"]);
const AUDIO_EXTS = new Set(["aac", "aif", "aiff", "alac", "flac", "m4a", "mid", "midi", "mp3", "oga", "ogg", "opus", "wav", "wave", "weba", "wma"]);

function attrValue(attrs: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}="([^"]*)"`, "i").exec(attrs)?.[1]?.trim();
}

function extensionOf(href: string): string {
  const path = href.split(/[?#]/, 1)[0] ?? "";
  const leaf = path.split(/[/\\]/).pop() ?? "";
  const dot = leaf.lastIndexOf(".");
  return dot > 0 ? leaf.slice(dot + 1).toLowerCase() : "";
}

export function inferMarkdownLinkViewer(href: string): MarkdownLinkViewerKind | undefined {
  const ext = extensionOf(href);
  if (IMAGE_EXTS.has(ext)) return "image";
  if (AUDIO_EXTS.has(ext)) return "audio";
  if (VIDEO_EXTS.has(ext)) return "video";
  if (ext === "pdf") return "pdf";
  return undefined;
}

export function isTanitProtocolHref(href: string): boolean {
  return href.startsWith("tanit://");
}

export function looksLikeCommandVariablePath(href: string): boolean {
  return /\$\{[A-Za-z][A-Za-z0-9_]*(?::[A-Za-z0-9_.-]+)?\}/.test(href);
}

export function stripMediaLinkFragment(href: string): string {
  return href.replace(LINK_FRAGMENT_RE, "");
}

export function preprocessMarkdownMediaLinks(markdown: string): {
  markdown: string;
  links: ParsedMarkdownMediaLink[];
} {
  const links: ParsedMarkdownMediaLink[] = [];
  let index = 0;
  const output = markdown.replace(LINK_RE, (full, label, href, title, attrs = "") => {
    const openValue = attrValue(attrs, "pm-open")?.toLowerCase();
    const viewerValue = attrValue(attrs, "pm-viewer")?.toLowerCase();
    const fullscreenValue = attrValue(attrs, "pm-fullscreen")?.toLowerCase();
    const playerValue = (attrValue(attrs, "pm-player") ?? attrValue(attrs, "player"))?.toLowerCase();
    const subValue = (attrValue(attrs, "pm-sub") ?? attrValue(attrs, "pm-subs"))?.toLowerCase();
    const slangValue = attrValue(attrs, "pm-slang");
    const subAutoValue = attrValue(attrs, "pm-sub-auto")?.toLowerCase();
    const subFileValue = attrValue(attrs, "pm-sub-file") ?? attrValue(attrs, "pm-sub-src");
    const localizedCaption = collectLocalizedAttrs(attrs, "pm-caption");
    const protocol = isTanitProtocolHref(href) ? "tanit" : undefined;
    const inferredViewer = inferMarkdownLinkViewer(href);
    const viewer =
      viewerValue === "image" || viewerValue === "video" || viewerValue === "audio" || viewerValue === "pdf"
        ? viewerValue
        : inferredViewer;
    const explicitOpen =
      openValue === "viewer" || openValue === "lightbox" || openValue === "browser" || openValue === "default"
        ? openValue
        : undefined;
    const fullscreen =
      fullscreenValue === "none" || fullscreenValue === "frame"
        || fullscreenValue === "immersive" || fullscreenValue === "full"
        ? fullscreenValue
        : undefined;
    const player = playerValue === "native" || playerValue === "web" ? playerValue : undefined;
    const hasPmAttrs = Boolean(openValue || viewerValue || fullscreenValue || playerValue || protocol
      || subValue || slangValue || subAutoValue || subFileValue);
    if (!hasPmAttrs && !inferredViewer) return full;

    const open: MarkdownLinkOpenMode = explicitOpen ?? "default";
    const keyedHref = protocol ? `#__pml${index++}` : `${href}#__pml${index++}`;
    links.push({
      keyedHref,
      href,
      label,
      title: localizedCaption.defaultValue || title || undefined,
      titles: Object.keys(localizedCaption.variants).length ? localizedCaption.variants : undefined,
      open,
      viewer,
      fullscreen,
      protocol,
      player,
      sub: subValue === "auto" ? "auto"
        : subValue === "on" || subValue === "true" || subValue === "yes" ? "on"
        : subValue === "off" || subValue === "false" || subValue === "no" || subValue === "none" ? "off"
        : undefined,
      slang: slangValue?.trim() || undefined,
      subAuto: subAutoValue === "no" || subAutoValue === "exact" || subAutoValue === "fuzzy" || subAutoValue === "all"
        ? subAutoValue
        : undefined,
      subFile: subFileValue?.trim() || undefined,
    });
    return title
      ? `[${label}](${keyedHref} "${title}")`
      : `[${label}](${keyedHref})`;
  });
  return { markdown: output, links };
}

export function isRemoteMarkdownHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

export function resolveLocalMarkdownLinkPath(href: string, documentPath?: string): string | undefined {
  if (!href || href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return undefined;
  const { path: rawPath, media } = splitMediaTemporalPath(href.split("?", 1)[0] ?? "");
  if (!rawPath) return undefined;
  if (looksLikeCommandVariablePath(rawPath)) {
    return media ? `${rawPath}${serializeMediaFragment(media)}` : rawPath;
  }
  if (!documentPath) return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return undefined;
  }
  const normalizedDocument = documentPath.replace(/\//g, "\\");
  const slash = normalizedDocument.lastIndexOf("\\");
  if (slash < 0) return undefined;
  const base = normalizedDocument.slice(0, slash);
  const rooted = /^[a-zA-Z]:[\\/]/.test(decoded) ? decoded.replace(/\//g, "\\") : `${base}\\${decoded.replace(/\//g, "\\")}`;
  const driveMatch = /^([a-zA-Z]:)\\/.exec(rooted);
  const drive = driveMatch?.[1] ?? "";
  const parts = rooted.slice(drive ? drive.length + 1 : 0).split("\\");
  const collapsed: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (collapsed.length === 0) return undefined;
      collapsed.pop();
      continue;
    }
    collapsed.push(part);
  }
  const resolved = drive ? `${drive}\\${collapsed.join("\\")}` : collapsed.join("\\");
  return media ? `${resolved}${serializeMediaFragment(media)}` : resolved;
}
