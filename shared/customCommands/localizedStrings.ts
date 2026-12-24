/**
 * Localized sibling fields on commands.json nodes (`label_de`, `description_es`, …).
 * Written by `build-post-commands-i18n` (not edited in Settings → Commands).
 * Read by the Win32 ribbon and the settings command tree preview.
 */

import { DEFAULT_LOCALE, normalizeLocale, type Locale } from "../i18n";

export type LocalizedField = "label" | "description" | "tooltip";

/** `label_de`, `tooltip_zh`, … — `_` + BCP-47 language tag. */
export const LOCALIZED_SIBLING_KEY = /_(?:[a-z]{2})(?:-[A-Za-z0-9]+)?$/;

export function localizedKey(field: LocalizedField, locale: string): string {
  return `${field}_${normalizeLocale(locale)}`;
}

export function isLocalizedSiblingKey(key: string): boolean {
  if (!LOCALIZED_SIBLING_KEY.test(key)) return false;
  const base = key.slice(0, key.search(LOCALIZED_SIBLING_KEY));
  return base === "label" || base === "description" || base === "tooltip";
}

export function stripLocalizedSiblings<T>(value: T): T {
  if (Array.isArray(value))
    return value.map((entry) => stripLocalizedSiblings(entry)) as T;
  if (!value || typeof value !== "object")
    return value;
  const out: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (isLocalizedSiblingKey(key)) continue;
    out[key] = stripLocalizedSiblings(nested);
  }
  return out as T;
}

export function pickLocalizedString(
  obj: Record<string, unknown> | null | undefined,
  field: LocalizedField,
  locale: string,
  fallback = "",
): string {
  const lang = normalizeLocale(locale);
  if (lang !== DEFAULT_LOCALE) {
    const sibling = obj?.[localizedKey(field, lang)];
    if (typeof sibling === "string" && sibling.trim()) return sibling;
  }
  const base = obj?.[field];
  if (typeof base === "string" && base.trim()) return base;
  return fallback;
}

export function uiContentLocale(): Locale {
  if (typeof document !== "undefined" && document.documentElement?.lang) {
    return normalizeLocale(document.documentElement.lang);
  }
  return DEFAULT_LOCALE;
}
