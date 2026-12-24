export type SearchIndexProgressState = {
  taskId: string;
  running: boolean;
  status: string;
  done: number;
  total: number;
  lastPath: string;
  lastFileStatus: string;
  error: string;
  stats?: Record<string, unknown>;
  events: Array<{
    label: string;
    path?: string;
    status?: string;
  }>;
};

type SearchIndexProgressProps = {
  progress: SearchIndexProgressState;
};

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function compactPath(path: string): string {
  return path.split(/[\\/]+/).filter(Boolean).slice(-4).join("/") || path;
}

export function SearchIndexProgress({ progress }: SearchIndexProgressProps) {
  const total = progress.total > 0 ? progress.total : 0;
  const done = total > 0 ? Math.min(progress.done, total) : progress.done;
  const pct = total > 0 ? Math.round((done / total) * 100) : progress.running ? 5 : 0;
  const stats = progress.stats || {};

  return (
    <section id="search-index-progress" className="pm-search-index-progress">
      <div className="pm-search-index-progress-head">
        <div>
          <div className="pm-search-card-title">Index Progress</div>
          {progress.status ? <div id="search-index-status" className="pm-search-muted">{progress.status}</div> : null}
        </div>
        {progress.taskId ? (
          <div id="search-index-task-id" className="pm-search-muted">task: {progress.taskId}</div>
        ) : null}
      </div>

      <div className="pm-search-index-bar" aria-label="Index progress">
        <div
          id="search-index-progress-bar"
          className="pm-search-index-bar-fill"
          style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        />
      </div>
      <div id="search-index-progress-count" className="pm-search-muted">
        {total > 0 ? `${done} / ${total} files` : progress.running ? "Scanning files..." : "No indexing run yet"}
      </div>

      {progress.lastPath ? (
        <div id="search-index-last-path" className="pm-search-index-last" title={progress.lastPath}>
          {progress.lastFileStatus ? `${progress.lastFileStatus}: ` : null}{compactPath(progress.lastPath)}
        </div>
      ) : null}

      {progress.error ? <div id="search-index-error" className="pm-search-index-error">{progress.error}</div> : null}

      <div className="pm-search-index-stats" id="search-index-stats">
        {[
          ["candidates", asNumber(stats.candidate_files)],
          ["indexed", asNumber(stats.indexed_files)],
          ["unchanged", asNumber(stats.unchanged_files)],
          ["skipped", asNumber(stats.skipped_files)],
          ["chunks", asNumber(stats.indexed_chunks)],
          ["fingerprints", asNumber(stats.fingerprinted_units)],
        ].map(([label, value]) => (
          <span key={label}>{label}: {value ?? "-"}</span>
        ))}
      </div>

      {progress.events.length ? (
        <ol className="pm-search-index-events" aria-label="Recent index events">
          {progress.events.slice(0, 5).map((event, index) => (
            <li id={`search-index-event-${index}`} key={`${event.label}-${event.path || ""}-${index}`}>
              {event.label}
              {event.status ? ` ${event.status}` : ""}
              {event.path ? ` ${compactPath(event.path)}` : ""}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
