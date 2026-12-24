import { useMemo, useState, type ReactNode } from "react";
import { Check, ExternalLink as ExternalLinkIcon, Loader2 } from "lucide-react";

import { formatT, useT } from "@pm/shared/i18n/I18nContext";
import { hostPost } from "@pm/shared/settings/hostRpc";
import { formatModelBytes } from "@pm/shared/settings/modelCatalog";
import { plainHubDescription } from "@pm/shared/settings/hfHubSearch";
import {
  formatHgInstalledMeta,
  formatHgMmprojStatus,
  formatHgSizeGb,
  formatHgVramGb,
  hasGpuWithoutLlamaRuntime,
  hasLlamaGpuRuntime,
  hfModelPageUrl,
  rankHgVariants,
  usableBudgetGb,
  variantFit,
  variantNeedGb,
  vramTier,
  type HgFitKind,
  type HgMachineCaps,
  type HgVariantFit,
} from "@pm/shared/settings/hgModelCatalog";
import { ExternalLink } from "@pm/shared/components/ExternalLink";
import { HfHubMetaCard } from "@pm/shared/components/settings/HfHubMetaCard";
import type { HfModelCard } from "@pm/shared/settings/hfHubSearch";
import {
  useHgModelsDownload,
  type HgVariantState,
} from "@pm/shared/settings/useHgModelsDownload";
import { useHgRepoInspect } from "@pm/shared/settings/useHgRepoInspect";
import { Badge } from "@pm/shared/components/ui/badge";
import { Progress } from "@pm/shared/components/ui/progress";

const rowClassName =
  "flex flex-col gap-2 rounded-lg border border-zinc-200 px-3 py-3 dark:border-zinc-700";
const catalogRowClassName = "flex flex-col gap-2 py-2.5";
const catalogRowHeadClassName = "flex items-center justify-between gap-4";
const catalogListClassName = "flex flex-col divide-y divide-zinc-200 dark:divide-zinc-700";
const textActionClassName =
  "cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline focus-visible:outline-none  disabled:cursor-not-allowed disabled:opacity-50";
const rowHeaderClassName = "flex items-start justify-between gap-3";
const rowTitleClassName = "m-0 truncate text-[13px] font-semibold text-zinc-800 dark:text-zinc-100";
const rowMetaClassName = "truncate text-xs text-zinc-500 dark:text-zinc-400";
const rowStatusClassName = "flex shrink-0 flex-wrap items-center justify-end gap-1.5";
const pillClassName = "shrink-0 whitespace-nowrap";
const rowSizeClassName = "text-xs font-medium tabular-nums text-zinc-600 dark:text-zinc-300";
const actionsClassName = "flex flex-wrap items-center gap-2";
const sectionTitleClassName = "m-0 text-[13px] font-medium text-zinc-700 dark:text-zinc-200";
const searchClassName =
  "h-9 min-w-52 flex-1 rounded-md border border-input bg-background px-3 text-sm outline-none ";
const pathButtonClassName =
  "max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left font-mono text-xs text-primary underline-offset-2 hover:underline focus-visible:outline-none ";

function PathLink({ path }: { path: string }) {
  if (!path) return <span className="font-mono text-xs text-zinc-600 dark:text-zinc-300">—</span>;
  return (
    <button
      className={pathButtonClassName}
      type="button"
      title={path}
      onClick={() => hostPost({ t: "hostShellExploreFolder", path })}
    >
      {path}
    </button>
  );
}

function vramTierClass(tier: ReturnType<typeof vramTier>): string {
  if (tier === "low") return "text-emerald-600 dark:text-emerald-400";
  if (tier === "mid") return "text-amber-600 dark:text-amber-400";
  if (tier === "high") return "text-rose-600 dark:text-rose-400";
  return "text-zinc-500 dark:text-zinc-400";
}

