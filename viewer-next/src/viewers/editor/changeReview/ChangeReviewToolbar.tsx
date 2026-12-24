import { Check, CheckCheck, ChevronDown, ChevronUp, GitCompare, ListX, Loader2, X } from "lucide-react";
import { isCommandLlmEnabled } from "@/bridge/appFeatures";
import { viewerToolbarIconButtonClass } from "@/shell/ViewerToolbarContext";
import type { ChangeReviewController } from "./useChangeReview";

const compactIconBtn =
  "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-transparent text-slate-600 transition-colors hover:bg-slate-100/70 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-white/5";
const acceptIcon = "h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400";
const rejectIcon = "h-3.5 w-3.5 text-red-600 dark:text-red-400";

export function ChangeReviewToolbar({
  review,
  disabled,
  variant = "compact",
}: {
  review: ChangeReviewController;
  disabled?: boolean;
  variant?: "compact" | "shell";
}) {
  const {
    reviewOn,
    reviewBusy,
    reviewChange,
    reviewChanges,
    hasPendingHint,
    pendingCount,
    hunks,
    hunkIndex,
  } = review;
  const hunkLabel = hunks.length
    ? `Change ${hunkIndex + 1} of ${hunks.length}`
    : reviewChanges.length > 1
      ? `${reviewChanges.length} pending`
      : "No change ranges";
  const changeCount = Math.max(pendingCount, reviewChanges.length, hasPendingHint ? 1 : 0);
  const changeBadge = changeCount > 99 ? "99+" : String(changeCount);
  const iconBtn =
    variant === "shell" ? `${viewerToolbarIconButtonClass()} w-7` : compactIconBtn;

  if (!isCommandLlmEnabled()) return null;

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        className={`${iconBtn} relative ${
          reviewOn
            ? "border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-600 dark:bg-violet-950/30 dark:text-violet-300"
            : ""
        }`}
        disabled={disabled || reviewBusy}
        onClick={review.toggleReview}
        title={
          reviewOn
            ? "Hide change review"
            : changeCount > 0
              ? `Review ${changeCount} pending change${changeCount === 1 ? "" : "s"}`
              : "Review latest pending change (if any)"
        }
        aria-label={
          changeCount > 0 ? `Review (${changeCount} pending)` : "Review"
        }
      >
        {reviewBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitCompare className="h-3.5 w-3.5" />}
        {changeCount > 0 ? (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-medium leading-none text-white">
            {changeBadge}
          </span>
        ) : null}
      </button>
      {reviewOn || reviewChange ? (
        <>
          <button
            type="button"
            className={iconBtn}
            disabled={reviewBusy || (hunks.length < 2 && reviewChanges.length < 2)}
            onClick={() => review.goChange(-1)}
            title={`Previous (${hunkLabel})`}
            aria-label="Previous change"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className={iconBtn}
            disabled={reviewBusy || (hunks.length < 2 && reviewChanges.length < 2)}
            onClick={() => review.goChange(1)}
            title={`Next (${hunkLabel})`}
            aria-label="Next change"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className={iconBtn}
            disabled={reviewBusy || !reviewChange}
            onClick={() => void review.resolveReview("accept", "one")}
            title="Accept this change"
            aria-label="Accept"
          >
            <Check className={acceptIcon} />
          </button>
          <button
            type="button"
            className={iconBtn}
            disabled={reviewBusy || !reviewChange}
            onClick={() => void review.resolveReview("reject", "one")}
            title="Reject this change"
            aria-label="Reject"
          >
            <X className={rejectIcon} />
          </button>
          <button
            type="button"
            className={iconBtn}
            disabled={reviewBusy || !reviewChange}
            onClick={() => void review.resolveReview("accept", "file")}
            title="Accept all pending changes on this file"
            aria-label="Accept all"
          >
            <CheckCheck className={acceptIcon} />
          </button>
          <button
            type="button"
            className={iconBtn}
            disabled={reviewBusy || !reviewChange}
            onClick={() => void review.resolveReview("reject", "file")}
            title="Reject all pending changes on this file"
            aria-label="Reject all"
          >
            <ListX className={rejectIcon} />
          </button>
        </>
      ) : null}
    </div>
  );
}

export function ChangeReviewBanner({ error }: { error: string | null }) {
  if (!error || !isCommandLlmEnabled()) return null;
  return (
    <div
      className="shrink-0 border-b border-amber-200/80 bg-amber-50 px-3 py-1 text-[11px] leading-snug text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-100/90"
      title={error}
    >
      {error}
    </div>
  );
}
