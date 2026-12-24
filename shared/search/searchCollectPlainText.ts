/**
 * Plain-text wire codec for the collect document.
 *
 * Format: @[kind:label](description)
 *   - All-ASCII, survives copy-paste between any editor.
 *   - Reads naturally as an @-mention: @[file:README.md](apps/shared/search)
 *   - Escapes inside [...]: \\ → \, \] → ]
 *   - Escapes inside (...): \\ → \, \) → )
 *
 * Round-trips: serializeCollectPlainText → parseCollectPlainText → serialize.
 */
import {
  collectEntityDescription,
  collectEntityLabel,
  type SearchCollectedEntity,
} from "./searchCollect";
import {
  createTextSegment,
  normalizeCollectSegments,
  type CollectSegment,
} from "./searchCollectDocument";

/** Fresh regex each call — no module-level lastIndex to drift. */
function makePillTokenRe(): RegExp {
  // @[ (bracket body: anything except ] unless escaped) ]( (paren body: anything except ) unless escaped) )
  return /@\[((?:[^\]\\]|\\.)*)\]\(((?:[^)\\]|\\.)*)\)/gu;
}

function escapeBracket(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\]/g, "\\]");
}

function unescapeBracket(value: string): string {
  return value.replace(/\\\]/g, "]").replace(/\\\\/g, "\\");
}

function escapeParen(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\)/g, "\\)");
}

function unescapeParen(value: string): string {
  return value.replace(/\\\)/g, ")").replace(/\\\\/g, "\\");
}

/** Serialize a single pill entity to wire format: @[kind:label](description) */
export function serializeCollectPillToken(entity: SearchCollectedEntity): string {
  const kind = escapeBracket(entity.kind);
  const label = escapeBracket(collectEntityLabel(entity));
  const description = escapeParen(collectEntityDescription(entity));
  return `@[${kind}:${label}](${description})`;
}

/** Serialize full document — round-trips through parseCollectPlainText. */
export function serializeCollectPlainText(segments: CollectSegment[]): string {
  return segments
    .map((segment) => (segment.type === "text" ? segment.value : serializeCollectPillToken(segment.entity)))
    .join("");
}

/** Human-readable single line (spaces around pill labels, no tokens). */
export function formatCollectPlainTextReadable(segments: CollectSegment[]): string {
  return segments
    .map((segment) => {
      if (segment.type === "text") return segment.value;
      return ` ${collectEntityLabel(segment.entity)} `;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function descriptionLooksLikePath(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (/[\\/]/.test(v)) return true;
  if (/\.(md|txt|json)$/i.test(v)) return true;
  return false;
}

export function createCollectedEntityFromPlainToken(parts: {
  kind: string;
  label: string;
  description: string;
}): SearchCollectedEntity {
  const path = parts.description || parts.label;
  // File/folder always; skills when the paren body is a real path (open-on-click).
  const attachHit = parts.kind === "file" || parts.kind === "folder"
    || (parts.kind === "skill" && descriptionLooksLikePath(parts.description));
  return {
    id: `plain-${parts.kind}-${parts.label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: parts.kind,
    label: parts.label,
    description: parts.description,
    hit: attachHit ? { title: parts.label, path } : undefined,
  };
}

function parsePillToken(bracketBody: string, parenBody: string): SearchCollectedEntity | null {
  const inner = unescapeBracket(bracketBody);
  const description = unescapeParen(parenBody);
  const colon = inner.indexOf(":");
  if (colon < 0) return null;
  const kind = inner.slice(0, colon).trim();
  const label = inner.slice(colon + 1).trim();
  if (!kind || !label) return null;
  return createCollectedEntityFromPlainToken({ kind, label, description });
}

/** Parse plain text (with @[kind:label](description) tokens) into collect segments. */
export function parseCollectPlainText(text: string): CollectSegment[] {
  const segments: CollectSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(makePillTokenRe())) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push(createTextSegment(text.slice(lastIndex, index)));
    }
    const entity = parsePillToken(match[1] ?? "", match[2] ?? "");
    if (entity) {
      segments.push({ id: entity.id, type: "pill", entity });
    } else if (match[0]) {
      segments.push(createTextSegment(match[0]));
    }
    lastIndex = index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push(createTextSegment(text.slice(lastIndex)));
  }

  return normalizeCollectSegments(segments.length ? segments : [createTextSegment("")]);
}

export function insertSegmentsAtAddress(
  segments: CollectSegment[],
  address: { segmentIndex: number; offset: number },
  insert: CollectSegment[],
): { segments: CollectSegment[]; cursor: number } {
  const current = segments[address.segmentIndex];

  if (!current || current.type !== "text") {
    const insertAt = current?.type === "pill" ? address.segmentIndex + 1 : address.segmentIndex;
    const next = [...segments];
    next.splice(insertAt, 0, ...insert);
    const normalized = normalizeCollectSegments(next);
    let flat = 0;
    for (let i = 0; i < insertAt; i += 1) {
      const seg = normalized[i];
      flat += seg.type === "text" ? seg.value.length : 1;
    }
    const insertLen = insert.reduce((n, seg) => n + (seg.type === "text" ? seg.value.length : 1), 0);
    return { segments: normalized, cursor: flat + insertLen };
  }

  const before = current.value.slice(0, address.offset);
  const after = current.value.slice(address.offset);
  const replacement: CollectSegment[] = [];
  if (before) replacement.push(createTextSegment(before));
  replacement.push(...insert);
  if (after) replacement.push(createTextSegment(after));

  const next = [...segments];
  next.splice(address.segmentIndex, 1, ...replacement);
  const normalized = normalizeCollectSegments(next);

  let flatBefore = 0;
  for (let i = 0; i < address.segmentIndex; i += 1) {
    const seg = segments[i];
    flatBefore += seg.type === "text" ? seg.value.length : 1;
  }
  flatBefore += address.offset;
  const insertLen = insert.reduce((n, seg) => n + (seg.type === "text" ? seg.value.length : 1), 0);
  return { segments: normalized, cursor: flatBefore + insertLen };
}

export function deleteTextRangeInSegment(
  segments: CollectSegment[],
  segmentIndex: number,
  start: number,
  end: number,
): { segments: CollectSegment[]; cursor: number } {
  const segment = segments[segmentIndex];
  if (!segment || segment.type !== "text") {
    return { segments, cursor: 0 };
  }
  const nextValue = segment.value.slice(0, start) + segment.value.slice(end);
  const next = [...segments];
  next[segmentIndex] = { ...segment, value: nextValue };
  const normalized = normalizeCollectSegments(next);
  let cursor = 0;
  for (let i = 0; i < segmentIndex; i += 1) {
    const seg = normalized[i];
    cursor += seg.type === "text" ? seg.value.length : 1;
  }
  const textSeg = normalized[segmentIndex];
  cursor += textSeg?.type === "text" ? start : 0;
  return { segments: normalized, cursor };
}
