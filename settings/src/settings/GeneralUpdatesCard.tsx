import { useEffect, useState } from "react";
import { useT, formatT } from "@pm/shared/i18n/I18nContext";
import { Checkbox } from "@/components/ui/checkbox";

export type UpdateStatusReply = {
  supported?: boolean;
  store?: boolean;
  cliPresent?: boolean;
  root?: string;
};

export type UpdateReport = {
  ok?: boolean;
  action?: string;
  current_version?: string;
  latest_version?: string;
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

export function GeneralUpdatesCard({ rpc }: { rpc: Rpc }) {
  const tr = useT();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [report, setReport] = useState<UpdateReport | null>(null);
  const [progress, setProgress] = useState<UpdateProgressReply | null>(null);
  const [error, setError] = useState("");
  const [force, setForce] = useState(false);
  const [allowDowngrade, setAllowDowngrade] = useState(false);
  const [root, setRoot] = useState("");

  const busy = phase === "checking" || phase === "downloading" || phase === "paused" || phase === "restarting";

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

  async function check(flags: CheckFlags = {}) {
    const nextForce = flags.force ?? force;
    const nextAllowDowngrade = flags.allowDowngrade ?? allowDowngrade;
    setError("");
    setPhase("checking");
    try {
      const next = await rpc<UpdateReport>("settingsUpdateCheck", {
        force: nextForce,
        allowDowngrade: nextAllowDowngrade,
      });
      setReport(next);
      if (next.root)
        setRoot(next.root);
      if (next.reason === "cancelled") {
        setPhase("idle");
        setError(tr.updatesCancelled);
        return;
      }
      setPhase(next.reason === "staged" ? "staged" : "ready");
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : tr.updatesFailed);
    }
  }

  async function download() {
    setError("");
    setPhase("downloading");
    try {
      const next = await rpc<UpdateReport>("settingsUpdateStage", { force, allowDowngrade });
      setReport(next);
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

  async function restart() {
    setError("");
    setPhase("restarting");
    try {
      await rpc<UpdateReport>("settingsUpdateApply", { force, allowDowngrade });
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
  const latest = report?.latest_version || "";
  const available = report?.update_available === true;
  const sameVersion = Boolean(current && latest && current === latest);
  const olderRelease = report?.reason === "newer_local" || allowDowngrade;
  const percent = Math.max(0, Math.min(100, progress?.percent ?? 0));
  const stageDir = progress?.stage_dir || report?.stage_dir || "";
  const asset = progress?.asset || report?.asset || "";
  const installRoot = progress?.root || report?.root || root;
  const step = progress?.step || progress?.phase || "";
  const received = progress?.received ?? 0;
  const total = progress?.total ?? 0;

  let status = tr.updatesIdle;
  if (phase === "paused") status = tr.updatesPaused;
  else if (phase === "checking") status = progress?.message || tr.updatesChecking;
  else if (phase === "downloading") status = progress?.message || tr.updatesDownloading;
  else if (phase === "restarting") status = progress?.message || tr.updatesRestarting;
  else if (phase === "staged") status = formatT(tr.updatesStaged, latest || current);
  else if (report?.reason === "newer_local") status = formatT(tr.updatesNewerLocal, current, latest);
  else if (available) status = formatT(tr.updatesAvailable, latest);
  else if (report) status = tr.updatesCurrent;

  return (
    <section className="pm-provider-card" style={{ marginTop: 12 }}>
      <h3 className="m-0 text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
        {tr.updatesTitle}
      </h3>
      <p className="pm-row-help">{tr.updatesHelp}</p>
      {current ? (
        <div className="pm-row">
          <label>{tr.updatesInstalled}</label>
          <input readOnly value={current} />
        </div>
      ) : null}
      <p className="m-0 mt-2 text-[12px] leading-5 text-zinc-700 dark:text-zinc-200" aria-live="polite">
        {status}
      </p>
      {busy ? (
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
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
      ) : null}
      {busy || stageDir || asset ? (
        <div className="mt-2 space-y-1 text-[12px] leading-5 text-zinc-600 dark:text-zinc-300">
          {step ? (
            <div className="pm-row">
              <label>{tr.updatesStep}</label>
              <input readOnly value={step} />
            </div>
          ) : null}
          {total > 0 ? (
            <div className="pm-row">
              <label>{tr.updatesProgress}</label>
              <input readOnly value={formatT(tr.updatesBytes, formatBytes(received), formatBytes(total))} />
            </div>
          ) : null}
          {asset ? (
            <div className="pm-row">
              <label>{tr.updatesAsset}</label>
              <input readOnly value={asset} />
            </div>
          ) : null}
          {stageDir ? (
            <div className="pm-row">
              <label>{tr.updatesStageDir}</label>
              <input readOnly value={stageDir} />
            </div>
          ) : null}
          {installRoot ? (
            <div className="pm-row">
              <label>{tr.updatesRoot}</label>
              <input readOnly value={installRoot} />
            </div>
          ) : null}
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
      {olderRelease ? (
        <div className="pm-row pm-row--check mt-2">
          <label htmlFor="pm-update-downgrade">{tr.updatesAllowDowngrade}</label>
          <Checkbox
            id="pm-update-downgrade"
            checked={allowDowngrade}
            disabled={busy}
            onCheckedChange={(value: boolean | "indeterminate") => {
              const next = value === true;
              setAllowDowngrade(next);
              void check({ allowDowngrade: next });
            }}
          />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" className="btn h-8" disabled={busy} onClick={() => void check()}>
          {tr.updatesCheck}
        </button>
        {available && phase !== "staged" && phase !== "restarting" ? (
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
      {phase === "staged" ? <p className="pm-row-help">{tr.updatesRestartHelp}</p> : null}
      <p className="pm-row-help">{tr.updatesPolicyHelp}</p>
    </section>
  );
}
