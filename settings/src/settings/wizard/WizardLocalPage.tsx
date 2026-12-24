import { Fragment, useEffect, useState } from "react";

import { formatT } from "@pm/shared/i18n";
import { useT } from "@/i18n/I18nContext";
import { Checkbox } from "@/components/ui/checkbox";
import { HubResultRow } from "@pm/shared/components/settings/HgModelsTab";
import type { SettingsRpcClient } from "@pm/shared/settings/hostRpc";
import {
  hasGpuWithoutLlamaRuntime,
  parseHgMachineCaps,
  type HgMachineCaps,
} from "@pm/shared/settings/hgModelCatalog";
import {
  discoverPopularGguf,
  parseHgDiscoverResult,
  type HgDiscoverResult,
  type HgDiscoverSuggestion,
} from "@pm/shared/settings/hgDiscover";
import { useHgModelsDownload } from "@pm/shared/settings/useHgModelsDownload";
import { useHgRepoInspect } from "@pm/shared/settings/useHgRepoInspect";

import type { WizardDraft } from "./types";

type Rpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

const LOCAL_PRESET_NAME = "local";

function formatGb(value: number): string {
  return value.toFixed(value >= 10 ? 1 : 2);
}

function machineLine(machine: HgMachineCaps, tr: ReturnType<typeof useT>): string {
  const parts: string[] = [];
  if (machine.gpuName) parts.push(machine.gpuName);
  if (machine.gpuTotalGb > 0) parts.push(formatT(tr.hgMachineGpu, formatGb(machine.gpuTotalGb)));
  if (machine.sysMemTotalGb > 0) parts.push(formatT(tr.hgMachineRam, formatGb(machine.sysMemTotalGb)));
  if (machine.acceleration.llamaCuda) parts.push(tr.hgMachineCuda);
  else if (machine.acceleration.llamaVulkan) parts.push(tr.hgMachineVulkan);
  else if (machine.acceleration.metal) parts.push(tr.hgMachineMetal);
  else parts.push(tr.hgMachineCpu);
  return parts.join(" · ");
}

function suggestionLine(row: HgDiscoverSuggestion): string {
  return [`${row.paramsB.toFixed(1)}B`, row.verdict, row.native].filter(Boolean).join(" · ");
}

export type WizardLocalPick = {
  repoId: string;
  aliasOrRepo: string;
  variant: string;
};

/** Start the quants chosen in the wizard. Each start returns before the file finishes. */
export async function startWizardLocalDownloads(rpc: Rpc, picks: WizardLocalPick[]) {
  for (const pick of picks) {
    const aliasOrRepo = pick.aliasOrRepo.trim() || pick.repoId.trim();
    const variant = pick.variant.trim();
    if (!aliasOrRepo || !variant) continue;
    await rpc("hgDownloadStart", { aliasOrRepo, variant });
  }
}

