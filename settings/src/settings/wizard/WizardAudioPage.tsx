import { Fragment, useEffect, useRef, useState } from "react";

import { formatT } from "@pm/shared/i18n";
import { useT } from "@/i18n/I18nContext";
import { Checkbox } from "@/components/ui/checkbox";
import {
  parseHgMachineCaps,
  type HgMachineCaps,
} from "@pm/shared/settings/hgModelCatalog";
import { DEFAULT_MODEL_VFS_GLOB, DEFAULT_MODEL_VFS_MOUNT } from "@pm/shared/settings/modelCatalog";
import { formatVfsBytes, type VfsLocalStatusReply, type VfsRemoteListEntry, type VfsRemoteListReply } from "@pm/shared/settings/vfsRemoteList";

import {
  wizardVoiceBasename,
  type WizardDraft,
} from "./types";

type Rpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

type VoiceRow = {
  file: string;
  remotePath: string;
  bytes: number;
  installed: boolean;
};

function isWhisperBin(path: string): boolean {
  return /ggml-.*\.bin$/i.test(wizardVoiceBasename(path));
}

function rowsFromRemote(entries: VfsRemoteListEntry[]): VoiceRow[] {
  const seen = new Set<string>();
  const remoteRows: VoiceRow[] = [];
  for (const entry of entries) {
    if (entry.kind === "directory") continue;
    const remotePath = entry.path || entry.name;
    if (!remotePath || !isWhisperBin(remotePath)) continue;
    const key = remotePath.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    remoteRows.push({
      file: wizardVoiceBasename(remotePath),
      remotePath,
      bytes: entry.bytes || 0,
      installed: false,
    });
  }
  remoteRows.sort((a, b) => a.file.localeCompare(b.file));
  return remoteRows;
}

function formatGb(value: number): string {
  return value.toFixed(value >= 10 ? 1 : 2);
}

function machineLine(machine: HgMachineCaps, tr: ReturnType<typeof useT>): string {
  const parts: string[] = [];
  if (machine.gpuName) parts.push(machine.gpuName);
  if (machine.gpuTotalGb > 0) parts.push(formatT(tr.hgMachineGpu, formatGb(machine.gpuTotalGb)));
  if (machine.sysMemTotalGb > 0) parts.push(formatT(tr.hgMachineRam, formatGb(machine.sysMemTotalGb)));
  parts.push(machine.acceleration.llamaCuda ? tr.hgMachineCuda : tr.wizardAudioCpu);
  return parts.join(" · ");
}

/** Whisper GPU is ggml-cuda. Vulkan, Metal, or a bare GPU still run on CPU. */
function whisperHasCuda(machine: HgMachineCaps | null): boolean {
  return machine?.acceleration.llamaCuda === true;
}

/** tiny and base stay usable on CPU. small and larger do not. */
function whisperCpuLight(file: string): boolean {
  const slash = Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
  const base = (slash >= 0 ? file.slice(slash + 1) : file).toLowerCase();
  return /^ggml-(tiny|base|mini)([.-]|$)/.test(base);
}

function whisperSuitability(
  file: string,
  machine: HgMachineCaps | null,
  tr: ReturnType<typeof useT>,
): string {
  if (!machine || whisperHasCuda(machine)) return "";
  return whisperCpuLight(file) ? tr.wizardAudioCpuSlow : tr.wizardAudioNeedsCuda;
}

