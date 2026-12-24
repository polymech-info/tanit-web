import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

const MARGIN = 8;

type MenuBox = {
  top: number;
  left: number;
  maxHeight: number;
  maxWidth: number;
};

/** Fixed menu pinned to an anchor and kept inside the viewport. */
export function ToolbarAnchoredMenu({
  open,
  anchorRef,
  align = "center",
  className,
  children,
}: {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  align?: "center" | "end";
  className?: string;
  children: ReactNode;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<MenuBox | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setBox(null);
      return;
    }

    const place = () => {
      const anchor = anchorRef.current;
      const menu = menuRef.current;
      if (!anchor || !menu) return;
      const rect = anchor.getBoundingClientRect();
      const maxWidth = Math.max(120, window.innerWidth - MARGIN * 2);
      const width = Math.min(Math.max(menu.offsetWidth, menu.scrollWidth), maxWidth);
      const preferred =
        align === "end" ? rect.right - width : rect.left + rect.width / 2 - width / 2;
      const left = Math.max(MARGIN, Math.min(preferred, window.innerWidth - width - MARGIN));
      const spaceBelow = window.innerHeight - rect.bottom - MARGIN;
      const spaceAbove = rect.top - MARGIN;
      const naturalHeight = Math.max(menu.offsetHeight, menu.scrollHeight);
      const openUp = naturalHeight > spaceBelow && spaceAbove > spaceBelow;
      const maxHeight = Math.max(96, (openUp ? spaceAbove : spaceBelow) - 4);
      const height = Math.min(naturalHeight, maxHeight);
      const top = openUp ? Math.max(MARGIN, rect.top - height - 4) : rect.bottom + 4;
      setBox((prev) => {
        if (
          prev &&
          prev.top === top &&
          prev.left === left &&
          prev.maxHeight === maxHeight &&
          prev.maxWidth === maxWidth
        ) {
          return prev;
        }
        return { top, left, maxHeight, maxWidth };
      });
    };

    place();
    const frame = window.requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, align, anchorRef, children]);

  if (!open || typeof document === "undefined") return null;

  const style: CSSProperties = {
    position: "fixed",
    top: box?.top ?? -9999,
    left: box?.left ?? MARGIN,
    maxHeight: box?.maxHeight,
    maxWidth: box?.maxWidth,
    visibility: box ? "visible" : "hidden",
    zIndex: 80,
    margin: 0,
  };

  return createPortal(
    <div ref={menuRef} data-toolbar-menu="" className={className} style={style}>
      {children}
    </div>,
    document.body,
  );
}