function fitKindClass(kind: HgFitKind): string {
  if (kind === "excellent" || kind === "good") return "text-emerald-600 dark:text-emerald-400";
  if (kind === "tight") return "text-amber-600 dark:text-amber-400";
  if (kind === "over") return "text-rose-600 dark:text-rose-400";
  return "text-zinc-500 dark:text-zinc-400";
}

function formatGb(value: number): string {
  return value.toFixed(value >= 10 ? 1 : 2);
}

function machineRuntimeLabels(machine: HgMachineCaps, tr: ReturnType<typeof useT>): string[] {
  const labels: string[] = [];
  if (machine.acceleration.llamaCuda) labels.push(tr.hgMachineCuda);
  if (machine.acceleration.llamaVulkan) labels.push(tr.hgMachineVulkan);
  if (machine.acceleration.metal) labels.push(tr.hgMachineMetal);
  if (!labels.length) labels.push(tr.hgMachineCpu);
  return labels;
}

function machineSummary(machine: HgMachineCaps, tr: ReturnType<typeof useT>): string {
  const parts: string[] = [];
  if (machine.gpuTotalGb > 0) {
    parts.push(machine.gpuName
      ? formatT(tr.hgMachineGpuNamed, formatGb(machine.gpuTotalGb), machine.gpuName)
      : formatT(tr.hgMachineGpu, formatGb(machine.gpuTotalGb)));
  } else if (machine.sysMemTotalGb > 0) {
    parts.push(formatT(tr.hgMachineRam, formatGb(machine.sysMemTotalGb)));
  }
  parts.push(...machineRuntimeLabels(machine, tr));
  return parts.join(" · ");
}

function fitLabel(fit: HgVariantFit, tr: ReturnType<typeof useT>): string {
  const base =
    fit.kind === "excellent" ? tr.hgFitExcellent
    : fit.kind === "good" ? tr.hgFitGood
    : fit.kind === "tight" ? tr.hgFitTight
    : fit.kind === "over" ? tr.hgFitOver
    : tr.hgFitUnknown;
  if (fit.kind === "excellent" || fit.kind === "good" || fit.kind === "tight") {
    return `${base} · ${formatT(tr.hgFitHeadroom, formatGb(Math.max(0, fit.headroomGb)))}`;
  }
  if (fit.kind === "over" && fit.needGb != null) {
    return `${base} · ${formatHgVramGb(fit.needGb) || ""}`.trim();
  }
  return base;
}

function variantSizeLabel(variant: HgVariantState): string | null {
  if (variant.phase === "downloading") {
    const total = variant.bytesTotal ?? variant.totalBytes;
    if (total && total > 0) {
      return `${formatModelBytes(variant.bytesDone ?? 0)} / ${formatModelBytes(total)}`;
    }
    if (variant.bytesDone) return formatModelBytes(variant.bytesDone);
  }
  return formatHgSizeGb(variant.sizeGb) || (variant.totalBytes ? formatModelBytes(variant.totalBytes) : null);
}

function variantStatusBadge(variant: HgVariantState, tr: ReturnType<typeof useT>) {
  if (variant.phase === "downloading") return <Badge variant="secondary" className={pillClassName}>{tr.modelsDownloading}</Badge>;
  if (variant.phase === "failed") return <Badge variant="destructive" className={pillClassName}>{tr.modelsFailed}</Badge>;
  if (variant.installed) return <Badge className={pillClassName}>{tr.modelsInstalled}</Badge>;
  return <Badge variant="outline" className={pillClassName}>{tr.modelsNotInstalled}</Badge>;
}

export type HgDownloadsListProps = {
  variants: HgVariantState[];
  busy: boolean;
  tr: ReturnType<typeof useT>;
  onCancel: (taskId: string) => void;
  onDownload: (repoId: string, aliasOrRepo: string, variant: string) => void;
};

