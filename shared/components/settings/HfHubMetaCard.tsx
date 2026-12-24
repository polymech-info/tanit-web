import {
  BookOpen,
  Calendar,
  Cpu,
  Download,
  FileText,
  Heart,
  Keyboard,
} from "lucide-react";

import { ExternalLink } from "@pm/shared/components/ExternalLink";
import {
  formatCompact,
  formatRelativeShort,
  formatShortDate,
  type HfCapability,
  type HfHubMeta,
} from "@pm/shared/settings/hfHubMeta";
import { hfModelPageUrl } from "@pm/shared/settings/hgModelCatalog";

function capabilityClass(key: HfCapability["key"]): string {
  if (key === "vision") return "bg-violet-500/10 text-violet-700 dark:text-violet-300";
  if (key === "conversational") return "bg-pink-500/10 text-pink-700 dark:text-pink-300";
  if (key === "code") return "bg-sky-500/10 text-sky-700 dark:text-sky-300";
  if (key === "audio") return "bg-amber-500/10 text-amber-800 dark:text-amber-200";
  if (key === "reasoning") return "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300";
  return "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200";
}

function Pill({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium ${className}`}>
      {children}
    </span>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Calendar;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
      title={label}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      {value}
    </span>
  );
}

export function HfHubMetaCard({ meta }: { meta: HfHubMeta }) {
  const hubUrl = hfModelPageUrl(meta.repoId);
  const languages = meta.languages.length
    ? (meta.languages.length > 3
      ? `${meta.languages.slice(0, 3).join(", ")} +${meta.languages.length - 3}`
      : meta.languages.join(", "))
    : "N/A";
  return (
    <div className="space-y-3">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          {hubUrl ? (
            <ExternalLink
              className="truncate text-[15px] font-semibold text-zinc-900 underline-offset-2 hover:underline dark:text-zinc-50"
              href={hubUrl}
              title={hubUrl}
            >
              {meta.title}
            </ExternalLink>
          ) : (
            <h3 className="m-0 truncate text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">{meta.title}</h3>
          )}
        </div>
        <div className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">{meta.owner}</div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Pill className="bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">{meta.taskLabel}</Pill>
        {meta.private ? <Pill className="bg-zinc-100 text-zinc-700 dark:bg-zinc-800">Private</Pill> : null}
        {meta.gated ? <Pill className="bg-amber-500/10 text-amber-800 dark:text-amber-200">Gated</Pill> : null}
        {meta.capabilities.map((capability) => (
          <Pill key={capability.key} className={capabilityClass(capability.key)}>
            {capability.label}
          </Pill>
        ))}
        {meta.baseModel ? (
          <Pill className="bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            Base {meta.baseModel}
          </Pill>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Stat label="Updated" value={formatRelativeShort(meta.lastModified)} icon={Calendar} />
        <Stat label="Created" value={formatShortDate(meta.createdAt)} icon={Calendar} />
        <Stat label="Downloads" value={formatCompact(meta.downloads)} icon={Download} />
        <Stat label="Likes" value={formatCompact(meta.likes)} icon={Heart} />
        <Stat label="Parameters" value={meta.paramsLabel} icon={Cpu} />
        <Stat label="Library" value={meta.libraryLabel || "N/A"} icon={BookOpen} />
        <Stat label="Languages" value={languages} icon={Keyboard} />
        <Stat label="License" value={meta.license} icon={FileText} />
      </div>
    </div>
  );
}
