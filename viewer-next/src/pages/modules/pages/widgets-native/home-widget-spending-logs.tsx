import { useMemo } from "react";
import { useT } from "@pm/shared/i18n/I18nContext";
import {
  DEFAULT_UPDATE_INTERVAL_MIN,
  fmtUsd,
  useAiGatewaySpendLogs,
  useWidgetPoll,
} from "./home-widget-spending-shared";
import {
  CopyActions,
  SPEND_PAGE_SIZE,
  SpendTable,
  TablePager,
  fmtWhen,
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
  maxItems?: number;
  updateIntervalMin?: number;
  isEditMode?: boolean;
}

export function HomeWidgetSpendingLogs({
  title = "Recent Spend",
  daysBack = 30,
  maxItems = SPEND_PAGE_SIZE,
  updateIntervalMin = DEFAULT_UPDATE_INTERVAL_MIN,
  isEditMode,
}: Props) {
  const tr = useT();
  const pageSize = Math.max(1, maxItems);
  const { loading, error, data, entries, refresh } = useAiGatewaySpendLogs({ daysBack, maxItems: pageSize });
  useWidgetPoll(refresh, updateIntervalMin);
  const source = data?.source ?? "logs";
  const table = useSpendTableState({
    pageSize,
    key: "time",
    dir: "desc",
    resetKey: `${daysBack}:${pageSize}:${entries.length}`,
  });

  const sorted = useMemo(
    () =>
      sortSpendRows(entries, table.sortKey, table.sortDir, (row, key) => {
        if (key === "model") return modelLabel(row.model || "(unknown)");
        if (key === "spend") return row.spend ?? 0;
        if (key === "tokens") return row.totalTokens ?? 0;
        return Date.parse(row.startTime || "") || 0;
      }),
    [entries, table.sortKey, table.sortDir],
  );
  const pages = spendPageCount(sorted.length, pageSize);
  const page = Math.min(table.page, pages);
  const visible = spendPageSlice(sorted, page, pageSize);

  const markdown = useMemo(() => {
    const lines = [
      `## ${title}`,
      "",
      `| ${tr.spendColTime} | ${tr.spendColModel} | ${tr.spendColSpend} | ${tr.spendColTokens} |`,
      "| --- | --- | ---: | ---: |",
    ];
    for (const row of sorted) {
      lines.push(
        `| ${row.startTime || "—"} | ${row.model || "(unknown)"} | ${fmtUsd(row.spend)} | ${row.totalTokens ?? 0} |`,
      );
    }
    if (sorted.length === 0) lines.push("| — | — | — | — |");
    return lines.join("\n");
  }, [sorted, title, tr.spendColModel, tr.spendColSpend, tr.spendColTime, tr.spendColTokens]);

  const json = useMemo(
    () =>
      JSON.stringify(
        {
          source,
          daysBack,
          page,
          pageSize,
          sortKey: table.sortKey,
          sortDir: table.sortDir,
          entries: sorted.map((row) => ({
            startTime: row.startTime ?? null,
            model: row.model ?? null,
            spend: row.spend ?? 0,
            totalTokens: row.totalTokens ?? 0,
            requestId: row.requestId || null,
          })),
        },
        null,
        2,
      ),
    [daysBack, page, pageSize, sorted, source, table.sortDir, table.sortKey],
  );

  return (
    <div className="flex flex-col gap-1.5 p-2">
      <div className="flex items-center gap-2 px-0.5">
        {title ? (
          <p className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-neutral-500">
            {title}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        {sorted.length > 0 ? (
          <CopyActions
            markdown={markdown}
            json={json}
            mdLabel={tr.spendCopyMarkdown}
            jsonLabel={tr.spendCopyJson}
          />
        ) : null}
      </div>

      {loading && entries.length === 0 && (
        <p className="px-1 py-3 text-center text-sm text-neutral-400">{tr.spendLoading}</p>
      )}
      {error && entries.length === 0 && (
        <p className="px-1 py-3 text-center text-sm text-amber-700 dark:text-amber-300">{error}</p>
      )}
      {!loading && entries.length === 0 && !error && (
        <p className="px-1 py-3 text-center text-sm text-neutral-400">
          {tr.spendLogsEmpty} ({daysBack}d)
        </p>
      )}

      {source === "activity" && data?.activity && (
        <p className="px-0.5 text-[11px] text-neutral-500">
          {tr.spendDailyRollup} · {fmtUsd(data.activity.totalSpend)} · {data.activity.apiRequests ?? 0} req
        </p>
      )}

      {visible.length > 0 && (
        <>
          <SpendTable
            columns={[
              { key: "time", label: tr.spendColTime, sort: "number" },
              { key: "model", label: tr.spendColModel, sort: "string" },
              { key: "spend", label: tr.spendColSpend, align: "right", sort: "number" },
              { key: "tokens", label: tr.spendColTokens, align: "right", sort: "number" },
            ]}
            sortKey={table.sortKey}
            sortDir={table.sortDir}
            onSort={table.onSort}
          >
            {visible.map((row, idx) => (
              <tr
                key={`${row.requestId || row.startTime || "row"}-${idx}`}
                className="border-b border-slate-200/60 last:border-b-0 dark:border-white/8"
              >
                <td className={`${td()} whitespace-nowrap text-neutral-500`}>{fmtWhen(row.startTime)}</td>
                <td className={`${td()} max-w-[8rem] truncate`} title={row.model || ""}>
                  {modelLabel(row.model || "(unknown)")}
                </td>
                <td className={td("right")}>{fmtUsd(row.spend)}</td>
                <td className={td("right")}>{(row.totalTokens ?? 0).toLocaleString()}</td>
              </tr>
            ))}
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
      )}

      {isEditMode && (
        <p className="px-0.5 text-[10px] text-neutral-400">
          Last {daysBack}d · {pageSize} / page
        </p>
      )}
    </div>
  );
}
