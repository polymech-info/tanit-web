import { $createParagraphNode, $createTextNode, $getRoot, $getSelection, $isLineBreakNode, $isParagraphNode, $isRangeSelection, $isTextNode, type LexicalNode, type RangeSelection } from "lexical";

import type { CollectSegment } from "../search/searchCollectDocument";
import { parseCollectPlainText, serializeCollectPillToken } from "../search/searchCollectPlainText";
import { $createCollectPillNode, $isCollectPillNode } from "./CollectPillNode";

/** Build Lexical paragraph tree from the collect wire-format plain text. */
export function $initializeFromPlainText(text: string): void {
  const root = $getRoot();
  root.clear();

  const segments = parseCollectPlainText(text);
  let paragraph = $createParagraphNode();

  const flushParagraph = () => {
    if (paragraph.getChildrenSize() > 0) {
      root.append(paragraph);
      paragraph = $createParagraphNode();
    }
  };

  for (const segment of segments) {
    if (segment.type === "pill") {
      paragraph.append($createCollectPillNode(segment.entity));
      continue;
    }

    const chunks = segment.value.split("\n");
    chunks.forEach((chunk, index) => {
      if (chunk) paragraph.append($createTextNode(chunk));
      if (index < chunks.length - 1) flushParagraph();
    });
  }

  flushParagraph();
  if (root.getChildrenSize() === 0) {
    root.append($createParagraphNode());
  }
}

function $inlinePlainTextLength(node: LexicalNode): number {
  if ($isTextNode(node) || $isLineBreakNode(node)) return node.getTextContentSize();
  if ($isCollectPillNode(node)) return serializeCollectPillToken(node.getEntity()).length;
  return 0;
}

/** Collapsed caret offset in wire-format plain text, or null when not mappable. */
export function $getComposerPlainTextOffset(): number | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;

  const anchor = selection.anchor;
  const anchorNode = anchor.getNode();
  const anchorKey = anchorNode.getKey();
  const root = $getRoot();
  let offset = 0;
  let seenParagraph = false;

  for (const paragraph of root.getChildren()) {
    if (!$isParagraphNode(paragraph)) continue;
    if (seenParagraph) offset += 1;
    seenParagraph = true;

    if (anchorKey === paragraph.getKey()) {
      // Empty paragraph (or selection on element): offset 0 within the line.
      return offset;
    }

    for (const inline of paragraph.getChildren()) {
      if (inline.getKey() === anchorKey) {
        if ($isTextNode(inline)) {
          return offset + Math.min(Math.max(0, anchor.offset), inline.getTextContentSize());
        }
        // Decorator / linebreak: treat offset>0 as after the node.
        return offset + (anchor.offset > 0 ? $inlinePlainTextLength(inline) : 0);
      }
      offset += $inlinePlainTextLength(inline);
    }
  }

  return null;
}

/** Place a collapsed caret at a wire-format plain-text offset (clamped). */
export function $selectComposerPlainTextOffset(targetOffset: number): void {
  const root = $getRoot();
  const paragraphs = root.getChildren().filter($isParagraphNode);
  if (!paragraphs.length) {
    root.selectEnd();
    return;
  }

  let remaining = Math.max(0, targetOffset);

  for (let p = 0; p < paragraphs.length; p += 1) {
    const paragraph = paragraphs[p]!;
    if (p > 0) {
      if (remaining <= 0) {
        paragraph.selectStart();
        return;
      }
      remaining -= 1;
    }

    const inlines = paragraph.getChildren();
    if (!inlines.length) {
      if (remaining <= 0) {
        paragraph.selectStart();
        return;
      }
      continue;
    }

    for (const inline of inlines) {
      const len = $inlinePlainTextLength(inline);
      if (remaining <= len) {
        if ($isTextNode(inline)) {
          inline.select(remaining, remaining);
          return;
        }
        if (remaining <= 0) inline.selectStart();
        else inline.selectEnd();
        return;
      }
      remaining -= len;
    }
  }

  root.selectEnd();
}

/** Serialize the Lexical tree back to collect wire-format plain text. */
export function $serializeToPlainText(): string {
  const root = $getRoot();
  const lines: string[] = [];

  for (const child of root.getChildren()) {
    if (!$isParagraphNode(child)) continue;

    let line = "";
    for (const inline of child.getChildren()) {
      if ($isTextNode(inline)) {
        line += inline.getTextContent();
      } else if ($isLineBreakNode(inline)) {
        line += "\n";
      } else if ($isCollectPillNode(inline)) {
        line += serializeCollectPillToken(inline.getEntity());
      }
    }
    lines.push(line);
  }

  return lines.join("\n");
}

/** Serialize the current range selection to collect wire-format plain text. */
export function $serializeSelectionToPlainText(): string {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return "";

  if (selection.isCollapsed()) {
    const node = selection.anchor.getNode();
    if ($isCollectPillNode(node)) return serializeCollectPillToken(node.getEntity());
    return "";
  }

  const full = $serializeToPlainText();
  const partial = $serializeRangeSelection(selection);
  if (full && partial === full) return full;
  return partial;
}

function $serializeRangeSelection(selection: RangeSelection): string {
  const isBackward = selection.isBackward();
  const start = isBackward ? selection.focus : selection.anchor;
  const end = isBackward ? selection.anchor : selection.focus;
  const nodes = selection.getNodes();
  if (!nodes.length) return "";

  let lastParagraph: LexicalNode | null = null;
  const parts: string[] = [];

  for (const node of nodes) {
    const parent = node.getParent();
    if ($isParagraphNode(parent) && lastParagraph && parent !== lastParagraph) {
      parts.push("\n");
    }
    if ($isParagraphNode(parent)) lastParagraph = parent;

    if ($isTextNode(node)) {
      let text = node.getTextContent();
      if (node.getKey() === start.getNode().getKey() && node.getKey() === end.getNode().getKey()) {
        text = text.slice(start.offset, end.offset);
      } else if (node.getKey() === start.getNode().getKey()) {
        text = text.slice(start.offset);
      } else if (node.getKey() === end.getNode().getKey()) {
        text = text.slice(0, end.offset);
      }
      parts.push(text);
    } else if ($isCollectPillNode(node)) {
      parts.push(serializeCollectPillToken(node.getEntity()));
    } else if ($isLineBreakNode(node)) {
      parts.push("\n");
    }
  }

  return parts.join("");
}

/** Replace the whole editor from wire-format plain text (select-all + paste). */
export function $replaceEditorWithPlainText(text: string): void {
  $initializeFromPlainText(text);
}

/** Insert wire-format plain text at the current range selection. */
export function $insertPlainTextAtSelection(raw: string): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;

  const segments = parseCollectPlainText(raw);
  const nodes: LexicalNode[] = [];
  for (const segment of segments) {
    if (segment.type === "pill") {
      nodes.push($createCollectPillNode(segment.entity));
    } else if (segment.value) {
      nodes.push($createTextNode(segment.value));
    }
  }

  if (nodes.length === 0) return;
  selection.insertNodes(nodes);
}

/** True when the current selection spans the entire composer document. */
export function $selectionCoversWholeComposer(): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || selection.isCollapsed()) return false;
  const full = $serializeToPlainText();
  if (!full) return false;
  return $serializeSelectionToPlainText() === full;
}

/** Segment snapshot for callers that still use the collect document model. */
export function plainTextToSegments(text: string): CollectSegment[] {
  return parseCollectPlainText(text);
}
