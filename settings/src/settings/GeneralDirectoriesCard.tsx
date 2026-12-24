import { useState, type ReactNode } from "react";
import { useT, formatT } from "@pm/shared/i18n/I18nContext";
import type { ConfigDirSource, DefaultFolderMode, GeneralSettings } from "@pm/shared/settings/general";
import { Select } from "@pm/shared/components/Select";
import { hasWebviewHost, postToHost } from "@pm/shared/web/hostBridge";
import { PickerIconBtn } from "@/settings/customCommands/FormControls";

export type GeneralDirectoriesCardProps = {
  general: GeneralSettings;
  policyDefaultFolder?: string;
  policyTempDirectory?: string;
  defaultConfigDir?: string;
  configDirSource?: ConfigDirSource;
  configDirReadOnly?: boolean;
  effectiveConfigDir?: string;
  effectiveTempDir?: string;
  effectiveModelsDir?: string;
  exeDirectory?: string;
  showModelsDirectory?: boolean;
  busy?: boolean;
  onChange: (patch: Partial<GeneralSettings>) => void;
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
};

const sectionClassName =
  "grid gap-3 border-t border-zinc-200/80 py-4 first:border-t-0 first:pt-0 dark:border-zinc-700/80";
const sectionTitleClassName = "m-0 text-[13px] font-semibold text-zinc-800 dark:text-zinc-100";
const sectionHintClassName = "m-0 text-[11px] leading-4 text-zinc-500 dark:text-zinc-400";
const policyBannerClassName =
  "rounded-md border border-amber-300/70 bg-amber-50 px-2.5 py-2 text-[11px] leading-4 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100";
const pathInputClassName =
  "h-8 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100";
const effectivePathClassName =
  "m-0 truncate font-mono text-[11px] leading-4 text-zinc-500 dark:text-zinc-400";

