import { useEffect, useRef, useState } from "react";

import { callProviderRpc } from "./hostBridge";
import { postToChromeHost } from "./chatHost";
import { t } from "./i18n.js";
import { clearChromeDebugLines, useChromeDebugLines } from "./chromeDebugLog";

type PageIrZone = {
  zoneId: string;
  kind: string;
  purpose: string;
  name: string;
  liveRef: string;
  location: string;
  blocking: boolean;
  docChars: number;
  doc: string;
  items: number;
  itemNames: string[];
  durable: string[];
  dismiss: number;
  heading: string;
};

type RankedZone = {
  zoneId: string;
  score: number;
  liveRef: string;
  name: string;
  kind: string;
};

type PageIrSnapshot = {
  ok?: boolean;
  error?: string;
  url?: string;
  title?: string;
  revision?: number;
  zoneCount?: number;
  zones?: PageIrZone[];
  events?: { type: string; zoneId: string }[];
  ranked?: number;
  raw?: unknown;
};

function levelClass(level: string): string {
  if (level === "error") return "text-red-700 dark:text-red-300";
  if (level === "warn") return "text-amber-800 dark:text-amber-300";
  return "text-muted-foreground";
}

const PLACE: Record<string, string> = {
  tl: "top-left",
  tr: "top-right",
  bl: "bottom-left",
  br: "bottom-right",
  center: "center",
  full: "full page",
  offscreen: "off screen",
};

function placeLabel(bucket: string): string {
  return PLACE[bucket] || bucket || "no place";
}

function zoneGaps(zone: PageIrZone): string {
  const gaps: string[] = [];
  if (!zone.purpose || zone.purpose === "unknown") gaps.push("purpose unknown");
  if (zone.items === 0) gaps.push("no controls");
  if (zone.durable.length === 0) gaps.push("no durable locator");
  if (zone.docChars === 0) gaps.push("no doc");
  return gaps.join(" · ");
}

function modelFromRaw(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const data = row.data && typeof row.data === "object" ? (row.data as Record<string, unknown>) : null;
  if (data?.model && typeof data.model === "object") return data.model as Record<string, unknown>;
  if (row.model && typeof row.model === "object") return row.model as Record<string, unknown>;
  return null;
}

function debugDump(
  page: PageIrSnapshot | null,
  lines: { source: string; level: string; text: string }[],
  ranked: RankedZone[],
  rankQuery: string,
): string {
  const ir = page?.raw ?? page ?? {};
  const log = lines.map((line) => `${line.source} ${line.level} ${line.text}`).join("\n");
  const rank = rankQuery ? JSON.stringify({ query: rankQuery, rankedZones: ranked }, null, 2) : "";
  return `## page IR\n${JSON.stringify(ir, null, 2)}\n\n## rank\n${rank}\n\n## log\n${log}\n`;
}

