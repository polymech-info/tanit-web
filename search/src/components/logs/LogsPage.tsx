import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type UIEvent } from "react";
import { AlertCircle, Check, ChevronRight, Copy, FileText, Search, X } from "lucide-react";

import { JSONTreeWalker, serializeForClipboard } from "@/components/json/JSONTreeWalker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type XbloxLogEvent = Record<string, unknown>;

export type XbloxLogRow = {
  id: string;
  level: string;
  source: string;
  path: string;
  message: string;
  time: number | null;
  raw: XbloxLogEvent;
};

export type LogsPageProps = {
  events?: unknown[];
  title?: string;
  sourceFilter?: string;
  emptyMessage?: string;
  onToggleCollapse?: () => void;
  onClearLog?: () => void;
};

const LEVEL_COLORS: Record<string, string> = {
  FATAL: "text-red-600",
  ERROR: "text-red-500",
  WARN: "text-yellow-500",
  INFO: "text-blue-400",
  DEBUG: "text-purple-400",
  TRACE: "text-muted-foreground",
  SKIPPED: "text-slate-400",
};

const LEVEL_HEX: Record<string, string> = {
  FATAL: "#dc2626",
  ERROR: "#ef4444",
  WARN: "#f59e0b",
  INFO: "#38bdf8",
  DEBUG: "#a78bfa",
  TRACE: "#94a3b8",
  SKIPPED: "#94a3b8",
};

const LEVEL_BG: Record<string, string> = {
  FATAL: "bg-red-600/15 border-red-600/30",
  ERROR: "bg-red-500/10 border-red-500/20",
  WARN: "bg-yellow-500/10 border-yellow-500/20",
  INFO: "bg-blue-500/10 border-blue-500/20",
  DEBUG: "bg-purple-400/10 border-purple-400/20",
  TRACE: "bg-muted/20 border-muted/30",
  SKIPPED: "bg-muted/20 border-muted/30",
};

const LEVEL_ACCENT: Record<string, string> = {
  FATAL: "border-red-600/30 text-red-600 hover:bg-red-600/10",
  ERROR: "border-red-500/30 text-red-500 hover:bg-red-500/10",
  WARN: "border-yellow-500/35 text-yellow-600 hover:bg-yellow-500/10",
  INFO: "border-blue-500/25 text-blue-500 hover:bg-blue-500/10",
  DEBUG: "border-purple-400/25 text-purple-500 hover:bg-purple-400/10",
  TRACE: "border-slate-400/20 text-muted-foreground hover:bg-muted/50",
};

const LEVEL_TABS = ["ALL", "ERROR", "WARN", "INFO", "DEBUG", "TRACE"];
const LOG_ROW_HEIGHT = 24;
const LOG_ROW_OVERSCAN = 40;
const LOG_MAX_RENDERED_ROWS = 300;
const LOG_FOLLOW_THRESHOLD_PX = 36;

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function normalizeLevel(level: string): string {
  const normalized = level.trim().toUpperCase();
  if (normalized === "WARNING") return "WARN";
  if (normalized === "ERR" || normalized === "CRITICAL") return "ERROR";
  if (normalized === "OK" || normalized === "RUNNING") return "DEBUG";
  if (normalized === "SKIPPED") return "SKIPPED";
  if (["TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"].includes(normalized)) return normalized;
  return "INFO";
}

