import { useT } from "@pm/shared/i18n/I18nContext";
import {
  DEFAULT_UPDATE_INTERVAL_MIN,
  fmtUsd,
  usePixlwizCredit,
  useWidgetPoll,
} from "./home-widget-spending-shared";

interface Props {
  title?: string;
  updateIntervalMin?: number;
  isEditMode?: boolean;
}

export function HomeWidgetSpendingBudget({
  title = "Credits",
  updateIntervalMin = DEFAULT_UPDATE_INTERVAL_MIN,
  isEditMode,
}: Props) {
  const tr = useT();
  const { loading, error, data, refresh } = usePixlwizCredit();
  useWidgetPoll(refresh, updateIntervalMin);

  const grant =
    data?.ok === true &&
    typeof data.purchased_credits === "number" &&
    data.remaining_source !== "budget_window";
  const grantSpent = grant ? (data?.synced_spend ?? 0) : (data?.spend ?? 0);
  const grantCap = grant ? (data?.purchased_credits ?? 0) : null;
  const grantLeft = grant ? (data?.remaining ?? 0) : null;
  const pct =
    grantCap != null && grantCap > 0 ? Math.min(100, (grantSpent / grantCap) * 100) : grant ? 100 : 0;
  const nearLimit = grant && (grantCap == null || grantCap <= 0 || grantSpent / (grantCap || 1) > 0.85);

  return (
    <div className="flex flex-col gap-2 p-2">
      {title && (
        <p className="px-0.5 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          {title}
        </p>
      )}
      {loading && !data && (
        <p className="px-1 py-3 text-center text-sm text-neutral-400">{tr.spendLoading}</p>
      )}
      {error && !data && (
        <p className="px-1 py-3 text-center text-sm text-amber-700 dark:text-amber-300">{error}</p>
      )}
      {data?.ok && (
        <div className="rounded-lg border border-slate-300/55 bg-white/80 px-3 py-2.5 dark:border-white/12 dark:bg-white/[0.04]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm text-neutral-500">{grant ? tr.spendPrepaid : tr.spendTotal}</span>
            <span
              className={`text-lg font-semibold tabular-nums ${
                nearLimit ? "text-amber-700 dark:text-amber-300" : "text-slate-900 dark:text-slate-100"
              }`}
            >
              {fmtUsd(grantSpent)}
              {grantCap != null ? (
                <span className="text-xs font-medium text-neutral-500"> / {fmtUsd(grantCap)}</span>
              ) : null}
            </span>
          </div>
          {grantCap != null && (
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
              <div
                className={`h-full rounded-full ${nearLimit ? "bg-amber-500" : "bg-sky-500/80"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
          {grantLeft != null && (
            <p className="mt-1 text-xs text-neutral-500">
              {tr.spendPurchased} {fmtUsd(grantCap ?? 0)} · {fmtUsd(grantLeft)} {tr.spendLeft}
            </p>
          )}
        </div>
      )}
      {isEditMode && (
        <p className="px-1 text-xs text-neutral-400">Granted credits.</p>
      )}
    </div>
  );
}
