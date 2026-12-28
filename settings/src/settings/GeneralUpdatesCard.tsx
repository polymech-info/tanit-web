import { useEffect, useState } from "react";
import { useT, formatT } from "@pm/shared/i18n/I18nContext";
import { Select } from "@pm/shared/components/Select";
import { ExternalLink } from "@pm/shared/components/ExternalLink";
import { Checkbox } from "@/components/ui/checkbox";
import { SettingsMarkdown } from "@/settings/SettingsMarkdown";

export type UpdateRelease = {
  version?: string;
  tag?: string;
  name?: string;
  notes?: string;
  published_at?: string;
  url?: string;
  prerelease?: boolean;
};

export type UpdateStatusReply = {
  supported?: boolean;
  store?: boolean;
  cliPresent?: boolean;
  root?: string;
};

export type UpdateReport = {
  ready?: boolean;
  ok?: boolean;
  action?: string;
  backend?: string;
  product?: string;
  repo?: string;
  current_version?: string;
  latest_version?: string;
  newest_version?: string;
  notes?: string;
  releases?: UpdateRelease[];
  update_available?: boolean;
  force?: boolean;
  allow_downgrade?: boolean;
  asset?: string;
  asset_url?: string;
  stage_dir?: string;
  root?: string;
  reason?: string;
  error?: string;
  install_kind?: string;
};

export type UpdateProgressReply = {
  phase?: string;
  step?: string;
  received?: number;
  total?: number;
  percent?: number;
  message?: string;
  stage_dir?: string;
  asset?: string;
  asset_url?: string;
  root?: string;
  paused?: boolean;
  cancellable?: boolean;
};

type Rpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

type Phase = "idle" | "checking" | "ready" | "downloading" | "paused" | "staged" | "restarting";

type CheckFlags = {
  force?: boolean;
  allowDowngrade?: boolean;
  version?: string;
};

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0)
    return "0 B";
  if (value < 1024)
    return `${Math.round(value)} B`;
  if (value < 1024 * 1024)
    return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function compareVersions(a: string, b: string): number {
  const left = a.replace(/^v/i, "").split(".").map((part) => Number(part));
  const right = b.replace(/^v/i, "").split(".").map((part) => Number(part));
  const n = Math.max(left.length, right.length);
  for (let i = 0; i < n; i += 1) {
    const lv = left[i] || 0;
    const rv = right[i] || 0;
    if (lv !== rv)
      return lv < rv ? -1 : 1;
  }
  return 0;
}

function versionLabel(version: string, current: string, newest: string, currentText: string, latestText: string): string {
  const marks: string[] = [];
  if (current && version === current)
    marks.push(currentText);
  if (newest && version === newest)
    marks.push(latestText);
  return marks.length ? `${version} (${marks.join(", ")})` : version;
}

function githubRepo(repo: string | undefined, product: string | undefined, backend: string | undefined): string {
  if (repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo))
    return repo;
  if (backend && backend !== "github")
    return "";
  return product === "tanit-viewer" ? "polymech-info/tanit-viewer" : "polymech-info/tanit-chat";
}

function githubReleaseUrl(repo: string, release: UpdateRelease | undefined, version: string): string {
  if (release?.url && release.url.startsWith("https://github.com/"))
    return release.url;
  const tag = release?.tag || (version ? `v${version.replace(/^v/i, "")}` : "");
  if (!repo || !tag)
    return "";
  return `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`;
}

function mergeReport(prev: UpdateReport | null, next: UpdateReport): UpdateReport {
  return {
    ...prev,
    ...next,
    releases: next.releases?.length ? next.releases : prev?.releases,
    notes: next.notes || prev?.notes,
    newest_version: next.newest_version || prev?.newest_version,
    current_version: next.current_version || prev?.current_version,
    repo: next.repo || prev?.repo,
    product: next.product || prev?.product,
    backend: next.backend || prev?.backend,
    root: next.root || prev?.root,
  };
}