export function WizardAudioPage({
  draft,
  busy,
  rpc,
  onDraft,
}: {
  draft: WizardDraft;
  busy: boolean;
  rpc: Rpc;
  onDraft: (draft: WizardDraft) => void;
}) {
  const tr = useT();
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const onDraftRef = useRef(onDraft);
  onDraftRef.current = onDraft;
  const trRef = useRef(tr);
  trRef.current = tr;
  const [machine, setMachine] = useState<HgMachineCaps | null>(null);
  const [rows, setRows] = useState<VoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setLoadError("");
      const caps = await rpc<unknown>("settingsMachineCaps").catch(() => null);
      if (!cancelled) setMachine(parseHgMachineCaps(caps));
      let listed: VfsRemoteListReply;
      try {
        listed = await rpc<VfsRemoteListReply>("settingsModelsRemoteList", {
          mount: DEFAULT_MODEL_VFS_MOUNT,
          pattern: DEFAULT_MODEL_VFS_GLOB,
        });
      } catch (err) {
        if (!cancelled) {
          setRows([]);
          setLoadError(err instanceof Error ? err.message : trRef.current.modelsEmptyRemote);
          setLoading(false);
        }
        return;
      }
      const remoteRows = rowsFromRemote(listed.entries ?? []);
      if (cancelled) return;
      setRows(remoteRows);
      setLoading(false);
      const local = remoteRows.length
        ? await rpc<VfsLocalStatusReply>("settingsModelsLocalStatus", {
            mount: DEFAULT_MODEL_VFS_MOUNT,
            paths: remoteRows.map((row) => row.remotePath),
          }).catch(() => ({ entries: [] as VfsLocalStatusReply["entries"] }))
        : { entries: [] as VfsLocalStatusReply["entries"] };
      const installed = new Set(
        (local.entries ?? []).filter((entry) => entry.installed).map((entry) => entry.path.toLowerCase()),
      );
      const next = remoteRows.map((row) => ({
        ...row,
        installed: installed.has(row.remotePath.toLowerCase()),
      }));
      if (cancelled) return;
      setRows(next);
      const current = draftRef.current;
      const voice = { ...current.voice };
      let changed = false;
      for (const row of next) {
        if (row.remotePath in voice) continue;
        voice[row.remotePath] = false;
        changed = true;
      }
      if (changed) onDraftRef.current({ ...current, voice });
    })();
    return () => {
      cancelled = true;
    };
  }, [rpc]);

  const checked = (remotePath: string, installed: boolean) => {
    if (installed) return true;
    if (remotePath in draft.voice) return draft.voice[remotePath];
    return false;
  };

  return (
    <section className="pm-provider-card pm-wizard-card">
      <h2>{tr.tabWizardAudio}</h2>
      <p className="pm-wizard-lead">{tr.wizardAudioHelp}</p>
      <p className="pm-wizard-lead">
        {machine ? machineLine(machine, tr) : tr.modelsLoadingMachine}
      </p>
      {machine && !whisperHasCuda(machine) ? (
        <p className="pm-wizard-lead text-amber-700 dark:text-amber-300">{tr.wizardAudioNoCuda}</p>
      ) : null}
      {loadError ? <p className="pm-error">{loadError}</p> : null}
      {loading ? (
        <p className="pm-wizard-scan">
          <span className="pm-wizard-spin" aria-hidden="true" />
          {tr.modelsLoadingRemote}
        </p>
      ) : null}
      {!loading && !loadError && !rows.length ? <p className="pm-wizard-scan">{tr.modelsEmptyRemote}</p> : null}
      <div className="pm-wizard-list">
        {rows.map((row, index) => {
          const on = checked(row.remotePath, row.installed);
          const size = row.bytes > 0 ? formatVfsBytes(row.bytes) : "";
          const fit = whisperSuitability(row.file, machine, tr);
          return (
            <Fragment key={row.remotePath}>
              {index > 0 ? <hr className="pm-wizard-rule" /> : null}
              <div className="pm-wizard-row">
                <Checkbox
                  checked={on || row.installed}
                  disabled={busy || row.installed}
                  onCheckedChange={(value) => onDraft({
                    ...draft,
                    voice: { ...draft.voice, [row.remotePath]: value === true },
                  })}
                />
                <span />
                <span className="pm-wizard-copy">
                  <span className="pm-wizard-name">{row.file}</span>
                  {fit ? <span className="pm-wizard-lead text-amber-700 dark:text-amber-300">{fit}</span> : null}
                </span>
                <span className="pm-wizard-aside">
                  {size ? <span className="pm-wizard-lead">{size}</span> : null}
                  {row.installed ? <span className="pm-wizard-lead">{tr.modelsInstalled}</span> : null}
                </span>
              </div>
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
