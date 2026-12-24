import { resolveLocalizedText, type LocalizedText } from "@pm/shared/markdown";

export {
  collectLocalizedAttrs,
  languageCandidates,
  captionLocales,
  resolveLocalizedText,
} from "@pm/shared/markdown";
export type { LocalizedText } from "@pm/shared/markdown";

export function useResolvedCaption(
  text: LocalizedText | undefined,
  fallback?: string | null,
): string | null {
  return resolveLocalizedText(text, fallback);
}
