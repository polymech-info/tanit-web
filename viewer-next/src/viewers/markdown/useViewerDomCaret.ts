import { useEffect, useRef, type RefObject } from "react";
import { postToHost } from "@/bridge/hostBridge";

export const EMPTY_VIEWER_CARET = {
  line: 0,
  column: 0,
  startLine: 0,
  startColumn: 0,
  endLine: 0,
  endColumn: 0,
  selectedText: "",
} as const;

function sourceLineFromNode(node: Node | null, root: HTMLElement): number {
  let el: Element | null = node instanceof Element ? node : node?.parentElement ?? null;
  while (el && (el === root || root.contains(el))) {
    if (el instanceof HTMLElement) {
      const start = Number(el.dataset.pmSourceStart);
      if (Number.isFinite(start) && start >= 1) return start;
    }
    if (el === root) break;
    el = el.parentElement;
  }
  return 0;
}

function linesFromSourceSnippet(source: string | undefined, snippet: string): { start: number; end: number } | null {
  if (!source || !snippet) return null;
  const idx = source.indexOf(snippet);
  if (idx >= 0) {
    const start = source.slice(0, idx).split("\n").length;
    return { start, end: start + snippet.split("\n").length - 1 };
  }
  const firstLine = snippet.split("\n")[0]?.trim() ?? "";
  if (firstLine.length < 8) return null;
  const lineIdx = source.split("\n").findIndex((line) => line.includes(firstLine));
  return lineIdx >= 0 ? { start: lineIdx + 1, end: lineIdx + 1 } : null;
}

export function readDomCaret(root: HTMLElement | null, path: string, sourceText?: string) {
  const sel = typeof window !== "undefined" ? window.getSelection() : null;
  if (!root || !path || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
    return { path, ...EMPTY_VIEWER_CARET };
  }
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) {
    return { path, ...EMPTY_VIEWER_CARET };
  }
  const selectedText = sel.toString();
  if (!selectedText) return { path, ...EMPTY_VIEWER_CARET };
  const startFromAttr = sourceLineFromNode(range.startContainer, root);
  const endFromAttr = sourceLineFromNode(range.endContainer, root);
  const fromSource = linesFromSourceSnippet(sourceText, selectedText);
  const startLine = startFromAttr || fromSource?.start || 0;
  const endLine = endFromAttr || fromSource?.end || startLine;
  const line = startLine || 1;
  return {
    path,
    line,
    column: 1,
    startLine: startLine || line,
    startColumn: 1,
    endLine: endLine || line,
    endColumn: 1,
    selectedText: selectedText.length > 800 ? selectedText.slice(0, 800) : selectedText,
  };
}

/** Post `vw_editor_caret` from a DOM selection inside `rootRef` (markdown preview or MDX). */
export function useViewerDomCaret(
  rootRef: RefObject<HTMLElement | null>,
  path: string,
  sourceText?: string,
  enabled = true,
) {
  const sourceRef = useRef(sourceText);
  sourceRef.current = sourceText;

  useEffect(() => {
    if (!enabled) {
      postToHost({ t: "vw_editor_caret", path, ...EMPTY_VIEWER_CARET });
      return;
    }
    const postCaret = () => {
      postToHost({
        t: "vw_editor_caret",
        ...readDomCaret(rootRef.current, path, sourceRef.current),
      });
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(postCaret, 80);
    };
    document.addEventListener("selectionchange", schedule);
    postCaret();
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("selectionchange", schedule);
      postToHost({ t: "vw_editor_caret", path, ...EMPTY_VIEWER_CARET });
    };
  }, [enabled, path, rootRef]);
}
