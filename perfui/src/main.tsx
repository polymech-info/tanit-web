import { render } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { formatT, getLocaleInfo, getTranslation } from "@shared/i18n";
import { I18nContext, useT } from "@shared/i18n/I18nContext";
import {
  attachHostMessageListener,
  createProviderRpcClient,
  hasWebviewHost,
  postToHost,
} from "@shared/web/hostBridge";
import LogsPage, { parseAppLogLine, type AppLogRow } from "./LogsPage";
import "./styles.css";

type Tick = {
  tickMs: number;
  sysCpu: number;
  sysMem: number;
  hostWsMb: number;
  hostCpu: number;
  gpuPct: number;
  gpuAvailable?: boolean;
  gpuUsedGb?: number;
  gpuTotalGb?: number;
  gpuName?: string;
  wv2N: number;
  wv2WsMb: number;
  wv2Cpu: number;
};

type TabId = "system" | "gpu" | "log";

type ThemeMode = "dark" | "light";

type AppLogGetReply = {
  lines?: Array<{ seq?: number; line?: string }>;
  seq?: number;
  path?: string;
  pathExists?: boolean;
};

const logRpc = createProviderRpcClient({ idPrefix: "perfui-log-" });

function readUrlParam(...names: string[]): string | null {
  try {
    const searchParams = new URLSearchParams(location.search);
    for (const name of names) {
      const value = searchParams.get(name);
      if (value) return value;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function readHostLocale(): string | null {
  const fromUrl = readUrlParam("lang", "language", "locale");
  if (fromUrl) return fromUrl;
  const fromHost = (window as Window & {
    SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } };
  }).SYSTEM_CONTEXT?.language?.displayLanguage;
  return fromHost || null;
}

function readUrlTheme(): ThemeMode | null {
  try {
    const t = new URLSearchParams(location.search).get("theme");
    if (t === "dark" || t === "light") return t;
  } catch {
    /* ignore */
  }
  return null;
}

function applyTheme(mode: ThemeMode, cssVars?: Record<string, string>) {
  document.documentElement.setAttribute("data-theme", mode);
  document.documentElement.classList.toggle("dark", mode === "dark");
  const root = document.documentElement;
  if (cssVars) {
    for (const [k, v] of Object.entries(cssVars)) {
      if (typeof v === "string" && v) root.style.setProperty(k, v);
    }
  }
  // Map host tokens onto our local vars when provided.
  if (cssVars?.["--pm-cweb-bg"]) root.style.setProperty("--bg", cssVars["--pm-cweb-bg"]);
  if (cssVars?.["--pm-cweb-fg"]) root.style.setProperty("--fg", cssVars["--pm-cweb-fg"]);
  if (cssVars?.["--pm-cweb-window-bg"]) root.style.setProperty("--header", cssVars["--pm-cweb-window-bg"]);
  if (cssVars?.["--pm-cweb-window-bg"]) root.style.setProperty("--titlebar", cssVars["--pm-cweb-window-bg"]);
  if (cssVars?.["--pm-cweb-border"]) root.style.setProperty("--border", cssVars["--pm-cweb-border"]);
  // Dialog chrome — prefer explicit dialog tokens; fall back to caption border.
  const dialogBorder =
    cssVars?.["--pm-cweb-dialog-border-color"] || cssVars?.["--pm-cweb-border"];
  if (dialogBorder) {
    root.style.setProperty("--pm-cweb-dialog-border-color", dialogBorder);
    root.style.setProperty(
      "--pm-cweb-dialog-border-color-active",
      cssVars?.["--pm-cweb-dialog-border-color-active"] || dialogBorder,
    );
  }
  if (cssVars?.["--pm-cweb-dialog-border-width"])
    root.style.setProperty("--pm-cweb-dialog-border-width", cssVars["--pm-cweb-dialog-border-width"]);
}

function postHost(msg: object) {
  postToHost(msg as Record<string, unknown>);
}

function mergeLogRows(prev: AppLogRow[], incoming: AppLogRow[]): AppLogRow[] {
  if (!incoming.length) return prev;
  const bySeq = new Map<number, AppLogRow>();
  for (const r of prev) bySeq.set(r.seq, r);
  for (const r of incoming) bySeq.set(r.seq, r);
  return Array.from(bySeq.values())
    .sort((a, b) => a.seq - b.seq)
    .slice(-4000);
}

function seriesStats(values: number[]) {
  if (!values.length) return { current: 0, min: 0, max: 0 };
  let min = values[0]!;
  let max = values[0]!;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { current: values[values.length - 1]!, min, max };
}

function fmtStat(n: number, digits: number) {
  if (!Number.isFinite(n)) return "—";
  return digits <= 0 ? String(Math.round(n)) : n.toFixed(digits);
}

function Chart({
  title,
  series,
  colors,
  theme,
  unit = "",
  ceiling,
  digits = 0,
}: {
  title: string;
  series: { label: string; values: number[] }[];
  colors: string[];
  theme: ThemeMode;
  unit?: string;
  /** Fixed scale top for the vert bar (e.g. 100 for %). Else uses window max. */
  ceiling?: number;
  digits?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const xs = useMemo(() => series[0]?.values.map((_, i) => i) ?? [], [series]);
  const axisStroke = theme === "dark" ? "#8b949e" : "#656d76";
  const gridStroke = theme === "dark" ? "#30363d" : "#d0d7de";

  // One plot-level envelope: max across series at each sample.
  const envelope = useMemo(() => {
    const n = series[0]?.values.length ?? 0;
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (const s of series) {
        const v = s.values[i] ?? 0;
        if (v > m) m = v;
      }
      out.push(m);
    }
    return out;
  }, [series]);

  const st = useMemo(() => seriesStats(envelope), [envelope]);
  const tr = useT();
  const barColor = colors[0] ?? "#6cf";
  const barScale = Math.max(st.max, ceiling ?? 0, 1);
  const fill = Math.max(0, Math.min(100, (st.current / barScale) * 100));
  const maxMark = Math.max(0, Math.min(100, (st.max / barScale) * 100));
  const minMark = Math.max(0, Math.min(100, (st.min / barScale) * 100));

  const plotSize = () => {
    const el = hostRef.current;
    return {
      width: el?.clientWidth || 640,
      height: Math.max(100, el?.clientHeight || 140),
    };
  };

  useEffect(() => {
    if (!hostRef.current || series.length === 0) return;
    const data: uPlot.AlignedData = [xs, ...series.map((s) => s.values)];
    const { width, height } = plotSize();
    if (!plotRef.current) {
      plotRef.current = new uPlot(
        {
          title,
          width,
          height,
          series: [{}, ...series.map((s, i) => ({ label: s.label, stroke: colors[i] ?? "#6cf", width: 1.5 }))],
          axes: [
            { stroke: axisStroke, grid: { stroke: gridStroke } },
            { stroke: axisStroke, grid: { stroke: gridStroke } },
          ],
          scales: { x: { time: false } },
          legend: { show: false },
        },
        data,
        hostRef.current,
      );
    } else {
      plotRef.current.setSize({ width, height });
      plotRef.current.setData(data);
    }
  }, [xs, series, title, colors, axisStroke, gridStroke]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!plotRef.current || !hostRef.current) return;
      const { width, height } = plotSize();
      plotRef.current.setSize({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      plotRef.current?.destroy();
      plotRef.current = null;
    };
  }, []);

  return (
    <div class="chart-card">
      <div class="chart-row">
        <div class="chart" ref={hostRef} />
        <div class="vbar" aria-hidden="true">
          <div class="vbar-track">
            <div class="vbar-fill" style={{ height: `${fill}%`, background: barColor }} />
            <span class="vbar-mark max" style={{ bottom: `${maxMark}%` }} />
            <span class="vbar-mark min" style={{ bottom: `${minMark}%` }} />
          </div>
        </div>
        <div class="stat-stack">
          <div class="stat-cur">
            {fmtStat(st.current, digits)}
            {unit ? <span class="stat-unit">{unit}</span> : null}
          </div>
          <div class="stat-line">
            <span class="stat-k">{tr.perfStatMax}</span>
            <span>
              {fmtStat(st.max, digits)}
              {unit}
            </span>
          </div>
          <div class="stat-line">
            <span class="stat-k">{tr.perfStatMin}</span>
            <span>
              {fmtStat(st.min, digits)}
              {unit}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function App({ onLocale }: { onLocale: (locale: string) => void }) {
  const tr = useT();
  const urlLocale = useMemo(() => readUrlParam("lang", "language", "locale"), []);
  const [theme, setTheme] = useState<ThemeMode>(() => readUrlTheme() ?? "dark");
  const [tab, setTab] = useState<TabId>("system");
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [logRows, setLogRows] = useState<AppLogRow[]>([]);
  const [logPath, setLogPath] = useState("");
  const logSeqRef = useRef(0);
  const last = ticks.length ? ticks[ticks.length - 1] : null;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const fetchLogs = useCallback(async (reset = false) => {
    if (!hasWebviewHost()) return;
    const afterSeq = reset ? 0 : logSeqRef.current;
    const res = await logRpc.call<AppLogGetReply>({
      method: "appLogGet",
      max: 2000,
      afterSeq,
    });
    if (!res.ok || !res.data) return;
    const data = res.data;
    if (typeof data.path === "string") setLogPath(data.path);
    const incoming = (data.lines ?? [])
      .map((e) => {
        const seq = typeof e.seq === "number" ? e.seq : 0;
        const line = typeof e.line === "string" ? e.line : "";
        return line ? parseAppLogLine(line, seq) : null;
      })
      .filter((r): r is AppLogRow => !!r);
    if (typeof data.seq === "number") logSeqRef.current = Math.max(logSeqRef.current, data.seq);
    setLogRows((prev) => (reset ? incoming : mergeLogRows(prev, incoming)));
  }, []);

  const clearLogs = useCallback(async () => {
    if (!hasWebviewHost()) {
      setLogRows([]);
      logSeqRef.current = 0;
      return;
    }
    await logRpc.call({ method: "appLogClear" });
    setLogRows([]);
    logSeqRef.current = 0;
  }, []);

  useEffect(() => {
    if (!hasWebviewHost()) {
      let t = 0;
      let seq = 0;
      const id = window.setInterval(() => {
        t += 2000;
        setTicks((prev) => {
          const next = [
            ...prev,
            {
              tickMs: t,
              sysCpu: 10 + Math.round(20 * Math.random()),
              sysMem: 50 + Math.round(10 * Math.random()),
              hostWsMb: 300 + Math.round(40 * Math.random()),
              hostCpu: 5 + Math.round(15 * Math.random()),
              gpuAvailable: true,
              gpuPct: Math.round(30 * Math.random()),
              gpuUsedGb: 2 + Math.random() * 4,
              gpuTotalGb: 12,
              gpuName: "Demo GPU",
              wv2N: 4,
              wv2WsMb: 200 + Math.round(30 * Math.random()),
              wv2Cpu: Math.round(20 * Math.random()),
            },
          ];
          return next.slice(-180);
        });
        seq += 1;
        const demo = parseAppLogLine(
          `[12:00:0${seq % 10}] [info] [demo] tick ${seq} sysprobe demo line`,
          seq,
        );
        setLogRows((prev) => mergeLogRows(prev, [demo]));
        logSeqRef.current = seq;
      }, 2000);
      return () => window.clearInterval(id);
    }

    const detach = attachHostMessageListener({
      onProviderRpcReply: (message) => {
        logRpc.handleHostProviderRpc(message);
      },
      onHostEvent: (type, payload) => {
        if (type !== "appLogLine" || !payload || typeof payload !== "object") return;
        const p = payload as { line?: string; seq?: number };
        if (typeof p.line !== "string" || typeof p.seq !== "number") return;
        logSeqRef.current = Math.max(logSeqRef.current, p.seq);
        setLogRows((prev) => mergeLogRows(prev, [parseAppLogLine(p.line!, p.seq!)]));
      },
      onMessage: (msg) => {
        if (msg.t === "cweb_theme" && msg.theme && typeof msg.theme === "object") {
          const th = msg.theme as { mode?: string; dark?: boolean; cssVars?: Record<string, string> };
          const mode: ThemeMode = th.mode === "light" || th.dark === false ? "light" : "dark";
          setTheme(mode);
          applyTheme(mode, th.cssVars);
          const lang = typeof msg.lang === "string" ? msg.lang : "";
          if (lang && !urlLocale) onLocale(lang);
          return;
        }
        if (msg.kind === "sysprobeTick") {
          setTicks((prev) => [...prev, msg as unknown as Tick].slice(-300));
        } else if (msg.kind === "sysprobeSnapshot") {
          const snapTicks = Array.isArray(msg.ticks) ? (msg.ticks as Tick[]) : [];
          setTicks(snapTicks.slice(-300));
        }
      },
    });
    postHost({ kind: "ready" });
    void fetchLogs(true);
    return detach;
  }, [fetchLogs, onLocale, urlLocale]);

  const cpuSeries = useMemo(
    () => [
      { label: tr.perfSeriesSys, values: ticks.map((t) => t.sysCpu) },
      { label: tr.perfSeriesHost, values: ticks.map((t) => t.hostCpu) },
      { label: tr.perfSeriesWv2, values: ticks.map((t) => t.wv2Cpu) },
    ],
    [ticks, tr],
  );
  const memSeries = useMemo(
    () => [
      { label: tr.perfSeriesHostMb, values: ticks.map((t) => t.hostWsMb) },
      { label: tr.perfSeriesWv2Mb, values: ticks.map((t) => t.wv2WsMb) },
    ],
    [ticks, tr],
  );
  const gpuPctSeries = useMemo(
    () => [{ label: tr.perfSeriesVramPct, values: ticks.map((t) => (t.gpuAvailable ? t.gpuPct : 0)) }],
    [ticks, tr],
  );
  const gpuMemSeries = useMemo(
    () => [
      { label: tr.perfSeriesUsedGb, values: ticks.map((t) => (t.gpuAvailable ? t.gpuUsedGb ?? 0 : 0)) },
      { label: tr.perfSeriesTotalGb, values: ticks.map((t) => (t.gpuAvailable ? t.gpuTotalGb ?? 0 : 0)) },
    ],
    [ticks, tr],
  );
  const gpuSeen = ticks.some((t) => t.gpuAvailable);

  return (
    <div class="app pm-perf-app">
      <div class="titlebar">
        <strong>{tr.perfWindowTitle}</strong>
        <span class="spacer" />
        <button type="button" title={tr.windowClose} aria-label={tr.windowClose} onClick={() => postHost({ t: "cweb_close" })}>
          ×
        </button>
      </div>
      <div class="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class={tab === "system" ? "active" : undefined}
          aria-selected={tab === "system"}
          onClick={() => setTab("system")}
        >
          {tr.perfTabSystem}
        </button>
        <button
          type="button"
          role="tab"
          class={tab === "gpu" ? "active" : undefined}
          aria-selected={tab === "gpu"}
          onClick={() => setTab("gpu")}
        >
          {tr.perfTabGpu}
        </button>
        <button
          type="button"
          role="tab"
          class={tab === "log" ? "active" : undefined}
          aria-selected={tab === "log"}
          onClick={() => setTab("log")}
        >
          {tr.perfTabLog}
        </button>
      </div>
      <div class="body">
        {tab === "system" ? (
          <>
            <div class="meta">
              {last
                ? formatT(tr.perfMetaLine, last.sysCpu, last.hostWsMb, last.hostCpu, last.wv2WsMb, last.wv2Cpu, last.wv2N)
                : tr.perfWaitingSamples}
            </div>
            <div class="charts">
              <Chart
                title={tr.perfChartCpu}
                series={cpuSeries}
                colors={["#58a6ff", "#3fb950", "#d2a8ff"]}
                theme={theme}
                unit="%"
                ceiling={100}
              />
              <Chart
                title={tr.perfChartWorkingSet}
                series={memSeries}
                colors={["#f0883e", "#a371f7"]}
                theme={theme}
                unit=" MB"
              />
            </div>
          </>
        ) : tab === "gpu" ? (
          <>
            <div class="meta">
              {last?.gpuAvailable
                ? formatT(
                    tr.perfGpuMeta,
                    last.gpuName || tr.perfTabGpu,
                    last.gpuPct,
                    (last.gpuUsedGb ?? 0).toFixed(1),
                    (last.gpuTotalGb ?? 0).toFixed(1),
                  )
                : gpuSeen
                  ? tr.perfGpuUnavailable
                  : tr.perfGpuNoStats}
            </div>
            {last?.gpuAvailable || gpuSeen ? (
              <div class="charts">
                <Chart
                  title={tr.perfChartGpuPct}
                  series={gpuPctSeries}
                  colors={["#3fb950"]}
                  theme={theme}
                  unit="%"
                  ceiling={100}
                />
                <Chart
                  title={tr.perfChartGpuMem}
                  series={gpuMemSeries}
                  colors={["#58a6ff", "#8b949e"]}
                  theme={theme}
                  unit=" GB"
                  digits={1}
                />
              </div>
            ) : (
              <div class="empty">{tr.perfGpuHint}</div>
            )}
          </>
        ) : (
          <LogsPage
            rows={logRows}
            path={logPath}
            emptyMessage={tr.perfLogWaiting}
            onClear={() => void clearLogs()}
            onRefresh={() => void fetchLogs(true)}
          />
        )}
      </div>
    </div>
  );
}

function Root() {
  const [lang, setLang] = useState(() => readHostLocale() || navigator.language || "en");
  const tr = useMemo(() => getTranslation(lang), [lang]);
  const localeInfo = useMemo(() => getLocaleInfo(lang), [lang]);

  useEffect(() => {
    document.documentElement.lang = localeInfo.locale;
    document.documentElement.dir = localeInfo.dir;
    document.title = tr.perfWindowTitle;
  }, [localeInfo, tr.perfWindowTitle]);

  return (
    <I18nContext.Provider value={tr}>
      <App onLocale={setLang} />
    </I18nContext.Provider>
  );
}

const initial = readUrlTheme();
if (initial) applyTheme(initial);

render(<Root />, document.getElementById("root")!);
