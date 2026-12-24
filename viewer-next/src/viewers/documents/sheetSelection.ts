import { useEffect } from "react";
import { postToHost } from "@/bridge/hostBridge";

export type SheetSelection = {
  sheet: string;
  ref: string;
  text: string;
  cells: number;
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
};

export function columnName(index: number): string {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name || "A";
}

export function rangeRef(r1: number, c1: number, r2: number, c2: number): string {
  const start = `${columnName(c1)}${r1 + 1}`;
  if (r1 === r2 && c1 === c2) return start;
  return `${start}:${columnName(c2)}${r2 + 1}`;
}

export function selectionFromGrid(
  sheet: string,
  rows: string[][],
  r1: number,
  c1: number,
  r2: number,
  c2: number,
): SheetSelection {
  const top = Math.max(0, Math.min(r1, r2));
  const bottom = Math.min(Math.max(rows.length - 1, 0), Math.max(r1, r2));
  const left = Math.max(0, Math.min(c1, c2));
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const right = Math.min(Math.max(width - 1, 0), Math.max(c1, c2));
  const lines: string[] = [];
  for (let r = top; r <= bottom; r += 1) {
    const line: string[] = [];
    for (let c = left; c <= right; c += 1) line.push(rows[r]?.[c] ?? "");
    lines.push(line.join("\t"));
  }
  const cells = (bottom - top + 1) * (right - left + 1);
  return {
    sheet,
    ref: rangeRef(top, left, bottom, right),
    text: lines.join("\n"),
    cells,
    startRow: top + 1,
    startCol: left + 1,
    endRow: bottom + 1,
    endCol: right + 1,
  };
}

export function usePublishSheetSelection(path: string, selection: SheetSelection | null) {
  const text = selection?.text ?? "";
  const published = text.length > 800 ? text.slice(0, 800) : text;
  useEffect(() => {
    postToHost({
      t: "vw_editor_caret",
      path,
      line: selection?.startRow ?? 0,
      column: selection?.startCol ?? 0,
      startLine: selection?.startRow ?? 0,
      startColumn: selection?.startCol ?? 0,
      endLine: selection?.endRow ?? 0,
      endColumn: selection?.endCol ?? 0,
      selectedText: published,
    });
    return () => {
      postToHost({
        t: "vw_editor_caret",
        path,
        line: 0,
        column: 0,
        startLine: 0,
        startColumn: 0,
        endLine: 0,
        endColumn: 0,
        selectedText: "",
      });
    };
  }, [path, published, selection?.startRow, selection?.startCol, selection?.endRow, selection?.endCol]);
}
