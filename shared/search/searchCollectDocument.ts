/**
 * Segment-based collect document model.
 * A document is a flat array of text and pill segments.
 * All cursor positions (flat and address-based), insert, delete, and step operations live here.
 */
import { createCollectedEntity, createCollectedEntityFromExtra, type SearchCollectedEntity } from "./searchCollect";
import type { SearchExtraItem } from "./searchExtraItems";

export type CollectTextSegment = {
  id: string;
  type: "text";
  value: string;
};

export type CollectPillSegment = {
  id: string;
  type: "pill";
  entity: SearchCollectedEntity;
};

export type CollectSegment = CollectTextSegment | CollectPillSegment;

export type CollectCaretAddress = {
  segmentIndex: number;
  offset: number;
};

let segmentIdSeq = 0;

export function nextCollectSegmentId(prefix = "seg"): string {
  segmentIdSeq += 1;
  return `${prefix}-${segmentIdSeq}`;
}

export function createTextSegment(value = "", id?: string): CollectTextSegment {
  return { id: id ?? nextCollectSegmentId("text"), type: "text", value };
}

export function createCollectDocument(seed = "", pills: SearchCollectedEntity[] = []): CollectSegment[] {
  const segments: CollectSegment[] = [createTextSegment(seed)];
  for (const entity of pills) {
    segments.push({ id: entity.id, type: "pill", entity });
    segments.push(createTextSegment(""));
  }
  return normalizeCollectSegments(segments);
}

export function normalizeCollectSegments(segments: CollectSegment[]): CollectSegment[] {
  const merged: CollectSegment[] = [];
  for (const segment of segments) {
    if (segment.type === "pill") {
      merged.push(segment);
      continue;
    }
    const last = merged[merged.length - 1];
    if (last?.type === "text") {
      last.value += segment.value;
      continue;
    }
    merged.push({ ...segment });
  }
  if (!merged.length) merged.push(createTextSegment(""));
  return merged;
}

export function collectDocumentLength(segments: CollectSegment[]): number {
  return segments.reduce((total, segment) => total + (segment.type === "text" ? segment.value.length : 1), 0);
}

export function flatToAddress(segments: CollectSegment[], flat: number): CollectCaretAddress {
  let remaining = Math.max(0, flat);
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (segment.type === "pill") {
      if (remaining <= 0) return { segmentIndex: index, offset: 0 };
      remaining -= 1;
      continue;
    }
    if (remaining <= segment.value.length) {
      return { segmentIndex: index, offset: remaining };
    }
    remaining -= segment.value.length;
  }
  const lastIndex = Math.max(0, segments.length - 1);
  const last = segments[lastIndex];
  return {
    segmentIndex: lastIndex,
    offset: last?.type === "text" ? last.value.length : 0,
  };
}

export function addressToFlat(segments: CollectSegment[], address: CollectCaretAddress): number {
  let flat = 0;
  for (let index = 0; index < segments.length; index += 1) {
    if (index === address.segmentIndex) {
      const segment = segments[index];
      return flat + (segment.type === "text" ? address.offset : 0);
    }
    const segment = segments[index];
    flat += segment.type === "text" ? segment.value.length : 1;
  }
  return flat;
}

export function insertCollectPill(
  segments: CollectSegment[],
  flat: number,
  hit: Parameters<typeof createCollectedEntity>[0],
): { segments: CollectSegment[]; cursor: number } {
  return insertCollectEntity(segments, flat, createCollectedEntity(hit));
}

export function insertCollectExtraItem(
  segments: CollectSegment[],
  flat: number,
  item: SearchExtraItem,
): { segments: CollectSegment[]; cursor: number } {
  return insertCollectEntity(segments, flat, createCollectedEntityFromExtra(item));
}

