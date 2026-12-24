import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { postViewerWebHostLog } from "@/bridge/hostBridge";
import { fetchHostedArrayBuffer } from "@/bridge/hostedFileFetch";
import {
  useViewerToolbarActions,
  viewerToolbarToggleButtonClass,
} from "@/shell/ViewerToolbarContext";
import type { SheetGrid } from "@/viewers/documents/sheetGrid";
import {
  selectionFromGrid,
  usePublishSheetSelection,
  type SheetSelection,
} from "@/viewers/documents/sheetSelection";

const UniverSheetPane = lazy(() =>
  import(/* webpackChunkName: "sheet-rich" */ "@/viewers/documents/UniverSheetPane").then((m) => ({
    default: m.UniverSheetPane,
  })),
);

const MAX_ROWS = 500;
const MAX_COLS = 64;

function cellText(cell: XLSX.CellObject | undefined): string {
  if (!cellHasDisplayValue(cell)) return "";
  if (typeof cell?.w === "string" && cell.w.length > 0) return cell.w;
  if (cell?.v instanceof Date) return cell.v.toISOString().slice(0, 10);
  return String(cell?.v ?? "");
}

function sheetGrid(worksheet: XLSX.WorkSheet, name: string, id: string): { grid: SheetGrid; truncated: boolean } {
  let truncated = false;
  if (worksheet["!ref"]) {
    const range = XLSX.utils.decode_range(worksheet["!ref"]);
    if (range.e.r - range.s.r + 1 > MAX_ROWS) {
      truncated = true;
      range.e.r = range.s.r + MAX_ROWS - 1;
    }
    if (range.e.c - range.s.c + 1 > MAX_COLS) {
      truncated = true;
      range.e.c = range.s.c + MAX_COLS - 1;
    }
    worksheet["!ref"] = XLSX.utils.encode_range(range);
  }
  trimTrailingBlankRows(worksheet);
  const rows: string[][] = [];
  if (worksheet["!ref"]) {
    const range = XLSX.utils.decode_range(worksheet["!ref"]);
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      const row: string[] = [];
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        row.push(cellText(worksheet[XLSX.utils.encode_cell({ r, c })]));
      }
      rows.push(row);
    }
  }
  return { grid: { id, name, rows }, truncated };
}

function cellHasDisplayValue(cell: XLSX.CellObject | undefined): boolean {
  if (!cell) return false;
  if (cell.v === undefined || cell.v === null) return false;
  if (typeof cell.v === "string") return cell.v.trim().length > 0;
  if (typeof cell.v === "number" || typeof cell.v === "boolean") return true;
  if (cell.v instanceof Date) return true;
  return String(cell.v).trim().length > 0;
}

/** Shrink `!ref` so trailing all-blank rows (common Excel sheet padding) are not rendered. */
function trimTrailingBlankRows(ws: XLSX.WorkSheet): void {
  if (!ws["!ref"]) return;
  const range = XLSX.utils.decode_range(ws["!ref"]);
  let last = range.s.r - 1;
  for (let r = range.s.r; r <= range.e.r; r++) {
    let any = false;
    for (let c = range.s.c; c <= range.e.c; c++) {
      if (cellHasDisplayValue(ws[XLSX.utils.encode_cell({ r, c })])) {
        any = true;
        break;
      }
    }
    if (any) last = r;
  }
  if (last < range.s.r) last = range.s.r;
  if (last >= range.e.r) return;
  range.e.r = last;
  ws["!ref"] = XLSX.utils.encode_range(range);
}