function DirectorySection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className={sectionClassName}>
      <div className="grid gap-1">
        <h3 className={sectionTitleClassName}>{title}</h3>
        {hint ? <p className={sectionHintClassName}>{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function PathField({
  label,
  value,
  placeholder,
  effectiveLabel,
  disabled,
  onChange,
  onPick,
  pickTitle,
}: {
  label: string;
  value: string;
  placeholder: string;
  effectiveLabel?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  onPick?: () => void;
  pickTitle: string;
}) {
  return (
    <div className="grid gap-1.5">
      <label className="text-[12px] font-medium text-zinc-600 dark:text-zinc-300">{label}</label>
      <div className="flex min-w-0 items-center gap-1.5">
        <input
          type="text"
          className={pathInputClassName}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
        {onPick ? (
          <PickerIconBtn kind="folder" title={pickTitle} onClick={onPick} />
        ) : null}
      </div>
      {effectiveLabel ? <p className={effectivePathClassName}>{effectiveLabel}</p> : null}
    </div>
  );
}

async function copyPath(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

function openFolder(path: string) {
  if (hasWebviewHost()) {
    postToHost({ kind: "openFolderInExplorer", path });
    return;
  }
  if (typeof window !== "undefined")
    window.open(`file:///${path.replace(/\\/g, "/")}`, "_blank", "noopener,noreferrer");
}

function ExeDirectoryLink({ path }: { path: string }) {
  const tr = useT();
  const [copied, setCopied] = useState(false);
  const trimmed = path.trim();
  if (!trimmed)
    return <p className={effectivePathClassName}>—</p>;

  async function onOpen() {
    try {
      await copyPath(trimmed);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Still open the folder when the clipboard is blocked.
    }
    openFolder(trimmed);
  }

  return (
    <button
      type="button"
      className={`${effectivePathClassName} break-all text-left underline underline-offset-2 ${
        copied
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300"
      }`}
      title={copied ? tr.ipcCopied : tr.helpExeDirectory}
      onClick={() => void onOpen()}
    >
      {trimmed}
    </button>
  );
}

function LockedPath({ label, path }: { label: string; path: string }) {
  return (
    <div className="grid gap-1.5">
      <label className="text-[12px] font-medium text-zinc-600 dark:text-zinc-300">{label}</label>
      <p className={`${effectivePathClassName} rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900/60`}>
        {path || "—"}
      </p>
    </div>
  );
}

export function GeneralDirectoriesCard({
  general,
  policyDefaultFolder = "",
  policyTempDirectory = "",
  defaultConfigDir = "",
  configDirSource = "default",
  configDirReadOnly = false,
  effectiveConfigDir = "",
  effectiveTempDir = "",
  effectiveModelsDir = "",
  exeDirectory = "",
  showModelsDirectory = true,
  busy,
  onChange,
  onPickPath,
}: GeneralDirectoriesCardProps) {
  const tr = useT();
  const policyDefaultForced = policyDefaultFolder.trim().length > 0;
  const policyTempForced = policyTempDirectory.trim().length > 0;
  const customDefaultMode = general.default_folder_mode === 1;
  const configLocked = configDirReadOnly;
  const pickTitle = tr.dirPermBrowseFolder;

  const configLockedHint =
    configDirSource === "cli" ? tr.hintConfigDirCli
    : configDirSource === "bundled" ? tr.hintConfigDirBundled
    : undefined;

  async function pickInto(
    field: "config_directory_path" | "default_folder_path" | "temp_directory_path" | "models_directory_path",
  ) {
    const picked = await onPickPath?.("folder");
    if (picked) onChange({ [field]: picked });
  }

  const configEffective =
    !general.config_directory_path.trim() && effectiveConfigDir
      ? formatT(tr.hintUsingDefaultPath, effectiveConfigDir)
      : general.config_directory_path.trim() && effectiveConfigDir
        ? formatT(tr.hintEffectivePath, effectiveConfigDir)
        : undefined;

  const tempEffective =
    !general.temp_directory_path.trim() && effectiveTempDir
      ? formatT(tr.hintUsingDefaultPath, effectiveTempDir)
      : undefined;

  const modelsEffective =
    !general.models_directory_path.trim() && effectiveModelsDir
      ? formatT(tr.hintUsingDefaultPath, effectiveModelsDir)
      : undefined;

  return (
    <section className="pm-provider-card" style={{ marginTop: 12 }}>
      <h2 className="pm-section-title" style={{ fontSize: 14, margin: "0 0 4px" }}>
        {tr.secGeneralDirectories}
      </h2>
      <p className={sectionHintClassName} style={{ marginBottom: 4 }}>
        {tr.descGeneralDirectories}
      </p>

      <DirectorySection title={tr.secExeDirectory} hint={tr.helpExeDirectory}>
        <ExeDirectoryLink path={exeDirectory} />
      </DirectorySection>

      <DirectorySection
        title={tr.secAppProfileDir}
        hint={configLocked ? configLockedHint : tr.helpConfigDirRegistryShort}
      >
        {configLocked ? (
          <>
            {configLockedHint ? <p className={policyBannerClassName}>{configLockedHint}</p> : null}
            <LockedPath label={tr.lblConfigDir} path={effectiveConfigDir} />
          </>
        ) : (
          <PathField
            label={tr.lblConfigDir}
            value={general.config_directory_path}
            placeholder={tr.placeholderPathOverride}
            effectiveLabel={configEffective}
            disabled={busy}
            pickTitle={pickTitle}
            onChange={(value) => onChange({ config_directory_path: value })}
            onPick={() => void pickInto("config_directory_path")}
          />
        )}
      </DirectorySection>

      <DirectorySection title={tr.secDefaultWorkFolder} hint={tr.helpDefaultFolderMode}>
        {policyDefaultForced ? (
          <p className={policyBannerClassName}>
            {formatT(tr.hintDefaultFolderPolicy, policyDefaultFolder)}
          </p>
        ) : null}
        <div className="pm-row">
          <label>{tr.lblDefaultFolderMode}</label>
          <Select
            value={String(general.default_folder_mode)}
            disabled={busy || policyDefaultForced}
            onChange={(value) => onChange({ default_folder_mode: Number(value) as DefaultFolderMode })}
            options={[
              { value: "0", label: tr.optDefaultFolderLastVisited },
              { value: "1", label: tr.optDefaultFolderCustom },
            ]}
          />
        </div>
        {customDefaultMode && !policyDefaultForced ? (
          <PathField
            label={tr.lblDefaultFolderPath}
            value={general.default_folder_path}
            placeholder={tr.placeholderPickFolder}
            disabled={busy}
            pickTitle={pickTitle}
            onChange={(value) => onChange({ default_folder_path: value })}
            onPick={() => void pickInto("default_folder_path")}
          />
        ) : null}
        {policyDefaultForced ? (
          <LockedPath label={tr.lblDefaultFolderPath} path={policyDefaultFolder} />
        ) : null}
      </DirectorySection>

      <DirectorySection title={tr.secTempDirectory} hint={tr.helpTempDirectoryShort}>
        {policyTempForced ? (
          <>
            <p className={policyBannerClassName}>
              {formatT(tr.hintTempDirectoryPolicy, policyTempDirectory)}
            </p>
            <LockedPath label={tr.lblTempDirectory} path={policyTempDirectory} />
          </>
        ) : (
          <PathField
            label={tr.lblTempDirectory}
            value={general.temp_directory_path}
            placeholder={tr.placeholderPathOverride}
            effectiveLabel={tempEffective}
            disabled={busy}
            pickTitle={pickTitle}
            onChange={(value) => onChange({ temp_directory_path: value })}
            onPick={() => void pickInto("temp_directory_path")}
          />
        )}
      </DirectorySection>

      {showModelsDirectory ? (
        <DirectorySection title={tr.secModelsDirectory} hint={tr.helpModelsDirectoryShort}>
          <PathField
            label={tr.lblModelsDirectory}
            value={general.models_directory_path}
            placeholder={tr.placeholderPathOverride}
            effectiveLabel={modelsEffective}
            disabled={busy}
            pickTitle={pickTitle}
            onChange={(value) => onChange({ models_directory_path: value })}
            onPick={() => void pickInto("models_directory_path")}
          />
        </DirectorySection>
      ) : null}
    </section>
  );
}
