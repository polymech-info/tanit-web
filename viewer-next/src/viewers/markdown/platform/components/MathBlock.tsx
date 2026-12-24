import React, { useEffect, useRef } from "react";
import "@/viewers/markdown/platform/katexSetup";

let katexCssLoaded = false;

function ensureKatexCss(): void {
  if (katexCssLoaded || typeof document === "undefined") return;
  katexCssLoaded = true;
  void import("katex/dist/katex.min.css").catch(() => undefined);
}

/** Lazy-load KaTeX chemistry extension for `\ce{...}` (display math fences). */
export function MathBlock({ source }: { source: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ensureKatexCss();
    let cancelled = false;

    (async () => {
      const katex = await import("katex");
      if (cancelled || !ref.current) return;
      try {
        katex.default.render(source, ref.current, {
          displayMode: true,
          throwOnError: false,
          strict: "ignore",
          trust: false,
        });
      } catch (error) {
        ref.current.textContent = source;
        console.warn("[markdown] math block render failed", error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [source]);

  return <div ref={ref} className="pm-math-block" aria-label="Display math" />;
}

export function useKatexCss(): void {
  useEffect(() => {
    ensureKatexCss();
  }, []);
}
