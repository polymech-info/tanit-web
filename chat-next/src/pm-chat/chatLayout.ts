import { useLayoutEffect, useRef, type RefObject } from "react";

import { usePmChatStore } from "./pmChatStore";

/** Toolbar compact + past-sessions auto-collapse. Same threshold, outer shell. */
export const CHAT_COMPACT_BREAKPOINT_PX = 480;

/**
 * Collapse the pinned past-sessions sidebar when the chat shell drops below
 * {@link CHAT_COMPACT_BREAKPOINT_PX}. Writes the pin to closed (discard).
 *
 * Observes the outer root so pinning (which shrinks the inner pane) cannot
 * immediately re-trigger collapse. Only fires on the transition into narrow,
 * including the first measure, so a user pin while already narrow sticks.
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
