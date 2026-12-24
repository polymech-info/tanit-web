// Shared data layer for AI gateway / spending home widgets.
// Uses providerRpc builtins on CWebViewManager (aiGateway*Get, pixlwizCreditGet).

import { useCallback, useEffect, useState } from "react";
import {
  callAiGatewayBalanceGet,
  callAiGatewaySpendGet,
  callAiGatewaySpendRollupGet,
  callAiGatewaySpendLogsGet,
  callPixlwizCreditGet,
  getServiceUrls,
  onPixlwizAuthChange,
  onPixlwizCreditChange,
  type AiGatewayBalancePayload,
  type AiGatewaySpendLogEntry,
  type AiGatewaySpendLogsPayload,
  type AiGatewaySpendPayload,
  type AiGatewaySpendRollupPayload,
  type PixlwizCreditPayload,
  type ProviderRpcCaller,
  type ServiceUrls,
} from "@pm/shared/web/hostBridge";

const LOG_PREFIX = "[home-spending]";

export function logSpending(stage: string, detail?: Record<string, unknown>): void {
  if (typeof console === "undefined") return;
  if (detail) console.debug(LOG_PREFIX, stage, detail);
  else console.debug(LOG_PREFIX, stage);
}

export type SpendDateRange = {
  daysBack?: number;
  startDate?: string;
  endDate?: string;
};

export function isoDateUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Monday 00:00 UTC of the ISO week containing `d`. */
export function startOfIsoWeekUtc(d = new Date()): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  x.setUTCDate(x.getUTCDate() + diff);
  return x;
}

export function addUtcDays(d: Date, days: number): Date {
  const x = new Date(d.getTime());
  x.setUTCDate(x.getUTCDate() + days);
  return x;
}

export function isoWeekRange(weekStart: Date): { startDate: string; endDate: string } {
  const start = startOfIsoWeekUtc(weekStart);
  return { startDate: isoDateUtc(start), endDate: isoDateUtc(addUtcDays(start, 6)) };
}

export function formatWeekLabel(startDate: string, endDate: string, locale?: string): string {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return `${startDate} – ${endDate}`;
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  const loc = locale || (typeof navigator !== "undefined" ? navigator.language : "en");
  return `${new Date(start).toLocaleDateString(loc, opts)} – ${new Date(end).toLocaleDateString(loc, opts)}`;
}

/** Calendar label for a UTC `YYYY-MM-DD` day. */
export function formatDayLabel(date: string, locale?: string): string {
  const t = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(t)) return date;
  const d = new Date(t);
  const opts: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  };
  if (d.getUTCFullYear() !== new Date().getUTCFullYear()) opts.year = "numeric";
  const loc = locale || (typeof navigator !== "undefined" ? navigator.language : "en");
  return d.toLocaleDateString(loc, opts);
}