export function insertCollectEntity(
  segments: CollectSegment[],
  flat: number,
  entity: SearchCollectedEntity,
): { segments: CollectSegment[]; cursor: number } {
  const address = flatToAddress(segments, flat);
  const next = [...segments];
  const current = next[address.segmentIndex];
  if (!current || current.type !== "text") {
    next.splice(address.segmentIndex, 0, { id: entity.id, type: "pill", entity }, createTextSegment(""));
    return { segments: normalizeCollectSegments(next), cursor: addressToFlat(next, { segmentIndex: address.segmentIndex + 2, offset: 0 }) };
  }

  const before = current.value.slice(0, address.offset);
  const after = current.value.slice(address.offset);
  const replacement: CollectSegment[] = [];
  if (before) replacement.push(createTextSegment(before));
  replacement.push({ id: entity.id, type: "pill", entity });
  replacement.push(createTextSegment(after));
  next.splice(address.segmentIndex, 1, ...replacement);
  const normalized = normalizeCollectSegments(next);
  const pillIndex = normalized.findIndex((segment) => segment.type === "pill" && segment.id === entity.id);
  const cursorSegmentIndex = pillIndex >= 0 ? pillIndex + 1 : normalized.length - 1;
  const cursorSegment = normalized[cursorSegmentIndex];
  const cursorOffset = cursorSegment?.type === "text" ? 0 : 0;
  return {
    segments: normalized,
    cursor: addressToFlat(normalized, { segmentIndex: cursorSegmentIndex, offset: cursorOffset }),
  };
}

export function removeCollectPill(segments: CollectSegment[], pillId: string): CollectSegment[] {
  return normalizeCollectSegments(segments.filter((segment) => !(segment.type === "pill" && segment.id === pillId)));
}

export function deleteBackwardAtCursor(segments: CollectSegment[], flat: number): { segments: CollectSegment[]; cursor: number } | null {
  if (flat <= 0) return null;
  const address = flatToAddress(segments, flat);
  const segment = segments[address.segmentIndex];
  if (!segment) return null;

  if (segment.type === "pill") {
    const next = removeCollectPill(segments, segment.id);
    return { segments: next, cursor: Math.max(0, flat - 1) };
  }

  if (segment.type === "text" && address.offset > 0) {
    const next = [...segments];
    const text = segment.value.slice(0, address.offset - 1) + segment.value.slice(address.offset);
    next[address.segmentIndex] = { ...segment, value: text };
    const normalized = normalizeCollectSegments(next);
    return { segments: normalized, cursor: flat - 1 };
  }

  const prevIndex = address.segmentIndex - 1;
  const prev = segments[prevIndex];
  if (prev?.type === "pill") {
    const next = removeCollectPill(segments, prev.id);
    const cursorAddress = flatToAddress(next, Math.max(0, flat - 1));
    return { segments: next, cursor: addressToFlat(next, cursorAddress) };
  }

  return null;
}

export function deleteForwardAtCursor(segments: CollectSegment[], flat: number): { segments: CollectSegment[]; cursor: number } | null {
  const len = collectDocumentLength(segments);
  if (flat >= len) return null;
  const address = flatToAddress(segments, flat);
  const segment = segments[address.segmentIndex];
  if (!segment) return null;

  if (segment.type === "pill") {
    const next = removeCollectPill(segments, segment.id);
    return { segments: next, cursor: flat };
  }

  if (segment.type === "text" && address.offset < segment.value.length) {
    const next = [...segments];
    const text = segment.value.slice(0, address.offset) + segment.value.slice(address.offset + 1);
    next[address.segmentIndex] = { ...segment, value: text };
    const normalized = normalizeCollectSegments(next);
    return { segments: normalized, cursor: flat };
  }

  const nextSeg = segments[address.segmentIndex + 1];
  if (nextSeg?.type === "pill") {
    const next = removeCollectPill(segments, nextSeg.id);
    return { segments: next, cursor: flat };
  }

  return null;
}

export function moveCollectCursor(segments: CollectSegment[], flat: number, delta: number): number {
  const address = flatToAddress(segments, flat);
  const next = stepCollectCursorAddress(segments, address, delta < 0 ? -1 : 1);
  return addressToFlat(segments, next);
}

