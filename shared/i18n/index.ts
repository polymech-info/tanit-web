// Locale registry + resolver.
//
// String tables live in ./*.json; ./*.ts are thin typed wrappers. Edit JSON.
// `getTranslation()` returns a fully populated `Translation`: missing keys in
// the requested locale fall back to the canonical English source (en.json).

import { applyBrandPlaceholders } from "../brand";
import type { Locale, Translation } from "./types";
import { DEFAULT_LOCALE, GLOBAL_LANGS, SUPPORTED_LOCALES } from "./types";
import { en } from "./en";
import { es } from "./es";
import { de } from "./de";
import { it } from "./it";
import { fr } from "./fr";
import { ar } from "./ar";
import { zh } from "./zh";

export type LocaleDirection = "ltr" | "rtl";

export type LocaleInfo = {
  locale: Locale;
  dir: LocaleDirection;
};

const REGISTRY: Record<Locale, Partial<Translation>> = { en, es, de, it, fr, ar, zh };
const RTL_LOCALES = new Set<Locale>(["ar"]);

const cache = new Map<Locale, Translation>();

function normalizeLocale(input: string | undefined | null): Locale {
  if (!input) return DEFAULT_LOCALE;
  const lower = input.toLowerCase();
  const base = lower.split(/[-_]/, 1)[0];
  return (SUPPORTED_LOCALES as ReadonlyArray<string>).includes(base) ? (base as Locale) : DEFAULT_LOCALE;
}

function brandifyTranslation(table: Translation): Translation {
  const out = { ...table } as Translation;
  for (const key of Object.keys(out) as Array<keyof Translation>) {
    const value = out[key];
    if (typeof value === "string") {
      (out as Record<string, string>)[key as string] = applyBrandPlaceholders(value);
    }
  }
  return out;
}

export function getTranslation(locale: string | undefined | null): Translation {
  const key = normalizeLocale(locale);
  const cached = cache.get(key);
  if (cached) return cached;
  const merged: Translation = brandifyTranslation({ ...en, ...REGISTRY[key] } as Translation);
  cache.set(key, merged);
  return merged;
}

export function getLocaleInfo(locale: string | undefined | null): LocaleInfo {
  const key = normalizeLocale(locale);
  return { locale: key, dir: RTL_LOCALES.has(key) ? "rtl" : "ltr" };
}

export function formatT(template: string, ...args: Array<string | number>): string {
  return template.replace(/\{(\d+)\}/g, (_, idx) => {
    const value = args[Number(idx)];
    return value === undefined ? "" : String(value);
  });
}

export type { Locale, Translation };
export { DEFAULT_LOCALE, GLOBAL_LANGS, SUPPORTED_LOCALES, normalizeLocale };
export { en };
