import { useMemo, useState, type ReactNode } from "react";

import { COMMAND_PLATFORMS, getHostCommandPlatform, isHostPlatformSupported, type CommandPlatformId } from "@pm/shared/command-platforms";
import { COMMAND_TAGS, type CommandTagId } from "@pm/shared/command-tags";
import {
  commandPlatformLabel,
  commandRequirementLabel,
  commandTagLabel,
  formatCommandPricingLabel,
  isCommandPlatformEnabled,
} from "@pm/shared/customCommands/metadata";
import { cloneExtensionMaps, formatExtensionMapSummary } from "@pm/shared/customCommands/extensionMaps";
import { useT } from "@pm/shared/i18n/I18nContext";
import type { SettingsRpcClient } from "@pm/shared/settings/hostRpc";
import { useRemoteCommands, type RemoteCommandPackState } from "@pm/shared/settings/useRemoteCommands";
import { Progress } from "@pm/shared/components/ui/progress";
import type { RemoteCommandPack } from "@pm/shared/customCommands/remoteCommandCatalog";

export type RemoteCommandsPanelProps = {
  host: SettingsRpcClient;
  onInstalled?: (pack: RemoteCommandPack) => void;
};

const sectionClassName =
  "flex flex-col rounded-[10px] border border-zinc-200 bg-white px-5 py-5 dark:border-zinc-700 dark:bg-[#2a2a2a]";
const listClassName = "flex w-full flex-col gap-3";
const packCardClassName =
  "rounded-lg border border-zinc-200/80 bg-zinc-50/60 px-4 py-3 dark:border-zinc-700/80 dark:bg-zinc-900/40";
const softPillClassName =
  "inline-flex items-center rounded-md bg-zinc-200/70 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-700/60 dark:text-zinc-300";
const currentPlatformPillClassName =
  "inline-flex items-center rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-50 ring-2 ring-zinc-400/40 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-zinc-500/50";
const reqPillClassName =
  "inline-flex items-center rounded-md bg-amber-100/80 px-2 py-0.5 text-[11px] font-medium text-amber-900/80 dark:bg-amber-950/40 dark:text-amber-200/90";
const filterPillClassName = (active: boolean) =>
  `rounded-full px-3 py-1 text-xs font-medium transition-colors ${
    active
      ? "bg-zinc-800 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900"
      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
  }`;
const metaLabelClassName = "text-[10px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500";
const cardLineClassName = "space-y-3";
const footerClassName = "mt-3 space-y-2.5 border-t border-zinc-200/80 pt-3 dark:border-zinc-700/80";

function enabledPlatforms(pack: RemoteCommandPackState): CommandPlatformId[] {
  return COMMAND_PLATFORMS.filter((id) => isCommandPlatformEnabled(pack.meta.platforms, id));
}

function formatPackHeadline(
  title: string,
  authorName: string | undefined,
  pricingLabel: string,
  noneLabel: string,
): string {
  const author = authorName?.trim();
  const hasAuthor = !!author && author !== noneLabel;
  if (hasAuthor) return `${title} by ${author} · ${pricingLabel}`;
  return `${title} · ${pricingLabel}`;
}

function PillGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className={`${metaLabelClassName} mb-1.5`}>{label}</div>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

function PlatformRow({
  pack,
  hostPlatform,
  tr,
}: {
  pack: RemoteCommandPackState;
  hostPlatform: CommandPlatformId;
  tr: ReturnType<typeof useT>;
}) {
  const platforms = enabledPlatforms(pack);
  const supported = isHostPlatformSupported(pack.meta.platforms, hostPlatform);

  return (
    <div>
      <div className={`${metaLabelClassName} mb-1.5`}>{tr.cmdLblSupportedPlatforms}</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {platforms.map((id) => (
          <span
            key={id}
            className={id === hostPlatform ? currentPlatformPillClassName : softPillClassName}
            title={id === hostPlatform ? commandPlatformLabel(tr, id) : undefined}
          >
            {commandPlatformLabel(tr, id)}
          </span>
        ))}
        {!supported ? (
          <span className="text-xs font-medium text-rose-600 dark:text-rose-400">{tr.cmdRemotePlatformMismatch}</span>
        ) : null}
      </div>
    </div>
  );
}

