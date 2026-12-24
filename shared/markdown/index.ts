/**
 * Public API for @pm/shared/markdown.
 * `pm-*` image/link grammar only - no React, no Tanit host.
 */

export {
  collectLocalizedAttrs,
  languageCandidates,
  captionLocales,
  resolveLocalizedText,
} from "./mediaCaption";
export type { LocalizedText } from "./mediaCaption";

export {
  stripMediaProfileFragment,
  preprocessMarkdownMedia,
} from "./mediaProfile";
export type {
  ImageFormat,
  ImageRenderTarget,
  MarkdownMediaProfile,
  MarkdownImageProfile,
  ParsedMarkdownImage,
} from "./mediaProfile";

export {
  inferMarkdownLinkViewer,
  isTanitProtocolHref,
  looksLikeCommandVariablePath,
  stripMediaLinkFragment,
  preprocessMarkdownMediaLinks,
  isRemoteMarkdownHref,
  resolveLocalMarkdownLinkPath,
} from "./mediaLinkProfile";
export type {
  MarkdownLinkOpenMode,
  MarkdownLinkViewerKind,
  MarkdownLinkFullscreen,
  ParsedMarkdownMediaLink,
} from "./mediaLinkProfile";

export {
  parseSubMode,
  parseSubAuto,
  parseSlang,
  resolveHostSubs,
  preferredSubtitleLang,
} from "./mediaSubs";
export type {
  MarkdownSubMode,
  MarkdownSubAuto,
  MarkdownSubProfile,
  HostSubPayload,
} from "./mediaSubs";
