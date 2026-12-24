// React context for the resolved translation object.
//
// Components use `useT()` to read the current language; the provider lives in
// `main.tsx` and recomputes the translation when the chosen locale changes.

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { en } from "./en";
import { formatT, getTranslation } from "./index";
import type { Translation } from "./types";

export const I18nContext = createContext<Translation>(en);

export function useT(): Translation {
  return useContext(I18nContext);
}

function hostDisplayLanguage(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const ctx = (
    window as Window & {
      SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } };
    }
  ).SYSTEM_CONTEXT;
  return ctx?.language?.displayLanguage;
}

/** Resolves `SYSTEM_CONTEXT.language.displayLanguage` (falls back to English). */
export function HostI18nProvider({ children }: { children: ReactNode }) {
  const lang = hostDisplayLanguage();
  const tr = useMemo(() => getTranslation(lang), [lang]);
  return <I18nContext.Provider value={tr}>{children}</I18nContext.Provider>;
}

export { formatT };
export type { Translation };
