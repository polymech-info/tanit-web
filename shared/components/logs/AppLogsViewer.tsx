import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n/I18nContext";
import { CompactJSONTree } from "../json/CompactJSONTree";
import {
  jsonPayloadInLogLine,
  parseAppLogText,
  type AppLogRow,
} from "./parseAppLogLine";
import "./app-logs-viewer.css";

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

export type AppLogsViewerProps = {
  text: string;
  path?: string;
  emptyMessage?: string;
  onClear?: () => void;
  onRefresh?: () => void;
};

export function AppLogsViewer({
  text,
  path,
  emptyMessage,
  onClear,
  onRefresh,
}: AppLogsViewerProps) {
  const tr = useT();
  const emptyText = emptyMessage ?? tr.perfLogEmpty;
  const rows = useMemo(() => parseAppLogText(text), [text]);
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
  const selectedJson = useMemo(
    () => (selectedRow ? jsonPayloadInLogLine(selectedRow.raw) : null),
    [selectedRow],
  );
  const tailRowId = filtered[filtered.length - 1]?.id ?? "";

  const virtualRows = useMemo(() => {
    if (!filtered.length) {
      return { rows: [] as Array<{ row: AppLogRow; index: number }>, top: 0, bottom: 0 };
    }
    const visibleCount = Math.ceil((viewport.height || 1) / LOG_ROW_HEIGHT);
    const renderCount = Math.min(
      LOG_MAX_RENDERED_ROWS,
      Math.max(visibleCount + LOG_ROW_OVERSCAN * 2, visibleCount),
    );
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
      <div className="app-logs-page">
        <div className="app-logs-toolbar">
          <button type="button" className="app-logs-btn" onClick={() => setSelectedId(null)}>
            {tr.perfLogBack}
          </button>
          <span className="app-logs-level" style={{ color: LEVEL_HEX[selectedRow.level] ?? LEVEL_HEX.INFO }}>
            {selectedRow.level}
          </span>
          <span className="app-logs-dim">{selectedRow.source}</span>
          <span className="app-logs-dim app-logs-grow">{preview(selectedRow.message, 80)}</span>
          <button
            type="button"
            className="app-logs-btn"
            title={tr.perfLogCopy}
            onClick={() => void writeClipboardText(selectedRow.raw)}
          >
            {tr.perfLogCopy}
          </button>
        </div>
        <div className="app-logs-detail">
          {selectedJson !== null ? (
            <div className="app-logs-detail-tree">
              <CompactJSONTree
                data={selectedJson}
                rootLabel="payload"
                onExit={() => setSelectedId(null)}
                footerMode="path-only"
              />
            </div>
          ) : null}
          <pre className="app-logs-detail-pre">{selectedRow.raw}</pre>
        </div>
      </div>
    );
  }

  return (
    <div className="app-logs-page">
      <div className="app-logs-toolbar">
        <div className="app-logs-level-tabs">
          {LEVEL_TABS.map((level) => (
            <button
              key={level}
              type="button"
              className={levelFilter === level ? "active" : undefined}
              onClick={() => {
                setLevelFilter(level);
                setHighlightedIdx(0);
              }}
            >
              {level === "ALL" ? tr.perfLogAll : level.charAt(0) + level.slice(1).toLowerCase()}
              <span className="app-logs-count">{counts[level] || ""}</span>
            </button>
          ))}
        </div>
        <label className="app-logs-search">
          <input
            type="search"
            placeholder={tr.perfLogSearch}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setHighlightedIdx(0);
            }}
          />
        </label>
        {onRefresh ? (
          <button type="button" className="app-logs-btn" onClick={onRefresh} title={tr.activityRefresh}>
            {tr.activityRefresh}
          </button>
        ) : null}
        {onClear && rows.length ? (
          <button type="button" className="app-logs-btn" onClick={onClear} title={tr.perfLogClear}>
            {tr.perfLogClear}
          </button>
        ) : null}
        {filtered.length ? (
          <button
            type="button"
            className="app-logs-btn"
            title={tr.perfLogCopyVisible}
            onClick={() => void writeClipboardText(filtered.map((r) => r.raw).join("\n"))}
          >
            {tr.perfLogCopy}
          </button>
        ) : null}
      </div>
      {path ? (
        <div className="app-logs-path" title={path}>
          {path}
        </div>
      ) : null}
      <div
        ref={listRef}
        className="app-logs-list"
        tabIndex={0}
        onScroll={(e) => updateViewportFromElement(e.currentTarget)}
      >
        {!rows.length ? (
          <div className="app-logs-empty">{emptyText}</div>
        ) : !filtered.length ? (
          <div className="app-logs-empty">{tr.perfLogNoMatch}</div>
        ) : (
          <div className="app-logs-virt">
            {virtualRows.top > 0 ? <div style={{ height: virtualRows.top }} /> : null}
            {virtualRows.rows.map(({ row, index: idx }) => (
              <div
                key={row.id}
                className={`app-logs-row${highlightedIdx === idx ? " hi" : ""}`}
                style={{ "--rkc": LEVEL_HEX[row.level] ?? LEVEL_HEX.INFO } as Record<string, string>}
                onClick={() => {
                  setHighlightedIdx(idx);
                  setSelectedId(row.id);
                }}
              >
                <span className="app-logs-time">{row.time}</span>
                <span className="app-logs-src">{row.source}</span>
                <span className="app-logs-lvl" style={{ color: LEVEL_HEX[row.level] ?? LEVEL_HEX.INFO }}>
                  {row.level.slice(0, 3)}
                </span>
                <span className="app-logs-msg">{preview(row.message)}</span>
              </div>
            ))}
            {virtualRows.bottom > 0 ? <div style={{ height: virtualRows.bottom }} /> : null}
          </div>
        )}
      </div>
    </div>
  );
}