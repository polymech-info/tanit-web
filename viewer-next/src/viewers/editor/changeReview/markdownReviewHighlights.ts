import type { ReviewHunk } from "./reviewHunks";

const REVIEW_CLASSES = ["pm-review-hunk", "pm-review-hunk-active"] as const;

function rangesOverlap(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 <= b1 && b0 <= a1;
}

export function clearMarkdownReviewHighlights(root: HTMLElement | null): void {
  if (!root) return;
  root.querySelectorAll(`.${REVIEW_CLASSES.join(", .")}, [data-pm-hunk]`).forEach((el) => {
    el.classList.remove(...REVIEW_CLASSES);
    delete (el as HTMLElement).dataset.pmHunk;
  });
}

export function scrollMarkdownReviewActive(root: HTMLElement | null): void {
  root?.querySelector<HTMLElement>(".pm-review-hunk-active")?.scrollIntoView({
    block: "center",
    inline: "nearest",
  });
}

/** Paint review hunks onto markdown blocks that already carry source-line attrs. */
export function applyMarkdownReviewHighlights(
  root: HTMLElement | null,
  hunks: ReviewHunk[],
  activeIndex: number,
  opts?: { scroll?: boolean },
): void {
  clearMarkdownReviewHighlights(root);
  if (!root || !hunks.length) return;
  const blocks = root.querySelectorAll<HTMLElement>("[data-pm-source-start][data-pm-source-end]");
  for (const block of blocks) {
    const start = Number(block.dataset.pmSourceStart);
    const end = Number(block.dataset.pmSourceEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    let hit = -1;
    for (let i = 0; i < hunks.length; i += 1) {
      if (rangesOverlap(start, end, hunks[i].startLine, hunks[i].endLine)) {
        hit = i;
        if (i === activeIndex) break;
      }
    }
    if (hit < 0) {
      delete block.dataset.pmHunk;
      continue;
    }
    block.dataset.pmHunk = String(hit);
    block.classList.add(hit === activeIndex ? "pm-review-hunk-active" : "pm-review-hunk");
  }
  if (opts?.scroll !== false)
    scrollMarkdownReviewActive(root);
}