export function HgDownloadsList({
  variants,
  busy,
  tr,
  onCancel,
  onDownload,
}: HgDownloadsListProps) {
  if (!variants.length) return null;

  return (
    <div className="flex flex-col gap-2">
      {variants.map((variant) => {
        const sizeLabel = variantSizeLabel(variant);
        return (
          <article className={rowClassName} key={`${variant.repoId}:${variant.label}`}>
            <div className={rowHeaderClassName}>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <h4 className={rowTitleClassName}>{variant.displayLabel || variant.label}</h4>
                  <Badge variant="outline" className={pillClassName}>
                    {tr.modelsTabHuggingface}
                  </Badge>
                </div>
                <div className={rowMetaClassName}>{variant.repoId}</div>
              </div>
              <div className={rowStatusClassName}>
                {sizeLabel ? <span className={rowSizeClassName}>{sizeLabel}</span> : null}
                {variantStatusBadge(variant, tr)}
              </div>
            </div>

            {variant.phase === "downloading" ? (
              <div className="space-y-1">
                <Progress value={variant.progressPct ?? 0} className="h-1.5" />
              </div>
            ) : null}

            {variant.error ? <p className="pm-error m-0 text-xs">{variant.error}</p> : null}

            <div className={actionsClassName}>
              {variant.phase === "downloading" && variant.taskId ? (
                <button className="btn" type="button" onClick={() => void onCancel(variant.taskId!)} disabled={busy}>
                  {tr.modelsCancel}
                </button>
              ) : null}
              {variant.phase === "failed" ? (
                <button
                  className="btn"
                  type="button"
                  disabled={busy || variant.installed}
                  onClick={() => void onDownload(variant.repoId, variant.aliasOrRepo, variant.label)}
                >
                  {tr.modelsDownload}
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export type HgModelsTabState = ReturnType<typeof useHgModelsDownload>;

export type HgModelsTabProps = {
  state: HgModelsTabState;
  /** Hide catalog/installed lists when those live in the models workbench tree. */
  embedded?: boolean;
  /** Sticky chrome above the model lists (title, loading note). */
  header?: ReactNode;
  query?: string;
  onQueryChange?: (query: string) => void;
  renderMarkdown?: (markdown: string, hrefBase?: string) => ReactNode;
};

export function HgRepoVariants({
  variants,
  selectedRepo,
  machine,
  busy,
  compact = false,
  selectedLabel,
  onDownload,
  onCancel,
}: {
  variants: HgVariantState[];
  selectedRepo: string;
  machine: HgMachineCaps | null;
  busy: boolean;
  compact?: boolean;
  selectedLabel?: string;
  onDownload: (repoId: string, aliasOrRepo: string, variant: string) => void;
  onCancel: (taskId: string) => void;
}) {
  const tr = useT();
  const budgetGb = usableBudgetGb(machine);
  const visibleVariants = useMemo(
    () => rankHgVariants(variants.filter((variant) => variant.phase !== "downloading"), budgetGb),
    [variants, budgetGb],
  );
  const visionVariant = useMemo(
    () => variants.find((item) => item.hasVision),
    [variants],
  );
  if (!visibleVariants.length) return null;
  return (
    <div className="space-y-3">
      {compact ? null : (
        <h3 className={sectionTitleClassName}>
          {tr.hgVariantsTitle} {selectedRepo}
        </h3>
      )}
      {visionVariant ? (
        <p className="m-0 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          {tr.hgVisionWarning}
          {visionVariant.recommendedMmproj ? (
            <span className="mt-1 block font-mono">
              {tr.hgMmprojRecommended}: {visionVariant.recommendedMmproj}
            </span>
          ) : null}
        </p>
      ) : null}
      <div className="@container">
      <div className="grid grid-cols-1 gap-2 @min-[42rem]:grid-cols-2">
        {visibleVariants.map((variant) => {
          const sizeLabel = variantSizeLabel(variant);
          const vramLabel = formatHgVramGb(variant.vram?.totalGbEst);
          const fit = variant.fit;
          const tier = vramTier(variant.vram?.totalGbEst);
          const picked = !!selectedLabel && selectedLabel === variant.label;
          const metaClass = fit && fit.kind !== "unknown"
            ? fitKindClass(fit.kind)
            : vramTierClass(tier);
          return (
            <article className={rowClassName} key={`${variant.repoId}:${variant.label}`}>
              <div className="min-w-0 space-y-1">
                <h4 className={rowTitleClassName}>{variant.displayLabel || variant.label}</h4>
                <div className="flex flex-wrap items-center gap-1.5">
                  {sizeLabel ? <span className={`${rowSizeClassName} ${pillClassName}`}>{sizeLabel}</span> : null}
                  {variant.fit.recommended ? <Badge className={pillClassName}>{tr.hgRecommendBadge}</Badge> : null}
                  {variant.hasVision ? <Badge variant="secondary" className={pillClassName}>{tr.hgVisionBadge}</Badge> : null}
                  {variant.sharded ? <Badge variant="secondary" className={pillClassName}>{tr.hgSharded}</Badge> : null}
                  {typeof variant.bits === "number" && variant.bits > 0 ? (
                    <Badge variant="outline" className={pillClassName}>{variant.bits}-bit</Badge>
                  ) : null}
                  {variantStatusBadge(variant, tr)}
                </div>
                <div className={`${rowMetaClassName} ${metaClass}`}>
                  {vramLabel || tr.hgVramUnknown}
                  {variant.vram?.heuristic ? ` · ${tr.hgVramHeuristic}` : ""}
                  {fit && fit.kind !== "unknown" ? ` · ${fitLabel(fit, tr)}` : ""}
                </div>
                {variant.hasVision && variant.recommendedMmproj ? (
                  <div className={`${rowMetaClassName} whitespace-normal`}>
                    {tr.hgMmprojRecommended}: <span className="font-mono">{variant.recommendedMmproj}</span>
                  </div>
                ) : null}
              </div>
              {variant.phase === "downloading" ? (
                <div className="space-y-1">
                  <Progress value={variant.progressPct ?? 0} className="h-1.5" />
                </div>
              ) : null}
              {variant.error ? <p className="pm-error m-0 text-xs">{variant.error}</p> : null}
              <div className={actionsClassName}>
                {variant.phase === "downloading" && variant.taskId ? (
                  <button className="btn" type="button" onClick={() => void onCancel(variant.taskId!)} disabled={busy}>
                    {tr.modelsCancel}
                  </button>
                ) : null}
                {variant.phase !== "downloading" ? (
                  <button
                    className="btn"
                    type="button"
                    aria-pressed={picked}
                    disabled={busy || variant.installed}
                    onClick={() => void onDownload(variant.repoId, variant.aliasOrRepo, variant.label)}
                  >
                    {variant.installed ? (
                      tr.modelsInstalled
                    ) : picked ? (
                      <span className="inline-flex items-center gap-1">
                        <Check className="size-3.5" aria-hidden />
                        {tr.modelsQueued}
                      </span>
                    ) : (
                      tr.modelsDownload
                    )}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      </div>
    </div>
  );
}

export function HubResultRow({
  title,
  repoId,
  meta,
  metaClassName,
  detailsOpen,
  detailsLoading,
  card,
  text,
  error,
  variantsOpen,
  variantsLoading,
  variantsError,
  variants,
  selectedRepo,
  machine,
  busy,
  tr,
  renderMarkdown,
  onDetails,
  onVariants,
  onDownload,
  onCancel,
  selectedVariant,
}: {
  title: string;
  repoId?: string;
  meta?: string;
  metaClassName?: string;
  detailsOpen: boolean;
  detailsLoading: boolean;
  card?: HfModelCard | null;
  text: string;
  error?: string;
  variantsOpen: boolean;
  variantsLoading: boolean;
  variantsError?: string;
  variants: HgVariantState[];
  selectedRepo: string;
  machine: HgMachineCaps | null;
  busy: boolean;
  tr: ReturnType<typeof useT>;
  renderMarkdown?: (markdown: string, hrefBase?: string) => ReactNode;
  onDetails: () => void;
  onVariants: () => void;
  onDownload: (repoId: string, aliasOrRepo: string, variant: string) => void;
  onCancel: (taskId: string) => void;
  selectedVariant?: string;
}) {
  const hubUrl = repoId ? hfModelPageUrl(repoId) : "";
  const showCard = detailsOpen || variantsOpen;
  return (
    <article className={catalogRowClassName}>
      <div className={catalogRowHeadClassName}>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              className={`${rowTitleClassName} cursor-pointer border-0 bg-transparent p-0 text-left text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50`}
              disabled={busy}
              title={tr.hgViewDetails}
              onClick={onDetails}
            >
              {title}
            </button>
            {selectedVariant ? <Check className="size-4 shrink-0 text-emerald-600" aria-hidden /> : null}
            {hubUrl ? (
              <ExternalLink
                className="inline-flex shrink-0 text-zinc-400 hover:text-primary"
                href={hubUrl}
                title={hubUrl}
                aria-label={hubUrl}
              >
                <ExternalLinkIcon className="size-3.5" aria-hidden />
              </ExternalLink>
            ) : null}
          </div>
          {meta ? <div className={`${rowMetaClassName} ${metaClassName || ""}`}>{meta}</div> : null}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <button className={textActionClassName} type="button" disabled={busy} onClick={onDetails}>
            {tr.hgViewDetails}
          </button>
          <button className={textActionClassName} type="button" disabled={busy} onClick={onVariants}>
            {tr.hgViewVariants}
          </button>
        </div>
      </div>
      {showCard ? (
        <div className="space-y-3 rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-700">
          {detailsOpen ? (
            detailsLoading && !text && !card?.meta ? (
              <p className="m-0 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="size-3 animate-spin" aria-hidden />
                {tr.hgViewDetails}…
              </p>
            ) : (
              <div className="space-y-3">
                {card?.meta ? <HfHubMetaCard meta={card.meta} /> : null}
                {text && renderMarkdown ? (
                  <div className="pm-catalog-detail-md">{renderMarkdown(text, hubUrl || undefined)}</div>
                ) : text ? (
                  <p className="pm-catalog-detail-desc">{plainHubDescription(text)}</p>
                ) : error ? (
                  <p className="pm-error m-0 text-xs">{error}</p>
                ) : card?.meta ? null : (
                  <p className="m-0 text-xs text-zinc-500 dark:text-zinc-400">{tr.hgCardEmpty}</p>
                )}
              </div>
            )
          ) : null}
          {variantsOpen ? (
            variantsLoading && !variants.length ? (
              <p className="m-0 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="size-3 animate-spin" aria-hidden />
                {tr.hgViewVariants}…
              </p>
            ) : variants.length ? (
              <HgRepoVariants
                compact
                variants={variants}
                selectedRepo={selectedRepo}
                machine={machine}
                busy={busy}
                selectedLabel={selectedVariant}
                onDownload={onDownload}
                onCancel={onCancel}
              />
            ) : (
              <p className="pm-error m-0 text-xs">{variantsError || tr.hgCardEmpty}</p>
            )
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function HgModelsTab({
  state,
  embedded = false,
  header,
  query,
  onQueryChange,
  renderMarkdown,
}: HgModelsTabProps) {
  const tr = useT();
  const [localQuery, setLocalQuery] = useState("");
  const discoverRef = query ?? localQuery;
  const setDiscoverRef = onQueryChange ?? setLocalQuery;
  const {
    catalog,
    installed,
    installedCount,
    variants,
    selectedRepo,
    resultKind,
    orgModels,
    searchHits,
    suggestions,
    discoverMeta,
    machine,
    busy,
    discovering,
    error,
    refreshStatus,
    probeRepo,
    fetchCard,
    loadLocalCard,
    discoverCatalog,
    showDiscoverResults,
    clearRemoteResults,
    downloadVariant,
    cancelVariant,
  } = state;

  const {
    inspectedRepo,
    inspecting,
    inspectedText,
    inspectedCard,
    inspectError,
    variantsRepo,
    inspectLocal,
    closeVariants,
    rowCard,
  } = useHgRepoInspect({
    fetchCard,
    loadLocalCard,
    probeRepo: (repoId) => probeRepo(repoId, { keepResults: true }),
    variants,
    selectedRepo,
    machine,
    busy,
    error,
    onDownload: (repoId, aliasOrRepo, variant) => void downloadVariant(repoId, aliasOrRepo, variant),
    onCancel: (taskId) => void cancelVariant(taskId),
  });

  const showingDiscover = resultKind === "discover";
  const showingLookup = resultKind === "lookup";
  const showingSearch = resultKind === "search";
  const showingRemote = showingDiscover || showingLookup || showingSearch;
  const canReturnToDiscover = (showingLookup || showingSearch) && suggestions.length > 0;

  function cardUnfold(key: string) {
    if (inspectedRepo !== key) return null;
    const hrefBase = hfModelPageUrl(inspectedCard?.meta?.repoId || inspectedCard?.repoId || "");
    return (
      <div className="rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-700">
        {inspecting && !inspectedText && !inspectedCard?.meta ? (
          <p className="m-0 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="size-3 animate-spin" aria-hidden />
            {tr.hgViewDetails}…
          </p>
        ) : (
          <div className="space-y-3">
            {inspectedCard?.meta ? <HfHubMetaCard meta={inspectedCard.meta} /> : null}
            {inspectedText && renderMarkdown ? (
              <div className="pm-catalog-detail-md">{renderMarkdown(inspectedText, hrefBase || undefined)}</div>
            ) : inspectedText ? (
              <p className="pm-catalog-detail-desc">{plainHubDescription(inspectedText)}</p>
            ) : inspectError ? (
              <p className="pm-error m-0 text-xs">{inspectError}</p>
            ) : inspectedCard?.meta ? null : (
              <p className="m-0 text-xs text-zinc-500 dark:text-zinc-400">{tr.hgCardEmpty}</p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="pm-hg-tab">
      <div className="pm-hg-sticky">
        {header}
        <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={searchClassName}
            type="search"
            value={discoverRef}
            onChange={(event) => setDiscoverRef(event.currentTarget.value)}
            placeholder={tr.hgDiscoverPlaceholder}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                closeVariants();
                void probeRepo(discoverRef);
              }
            }}
          />
          <button
            className="btn shrink-0"
            type="button"
            onClick={() => {
              closeVariants();
              void probeRepo(discoverRef);
            }}
            disabled={busy || !discoverRef.trim()}
          >
            {tr.hgLookup}
          </button>
          <button
            className="btn inline-flex shrink-0 items-center gap-1.5 bg-zinc-900 text-white hover:bg-zinc-800 hover:text-white dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            type="button"
            onClick={() => {
              closeVariants();
              void discoverCatalog();
            }}
            disabled={busy}
          >
            {discovering ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            {tr.hgDiscover}
          </button>
          <button className="btn shrink-0" type="button" onClick={() => void refreshStatus()} disabled={busy}>
            {tr.modelsRefresh}
          </button>
          {showingRemote ? (
            <button
              className={`${textActionClassName} shrink-0`}
              type="button"
              disabled={busy}
              onClick={() => {
                closeVariants();
                if (canReturnToDiscover) showDiscoverResults();
                else clearRemoteResults();
              }}
            >
              {canReturnToDiscover ? tr.hgDiscoverBack : tr.hgShowLocal}
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span>
            {machine ? machineSummary(machine, tr) : null}
            {machine && hasGpuWithoutLlamaRuntime(machine) ? (
              <span className="ml-2 text-amber-700 dark:text-amber-300">{tr.hgMachineNoGpuRuntime}</span>
            ) : null}
          </span>
          <span>
            {installedCount} {tr.modelsInstalled.toLowerCase()}
          </span>
        </div>
        </div>
      </div>

      <div className="pm-hg-list">
      {error ? <p className="pm-error m-0">{error}</p> : null}
      {showingDiscover && discoverMeta && suggestions.length ? (
        <p className="m-0 text-xs text-zinc-500 dark:text-zinc-400">
          {formatT(
            tr.hgDiscoverHint,
            formatGb(discoverMeta.usableGb),
            Math.round(discoverMeta.contextTokens / 1000),
          )}
        </p>
      ) : null}
      {showingDiscover && !suggestions.length && !busy ? (
        <p className="m-0 text-sm text-zinc-500 dark:text-zinc-400">{tr.hgDiscoverEmpty}</p>
      ) : null}

      {showingDiscover && suggestions.length ? (
        <div className="space-y-1">
          <h3 className={sectionTitleClassName}>{tr.hgDiscoverTitle}</h3>
          <div className={catalogListClassName}>
            {suggestions.map((row) => (
              <HubResultRow
                key={row.repoId}
                title={row.repoId}
                repoId={row.repoId}
                meta={[`${row.paramsB.toFixed(1)}B`, row.verdict, row.native].filter(Boolean).join(" · ")}
                metaClassName={row.tight ? "text-amber-700 dark:text-amber-300" : ""}
                busy={busy}
                tr={tr}
                renderMarkdown={renderMarkdown}
                {...rowCard(row.repoId)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {showingSearch && searchHits.length ? (
        <div className="space-y-1">
          <h3 className={sectionTitleClassName}>{tr.hgSearchTitle}</h3>
          <div className={catalogListClassName}>
            {searchHits.map((row) => (
              <HubResultRow
                key={row.repoId}
                title={row.repoId}
                repoId={row.repoId}
                meta={[row.pipelineTag, plainHubDescription(row.description)].filter(Boolean).join(" · ")}
                busy={busy}
                tr={tr}
                renderMarkdown={renderMarkdown}
                {...rowCard(row.repoId, row.description)}
              />
            ))}
          </div>
        </div>
      ) : null}
      {showingSearch && !searchHits.length && !busy ? (
        <p className="m-0 text-sm text-zinc-500 dark:text-zinc-400">{tr.hgSearchEmpty}</p>
      ) : null}

      {showingLookup && orgModels.length ? (
        <div className="space-y-1">
          <h3 className={sectionTitleClassName}>
            {tr.hgOrgTitle} {selectedRepo}
          </h3>
          <div className={catalogListClassName}>
            {orgModels.map((model) => (
              <HubResultRow
                key={model.id}
                title={model.label}
                repoId={model.id}
                busy={busy}
                tr={tr}
                renderMarkdown={renderMarkdown}
                {...rowCard(model.id)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {variants.length && !variantsRepo ? (
        <HgRepoVariants
          variants={variants}
          selectedRepo={selectedRepo}
          machine={machine}
          busy={busy}
          onDownload={(repoId, aliasOrRepo, variant) => void downloadVariant(repoId, aliasOrRepo, variant)}
          onCancel={(taskId) => void cancelVariant(taskId)}
        />
      ) : null}

      {!embedded && !showingRemote && catalog.length ? (
        <div className="space-y-1">
          <h3 className={sectionTitleClassName}>{tr.hgCatalogTitle}</h3>
          <div className={catalogListClassName}>
            {catalog.map((entry) => (
              <HubResultRow
                key={entry.alias}
                title={entry.alias}
                repoId={entry.repoId}
                meta={entry.repoId}
                busy={busy}
                tr={tr}
                renderMarkdown={renderMarkdown}
                {...rowCard(entry.repoId)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {!embedded && !showingRemote && installed.length ? (
      <div className="space-y-3">
        <h3 className={sectionTitleClassName}>
          {tr.hgInstalledTitle} ({installed.length})
        </h3>
          <div className="flex flex-col gap-2">
            {installed.map((entry) => {
              const metaLine = formatHgInstalledMeta(entry.meta);
              const mmprojLine = formatHgMmprojStatus(entry.meta);
              const installedFit = budgetGb > 0
                ? { ...variantFit(variantNeedGb(entry.meta.vramGbEst), budgetGb), recommended: false }
                : null;
              const hubUrl = hfModelPageUrl(entry.repoId || entry.meta.repoId || "");
              return (
              <article className={rowClassName} key={entry.id}>
                <div className={rowHeaderClassName}>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className={`${rowTitleClassName} cursor-pointer border-0 bg-transparent p-0 text-left text-primary underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50`}
                        disabled={busy}
                        title={tr.hgViewDetails}
                        onClick={() => void inspectLocal(`hgi:${entry.id}`, {
                          repoId: entry.repoId || entry.meta.repoId,
                          sidecarDescription: entry.meta.description,
                          filename: entry.variant || entry.storeName || entry.localRoot,
                        })}
                      >
                        {entry.label}
                      </button>
                      {hubUrl ? (
                        <ExternalLink
                          className="inline-flex shrink-0 text-zinc-400 hover:text-primary"
                          href={hubUrl}
                          title={hubUrl}
                          aria-label={hubUrl}
                        >
                          <ExternalLinkIcon className="size-3.5" aria-hidden />
                        </ExternalLink>
                      ) : null}
                      {entry.meta.hasVision ? <Badge variant="secondary" className={pillClassName}>{tr.hgVisionBadge}</Badge> : null}
                      {typeof entry.meta.bits === "number" && entry.meta.bits > 0 ? (
                        <Badge variant="outline" className={pillClassName}>{entry.meta.bits}-bit</Badge>
                      ) : null}
                    </div>
                    {metaLine ? <div className={rowMetaClassName}>{metaLine}</div> : null}
                    {installedFit && installedFit.kind !== "unknown" ? (
                      <div className={`${rowMetaClassName} ${fitKindClass(installedFit.kind)}`}>
                        {fitLabel(installedFit, tr)}
                      </div>
                    ) : null}
                    {mmprojLine ? (
                      <div className={rowMetaClassName}>
                        {entry.meta.mmprojMissing ? tr.hgMmprojMissing : tr.hgMmprojLocal}:{" "}
                        <span className="font-mono">{mmprojLine}</span>
                      </div>
                    ) : null}
                    {entry.localRoot ? (
                      <div className={`${rowMetaClassName} min-w-0`}>
                        <PathLink path={entry.localRoot} />
                      </div>
                    ) : null}
                  </div>
                  <div className={rowStatusClassName}>
                    {entry.bytes ? <span className={rowSizeClassName}>{formatModelBytes(entry.bytes)}</span> : null}
                    <Badge className={pillClassName}>{tr.modelsInstalled}</Badge>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    className={textActionClassName}
                    type="button"
                    disabled={busy}
                    onClick={() => void inspectLocal(`hgi:${entry.id}`, {
                      repoId: entry.repoId || entry.meta.repoId,
                      sidecarDescription: entry.meta.description,
                      filename: entry.variant || entry.storeName || entry.localRoot,
                    })}
                  >
                    {tr.hgViewDetails}
                  </button>
                  {entry.complete === false && entry.repoId && entry.variant ? (
                    <button
                      className={textActionClassName}
                      type="button"
                      disabled={busy}
                      onClick={() => void downloadVariant(entry.repoId || "", entry.repoId || "", entry.variant || "")}
                    >
                      {tr.modelsDownload}
                    </button>
                  ) : null}
                </div>
                {cardUnfold(`hgi:${entry.id}`)}
              </article>
              );
            })}
          </div>
      </div>
      ) : null}
      </div>
    </div>
  );
}
