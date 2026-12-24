import { useMemo, useState } from "react";
import { useT } from "@pm/shared/i18n/I18nContext";
import { joinServiceUrl } from "@pm/shared/web/hostBridge";
import { handleSystemBrowserLinkClick } from "@pm/shared/web/externalUrl";
import {
  buildSpendingExport,
  buildSpendingMarkdown,
  fmtPct,
  fmtTokens,
  resolveModelRollup,
  resolveWindowSpend,
} from "./home-widget-spending-markdown";
import {
  addUtcDays,
  formatDayLabel,
  formatWeekLabel,
  fmtUsd,
  isoDateUtc,
  isoWeekRange,
  startOfIsoWeekUtc,
  DEFAULT_UPDATE_INTERVAL_MIN,
  useAiGatewaySpendOverview,
  useWidgetPoll,
} from "./home-widget-spending-shared";
import {
  CopyActions,
  SPEND_PAGE_SIZE,
  SpendTable,
  TablePager,
  WeekPager,
  modelLabel,
  sortSpendRows,
  spendPageCount,
  spendPageSlice,
  td,
  useSpendTableState,
} from "./home-widget-spending-ui";

interface Props {
  title?: string;
  daysBack?: number;
  maxModels?: number;
  updateIntervalMin?: number;
  isEditMode?: boolean;
}

