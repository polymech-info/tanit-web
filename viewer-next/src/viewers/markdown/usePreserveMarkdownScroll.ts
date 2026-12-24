import { useEffect, useRef, type RefObject } from "react";

const storageKey = (path: string) => `pm-md-scroll:${path}`;

type ScrollPos = { top: number; left: number };

function readPos(path: string): ScrollPos | null {
  if (!path || typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(storageKey(path));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScrollPos>;
    if (typeof parsed.top !== "number" || !Number.isFinite(parsed.top)) return null;
    return { top: parsed.top, left: typeof parsed.left === "number" ? parsed.left : 0 };
  } catch {
    return null;
  }
}

function writePos(path: string, el: HTMLElement): void {
  if (!path || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(storageKey(path), JSON.stringify({ top: el.scrollTop, left: el.scrollLeft }));
  } catch {
    /* quota */
  }
}

/** Keep markdown scroll across accept/reject document reloads. */
export function usePreserveMarkdownScroll(
  path: string,
  restoreKey: string,
  locateKey = "",
  existingRef?: RefObject<HTMLDivElement | null>,
): RefObject<HTMLDivElement | null> {
  const ownedRef = useRef<HTMLDivElement>(null);
  const ref = existingRef ?? ownedRef;
  const lastLocateKey = useRef("");

  useEffect(() => {
    const el = ref.current;
    if (!el || !path) return;
    const onScroll = () => writePos(path, el);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      writePos(path, el);
      el.removeEventListener("scroll", onScroll);
    };
  }, [path]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !path) return;
    if (locateKey && locateKey !== lastLocateKey.current) {
      lastLocateKey.current = locateKey;
      return;
    }
    const pos = readPos(path);
    if (!pos) return;
    const restore = () => {
      el.scrollTop = pos.top;
      el.scrollLeft = pos.left;
    };
    restore();
    const frame = requestAnimationFrame(restore);
    const timer = window.setTimeout(restore, 80);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [locateKey, path, restoreKey]);

  return ref;
}
