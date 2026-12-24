import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useT } from "@shared/i18n/I18nContext";

export type AppLogRow = {
  id: string;
  seq: number;
  level: string;
  source: string;
  message: string;
  time: string;
  raw: string;
};

const LEVEL_TABS = ["ALL", "ERROR", "WARN", "INFO", "DEBUG", "TRACE"] as const;
const LOG_ROW_HEIGHT = 24;
const LOG_ROW_OVERSCAN = 40;
const LOG_MAX_RENDERED_ROWS = 300;
const LOG_FOLLOW_THRESHOLD_PX = 36;

const LEVEL_HEX: Record<string, string> = {
  FATAL: "#dc2626",
  ERROR: "#ef4444",
  WARN: "#f59e0b",
  INFO: "#38bdf8",
  DEBUG: "#a78bfa",
  TRACE: "#94a3b8",
};

function normalizeLevel(level: string): string {
  const n = level.trim().toUpperCase();
  if (n === "WARNING") return "WARN";
  if (n === "ERR" || n === "CRITICAL") return "ERROR";
  if (["TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"].includes(n)) return n;
  if (n === "UI" || n === "—") return "INFO";
  return "INFO";
}

/** Parse spdlog / LogPanel-style lines into columns. */
export function parseAppLogLine(raw: string, seq: number): AppLogRow {
  const line = raw.replace(/\r/g, "").trimEnd();
  let time = "";
  let level = "INFO";
  let source = "log";
  let message = line;

  const re3 = /^\[([^\]]+)\]\s+\[([^\]]+)\]\s+\[([^\]]+)\]\s+(.*)$/;
  const re2 = /^\[([^\]]+)\]\s+\[([^\]]+)\]\s+(.*)$/;
  const m3 = line.match(re3);
  const m2 = !m3 ? line.match(re2) : null;
  if (m3 && /^(trace|debug|info|warn|warning|error|err|critical)$/i.test(m3[3]!)) {
    time = compactTime(m3[1]!);
    level = normalizeLevel(m3[3]!);
    ({ source, message } = splitSourceBody(m3[4]!));
  } else if (m2 && /^(trace|debug|info|warn|warning|error|err|critical)$/i.test(m2[2]!)) {
    time = compactTime(m2[1]!);
    level = normalizeLevel(m2[2]!);
    ({ source, message } = splitSourceBody(m2[3]!));
  }

  return {
    id: `${seq}`,
    seq,
    level,
    source,
    message,
    time: time || "--:--:--",
    raw: line,
  };
}

function compactTime(stamp: string): string {
  const m = stamp.match(/(\d{2}:\d{2}:\d{2})(?:\.(\d+))?/);
  if (!m) return stamp.slice(0, 12);
  return m[2] ? `${m[1]}.${m[2]!.slice(0, 3)}` : m[1]!;
}

function splitSourceBody(body: string): { source: string; message: string } {
  const m = body.trim().match(/^\[([^\]]+)\]\s*(.*)$/);
  if (m) return { source: m[1]!, message: m[2] || "" };
  return { source: "log", message: body.trim() };
}

function preview(message: string, max = 140): string {
  const compact = message.replace(/\n/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}

function writeClipboardText(text: string) {
  return navigator.clipboard.writeText(text).catch(() => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  });
}

export type LogsPageProps = {
  rows: AppLogRow[];
  path?: string;
  emptyMessage?: string;
  onClear?: () => void;
  onRefresh?: () => void;
};

