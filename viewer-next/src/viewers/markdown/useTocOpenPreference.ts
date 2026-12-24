import { useCallback, useEffect, useState } from "react";

/** Persisted user override; absent ⇒ follow viewport width. */
export const TOC_OPEN_KEY = "pm.viewer.markdown.toc.open";

/** Open by default when the shell is wide enough for a side TOC. */
export const TOC_WIDE_MQ = "(min-width: 1024px)";

function readStoredOverride(): boolean | null {
  if (typeof window === "undefined") return null;
  const stored = window.localStorage.getItem(TOC_OPEN_KEY);
  if (stored === "1") return true;
  if (stored === "0") return false;
  return null;
}

function wideEnough(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.matchMedia(TOC_WIDE_MQ).matches;
  } catch {
    return true;
  }
}

function initialTocOpen(): boolean {
  const override = readStoredOverride();
  if (override !== null) return override;
  return wideEnough();
}

/**
 * TOC open state: default open on wide viewports, closed on narrow.
 * Once the user toggles, the choice is stored and width no longer auto-changes it.
 */
export function useTocOpenPreference() {
  const [tocOpen, setTocOpen] = useState(initialTocOpen);

  useEffect(() => {
    if (readStoredOverride() !== null) return;
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia(TOC_WIDE_MQ);
    } catch {
      return;
    }
    const apply = () => {
      if (readStoredOverride() !== null) return;
      setTocOpen(mq.matches);
    };
    apply();
    if (mq.addEventListener) mq.addEventListener("change", apply);
    else mq.addListener(apply);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", apply);
      else mq.removeListener(apply);
    };
  }, []);

  const toggleToc = useCallback(() => {
    setTocOpen((open) => {
      const next = !open;
      try {
        window.localStorage.setItem(TOC_OPEN_KEY, next ? "1" : "0");
      } catch {
        /* ignore quota / private mode */
      }
      return next;
    });
  }, []);

  return { tocOpen, toggleToc };
}
