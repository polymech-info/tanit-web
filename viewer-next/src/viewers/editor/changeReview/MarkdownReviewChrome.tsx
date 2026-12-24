import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronUp, Loader2, X } from "lucide-react";
import { isCommandLlmEnabled } from "@/bridge/appFeatures";
import { ChangeReviewToolbar } from "./ChangeReviewToolbar";
import { scrollMarkdownReviewActive } from "./markdownReviewHighlights";
import type { ChangeReviewController } from "./useChangeReview";

const iconBtn =
  "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-transparent text-slate-600 transition-colors hover:bg-slate-100/80 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-white/10";
const acceptBtn = `${iconBtn} text-emerald-600! dark:text-emerald-400!`;
const rejectBtn = `${iconBtn} text-red-600! dark:text-red-400!`;

export function MarkdownReviewChrome({
  review,
  rootRef,
  embedToolbar = true,
}: {
  review: ChangeReviewController;
  rootRef: React.RefObject<HTMLElement | null>;
  embedToolbar?: boolean;
}) {
  const show = isCommandLlmEnabled() && (review.reviewOn || review.hasPendingHint);
  const goChange = review.goChange;
  const reviewForBar = {
    ...review,
    goChange: (delta: number) => {
      goChange(delta);
      requestAnimationFrame(() => scrollMarkdownReviewActive(rootRef.current));
    },
  };
  if (!show) return null;
  return (
    <>
      {embedToolbar ? (
        <div className="sticky top-0 z-20 mb-2 flex justify-end py-1">
          <ChangeReviewToolbar review={reviewForBar} />
        </div>
      ) : null}
      <MarkdownReviewHoverMenu review={reviewForBar} rootRef={rootRef} />
    </>
  );
}

function MarkdownReviewHoverMenu({
  review,
  rootRef,
}: {
  review: ChangeReviewController;
  rootRef: React.RefObject<HTMLElement | null>;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuOpenRef = useRef(false);
  menuOpenRef.current = hoverIndex != null;
  const { reviewOn, reviewBusy, reviewChange, reviewChanges, hunks, hunkIndex, goToHunk, goChange, resolveReview } = review;
  const canNav = hunks.length > 1 || reviewChanges.length > 1;
  const label = hunks.length
    ? `${(hoverIndex ?? hunkIndex) + 1}/${hunks.length}`
    : "";

  const cancelHide = () => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  const scheduleHide = () => {
    cancelHide();
    hideTimer.current = setTimeout(() => {
      setAnchor(null);
      setHoverIndex(null);
    }, 160);
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !reviewOn || !hunks.length) {
      setAnchor(null);
      setHoverIndex(null);
      return;
    }

    const staysOpen = (next: EventTarget | null) => {
      if (!(next instanceof Node)) return false;
      return Boolean(menuRef.current?.contains(next));
    };

    const onOver = (event: PointerEvent) => {
      const el = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-pm-hunk]");
      if (!el || !root.contains(el)) return;
      cancelHide();
      const idx = Number(el.dataset.pmHunk);
      if (!Number.isFinite(idx)) return;
      setHoverIndex(idx);
      goToHunk(idx);
      setAnchor(el.getBoundingClientRect());
    };

    const onOut = (event: PointerEvent) => {
      const from = (event.target as HTMLElement | null)?.closest("[data-pm-hunk]");
      if (!from || !root.contains(from)) return;
      if (staysOpen(event.relatedTarget)) return;
      const nextHunk =
        event.relatedTarget instanceof Element
          ? event.relatedTarget.closest("[data-pm-hunk]")
          : null;
      if (nextHunk && root.contains(nextHunk)) return;
      scheduleHide();
    };

    const onRootLeave = (event: PointerEvent) => {
      if (staysOpen(event.relatedTarget)) return;
      if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return;
      scheduleHide();
    };

    const onScroll = () => {
      if (hoverIndex == null) return;
      const el = root.querySelector<HTMLElement>(`[data-pm-hunk="${hoverIndex}"]`);
      if (el) setAnchor(el.getBoundingClientRect());
    };

    root.addEventListener("pointerover", onOver);
    root.addEventListener("pointerout", onOut);
    root.addEventListener("pointerleave", onRootLeave);
    root.addEventListener("scroll", onScroll, true);
    return () => {
      root.removeEventListener("pointerover", onOver);
      root.removeEventListener("pointerout", onOut);
      root.removeEventListener("pointerleave", onRootLeave);
      root.removeEventListener("scroll", onScroll, true);
      cancelHide();
    };
  }, [goToHunk, hoverIndex, hunks.length, reviewOn, rootRef]);

  useEffect(() => {
    if (!menuOpenRef.current) return;
    const el =
      rootRef.current?.querySelector<HTMLElement>(".pm-review-hunk-active") ??
      rootRef.current?.querySelector<HTMLElement>(`[data-pm-hunk="${hunkIndex}"]`);
    if (!el) return;
    setHoverIndex(hunkIndex);
    setAnchor(el.getBoundingClientRect());
  }, [hunkIndex, rootRef]);

  if (!anchor || hoverIndex == null || !reviewOn) return null;

  const top = Math.max(8, anchor.top + 4);
  const left = Math.min(anchor.right - 8, window.innerWidth - 168);

  const jump = (delta: number) => {
    goChange(delta);
    requestAnimationFrame(() => scrollMarkdownReviewActive(rootRef.current));
  };

  return createPortal(
    <div
      ref={menuRef}
      className="pm-review-quick-menu"
      style={{ top, left: Math.max(8, left) }}
      onPointerEnter={cancelHide}
      onPointerLeave={scheduleHide}
    >
      <button
        type="button"
        className={iconBtn}
        disabled={reviewBusy || !canNav}
        onClick={() => jump(-1)}
        title="Previous change"
        aria-label="Previous change"
      >
        <ChevronUp className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className={iconBtn}
        disabled={reviewBusy || !canNav}
        onClick={() => jump(1)}
        title="Next change"
        aria-label="Next change"
      >
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-[2.25rem] px-1 text-center text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <button
        type="button"
        className={acceptBtn}
        disabled={reviewBusy || !reviewChange}
        onClick={() => void resolveReview("accept", "one")}
        title="Accept this change"
        aria-label="Accept"
      >
        {reviewBusy ? <Loader2 className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        className={rejectBtn}
        disabled={reviewBusy || !reviewChange}
        onClick={() => void resolveReview("reject", "one")}
        title="Reject this change"
        aria-label="Reject"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>,
    document.body,
  );
}
