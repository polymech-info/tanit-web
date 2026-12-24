import { useEffect, useMemo, useRef, useState } from "react";
import { generateSessionTitleFromEntries } from "@pm/shared/chat/chatSessionStorage";
import { buildSessionReport, renderReportHtmlBody } from "../../../../scripts/_session-report-lib.mjs";

import { t } from "./i18n.js";
import { runMermaidInPlace } from "./mermaidLoader";
import type { ChatEntry } from "./pmChatStore";
import { usePmChatStore } from "./pmChatStore";
import "./sessionReport.css";

function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains("dark")));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

function toReportEntry(entry: ChatEntry) {
  return {
    role: entry.role,
    text: entry.text,
    ts: entry.ts,
    durationMs: entry.durationMs,
    llmUsage: entry.llmUsage,
    agentJsonText: entry.agentJsonText,
    consentReqId: entry.consentReqId,
    consentPayload: entry.consentPayload,
    consentDecision: entry.consentDecision,
    consentAnswered: entry.consentAnswered,
  };
}

function sessionDocFromStore(
  sessionId: string,
  entries: ChatEntry[],
  agentJsonText: string | null,
): Record<string, unknown> {
  const mapped = entries.map(toReportEntry);
  if (agentJsonText && !mapped.some((e) => e.agentJsonText)) {
    for (let i = mapped.length - 1; i >= 0; i--) {
      if (mapped[i].role === "user") {
        mapped[i] = { ...mapped[i], agentJsonText };
        break;
      }
    }
  }
  const firstTs = entries.find((e) => e.ts != null)?.ts;
  const lastTs = [...entries].reverse().find((e) => e.ts != null)?.ts;
  return {
    id: sessionId,
    title: generateSessionTitleFromEntries(entries),
    createdAt: firstTs,
    updatedAt: lastTs,
    entries: mapped,
  };
}

function activateTab(root: HTMLElement, tabId: string) {
  root.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-tab") === tabId);
  });
  root.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.getAttribute("data-tab-panel") === tabId);
  });
}

function activateTurn(root: HTMLElement, turnId: string) {
  root.querySelectorAll(".turn-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-turn") === turnId);
  });
  root.querySelectorAll(".turn-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.getAttribute("data-turn") === turnId);
  });
}

async function copyFromEmbed(root: HTMLElement, btn: Element) {
  const kind = btn.getAttribute("data-copy");
  const turn = btn.getAttribute("data-turn");
  let elId: string;
  if (turn != null && turn !== "") {
    elId = `turn-${turn}-${kind === "markdown" ? "markdown" : kind}`;
  } else {
    elId = kind === "json" ? "benchmark-json" : kind === "tsv" ? "benchmark-tsv" : "benchmark-md";
  }
  const el = root.querySelector(`#${elId}`);
  const status =
    turn != null && turn !== ""
      ? (root.querySelector(`.turn-copy-status[data-turn="${turn}"]`) ?? root.querySelector("#copy-status"))
      : root.querySelector("#copy-status");
  if (!el) return;
  try {
    await navigator.clipboard.writeText(el.textContent ?? "");
    if (status) {
      status.textContent = `Copied ${String(kind ?? "").toUpperCase()}`;
      window.setTimeout(() => {
        status.textContent = "";
      }, 2500);
    }
  } catch {
    if (status) status.textContent = "Copy failed";
  }
}

function mermaidLaidOut(el: HTMLElement): boolean {
  if (el.querySelector("[aria-roledescription='error'], .error-text")) return false;
  return Boolean(el.querySelector("svg"));
}

