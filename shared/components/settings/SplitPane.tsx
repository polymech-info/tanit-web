import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "../../lib/utils";

type StoredSplit = { size: number; collapsed: boolean };

function readStored(key: string): StoredSplit | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSplit;
    if (typeof parsed?.size === "number" && Number.isFinite(parsed.size) && parsed.size > 0)
      return { size: parsed.size, collapsed: parsed.collapsed === true };
  } catch {
    /* private mode / quota */
  }
  return null;
}

function writeStored(key: string, size: number, collapsed: boolean) {
  try {
    localStorage.setItem(key, JSON.stringify({ size, collapsed }));
  } catch {
    /* private mode / quota */
  }
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export type SplitPaneProps = {
  autoSaveId: string;
  start: ReactNode;
  end: ReactNode;
  defaultSize?: number;
  minSize?: number;
  maxSize?: number;
  collapsedSize?: number;
  collapsible?: boolean;
  /** Collapse to icons when the group is narrower than this (px). */
  collapseBelow?: number;
  /** Expand from auto-collapse when the group is wider than this (px). */
  expandAbove?: number;
  /** Skip auto-collapse while the start pane is hidden (setup wizard). */
  pauseAutoCollapse?: boolean;
  className?: string;
  ariaLabel?: string;
  title?: string;
};

/**
 * Horizontal start|handle|end split. Width is stored in px (not %).
 * Optional icon-rail collapse: drag past the snap, double-click the handle,
 * or auto-collapse when the parent is narrow.
 */
export function SplitPane({
  autoSaveId,
  start,
  end,
  defaultSize = 240,
  minSize = 168,
  maxSize = 420,
  collapsedSize = 52,
  collapsible = false,
  collapseBelow,
  expandAbove,
  pauseAutoCollapse = false,
  className,
  ariaLabel,
  title,
}: SplitPaneProps) {
  const stored = useRef(readStored(autoSaveId)).current;
  const [size, setSize] = useState(() => clamp(stored?.size ?? defaultSize, minSize, maxSize));
  const [collapsed, setCollapsed] = useState(() => collapsible && !!stored?.collapsed);
  const [autoCollapsed, setAutoCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const groupRef = useRef<HTMLDivElement>(null);
  const sizeRef = useRef(size);
  const collapsedRef = useRef(collapsed);
  const autoCollapsedRef = useRef(autoCollapsed);
  const pausedRef = useRef(pauseAutoCollapse);
  sizeRef.current = size;
  collapsedRef.current = collapsed;
  autoCollapsedRef.current = autoCollapsed;

  const icons = collapsible && (collapsed || autoCollapsed);
  const startPx = icons ? collapsedSize : size;

  useEffect(() => {
    writeStored(autoSaveId, size, collapsed);
  }, [autoSaveId, size, collapsed]);

  const expandIcons = useCallback(() => {
    setCollapsed(false);
    setAutoCollapsed(false);
  }, []);

  useEffect(() => {
    if (!collapsible || !collapseBelow) return;
    const el = groupRef.current;
    if (!el) return;
    const expandAt = expandAbove || collapseBelow + 140;
    const leavingPause = pausedRef.current && !pauseAutoCollapse;
    pausedRef.current = pauseAutoCollapse;
    const wasNarrow = { current: true };
    const apply = (width: number, force: boolean) => {
      if (pauseAutoCollapse) return;
      const narrow = width < collapseBelow;
      const wide = width > expandAt;
      if (narrow) wasNarrow.current = true;
      setAutoCollapsed((prev) => {
        if (narrow) return true;
        if (force || wide) return false;
        return prev;
      });
      if (wide && (force || wasNarrow.current)) {
        wasNarrow.current = false;
        setCollapsed(false);
      }
    };
    apply(el.getBoundingClientRect().width, leavingPause);
    let raf = 0;
    let timer = 0;
    if (leavingPause) {
      raf = window.requestAnimationFrame(() => apply(el.getBoundingClientRect().width, true));
      timer = window.setTimeout(() => apply(el.getBoundingClientRect().width, true), 80);
    }
    const ro = new ResizeObserver((entries) => {
      apply(entries[0]?.contentRect.width ?? 0, false);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [collapsible, collapseBelow, expandAbove, pauseAutoCollapse]);

  const applyDrag = useCallback((clientX: number, originX: number, originSize: number, originCollapsed: boolean) => {
    const dx = clientX - originX;
    if (collapsible && originCollapsed) {
      if (dx > 10) {
        setCollapsed(false);
        setAutoCollapsed(false);
        setSize(clamp(minSize + dx, minSize, maxSize));
      }
      return;
    }
    const next = clamp(originSize + dx, collapsible ? collapsedSize : minSize, maxSize);
    if (collapsible && next < minSize - 8) {
      setCollapsed(true);
      return;
    }
    setCollapsed(false);
    setSize(clamp(next, minSize, maxSize));
  }, [collapsible, collapsedSize, minSize, maxSize]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const originX = event.clientX;
    const originSize = sizeRef.current;
    const originCollapsed = collapsedRef.current || autoCollapsedRef.current;
    setDragging(true);
    const move = (ev: PointerEvent) => applyDrag(ev.clientX, originX, originSize, originCollapsed);
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      setDragging(false);
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (collapsible && size <= minSize) setCollapsed(true);
      else setSize((prev) => clamp(prev - 16, minSize, maxSize));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      if (collapsed || autoCollapsedRef.current) {
        expandIcons();
        setSize((prev) => clamp(prev, minSize, maxSize));
      } else {
        setSize((prev) => clamp(prev + 16, minSize, maxSize));
      }
    } else if (collapsible && (event.key === "Home" || event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (collapsed || autoCollapsedRef.current) expandIcons();
      else setCollapsed(true);
    }
  };

  return (
    <div
      ref={groupRef}
      className={cn("pm-split", className)}
      data-collapsed={icons ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
    >
      <div className="pm-split-start" style={{ width: startPx }}>
        {start}
      </div>
      <div
        className="pm-split-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label={ariaLabel}
        title={title}
        aria-valuemin={collapsible ? collapsedSize : minSize}
        aria-valuemax={maxSize}
        aria-valuenow={startPx}
        aria-expanded={collapsible ? !icons : undefined}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onDoubleClick={() => {
          if (!collapsible) return;
          if (collapsedRef.current || autoCollapsedRef.current) expandIcons();
          else setCollapsed(true);
        }}
      />
      <div className="pm-split-end">
        {end}
      </div>
    </div>
  );
}
