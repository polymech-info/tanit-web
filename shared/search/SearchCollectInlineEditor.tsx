import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent } from "react";

import { SearchCollectPill } from "./SearchCollectPill";
import type { SearchCollectedEntity } from "./searchCollect";
import {
  createTextSegment,
  addressToFlat,
  collectDocumentLength,
  deleteBackwardAtCursor,
  deleteForwardAtCursor,
  extractAtTriggerInSegment,
  flatToAddress,
  stepCollectCursorAddress,
  type CollectCaretAddress,
  type CollectSegment,
  updateTextSegment,
} from "./searchCollectDocument";
import {
  deleteTextRangeInSegment,
  insertSegmentsAtAddress,
  parseCollectPlainText,
  serializeCollectPillToken,
  serializeCollectPlainText,
} from "./searchCollectPlainText";

type SearchCollectInlineEditorProps = {
  segments: CollectSegment[];
  cursor: number;
  onSegmentsChange: (segments: CollectSegment[]) => void;
  onCursorChange: (cursor: number) => void;
  onCaretContextChange?: (text: string, offset: number, segmentIndex: number) => void;
  onRemovePill?: (pillId: string) => void;
  /** Optional pill body click (e.g. open collected hit), parallel to search result activate. */
  onPillClick?: (entity: SearchCollectedEntity) => void;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  /** Multiline only: Enter submits; Shift+Enter inserts a newline. */
  onSubmit?: () => void;
  editorRef?: React.RefObject<HTMLDivElement | null>;
  autoFocus?: boolean;
  focusRequestToken?: number;
};