function renderFlowchartFallback(el: HTMLElement, src: string) {
  const labels = new Map<string, string>();
  const links: Array<[string, string]> = [];
  for (const line of src.split("\n")) {
    const node = /^\s*([A-Za-z][\w]*)\s*\["([^"]*)"\]\s*$/.exec(line);
    if (node) {
      labels.set(node[1], node[2]);
      continue;
    }
    const edge = /^\s*([A-Za-z][\w]*)\s*-->\s*([A-Za-z][\w]*)\s*$/.exec(line);
    if (edge) links.push([edge[1], edge[2]]);
  }
  const order: string[] = [];
  const seen = new Set<string>();
  let cur = links[0]?.[0] ?? [...labels.keys()][0];
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    order.push(cur);
    cur = links.find(([from]) => from === cur)?.[1] ?? "";
  }
  for (const id of labels.keys()) {
    if (!seen.has(id)) order.push(id);
  }
  el.replaceChildren();
  const wrap = document.createElement("div");
  wrap.className = "pm-sr-flow-fallback";
  for (let i = 0; i < order.length; i++) {
    const step = document.createElement("div");
    step.className = "pm-sr-flow-step";
    step.textContent = labels.get(order[i]) || order[i];
    wrap.appendChild(step);
    if (i < order.length - 1) {
      const arrow = document.createElement("div");
      arrow.className = "pm-sr-flow-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↓";
      wrap.appendChild(arrow);
    }
  }
  el.appendChild(wrap);
}

async function renderVisibleMermaid(root: HTMLElement, dark: boolean) {
  const nodes = [...root.querySelectorAll<HTMLElement>("pre.mermaid")];
  if (!nodes.length) return;
  const visible: HTMLElement[] = [];
  for (const el of nodes) {
    if (!el.getAttribute("data-graph")) {
      const src = el.textContent?.trim() || "";
      if (src) el.setAttribute("data-graph", src);
    }
    const panel = el.closest(".tab-panel");
    if (panel && !panel.classList.contains("active")) continue;
    const src = el.getAttribute("data-graph") || "";
    if (!src) continue;
    el.removeAttribute("data-processed");
    el.textContent = src;
    visible.push(el);
  }
  if (!visible.length) return;
  try {
    await runMermaidInPlace(visible, { theme: dark ? "dark" : "default" });
  } catch {
    /* mermaid.run({ suppressErrors: true }) still throws if every node fails */
  }
  for (const el of visible) {
    if (mermaidLaidOut(el)) continue;
    renderFlowchartFallback(el, el.getAttribute("data-graph") || "");
  }
}

export const SESSION_REPORT_ENABLED = true;

export function SessionReportPane({ sessionId }: { sessionId: string }) {
  const entries = usePmChatStore((s) => s.entries);
  const agentJsonText = usePmChatStore((s) => s.agentJsonText);
  const dark = useIsDark();
  const rootRef = useRef<HTMLDivElement>(null);

  const html = useMemo(() => {
    const report = buildSessionReport(sessionDocFromStore(sessionId, entries, agentJsonText), {
      sourceFile: "live session",
    });
    if (!report.turnCount) return "";
    return renderReportHtmlBody(report);
  }, [sessionId, entries, agentJsonText]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !html) return;

    const onClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const tabBtn = target.closest(".tab-btn");
      if (tabBtn && root.contains(tabBtn)) {
        const tabId = tabBtn.getAttribute("data-tab");
        if (tabId) {
          activateTab(root, tabId);
          void renderVisibleMermaid(root, dark);
        }
        return;
      }
      const turnBtn = target.closest(".turn-btn");
      if (turnBtn && root.contains(turnBtn)) {
        const turnId = turnBtn.getAttribute("data-turn");
        if (turnId) activateTurn(root, turnId);
        return;
      }
      const copyBtn = target.closest(".copy-btn");
      if (copyBtn && root.contains(copyBtn)) {
        void copyFromEmbed(root, copyBtn);
      }
    };

    root.addEventListener("click", onClick);
    void renderVisibleMermaid(root, dark);
    return () => root.removeEventListener("click", onClick);
  }, [html, dark]);

  if (!html) {
    return (
      <div
        className="pm-scroll flex min-h-0 min-w-0 flex-1 items-start px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400"
        role="region"
        aria-label={t("sessionReportAria")}
      >
        {t("sessionReportEmpty")}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className="pm-session-report pm-scroll min-h-0 min-w-0 flex-1 overflow-auto"
      data-theme={dark ? "dark" : "light"}
      role="region"
      aria-label={t("sessionReportAria")}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
