import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HardDrive } from "lucide-react";

import { formatT, useT } from "@/i18n/I18nContext";
import { WinfspRequirementNote } from "../RequirementLinkNote";
import type { PairedDevice } from "./deviceGrants";
import { deviceLabel } from "./deviceGrants";

type Rpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

type DriveBytes = {
  total?: number;
  free?: number;
  available?: number;
  used?: number;
  known?: boolean;
};

type DriveSpace = {
  synthetic?: boolean;
  bytes?: DriveBytes;
  mounts?: {
    peer?: string;
    mount?: string;
    label?: string;
    error?: string;
    bytes?: DriveBytes;
  }[];
};

export type DriveStatus = {
  present?: boolean;
  running?: boolean;
  letter?: string;
  preferred?: string;
  homeLetter?: string;
  homeRunning?: boolean;
  peer?: string;
  mount?: string;
  free?: string[];
  occupied?: string[];
  exe?: string;
  space?: DriveSpace;
};

type Props = {
  rpc: Rpc;
  selected: PairedDevice | null;
};

function letterOf(value: string | undefined): string {
  const raw = String(value ?? "").trim().toUpperCase();
  const ch = raw.replace(/[^A-Z]/g, "").charAt(0);
  return ch || "";
}

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function DeviceDriveCard({ rpc, selected }: Props) {
  const tr = useT();
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [letter, setLetter] = useState("T");
  const [peerOnly, setPeerOnly] = useState(false);
  const [includeHome, setIncludeHome] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedIdRef = useRef<string | null>(selected?.id ?? null);
  useEffect(() => {
    selectedIdRef.current = selected?.id ?? null;
  }, [selected?.id]);

  const refresh = useCallback(
    async (quiet = false, includeSpace = true) => {
      if (!quiet) setBusy(true);
      try {
        const data = await rpc<DriveStatus>("settingsDriveStatus", { space: includeSpace });
        setStatus(data ?? {});
        const preferred = letterOf(data?.preferred) || letterOf(data?.letter) || "T";
        setLetter((current) => {
          if (data?.running && letterOf(data.letter)) return letterOf(data.letter);
          if (current && !(data?.occupied ?? []).includes(current)) return current;
          return preferred;
        });
        if (data?.running && data.peer && selectedIdRef.current && data.peer === selectedIdRef.current) setPeerOnly(true);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : tr.devicesDriveFailed);
      } finally {
        if (!quiet) setBusy(false);
      }
    },
    [rpc, tr.devicesDriveFailed],
  );

  useEffect(() => {
    // Defer drive status & space probes so the device tree renders first.
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void (async () => {
        await refresh(true, false);
        if (!cancelled) {
          window.setTimeout(() => {
            if (!cancelled) void refresh(true, true);
          }, 250);
        }
      })();
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!status?.running && !status?.homeRunning) return;
    const timer = window.setInterval(() => {
      void refresh(true, true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [status?.running, status?.homeRunning, refresh]);

  const occupied = useMemo(() => new Set((status?.occupied ?? []).map((row) => letterOf(row))), [status]);
  const choices = useMemo(() => {
    const rows: { value: string; occupied: boolean; ours: boolean }[] = [];
    for (let i = 0; i < 26; ++i) {
      const value = String.fromCharCode(65 + i);
      if (value === "A" || value === "B") continue;
      const ours = !!status?.running && letterOf(status.letter) === value;
      const taken = occupied.has(value) && !ours;
      rows.push({ value, occupied: taken, ours });
    }
    return rows;
  }, [occupied, status]);

  const space = status?.space;
  const total = Number(space?.bytes?.total ?? 0);
  const available = Number(space?.bytes?.available ?? space?.bytes?.free ?? 0);
  const usedRatio =
    total > 0 ? Math.min(1, Math.max(0, (total - Math.min(available, total)) / total)) : 0;
  const showSpace = total > 0;

  const phoneUp = !!status?.running && !!letterOf(status?.letter);
  const homeUp = !!status?.homeRunning && !!letterOf(status?.homeLetter);
  const homeLetter = useMemo(() => {
    const live = letterOf(status?.homeLetter);
    if (homeUp && live && live !== letter) return live;
    const suggested = live && live !== letter && !occupied.has(live) ? live : "";
    if (suggested) return suggested;
    const free = new Set((status?.free ?? []).map((row) => letterOf(row)));
    for (let i = 25; i >= 3; --i) {
      const value = String.fromCharCode(65 + i);
      if (value === letter) continue;
      if (free.has(value)) return value;
    }
    return "";
  }, [homeUp, letter, occupied, status]);
  const loaded = status !== null;
  const present = !!status?.present;
  const phoneTaken = occupied.has(letter) && !(phoneUp && letterOf(status?.letter) === letter);
  const homeTaken = includeHome && !!homeLetter && occupied.has(homeLetter)
    && !(homeUp && letterOf(status?.homeLetter) === homeLetter);
  const needsPhone = !phoneUp;
  const needsHome = includeHome && !homeUp;
  const canConnect = loaded && present && !busy && !!letter && !phoneTaken
    && !homeTaken && (needsPhone || needsHome) && (!includeHome || !!homeLetter);
  const peerId = peerOnly && selected && !selected.revoked ? selected.id : "";
  const connected = phoneUp || homeUp;

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<DriveStatus>("settingsDriveStart", {
        letter,
        peer: peerId || undefined,
        cms: includeHome,
        home: includeHome,
        homeLetter: includeHome ? homeLetter : undefined,
      });
      setStatus(data ?? {});
      const next = letterOf(data?.letter) || letter;
      setLetter(next);
      await refresh(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr.devicesDriveFailed);
      await refresh(true);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      const data = await rpc<DriveStatus>("settingsDriveStop");
      setStatus(data ?? {});
    } catch (err) {
      setError(err instanceof Error ? err.message : tr.devicesDriveFailed);
      await refresh(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pm-device-drive-card pm-device-perm-card is-wide" aria-label={tr.devicesDriveTitle}>
      <div className="pm-device-drive-head">
        <HardDrive className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="m-0 font-semibold leading-tight">{tr.devicesDriveTitle}</h3>
          <p className="m-0 mt-0.5 leading-snug text-muted-foreground">{tr.devicesDriveHelp}</p>
          <WinfspRequirementNote text={tr.svcDriveWinfspNote} linkLabel={tr.svcDriveWinfspLink} />
        </div>
        {connected ? (
          <span className="pm-device-status-pill is-paired shrink-0">
            {formatT(
              tr.devicesDriveConnected,
              [
                phoneUp ? `${letterOf(status?.letter) || letter}:` : "",
                homeUp ? `home ${letterOf(status?.homeLetter)}:` : "",
              ].filter(Boolean).join(" · "),
            )}
          </span>
        ) : null}
      </div>

      {loaded && !present ? (
        <p className="pm-grants-toolbar-hint m-0">{tr.devicesDriveMissing}</p>
      ) : null}

      {showSpace ? (
        <div className="pm-device-drive-space" aria-label={tr.devicesDriveSpace}>
          <div className="pm-device-drive-space-meta">
            <span>{tr.devicesDriveSpace}</span>
            <span>
              {formatT(tr.devicesDriveSpaceFree, formatBytes(available), formatBytes(total))}
            </span>
          </div>
          <div
            className="pm-device-drive-space-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(usedRatio * 100)}
          >
            <span style={{ width: `${usedRatio * 100}%` }} />
          </div>
          {space?.synthetic ? (
            <p className="pm-grants-toolbar-hint m-0">{tr.devicesDriveSpaceSynthetic}</p>
          ) : null}
        </div>
      ) : null}

      <div className="pm-device-drive-row">
        <label className="pm-device-drive-letter-label" htmlFor="pm-device-drive-letter">
          {tr.devicesDriveLetter}
        </label>
        <select
          id="pm-device-drive-letter"
          className="h-8 min-w-[4.5rem] rounded-md border border-input bg-background px-2"
          value={letter}
          disabled={busy || phoneUp || !present}
          onChange={(event) => setLetter(letterOf(event.currentTarget.value))}
        >
          {choices.map((row) => (
            <option key={row.value} value={row.value} disabled={row.occupied}>
              {`${row.value}:${row.occupied ? " (in use)" : ""}`}
            </option>
          ))}
        </select>

        <label className="pm-custom-check-field cursor-pointer">
          <input
            type="checkbox"
            checked={includeHome}
            disabled={busy || homeUp}
            onChange={(event) => setIncludeHome(event.currentTarget.checked)}
          />
          <span>
            {homeLetter ? `${tr.devicesDriveHome} (${homeLetter}:)` : tr.devicesDriveHome}
          </span>
        </label>

        <label className="pm-custom-check-field cursor-pointer">
          <input
            type="checkbox"
            checked={peerOnly}
            disabled={busy || phoneUp || !selected || !!selected.revoked}
            onChange={(event) => setPeerOnly(event.currentTarget.checked)}
          />
          <span>
            {peerOnly && selected && !selected.revoked
              ? `${tr.devicesDrivePeerOnly} (${deviceLabel(selected)})`
              : tr.devicesDriveAll}
          </span>
        </label>

        <div className="pm-device-drive-actions">
          {connected ? (
            <button type="button" className="btn h-8" disabled={busy} onClick={() => void disconnect()}>
              {tr.devicesDriveDisconnect}
            </button>
          ) : null}
          {needsPhone || needsHome ? (
            <button
              type="button"
              className="btn h-8 pm-btn-primary"
              disabled={!canConnect}
              onClick={() => void connect()}
            >
              {tr.devicesDriveConnect}
            </button>
          ) : null}
        </div>
      </div>

      {error ? <p className="pm-error m-0">{error}</p> : null}
    </section>
  );
}