export function SpreadsheetViewerPane({ status }: { status: ViewerWebStatus }) {
  const f = status.features ?? {};
  const err = typeof f.hostedFileError === "string" ? f.hostedFileError : "";
  const url = typeof f.hostedFileUrl === "string" ? f.hostedFileUrl : "";
  const fileName = typeof f.hostedFileName === "string" ? f.hostedFileName : "Spreadsheet";
  const showAppToolbar = f.showToolbar !== false;

  const path = status.selection?.[0] ?? "";
  const [html, setHtml] = useState("");
  const [grids, setGrids] = useState<SheetGrid[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [parseErr, setParseErr] = useState<string | null>(null);
  const [rich, setRich] = useState(false);
  const [selection, setSelection] = useState<SheetSelection | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<{ row: number; col: number } | null>(null);

  usePublishSheetSelection(path, selection);

  useEffect(() => {
    if (!url) {
      setLoading(false);
      setParseErr(null);
      setHtml("");
      setGrids([]);
      setSelection(null);
      return;
    }
    const ac = new AbortController();
    let active = true;
    (async () => {
      setLoading(true);
      setParseErr(null);
      setHtml("");
      setGrids([]);
      setSelection(null);
      const started = performance.now();
      try {
        // Static import: Webpack `import('xlsx')` emitted async chunks (e.g. 959.viewer.bundle.js) that
        // the Win32 embed cannot load (no sibling script URL on the viewer vhost).
        const buf = await fetchHostedArrayBuffer(url, ac.signal);
        const fetched = performance.now();
        const workbook = XLSX.read(buf, { type: "array", cellDates: true, sheetRows: MAX_ROWS });
        const parsed = performance.now();
        if (workbook.SheetNames.length === 0) throw new Error("Workbook has no sheets");
        const built = workbook.SheetNames.map((name, index) => sheetGrid(workbook.Sheets[name], name, `sheet-${index}`));
        const tableHtml = XLSX.utils.sheet_to_html(workbook.Sheets[workbook.SheetNames[0]]);
        const rendered = performance.now();
        const rowCount = built[0]?.grid.rows.length ?? 0;
        const colCount = built[0]?.grid.rows.reduce((max, row) => Math.max(max, row.length), 0) ?? 0;
        postViewerWebHostLog(
          "warn",
          `[sheet] ${fileName} bytes=${buf.byteLength} sheets=${workbook.SheetNames.length} range=${rowCount}x${colCount} fetchMs=${Math.round(fetched - started)} readMs=${Math.round(parsed - fetched)} htmlMs=${Math.round(rendered - parsed)} htmlChars=${tableHtml.length}`,
        );
        if (active) {
          setHtml(tableHtml);
          setGrids(built.map((item) => item.grid));
          setTruncated(built.some((item) => item.truncated));
          setLoading(false);
        }
      } catch (e: unknown) {
        if (ac.signal.aborted) return;
        const msg = e instanceof Error ? e.message : "Failed to parse spreadsheet";
        postViewerWebHostLog("error", `[sheet] ${fileName} failed after ${Math.round(performance.now() - started)}ms ${msg}`);
        if (active) {
          setParseErr(msg);
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
      ac.abort();
    };
  }, [url]);

  useEffect(() => {
    setRich(false);
    setSelection(null);
    anchorRef.current = null;
  }, [url]);

  const richButton = useMemo(
    () => (
      <button
        type="button"
        className={`${viewerToolbarToggleButtonClass(rich)} px-2`}
        aria-pressed={rich}
        title={rich ? "Show the plain table" : "Show the rich sheet"}
        onClick={() => {
          setRich((current) => !current);
          setSelection(null);
          anchorRef.current = null;
        }}
      >
        Rich
      </button>
    ),
    [rich],
  );
  useViewerToolbarActions(showAppToolbar && url ? richButton : null);

  function paintTableSelection(next: SheetSelection | null) {
    const root = tableRef.current;
    root?.querySelectorAll(".pm-xlsx-sel").forEach((cell) => cell.classList.remove("pm-xlsx-sel"));
    if (!root || !next) return;
    const table = root.querySelector("table");
    if (!table) return;
    for (let r = next.startRow - 1; r <= next.endRow - 1; r += 1) {
      const row = table.rows[r];
      if (!row) continue;
      for (let c = next.startCol - 1; c <= next.endCol - 1; c += 1) {
        row.cells[c]?.classList.add("pm-xlsx-sel");
      }
    }
  }

  function onTableClick(event: React.MouseEvent<HTMLDivElement>) {
    const grid = grids[0];
    const cell = (event.target as HTMLElement).closest("td,th");
    const rowEl = cell?.parentElement;
    const table = rowEl?.closest("table");
    if (!grid || !cell || !rowEl || !table || !tableRef.current?.contains(cell)) return;
    const row = Array.from(table.rows).indexOf(rowEl as HTMLTableRowElement);
    const col = Array.from(rowEl.children).indexOf(cell);
    if (row < 0 || col < 0) return;
    const anchor = event.shiftKey && anchorRef.current ? anchorRef.current : { row, col };
    if (!event.shiftKey) anchorRef.current = { row, col };
    const next = selectionFromGrid(grid.name, grid.rows, anchor.row, anchor.col, row, col);
    setSelection(next);
    paintTableSelection(next);
  }

  if (err) {
    const fsz = typeof f.hostedFileSizeBytes === "number" ? f.hostedFileSizeBytes : 0;
    const maxB = typeof f.hostedFileMaxBytes === "number" ? f.hostedFileMaxBytes : 0;
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center text-center text-slate-600 dark:text-slate-400">
        <p className="mb-2 text-sm">{err}</p>
        {fsz > 0 && maxB > 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-500">
            ({(fsz / (1024 * 1024)).toFixed(2)} MB / max {(maxB / (1024 * 1024)).toFixed(0)} MB)
          </p>
        ) : null}
      </div>
    );
  }

  if (!url) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No spreadsheet loaded.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-transparent">
      {!showAppToolbar ? (
        <div
          className="flex shrink-0 items-center justify-between border-b px-2 py-1"
          style={{ borderColor: "var(--border)" }}
        >
          <span className="max-w-[90%] truncate text-sm font-medium text-slate-800 dark:text-slate-100">
            {fileName}
          </span>
        </div>
      ) : null}
      <div className="pm-scroll min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm">Parsing spreadsheet…</span>
          </div>
        ) : parseErr ? (
          <div className="flex h-full items-center justify-center px-3 text-sm text-red-600 dark:text-red-400">
            {parseErr}
          </div>
        ) : rich ? (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-sm">Loading rich sheet…</span>
              </div>
            }
          >
            <UniverSheetPane grids={grids} onSelect={setSelection} />
          </Suspense>
        ) : (
          <div ref={tableRef} className="pm-xlsx h-full overflow-auto" onClick={onTableClick} dangerouslySetInnerHTML={{ __html: html }} />
        )}
      </div>
      {truncated ? (
        <div className="shrink-0 px-3 py-1 text-center text-xs text-amber-700 dark:text-amber-300/90">
          Preview limited to the first {MAX_ROWS} rows and {MAX_COLS} columns.
        </div>
      ) : null}
      <div
        className="flex h-6 shrink-0 items-center gap-3 border-t bg-slate-50 px-2 text-[11px] text-slate-600 dark:bg-[#252526] dark:text-slate-300"
        style={{ borderColor: "var(--border)" }}
      >
        {selection ? (
          <>
            <span className="shrink-0 tabular-nums">{selection.sheet} · {selection.ref}</span>
            <span className="shrink-0 tabular-nums">{selection.cells} sel</span>
            <span className="min-w-0 truncate" title={selection.text}>
              {selection.text.replace(/\s+/g, " ")}
            </span>
          </>
        ) : (
          <span>No selection</span>
        )}
      </div>
    </div>
  );
}
