type MermaidModule = typeof import("mermaid").default;

let mermaidPromise: Promise<MermaidModule> | null = null;
let mermaidRenderQueue: Promise<void> = Promise.resolve();

/**
 * Mermaid keeps configuration and parts of its render state globally. Running
 * initialize()+render()/run() concurrently (multiple transcript diagrams,
 * streaming remounts, or the session report) can make one render remove or
 * reconfigure DOM that another render is still measuring.
 */
function serializeMermaidRender<T>(render: () => Promise<T>): Promise<T> {
  const result = mermaidRenderQueue.then(render, render);
  mermaidRenderQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/** Lazy-load mermaid on first diagram render (keeps ~15MB out of the entry chunk). */
export function loadMermaid(): Promise<MermaidModule> {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then((mod) => mod.default);
  }
  return mermaidPromise;
}

/** Quote unquoted flowchart node labels so `= : / ( )` do not trip mermaid 11. */
export function sanitizeMermaidChart(chart: string): string {
  return String(chart ?? "")
    .replace(/[—–−]/g, "-")
    .replace(
      /(^|[\s;])([A-Za-z][\w-]*)\s*\[(?!")([^\]]*)\]/gm,
      (_full, lead: string, id: string, label: string) => `${lead}${id}["${label.replace(/"/g, "'")}"]`,
    );
}

function removeMermaidDom(id: string, keepInside?: ParentNode | null) {
  for (const nid of [`d${id}`, id, `i${id}`]) {
    const node = document.getElementById(nid);
    if (!node) continue;
    if (keepInside?.contains(node)) continue;
    node.remove();
  }
}

/** Mermaid 11 leaves parse-error SVGs on document.body (`#dpm-mermaid-N`). */
export function sweepOrphanMermaidErrors() {
  for (const el of document.querySelectorAll<HTMLElement>(
    '[id^="dpm-mermaid-"], [id^="dpm-sr-mmd-"], [id^="pm-mermaid-"], [id^="pm-sr-mmd-"]',
  )) {
    if (el.closest(".pm-mermaid-block, .pm-session-report, .pm-sr-graph, .pm-sr-mermaid-host")) continue;
    const isError =
      el.getAttribute("aria-roledescription") === "error" ||
      Boolean(el.querySelector("[aria-roledescription='error'], .error-text"));
    if (isError || el.parentElement === document.body || el.parentElement === document.documentElement) {
      el.remove();
    }
  }
}

/**
 * Same path as `scripts/templates/session-report.html.tpl`:
 * mermaid.run() on visible `pre.mermaid` nodes (in-place, htmlLabels, loose).
 */
export async function runMermaidInPlace(
  nodes: HTMLElement[],
  opts: { theme: "dark" | "default" },
): Promise<void> {
  if (!nodes.length) return;
  await serializeMermaidRender(async () => {
    const connectedNodes = nodes.filter((node) => node.isConnected);
    if (!connectedNodes.length) return;
    const mermaid = await loadMermaid();
    mermaid.initialize({
      startOnLoad: false,
      theme: opts.theme,
      securityLevel: "loose",
      htmlLabels: true,
      flowchart: { htmlLabels: true, curve: "basis" },
    });
    await mermaid.run({ nodes: connectedNodes, suppressErrors: true });
    sweepOrphanMermaidErrors();
  });
}

export async function renderMermaidSvg(
  chart: string,
  opts: { id: string; theme: "dark" | "default" },
): Promise<string> {
  return serializeMermaidRender(async () => {
    const mermaid = await loadMermaid();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      htmlLabels: true,
      theme: opts.theme,
      flowchart: { useMaxWidth: true, htmlLabels: true, diagramPadding: 8, curve: "basis" },
    });
    try {
      // Match viewer-next's proven path: Mermaid owns its temporary attached DOM.
      const { svg } = await mermaid.render(opts.id, sanitizeMermaidChart(chart));
      if (!svg) throw new Error("Empty diagram");
      return svg;
    } finally {
      removeMermaidDom(opts.id);
      sweepOrphanMermaidErrors();
    }
  });
}
