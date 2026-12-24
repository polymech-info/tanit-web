export type ReviewHunk = {
  startLine: number;
  endLine: number;
};

function splitLines(text: string): string[] {
  if (!text) return [];
  return text.split(/\r?\n/);
}

function parseStoredHunks(raw?: unknown[]): ReviewHunk[] {
  if (!raw?.length) return [];
  const out: ReviewHunk[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const start = Number(rec.new_start);
    const count = Number(rec.new_count);
    if (!Number.isFinite(start) || start < 1) continue;
    const end = count > 0 ? start + count - 1 : start;
    out.push({ startLine: start, endLine: Math.max(start, end) });
  }
  return out;
}

/** Greedy runs of after-lines that do not match the before file in order. */
function changedRunsInAfter(before: string, after: string): ReviewHunk[] {
  const a = splitLines(before);
  const b = splitLines(after);
  if (!a.length && !b.length) return [];

  const positions = new Map<string, number[]>();
  for (let i = 0; i < a.length; i++) {
    const list = positions.get(a[i]);
    if (list) list.push(i);
    else positions.set(a[i], [i]);
  }
  const used = new Map<string, number>();
  const matched = new Array<boolean>(b.length).fill(false);
  let ai = 0;
  for (let j = 0; j < b.length; j++) {
    const list = positions.get(b[j]);
    if (!list) continue;
    const cursor = used.get(b[j]) ?? 0;
    let hit = -1;
    for (let k = cursor; k < list.length; k++) {
      if (list[k] >= ai) {
        hit = k;
        break;
      }
    }
    if (hit < 0) continue;
    matched[j] = true;
    used.set(b[j], hit + 1);
    ai = list[hit] + 1;
  }

  const hunks: ReviewHunk[] = [];
  let run = -1;
  for (let j = 0; j <= b.length; j++) {
    const unmatched = j < b.length && !matched[j];
    if (unmatched && run < 0) run = j;
    if (!unmatched && run >= 0) {
      hunks.push({ startLine: run + 1, endLine: j });
      run = -1;
    }
  }
  if (hunks.length) return hunks;

  if (a.length !== b.length) {
    let j = 0;
    while (j < a.length && j < b.length && a[j] === b[j]) j++;
    const line = Math.max(1, Math.min(j + 1, Math.max(1, b.length)));
    return [{ startLine: line, endLine: line }];
  }
  return [];
}

export function computeReviewHunks(
  before: string | null,
  after: string | null,
  stored?: unknown[],
): ReviewHunk[] {
  const computed = before != null && after != null ? changedRunsInAfter(before, after) : [];
  if (computed.length > 1) return computed;
  const fromStore = parseStoredHunks(stored);
  if (fromStore.length > 1) return fromStore;
  if (computed.length) return computed;
  return fromStore;
}
