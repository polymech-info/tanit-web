import {
  joinServiceUrl,
  type AiGatewayBalancePayload,
  type AiGatewaySpendPayload,
  type AiGatewaySpendRollupPayload,
  type ServiceUrls,
} from "@pm/shared/web/hostBridge";
import { fmtUsd, logSpending } from "./home-widget-spending-shared";

export type SpendingMarkdownInput = {
  balance: AiGatewayBalancePayload | null;
  spend: AiGatewaySpendPayload | null;
  rollup: AiGatewaySpendRollupPayload | null;
  daysBack: number;
  maxModels?: number;
  serviceUrls?: ServiceUrls;
};

export type ModelRow = {
  model: string;
  spend: number;
  totalTokens: number;
  apiRequests?: number;
};

export type ModelRollup = {
  source: string;
  startDate: string;
  endDate: string;
  rangeSpend: number;
  rangeTokens: number;
  rangeRequests?: number;
  rows: ModelRow[];
};

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - Math.max(0, days));
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function fmtTokens(value: number | undefined | null): string {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return n.toLocaleString();
}

export function fmtPct(part: number, total: number): string {
  if (!Number.isFinite(total) || total <= 0) return "—";
  return `${((part / total) * 100).toFixed(1)}%`;
}

export function resolveWindowSpend(
  spend: AiGatewaySpendPayload | null,
  rollup: AiGatewaySpendRollupPayload | null,
): AiGatewaySpendPayload | null {
  if (spend && typeof spend.spend === "number") return spend;
  if (rollup?.window && typeof rollup.window.spend === "number") return rollup.window;
  return spend ?? rollup?.window ?? null;
}

export function resolveModelRollup(
  rollup: AiGatewaySpendRollupPayload | null,
  daysBack: number,
): ModelRollup | null {
  if (!rollup?.byModel?.length) {
    logSpending("markdown:no-rollup", { rollup });
    return null;
  }

  const rows = rollup.byModel
    .map((row) => ({
      model: row.model?.trim() || "(unknown)",
      spend: row.spend ?? 0,
      totalTokens: row.totalTokens ?? 0,
      apiRequests: row.apiRequests,
    }))
    .sort((a, b) => b.spend - a.spend);

  const resolved = {
    source: rollup.source ?? "rollup",
    startDate: rollup.startDate ?? isoDateDaysAgo(daysBack),
    endDate: rollup.endDate ?? todayIso(),
    rangeSpend: rollup.rangeSpend ?? rows.reduce((sum, row) => sum + row.spend, 0),
    rangeTokens: rollup.totalTokens ?? rows.reduce((sum, row) => sum + row.totalTokens, 0),
    rangeRequests: rollup.apiRequests,
    rows,
  };
  logSpending("markdown:rollup", {
    source: resolved.source,
    rangeSpend: resolved.rangeSpend,
    rows: resolved.rows.length,
    visible: rows.filter((row) => row.spend > 0 || row.totalTokens > 0).length,
  });
  return resolved;
}

export function topModelRows(rows: ModelRow[], maxModels: number): ModelRow[] {
  return rows
    .filter((row) => row.spend > 0 || row.totalTokens > 0)
    .slice(0, Math.max(1, maxModels));
}

/** Spend/tokens in the range that are not in the visible top-N rows. */
export function remainderModelRow(rollup: ModelRollup, visible: ModelRow[]): ModelRow | null {
  const shownSpend = visible.reduce((sum, row) => sum + row.spend, 0);
  const shownTokens = visible.reduce((sum, row) => sum + row.totalTokens, 0);
  const spend = rollup.rangeSpend - shownSpend;
  const totalTokens = rollup.rangeTokens - shownTokens;
  if (spend <= 1e-6 && totalTokens <= 0) return null;
  return { model: "__other__", spend: Math.max(0, spend), totalTokens: Math.max(0, totalTokens) };
}

