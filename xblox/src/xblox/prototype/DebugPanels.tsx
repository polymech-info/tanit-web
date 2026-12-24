import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { HoverPeekPanel } from "@pm/shared/components/HoverPeekPanel";
import LogsPage from "@/components/logs/LogsPage";

type DebugPanelsProps = {
  eventLog: string;
  blocksJson: string;
  events?: unknown[];
};

const DEBUG_DETAIL_STORAGE_KEY = "pm.xblox.debugDetailRightPct.v1";
const DEBUG_LOG_COLLAPSED_STORAGE_KEY = "pm.xblox.debugLogCollapsed.v1";
const DEBUG_DETAIL_COLLAPSED_STORAGE_KEY = "pm.xblox.debugDetailCollapsed.v1";

function readRightPct() {
  try {
    const raw = window.localStorage.getItem(DEBUG_DETAIL_STORAGE_KEY);
    const parsed = raw == null ? NaN : Number(raw);
    if (Number.isFinite(parsed)) return Math.max(20, Math.min(60, parsed));
  } catch {
    /* localStorage can be unavailable in embedded or private contexts. */
  }
  return 30;
}

function readDetailCollapsed() {
  try {
    return window.localStorage.getItem(DEBUG_DETAIL_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readLogCollapsed() {
  try {
    const raw = window.localStorage.getItem(DEBUG_LOG_COLLAPSED_STORAGE_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function DebugPanels({ eventLog, blocksJson, events = [] }: DebugPanelsProps) {
  const [rightPct, setRightPct] = useState(readRightPct);
  const [logCollapsed, setLogCollapsed] = useState(readLogCollapsed);
  const [detailCollapsed, setDetailCollapsed] = useState(readDetailCollapsed);
  const gridStyle = useMemo(
    () => ({
      "--xblox-debug-detail-width": `${rightPct}%`,
      gridTemplateColumns: `${logCollapsed ? "0px" : "minmax(0, 1fr)"} ${logCollapsed || detailCollapsed ? "0px" : "4px"} ${detailCollapsed ? "0px" : `minmax(14rem, ${rightPct}%)`}`,
    }) as CSSProperties,
    [detailCollapsed, logCollapsed, rightPct],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(DEBUG_DETAIL_STORAGE_KEY, String(rightPct));
    } catch {
      /* localStorage can be unavailable in embedded or private contexts. */
    }
  }, [rightPct]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DEBUG_DETAIL_COLLAPSED_STORAGE_KEY, detailCollapsed ? "1" : "0");
    } catch {
      /* localStorage can be unavailable in embedded or private contexts. */
    }
  }, [detailCollapsed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DEBUG_LOG_COLLAPSED_STORAGE_KEY, logCollapsed ? "1" : "0");
    } catch {
      /* localStorage can be unavailable in embedded or private contexts. */
    }
  }, [logCollapsed]);

  const startResize = useCallback((startX: number, startRightPct: number) => {
    const onPointerMove = (event: PointerEvent) => {
      const container = document.querySelector<HTMLElement>(".xblox-debug-grid");
      const width = container?.getBoundingClientRect().width ?? window.innerWidth;
      const deltaPct = ((startX - event.clientX) / Math.max(width, 1)) * 100;
      setRightPct(Math.max(20, Math.min(60, startRightPct + deltaPct)));
    };
    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      document.body.classList.remove("xblox-resizing-panels");
    };
    document.body.classList.add("xblox-resizing-panels");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }, []);

  return (
    <section className="xblox-debug-grid" style={gridStyle}>
      <HoverPeekPanel
        className="xblox-debug-panel"
        collapsedClassName="xblox-debug-panel--collapsed"
        peekClassName="xblox-debug-panel--peek xblox-debug-panel--peek-log"
        buttonClassName="xblox-panel-collapse-btn"
        collapsed={logCollapsed}
        side="left"
        title="Expand log panel"
        ariaLabel="Expand log panel"
        onToggle={() => setLogCollapsed((c) => !c)}
      >
        <LogsPage
          events={events.length ? events : eventLog ? [{ kind: "event", status: "ok", message: eventLog }] : []}
          emptyMessage="Run an XBlox document with a Log block to see entries here."
          onToggleCollapse={() => setLogCollapsed((c) => !c)}
        />
      </HoverPeekPanel>
      <div
        className="xblox-debug-resizer"
        role="separator"
        aria-label="Resize log detail"
        aria-orientation="vertical"
        style={{ display: logCollapsed || detailCollapsed ? "none" : undefined }}
        onPointerDown={(event) => {
          event.preventDefault();
          startResize(event.clientX, rightPct);
        }}
      />
      <HoverPeekPanel
        className="xblox-debug-panel"
        collapsedClassName="xblox-debug-panel--collapsed"
        peekClassName="xblox-debug-panel--peek"
        buttonClassName="xblox-panel-collapse-btn"
        arcClassName="xblox-panel-arc"
        collapsed={detailCollapsed}
        side="right"
        title="Expand log detail"
        ariaLabel="Expand log detail"
        onToggle={() => setDetailCollapsed((c) => !c)}
      >
        <div className="xblox-debug-panel-head">
          <h2>Blocks File Preview</h2>
          <button
            type="button"
            className="xblox-panel-collapse-btn xblox-panel-collapse-btn--inline"
            onClick={() => setDetailCollapsed((c) => !c)}
            title="Collapse log detail"
            aria-label="Collapse log detail"
            aria-expanded={true}
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M4 2l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <pre>{blocksJson}</pre>
      </HoverPeekPanel>
    </section>
  );
}
