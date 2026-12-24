export type LocalizedText = {
  defaultValue?: string;
  variants: Record<string, string>;
};

const LANG_TAG = "[a-z]{2,8}(?:-[a-z0-9]{2,8}){0,2}";

export function collectLocalizedAttrs(attrs: string, name: string): LocalizedText {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${escaped}(?:[_-](${LANG_TAG}))?=(?:"([^"]*)"|'([^']*)')`, "gi");
  const variants: Record<string, string> = {};
  let defaultValue: string | undefined;
  let match: RegExpExecArray | null;
  while ((match = re.exec(attrs))) {
    const text = (match[2] ?? match[3] ?? "").trim();
    if (!text) continue;
    const lang = match[1]?.toLowerCase().replace(/_/g, "-");
    if (lang) variants[lang] = text;
    else defaultValue = text;
  }
  return { defaultValue, variants };
}

export function languageCandidates(locale: string): string[] {
  const raw = locale.trim().toLowerCase().replace(/_/g, "-");
  if (!raw) return [];
  const parts = raw.split("-").filter(Boolean);
  const keys: string[] = [];
  for (let i = parts.length; i >= 1; i--) keys.push(parts.slice(0, i).join("-"));
  return keys;
}

function hostDisplayLanguage(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const value = (window as Window & {
    SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } };
  }).SYSTEM_CONTEXT?.language?.displayLanguage;
  return value?.trim() || undefined;
}

/** Locale keys to try, most specific first. Pass `locale` to skip host/UI lookup. */
export function captionLocales(locale?: string, extra?: Array<string | undefined>): string[] {
  if (locale) return languageCandidates(locale);
  const keys: string[] = [];
  const seen = new Set<string>();
  const sources = extra?.length ? extra : [hostDisplayLanguage()];
  for (const source of sources) {
    if (!source) continue;
    for (const key of languageCandidates(source)) {
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

export function resolveLocalizedText(
  text: LocalizedText | undefined,
  fallback?: string | null,
  locale?: string,
): string | null {
  if (text) {
    for (const key of captionLocales(locale)) {
      const hit = text.variants[key]?.trim();
      if (hit) return hit;
    }
  }
  const value = text?.defaultValue?.trim() || fallback?.trim();
  return value || null;
}