export function ChromeDebugPane() {
  const lines = useChromeDebugLines();
  const endRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [page, setPage] = useState<PageIrSnapshot | null>(null);
  const [copied, setCopied] = useState(false);
  const [showDump, setShowDump] = useState(false);
  const [query, setQuery] = useState("");
  const [ranking, setRanking] = useState(false);
  const [rankError, setRankError] = useState("");
  const [rankQuery, setRankQuery] = useState("");
  const [ranked, setRanked] = useState<RankedZone[]>([]);

  useEffect(() => {
    let stop = false;
    const pull = () => {
      if (pausedRef.current) return;
      void postToChromeHost({ kind: "pageModel" })
        .then((raw) => {
          if (!stop && raw && typeof raw === "object") setPage(raw as PageIrSnapshot);
        })
        .catch((error: unknown) => {
          if (!stop) setPage({ ok: false, error: error instanceof Error ? error.message : String(error) });
        });
    };
    pull();
    const timer = window.setInterval(pull, 2000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [paused]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lines.length]);

  const zones = page?.zones ?? [];
  const rawText = page?.raw ? JSON.stringify(page.raw, null, 2) : "";
  const scoreById = new Map(ranked.map((row) => [row.zoneId, row.score]));

  async function rank() {
    const text = query.trim();
    const model = modelFromRaw(page?.raw);
    if (!text) {
      setRankError("query is required");
      return;
    }
    if (!model) {
      setRankError("page model is not loaded");
      return;
    }
    setRanking(true);
    setRankError("");
    const result = await callProviderRpc<{ rankedZones?: RankedZone[]; zoneCount?: number }>({
      method: "rankPageModel",
      query: text,
      model,
      topK: 8,
    });
    setRanking(false);
    if (!result.ok) {
      setRankError(result.error || "rank failed");
      return;
    }
    const rows = Array.isArray(result.data?.rankedZones) ? result.data.rankedZones : [];
    setRankQuery(text);
    setRanked(rows);
  }

  async function copyAll() {
    const text = debugDump(page, lines, ranked, rankQuery);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div
      className="pm-scroll relative min-h-0 min-w-0 flex-1 overflow-auto bg-background px-3 py-2 font-mono text-[11px] leading-snug text-foreground"
      aria-label={t("tabDebug")}
    >
      <div className="sticky top-0 z-10 mb-2 flex gap-1 bg-background">
        <button
          type="button"
          className="border border-border bg-background px-2 py-1 text-foreground"
          onClick={() => {
            pausedRef.current = true;
            setPaused(true);
            setPage(null);
            setShowDump(false);
            setQuery("");
            setRanking(false);
            setRankError("");
            setRankQuery("");
            setRanked([]);
            setCopied(false);
            clearChromeDebugLines();
          }}
        >
          Clear
        </button>
        <button
          type="button"
          className="border border-border bg-background px-2 py-1 text-foreground"
          onClick={() => {
            if (pausedRef.current) {
              pausedRef.current = false;
              setPaused(false);
              setShowDump(true);
              return;
            }
            setShowDump((open) => !open);
          }}
        >
          {showDump ? "Hide dump" : "Dump"}
        </button>
        <button
          type="button"
          className="border border-border bg-background px-2 py-1 text-foreground"
          onClick={() => void copyAll()}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <form
        className="mb-2 flex gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          void rank();
        }}
      >
        <input
          className="min-w-0 flex-1 border border-border bg-background px-2 py-1 text-foreground"
          value={query}
          placeholder="Rank query"
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit" className="border border-border bg-background px-2 py-1 text-foreground" disabled={ranking}>
          {ranking ? "Ranking" : "Rank"}
        </button>
      </form>
      <p className="text-muted-foreground">
        One block per zone. A gap line means that field is empty: purpose, controls, durable locator, or doc. Dump opens the raw status JSON.
      </p>
      {rankError ? <p className="text-amber-800 dark:text-amber-300">{rankError}</p> : null}
      {rankQuery ? (
        <div className="border-t border-border py-1">
          <div className="text-muted-foreground">rankedZones for {rankQuery}</div>
          {ranked.length === 0 ? <div>no hits</div> : null}
          {ranked.map((row, index) => (
            <div key={`${row.zoneId}-${index}`}>
              {row.score.toFixed(2)} {row.kind} {row.liveRef} {row.name || row.zoneId}
            </div>
          ))}
        </div>
      ) : null}
      {page?.error ? <p className="text-amber-800 dark:text-amber-300">{page.error}</p> : null}
      {page?.url ? (
        <p className="break-all text-muted-foreground">
          r{page.revision ?? 0} zones {page.zoneCount ?? zones.length} ranked {page.ranked ?? 0} {page.title} {page.url}
        </p>
      ) : null}
      {zones.map((zone) => {
        const gaps = zoneGaps(zone);
        const extra = zone.items > zone.itemNames.length ? zone.items - zone.itemNames.length : 0;
        const heading = zone.heading && zone.heading !== zone.name ? zone.heading : "";
        return (
          <div key={zone.zoneId || zone.liveRef} className="border-t border-border py-1">
            <div>
              {scoreById.has(zone.zoneId) ? `${scoreById.get(zone.zoneId)?.toFixed(2)} ` : ""}
              {zone.blocking ? "blocking " : ""}
              {zone.name || zone.zoneId}{" "}
              <span className="text-muted-foreground">{zone.liveRef}</span>
            </div>
            <div className="text-muted-foreground">
              {zone.kind || "no kind"} · {zone.purpose || "unknown"} · {placeLabel(zone.location)}
              {heading ? ` · ${heading}` : ""}
            </div>
            {gaps ? <div>{gaps}</div> : null}
            {zone.doc ? <div className="text-muted-foreground">doc {zone.doc}</div> : null}
            {zone.durable.length > 0 ? (
              <div className="text-muted-foreground">locator {zone.durable.join(" · ")}</div>
            ) : null}
            {zone.items > 0 ? (
              <div className="text-muted-foreground">
                {zone.items} controls {zone.itemNames.join(", ")}
                {extra ? ` +${extra}` : ""}
              </div>
            ) : null}
            {zone.dismiss ? <div className="text-muted-foreground">{zone.dismiss} dismiss</div> : null}
          </div>
        );
      })}
      {(page?.events ?? []).length > 0 ? (
        <p className="text-muted-foreground">
          events{" "}
          {Object.entries(
            (page?.events ?? []).reduce<Record<string, number>>((counts, event) => {
              const key = event.type || "event";
              counts[key] = (counts[key] ?? 0) + 1;
              return counts;
            }, {}),
          )
            .map(([type, count]) => `${count} ${type}`)
            .join(" · ")}
        </p>
      ) : null}
      {showDump && rawText ? (
        <pre className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{rawText}</pre>
      ) : null}
      <div className="mt-3 border-t border-border pt-2">
        {lines.length === 0 ? (
          <p className="text-muted-foreground">{t("debugEmpty")}</p>
        ) : (
          lines.map((line) => (
            <div key={line.id} className="whitespace-pre-wrap break-words">
              <span className="text-muted-foreground">{line.source}</span>
              <span className={levelClass(line.level)}> {line.level} </span>
              {line.text}
            </div>
          ))
        )}
      </div>
      <div ref={endRef} />
    </div>
  );
}