function readTime(record: Record<string, unknown>): number | null {
  const raw = record.time ?? record.timestamp ?? record.ts;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function messageFromEvent(record: Record<string, unknown>, data: Record<string, unknown>): string {
  const direct = stringField(data, "message") || stringField(record, "message");
  if (direct) return direct;

  const stdout = Array.isArray(record.stdout) ? record.stdout.filter((line): line is string => typeof line === "string") : [];
  const stderr = Array.isArray(record.stderr) ? record.stderr.filter((line): line is string => typeof line === "string") : [];
  const output = [...stdout, ...stderr].join("\n").trim();
  if (output) return output;

  const result = data.result ?? data.value;
  if (result !== undefined) {
    try {
      return typeof result === "string" ? result : JSON.stringify(result);
    } catch {
      return String(result);
    }
  }

  return stringField(record, "status") || "event";
}

function formatTime(ts: number | null): string {
  if (!ts) return "--:--:--.---";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

function preview(message: string, max = 120): string {
  const compact = message.replace(/\n/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}...` : compact;
}

function sourceLabel(source: string): string {
  if (source === "log") return "Log block";
  if (source === "command") return "Command";
  return source || "Event";
}

function logRowsToText(rows: XbloxLogRow[]): string {
  return rows.map((row) => {
    const prefix = [formatTime(row.time), sourceLabel(row.source), row.level, row.path].filter(Boolean).join("\t");
    return `${prefix}\t${row.message}`;
  }).join("\n");
}

function writeClipboardText(text: string) {
  return navigator.clipboard.writeText(text).catch(() => {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  });
}

export function normalizeXbloxLogRow(event: unknown, index: number): XbloxLogRow {
  const raw = objectRecord(event);
  const data = objectRecord(raw.data);
  const kind = stringField(raw, "kind") || stringField(raw, "type") || "event";
  const status = stringField(raw, "status");
  const dataLevel = stringField(data, "level");
  const level = normalizeLevel(dataLevel || (status === "error" ? "error" : status === "skipped" ? "skipped" : kind === "log" ? "info" : "debug"));
  const path = stringField(raw, "path");
  return {
    id: `${path || "event"}:${kind}:${index}`,
    level,
    source: kind,
    path,
    message: messageFromEvent(raw, data),
    time: readTime(raw),
    raw: raw as XbloxLogEvent,
  };
}

function CopyButton({ getText }: { getText: () => string }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();
    const text = getText();
    void writeClipboardText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  }, [getText]);

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy event JSON"
      className="flex-shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
    >
      {copied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
    </button>
  );
}

function CopyAllButton({ getText, disabled = false }: { getText: () => string; disabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    const text = getText();
    if (!text) return;
    void writeClipboardText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  }, [getText]);

  return (
    <button
      type="button"
      className="xblox-run-log-clear-btn xblox-run-log-copy-btn"
      onClick={copy}
      disabled={disabled}
      title="Copy visible log"
      aria-label="Copy visible log"
    >
      {copied ? <Check className="h-3 w-3" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
    </button>
  );
}

export default function LogsPage({
  events = [],
  title = "XBlox Run Log",
  sourceFilter,
  emptyMessage = "Run an XBlox document with a Log block to see entries here.",
  onToggleCollapse,
  onClearLog,
}: LogsPageProps) {
  const [levelFilter, setLevelFilter] = useState("ALL");
  const [activeSource, setActiveSource] = useState(sourceFilter ?? "ALL");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [followTail, setFollowTail] = useState(true);
  const [viewport, setViewport] = useState({ scrollTop: 0, height: 0 });
  const listRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => events.map(normalizeXbloxLogRow), [events]);
  const sources = useMemo(() => {
    const values = Array.from(new Set(rows.map((row) => row.source).filter(Boolean)));
    return values.sort((a, b) => sourceLabel(a).localeCompare(sourceLabel(b)));
  }, [rows]);
  const counts = useMemo(() => {
    const next: Record<string, number> = { ALL: rows.length };
    for (const row of rows) next[row.level] = (next[row.level] || 0) + 1;
    return next;
  }, [rows]);

  const filtered = useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      if (levelFilter !== "ALL" && row.level !== levelFilter) return false;
      if (activeSource !== "ALL" && row.source !== activeSource) return false;
      if (!terms.length) return true;
      const haystack = `${row.level} ${row.source} ${row.path} ${row.message} ${serializeForClipboard(row.raw)}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [activeSource, levelFilter, rows, search]);
  const filteredLogText = useMemo(() => logRowsToText(filtered), [filtered]);

  const selectedRow = selectedId ? rows.find((row) => row.id === selectedId) ?? null : null;
  const tailRowId = filtered[filtered.length - 1]?.id ?? "";
  const virtualRows = useMemo(() => {
    if (!filtered.length) return { rows: [] as Array<{ row: XbloxLogRow; index: number }>, top: 0, bottom: 0 };
    const visibleCount = Math.ceil((viewport.height || 1) / LOG_ROW_HEIGHT);
    const renderCount = Math.min(LOG_MAX_RENDERED_ROWS, Math.max(visibleCount + LOG_ROW_OVERSCAN * 2, visibleCount));
    const firstVisible = Math.floor(viewport.scrollTop / LOG_ROW_HEIGHT);
    const maxStart = Math.max(0, filtered.length - renderCount);
    const start = Math.max(0, Math.min(firstVisible - LOG_ROW_OVERSCAN, maxStart));
    const end = Math.min(filtered.length, start + renderCount);
    return {
      rows: filtered.slice(start, end).map((row, offset) => ({ row, index: start + offset })),
      top: start * LOG_ROW_HEIGHT,
      bottom: Math.max(0, (filtered.length - end) * LOG_ROW_HEIGHT),
    };
  }, [filtered, viewport.height, viewport.scrollTop]);

  const updateViewportFromElement = useCallback((el: HTMLDivElement) => {
    const next = { scrollTop: el.scrollTop, height: el.clientHeight };
    setViewport((current) => (
      current.scrollTop === next.scrollTop && current.height === next.height ? current : next
    ));
    setFollowTail(el.scrollHeight - el.scrollTop - el.clientHeight <= LOG_FOLLOW_THRESHOLD_PX);
  }, []);

  const onListScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    updateViewportFromElement(event.currentTarget);
  }, [updateViewportFromElement]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || selectedRow) return;
    updateViewportFromElement(el);
    const observer = new ResizeObserver(() => updateViewportFromElement(el));
    observer.observe(el);
    return () => observer.disconnect();
  }, [selectedRow, updateViewportFromElement]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || selectedRow || !followTail) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
      updateViewportFromElement(el);
    });
  }, [filtered.length, followTail, selectedRow, tailRowId, updateViewportFromElement]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || selectedRow || followTail) return;
    const rowTop = highlightedIdx * LOG_ROW_HEIGHT;
    const rowBottom = rowTop + LOG_ROW_HEIGHT;
    if (rowTop < el.scrollTop) {
      el.scrollTop = rowTop;
      updateViewportFromElement(el);
    } else if (rowBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = rowBottom - el.clientHeight;
      updateViewportFromElement(el);
    }
  }, [followTail, highlightedIdx, selectedRow, updateViewportFromElement]);

  const closeDetail = useCallback(() => {
    setSelectedId(null);
    requestAnimationFrame(() => listRef.current?.focus());
  }, []);

  const onListKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement || selectedId !== null) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIdx((idx) => Math.min(idx + 1, Math.max(0, filtered.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIdx((idx) => Math.max(idx - 1, 0));
    } else if (event.key === "Enter" || event.key === "ArrowRight") {
      event.preventDefault();
      const row = filtered[highlightedIdx];
      if (row) setSelectedId(row.id);
    }
  }, [filtered, highlightedIdx, selectedId]);

  if (selectedRow) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className="flex shrink-0 items-center gap-1.5 border-b bg-muted/20 px-2 py-1.5">
          <Button variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-xs" onClick={closeDetail}>
            Back
          </Button>
          <span className={cn("rounded border px-1.5 py-0.5 text-[10px] font-semibold", LEVEL_BG[selectedRow.level], LEVEL_COLORS[selectedRow.level])}>
            {selectedRow.level}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">{sourceLabel(selectedRow.source)}</span>
          <span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground">{preview(selectedRow.message, 80)}</span>
          <CopyButton getText={() => serializeForClipboard(selectedRow.raw)} />
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <JSONTreeWalker data={selectedRow.raw} rootLabel="event" compact onExit={closeDetail} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {title ? <span className="mr-1 text-xs font-semibold text-foreground/80">{title}</span> : null}
        <div className="flex gap-0.5 overflow-x-auto">
          {LEVEL_TABS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => {
                setLevelFilter(level);
                setHighlightedIdx(0);
              }}
              className={cn(
                "whitespace-nowrap rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none transition-colors",
                levelFilter === level
                  ? level === "ALL"
                    ? "border-sky-400/40 bg-sky-500/10 font-semibold text-sky-600"
                    : `${LEVEL_BG[level]} ${LEVEL_COLORS[level]} font-semibold`
                  : level === "ALL"
                    ? "border-slate-300/30 text-muted-foreground hover:bg-muted/50"
                    : LEVEL_ACCENT[level],
              )}
            >
              {level === "ALL" ? "All" : level.charAt(0) + level.slice(1).toLowerCase()}
              <span className="ml-0.5 opacity-60">{counts[level] || ""}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-36 flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search XBlox events..."
            className="h-7 pl-6 pr-6 font-mono text-[10px]"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setHighlightedIdx(0);
            }}
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>
        {sources.length > 1 ? (
          <select
            className="h-7 rounded-md border border-input bg-background px-2 text-[10px]"
            value={activeSource}
            onChange={(event) => {
              setActiveSource(event.target.value);
              setHighlightedIdx(0);
            }}
          >
            <option value="ALL">All sources</option>
            {sources.map((source) => (
              <option key={source} value={source}>
                {sourceLabel(source)}
              </option>
            ))}
          </select>
        ) : null}
        {rows.length > 0 ? <CopyAllButton getText={() => filteredLogText} disabled={!filtered.length} /> : null}
        {onClearLog && rows.length > 0 ? (
          <button
            type="button"
            className="xblox-run-log-clear-btn"
            onClick={onClearLog}
            title="Clear run log"
          >
            Clear
          </button>
        ) : null}
        {onToggleCollapse ? (
          <button
            type="button"
            className="xblox-panel-collapse-btn xblox-panel-collapse-btn--inline"
            onClick={onToggleCollapse}
            title="Collapse log panel"
            aria-label="Collapse log panel"
            aria-expanded={true}
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : null}
      </div>

      <div
        ref={listRef}
        tabIndex={0}
        className={cn(
          "min-h-0 flex-1 rounded-lg border bg-card font-mono text-[11px] outline-none focus:ring-1 focus:ring-primary/20 focus:ring-inset",
          rows.length && filtered.length ? "overflow-y-auto" : "overflow-hidden",
        )}
        onKeyDown={onListKeyDown}
        onScroll={onListScroll}
      >
        {!rows.length ? (
          <div className="flex h-full min-h-0 flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-muted-foreground">
            <AlertCircle className="h-5 w-5 stroke-1" />
            {emptyMessage}
          </div>
        ) : !filtered.length ? (
          <div className="flex h-full min-h-0 flex-col items-center justify-center gap-1 px-4 text-center text-xs text-muted-foreground">
            <FileText className="h-5 w-5 stroke-1" />
            No events match the current filters.
          </div>
        ) : (
          <div className="p-1">
            {virtualRows.top > 0 ? <div aria-hidden="true" style={{ height: virtualRows.top }} /> : null}
            {virtualRows.rows.map(({ row, index: idx }) => (
              <div
                key={row.id}
                data-row-idx={idx}
                onClick={() => {
                  setHighlightedIdx(idx);
                  setSelectedId(row.id);
                }}
                className="xblox-tree-row group cursor-pointer"
                aria-selected={highlightedIdx === idx}
                style={{ "--rkc": LEVEL_HEX[row.level] ?? LEVEL_HEX.INFO } as CSSProperties}
              >
                <span className="w-20 flex-shrink-0 text-right text-[10px] tabular-nums text-muted-foreground/60 leading-none">{formatTime(row.time)}</span>
                <span className="xblox-tree-row-kind" title={`${row.level} ${sourceLabel(row.source)}`}>
                  {sourceLabel(row.source)}
                </span>
                <span className={cn("w-10 flex-shrink-0 text-[10px] font-semibold uppercase", LEVEL_COLORS[row.level] ?? LEVEL_COLORS.INFO)}>
                  {row.level.slice(0, 3)}
                </span>
                <span className="xblox-tree-row-label min-w-0 truncate">{preview(row.message)}</span>
                {row.path ? <span className="hidden max-w-24 flex-shrink-0 truncate text-[10px] text-muted-foreground/70 sm:inline">{row.path}</span> : null}
                <CopyButton getText={() => serializeForClipboard(row.raw)} />
                <ChevronRight className="h-3 w-3 flex-shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-50" />
              </div>
            ))}
            {virtualRows.bottom > 0 ? <div aria-hidden="true" style={{ height: virtualRows.bottom }} /> : null}
          </div>
        )}
      </div>
    </div>
  );
}
