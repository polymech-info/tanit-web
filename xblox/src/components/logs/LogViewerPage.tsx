import React from "react";
import LogsPage, { type LogsPageProps } from "./LogsPage";

export type LogViewerPageProps = Omit<LogsPageProps, "sourceFilter" | "title"> & {
  source?: string;
  title?: string;
};

/**
 * Focused XBlox event viewer.
 *
 * The old copied page assumed server/admin log files. XBlox currently produces
 * runtime `ExecutionEvent` objects, with the builtin `log` block emitting
 * `{ kind: "log", data: { level, message } }`. This wrapper keeps the
 * single-source drill-in use case while staying ready for future event kinds.
 */
export default function LogViewerPage({ source = "log", title, ...props }: LogViewerPageProps) {
  return (
    <LogsPage
      {...props}
      sourceFilter={source}
      title={title ?? (source === "log" ? "XBlox Log Block" : `XBlox ${source} Events`)}
      emptyMessage={props.emptyMessage ?? `No ${source === "log" ? "log block" : source} events yet.`}
    />
  );
}