export function fmtUsd(value: unknown, digits?: number): string {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  if (typeof digits === "number") return `$${n.toFixed(digits)}`;
  if (n === 0) return "$0.00";
  if (Math.abs(n) < 0.01) return `$${n.toFixed(4)}`;
  if (Math.abs(n) < 10) return `$${n.toFixed(3)}`;
  return `$${n.toFixed(2)}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function hostRpc(): ProviderRpcCaller {
  if (typeof window !== "undefined" && window.pm?.host?.rpc) return window.pm.host.rpc;
  return async () => ({ ok: false, error: "no WebView host" });
}

export const DEFAULT_UPDATE_INTERVAL_MIN = 3;

/** Clamp widget poll minutes to 1–1440 and convert to milliseconds. */
export function updateIntervalMs(minutes?: number | string): number {
  const n = Number(minutes);
  const mins = Number.isFinite(n) && n > 0 ? n : DEFAULT_UPDATE_INTERVAL_MIN;
  return Math.max(1, Math.min(1440, Math.round(mins))) * 60_000;
}

export function useWidgetPoll(refresh: (silent?: boolean) => void, minutes?: number | string): void {
  const ms = updateIntervalMs(minutes);
  useEffect(() => {
    const timer = window.setInterval(() => refresh(true), ms);
    return () => window.clearInterval(timer);
  }, [refresh, ms]);
}

export type SpendingLoadState<T> = {
  loading: boolean;
  error: string | null;
  data: T | null;
  refresh: (silent?: boolean) => void;
};

function useSpendingRpc<T>(
  label: string,
  fetcher: (rpc: ProviderRpcCaller) => Promise<{ ok: boolean; data?: T; error?: string }>,
  deps: unknown[] = [],
): SpendingLoadState<T> {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<T | null>(null);

  const refresh = useCallback((silent?: boolean) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    logSpending(`${label}:fetch`);
    void fetcher(hostRpc())
      .then((r) => {
        if (!r.ok) {
          logSpending(`${label}:error`, { error: r.error ?? "request failed" });
          if (!silent) setData(null);
          setError(r.error ?? "request failed");
          return;
        }
        logSpending(`${label}:ok`, { data: r.data ?? null });
        setData(r.data ?? null);
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : String(e);
        logSpending(`${label}:exception`, { error: message });
        if (!silent) setData(null);
        setError(message);
      })
      .finally(() => setLoading(false));
  }, deps);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(
    () => onPixlwizAuthChange(() => refresh()),
    [refresh],
  );

  return { loading, error, data, refresh };
}

export function useAiGatewayBalance(): SpendingLoadState<AiGatewayBalancePayload> {
  return useSpendingRpc("balance", (rpc) => callAiGatewayBalanceGet(rpc));
}

export function useAiGatewaySpend(): SpendingLoadState<AiGatewaySpendPayload> {
  return useSpendingRpc("spend", (rpc) => callAiGatewaySpendGet(rpc));
}

export function useAiGatewaySpendLogs(
  range: SpendDateRange & { maxItems?: number } = {},
): SpendingLoadState<AiGatewaySpendLogsPayload> & { entries: AiGatewaySpendLogEntry[] } {
  const daysBack = range.daysBack ?? 30;
  const startDate = range.startDate;
  const endDate = range.endDate;
  const state = useSpendingRpc(
    "logs",
    (rpc) =>
      callAiGatewaySpendLogsGet(rpc, {
        days_back: startDate || endDate ? undefined : daysBack,
        start_date: startDate,
        end_date: endDate,
        page: 1,
        page_size: 100,
      }),
    [daysBack, startDate, endDate],
  );
  const entries = state.data?.entries ?? [];
  return { ...state, entries };
}

export function useAiGatewaySpendRollup(
  range: SpendDateRange & { report?: boolean } = {},
): SpendingLoadState<AiGatewaySpendRollupPayload> {
  const daysBack = range.daysBack ?? 90;
  const report = range.report !== false;
  const startDate = range.startDate;
  const endDate = range.endDate;
  return useSpendingRpc(
    "rollup",
    (rpc) =>
      callAiGatewaySpendRollupGet(rpc, {
        days_back: startDate || endDate ? undefined : daysBack,
        start_date: startDate,
        end_date: endDate,
        report,
      }),
    [daysBack, report, startDate, endDate],
  );
}

export function usePixlwizCredit(): SpendingLoadState<PixlwizCreditPayload> {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PixlwizCreditPayload | null>(null);

  const apply = useCallback((credit: PixlwizCreditPayload) => {
    setData(credit);
    if (credit.ok === false) setError(credit.error ?? "credit unavailable");
    else setError(null);
    setLoading(false);
  }, []);

  const refresh = useCallback((silent?: boolean) => {
    if (!silent) setLoading(true);
    void callPixlwizCreditGet(hostRpc())
      .then((r) => {
        if (!r.ok) {
          if (!silent) setData(null);
          setError(r.error ?? "request failed");
          return;
        }
        apply(r.data ?? { ok: false, error: "empty credit payload" });
      })
      .catch((e: unknown) => {
        if (!silent) setData(null);
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setLoading(false));
  }, [apply]);

  useEffect(() => {
    refresh();
    return onPixlwizCreditChange(apply);
  }, [refresh, apply]);

  return { loading, error, data, refresh };
}

export type AiGatewaySpendOverview = {
  balance: AiGatewayBalancePayload | null;
  spend: AiGatewaySpendPayload | null;
  rollup: AiGatewaySpendRollupPayload | null;
  serviceUrls: ServiceUrls;
};

export function useAiGatewaySpendOverview(
  range: SpendDateRange = { daysBack: 90 },
): SpendingLoadState<AiGatewaySpendOverview> {
  const balance = useAiGatewayBalance();
  const spend = useAiGatewaySpend();
  const rollup = useAiGatewaySpendRollup({ ...range, report: true });

  const loading = balance.loading || spend.loading || rollup.loading;
  const errors = [balance.error, spend.error, rollup.error].filter(Boolean) as string[];
  const hasData = Boolean(balance.data || spend.data || rollup.data);

  const refresh = useCallback(
    (silent?: boolean) => {
      balance.refresh(silent);
      spend.refresh(silent);
      rollup.refresh(silent);
    },
    [balance.refresh, spend.refresh, rollup.refresh],
  );

  useEffect(() => {
    if (loading) return;
    const byModel = rollup.data?.byModel ?? [];
    const visible = byModel.filter((row) => (row.spend ?? 0) > 0 || (row.totalTokens ?? 0) > 0);
    logSpending("overview", {
      userId: spend.data?.userId ?? balance.data?.gatewayUserId ?? null,
      userEmail: spend.data?.userEmail ?? null,
      rollupSource: rollup.data?.source ?? null,
      rangeSpend: rollup.data?.rangeSpend ?? null,
      totalTokens: rollup.data?.totalTokens ?? null,
      byModelTotal: byModel.length,
      byModelVisible: visible.length,
      topModel: visible[0]?.model ?? null,
      topSpend: visible[0]?.spend ?? null,
      errors,
      displayLanguage:
        typeof window !== "undefined"
          ? (window.SYSTEM_CONTEXT as { language?: { displayLanguage?: string } } | undefined)
              ?.language?.displayLanguage ?? null
          : null,
    });
  }, [loading, balance.data, spend.data, rollup.data, errors]);

  return {
    loading,
    error: !loading && !hasData ? (errors[0] ?? "request failed") : null,
    data: hasData
      ? {
          balance: balance.data,
          spend: spend.data,
          rollup: rollup.data,
          serviceUrls: getServiceUrls(),
        }
      : null,
    refresh,
  };
}