function MetaValue({ label, value }: { label: string; value: string }) {
  if (!value)
    return null;
  return (
    <div className="pm-row">
      <label>{label}</label>
      <p className="m-0 min-w-0 break-all pt-1 text-[12px] leading-5 text-zinc-800 dark:text-zinc-100">
        {value}
      </p>
    </div>
  );
}

export function GeneralUpdatesCard({ rpc }: { rpc: Rpc }) {
  const tr = useT();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [report, setReport] = useState<UpdateReport | null>(null);
  const [progress, setProgress] = useState<UpdateProgressReply | null>(null);
  const [error, setError] = useState("");
  const [force, setForce] = useState(false);
  const [root, setRoot] = useState("");
  const [selectedVersion, setSelectedVersion] = useState("");

  const busy = phase === "checking" || phase === "downloading" || phase === "paused" || phase === "restarting";
  const showTransfer = busy || phase === "staged";

  async function loadStatus() {
    try {
      const status = await rpc<UpdateStatusReply>("settingsUpdateStatus");
      setSupported(status.supported === true);
      if (status.root)
        setRoot(status.root);
      return status.supported === true;
    } catch (e) {
      setSupported(false);
      setError(e instanceof Error ? e.message : tr.updatesFailed);
      return false;
    }
  }

  async function sendControl(op: "pause" | "resume" | "cancel") {
    try {
      await rpc("settingsUpdateControl", { op });
      if (op === "pause")
        setPhase("paused");
      if (op === "resume")
        setPhase("downloading");
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.updatesFailed);
    }
  }

  function requestFlags(flags: CheckFlags = {}) {
    const version = flags.version ?? selectedVersion;
    const current = report?.current_version || "";
    const older = Boolean(version && current && compareVersions(version, current) < 0);
    return {
      force: flags.force ?? force,
      allowDowngrade: flags.allowDowngrade ?? older,
      version,
    };
  }

  async function check(flags: CheckFlags = {}) {
    const next = requestFlags(flags);
    setError("");
    setProgress(null);
    setPhase("checking");
    try {
      const reply = await rpc<UpdateReport>("settingsUpdateCheck", next);
      setReport((prev) => mergeReport(prev, reply));
      if (reply.root)
        setRoot(reply.root);
      const versions = (reply.releases || []).map((item) => item.version || "").filter(Boolean);
      const fallback = reply.latest_version || reply.newest_version || "";
      setSelectedVersion((current) => {
        if (next.version && versions.includes(next.version))
          return next.version;
        if (current && versions.includes(current))
          return current;
        return fallback;
      });
      if (reply.reason === "cancelled") {
        setPhase("idle");
        setError(tr.updatesCancelled);
        return;
      }
      setPhase(reply.reason === "staged" ? "staged" : "ready");
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : tr.updatesFailed);
    }
  }

  async function download() {
    setError("");
    setPhase("downloading");
    try {
      const next = await rpc<UpdateReport>("settingsUpdateStage", requestFlags());
      setReport((prev) => mergeReport(prev, next));
      if (next.reason === "cancelled") {
        setPhase("ready");
        setError(tr.updatesCancelled);
        return;
      }
      setPhase("staged");
    } catch (e) {
      const message = e instanceof Error ? e.message : tr.updatesFailed;
      setPhase("ready");
      setError(message === "update cancelled" ? tr.updatesCancelled : message);
    }
  }

  async function waitForHelper(): Promise<UpdateReport> {
    const deadline = Date.now() + 30 * 60 * 1000;
    while (Date.now() < deadline) {
      const result = await rpc<UpdateReport>("settingsUpdateResult");
      if (result.ready)
        return result;
      await new Promise((resolve) => window.setTimeout(resolve, 400));
    }
    throw new Error(tr.updatesFailed);
  }

  async function restart() {
    setError("");
    setPhase("restarting");
    try {
      const next = await rpc<UpdateReport>("settingsUpdateApply", requestFlags());
      setReport((prev) => mergeReport(prev, next));
      if (next.reason !== "restart_helper") {
        setPhase("staged");
        if (!next.ok)
          setError(next.error || tr.updatesFailed);
        return;
      }
      const result = await waitForHelper();
      if (!result.ok) {
        setPhase("staged");
        setError(result.error || result.reason || tr.updatesFailed);
      }
    } catch (e) {
      setPhase("staged");
      setError(e instanceof Error ? e.message : tr.updatesFailed);
    }
  }

  useEffect(() => {
    void (async () => {
      if (await loadStatus())
        await check();
    })();
    // First paint only: status then a quiet check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!busy)
      return;
    let cancelled = false;
    const tick = async () => {
      try {
        const next = await rpc<UpdateProgressReply>("settingsUpdateProgress");
        if (cancelled)
          return;
        setProgress(next);
        if (next.paused)
          setPhase("paused");
        else if (phase === "paused" && next.phase && next.phase !== "paused")
          setPhase("downloading");
      } catch {
        // Progress is best-effort while the CLI is still running.
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 400);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [busy, rpc, phase]);

  if (supported !== true)
    return null;

  const current = report?.current_version || "";
  const target = selectedVersion || report?.latest_version || "";
  const newest = report?.newest_version || report?.latest_version || "";
  const sameVersion = Boolean(current && target && current === target);
  const older = Boolean(current && target && compareVersions(target, current) < 0);
  const newer = Boolean(current && target && compareVersions(target, current) > 0);
  const canDownload = Boolean(target && (newer || older || (sameVersion && force)));
  const percent = Math.max(0, Math.min(100, progress?.percent ?? 0));
  const stageDir = (showTransfer && (progress?.stage_dir || report?.stage_dir)) || "";
  const asset = (showTransfer && (progress?.asset || report?.asset)) || "";
  const installRoot = report?.root || root;
  const received = progress?.received ?? 0;
  const total = progress?.total ?? 0;
  const releases = report?.releases || [];
  const selectedRelease = releases.find((item) => item.version === target);
  const notes = selectedRelease?.notes || (report?.latest_version === target ? report?.notes : "") || "";
  const repo = githubRepo(report?.repo, report?.product, report?.backend);
  const releaseUrl = githubReleaseUrl(repo, selectedRelease, target);
  const releasesUrl = repo ? `https://github.com/${repo}/releases` : "";
  const versionOptions = releases
    .filter((item) => item.version)
    .map((item) => ({
      value: item.version as string,
      label: versionLabel(
        item.version as string,
        current,
        newest,
        tr.updatesVersionCurrent,
        tr.updatesVersionLatest,
      ),
    }));

  let status = tr.updatesIdle;
  if (phase === "paused") status = tr.updatesPaused;
  else if (phase === "checking") status = progress?.message || tr.updatesChecking;
  else if (phase === "downloading") status = progress?.message || tr.updatesDownloading;
  else if (phase === "restarting") status = progress?.message || tr.updatesRestarting;
  else if (phase === "staged") status = formatT(tr.updatesStaged, target || current);
  else if (older) status = formatT(tr.updatesOlder, target, current);
  else if (report?.reason === "newer_local") status = formatT(tr.updatesNewerLocal, current, newest || target);
  else if (newer || report?.update_available === true) status = formatT(tr.updatesAvailable, target);
  else if (sameVersion || report) status = tr.updatesCurrent;

  return (
    <section className="pm-provider-card" style={{ marginTop: 12 }}>
      <h3 className="m-0 text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
        {tr.updatesTitle}
      </h3>
      <p className="pm-row-help">{tr.updatesHelp}</p>
      <MetaValue label={tr.updatesInstalled} value={current} />
      {versionOptions.length ? (
        <div className="pm-row">
          <label htmlFor="pm-update-version">{tr.updatesVersion}</label>
          <div className="grid min-w-0 gap-1">
            <Select
              id="pm-update-version"
              value={target}
              disabled={busy}
              options={versionOptions}
              onChange={(value) => {
                setSelectedVersion(value);
                setForce(false);
                void check({ version: value, force: false });
              }}
            />
            {releaseUrl || releasesUrl ? (
              <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-[12px] leading-5">
                {releaseUrl ? (
                  <ExternalLink href={releaseUrl} className="pm-custom-meta-link">
                    {tr.updatesGithubRelease}
                  </ExternalLink>
                ) : null}
                {releasesUrl ? (
                  <ExternalLink href={releasesUrl} className="pm-custom-meta-link">
                    {tr.updatesGithubReleases}
                  </ExternalLink>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      <p className="m-0 mt-2 text-[12px] leading-5 text-zinc-700 dark:text-zinc-200" aria-live="polite">
        {status}
      </p>
      {target ? (
        <div className="mt-2">
          <p className="m-0 text-[12px] font-medium text-zinc-600 dark:text-zinc-300">{tr.updatesNotes}</p>
          {notes ? (
            <div className="mt-1 max-h-40 overflow-y-auto">
              <SettingsMarkdown markdown={notes} hrefBase={releaseUrl || undefined} className="text-[12px]" />
            </div>
          ) : (
            <p className="m-0 mt-1 text-[12px] leading-5 text-zinc-800 dark:text-zinc-100">
              {tr.updatesNotesEmpty}
            </p>
          )}
        </div>
      ) : null}
      {busy ? (
        <div className="mt-2 grid gap-1">
          <div
            className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={tr.updatesProgress}
          >
            <div
              className="h-full rounded-full bg-zinc-800 transition-[width] dark:bg-zinc-100"
              style={{ width: `${percent}%` }}
            />
          </div>
          {total > 0 ? (
            <p className="m-0 text-[12px] leading-5 text-zinc-600 dark:text-zinc-300">
              {formatT(tr.updatesBytes, formatBytes(received), formatBytes(total))}
            </p>
          ) : null}
        </div>
      ) : null}
      {showTransfer && (asset || stageDir || installRoot) ? (
        <div className="mt-1">
          <MetaValue label={tr.updatesAsset} value={asset} />
          <MetaValue label={tr.updatesStageDir} value={stageDir} />
          <MetaValue label={tr.updatesRoot} value={installRoot} />
        </div>
      ) : null}
      {error ? (
        <p className="m-0 mt-2 text-[12px] leading-5 text-red-700 dark:text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      {sameVersion ? (
        <div className="pm-row pm-row--check mt-2">
          <label htmlFor="pm-update-force">{tr.updatesForce}</label>
          <Checkbox
            id="pm-update-force"
            checked={force}
            disabled={busy}
            onCheckedChange={(value: boolean | "indeterminate") => {
              const next = value === true;
              setForce(next);
              void check({ force: next });
            }}
          />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" className="btn h-8" disabled={busy} onClick={() => void check()}>
          {tr.updatesCheck}
        </button>
        {canDownload && phase !== "staged" && phase !== "restarting" ? (
          <button
            type="button"
            className="btn h-8 pm-btn-primary"
            disabled={busy}
            onClick={() => void download()}
          >
            {tr.updatesDownload}
          </button>
        ) : null}
        {phase === "staged" ? (
          <button
            type="button"
            className="btn h-8 pm-btn-primary"
            disabled={busy}
            onClick={() => void restart()}
          >
            {tr.updatesRestart}
          </button>
        ) : null}
        {phase === "downloading" || phase === "checking" ? (
          <button type="button" className="btn h-8" onClick={() => void sendControl("pause")}>
            {tr.updatesPause}
          </button>
        ) : null}
        {phase === "paused" ? (
          <button type="button" className="btn h-8 pm-btn-primary" onClick={() => void sendControl("resume")}>
            {tr.updatesResume}
          </button>
        ) : null}
        {busy && phase !== "restarting" ? (
          <button type="button" className="btn h-8" onClick={() => void sendControl("cancel")}>
            {tr.updatesCancel}
          </button>
        ) : null}
      </div>
    </section>
  );
}
