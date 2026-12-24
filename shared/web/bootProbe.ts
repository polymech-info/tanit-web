/**
 * Boot / load timeline probe for settings + chat WebViews.
 *
 * Pair with the tiny inline script in embed.html / index.html (marks + observers
 * before the entry bundle runs). Native host mirrors via `[web-bundle] serve … sinceNavMs=`.
 */

export type BootProbeMark = { name: string; t: number };

export type BootProbeResource = {
  name: string;
  startMs: number;
  fetchStartMs: number;
  requestStartMs: number;
  responseStartMs: number;
  responseEndMs: number;
  transferSize: number;
  encodedBodySize: number;
  initiatorType: string;
};

export type BootProbeLongTask = { startMs: number; durMs: number };

type BootProbeState = {
  marks: BootProbeMark[];
  longTasks: BootProbeLongTask[];
  resources: BootProbeResource[];
  mark: (name: string) => void;
  firstJsLogged?: boolean;
};

declare global {
  interface Window {
    __pmBoot?: BootProbeState;
  }
}

function ensureState(): BootProbeState {
  if (typeof window === "undefined") {
    return { marks: [], longTasks: [], resources: [], mark: () => undefined };
  }
  if (!window.__pmBoot) {
    const marks: BootProbeMark[] = [];
    window.__pmBoot = {
      marks,
      longTasks: [],
      resources: [],
      mark: (name: string) => {
        marks.push({ name, t: Math.round(performance.now()) });
      },
    };
  }
  return window.__pmBoot;
}

export function bootProbeMark(name: string): void {
  ensureState().mark(name);
}

function stripOrigin(url: string): string {
  return url.replace(/^https?:\/\/[^/]+/i, "");
}

function collectNavigation() {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (!nav) return null;
  return {
    type: nav.type,
    startTime: Math.round(nav.startTime),
    fetchStart: Math.round(nav.fetchStart),
    requestStart: Math.round(nav.requestStart),
    responseStart: Math.round(nav.responseStart),
    responseEnd: Math.round(nav.responseEnd),
    domInteractive: Math.round(nav.domInteractive),
    domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
    loadEventMs: Math.round(nav.loadEventEnd),
  };
}

function collectResourcesFromPerformance(): BootProbeResource[] {
  return performance
    .getEntriesByType("resource")
    .filter((e): e is PerformanceResourceTiming => e.entryType === "resource")
    .filter(
      (e) =>
        /\.(js|css|html)(\?|$)/i.test(e.name)
        || /\/(settings|chat)\./i.test(e.name)
        || e.name.includes("settings.")
        || e.name.includes("chat."),
    )
    .map((e) => ({
      name: stripOrigin(e.name),
      startMs: Math.round(e.startTime),
      fetchStartMs: Math.round(e.fetchStart),
      requestStartMs: Math.round(e.requestStart),
      responseStartMs: Math.round(e.responseStart),
      responseEndMs: Math.round(e.responseEnd),
      transferSize: e.transferSize,
      encodedBodySize: e.encodedBodySize,
      initiatorType: e.initiatorType,
    }));
}

/** Merge observer-captured + Performance timeline resources (dedupe by name+start). */
export function collectBootProbeSnapshot(app: string): Record<string, unknown> {
  const state = ensureState();
  bootProbeMark(`${app}:snapshot`);
  const fromPerf = collectResourcesFromPerformance();
  const seen = new Set(fromPerf.map((r) => `${r.name}|${r.startMs}`));
  for (const r of state.resources) {
    const key = `${r.name}|${r.startMs}`;
    if (!seen.has(key)) fromPerf.push(r);
  }
  fromPerf.sort((a, b) => a.startMs - b.startMs);
  const scripts = Array.from(document.scripts);
  return {
    app,
    href: typeof location !== "undefined" ? location.href : "",
    sinceNavMs: Math.round(performance.now()),
    marks: state.marks.slice(),
    longTasks: state.longTasks.slice(),
    navigation: collectNavigation(),
    resources: fromPerf,
    htmlBytes: document.documentElement?.outerHTML?.length ?? 0,
    inlineScriptBytes: scripts
      .filter((s) => !s.src)
      .reduce((n, s) => n + (s.textContent?.length ?? 0), 0),
    externalScripts: scripts.filter((s) => !!s.src).map((s) => stripOrigin(s.src)),
  };
}

export function logBootProbe(
  app: "settings" | "chat",
  event: string,
  detail?: Record<string, unknown>,
): void {
  const prefix = app === "settings" ? "[settings-app]" : "[chat-app]";
  const payload = detail ? ` ${JSON.stringify(detail)}` : "";
  const line = `${prefix} ${event}${payload}`;
  queueMicrotask(() => {
    console.info(line);
  });
}

export function logBootProbeReady(app: "settings" | "chat"): void {
  bootProbeMark(`${app}:ready`);
  logBootProbe(app, "boot:probe", collectBootProbeSnapshot(app));
}
