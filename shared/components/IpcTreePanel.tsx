import { useState } from "react";

import { Checkbox } from "./ui/checkbox";
import type { IpcLoadedModel, IpcTreeRow } from "../web/hostBridge";
export type { IpcTreeRow } from "../web/hostBridge";

export type IpcTreePanelLabels = {
  title: string;
  empty: string;
  loading: string;
  itemSingular: string;
  itemPlural: string;
  showOrphaned: string;
  cleanUp: string;
  refresh: string;
  selectRow: string;
  pid: string;
  unknown: string;
  orphaned: string;
  actions: string;
  stopInstance: string;
  activeRuns: string;
  cancelRun: string;
  kindUi: string;
  kindCli: string;
  kindXblox: string;
  kindDaemon: string;
  kindAssistant: string;
  kindLlmAgent: string;
  kindNode: string;
  detailsTitle: string;
  status: string;
  statusRunning: string;
  statusOrphaned: string;
  type: string;
  started: string;
  folder: string;
  install: string;
  executable: string;
  helpers: string;
  runningWork: string;
  sessions: string;
  loadedModels: string;
  stopModel: string;
  services: string;
  stopService: string;
  modelPath: string;
  provider: string;
  technicalDetails: string;
  endpoint: string;
  thisApp: string;
  variables: string;
  commandLine: string;
  arguments: string;
  copy: string;
  copied: string;
};

type CliArg = { name: string; value: string; flag: boolean };

// Split a command line into tokens, honouring "double" and 'single' quotes.
function tokenizeCmdline(line: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) != null) out.push(m[1] ?? m[2] ?? m[3] ?? "");
  return out;
}

// Parse a CLI line into flag/value pairs (and positionals), shown like xblox
// scope vars. Best-effort: `--k v`, `--k=v`, bare `--flag`, and positionals.
function parseCliArgs(line: string): CliArg[] {
  const toks = tokenizeCmdline(line);
  let i = 1; // skip the executable
  while (i < toks.length && !toks[i].startsWith("-")) i++; // skip subcommand path
  const args: CliArg[] = [];
  for (; i < toks.length; i++) {
    const t = toks[i];
    if (t.startsWith("-")) {
      const eq = t.indexOf("=");
      if (t.startsWith("--") && eq > 0) {
        args.push({ name: t.slice(0, eq).replace(/^-+/, ""), value: t.slice(eq + 1), flag: false });
      } else if (i + 1 < toks.length && !toks[i + 1].startsWith("-")) {
        args.push({ name: t.replace(/^-+/, ""), value: toks[++i], flag: false });
      } else {
        args.push({ name: t.replace(/^-+/, ""), value: "", flag: true });
      }
    } else {
      args.push({ name: "", value: t, flag: false });
    }
  }
  return args;
}

type Props = {
  rows: IpcTreeRow[];
  selected: number;
  busy?: boolean;
  actionBusy?: boolean;
  actionMessage?: string | null;
  error?: string | null;
  generatedUnixMs?: number | null;
  hiddenOrphaned?: number;
  showOrphaned?: boolean;
  labels: IpcTreePanelLabels;
  onSelect: (index: number) => void;
  onShowOrphanedChange?: (checked: boolean) => void;
  onRefresh?: () => void;
  onPrune?: () => void;
  onStopInstance?: (row: IpcTreeRow) => void;
  onCancelRun?: (row: IpcTreeRow, runId: number | string) => void;
  onStopModel?: (row: IpcTreeRow, model: IpcLoadedModel) => void;
  onStopService?: (row: IpcTreeRow, service: IpcLoadedModel) => void;
};

function printableRunId(value: unknown): number | string | null {
  if (typeof value === "number" || typeof value === "string") return value;
  return null;
}

function count(value: unknown[] | undefined): number {
  return Array.isArray(value) ? value.length : 0;
}

function partitionActivityResources(row: IpcTreeRow | null): {
  models: IpcLoadedModel[];
  services: IpcLoadedModel[];
} {
  const models: IpcLoadedModel[] = [];
  const services: IpcLoadedModel[] = [...(row?.services ?? [])];
  for (const item of row?.loadedModels ?? []) {
    if (item.kind === "mcp") services.push(item);
    else models.push(item);
  }
  return { models, services };
}

function basename(path: string | undefined): string {
  if (!path) return "";
  const clean = path.replace(/[\\/]+$/, "");
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || clean;
}

