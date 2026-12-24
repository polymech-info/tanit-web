import { useEffect, useMemo, useState } from "react";
import { FolderOpen, RefreshCw, Trash2 } from "lucide-react";

import { SplitPane } from "@pm/shared/components/settings/SplitPane";
import { useConfirmDialog } from "@/components/ConfirmDialogProvider";
import { formatT, useT } from "@/i18n/I18nContext";
import { hostPost } from "@pm/shared/settings/hostRpc";
import {
  buildSessionInsight,
  formatSessionCost,
  formatSessionDuration,
  formatSessionTokens,
  type SessionInsight,
} from "@pm/shared/settings/sessionInsights";

type SessionRow = {
  id: string;
  title?: string;
  createdAt?: number;
  updatedAt?: number;
  entryCount?: number;
};

type StoreInfo = {
  backend: string;
  protection: string;
  root: string;
  maxSessions: number;
};

type Rpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

function formatSessionDate(value?: number): string {
  if (!value || !Number.isFinite(value)) return "";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function sessionLabel(session: SessionRow, untitled: string): string {
  return session.title?.trim() || untitled;
}

export function SessionsSettingsPanel({ rpc }: { rpc: Rpc }) {
  const tr = useT();
  const confirm = useConfirmDialog();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [storeInfo, setStoreInfo] = useState<StoreInfo | null>(null);
  const [query, setQuery] = useState("");
  const [keepLatest, setKeepLatest] = useState(20);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [insight, setInsight] = useState<SessionInsight | null>(null);
  const [insightBusy, setInsightBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const visibleSessions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return sessions;
    return sessions.filter((session) =>
      [session.title, session.id]
        .some((value) => String(value ?? "").toLocaleLowerCase().includes(needle)));
  }, [query, sessions]);

  const selected = sessions.find((session) => session.id === selectedId) ?? null;

  async function load() {
    setBusy(true);
    setError("");
    try {
      const [listReply, infoReply] = await Promise.all([
        rpc<{ sessions?: SessionRow[] }>("listChatSessions"),
        rpc<StoreInfo>("getChatSessionStoreInfo"),
      ]);
      const next = Array.isArray(listReply.sessions) ? listReply.sessions : [];
      setSessions(next);
      setStoreInfo(infoReply);
      setSelectedId((current) => {
        if (current && next.some((session) => session.id === current)) return current;
        return next[0]?.id ?? null;
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setInsight(null);
      setInsightBusy(false);
      return;
    }
    let cancelled = false;
    setInsightBusy(true);
    setError("");
    void rpc<{ session?: unknown }>("loadChatSession", { id: selectedId })
      .then((reply) => {
        if (cancelled) return;
        setInsight(buildSessionInsight(reply.session));
      })
      .catch((loadError) => {
        if (cancelled) return;
        setInsight(null);
        setError(loadError instanceof Error ? loadError.message : String(loadError));
      })
      .finally(() => {
        if (!cancelled) setInsightBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rpc, selectedId]);

  async function deleteSession(session: SessionRow) {
    const name = sessionLabel(session, tr.sessionsUntitled);
    if (!await confirm(`${tr.sessionsDeleteConfirm}\n\n${name}`, tr.sessionsDelete)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await rpc("deleteChatSession", { id: session.id });
      const next = sessions.filter((row) => row.id !== session.id);
      setSessions(next);
      if (selectedId === session.id) setSelectedId(next[0]?.id ?? null);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : String(deleteError));
    } finally {
      setBusy(false);
    }
  }

  async function pruneSessions() {
    const keep = Math.max(1, Math.floor(keepLatest));
    if (!await confirm(`${tr.sessionsPruneConfirm}\n\n${tr.sessionsKeepLatest}: ${keep}`, tr.sessionsPrune)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await rpc<{ sessionsRemoved?: number; documentsRemoved?: number }>(
        "pruneChatSessions",
        { keepLatest: keep },
      );
      setMessage(
        `${tr.sessionsPruned}: ${result.sessionsRemoved ?? 0} · ${tr.sessionsDocumentsRemoved}: ${result.documentsRemoved ?? 0}`,
      );
      await load();
    } catch (pruneError) {
      setError(pruneError instanceof Error ? pruneError.message : String(pruneError));
      setBusy(false);
    }
  }

  const report = insight && insight.id === selectedId ? insight : null;
  const costText = report ? formatSessionCost(report.cost) : "";
  const durationText = report ? formatSessionDuration(report.durationMs) : "";

  return (
    <div className="pm-catalog-panel">
      <div className="pm-catalog-toolbar">
        {storeInfo ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
            <span>{tr.sessionsBackend}: <span className="text-foreground">{storeInfo.backend}</span></span>
            <span>{tr.sessionsProtection}: <span className="text-foreground">{storeInfo.protection}</span></span>
            <span>{tr.sessionsMaximum}: <span className="text-foreground">{storeInfo.maxSessions}</span></span>
          </div>
        ) : (
          <p className="m-0 min-w-0 flex-1 text-sm text-muted-foreground">{tr.sessionsDescription}</p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{tr.sessionsKeepLatest}</span>
          <input
            className="h-9 w-20 rounded-md border border-input bg-background px-2 text-right outline-none "
            type="number"
            min={1}
            max={10000}
            value={keepLatest}
            onChange={(event) => setKeepLatest(Number(event.currentTarget.value) || 1)}
          />
        </label>
        <button className="btn" type="button" disabled={busy} onClick={() => void pruneSessions()}>
          {tr.sessionsPrune}
        </button>
      </div>

      {error ? (
        <p className="m-0 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="m-0 rounded-md border border-zinc-300 bg-background px-3 py-2 text-sm text-foreground">
          {message}
        </p>
      ) : null}

      <SplitPane
        autoSaveId="pm.settings.split.sessions"
        className="pm-custom-workbench pm-catalog-workbench"
        defaultSize={272}
        minSize={180}
        maxSize={480}
        ariaLabel={tr.splitTreeAria}
        title={tr.splitTreeTip}
        start={
        <div className="pm-custom-tree">
          <div className="pm-custom-tree-head">
            <strong>{tr.titleSessions}</strong>
            <span>{sessions.length}</span>
          </div>
          <input
            className="pm-custom-tree-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={tr.sessionsSearch}
            aria-label={tr.sessionsSearch}
          />
          <div className="pm-custom-tree-scroll">
            {visibleSessions.length === 0 ? (
              <div className="px-1.5 py-2 text-sm text-muted-foreground">
                {busy ? tr.loading : sessions.length === 0 ? tr.sessionsEmpty : tr.sessionsNoMatch}
              </div>
            ) : (
              visibleSessions.map((session) => (
                <div
                  key={session.id}
                  role="button"
                  tabIndex={0}
                  className={`pm-custom-tree-row item${selectedId === session.id ? " active" : ""}`}
                  onClick={() => setSelectedId(session.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedId(session.id);
                    }
                  }}
                >
                  <span className="pm-custom-tree-label">
                    <span className="pm-custom-tree-text">{sessionLabel(session, tr.sessionsUntitled)}</span>
                  </span>
                  <span className="pm-custom-node-meta pm-catalog-tree-meta">
                    <small>{session.entryCount ?? 0}</small>
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="pm-custom-tree-toolbar" aria-label={tr.titleSessions}>
            <button
              type="button"
              title={tr.sessionsRefresh}
              aria-label={tr.sessionsRefresh}
              disabled={busy}
              onClick={() => void load()}
            >
              <RefreshCw className={`size-3.5${busy ? " animate-spin" : ""}`} aria-hidden />
            </button>
            <button
              type="button"
              title={tr.sessionsOpenStore}
              aria-label={tr.sessionsOpenStore}
              disabled={!storeInfo?.root}
              onClick={() => storeInfo?.root && hostPost({ t: "hostShellExploreFolder", path: storeInfo.root })}
            >
              <FolderOpen className="size-3.5" aria-hidden />
            </button>
            <button
              type="button"
              title={tr.sessionsDelete}
              aria-label={tr.sessionsDelete}
              disabled={busy || !selected}
              onClick={() => selected && void deleteSession(selected)}
            >
              <Trash2 className="size-3.5" aria-hidden />
            </button>
          </div>
        </div>
        }
        end={
        <div className="pm-provider-card pm-custom-editor-pane pm-catalog-detail">
          {selected ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div>
                <h2 className="pm-catalog-detail-title">{sessionLabel(selected, tr.sessionsUntitled)}</h2>
                <p className="m-0 mt-1 text-[12px] text-muted-foreground">
                  {[
                    selected.updatedAt ? `${tr.sessionsUpdated} ${formatSessionDate(selected.updatedAt)}` : "",
                    selected.createdAt ? `${tr.sessionsCreated} ${formatSessionDate(selected.createdAt)}` : "",
                  ].filter(Boolean).join(" · ")}
                </p>
                <p className="m-0 mt-1 truncate font-mono text-[11px] text-muted-foreground" title={selected.id}>
                  {tr.sessionsId}: {selected.id}
                </p>
              </div>

              {insightBusy ? (
                <p className="m-0 text-sm text-muted-foreground">{tr.sessionsReportLoading}</p>
              ) : report ? (
                <>
                  <div className="pm-session-stats">
                    <div className="pm-session-stat">
                      <p className="pm-session-stat-value">{report.turnCount}</p>
                      <p className="pm-session-stat-label">{tr.sessionsTurns}</p>
                    </div>
                    <div className="pm-session-stat">
                      <p className="pm-session-stat-value">{formatSessionTokens(report.tokensIn)}</p>
                      <p className="pm-session-stat-label">{tr.sessionsTokensIn}</p>
                    </div>
                    <div className="pm-session-stat">
                      <p className="pm-session-stat-value">{formatSessionTokens(report.tokensOut)}</p>
                      <p className="pm-session-stat-label">{tr.sessionsTokensOut}</p>
                    </div>
                    {costText ? (
                      <div className="pm-session-stat">
                        <p className="pm-session-stat-value">{costText}</p>
                        <p className="pm-session-stat-label">{tr.sessionsCost}</p>
                      </div>
                    ) : null}
                    <div className="pm-session-stat">
                      <p className="pm-session-stat-value">{report.toolCount}</p>
                      <p className="pm-session-stat-label">{tr.sessionsTools}</p>
                    </div>
                    {durationText ? (
                      <div className="pm-session-stat">
                        <p className="pm-session-stat-value">{durationText}</p>
                        <p className="pm-session-stat-label">{tr.sessionsDuration}</p>
                      </div>
                    ) : null}
                  </div>

                  {report.provider || report.model ? (
                    <p className="m-0 text-sm text-muted-foreground">
                      {[
                        report.provider ? `${tr.sessionsProvider}: ${report.provider}` : "",
                        report.model ? `${tr.sessionsModel}: ${report.model}` : "",
                      ].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}

                  {report.tools.length ? (
                    <p className="m-0 text-sm text-muted-foreground">
                      {tr.sessionsTools}: {report.tools.join(", ")}
                    </p>
                  ) : null}

                  {report.turns.length ? (
                    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
                      {report.turns.map((turn) => {
                        const turnCost = formatSessionCost(turn.cost);
                        const turnDuration = formatSessionDuration(turn.durationMs);
                        return (
                          <article key={turn.index} className="pm-session-turn">
                            <header className="flex items-baseline justify-between gap-3">
                              <strong className="text-sm font-semibold">{formatT(tr.sessionsTurnN, turn.index)}</strong>
                              <span className="text-[12px] text-muted-foreground">
                                {[
                                  `${formatSessionTokens(turn.tokensIn)} / ${formatSessionTokens(turn.tokensOut)} ${tr.sessionsTokens}`,
                                  turnCost,
                                  turnDuration,
                                ].filter(Boolean).join(" · ")}
                              </span>
                            </header>
                            {turn.userText ? (
                              <p className="m-0 mt-1.5 text-sm leading-relaxed">{turn.userText}</p>
                            ) : null}
                            {turn.tools.length ? (
                              <p className="m-0 mt-1 text-[12px] text-muted-foreground">
                                {turn.tools.join(", ")}
                              </p>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="m-0 text-sm text-muted-foreground">{tr.sessionsNoReport}</p>
                  )}

                  {report.agentLogPaths.length ? (
                    <div className="flex flex-col gap-1">
                      <p className="m-0 text-[12px] text-muted-foreground">{tr.sessionsAgentLogs}</p>
                      {report.agentLogPaths.map((path) => (
                        <button
                          key={path}
                          className="max-w-full truncate border-0 bg-transparent p-0 text-left font-mono text-[11px] text-foreground underline-offset-2 hover:underline"
                          type="button"
                          title={path}
                          onClick={() => hostPost({ t: "hostShellOpenPath", path })}
                        >
                          {path}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="m-0 text-sm text-muted-foreground">{tr.sessionsReportFailed}</p>
              )}
            </div>
          ) : (
            <p className="m-0 text-sm text-muted-foreground">{tr.sessionsSelectHint}</p>
          )}
        </div>
        }
      />
    </div>
  );
}