export function WizardLocalPage({
  draft,
  busy,
  rpc,
  host,
  existingNames,
  onDraft,
}: {
  draft: WizardDraft;
  busy: boolean;
  rpc: Rpc;
  host: SettingsRpcClient;
  existingNames: string[];
  onDraft: (draft: WizardDraft) => void;
}) {
  const tr = useT();
  const exists = existingNames.some((name) => name.trim().toLowerCase() === LOCAL_PRESET_NAME);
  const [machine, setMachine] = useState<HgMachineCaps | null>(null);
  const [result, setResult] = useState<HgDiscoverResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [installedRepos, setInstalledRepos] = useState<Set<string>>(new Set());
  const hg = useHgModelsDownload(host, { autoRefresh: false });
  const { rowCard } = useHgRepoInspect({
    fetchCard: hg.fetchCard,
    probeRepo: (repoId) => hg.probeRepo(repoId, { keepResults: true }),
    variants: hg.variants,
    selectedRepo: hg.selectedRepo,
    machine,
    busy: busy || hg.busy,
    error: hg.error,
    onDownload: (_repoId, aliasOrRepo, variant) => {
      const key = aliasOrRepo.trim();
      if (!key || !variant.trim()) return;
      const picks = { ...(draft.localPicks ?? {}) };
      if (picks[key]?.variant === variant) delete picks[key];
      else picks[key] = { aliasOrRepo: key, variant };
      onDraft({ ...draft, localPicks: picks });
    },
    onCancel: () => {},
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setLoadError("");
      const capsRaw = await rpc<unknown>("settingsMachineCaps").catch(() => null);
      const caps = parseHgMachineCaps(capsRaw);
      if (cancelled) return;
      setMachine(caps);
      const request = {
        gpuTotalGb: caps?.gpuTotalGb ?? 0,
        metal: caps?.acceleration.metal === true,
        sysMemGb: caps?.sysMemTotalGb ?? 0,
        contextTokens: 8192,
        scan: 40,
      };
      let discovered = parseHgDiscoverResult(await rpc<unknown>("hgDiscover", request).catch(() => null));
      if (!discovered) {
        try {
          discovered = await discoverPopularGguf(request);
        } catch (err) {
          if (!cancelled) {
            setLoadError(err instanceof Error ? err.message : tr.hgDiscoverEmpty);
            setLoading(false);
          }
          return;
        }
      }
      if (cancelled) return;
      setResult(discovered);
      const local = await rpc<{ entries?: { repoId?: string; complete?: boolean }[] }>("settingsHgLocalStatus").catch(
        () => ({ entries: [] as { repoId?: string; complete?: boolean }[] }),
      );
      if (cancelled) return;
      setInstalledRepos(new Set(
        (local.entries ?? [])
          .filter((entry) => entry.complete !== false && entry.repoId)
          .map((entry) => String(entry.repoId).toLowerCase()),
      ));
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [rpc, tr.hgDiscoverEmpty]);

  const noCudaVram = !!machine && machine.gpuTotalGb <= 0 && !machine.acceleration.llamaCuda;
  const suggestions = result?.suggestions ?? [];

  return (
    <section className="pm-provider-card pm-wizard-card">
      <h2>{tr.tabWizardLocal}</h2>
      <p className="pm-wizard-lead">{tr.wizardLocalHelp}</p>
      <p className="pm-wizard-lead">
        {machine ? machineLine(machine, tr) : tr.modelsLoadingMachine}
        {machine && hasGpuWithoutLlamaRuntime(machine) ? ` · ${tr.hgMachineNoGpuRuntime}` : ""}
      </p>
      {noCudaVram ? <p className="pm-error">{tr.wizardLocalNoVram}</p> : null}
      <div className="pm-wizard-list">
        <div className="pm-wizard-row">
          <Checkbox
            checked={exists || draft.localPreset}
            disabled={busy || exists}
            onCheckedChange={(value) => onDraft({ ...draft, localPreset: value === true })}
          />
          <span />
          <span className="pm-wizard-copy">
            <span className="pm-wizard-name">{tr.wizardLocalPreset}</span>
            {exists ? <span className="pm-wizard-lead">{tr.wizardPresetExists}</span> : null}
          </span>
          <span />
        </div>
      </div>
      {loadError ? <p className="pm-error">{loadError}</p> : null}
      {loading ? (
        <p className="pm-wizard-scan">
          <span className="pm-wizard-spin" aria-hidden="true" />
          {tr.hgDiscover}
        </p>
      ) : null}
      {!loading && result && suggestions.length ? (
        <p className="pm-wizard-lead">
          {formatT(tr.hgDiscoverHint, formatGb(result.usableGb), Math.round(result.contextTokens / 1000))}
        </p>
      ) : null}
      {!loading && !loadError && !suggestions.length ? <p className="pm-wizard-scan">{tr.hgDiscoverEmpty}</p> : null}
      {suggestions.length ? (
        <div className="pm-wizard-list">
          {suggestions.map((row, index) => {
            const installed = installedRepos.has(row.repoId.toLowerCase());
            const pick = draft.localPicks?.[row.repoId];
            const meta = [
              suggestionLine(row),
              installed ? tr.modelsInstalled : pick?.variant,
            ].filter(Boolean).join(" · ");
            return (
              <Fragment key={row.repoId}>
                {index > 0 ? <hr className="pm-wizard-rule" /> : null}
                <HubResultRow
                  title={row.repoId}
                  repoId={row.repoId}
                  meta={meta}
                  metaClassName={row.tight ? "text-amber-700 dark:text-amber-300" : ""}
                  busy={busy || hg.busy}
                  tr={tr}
                  {...rowCard(row.repoId)}
                  selectedVariant={installed ? undefined : pick?.variant}
                />
              </Fragment>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