function formatTime(ms: number | undefined): string {
  return typeof ms === "number" && ms > 0 ? new Date(ms).toLocaleTimeString() : "";
}

function kindLabel(kind: string | undefined, labels: IpcTreePanelLabels): string {
  switch (kind) {
    case "ui": return labels.kindUi;
    case "cli": return labels.kindCli;
    case "xblox": return labels.kindXblox;
    case "daemon": return labels.kindDaemon;
    case "assistant": return labels.kindAssistant;
    case "llm-agent": return labels.kindLlmAgent;
    case "node": return labels.kindNode;
    default: return labels.unknown;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function formatVar(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function fmtNumber(value: unknown, digits = 1): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "";
}

function fmtMs(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "";
  return value >= 1000 ? `${(value / 1000).toFixed(1)}s` : `${Math.round(value)}ms`;
}

function formatLabel(template: string, value: string | number): string {
  return template.replace(/\{0\}/g, String(value));
}

function StatusPill({ orphaned, labels }: { orphaned?: boolean; labels: IpcTreePanelLabels }) {
  return orphaned ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      {labels.statusOrphaned}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      {labels.statusRunning}
    </span>
  );
}

function ModelStatusPill({ kind, status }: { kind?: string; status: string }) {
  if (kind !== "llama-text") return <span>{status}</span>;
  const busy = status.toLowerCase() === "busy";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5  font-medium ${
        busy
          ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300"
          : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${busy ? "bg-red-500" : "bg-emerald-500"}`} />
      {status}
    </span>
  );
}

function VarValue({ value }: { value: unknown }) {
  if (value == null || value === "")
    return <span className="text-slate-300 dark:text-slate-600">—</span>;
  const t = typeof value;
  if (t === "number")
    return <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{String(value)}</span>;
  if (t === "boolean")
    return <span className="font-mono text-violet-600 dark:text-violet-400">{String(value)}</span>;
  if (t === "string")
    return <span className="font-mono text-slate-600 dark:text-slate-300">{value as string}</span>;
  let txt = "";
  try { txt = JSON.stringify(value); } catch { txt = ""; }
  return <span className="font-mono text-sky-700 dark:text-sky-400">{txt}</span>;
}

function StopIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
      <rect x="3" y="3" width="10" height="10" rx="2" />
    </svg>
  );
}

function CopyButton({ text, label, copiedLabel }: { text: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  const onCopy = () => {
    const done = () => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); };
    try {
      if (navigator?.clipboard?.writeText) void navigator.clipboard.writeText(text).then(done, () => {});
      else done();
    } catch { /* clipboard unavailable */ }
  };
  return (
    <button
      type="button"
      title={copied ? copiedLabel : label}
      aria-label={copied ? copiedLabel : label}
      onClick={onCopy}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5  font-medium text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
    >
      {copied ? (
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-emerald-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3.5 8.5l3 3 6-6.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M3.5 10.5h-1v-8h8v1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {copied ? copiedLabel : label}
    </button>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 py-1.5 first:border-t-0 dark:border-slate-800">
      <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
      <span className="truncate text-right text-sm text-slate-700 dark:text-slate-200" title={value}>{value}</span>
    </div>
  );
}

export function IpcTreePanel({
  rows,
  selected,
  busy,
  actionBusy,
  actionMessage,
  error,
  generatedUnixMs,
  hiddenOrphaned = 0,
  showOrphaned = false,
  labels,
  onSelect,
  onShowOrphanedChange,
  onRefresh,
  onPrune,
  onStopInstance,
  onCancelRun,
  onStopModel,
  onStopService,
}: Props) {
  const groups = new Map<string, Array<{ row: IpcTreeRow; index: number }>>();
  rows.forEach((row, index) => {
    const kind = row.kind || "unknown";
    const list = groups.get(kind) ?? [];
    list.push({ row, index });
    groups.set(kind, list);
  });
  const orderedGroups = Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));

  const current = rows[selected] ?? null;
  const runIds = current?.runIds?.map(printableRunId).filter((v): v is number | string => v != null) ?? [];
  const helpers = count(current?.agents);
  const sessions = count(current?.xbloxSessions);
  const { models: loadedModels, services } = partitionActivityResources(current);

  return (
    <div className="pm-activity-shell">
      <div className="pm-activity-head">
        <div className="min-w-0 pr-2">
          <h1 className="pm-section-title">{labels.title}</h1>
          <p className="muted">
            {busy ? labels.loading : `${rows.length} ${rows.length === 1 ? labels.itemSingular : labels.itemPlural}`}
            {generatedUnixMs ? ` · ${new Date(generatedUnixMs).toLocaleTimeString()}` : ""}
          </p>
        </div>
        <div className="pm-activity-actions">
          {hiddenOrphaned > 0 && onShowOrphanedChange ? (
            <label className="pm-activity-check">
              <Checkbox
                checked={showOrphaned}
                onCheckedChange={(value: boolean | "indeterminate") => onShowOrphanedChange(value === true)}
              />
              {formatLabel(labels.showOrphaned, hiddenOrphaned)}
            </label>
          ) : null}
          {onPrune ? (
            <button type="button" className="btn" onClick={onPrune} disabled={busy || actionBusy}>
              {labels.cleanUp}
            </button>
          ) : null}
          {onRefresh ? (
            <button type="button" className="btn" onClick={onRefresh} disabled={busy}>
              {labels.refresh}
            </button>
          ) : null}
        </div>
      </div>
      {error ? (
        <div className="pm-activity-error">
          {error}
        </div>
      ) : null}
      <div className="grid min-h-0 flex-1 grid-cols-[10rem_1fr] overflow-hidden sm:grid-cols-[13rem_1fr]">
      {/* Tree */}
      <div className="min-h-0 overflow-y-auto border-r border-slate-200 py-1 dark:border-slate-700">
        {rows.length === 0 ? (
          <div className="p-4 text-sm text-slate-500 dark:text-slate-400">{busy ? labels.loading : labels.empty}</div>
        ) : (
          orderedGroups.map(([kind, items]) => (
            <div key={kind} className="mb-1">
              <div className="px-3 py-1  font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                {kindLabel(kind, labels)} <span className="font-normal">({items.length})</span>
              </div>
              {items.map(({ row, index }) => {
                const active = index === selected;
                const canStop = !!onStopInstance && !row.orphaned && !row.self;
                return (
                  <div
                    key={`${row.id ?? "row"}-${index}`}
                    className={`flex w-full items-center transition-colors ${
                      active
                        ? "bg-violet-100 dark:bg-violet-900/40"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <button
                      type="button"
                      className={`flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-3 text-left text-sm ${
                        active ? "font-medium text-violet-900 dark:text-violet-100" : "text-slate-700 dark:text-slate-300"
                      }`}
                      onClick={() => onSelect(index)}
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${row.orphaned ? "bg-amber-500" : "bg-emerald-500"}`}
                      />
                      <span className="min-w-0 flex-1 truncate">{row.commandLabel || basename(row.installRoot) || basename(row.cwd) || kindLabel(row.kind, labels)}</span>
                      {partitionActivityResources(row).services.length > 0 ? (
                        <span className="shrink-0 text-[10px] uppercase tracking-wide text-emerald-600 dark:text-emerald-300">MCP</span>
                      ) : null}
                      {row.self ? <span className="shrink-0 text-[10px] uppercase tracking-wide text-violet-500 dark:text-violet-300">{labels.thisApp}</span> : null}
                    </button>
                    {canStop ? (
                      <button
                        type="button"
                        title={labels.stopInstance}
                        aria-label={labels.stopInstance}
                        disabled={actionBusy}
                        onClick={(e) => { e.stopPropagation(); onStopInstance?.(row); }}
                        className="mr-1.5 shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-red-100 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                      >
                        <StopIcon />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Detail */}
      <div className="min-h-0 overflow-y-auto bg-slate-50/60 p-4 dark:bg-slate-950/40">
        {!current ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400 dark:text-slate-500">
            {busy ? labels.loading : labels.selectRow}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100">{current.commandLabel || kindLabel(current.kind, labels)}</h3>
                  {current.self ? (
                    <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-violet-700 dark:bg-violet-900/50 dark:text-violet-200">
                      {labels.thisApp}
                    </span>
                  ) : null}
                </div>
                <p className="truncate text-sm text-slate-500 dark:text-slate-400" title={current.installRoot || current.cwd}>{current.commandLabel ? kindLabel(current.kind, labels) : (basename(current.installRoot) || basename(current.cwd))}</p>
              </div>
              <StatusPill orphaned={current.orphaned} labels={labels} />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white px-3 py-1 dark:border-slate-700 dark:bg-slate-900">
              {formatTime(current.startedUnixMs) ? <MetaRow label={labels.started} value={formatTime(current.startedUnixMs)} /> : null}
              {current.installRoot ? <MetaRow label={labels.install} value={current.installRoot} /> : null}
              {current.exe ? <MetaRow label={labels.executable} value={current.exe} /> : null}
              {current.cwd ? <MetaRow label={labels.folder} value={basename(current.cwd)} /> : null}
              {helpers === 0 ? <MetaRow label={labels.helpers} value={String(helpers)} /> : null}
              {runIds.length === 0 ? <MetaRow label={labels.runningWork} value={String(runIds.length)} /> : null}
              {sessions === 0 ? <MetaRow label={labels.sessions} value={String(sessions)} /> : null}
            </div>

            {current.cmdline ? (() => {
              const cliArgs = parseCliArgs(current.cmdline);
              return (
                <div className="space-y-2">
                  {cliArgs.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.arguments} ({cliArgs.length})</div>
                      <div className="overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-800/40">
                        {cliArgs.map((arg, i) => (
                          <div
                            key={`${arg.name}-${i}`}
                            className={`flex items-baseline gap-3 px-2.5 py-1 text-xs ${i > 0 ? "border-t border-slate-100/80 dark:border-slate-800/80" : ""}`}
                          >
                            <span className="w-28 shrink-0 truncate font-medium text-slate-500 dark:text-slate-400" title={arg.name || undefined}>
                              {arg.name || "·"}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-right" title={arg.flag ? "true" : arg.value}>
                              <VarValue value={arg.flag ? true : arg.value} />
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.commandLine}</div>
                      <CopyButton text={current.cmdline} label={labels.copy} copiedLabel={labels.copied} />
                    </div>
                    <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100">{current.cmdline}</pre>
                  </div>
                </div>
              );
            })() : null}

            {helpers > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.helpers} ({helpers})</div>
                {(current.agents ?? []).map((agent, i) => {
                  const a = asRecord(agent);
                  const title = str(a.model) || kindLabel(str(a.kind) || "assistant", labels) || labels.helpers;
                  const task = str(a.prompt);
                  return (
                    <div key={str(a.id) || i} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                      <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{title}</div>
                      {task ? <div className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{task}</div> : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {runIds.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.activeRuns} ({runIds.length})</div>
                {runIds.map((runId, i) => (
                  <div key={String(runId)} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                    <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{labels.runningWork} {i + 1}</span>
                    {onCancelRun ? (
                      <button
                        type="button"
                        className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-950/40"
                        disabled={actionBusy}
                        onClick={() => onCancelRun(current, runId)}
                      >
                        {labels.cancelRun}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            {sessions > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.sessions} ({sessions})</div>
                {(current.xbloxSessions ?? []).map((session, i) => {
                  const s = asRecord(session);
                  const title = str(s.label) || str(s.key) || labels.sessions;
                  const source = basename(str(s.source));
                  const cwd = basename(str(s.cwd));
                  const vars = asRecord(s.vars);
                  const varKeys = Object.keys(vars);
                  return (
                    <div key={str(s.key) || i} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                      <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{title}</div>
                      {source ? <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{source}</div> : null}
                      {cwd ? <div className="mt-1 flex items-baseline justify-between gap-3 text-xs"><span className="text-slate-400 dark:text-slate-500">{labels.folder}</span><span className="truncate text-slate-600 dark:text-slate-300" title={str(s.cwd)}>{cwd}</span></div> : null}
                      {varKeys.length > 0 ? (
                        <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                          <div className="mb-1.5  font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.variables} ({varKeys.length})</div>
                          <div className="overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-800/40">
                            {varKeys.map((name, i) => (
                              <div
                                key={name}
                                className={`flex items-baseline gap-3 px-2.5 py-1 text-xs ${i > 0 ? "border-t border-slate-100/80 dark:border-slate-800/80" : ""}`}
                              >
                                <span className="w-24 shrink-0 truncate font-medium text-slate-500 dark:text-slate-400" title={name}>{name}</span>
                                <span className="min-w-0 flex-1 truncate text-right" title={formatVar(vars[name])}>
                                  <VarValue value={vars[name]} />
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {services.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.services} ({services.length})</div>
                {services.map((service, i) => {
                  const name = service.name || service.kind || labels.services;
                  const status = service.status || labels.statusRunning;
                  const canStop = !!onStopService && !current.orphaned && service.stopSupported !== false && !!service.key;
                  return (
                    <div key={service.key || `${name}-${i}`} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{name}</div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            {service.kind ? <span>{service.kind}</span> : null}
                            <ModelStatusPill kind={service.kind} status={status} />
                          </div>
                        </div>
                        {canStop ? (
                          <button
                            type="button"
                            className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-950/40"
                            disabled={actionBusy}
                            onClick={() => onStopService?.(current, service)}
                          >
                            {labels.stopService}
                          </button>
                        ) : null}
                      </div>
                      {service.path ? (
                        <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                          <span className="shrink-0 text-slate-400 dark:text-slate-500">{labels.endpoint}</span>
                          <span className="truncate text-right font-mono text-slate-600 dark:text-slate-300" title={service.path}>{service.path}</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {loadedModels.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{labels.loadedModels} ({loadedModels.length})</div>
                {loadedModels.map((model, i) => {
                  const name = model.name || basename(model.path) || model.kind || labels.loadedModels;
                  const status = model.status || labels.statusRunning;
                  const canStop = !!onStopModel && !current.orphaned && model.stopSupported !== false && !!model.key;
                  const tokPerSec = fmtNumber(model.tokensPerSecond);
                  const totalTokPerSec = fmtNumber(model.totalTokensPerSecond);
                  const generationTime = fmtMs(model.generationMs);
                  const duration = fmtMs(model.durationMs);
                  return (
                    <div key={model.key || `${name}-${i}`} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{name}</div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            {model.kind ? <span>{model.kind}</span> : null}
                            <ModelStatusPill kind={model.kind} status={status} />
                            {model.provider ? <span>{labels.provider}: {model.provider}</span> : null}
                          </div>
                        </div>
                        {canStop ? (
                          <button
                            type="button"
                            className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-950/40"
                            disabled={actionBusy}
                            onClick={() => onStopModel?.(current, model)}
                          >
                            {labels.stopModel}
                          </button>
                        ) : null}
                      </div>
                      {tokPerSec || totalTokPerSec || model.promptTokens != null || model.completionTokens != null || generationTime || duration ? (
                        <div className="mt-2 grid grid-cols-2 gap-1 border-t border-slate-100 pt-2 text-xs dark:border-slate-800 sm:grid-cols-3">
                          {tokPerSec ? <span className="text-slate-500 dark:text-slate-400">tok/s <span className="font-mono text-slate-700 dark:text-slate-200">{tokPerSec}</span></span> : null}
                          {totalTokPerSec ? <span className="text-slate-500 dark:text-slate-400">total tok/s <span className="font-mono text-slate-700 dark:text-slate-200">{totalTokPerSec}</span></span> : null}
                          {model.completionTokens != null ? <span className="text-slate-500 dark:text-slate-400">out <span className="font-mono text-slate-700 dark:text-slate-200">{model.completionTokens}</span></span> : null}
                          {model.promptTokens != null ? <span className="text-slate-500 dark:text-slate-400">in <span className="font-mono text-slate-700 dark:text-slate-200">{model.promptTokens}</span></span> : null}
                          {generationTime ? <span className="text-slate-500 dark:text-slate-400">gen <span className="font-mono text-slate-700 dark:text-slate-200">{generationTime}</span></span> : null}
                          {duration ? <span className="text-slate-500 dark:text-slate-400">total <span className="font-mono text-slate-700 dark:text-slate-200">{duration}</span></span> : null}
                        </div>
                      ) : null}
                      {model.path ? (
                        <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                          <span className="shrink-0 text-slate-400 dark:text-slate-500">{labels.modelPath}</span>
                          <span className="truncate text-right font-mono text-slate-600 dark:text-slate-300" title={model.path}>{model.path}</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {current.orphaned ? null : (onStopInstance && !current.self ? (
              <div>
                <button
                  type="button"
                  className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40"
                  disabled={actionBusy}
                  onClick={() => onStopInstance(current)}
                >
                  {labels.stopInstance}
                </button>
              </div>
            ) : null)}

            {current.orphanReason ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                {current.orphanReason}
              </div>
            ) : null}
            {current.runIdsError ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                {current.runIdsError}
              </div>
            ) : null}
            {current.loadedModelsError ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                {current.loadedModelsError}
              </div>
            ) : null}
            {actionMessage ? <div className="text-xs text-slate-500 dark:text-slate-400">{actionMessage}</div> : null}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