export function buildSpendingExport(input: SpendingMarkdownInput): Record<string, unknown> {
  const window = resolveWindowSpend(input.spend, input.rollup);
  const modelRollup = resolveModelRollup(input.rollup, input.daysBack);
  const prepaid = input.balance ?? null;
  const top = modelRollup ? topModelRows(modelRollup.rows, input.maxModels ?? 10) : [];

  return {
    user: {
      email: window?.userEmail ?? null,
      userId: window?.userId ?? input.balance?.gatewayUserId ?? null,
    },
    window: window
      ? {
          spend: window.spend ?? 0,
          maxBudget: window.maxBudget ?? null,
          budgetRemaining: window.budgetRemaining ?? null,
          budgetDuration: window.budgetDuration ?? null,
          budgetResetAt: window.budgetResetAt ?? null,
          currency: window.currency ?? "usd",
          source: window.source ?? "user_spend",
        }
      : null,
    prepaid: prepaid
      ? {
          remaining: prepaid.remaining ?? 0,
          purchasedCredits: prepaid.purchasedCredits ?? 0,
          totalSpend: prepaid.totalSpend ?? 0,
          transactionCount: prepaid.transactionCount ?? 0,
          spendLastSyncedAt: prepaid.spendLastSyncedAt ?? null,
        }
      : null,
    models: modelRollup
      ? {
          daysBack: input.daysBack,
          startDate: modelRollup.startDate,
          endDate: modelRollup.endDate,
          rangeSpend: modelRollup.rangeSpend,
          rangeTokens: modelRollup.rangeTokens,
          rangeRequests: modelRollup.rangeRequests ?? null,
          source: modelRollup.source,
          rows: top,
          total: {
            spend: modelRollup.rangeSpend,
            totalTokens: modelRollup.rangeTokens,
          },
        }
      : null,
  };
}

export function buildSpendingMarkdown(input: SpendingMarkdownInput): string {
  const { daysBack, maxModels = 10, serviceUrls } = input;
  const lines: string[] = [];
  const window = resolveWindowSpend(input.spend, input.rollup);
  const userId = window?.userId ?? input.balance?.gatewayUserId ?? "";
  const email = window?.userEmail?.trim() || "";
  const modelRollup = resolveModelRollup(input.rollup, daysBack);

  lines.push("## Spend", "");
  if (email || userId) {
    lines.push(`**${email || "—"}**${userId ? ` · \`${userId}\`` : ""}`, "");
  }

  if (input.balance) {
    lines.push("### Granted credits", "");
    lines.push("| | |");
    lines.push("| --- | ---: |");
    lines.push(`| Granted | ${fmtUsd(input.balance.purchasedCredits)} |`);
    lines.push(`| Spent | ${fmtUsd(input.balance.totalSpend)} |`);
    lines.push(`| Left | ${fmtUsd(input.balance.remaining)} |`);
    lines.push("");
  }

  if (modelRollup && modelRollup.rows.length > 0) {
    const top = topModelRows(modelRollup.rows, maxModels);
    lines.push(
      `### By model`,
      "",
      `${modelRollup.startDate} → ${modelRollup.endDate}`,
      "",
    );
    const leftover = remainderModelRow(modelRollup, top);
    lines.push("| Model | Spend | Tokens | Share |");
    lines.push("| --- | ---: | ---: | ---: |");
    for (const row of top) {
      lines.push(
        `| ${row.model} | ${fmtUsd(row.spend)} | ${fmtTokens(row.totalTokens)} | ${fmtPct(row.spend, modelRollup.rangeSpend)} |`,
      );
    }
    if (leftover) {
      lines.push(
        `| Other | ${fmtUsd(leftover.spend)} | ${fmtTokens(leftover.totalTokens)} | ${fmtPct(leftover.spend, modelRollup.rangeSpend)} |`,
      );
    }
    lines.push(
      `| **Total** | **${fmtUsd(modelRollup.rangeSpend)}** | **${fmtTokens(modelRollup.rangeTokens)}** | **100%** |`,
    );
    lines.push("");
  }

  const cms = serviceUrls?.cmsServerBase ?? "";
  const llm = serviceUrls?.llmRouterBase ?? "";
  const invoicesUrl = joinServiceUrl(cms, "/profile/purchases");
  const logsUrl = joinServiceUrl(llm, "/ui/logs/");
  if (invoicesUrl.startsWith("http") || logsUrl.startsWith("http")) {
    const links: string[] = [];
    if (invoicesUrl.startsWith("http")) links.push(`[Invoices](${invoicesUrl})`);
    if (logsUrl.startsWith("http")) links.push(`[Logs](${logsUrl})`);
    if (links.length) lines.push(links.join(" · "));
  }

  return lines.join("\n").trim();
}
