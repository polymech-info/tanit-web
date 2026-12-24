import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";

import { useT, formatT } from "@pm/shared/i18n/I18nContext";
import { isHgCommandEnabled } from "@pm/shared/settings/featurePolicy";
import { hostPost, type SettingsRpcClient } from "@pm/shared/settings/hostRpc";
import {
  formatHgInstalledMeta,
  formatHgMmprojStatus,
} from "@pm/shared/settings/hgModelCatalog";
import { peekHfModelCard, plainHubDescription, type HfModelCard } from "@pm/shared/settings/hfHubSearch";
import { HfHubMetaCard } from "@pm/shared/components/settings/HfHubMetaCard";
import { hfModelPageUrl } from "@pm/shared/settings/hgModelCatalog";
import { catalogEntryForPath, formatModelBytes } from "@pm/shared/settings/modelCatalog";
import { ExternalLink } from "@pm/shared/components/ExternalLink";
import { useModelsDownload, type ModelAssetState } from "@pm/shared/settings/useModelsDownload";
import { useHgModelsDownload } from "@pm/shared/settings/useHgModelsDownload";
import {
  formatVfsGetUrl,
  formatVfsResourcePath,
  formatVfsViewUri,
} from "@pm/shared/settings/vfsPathUtils";
import { HgDownloadsList, HgModelsTab, HgRepoVariants } from "@pm/shared/components/settings/HgModelsTab";
import { Badge } from "@pm/shared/components/ui/badge";
import { Checkbox } from "@pm/shared/components/ui/checkbox";
import { Progress } from "@pm/shared/components/ui/progress";
import { CatalogDetailHead, CatalogWorkbench, type CatalogGroup } from "./CatalogWorkbench";

export type ModelsSettingsPanelProps = {
  host: SettingsRpcClient;
  renderMarkdown?: (markdown: string, hrefBase?: string) => ReactNode;
};

const GID_INSTALLED = "g:installed";
const GID_AVAILABLE = "g:available";
const GID_DOWNLOADS = "g:downloads";
const GID_HF = "g:huggingface";

function vfsId(id: string) {
  return `vfs:${id}`;
}
function hgInstId(id: string) {
  return `hgi:${id}`;
}
function hgCatId(alias: string) {
  return `hgc:${alias}`;
}
function hgDlId(key: string) {
  return `hgd:${key}`;
}

function vfsHfRepo(asset: { hfRepoId?: string; remotePath: string }) {
  return asset.hfRepoId || catalogEntryForPath(asset.remotePath)?.hfRepoId;
}

function PathLink({ path }: { path: string }) {
  if (!path) return <span className="font-mono text-xs text-muted-foreground">—</span>;
  return (
    <button
      className="max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left font-mono text-xs text-primary underline-offset-2 hover:underline focus-visible:outline-none "
      type="button"
      title={path}
      onClick={() => hostPost({ t: "hostShellExploreFolder", path })}
    >
      {path}
    </button>
  );
}

function assetSizeLabel(asset: ModelAssetState): string | null {
  if (asset.phase === "downloading") {
    const total = asset.bytesTotal ?? asset.remoteBytes;
    if (total > 0) return `${formatModelBytes(asset.bytesDone ?? 0)} / ${formatModelBytes(total)}`;
    if (asset.bytesDone) return formatModelBytes(asset.bytesDone);
  }
  if (asset.installed && asset.bytes > 0) return formatModelBytes(asset.bytes);
  if (asset.remoteBytes > 0) return formatModelBytes(asset.remoteBytes);
  if (asset.bytes > 0) return formatModelBytes(asset.bytes);
  return null;
}

function statusBadge(asset: ModelAssetState, tr: ReturnType<typeof useT>) {
  if (asset.phase === "downloading") return <Badge variant="secondary">{tr.modelsDownloading}</Badge>;
  if (asset.phase === "queued") return <Badge variant="outline">{tr.modelsQueued}</Badge>;
  if (asset.phase === "skipped") return <Badge variant="outline">{tr.modelsSkipped}</Badge>;
  if (asset.phase === "failed") return <Badge variant="destructive">{tr.modelsFailed}</Badge>;
  if (asset.installed) return <Badge>{tr.modelsInstalled}</Badge>;
  return <Badge variant="outline">{tr.modelsNotInstalled}</Badge>;
}