export function HomeWidgetSpendingBalance({
  title = "Spend",
  daysBack = 90,
  maxModels = SPEND_PAGE_SIZE,
  updateIntervalMin = DEFAULT_UPDATE_INTERVAL_MIN,
  isEditMode,
}: Props) {
  const tr = useT();
  const today = isoDateUtc(new Date());
  const thisWeek = isoDateUtc(startOfIsoWeekUtc());
  const [dayStart, setDayStart] = useState(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [rangeKind, setRangeKind] = useState<"day" | "week" | "90d">("week");
  const week = isoWeekRange(new Date(`${weekStart}T00:00:00Z`));
  const canNextDay = dayStart < today;
  const canNextWeek = weekStart < thisWeek;

  const range =
    rangeKind === "day"
      ? { startDate: dayStart, endDate: dayStart }
      : rangeKind === "week"
        ? { startDate: week.startDate, endDate: week.endDate }
        : { daysBack };

  const { loading, error, data, refresh } = useAiGatewaySpendOverview(range);
  useWidgetPoll(refresh, updateIntervalMin);

  const live = data ? resolveWindowSpend(data.spend, data.rollup) : null;
  const rollupDays = rangeKind === "day" ? 1 : rangeKind === "week" ? 7 : daysBack;
  const rollup = data ? resolveModelRollup(data.rollup, rollupDays) : null;
  const pageSize = Math.max(1, maxModels);
  const table = useSpendTableState({
    pageSize,
    key: "spend",
    dir: "desc",
    resetKey: `${rangeKind}:${rangeKind === "day" ? dayStart : weekStart}:${pageSize}`,
  });
  const allRows = useMemo(
    () => (rollup?.rows ?? []).filter((row) => row.spend > 0 || row.totalTokens > 0),
    [rollup],
  );
  const sortedRows = useMemo(
    () =>
      sortSpendRows(allRows, table.sortKey, table.sortDir, (row, key) => {
        if (key === "model") return modelLabel(row.model);
        if (key === "tokens") return row.totalTokens;
        if (key === "share") return row.spend;
        return row.spend;
      }),
    [allRows, table.sortKey, table.sortDir],
  );
  const pages = spendPageCount(sortedRows.length, pageSize);
  const page = Math.min(table.page, pages);
  const top = spendPageSlice(sortedRows, page, pageSize);
  const grant = data?.balance ?? null;
  const who = live?.userEmail || live?.userId || "";

  const markdown = useMemo(() => {
    if (!data) return "";
    return buildSpendingMarkdown({
      balance: data.balance,
      spend: data.spend,
      rollup: data.rollup,
      daysBack: rollupDays,
      maxModels,
      serviceUrls: data.serviceUrls,
    });
  }, [data, rollupDays, maxModels]);

  const json = useMemo(() => {
    if (!data) return "";
    return JSON.stringify(
      buildSpendingExport({
        balance: data.balance,
        spend: data.spend,
        rollup: data.rollup,
        daysBack: rollupDays,
        maxModels,
        serviceUrls: data.serviceUrls,
      }),
      null,
      2,
    );
  }, [data, rollupDays, maxModels]);

  const grantSpent = grant?.totalSpend ?? 0;
  const grantCap = grant?.purchasedCredits ?? 0;
  const grantLeft = grant?.remaining ?? 0;
  const pct = grant && grantCap > 0 ? Math.min(100, (grantSpent / grantCap) * 100) : grant ? 100 : 0;
  const nearLimit = grant != null && (grantCap <= 0 || grantSpent / grantCap > 0.85);

  const invoicesUrl = data ? joinServiceUrl(data.serviceUrls.cmsServerBase, "/profile/purchases") : "";
  const logsUrl = data ? joinServiceUrl(data.serviceUrls.llmRouterBase, "/ui/logs/") : "";

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="flex items-center gap-2 px-0.5">
        {title ? (
          <p className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-neutral-500">
            {title}
            {who ? <span className="ml-1 font-normal normal-case tracking-normal">{who}</span> : null}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        {data && markdown ? (
          <CopyActions
            markdown={markdown}
            json={json}
            mdLabel={tr.spendCopyMarkdown}
            jsonLabel={tr.spendCopyJson}
          />
        ) : null}
      </div>

      {loading && !data && (
        <p className="px-1 py-3 text-center text-sm text-neutral-400">{tr.spendLoading}</p>
      )}
      {error && !data && (
        <p className="px-1 py-3 text-center text-sm text-amber-700 dark:text-amber-300">{error}</p>
      )}

      {grant && (
        <div className="rounded-lg border border-slate-300/55 bg-white/80 px-2.5 py-2 dark:border-white/12 dark:bg-white/[0.04]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] text-neutral-500">{tr.spendPrepaid}</span>
            <span
              className={`font-mono text-base font-semibold tabular-nums ${
                nearLimit ? "text-amber-700 dark:text-amber-300" : "text-slate-900 dark:text-slate-100"
              }`}
            >
              {fmtUsd(grantSpent)}
              <span className="text-[11px] font-medium text-neutral-500"> / {fmtUsd(grantCap)}</span>
            </span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
            <div
              className={`h-full rounded-full ${nearLimit ? "bg-amber-500" : "bg-sky-500/80"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] text-neutral-500">
            {tr.spendPurchased} {fmtUsd(grantCap)} · {fmtUsd(grantLeft)} {tr.spendLeft}
          </p>
        </div>
      )}

      {(allRows.length > 0 || rangeKind === "day" || rangeKind === "week") && (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5 px-0.5">
            <span className="text-[11px] text-neutral-500">{tr.spendByModel}</span>
            <button
              type="button"
              className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                rangeKind === "day"
                  ? "bg-sky-500/15 font-medium text-sky-800 dark:text-sky-200"
                  : "text-neutral-500 hover:bg-slate-100/80 dark:hover:bg-white/[0.06]"
              }`}
              onClick={() => setRangeKind("day")}
            >
              {tr.spendToday}
            </button>
            <button
              type="button"
              className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                rangeKind === "week"
                  ? "bg-sky-500/15 font-medium text-sky-800 dark:text-sky-200"
                  : "text-neutral-500 hover:bg-slate-100/80 dark:hover:bg-white/[0.06]"
              }`}
              onClick={() => setRangeKind("week")}
            >
              {tr.spendThisWeek}
            </button>
            <button
              type="button"
              className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                rangeKind === "90d"
                  ? "bg-sky-500/15 font-medium text-sky-800 dark:text-sky-200"
                  : "text-neutral-500 hover:bg-slate-100/80 dark:hover:bg-white/[0.06]"
              }`}
              onClick={() => setRangeKind("90d")}
            >
              {tr.spendRange90d}
            </button>
            {rangeKind === "day" ? (
              <WeekPager
                label={formatDayLabel(dayStart)}
                canNext={canNextDay}
                prevLabel={tr.spendPrevDay}
                nextLabel={tr.spendNextDay}
                onPrev={() =>
                  setDayStart(isoDateUtc(addUtcDays(new Date(`${dayStart}T00:00:00Z`), -1)))
                }
                onNext={() => {
                  if (!canNextDay) return;
                  setDayStart(isoDateUtc(addUtcDays(new Date(`${dayStart}T00:00:00Z`), 1)));
                }}
              />
            ) : null}
            {rangeKind === "week" ? (
              <WeekPager
                label={formatWeekLabel(week.startDate, week.endDate)}
                canNext={canNextWeek}
                prevLabel={tr.spendPrevWeek}
                nextLabel={tr.spendNextWeek}
                onPrev={() =>
                  setWeekStart(isoDateUtc(addUtcDays(new Date(`${weekStart}T00:00:00Z`), -7)))
                }
                onNext={() => {
                  if (!canNextWeek) return;
                  setWeekStart(isoDateUtc(addUtcDays(new Date(`${weekStart}T00:00:00Z`), 7)));
                }}
              />
            ) : null}
          </div>
          {allRows.length > 0 && rollup ? (
            <>
              <SpendTable
                columns={[
                  { key: "model", label: tr.spendColModel, sort: "string" },
                  { key: "spend", label: tr.spendColSpend, align: "right", sort: "number" },
                  { key: "tokens", label: tr.spendColTokens, align: "right", sort: "number" },
                  { key: "share", label: tr.spendColShare, align: "right", sort: "number" },
                ]}
                sortKey={table.sortKey}
                sortDir={table.sortDir}
                onSort={table.onSort}
                footer={
                  <tr className="border-t border-slate-300/80 bg-slate-50/90 font-medium dark:border-white/15 dark:bg-white/[0.05]">
                    <td className={td()}>{tr.spendTotal}</td>
                    <td className={td("right")}>{fmtUsd(rollup.rangeSpend)}</td>
                    <td className={td("right")}>{fmtTokens(rollup.rangeTokens)}</td>
                    <td className={td("right")}>{fmtPct(rollup.rangeSpend, rollup.rangeSpend)}</td>
                  </tr>
                }
              >
                {top.map((row) => {
                  const share = rollup.rangeSpend > 0 ? (row.spend / rollup.rangeSpend) * 100 : 0;
                  return (
                    <tr
                      key={row.model}
                      className="border-b border-slate-200/60 dark:border-white/8"
                    >
                      <td className={`${td()} truncate`} title={row.model}>
                        {modelLabel(row.model)}
                      </td>
                      <td className={td("right")}>{fmtUsd(row.spend)}</td>
                      <td className={td("right")}>{fmtTokens(row.totalTokens)}</td>
                      <td className={td("right")}>
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <span className="hidden h-1 w-8 overflow-hidden rounded-full bg-slate-200/80 sm:inline-block dark:bg-white/10">
                            <span
                              className="block h-full rounded-full bg-sky-500/80"
                              style={{ width: `${Math.max(4, share)}%` }}
                            />
                          </span>
                          {fmtPct(row.spend, rollup.rangeSpend)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </SpendTable>
              <TablePager
                page={page}
                pageCount={pages}
                prevLabel={tr.spendPrevPage}
                nextLabel={tr.spendNextPage}
                onPrev={() => table.setPage(Math.max(1, page - 1))}
                onNext={() => table.setPage(Math.min(pages, page + 1))}
              />
            </>
          ) : (
            <p className="px-1 py-2 text-center text-sm text-neutral-400">{tr.spendEmpty}</p>
          )}
        </div>
      )}

      {!loading && !grant && !live && allRows.length === 0 && !error && (
        <p className="px-1 py-3 text-center text-sm text-neutral-400">{tr.spendEmpty}</p>
      )}

      {(invoicesUrl.startsWith("http") || logsUrl.startsWith("http")) && (
        <p className="px-0.5 text-[11px] text-neutral-500">
          {invoicesUrl.startsWith("http") && (
            <a
              href={invoicesUrl}
              className="hover:text-sky-700 dark:hover:text-sky-300"
              onClick={(event) => handleSystemBrowserLinkClick(invoicesUrl, event)}
            >
              {tr.spendInvoices}
            </a>
          )}
          {invoicesUrl.startsWith("http") && logsUrl.startsWith("http") ? " · " : null}
          {logsUrl.startsWith("http") && (
            <a
              href={logsUrl}
              className="hover:text-sky-700 dark:hover:text-sky-300"
              onClick={(event) => handleSystemBrowserLinkClick(logsUrl, event)}
            >
              {tr.spendLogs}
            </a>
          )}
        </p>
      )}

      {isEditMode && (
        <p className="px-0.5 text-[10px] text-neutral-400">Granted credits · {daysBack}d models</p>
      )}
    </div>
  );
}
