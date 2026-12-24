/** Manage inline collect state (segments, cursor, focus) for SearchCollectInlineEditor. */
import { useCallback, useRef, useState } from "react";

import {
  collectDocumentLength,
  insertCollectExtraItem,
  insertCollectPill,
  removeCollectPill,
  type CollectSegment,
} from "./searchCollectDocument";
import { parseCollectPlainText } from "./searchCollectPlainText";
import type { SearchExtraItem } from "./searchExtraItems";
import type { SearchHit } from "./SearchResults";
import { serializeCollectPlainText } from "./searchCollectPlainText";

export type UseSearchCollectConfig = {
  seed?: string;
  onAfterCollectHit?: (hit: SearchHit, index: number) => void;
  onAfterCollectExtraItem?: (item: SearchExtraItem, index: number) => void;
};

export type UseSearchCollectReturn = {
  // Props to spread onto SearchCollectInlineEditor
  segments: CollectSegment[];
  cursor: number;
  focusRequestToken: number;
  onSegmentsChange: (segments: CollectSegment[]) => void;
  onCursorChange: (cursor: number) => void;
  onCaretContextChange: (text: string, offset: number, segmentIndex: number) => void;
  // High-level collect actions
  collectHit: (hit: SearchHit, index: number) => void;
  collectExtraItem: (item: SearchExtraItem, index: number) => void;
  removePill: (id: string) => void;
  reset: (seed?: string) => void;
  // Low-level primitives for custom collect flows (e.g. chat @-trigger stripping)
  update: (nextSegments: CollectSegment[], nextCursor: number) => void;
  requestFocus: () => void;
  /** Always-current snapshot from refs — safe to call inside event handlers without stale-closure risk. */
  getSnapshot: () => { segments: CollectSegment[]; cursor: number };
  // Derived values
  getPlainText: () => string;
  caretText: string;
  caretOffset: number;
  caretSegmentIndex: number;
};

export function useSearchCollect(config: UseSearchCollectConfig = {}): UseSearchCollectReturn {
  const { seed = "", onAfterCollectHit, onAfterCollectExtraItem } = config;

  const [segments, setSegments] = useState<CollectSegment[]>(() => parseCollectPlainText(seed));
  const [cursor, setCursor] = useState(() => collectDocumentLength(parseCollectPlainText(seed)));
  const [focusRequestToken, setFocusRequestToken] = useState(0);
  const [caretText, setCaretText] = useState("");
  const [caretOffset, setCaretOffset] = useState(0);
  const [caretSegmentIndex, setCaretSegmentIndex] = useState(0);

  const segmentsRef = useRef(segments);
  const cursorRef = useRef(cursor);

  const onSegmentsChange = useCallback((next: CollectSegment[]) => {
    segmentsRef.current = next;
    setSegments(next);
  }, []);

  const onCursorChange = useCallback((next: number) => {
    cursorRef.current = next;
    setCursor(next);
  }, []);

  const onCaretContextChange = useCallback((text: string, offset: number, segmentIndex: number) => {
    setCaretText(text);
    setCaretOffset(offset);
    setCaretSegmentIndex(segmentIndex);
  }, []);

  const update = useCallback((nextSegments: CollectSegment[], nextCursor: number) => {
    segmentsRef.current = nextSegments;
    cursorRef.current = nextCursor;
    setSegments(nextSegments);
    setCursor(nextCursor);
  }, []);

  const requestFocus = useCallback(() => {
    setFocusRequestToken((t) => t + 1);
  }, []);

  const collectHit = useCallback((hit: SearchHit, index: number) => {
    const inserted = insertCollectPill(segmentsRef.current, cursorRef.current, hit);
    update(inserted.segments, inserted.cursor);
    setFocusRequestToken((t) => t + 1);
    onAfterCollectHit?.(hit, index);
  }, [onAfterCollectHit, update]);

  const collectExtraItem = useCallback((item: SearchExtraItem, index: number) => {
    const inserted = insertCollectExtraItem(segmentsRef.current, cursorRef.current, item);
    update(inserted.segments, inserted.cursor);
    setFocusRequestToken((t) => t + 1);
    onAfterCollectExtraItem?.(item, index);
  }, [onAfterCollectExtraItem, update]);

  const removePill = useCallback((id: string) => {
    onSegmentsChange(removeCollectPill(segmentsRef.current, id));
  }, [onSegmentsChange]);

  const reset = useCallback((nextSeed = "") => {
    const parsed = parseCollectPlainText(nextSeed);
    update(parsed, collectDocumentLength(parsed));
  }, [update]);

  const getSnapshot = useCallback(
    () => ({ segments: segmentsRef.current, cursor: cursorRef.current }),
    [],
  );

  const getPlainText = useCallback(() => {
    return serializeCollectPlainText(segmentsRef.current);
  }, []);

  return {
    segments, cursor, focusRequestToken,
    onSegmentsChange, onCursorChange, onCaretContextChange,
    collectHit, collectExtraItem, removePill, reset, update, requestFocus, getSnapshot, getPlainText,
    caretText, caretOffset, caretSegmentIndex,
  };
}
