import { t } from "./i18n.js";

/** Aggregated usage from all chat completion HTTP rounds in one user turn (host / OpenAI-style APIs). */
export type TurnLlmUsageAggregate = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  /** OpenRouter-style credits in USD when present. */
  cost?: number;
  llm_rounds?: unknown[];
};

function numField(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^\d+$/u.test(v.trim())) return Number(v.trim());
  return undefined;
}

function numFloat(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.trim());
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function costFromRecord(o: Record<string, unknown>): number | undefined {
  return numFloat(o.cost) ?? numFloat(o.total_cost) ?? numFloat(o.cost_usd) ?? numFloat(o.total_cost_usd);
}

function costFromRounds(rounds: unknown[]): number | undefined {
  let sum = 0;
  let any = false;
  for (const r of rounds) {
    if (!r || typeof r !== "object" || Array.isArray(r)) continue;
    const rec = r as Record<string, unknown>;
    const usage =
      rec.usage && typeof rec.usage === "object" && !Array.isArray(rec.usage)
        ? (rec.usage as Record<string, unknown>)
        : null;
    const c = costFromRecord(rec) ?? (usage ? costFromRecord(usage) : undefined);
    if (c != null) {
      sum += c;
      any = true;
    }
  }
  return any ? sum : undefined;
}

/** Top-level cost, else sum of per-round provider costs. Zero/absent stays hidden. */
export function resolveTurnCost(u: TurnLlmUsageAggregate): number | undefined {
  const top = numFloat(u.cost);
  if (top != null && top !== 0) return top;
  const fromRounds = Array.isArray(u.llm_rounds) ? costFromRounds(u.llm_rounds) : undefined;
  if (fromRounds != null && fromRounds !== 0) return fromRounds;
  return undefined;
}

/** Coerce host JSON into a safe aggregate; returns undefined when nothing to show. */
export function normalizeTurnLlmUsage(raw: unknown): TurnLlmUsageAggregate | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const prompt_tokens = numField(o.prompt_tokens);
  const completion_tokens = numField(o.completion_tokens);
  const total_tokens = numField(o.total_tokens);
  const rounds = Array.isArray(o.llm_rounds) ? o.llm_rounds : undefined;
  const cost = costFromRecord(o) ?? (rounds ? costFromRounds(rounds) : undefined);
  const hasRounds = rounds && rounds.length > 0;
  const hasTok =
    (prompt_tokens != null && prompt_tokens > 0) ||
    (completion_tokens != null && completion_tokens > 0) ||
    (total_tokens != null && total_tokens > 0);
  const hasCost = cost != null && Number.isFinite(cost);
  if (!hasTok && !hasCost && !hasRounds) return undefined;
  return {
    ...(prompt_tokens != null ? { prompt_tokens } : {}),
    ...(completion_tokens != null ? { completion_tokens } : {}),
    ...(total_tokens != null ? { total_tokens } : {}),
    ...(hasCost ? { cost } : {}),
    ...(rounds ? { llm_rounds: rounds } : {}),
  };
}

function fmtCost(c: number): string {
  if (!Number.isFinite(c) || c <= 0) return "0";
  if (c < 0.0001) return c.toExponential(2);
  if (c < 1) return c.toFixed(4).replace(/\.?0+$/u, "") || "0";
  return c.toLocaleString(undefined, { maximumFractionDigits: 4, minimumFractionDigits: 0 });
}

function fmtDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

/** Sum `duration_ms` on `llm_rounds` — same field session-reports uses for LLM wall time. */
export function llmRoundsDurationMs(u: TurnLlmUsageAggregate): number {
  const rounds = Array.isArray(u.llm_rounds) ? u.llm_rounds : [];
  let ms = 0;
  for (const r of rounds) {
    if (!r || typeof r !== "object") continue;
    const n = (r as { duration_ms?: unknown }).duration_ms;
    if (typeof n === "number" && Number.isFinite(n) && n > 0) ms += n;
  }
  return ms;
}

function lastRoundTokensPerSecond(u: TurnLlmUsageAggregate): number | undefined {
  const rounds = Array.isArray(u.llm_rounds) ? u.llm_rounds : [];
  for (let i = rounds.length - 1; i >= 0; i -= 1) {
    const r = rounds[i];
    if (!r || typeof r !== "object") continue;
    const rec = r as { usage?: Record<string, unknown>; tokens_per_second?: unknown };
    const fromUsage = rec.usage && typeof rec.usage.tokens_per_second === "number"
      ? rec.usage.tokens_per_second
      : undefined;
    const fromRound = typeof rec.tokens_per_second === "number" ? rec.tokens_per_second : undefined;
    const tps = fromUsage ?? fromRound;
    if (tps != null && Number.isFinite(tps) && tps > 0) return tps;
  }
  return undefined;
}

/** One muted line for the transcript bubble footer. */
export function llmUsageFooterText(
  u: TurnLlmUsageAggregate,
  extra?: { toolMs?: number },
): string {
  const pi = u.prompt_tokens ?? 0;
  const co = u.completion_tokens ?? 0;
  const to = u.total_tokens ?? pi + co;
  const n = Array.isArray(u.llm_rounds) ? u.llm_rounds.length : 0;
  const wallMs = llmRoundsDurationMs(u) + (extra?.toolMs ?? 0);
  const wall = fmtDurationMs(wallMs);
  const wallSuffix = wall ? ` · ${wall}` : "";
  const cost = resolveTurnCost(u);
  const costSuffix = cost != null ? t("llmUsageFooterCost", { cost: fmtCost(cost) }) : "";
  if (to <= 0 && pi <= 0 && co <= 0 && cost == null && n > 0) {
    return t("llmUsageFooterRoundsOnly", { n: String(n) }) + wallSuffix + costSuffix;
  }
  const tps = lastRoundTokensPerSecond(u);
  const speed = tps != null ? ` · ${tps < 10 ? tps.toFixed(1) : Math.round(tps)} tok/s` : "";
  return t("llmUsageFooter", {
    in: String(pi),
    out: String(co),
    total: String(to),
  }) + speed + wallSuffix + costSuffix;
}

/** Markdown block appended when copying assistant turn as Markdown. */
export function llmUsageMarkdownBlock(u: TurnLlmUsageAggregate): string {
  const bullets: string[] = [];
  const pi = u.prompt_tokens;
  const co = u.completion_tokens;
  const to = u.total_tokens;
  if (pi != null && pi > 0) bullets.push(`- **${t("llmUsageMdPrompt")}:** ${pi}`);
  if (co != null && co > 0) bullets.push(`- **${t("llmUsageMdCompletion")}:** ${co}`);
  if (to != null && to > 0) bullets.push(`- **${t("llmUsageMdTotal")}:** ${to}`);
  const cost = resolveTurnCost(u);
  if (cost != null) {
    bullets.push(`- **${t("llmUsageMdCost")}:** ${fmtCost(cost)} USD`);
  }
  const n = Array.isArray(u.llm_rounds) ? u.llm_rounds.length : 0;
  if (n > 0) bullets.push(`- **${t("llmUsageMdRounds")}:** ${n}`);
  const wall = fmtDurationMs(llmRoundsDurationMs(u));
  if (wall) bullets.push(`- **Duration:** ${wall}`);
  if (!bullets.length) return "";
  return `\n## ${t("llmUsageMdTitle")}\n${bullets.join("\n")}`;
}