function RemoteCommandCard({
  pack,
  hostPlatform,
  busy,
  tr,
  onInstall,
}: {
  pack: RemoteCommandPackState;
  hostPlatform: CommandPlatformId;
  busy: boolean;
  tr: ReturnType<typeof useT>;
  onInstall: (folder: string) => void;
}) {
  const authorName = pack.meta.author?.name?.trim() || tr.cmdMetaNone;
  const pricingLabel = formatCommandPricingLabel(tr, pack.meta.pricing);
  const requirements = pack.meta.requirements || [];
  const tags = pack.meta.tags || [];
  const extensionMaps = cloneExtensionMaps(pack.meta.extension_maps);
  const headline = formatPackHeadline(pack.meta.title, authorName, pricingLabel, tr.cmdMetaNone);
  const platformMismatch = !isHostPlatformSupported(pack.meta.platforms, hostPlatform);

  return (
    <article className={packCardClassName}>
      <div className={cardLineClassName}>
        <div className="flex items-start justify-between gap-3">
          <h3
            className="m-0 min-w-0 flex-1 text-[15px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50"
            title={headline}
          >
            {headline}
          </h3>
          <div className="flex shrink-0 items-center gap-2">
            {pack.installed ? (
              <span className={softPillClassName}>{tr.cmdRemoteInstalled}</span>
            ) : null}
            <button
              className="btn min-w-24"
              type="button"
              disabled={
                busy
                || pack.phase === "loading"
                || pack.phase === "downloading"
                || pack.installed
                || platformMismatch
              }
              title={platformMismatch ? tr.cmdRemotePlatformMismatch : undefined}
              onClick={() => onInstall(pack.folder)}
            >
              {pack.phase === "loading"
                ? tr.cmdRemoteLoading
                : pack.phase === "downloading"
                  ? tr.cmdRemoteInstalling
                  : pack.installed
                    ? tr.cmdRemoteInstalled
                    : tr.cmdRemoteInstall}
            </button>
          </div>
        </div>

        {pack.meta.description ? (
          <p className="m-0 line-clamp-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {pack.meta.description}
          </p>
        ) : null}
      </div>

      <div className={footerClassName}>
        <PlatformRow pack={pack} hostPlatform={hostPlatform} tr={tr} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PillGroup label={tr.cmdLblTags}>
            {tags.length ? tags.map((tag) => (
              <span key={tag} className={softPillClassName}>
                {commandTagLabel(tr, tag)}
              </span>
            )) : (
              <span className={`${softPillClassName} text-zinc-500 dark:text-zinc-400`}>{tr.cmdMetaNone}</span>
            )}
          </PillGroup>

          <PillGroup label={tr.cmdLblRequirements}>
            {requirements.length ? requirements.map((req) => (
              <span key={req} className={reqPillClassName}>
                {commandRequirementLabel(tr, req)}
              </span>
            )) : (
              <span className={`${softPillClassName} text-zinc-500 dark:text-zinc-400`}>{tr.cmdMetaNone}</span>
            )}
          </PillGroup>
        </div>

        {extensionMaps.length ? (
          <div>
            <div className={`${metaLabelClassName} mb-1.5`}>{tr.cmdRemoteFileOperations}</div>
            <ul className="m-0 list-none space-y-1 p-0">
              {extensionMaps.map((row, index) => (
                <li
                  key={`${row.accepts.join("-")}-${row.generates.join("-")}-${index}`}
                  className="font-mono text-xs text-zinc-600 dark:text-zinc-300"
                  title={row.description}
                >
                  {formatExtensionMapSummary(row)}
                  {row.description ? (
                    <span className="ml-2 font-sans text-[11px] text-zinc-400 dark:text-zinc-500">{row.description}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {pack.phase === "downloading" ? (
        <Progress value={pack.progressPct ?? 0} className="mt-3 h-1" />
      ) : null}

      {pack.error ? <p className="pm-error m-0 mt-2 text-xs">{pack.error}</p> : null}
    </article>
  );
}

export function RemoteCommandsPanel({ host, onInstalled }: RemoteCommandsPanelProps) {
  const tr = useT();
  const hostPlatform = useMemo(() => getHostCommandPlatform(), []);
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<Set<CommandTagId>>(() => new Set());
  const {
    packs,
    busy,
    error,
    installedCount,
    refresh,
    installPack,
  } = useRemoteCommands(host);

  const filteredPacks = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return packs.filter((pack) => {
      if (selectedTags.size) {
        const packTags = pack.meta.tags || [];
        if (![...selectedTags].some((tag) => packTags.includes(tag))) return false;
      }
      if (!needle) return true;
      return [
        pack.folder,
        pack.meta.title,
        pack.meta.description,
        pack.meta.uuid,
        pack.meta.author?.name,
        ...(pack.meta.tags || []),
        ...(pack.meta.requirements || []),
        ...cloneExtensionMaps(pack.meta.extension_maps).flatMap((row) => [...row.accepts, ...row.generates]),
      ].some((value) => String(value ?? "").toLocaleLowerCase().includes(needle));
    });
  }, [packs, query, selectedTags]);

  function toggleTag(tag: CommandTagId) {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  }

  async function handleInstall(folder: string) {
    const installed = await installPack(folder, false);
    if (installed) onInstalled?.(installed);
  }

  return (
    <div className="pm-settings-wrap pm-custom-remote px-2.5 pb-2.5">
      <section className={sectionClassName}>
        <div className="mb-5 space-y-1">
          <h2 className="m-0 text-base font-semibold text-zinc-900 dark:text-zinc-50">{tr.cmdRemoteTitle}</h2>
          <p className="m-0 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">{tr.cmdRemoteDescription}</p>
          <p className="m-0 text-xs text-zinc-400 dark:text-zinc-500">
            {packs.length} {tr.cmdRemotePackCountLabel} · {installedCount} {tr.cmdRemoteInstalled.toLowerCase()}
          </p>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input
            className="h-9 min-w-52 flex-1 rounded-md border border-zinc-200 bg-white px-3 text-sm outline-none  dark:border-zinc-600 dark:bg-zinc-900"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={tr.cmdRemoteSearch}
          />
          <button className="btn" type="button" onClick={() => void refresh()} disabled={busy}>
            {tr.cmdRemoteRefresh}
          </button>
        </div>

        <div className="mb-5 flex flex-wrap gap-1.5">
          {COMMAND_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              className={filterPillClassName(selectedTags.has(tag))}
              onClick={() => toggleTag(tag)}
            >
              {commandTagLabel(tr, tag)}
            </button>
          ))}
        </div>

        {error ? <p className="pm-error mb-4">{error}</p> : null}

        {!filteredPacks.length ? (
          <p className="m-0 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">{tr.cmdRemoteEmpty}</p>
        ) : (
          <div className={listClassName}>
            {filteredPacks.map((pack) => (
              <RemoteCommandCard
                key={pack.folder}
                pack={pack}
                hostPlatform={hostPlatform}
                busy={busy}
                tr={tr}
                onInstall={(folder) => void handleInstall(folder)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
