import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { usePmChatStore } from "./pmChatStore";

/** Toolbar compact + past-sessions auto-collapse. Same threshold, outer shell. */
export const CHAT_COMPACT_BREAKPOINT_PX = 480;

const DRAWER_EDGE_PX = 24;
const DRAWER_OPEN_DX = 48;
const DRAWER_CLOSE_DX = 40;
const DRAWER_SLOP_PX = 8;

/**
 * Collapse the pinned past-sessions sidebar when the chat shell drops below
 * {@link CHAT_COMPACT_BREAKPOINT_PX}. Writes the pin to closed (discard).
 *
 * Observes the outer root so pinning (which shrinks the inner pane) cannot
 * immediately re-trigger collapse. Only fires on the transition into narrow,
 * including the first measure. Compact shells then use the overlay drawer.
 */
export function usePastSessionsAutoCollapse(rootRef: RefObject<HTMLElement | null>): void {
  const lastNarrowRef = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const apply = (width: number) => {
      const narrow = width < CHAT_COMPACT_BREAKPOINT_PX;
      const wasNarrow = lastNarrowRef.current;
      lastNarrowRef.current = narrow;
      if (!narrow || wasNarrow === true) return;
      usePmChatStore.getState().setPastSessionsOpen(false);
      usePmChatStore.getState().setSidebarDrawerOpen(false);
    };

    apply(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === "number") apply(width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [rootRef]);
}

/** True while the chat shell is narrower than {@link CHAT_COMPACT_BREAKPOINT_PX}. */
export function useChatCompact(rootRef: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(
    () => typeof window !== "undefined" && window.innerWidth < CHAT_COMPACT_BREAKPOINT_PX,
  );

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = (width: number) => setCompact(width < CHAT_COMPACT_BREAKPOINT_PX);
    apply(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === "number") apply(width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [rootRef]);

  return compact;
}

/** Compact check for toolbar chrome that sits inside `#pm-chat-root`. */
export function useChatRootCompact(): boolean {
  const [compact, setCompact] = useState(
    () => typeof window !== "undefined" && window.innerWidth < CHAT_COMPACT_BREAKPOINT_PX,
  );

  useLayoutEffect(() => {
    const el = document.getElementById("pm-chat-root");
    if (!el) return;
    const apply = (width: number) => setCompact(width < CHAT_COMPACT_BREAKPOINT_PX);
    apply(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === "number") apply(width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return compact;
}

type DrawerSwipeOptions = {
  enabled: boolean;
  open: boolean;
  rootRef: RefObject<HTMLElement | null>;
  drawerRef: RefObject<HTMLElement | null>;
  onOpen: () => void;
  onClose: () => void;
  onDrag: (offsetPx: number | null) => void;
};

/**
 * Left-edge swipe opens the compact sessions drawer; a left swipe on the
 * open drawer closes it. Vertical motion keeps scrolling.
 */
export function useSidebarDrawerSwipe({
  enabled,
  open,
  rootRef,
  drawerRef,
  onOpen,
  onClose,
  onDrag,
}: DrawerSwipeOptions): void {
  const openRef = useRef(open);
  const onOpenRef = useRef(onOpen);
  const onCloseRef = useRef(onClose);
  const onDragRef = useRef(onDrag);
  openRef.current = open;
  onOpenRef.current = onOpen;
  onCloseRef.current = onClose;
  onDragRef.current = onDrag;

  useLayoutEffect(() => {
    if (!enabled) return;
    const root = rootRef.current;
    if (!root) return;

    let pointerId: number | null = null;
    let mode: "open" | "close" | null = null;
    let startX = 0;
    let startY = 0;
    let locked: "h" | "v" | null = null;
    let width = 280;

    const drawerWidth = () => {
      const measured = drawerRef.current?.getBoundingClientRect().width;
      return measured && measured > 0 ? measured : Math.min(320, Math.round(root.getBoundingClientRect().width * 0.86));
    };

    const reset = () => {
      pointerId = null;
      mode = null;
      locked = null;
      onDragRef.current(null);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const rect = root.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const target = event.target;
      if (openRef.current) {
        if (!(target instanceof Node) || !drawerRef.current?.contains(target)) return;
        mode = "close";
      } else if (x <= DRAWER_EDGE_PX) {
        mode = "open";
      } else {
        return;
      }
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      locked = null;
      width = drawerWidth();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (pointerId !== event.pointerId || !mode) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (!locked) {
        if (Math.abs(dx) < DRAWER_SLOP_PX && Math.abs(dy) < DRAWER_SLOP_PX) return;
        locked = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
        if (locked === "v") {
          reset();
          return;
        }
      }
      if (locked !== "h") return;
      event.preventDefault();
      if (mode === "open") onDragRef.current(Math.min(width, Math.max(0, dx)));
      else onDragRef.current(Math.max(-width, Math.min(0, dx)));
    };

    const onPointerUp = (event: PointerEvent) => {
      if (pointerId !== event.pointerId || !mode) return;
      const dx = event.clientX - startX;
      const dragged = locked === "h";
      const closing = mode === "close";
      pointerId = null;
      mode = null;
      locked = null;
      if (dragged && closing && dx <= -DRAWER_CLOSE_DX) onCloseRef.current();
      else if (dragged && !closing && dx >= DRAWER_OPEN_DX) onOpenRef.current();
      onDragRef.current(null);
    };

    root.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("pointermove", onPointerMove, { passive: false });
    root.addEventListener("pointerup", onPointerUp);
    root.addEventListener("pointercancel", onPointerUp);
    return () => {
      root.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerup", onPointerUp);
      root.removeEventListener("pointercancel", onPointerUp);
    };
  }, [drawerRef, enabled, rootRef]);
}
