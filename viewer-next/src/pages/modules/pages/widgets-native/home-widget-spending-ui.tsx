import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Braces,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
} from "lucide-react";
import { copyText } from "./home-widget-spending-shared";

export const SPEND_PAGE_SIZE = 20;

export type SpendSortDir = "asc" | "desc";

export type SpendColumn = {
  key: string;
  label: string;
  align?: "left" | "right";
  sort?: "string" | "number";
};

export function compareSpendValues(a: unknown, b: unknown, dir: SpendSortDir): number {
  const mul = dir === "asc" ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") {
    if (a === b) return 0;
    return (a < b ? -1 : 1) * mul;
  }
  return String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true, sensitivity: "base" }) * mul;
}

export function sortSpendRows<T>(
  rows: T[],
  key: string,
  dir: SpendSortDir,
  valueOf: (row: T, key: string) => unknown,
): T[] {
  return [...rows].sort((a, b) => compareSpendValues(valueOf(a, key), valueOf(b, key), dir));
}

export function spendPageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, pageSize)));
}

export function spendPageSlice<T>(rows: T[], page: number, pageSize: number): T[] {
  const size = Math.max(1, pageSize);
  const count = spendPageCount(rows.length, size);
  const p = Math.min(Math.max(1, page), count);
  return rows.slice((p - 1) * size, p * size);
}

export function useSpendTableState({
  pageSize = SPEND_PAGE_SIZE,
  key = "spend",
  dir = "desc",
  resetKey,
}: {
  pageSize?: number;
  key?: string;
  dir?: SpendSortDir;
  resetKey?: unknown;
} = {}) {
  const size = Math.max(1, pageSize);
  const [sortKey, setSortKey] = useState(key);
  const [sortDir, setSortDir] = useState<SpendSortDir>(dir);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const onSort = useCallback(
    (nextKey: string, fallbackDir: SpendSortDir = "desc") => {
      setPage(1);
      if (nextKey === sortKey) {
        setSortDir(sortDir === "desc" ? "asc" : "desc");
        return;
      }
      setSortKey(nextKey);
      setSortDir(fallbackDir);
    },
    [sortKey, sortDir],
  );

  return { pageSize: size, sortKey, sortDir, page, setPage, onSort };
}

export function CopyActions({
  markdown,
  json,
  mdLabel,
  jsonLabel,
}: {
  markdown: string;
  json: string;
  mdLabel: string;
  jsonLabel: string;
}) {
  const [copied, setCopied] = useState<"md" | "json" | null>(null);

  const onCopy = useCallback(
    (kind: "md" | "json", text: string) => {
      void copyText(text).then((ok) => {
        if (!ok) return;
        setCopied(kind);
        window.setTimeout(() => setCopied((cur) => (cur === kind ? null : cur)), 1400);
      });
    },
    [],
  );

  const btn =
    "inline-flex h-6 items-center gap-1 rounded-md border border-slate-300/55 bg-white/80 px-1.5 text-[10px] font-medium text-slate-600 transition-colors hover:border-sky-300/60 hover:bg-slate-100/80 dark:border-white/12 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:border-sky-300/35 dark:hover:bg-white/[0.07]";

  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" className={btn} title={mdLabel} aria-label={mdLabel} onClick={() => onCopy("md", markdown)}>
        {copied === "md" ? <Check className="h-3 w-3 text-emerald-500" /> : <FileText className="h-3 w-3" />}
        MD
      </button>
      <button type="button" className={btn} title={jsonLabel} aria-label={jsonLabel} onClick={() => onCopy("json", json)}>
        {copied === "json" ? <Check className="h-3 w-3 text-emerald-500" /> : <Braces className="h-3 w-3" />}
        JSON
      </button>
    </div>
  );
}

export function WeekPager({
  label,
  canPrev = true,
  canNext,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
}: {
  label: string;
  canPrev?: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
}) {
  const btn =
    "inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-300/55 bg-white/80 text-slate-600 transition-colors hover:border-sky-300/60 hover:bg-slate-100/80 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/12 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:border-sky-300/35 dark:hover:bg-white/[0.07]";
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={btn} title={prevLabel} aria-label={prevLabel} disabled={!canPrev} onClick={onPrev}>
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-[7.5rem] text-center text-[11px] tabular-nums text-neutral-500">{label}</span>
      <button type="button" className={btn} title={nextLabel} aria-label={nextLabel} disabled={!canNext} onClick={onNext}>
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function SpendTable({
  columns,
  sortKey,
  sortDir,
  onSort,
  children,
  footer,
}: {
  columns: SpendColumn[];
  sortKey?: string;
  sortDir?: SpendSortDir;
  onSort?: (key: string, dir?: SpendSortDir) => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-slate-300/50 dark:border-white/10">
      <table className="w-full table-fixed border-collapse text-[13px] leading-snug">
        <colgroup>
          <col className="w-[40%]" />
          {columns.slice(1).map((col) => (
            <col key={col.key} className="w-[20%]" />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-slate-200/80 bg-slate-50/80 text-neutral-500 dark:border-white/8 dark:bg-white/[0.04]">
            {columns.map((col) => {
              const active = Boolean(onSort) && sortKey === col.key;
              const align = col.align === "right" ? "justify-end text-right" : "justify-start text-left";
              const icon = active ? (
                sortDir === "asc" ? (
                  <ArrowUp className="h-3 w-3 shrink-0" />
                ) : (
                  <ArrowDown className="h-3 w-3 shrink-0" />
                )
              ) : (
                <ArrowUpDown className="h-3 w-3 shrink-0 opacity-40" />
              );
              return (
                <th key={col.key} className={`px-1.5 py-1 font-medium ${col.align === "right" ? "text-right" : "text-left"}`}>
                  {onSort ? (
                    <button
                      type="button"
                      className={`inline-flex w-full items-center gap-0.5 hover:text-slate-800 dark:hover:text-slate-100 ${align}`}
                      onClick={() => onSort(col.key, col.sort === "string" ? "asc" : "desc")}
                    >
                      <span className="truncate">{col.label}</span>
                      {icon}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="tabular-nums">{children}</tbody>
        {footer ? <tfoot className="tabular-nums">{footer}</tfoot> : null}
      </table>
    </div>
  );
}

export function TablePager({
  page,
  pageCount,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
}: {
  page: number;
  pageCount: number;
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <WeekPager
      label={`${page} / ${pageCount}`}
      canPrev={page > 1}
      canNext={page < pageCount}
      onPrev={onPrev}
      onNext={onNext}
      prevLabel={prevLabel}
      nextLabel={nextLabel}
    />
  );
}

export function td(align: "left" | "right" = "left"): string {
  return `px-2.5 py-1.5 ${align === "right" ? "text-right" : "text-left"} text-slate-800 dark:text-slate-200`;
}

export function fmtWhen(iso: string | undefined | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  return new Date(t).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtReset(iso: string | undefined | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  const ms = t - Date.now();
  if (ms <= 0) return new Date(t).toLocaleString();
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  if (hours < 48) return `in ${hours}h`;
  return new Date(t).toLocaleString();
}

export function modelLabel(model: string): string {
  const slash = model.lastIndexOf("/");
  return slash >= 0 ? model.slice(slash + 1) : model;
}