function isDownloadActivityPhase(phase: ModelAssetState["phase"]): boolean {
  return phase === "downloading" || phase === "queued" || phase === "failed";
}

function phaseBadge(phase: ModelAssetState["phase"], tr: ReturnType<typeof useT>): string | undefined {
  if (phase === "downloading") return tr.modelsDownloading;
  if (phase === "queued") return tr.modelsQueued;
  if (phase === "failed") return tr.modelsFailed;
  return undefined;
}

function HubCardText({
  text,
  hrefBase,
  renderMarkdown,
}: {
  text: string;
  hrefBase?: string;
  renderMarkdown?: (markdown: string, hrefBase?: string) => ReactNode;
}) {
  if (!text) return null;
  if (renderMarkdown) {
    return <div className="pm-catalog-detail-md">{renderMarkdown(text, hrefBase)}</div>;
  }
  return <p className="pm-catalog-detail-desc">{plainHubDescription(text)}</p>;
}

export function ModelsSettingsPanel({ host, renderMarkdown }: ModelsSettingsPanelProps) {
  const tr = useT();
  const hgEnabled = isHgCommandEnabled();
  const [overwrite, setOverwrite] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hgQuery, setHgQuery] = useState("");
  const [cardOpen, setCardOpen] = useState(false);
  const [cardText, setCardText] = useState("");
  const [cardMeta, setCardMeta] = useState<HfModelCard | null>(null);
  const [cardError, setCardError] = useState("");
  const [cardLoading, setCardLoading] = useState(false);
  const [variantsOpen, setVariantsOpen] = useState(false);
  const {
    modelsDir,
    vfsMount,
    serverUrl,
    remotePattern,
    probedListUrl,
    assets,
    busy,
    localLoading,
    remoteLoading,
    error,
    installedCount,
    downloadsCount,
    queueOrder,
    refreshLocal,
    refreshRemote,
    downloadAsset,
    downloadAll,
    cancelAsset,
    removeAsset,
  } = useModelsDownload(host, { autoRefresh: false });
  const hg = useHgModelsDownload(host, { autoRefresh: false });
  const {
    catalog: hgCatalog,
    installed: hgInstalled,
    variants: hgVariants,
    selectedRepo: hgSelectedRepo,
    machine: hgMachine,
    busy: hgBusy,
    error: hgError,
    refreshCatalog: refreshHgCatalog,
    refreshLocal: refreshHgLocal,
    refreshMachine: refreshHgMachine,
    loadingSource: hgLoadingSource,
    catalogLoading: hgCatalogLoading,
    localLoading: hgLocalLoading,
    probeRepo,
    loadLocalCard,
    downloadVariant,
    cancelVariant,
  } = hg;

  const hgDownloadVariants = useMemo(
    () => hgVariants.filter((variant) => variant.phase === "downloading" || variant.phase === "failed"),
    [hgVariants],
  );

  const installedAssets = useMemo(
    () => assets.filter((asset) => asset.installed && !isDownloadActivityPhase(asset.phase)),
    [assets],
  );
  const remoteAssets = useMemo(
    () => assets.filter((asset) => !asset.installed && !isDownloadActivityPhase(asset.phase)),
    [assets],
  );
  const downloadAssets = useMemo(() => {
    const active = assets.filter((asset) => isDownloadActivityPhase(asset.phase));
    const ordered = [
      ...active.filter((asset) => asset.phase === "downloading"),
      ...queueOrder
        .map((assetId) => active.find((asset) => asset.id === assetId))
        .filter((asset): asset is ModelAssetState => asset != null),
      ...active.filter((asset) => asset.phase === "failed" && !queueOrder.includes(asset.id)),
    ];
    const seen = new Set<string>();
    return ordered.filter((asset) => {
      if (seen.has(asset.id)) return false;
      seen.add(asset.id);
      return true;
    });
  }, [assets, queueOrder]);

  const totalDownloadsCount = downloadsCount + hgDownloadVariants.filter((variant) => variant.phase === "downloading").length;

  function branchOf(id: string | null): "installed" | "available" | "downloads" | "hf" | null {
    if (!id) return null;
    if (id === GID_INSTALLED) return "installed";
    if (id === GID_AVAILABLE) return "available";
    if (id === GID_DOWNLOADS) return "downloads";
    if (id === GID_HF || id.startsWith("hgi:") || id.startsWith("hgc:") || id.startsWith("hgr:") || id.startsWith("hgd:"))
      return "hf";
    if (id.startsWith("vfs:")) {
      const asset = assets.find((item) => vfsId(item.id) === id);
      if (!asset) return "installed";
      if (isDownloadActivityPhase(asset.phase)) return "downloads";
      return asset.installed ? "installed" : "available";
    }
    return null;
  }

  const selectedBranch = branchOf(selectedId);
  const sourceLabel = selectedBranch === "available" && remoteLoading
    ? tr.modelsLoadingRemote
    : selectedBranch === "installed" && localLoading
      ? tr.modelsLoadingLocal
      : selectedBranch === "hf" && hgCatalogLoading
        ? tr.modelsLoadingHfCatalog
        : selectedBranch === "hf" && hgLocalLoading
          ? tr.modelsLoadingHfLocal
          : selectedBranch === "hf" && hgLoadingSource === "machine"
            ? tr.modelsLoadingMachine
            : "";
  const treeBusy = busy || hgBusy;
  const branchLoading = selectedBranch === "installed"
    ? localLoading
    : selectedBranch === "available"
      ? remoteLoading
      : selectedBranch === "hf"
        ? hgCatalogLoading || hgLocalLoading
        : false;

  const ensureBranch = useCallback((branch: ReturnType<typeof branchOf>, force = false) => {
    if (branch === "installed") void refreshLocal(force);
    else if (branch === "available") void refreshRemote(force);
    else if (branch === "hf" && isHgCommandEnabled()) {
      void refreshHgCatalog(force);
      void refreshHgLocal(force);
    }
  }, [refreshHgCatalog, refreshHgLocal, refreshLocal, refreshRemote]);

  useEffect(() => {
    ensureBranch(selectedBranch);
  }, [ensureBranch, selectedBranch]);

  function hubDescription(repoId?: string, fallback?: string) {
    if (repoId) {
      const card = peekHfModelCard(repoId);
      if (card?.description) return card.description;
    }
    return fallback || "";
  }

  const groups: CatalogGroup[] = useMemo(() => {
    const next: CatalogGroup[] = [
      {
        id: GID_INSTALLED,
        label: tr.modelsTabInstalled,
        count: installedAssets.length,
        loading: localLoading,
        items: installedAssets.map((asset) => ({
          id: vfsId(asset.id),
          label: asset.description,
          badge: assetSizeLabel(asset) || undefined,
          searchText: `${asset.remotePath} ${asset.localPath} ${asset.id} ${plainHubDescription(hubDescription(vfsHfRepo(asset), asset.description))}`,
        })),
      },
      {
        id: GID_AVAILABLE,
        label: tr.modelsTabRemote,
        count: remoteAssets.length,
        loading: remoteLoading,
        items: remoteAssets.map((asset) => ({
          id: vfsId(asset.id),
          label: asset.description,
          badge: asset.catalog ? tr.modelsCatalogBadge : tr.modelsRemoteBadge,
          searchText: `${asset.remotePath} ${asset.id} ${plainHubDescription(hubDescription(vfsHfRepo(asset), asset.description))}`,
        })),
      },
      {
        id: GID_DOWNLOADS,
        label: tr.modelsTabDownloads,
        count: downloadAssets.length + hgDownloadVariants.length,
        badge: totalDownloadsCount ? String(totalDownloadsCount) : undefined,
        items: [
          ...downloadAssets.map((asset) => ({
            id: vfsId(asset.id),
            label: asset.description,
            badge: phaseBadge(asset.phase, tr),
            searchText: `${asset.remotePath} ${asset.id}`,
          })),
          ...hgDownloadVariants.map((variant) => ({
            id: hgDlId(`${variant.repoId}:${variant.label}`),
            label: variant.displayLabel || variant.label,
            badge: variant.phase === "failed" ? tr.modelsFailed : tr.modelsDownloading,
            searchText: `${variant.repoId} ${variant.aliasOrRepo}`,
          })),
        ],
      },
    ];
    if (hgEnabled) {
      next.push({
        id: GID_HF,
        label: tr.modelsTabHuggingface,
        count: hgInstalled.length + hgCatalog.length,
        loading: hgCatalogLoading || hgLocalLoading,
        items: [
          ...hgInstalled.map((entry) => ({
            id: hgInstId(entry.id),
            label: entry.label,
            searchText: `${entry.repoId || ""} ${entry.variant || ""} ${entry.localRoot || ""} ${entry.meta.description || ""} ${plainHubDescription(hubDescription(entry.repoId || entry.meta.repoId))}`,
          })),
          ...hgCatalog.map((entry) => ({
            id: hgCatId(entry.alias),
            label: entry.alias,
            searchText: `${entry.repoId} ${entry.alias} ${entry.storeName} ${entry.defaultVariant || ""} ${plainHubDescription(hubDescription(entry.repoId, entry.description))}`,
          })),
        ],
      });
    }
    return next;
  }, [
    downloadAssets,
    hgCatalog,
    hgCatalogLoading,
    hgDownloadVariants,
    hgEnabled,
    hgInstalled,
    hgLocalLoading,
    installedAssets,
    localLoading,
    remoteAssets,
    remoteLoading,
    totalDownloadsCount,
    tr,
  ]);

  useEffect(() => {
    const ids = new Set<string>();
    for (const group of groups) {
      ids.add(group.id);
      for (const item of group.items) ids.add(item.id);
    }
    if (selectedId && (ids.has(selectedId) || selectedId.startsWith("hgr:"))) return;
    if (groups[0]) setSelectedId(groups[0].id);
  }, [groups, selectedId]);

  function handleSelect(id: string) {
    setSelectedId(id);
    setCardOpen(false);
    setCardText("");
    setCardMeta(null);
    setCardError("");
    setCardLoading(false);
    setVariantsOpen(false);
  }

  async function openModelCard(opts: { repoId?: string; sidecarDescription?: string; filename?: string }) {
    if (cardOpen) {
      setCardOpen(false);
      return;
    }
    setCardOpen(true);
    setCardError("");
    const cached = opts.repoId ? peekHfModelCard(opts.repoId) : null;
    if (opts.sidecarDescription) setCardText(opts.sidecarDescription);
    else if (cached?.description) setCardText(cached.description);
    setCardMeta(cached);
    setCardLoading(true);
    try {
      const loaded = await loadLocalCard(opts);
      setCardText(loaded.text);
      setCardMeta(loaded.card);
    } catch (err) {
      if (!opts.sidecarDescription) {
        setCardError(err instanceof Error ? err.message : tr.hgCardEmpty);
      }
    } finally {
      setCardLoading(false);
    }
  }

  function toggleVariants(repoId: string) {
    if (variantsOpen) {
      setVariantsOpen(false);
      return;
    }
    setVariantsOpen(true);
    void refreshHgMachine();
    void probeRepo(repoId, { keepResults: true });
  }

  function cardUnfold(repoId?: string) {
    if (!cardOpen && !(variantsOpen && repoId)) return null;
    return (
      <div className="space-y-3 rounded-md border border-border px-3 py-2">
        {cardOpen ? (
          cardLoading && !cardText && !cardMeta?.meta ? (
            <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              {tr.hgViewDetails}…
            </p>
          ) : (
            <div className="space-y-3">
              {cardMeta?.meta ? <HfHubMetaCard meta={cardMeta.meta} /> : null}
              {cardText ? (
                <HubCardText
                  text={cardText}
                  hrefBase={hfModelPageUrl(cardMeta?.meta?.repoId || cardMeta?.repoId || repoId || "") || undefined}
                  renderMarkdown={renderMarkdown}
                />
              ) : cardError ? (
                <p className="pm-error m-0 text-xs">{cardError}</p>
              ) : cardMeta?.meta ? null : (
                <p className="pm-error m-0 text-xs">{tr.hgCardEmpty}</p>
              )}
            </div>
          )
        ) : null}
        {variantsOpen && repoId ? (
          hgBusy && !hgVariants.length ? (
            <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              {tr.hgViewVariants}…
            </p>
          ) : (
            <HgRepoVariants
              compact
              variants={hgVariants}
              selectedRepo={hgSelectedRepo || repoId}
              machine={hgMachine}
              busy={hgBusy}
              onDownload={(id, aliasOrRepo, variant) => void downloadVariant(id, aliasOrRepo, variant)}
              onCancel={(taskId) => void cancelVariant(taskId)}
            />
          )
        ) : null}
      </div>
    );
  }

  const selectedAsset = useMemo(() => {
    if (!selectedId?.startsWith("vfs:")) return null;
    return assets.find((asset) => vfsId(asset.id) === selectedId) || null;
  }, [assets, selectedId]);

  const selectedHgInstalled = useMemo(() => {
    if (!selectedId?.startsWith("hgi:")) return null;
    return hgInstalled.find((entry) => hgInstId(entry.id) === selectedId) || null;
  }, [hgInstalled, selectedId]);

  const selectedHgDownload = useMemo(() => {
    if (!selectedId?.startsWith("hgd:")) return null;
    return hgDownloadVariants.find((variant) => hgDlId(`${variant.repoId}:${variant.label}`) === selectedId) || null;
  }, [hgDownloadVariants, selectedId]);

  const selectedHgCatalog = useMemo(() => {
    if (!selectedId?.startsWith("hgc:")) return null;
    return hgCatalog.find((entry) => hgCatId(entry.alias) === selectedId) || null;
  }, [hgCatalog, selectedId]);

  function hgLookup(header?: ReactNode) {
    if (!hgEnabled) return null;
    return (
      <HgModelsTab
        state={hg}
        embedded
        header={header}
        query={hgQuery}
        onQueryChange={setHgQuery}
        renderMarkdown={renderMarkdown}
      />
    );
  }

  function overwriteRow() {
    return (
      <label className="pm-check-row" title={tr.modelsOverwriteHint}>
        <Checkbox
          checked={overwrite}
          disabled={treeBusy}
          onCheckedChange={(value) => setOverwrite(value === true)}
        />
        <span>{tr.modelsOverwrite}</span>
      </label>
    );
  }

  function connectionDetails() {
    return (
      <div className="space-y-2">
        <div className="pm-row">
          <label>{tr.modelsDirLabel}</label>
          <PathLink path={modelsDir} />
        </div>
        <button
          className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline"
          type="button"
          aria-expanded={showDetails}
          onClick={() => setShowDetails((value) => !value)}
        >
          {showDetails ? tr.modelsHideDetails : tr.modelsShowDetails}
        </button>
        {showDetails ? (
          <dl className="m-0 grid grid-cols-1 gap-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">{tr.modelsMountLabel}</dt>
              <dd className="m-0 font-mono text-xs">
                {vfsMount || "—"}
                {remotePattern ? <span className="text-muted-foreground"> · {remotePattern}</span> : null}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{tr.modelsServerLabel}</dt>
              <dd className="m-0 truncate font-mono text-xs" title={serverUrl}>{serverUrl || "—"}</dd>
            </div>
            {probedListUrl ? (
              <div>
                <dt className="text-xs text-muted-foreground">{tr.modelsRemoteListUrlLabel}</dt>
                <dd className="m-0 truncate font-mono text-xs" title={probedListUrl}>{probedListUrl}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </div>
    );
  }

  function assetDetail(asset: ModelAssetState, parent: string) {
    const sizeLabel = assetSizeLabel(asset);
    const queueIndex = queueOrder.indexOf(asset.id);
    const queuePosition = asset.phase === "queued" && queueIndex >= 0 ? queueIndex + 1 : null;
    const canCancel = asset.phase === "downloading" || asset.phase === "queued";
    const hfRepo = vfsHfRepo(asset);
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        <CatalogDetailHead parent={parent} name={asset.description}>
          {statusBadge(asset, tr)}
        </CatalogDetailHead>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            disabled={cardLoading}
            onClick={() => void openModelCard({
              repoId: hfRepo,
              filename: asset.localPath || asset.remotePath,
            })}
          >
            {tr.hgViewDetails}
          </button>
          {hfRepo ? (
            <button
              className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              type="button"
              disabled={hgBusy}
              onClick={() => toggleVariants(hfRepo)}
            >
              {tr.hgViewVariants}
            </button>
          ) : null}
        </div>
        {cardUnfold(hfRepo)}
        <p className="m-0 text-xs text-muted-foreground">
          {asset.catalog ? tr.modelsCatalogBadge : tr.modelsRemoteBadge}
          {sizeLabel ? ` · ${sizeLabel}` : ""}
        </p>
        {queuePosition ? (
          <p className="m-0 text-xs text-muted-foreground">{formatT(tr.modelsQueuePosition, queuePosition)}</p>
        ) : null}
        {asset.phase === "downloading" ? (
          <div className="space-y-1">
            <Progress value={asset.progressPct ?? 0} className="h-1.5" />
            {asset.progressPct == null && asset.bytesDone ? (
              <div className="text-xs text-muted-foreground">{formatModelBytes(asset.bytesDone)}</div>
            ) : null}
          </div>
        ) : null}
        {asset.error ? <p className="pm-error m-0 text-xs">{asset.error}</p> : null}
        <div className="space-y-1 text-xs text-muted-foreground">
          <div title={serverUrl ? `${formatVfsViewUri(vfsMount, asset.remotePath)}\n${formatVfsGetUrl(serverUrl, vfsMount, asset.remotePath)}` : formatVfsViewUri(vfsMount, asset.remotePath)}>
            {formatVfsResourcePath(vfsMount, asset.remotePath)}
          </div>
          {asset.localPath ? <PathLink path={asset.localPath} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCancel ? (
            <button className="btn" type="button" disabled={treeBusy} onClick={() => void cancelAsset(asset.id)}>
              {tr.modelsCancel}
            </button>
          ) : null}
          {!canCancel && !asset.installed ? (
            <button
              className="btn pm-btn-primary"
              type="button"
              disabled={treeBusy}
              onClick={() => void downloadAsset(asset.id, overwrite)}
            >
              {tr.modelsDownload}
            </button>
          ) : null}
          {!canCancel && asset.installed ? (
            <>
              <button
                className="btn"
                type="button"
                disabled={treeBusy || !overwrite}
                onClick={() => void downloadAsset(asset.id, overwrite)}
              >
                {tr.modelsDownload}
              </button>
              <button
                className="btn"
                type="button"
                disabled={treeBusy}
                onClick={() => {
                  const label = asset.description?.trim() || asset.remotePath;
                  if (!window.confirm(`${tr.modelsDeleteConfirm}\n\n${label}`)) return;
                  void removeAsset(asset.id);
                }}
              >
                {tr.modelsDelete}
              </button>
            </>
          ) : null}
          {overwriteRow()}
        </div>
      </div>
    );
  }

  function detail() {
    const loadingNote = sourceLabel ? (
      <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        {sourceLabel}
      </p>
    ) : null;

    if (selectedAsset) {
      const parent = selectedAsset.installed && !isDownloadActivityPhase(selectedAsset.phase)
        ? tr.modelsTabInstalled
        : isDownloadActivityPhase(selectedAsset.phase)
          ? tr.modelsTabDownloads
          : tr.modelsTabRemote;
      return assetDetail(selectedAsset, parent);
    }

    if (selectedHgInstalled) {
      const metaLine = formatHgInstalledMeta(selectedHgInstalled.meta);
      const mmprojLine = formatHgMmprojStatus(selectedHgInstalled.meta);
      const hubId = selectedHgInstalled.repoId || selectedHgInstalled.meta.repoId || "";
      const hubUrl = hfModelPageUrl(hubId);
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5">
          <CatalogDetailHead parent={tr.modelsTabHuggingface} name={selectedHgInstalled.label}>
            <Badge>{tr.modelsInstalled}</Badge>
          </CatalogDetailHead>
          <div className="flex flex-wrap items-center gap-3">
            <button
              className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              type="button"
              disabled={cardLoading}
              onClick={() => void openModelCard({
                repoId: selectedHgInstalled.repoId || selectedHgInstalled.meta.repoId,
                sidecarDescription: selectedHgInstalled.meta.description,
                filename: selectedHgInstalled.variant || selectedHgInstalled.storeName || selectedHgInstalled.localRoot,
              })}
            >
              {tr.hgViewDetails}
            </button>
            {hubId ? (
              <button
                className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                type="button"
                disabled={hgBusy}
                onClick={() => toggleVariants(hubId)}
              >
                {tr.hgViewVariants}
              </button>
            ) : null}
            {selectedHgInstalled.complete === false && hubId && selectedHgInstalled.variant ? (
              <button
                className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                type="button"
                disabled={hgBusy}
                onClick={() => void downloadVariant(hubId, hubId, selectedHgInstalled.variant || "")}
              >
                {tr.modelsDownload}
              </button>
            ) : null}
          </div>
          {cardUnfold(hubId)}
          {metaLine ? <p className="m-0 text-xs text-muted-foreground">{metaLine}</p> : null}
          {mmprojLine ? (
            <p className="m-0 text-xs text-muted-foreground">
              {selectedHgInstalled.meta.mmprojMissing ? tr.hgMmprojMissing : tr.hgMmprojLocal}:{" "}
              <span className="font-mono">{mmprojLine}</span>
            </p>
          ) : null}
          {hubUrl ? (
            <ExternalLink
              className="max-w-full truncate font-mono text-xs text-primary underline-offset-2 hover:underline"
              href={hubUrl}
              title={hubUrl}
            >
              {hubId}
            </ExternalLink>
          ) : null}
          {selectedHgInstalled.localRoot ? <PathLink path={selectedHgInstalled.localRoot} /> : null}
          {selectedHgInstalled.bytes ? (
            <p className="m-0 text-xs tabular-nums text-muted-foreground">{formatModelBytes(selectedHgInstalled.bytes)}</p>
          ) : null}
        </div>
      );
    }

    if (selectedHgDownload) {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5">
          <CatalogDetailHead parent={tr.modelsTabDownloads} name={selectedHgDownload.displayLabel || selectedHgDownload.label} />
          <HgDownloadsList
            variants={[selectedHgDownload]}
            busy={hgBusy}
            tr={tr}
            onCancel={(taskId) => void cancelVariant(taskId)}
            onDownload={(repoId, aliasOrRepo, variant) => void downloadVariant(repoId, aliasOrRepo, variant)}
          />
        </div>
      );
    }

    if (selectedId === GID_HF && hgEnabled) {
      return hgLookup(
        <>
          <CatalogDetailHead name={tr.modelsTabHuggingface} />
          {loadingNote}
        </>,
      );
    }

    if (selectedHgCatalog || selectedId?.startsWith("hgr:")) {
      const repoId = selectedHgCatalog?.repoId || (selectedId?.startsWith("hgr:") ? selectedId.slice(4) : "");
      const name = selectedHgCatalog?.alias || repoId || tr.modelsTabHuggingface;
      return (
        <div className="flex flex-col gap-2.5">
          <CatalogDetailHead parent={tr.modelsTabHuggingface} name={name} />
          {repoId ? (
            <ExternalLink
              className="max-w-full truncate font-mono text-xs text-primary underline-offset-2 hover:underline"
              href={hfModelPageUrl(repoId)}
              title={hfModelPageUrl(repoId)}
            >
              {repoId}
            </ExternalLink>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            {repoId ? (
              <button
                className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                type="button"
                disabled={cardLoading}
                onClick={() => void openModelCard({ repoId })}
              >
                {tr.hgViewDetails}
              </button>
            ) : null}
            {repoId ? (
              <button
                className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                type="button"
                disabled={hgBusy}
                onClick={() => toggleVariants(repoId)}
              >
                {tr.hgViewVariants}
              </button>
            ) : null}
          </div>
          {cardUnfold(repoId)}
          {hgError ? <p className="pm-error m-0">{hgError}</p> : null}
        </div>
      );
    }

    if (selectedId === GID_AVAILABLE) {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5">
          <CatalogDetailHead name={tr.modelsTabRemote}>
            <span className="text-sm text-muted-foreground">{remoteAssets.length}</span>
          </CatalogDetailHead>
          {loadingNote}
          <p className="pm-catalog-detail-desc">{tr.modelsDescription}</p>
          <p className="m-0 text-xs text-muted-foreground">{tr.modelsDownloadQueueHint}</p>
          {overwriteRow()}
          <div className="flex flex-wrap gap-2">
            <button className="btn pm-btn-primary" type="button" disabled={treeBusy} onClick={() => void downloadAll(overwrite)}>
              {tr.modelsDownloadAll}
            </button>
          </div>
          {remoteLoading ? null : remoteAssets.length === 0 ? (
            <p className="m-0 text-sm text-muted-foreground">{tr.modelsEmptyRemote}</p>
          ) : (
            <p className="m-0 text-sm text-muted-foreground">{tr.modelsSelectHint}</p>
          )}
        </div>
      );
    }

    if (selectedId === GID_DOWNLOADS) {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5">
          <CatalogDetailHead name={tr.modelsTabDownloads}>
            <span className="text-sm text-muted-foreground">{totalDownloadsCount}</span>
          </CatalogDetailHead>
          <p className="m-0 text-xs text-muted-foreground">{tr.modelsDownloadQueueHint}</p>
          {downloadAssets.length + hgDownloadVariants.length === 0 ? (
            <p className="m-0 text-sm text-muted-foreground">{tr.modelsEmptyDownloads}</p>
          ) : (
            <p className="m-0 text-sm text-muted-foreground">{tr.modelsSelectHint}</p>
          )}
        </div>
      );
    }

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        <CatalogDetailHead name={tr.modelsTabInstalled}>
          <span className="text-sm text-muted-foreground">
            {installedCount}/{assets.length} {tr.modelsInstalled.toLowerCase()}
          </span>
        </CatalogDetailHead>
        {loadingNote}
        <p className="pm-catalog-detail-desc">{tr.modelsDescription}</p>
        {connectionDetails()}
        {error ? <p className="pm-error m-0">{error}</p> : null}
        {localLoading ? null : installedAssets.length === 0 ? (
          <p className="m-0 text-sm text-muted-foreground">{tr.modelsEmptyInstalled}</p>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{tr.modelsSelectHint}</p>
        )}
      </div>
    );
  }

  return (
    <div className="pm-settings-wrap pm-custom-panel">
      <CatalogWorkbench
        groups={groups}
        selectedId={selectedId}
        onSelect={handleSelect}
        onGroupOpen={(id) => ensureBranch(branchOf(id))}
        defaultCollapsed
        searchPlaceholder={tr.modelsSearch}
        searchAria={tr.modelsSearch}
        emptySearch={tr.modelsNoMatch}
        emptyTree={tr.modelsEmptyRemote}
        splitAria={tr.splitTreeAria}
        splitTip={tr.splitTreeTip}
        treeMeta={
          <>
            <strong>{tr.titleModels}</strong>
            <span>{assets.length + (hgEnabled ? hgCatalog.length + hgInstalled.length : 0)}</span>
            {sourceLabel ? (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" aria-hidden />
                {sourceLabel}
              </span>
            ) : null}
          </>
        }
        treeToolbar={
          <div className="pm-custom-tree-toolbar" aria-label={tr.titleModels}>
            <button
              type="button"
              title={tr.modelsRefresh}
              aria-label={tr.modelsRefresh}
              disabled={branchLoading}
              onClick={() => ensureBranch(selectedBranch, true)}
            >
              <RefreshCw className="size-3.5" aria-hidden />
            </button>
            <button
              type="button"
              title={tr.modelsDownloadAll}
              aria-label={tr.modelsDownloadAll}
              disabled={treeBusy}
              onClick={() => void downloadAll(overwrite)}
            >
              <Download className="size-3.5" aria-hidden />
            </button>
          </div>
        }
        detail={detail()}
      />
    </div>
  );
}