export function SearchCollectInlineEditor(props: SearchCollectInlineEditorProps) {
  const {
    segments,
    cursor,
    onSegmentsChange,
    onCursorChange,
    onCaretContextChange,
    onRemovePill,
    onPillClick,
    placeholder = "Type here…",
    className,
    multiline = false,
    onSubmit,
    editorRef: externalEditorRef,
    autoFocus = false,
    focusRequestToken = 0,
  } = props;

  const localEditorRef = useRef<HTMLDivElement | null>(null);
  const editorRef = externalEditorRef ?? localEditorRef;
  const inputRefs = useRef<Map<number, HTMLInputElement | HTMLTextAreaElement>>(new Map());
  const lastFocusTokenRef = useRef(focusRequestToken);
  const [selectionAddress, setSelectionAddress] = useState<CollectCaretAddress>(() => flatToAddress(segments, cursor));
  const [selectAllActive, setSelectAllActive] = useState(false);

  const clearSelectAll = useCallback(() => setSelectAllActive(false), []);

  const notifyCaretContext = useCallback((nextSegments: CollectSegment[], flat: number) => {
    if (!onCaretContextChange) return;
    const address = flatToAddress(nextSegments, flat);
    const segment = nextSegments[address.segmentIndex];
    if (!segment || segment.type !== "text") {
      onCaretContextChange("", 0, address.segmentIndex);
      return;
    }
    onCaretContextChange(segment.value, address.offset, address.segmentIndex);
  }, [onCaretContextChange]);

  const focusPillAt = useCallback((segmentIndex: number) => {
    requestAnimationFrame(() => {
      const wrap = editorRef.current?.querySelector<HTMLElement>(`[data-pill-index="${segmentIndex}"]`);
      wrap?.focus();
    });
  }, [editorRef]);

  const focusTextAt = useCallback((segmentIndex: number, offset: number) => {
    requestAnimationFrame(() => {
      const input = inputRefs.current.get(segmentIndex);
      if (!input) return;
      input.focus();
      input.setSelectionRange(offset, offset);
    });
  }, []);

  const focusAtAddress = useCallback((address: CollectCaretAddress) => {
    const segment = segments[address.segmentIndex];
    if (!segment) return;
    if (segment.type === "pill") {
      focusPillAt(address.segmentIndex);
      return;
    }
    focusTextAt(address.segmentIndex, address.offset);
  }, [focusPillAt, focusTextAt, segments]);

  const applyDocument = useCallback((nextSegments: CollectSegment[], nextCursor: number) => {
    onSegmentsChange(nextSegments);
    onCursorChange(nextCursor);
    const address = flatToAddress(nextSegments, nextCursor);
    setSelectionAddress(address);
  }, [onCursorChange, onSegmentsChange]);

  const getFocusedTextInput = useCallback(() => {
    for (const [segmentIndex, input] of inputRefs.current.entries()) {
      if (document.activeElement === input) return { segmentIndex, input };
    }
    return null;
  }, []);

  const resolveClipboardText = useCallback((): string | null => {
    if (selectAllActive) {
      return serializeCollectPlainText(segments);
    }
    const focused = getFocusedTextInput();
    if (focused) {
      const { input } = focused;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      if (start !== end) return input.value.slice(start, end);
    }
    const segment = segments[selectionAddress.segmentIndex];
    if (segment?.type === "pill") {
      return serializeCollectPillToken(segment.entity);
    }
    return null;
  }, [getFocusedTextInput, segments, selectAllActive, selectionAddress.segmentIndex]);

  const handleCopy = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    const text = resolveClipboardText();
    if (!text) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", text);
  }, [resolveClipboardText]);

  const handleCut = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    const text = resolveClipboardText();
    if (!text) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", text);

    if (selectAllActive) {
      applyDocument([createTextSegment("")], 0);
      clearSelectAll();
      focusTextAt(0, 0);
      return;
    }

    const focused = getFocusedTextInput();
    if (focused) {
      const { segmentIndex, input } = focused;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      if (start !== end) {
        const deleted = deleteTextRangeInSegment(segments, segmentIndex, start, end);
        applyDocument(deleted.segments, deleted.cursor);
        focusAtAddress(flatToAddress(deleted.segments, deleted.cursor));
        return;
      }
    }

    const segment = segments[selectionAddress.segmentIndex];
    if (segment?.type === "pill") {
      const flat = addressToFlat(segments, { segmentIndex: selectionAddress.segmentIndex, offset: 0 });
      const deleted = deleteForwardAtCursor(segments, flat);
      if (deleted) {
        applyDocument(deleted.segments, deleted.cursor);
        const address = flatToAddress(deleted.segments, deleted.cursor);
        focusAtAddress(address);
      }
    }
  }, [
    applyDocument,
    clearSelectAll,
    focusAtAddress,
    focusTextAt,
    getFocusedTextInput,
    resolveClipboardText,
    segments,
    selectAllActive,
    selectionAddress.segmentIndex,
  ]);

  const handlePaste = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    const raw = event.clipboardData.getData("text/plain");
    if (!raw) return;
    event.preventDefault();

    const pasted = parseCollectPlainText(raw);
    const wasSelectAll = selectAllActive;
    clearSelectAll();

    if (wasSelectAll) {
      const nextCursor = collectDocumentLength(pasted);
      applyDocument(pasted, nextCursor);
      focusAtAddress(flatToAddress(pasted, nextCursor));
      return;
    }

    const focused = getFocusedTextInput();
    let address = selectionAddress;
    if (focused) {
      const { segmentIndex, input } = focused;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      if (start !== end) {
        const deleted = deleteTextRangeInSegment(segments, segmentIndex, start, end);
        address = { segmentIndex, offset: start };
        const inserted = insertSegmentsAtAddress(deleted.segments, address, pasted);
        applyDocument(inserted.segments, inserted.cursor);
        const nextAddress = flatToAddress(inserted.segments, inserted.cursor);
        focusAtAddress(nextAddress);
        return;
      }
      address = { segmentIndex, offset: start };
    }

    const inserted = insertSegmentsAtAddress(segments, address, pasted);
    applyDocument(inserted.segments, inserted.cursor);
    const nextAddress = flatToAddress(inserted.segments, inserted.cursor);
    focusAtAddress(nextAddress);
  }, [
    applyDocument,
    clearSelectAll,
    focusAtAddress,
    getFocusedTextInput,
    segments,
    selectAllActive,
    selectionAddress,
  ]);

  const handleEditorKeyDownCapture = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === "a") {
      event.preventDefault();
      setSelectAllActive(true);
      editorRef.current?.focus();
      return;
    }

    if (!selectAllActive) return;

    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      applyDocument([createTextSegment("")], 0);
      clearSelectAll();
      focusTextAt(0, 0);
      return;
    }

    if (event.key.length === 1 && !mod && !event.altKey) {
      event.preventDefault();
      const next = parseCollectPlainText(event.key);
      const nextCursor = collectDocumentLength(next);
      applyDocument(next, nextCursor);
      clearSelectAll();
      focusAtAddress(flatToAddress(next, nextCursor));
    }
  }, [applyDocument, clearSelectAll, editorRef, focusAtAddress, selectAllActive]);

  const applyAddress = useCallback((address: CollectCaretAddress) => {
    const flat = addressToFlat(segments, address);
    setSelectionAddress((prev) =>
      prev.segmentIndex === address.segmentIndex && prev.offset === address.offset ? prev : address,
    );
    if (flat !== cursor) {
      onCursorChange(flat);
    }
  }, [cursor, onCursorChange, segments]);

  useEffect(() => {
    notifyCaretContext(segments, cursor);
  }, [cursor, notifyCaretContext, segments]);

  useEffect(() => {
    if (!autoFocus) return;
    const address = flatToAddress(segments, cursor);
    setSelectionAddress(address);
    focusAtAddress(address);
  }, [autoFocus, cursor, focusAtAddress, segments]);

  useEffect(() => {
    if (focusRequestToken === lastFocusTokenRef.current) return;
    lastFocusTokenRef.current = focusRequestToken;
    const address = flatToAddress(segments, cursor);
    setSelectionAddress(address);
    focusAtAddress(address);
  }, [cursor, focusAtAddress, focusRequestToken, segments]);

  const syncMultilineTextareaHeights = useCallback(() => {
    if (!multiline) return;
    inputRefs.current.forEach((input) => {
      if (!(input instanceof HTMLTextAreaElement)) return;
      input.style.height = "0";
      input.style.height = `${input.scrollHeight}px`;
    });
  }, [multiline]);

  useLayoutEffect(() => {
    syncMultilineTextareaHeights();
  }, [segments, syncMultilineTextareaHeights]);

  const applyTextChange = useCallback((segmentIndex: number, value: string, offset: number) => {
    const nextSegments = updateTextSegment(segments, segmentIndex, value);
    onSegmentsChange(nextSegments);
    const address = { segmentIndex, offset };
    setSelectionAddress((prev) =>
      prev.segmentIndex === address.segmentIndex && prev.offset === address.offset ? prev : address,
    );
    const flat = addressToFlat(nextSegments, address);
    onCursorChange(flat);
    requestAnimationFrame(syncMultilineTextareaHeights);
  }, [onCursorChange, onSegmentsChange, segments, syncMultilineTextareaHeights]);

  const usesNativeTextArrow = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    segment: Extract<CollectSegment, { type: "text" }>,
    offset: number,
  ) => {
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return true;
    if (event.key === "ArrowLeft" && offset > 0) return true;
    if (event.key === "ArrowRight" && offset < segment.value.length) return true;
    return false;
  };

  const syncTextSelection = (segmentIndex: number, input: HTMLInputElement | HTMLTextAreaElement) => {
    const offset = input.selectionStart ?? 0;
    applyAddress({ segmentIndex, offset });
  };

  const stepFromText = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    segmentIndex: number,
    delta: -1 | 1,
  ) => {
    const input = event.currentTarget;
    const offset = input.selectionStart ?? 0;
    const address: CollectCaretAddress = { segmentIndex, offset };
    const nextAddress = stepCollectCursorAddress(segments, address, delta);
    if (nextAddress.segmentIndex === address.segmentIndex && nextAddress.offset === address.offset) {
      return;
    }
    event.preventDefault();
    applyAddress(nextAddress);
    focusAtAddress(nextAddress);
  };

  const handleTextKeyDown = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    segmentIndex: number,
  ) => {
    const input = event.currentTarget;
    const offset = input.selectionStart ?? 0;
    const segment = segments[segmentIndex];
    if (!segment || segment.type !== "text") return;

    if (multiline && event.key === "Enter" && !event.shiftKey && onSubmit) {
      event.preventDefault();
      onSubmit();
      return;
    }

    const flatAtOffset = addressToFlat(segments, { segmentIndex, offset });

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      if (usesNativeTextArrow(event, segment, offset)) return;
      const atBoundary = event.key === "ArrowLeft"
        ? offset === 0 && segmentIndex > 0
        : offset === segment.value.length && segmentIndex < segments.length - 1;
      if (atBoundary) {
        stepFromText(event, segmentIndex, event.key === "ArrowLeft" ? -1 : 1);
      }
      return;
    }

    if (event.key === "Backspace" && offset === 0) {
      const deleted = deleteBackwardAtCursor(segments, flatAtOffset);
      if (deleted) {
        event.preventDefault();
        onSegmentsChange(deleted.segments);
        onCursorChange(deleted.cursor);
        const address = flatToAddress(deleted.segments, deleted.cursor);
        setSelectionAddress(address);
        focusAtAddress(address);
      }
      return;
    }

    if (event.key === "Delete" && offset === segment.value.length) {
      const deleted = deleteForwardAtCursor(segments, flatAtOffset);
      if (deleted) {
        event.preventDefault();
        onSegmentsChange(deleted.segments);
        onCursorChange(deleted.cursor);
        const address = flatToAddress(deleted.segments, deleted.cursor);
        setSelectionAddress(address);
        focusAtAddress(address);
      }
    }
  };

  const handlePillKeyDown = (event: KeyboardEvent<HTMLSpanElement>, segmentIndex: number) => {
    const address: CollectCaretAddress = { segmentIndex, offset: 0 };

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
      const nextAddress = stepCollectCursorAddress(
        segments,
        address,
        event.key === "ArrowLeft" ? -1 : 1,
      );
      if (nextAddress.segmentIndex === address.segmentIndex && nextAddress.offset === address.offset) {
        return;
      }
      event.preventDefault();
      applyAddress(nextAddress);
      focusAtAddress(nextAddress);
      return;
    }

    if (event.key === "Enter" && onPillClick) {
      event.preventDefault();
      const segment = segments[segmentIndex];
      if (segment?.type === "pill") onPillClick(segment.entity);
      return;
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      const flat = addressToFlat(segments, address);
      const deleted = event.key === "Backspace"
        ? deleteBackwardAtCursor(segments, flat)
        : deleteForwardAtCursor(segments, flat);
      if (deleted) {
        onSegmentsChange(deleted.segments);
        onCursorChange(deleted.cursor);
        const nextAddress = flatToAddress(deleted.segments, deleted.cursor);
        setSelectionAddress(nextAddress);
        focusAtAddress(nextAddress);
      }
    }
  };

  const resolveClickAddress = (event: MouseEvent<HTMLDivElement>): CollectCaretAddress | null => {
    const target = event.target as HTMLElement | null;
    if (!target || !editorRef.current?.contains(target)) return null;

    const pillWrap = target.closest<HTMLElement>("[data-pill-index]");
    if (pillWrap) {
      const index = Number(pillWrap.dataset.pillIndex);
      if (Number.isFinite(index)) return { segmentIndex: index, offset: 0 };
    }

    const input = target.closest<HTMLInputElement | HTMLTextAreaElement>("input,textarea");
    if (input) {
      for (const [segmentIndex, node] of inputRefs.current.entries()) {
        if (node !== input) continue;
        const offset = input.selectionStart ?? input.value.length;
        return { segmentIndex, offset };
      }
    }

    return null;
  };

  const isEmpty = segments.length === 1 && segments[0]?.type === "text" && !segments[0].value;

  return (
    <div
      ref={editorRef}
      className={[
        "search-collect-inline-editor",
        multiline ? "search-collect-inline-editor--multiline" : "",
        isEmpty && !multiline ? "search-collect-inline-editor--empty" : "",
        selectAllActive ? "search-collect-inline-editor--select-all" : "",
        className ?? "",
      ].filter(Boolean).join(" ")}
      data-placeholder={placeholder}
      onKeyDownCapture={handleEditorKeyDownCapture}
      onCopyCapture={handleCopy}
      onCutCapture={handleCut}
      onPasteCapture={handlePaste}
      onMouseDown={(event) => {
        clearSelectAll();
        const clicked = resolveClickAddress(event);
        if (!clicked) return;
        const segment = segments[clicked.segmentIndex];
        if (segment?.type === "pill") {
          event.preventDefault();
          applyAddress(clicked);
          focusPillAt(clicked.segmentIndex);
        }
      }}
      onClick={(event) => {
        const clicked = resolveClickAddress(event);
        if (clicked) {
          applyAddress(clicked);
          focusAtAddress(clicked);
          return;
        }

        const lastIndex = segments.length - 1;
        const last = segments[lastIndex];
        if (last?.type === "text") {
          const address = { segmentIndex: lastIndex, offset: last.value.length };
          applyAddress(address);
          focusTextAt(lastIndex, last.value.length);
        }
      }}
    >
      {segments.map((segment, segmentIndex) => {
        if (segment.type === "pill") {
          const selected = selectAllActive || selectionAddress.segmentIndex === segmentIndex;

          return (
            <span
              key={segment.id}
              data-pill-index={segmentIndex}
              tabIndex={-1}
              className={[
                "search-collect-pill-wrap",
                selected ? "search-collect-pill-wrap--selected" : "",
                onPillClick ? "search-collect-pill-wrap--clickable" : "",
              ].filter(Boolean).join(" ")}
              onKeyDown={(event) => handlePillKeyDown(event, segmentIndex)}
              onFocus={() => applyAddress({ segmentIndex, offset: 0 })}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest(".search-collect-pill-remove")) return;
                event.stopPropagation();
                applyAddress({ segmentIndex, offset: 0 });
                onPillClick?.(segment.entity);
              }}
            >
              <SearchCollectPill
                entity={segment.entity}
                inline
                selected={selected}
                onRemove={onRemovePill}
              />
            </span>
          );
        }

        const TextTag = multiline ? "textarea" : "input";
        const textProps = multiline
          ? { rows: 1 as const }
          : { type: "text" as const };
        const isTail = segmentIndex === segments.length - 1;
        const isGap = segment.value.length === 0;

        return (
          <TextTag
            key={segment.id}
            {...textProps}
            ref={(node) => {
              if (node) inputRefs.current.set(segmentIndex, node);
              else inputRefs.current.delete(segmentIndex);
            }}
            className={[
              "search-collect-text-input",
              multiline ? "search-collect-text-input--multiline" : "",
              isGap ? "search-collect-text-input--gap" : "",
              isTail && multiline ? "search-collect-text-input--tail" : "",
              selectAllActive ? "search-collect-text-input--select-all" : "",
            ].filter(Boolean).join(" ")}
            value={segment.value}
            onChange={(event) => {
              const nextValue = event.target.value;
              const nextOffset = event.target.selectionStart ?? nextValue.length;
              applyTextChange(segmentIndex, nextValue, nextOffset);
            }}
            onClick={(event) => {
              event.stopPropagation();
              syncTextSelection(segmentIndex, event.currentTarget);
            }}
            onKeyUp={(event) => {
              syncTextSelection(segmentIndex, event.currentTarget);
            }}
            onSelect={(event) => {
              clearSelectAll();
              syncTextSelection(segmentIndex, event.currentTarget);
            }}
            onKeyDown={(event) => handleTextKeyDown(event, segmentIndex)}
            onFocus={() => {
              const input = inputRefs.current.get(segmentIndex);
              if (input) syncTextSelection(segmentIndex, input);
            }}
            placeholder={isEmpty && segmentIndex === 0 ? placeholder : undefined}
            size={multiline ? undefined : Math.max(isGap ? 2 : 1, segment.value.length || 1)}
          />
        );
      })}
    </div>
  );
}

export function readAtTriggerFromEditor(
  segments: CollectSegment[],
  cursor: number,
): ReturnType<typeof extractAtTriggerInSegment> {
  const address = flatToAddress(segments, cursor);
  const segment = segments[address.segmentIndex];
  if (!segment || segment.type !== "text") return null;
  return extractAtTriggerInSegment(segment.value, address.offset);
}

export function collectEditorLength(segments: CollectSegment[]): number {
  return collectDocumentLength(segments);
}