export default function LogsPage({
  rows,
  path,
  emptyMessage,
  onClear,
  onRefresh,
}: LogsPageProps) {
  const tr = useT();
  const emptyText = emptyMessage ?? tr.perfLogEmpty;
  const [levelFilter, setLevelFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [followTail, setFollowTail] = useState(true);
  const [viewport, setViewport] = useState({ scrollTop: 0, height: 0 });
  const listRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => {
    const next: Record<string, number> = { ALL: rows.length };
    for (const row of rows) next[row.level] = (next[row.level] || 0) + 1;
    return next;
  }, [rows]);

  const filtered = useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      if (levelFilter !== "ALL" && row.level !== levelFilter) return false;
      if (!terms.length) return true;
      const hay = `${row.level} ${row.source} ${row.message} ${row.raw}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [levelFilter, rows, search]);

  const selectedRow = selectedId ? rows.find((r) => r.id === selectedId) ?? null : null;
  const tailRowId = filtered[filtered.length - 1]?.id ?? "";

  const virtualRows = useMemo(() => {
    if (!filtered.length) return { rows: [] as Array<{ row: AppLogRow; index: number }>, top: 0, bottom: 0 };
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
    setViewport((cur) => (cur.scrollTop === next.scrollTop && cur.height === next.height ? cur : next));
    setFollowTail(el.scrollHeight - el.scrollTop - el.clientHeight <= LOG_FOLLOW_THRESHOLD_PX);
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el || selectedRow) return;
    updateViewportFromElement(el);
    const ro = new ResizeObserver(() => updateViewportFromElement(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, [selectedRow, updateViewportFromElement]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || selectedRow || !followTail) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
      updateViewportFromElement(el);
    });
  }, [filtered.length, followTail, selectedRow, tailRowId, updateViewportFromElement]);

  if (selectedRow) {
    return (
      <div class="logs-page">
        <div class="logs-toolbar">
          <button type="button" class="logs-btn" onClick={() => setSelectedId(null)}>
            {tr.perfLogBack}
          </button>
          <span class="logs-level" style={{ color: LEVEL_HEX[selectedRow.level] ?? LEVEL_HEX.INFO }}>
            {selectedRow.level}
          </span>
          <span class="logs-dim">{selectedRow.source}</span>
          <span class="logs-dim logs-grow">{preview(selectedRow.message, 80)}</span>
          <button
            type="button"
            class="logs-btn"
            title={tr.perfLogCopy}
            onClick={() => void writeClipboardText(selectedRow.raw)}
          >
            {tr.perfLogCopy}
          </button>
        </div>
        <pre class="logs-detail">{selectedRow.raw}</pre>
      </div>
    );
  }

  return (
    <div class="logs-page">
      <div class="logs-toolbar">
        <span class="logs-title">{tr.perfTabLog}</span>
        <div class="logs-level-tabs">
          {LEVEL_TABS.map((level) => (
            <button
              key={level}
              type="button"
              class={levelFilter === level ? "active" : undefined}
              onClick={() => {
                setLevelFilter(level);
                setHighlightedIdx(0);
              }}
            >
              {level === "ALL" ? tr.perfLogAll : level.charAt(0) + level.slice(1).toLowerCase()}
              <span class="logs-count">{counts[level] || ""}</span>
            </button>
          ))}
        </div>
        <label class="logs-search">
          <input
            type="search"
            placeholder={tr.perfLogSearch}
            value={search}
            onInput={(e) => {
              setSearch((e.target as HTMLInputElement).value);
              setHighlightedIdx(0);
            }}
          />
        </label>
        {onRefresh ? (
          <button type="button" class="logs-btn" onClick={onRefresh} title={tr.activityRefresh}>
            {tr.activityRefresh}
          </button>
        ) : null}
        {onClear && rows.length ? (
          <button type="button" class="logs-btn" onClick={onClear} title={tr.perfLogClear}>
            {tr.perfLogClear}
          </button>
        ) : null}
        {filtered.length ? (
          <button
            type="button"
            class="logs-btn"
            title={tr.perfLogCopyVisible}
            onClick={() => void writeClipboardText(filtered.map((r) => r.raw).join("\n"))}
          >
            {tr.perfLogCopy}
          </button>
        ) : null}
      </div>
      {path ? <div class="logs-path" title={path}>{path}</div> : null}
      <div
        ref={listRef}
        class="logs-list"
        tabIndex={0}
        onScroll={(e) => updateViewportFromElement(e.currentTarget)}
      >
        {!rows.length ? (
          <div class="logs-empty">{emptyText}</div>
        ) : !filtered.length ? (
          <div class="logs-empty">{tr.perfLogNoMatch}</div>
        ) : (
          <div class="logs-virt">
            {virtualRows.top > 0 ? <div style={{ height: virtualRows.top }} /> : null}
            {virtualRows.rows.map(({ row, index: idx }) => (
              <div
                key={row.id}
                class={`logs-row${highlightedIdx === idx ? " hi" : ""}`}
                style={{ "--rkc": LEVEL_HEX[row.level] ?? LEVEL_HEX.INFO } as Record<string, string>}
                onClick={() => {
                  setHighlightedIdx(idx);
                  setSelectedId(row.id);
                }}
              >
                <span class="logs-time">{row.time}</span>
                <span class="logs-src">{row.source}</span>
                <span class="logs-lvl" style={{ color: LEVEL_HEX[row.level] ?? LEVEL_HEX.INFO }}>
                  {row.level.slice(0, 3)}
                </span>
                <span class="logs-msg">{preview(row.message)}</span>
              </div>
            ))}
            {virtualRows.bottom > 0 ? <div style={{ height: virtualRows.bottom }} /> : null}
          </div>
        )}
      </div>
    </div>
  );
}