/** Step caret by one text offset or pill atom; skips zero-length text gaps between pills. */
export function stepCollectCursorAddress(
  segments: CollectSegment[],
  address: CollectCaretAddress,
  delta: -1 | 1,
): CollectCaretAddress {
  const segment = segments[address.segmentIndex];
  if (!segment) return address;

  if (delta === 1) {
    if (segment.type === "pill") {
      for (let index = address.segmentIndex + 1; index < segments.length; index += 1) {
        const next = segments[index];
        if (next?.type === "pill") return { segmentIndex: index, offset: 0 };
        if (next?.type === "text" && next.value.length > 0) return { segmentIndex: index, offset: 0 };
      }
      return address;
    }
    if (address.offset < segment.value.length) {
      return { segmentIndex: address.segmentIndex, offset: address.offset + 1 };
    }
    for (let index = address.segmentIndex + 1; index < segments.length; index += 1) {
      const next = segments[index];
      if (next?.type === "pill") return { segmentIndex: index, offset: 0 };
      if (next?.type === "text" && next.value.length > 0) return { segmentIndex: index, offset: 0 };
    }
    return address;
  }

  if (segment.type === "pill") {
    for (let index = address.segmentIndex - 1; index >= 0; index -= 1) {
      const prev = segments[index];
      if (prev?.type === "pill") return { segmentIndex: index, offset: 0 };
      if (prev?.type === "text" && prev.value.length > 0) return { segmentIndex: index, offset: prev.value.length };
    }
    return address;
  }
  if (address.offset > 0) {
    return { segmentIndex: address.segmentIndex, offset: address.offset - 1 };
  }
  for (let index = address.segmentIndex - 1; index >= 0; index -= 1) {
    const prev = segments[index];
    if (prev?.type === "pill") return { segmentIndex: index, offset: 0 };
    if (prev?.type === "text" && prev.value.length > 0) return { segmentIndex: index, offset: prev.value.length };
  }
  return address;
}

export function updateTextSegment(
  segments: CollectSegment[],
  segmentIndex: number,
  value: string,
): CollectSegment[] {
  const next = [...segments];
  const segment = next[segmentIndex];
  if (!segment || segment.type !== "text") return segments;
  next[segmentIndex] = { ...segment, value };
  return normalizeCollectSegments(next);
}

export function collectPlainText(segments: CollectSegment[]): string {
  return segments.map((segment) => (segment.type === "text" ? segment.value : " ")).join("").replace(/\s+/g, " ").trim();
}

/** Composer typeahead trigger: `@` (files) or `/` (slash catalog, v1 skills). */
export type ComposerTriggerChar = "@" | "/";

export type AtTriggerMatch = {
  trigger: ComposerTriggerChar;
  query: string;
  start: number;
  end: number;
};

function extractTriggerCharInSegment(
  text: string,
  offset: number,
  triggerChar: ComposerTriggerChar,
): AtTriggerMatch | null {
  const before = text.slice(0, offset);
  const at = before.lastIndexOf(triggerChar);
  if (at < 0) return null;
  // Slash must be at a token boundary so paths like `foo/bar` do not open `/`.
  // `@` keeps the historical "last @" before caret" rule (mentions mid-token).
  if (triggerChar === "/" && at > 0 && !/[\s\n]/.test(before[at - 1]!)) return null;
  const fragment = before.slice(at + 1);
  if (/[\s\n]/.test(fragment)) return null;
  return { trigger: triggerChar, query: fragment, start: at, end: offset };
}

/** Prefer the trigger closest to the caret among `@` and `/`. */
export function extractAtTriggerInSegment(text: string, offset: number): AtTriggerMatch | null {
  const atMatch = extractTriggerCharInSegment(text, offset, "@");
  const slashMatch = extractTriggerCharInSegment(text, offset, "/");
  if (atMatch && slashMatch) return atMatch.start >= slashMatch.start ? atMatch : slashMatch;
  return atMatch ?? slashMatch;
}

export function removeAtTriggerInSegment(text: string, offset: number): { text: string; cursor: number } | null {
  const trigger = extractAtTriggerInSegment(text, offset);
  if (!trigger) return null;
  const nextText = `${text.slice(0, trigger.start)}${text.slice(trigger.end)}`;
  return { text: nextText, cursor: trigger.start };
}
