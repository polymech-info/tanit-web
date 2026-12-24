import { useState } from "react";
import { Checkbox } from "../ui/checkbox";

type BackupLabels = {
  title: string;
  secSettingsFile: string;
  descSettingsFile: string;
  lblEncryptExport: string;
  btnExportSettings: string;
  btnImportSettings: string;
  secClipboard: string;
  descClipboard: string;
  btnCopyToClipboard: string;
  btnPasteFromClipboard: string;
  secProfileArchive: string;
  descProfileArchive: string;
  btnExportArchive: string;
  btnImportArchive: string;
  secPmbackup: string;
  descPmbackup: string;
  hintCloudStorageKey: string;
  lblAdvancedBackupKey: string;
  helpAdvancedBackupKey: string;
  btnExportCloudStorageKey: string;
  btnImportCloudStorageKey: string;
  btnRegenerateCloudStorageKey: string;
  lblProfileEncryption: string;
  helpProfileEncryption: string;
  btnResetProfileEncryption: string;
  lblPmbackupPassphrase: string;
  helpPmbackupPassphrase: string;
  btnExportPmbackup: string;
  btnImportPmbackup: string;
  secCloudSync: string;
  descCloudSync: string;
  lblCloudRemoteDir: string;
  lblCloudIncludeCommands: string;
  lblCloudIncludeMcp: string;
  lblCloudIncludePrompts: string;
  lblCloudIncludeHomePage: string;
  btnCloudUpload: string;
  btnCloudDownload: string;
  tabLocalBackup?: string;
  tabCloudBackup?: string;
  secSecureAssets?: string;
  descSecureAssets?: string;
  btnEditAsset?: string;
  btnImportAsset?: string;
  btnExportAsset?: string;
};

export type SecureAssetRow = {
  id: string;
  label: string;
  uri: string;
  description?: string;
};

type Props = {
  busy: boolean;
  encryptExport: boolean;
  labels: BackupLabels;
  onEncryptExportChange: (value: boolean) => void;
  onExportSettings: () => void;
  onImportSettings: () => void;
  onCopyToClipboard: () => void;
  onPasteFromClipboard: () => void;
  onExportArchive: () => void;
  onImportArchive: () => void;
  cloudStorageKeyPath?: string;
  pmbackupPassphrase: string;
  onPmbackupPassphraseChange: (value: string) => void;
  onExportCloudStorageKey: () => void;
  onImportCloudStorageKey: () => void;
  onRegenerateCloudStorageKey: () => void;
  onResetProfileEncryption: () => Promise<string>;
  onExportPmbackup: () => void;
  onImportPmbackup: () => void;
  cloudRemoteDir: string;
  includeCloudCommands: boolean;
  includeCloudMcp: boolean;
  includeCloudPrompts: boolean;
  includeCloudHomePage: boolean;
  onCloudRemoteDirChange: (value: string) => void;
  onIncludeCloudCommandsChange: (value: boolean) => void;
  onIncludeCloudMcpChange: (value: boolean) => void;
  onIncludeCloudPromptsChange: (value: boolean) => void;
  onIncludeCloudHomePageChange: (value: boolean) => void;
  showIncludeHomePage?: boolean;
  onCloudUpload: () => void;
  onCloudDownload: () => void;
  showCloudSync?: boolean;
  showEncryptExport?: boolean;
  showEditAsset?: boolean;
  secureAssets?: SecureAssetRow[];
  onEditSecureAsset?: (asset: SecureAssetRow) => void;
  onImportSecureAsset?: (asset: SecureAssetRow) => void;
  onExportSecureAsset?: (asset: SecureAssetRow) => void;
};

const sectionClassName = "border-t border-zinc-200 py-5 first:border-t-0 first:pt-0 last:pb-0 dark:border-zinc-700";
const sectionTitleClassName = "mb-1.5 mt-0 text-sm font-semibold";
const descriptionClassName = "mb-2.5 mt-0 text-[13px] leading-snug text-zinc-500 dark:text-zinc-400";
const actionsClassName = "flex flex-wrap gap-2";
const assetListClassName = "flex flex-col gap-2";
const assetRowClassName = "flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-[9px] dark:border-zinc-700 dark:bg-zinc-900";
const assetMainClassName = "flex min-w-0 flex-1 flex-col gap-0.5";
const assetMetaClassName = "overflow-hidden text-ellipsis whitespace-nowrap text-xs text-zinc-500 dark:text-zinc-400";
const cloudControlsClassName = "my-2.5 mb-3 flex flex-col gap-2";
const cloudFieldRowClassName = "flex items-center gap-2";
const cloudLabelClassName = "shrink-0 whitespace-nowrap text-[0.82rem] text-zinc-600 after:content-[':'] dark:text-zinc-400";
const cloudInputClassName = "min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-inherit [font:inherit] focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-blue-500 disabled:opacity-65 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";
const tabClassName = "relative -mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500";

export function BackupSettingsPanel({
  busy,
  encryptExport,
  labels,
  onEncryptExportChange,
  onExportSettings,
  onImportSettings,
  onCopyToClipboard,
  onPasteFromClipboard,
  onExportArchive,
  onImportArchive,
  cloudStorageKeyPath,
  pmbackupPassphrase,
  onPmbackupPassphraseChange,
  onExportCloudStorageKey,
  onImportCloudStorageKey,
  onRegenerateCloudStorageKey,
  onResetProfileEncryption,
  onExportPmbackup,
  onImportPmbackup,
  cloudRemoteDir,
  includeCloudCommands,
  includeCloudMcp,
  includeCloudPrompts,
  includeCloudHomePage,
  onCloudRemoteDirChange,
  onIncludeCloudCommandsChange,
  onIncludeCloudMcpChange,
  onIncludeCloudPromptsChange,
  onIncludeCloudHomePageChange,
  showIncludeHomePage = true,
  onCloudUpload,
  onCloudDownload,
  showCloudSync = true,
  showEncryptExport = true,
  showEditAsset = true,
  secureAssets = [],
  onEditSecureAsset,
  onImportSecureAsset,
  onExportSecureAsset,
}: Props) {
  const [activeView, setActiveView] = useState<"local" | "cloud">("local");
  const [profileKeyStatus, setProfileKeyStatus] = useState("");

  const encryptedBackupControls = (showLocalActions: boolean) => (
    <div className={sectionClassName}>
      <h3 className={sectionTitleClassName}>{labels.secPmbackup}</h3>
      <p className={descriptionClassName}>{labels.descPmbackup}</p>
      <div className={cloudControlsClassName}>
        <div className={cloudFieldRowClassName}>
          <label className={cloudLabelClassName} htmlFor={`pm-pmbackup-passphrase-${activeView}`}>
            {labels.lblPmbackupPassphrase}
          </label>
          <input
            id={`pm-pmbackup-passphrase-${activeView}`}
            className={cloudInputClassName}
            type="password"
            value={pmbackupPassphrase}
            onChange={(event) => onPmbackupPassphraseChange(event.target.value)}
            autoComplete="off"
            disabled={busy}
          />
        </div>
        <small className={assetMetaClassName}>{labels.helpPmbackupPassphrase}</small>
        <label className="pm-check-row m-0">
          <Checkbox
            checked={includeCloudCommands}
            onCheckedChange={(value) => onIncludeCloudCommandsChange(value === true)}
            disabled={busy}
          />
          <span>{labels.lblCloudIncludeCommands}</span>
        </label>
        <label className="pm-check-row m-0">
          <Checkbox
            checked={includeCloudMcp}
            onCheckedChange={(value) => onIncludeCloudMcpChange(value === true)}
            disabled={busy}
          />
          <span>{labels.lblCloudIncludeMcp}</span>
        </label>
        <label className="pm-check-row m-0">
          <Checkbox
            checked={includeCloudPrompts}
            onCheckedChange={(value) => onIncludeCloudPromptsChange(value === true)}
            disabled={busy}
          />
          <span>{labels.lblCloudIncludePrompts}</span>
        </label>
        {showIncludeHomePage ? (
          <label className="pm-check-row m-0">
            <Checkbox
              checked={includeCloudHomePage}
              onCheckedChange={(value) => onIncludeCloudHomePageChange(value === true)}
              disabled={busy}
            />
            <span>{labels.lblCloudIncludeHomePage}</span>
          </label>
        ) : null}
      </div>
      {showLocalActions ? (
        <div className={actionsClassName}>
          <button className="btn" type="button" onClick={onExportPmbackup} disabled={busy}>{labels.btnExportPmbackup}</button>
          <button className="btn" type="button" onClick={onImportPmbackup} disabled={busy}>{labels.btnImportPmbackup}</button>
        </div>
      ) : null}
      <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-900">
        <h4 className="mb-1.5 mt-0 text-[13px] font-semibold">{labels.lblAdvancedBackupKey}</h4>
        <p className={descriptionClassName}>{labels.helpAdvancedBackupKey}</p>
        {cloudStorageKeyPath ? (
          <p className={descriptionClassName}>
            {labels.hintCloudStorageKey.replace("{0}", cloudStorageKeyPath)}
          </p>
        ) : null}
        <div className={actionsClassName}>
          <button className="btn" type="button" onClick={onExportCloudStorageKey} disabled={busy}>
            {labels.btnExportCloudStorageKey}
          </button>
          <button className="btn" type="button" onClick={onImportCloudStorageKey} disabled={busy}>
            {labels.btnImportCloudStorageKey}
          </button>
          <button className="btn" type="button" onClick={onRegenerateCloudStorageKey} disabled={busy}>
            {labels.btnRegenerateCloudStorageKey}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="pm-settings-wrap">
      <section className="pm-provider-card">
        <h2 className="mb-3 mt-0">{labels.title}</h2>

        {showCloudSync ? (
          <div
            className="mb-5 flex gap-1 border-b border-zinc-200 dark:border-zinc-700"
            role="tablist"
            aria-label={labels.title}
          >
            <button
              className={`${tabClassName} ${activeView === "local" ? "border-blue-600 text-blue-700 dark:text-blue-400" : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"}`}
              type="button"
              role="tab"
              id="pm-backup-tab-local"
              aria-controls="pm-backup-panel-local"
              aria-selected={activeView === "local"}
              onClick={() => setActiveView("local")}
            >
              {labels.tabLocalBackup ?? "Local import / export"}
            </button>
            <button
              className={`${tabClassName} ${activeView === "cloud" ? "border-blue-600 text-blue-700 dark:text-blue-400" : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"}`}
              type="button"
              role="tab"
              id="pm-backup-tab-cloud"
              aria-controls="pm-backup-panel-cloud"
              aria-selected={activeView === "cloud"}
              onClick={() => setActiveView("cloud")}
            >
              {labels.tabCloudBackup ?? "Cloud backup"}
            </button>
          </div>
        ) : null}

        {activeView === "cloud" && showCloudSync ? (
          <div role="tabpanel" id="pm-backup-panel-cloud" aria-labelledby="pm-backup-tab-cloud">
            {encryptedBackupControls(false)}
            <div className={sectionClassName}>
              <h3 className={sectionTitleClassName}>{labels.secCloudSync}</h3>
              <p className={descriptionClassName}>{labels.descCloudSync}</p>
              <div className={cloudControlsClassName}>
                <div className={cloudFieldRowClassName}>
                  <label className={cloudLabelClassName} htmlFor="pm-cloud-remote-dir">
                    {labels.lblCloudRemoteDir}
                  </label>
                  <input
                    id="pm-cloud-remote-dir"
                    className={cloudInputClassName}
                    value={cloudRemoteDir}
                    onChange={(event) => onCloudRemoteDirChange(event.target.value)}
                    placeholder="settings"
                    disabled={busy}
                  />
                </div>
              </div>
              <div className={actionsClassName}>
                <button className="btn" type="button" onClick={onCloudUpload} disabled={busy}>{labels.btnCloudUpload}</button>
                <button className="btn" type="button" onClick={onCloudDownload} disabled={busy}>{labels.btnCloudDownload}</button>
              </div>
            </div>
          </div>
        ) : (
          <div
            role={showCloudSync ? "tabpanel" : undefined}
            id={showCloudSync ? "pm-backup-panel-local" : undefined}
            aria-labelledby={showCloudSync ? "pm-backup-tab-local" : undefined}
          >
            <div className={sectionClassName}>
              <h3 className={sectionTitleClassName}>{labels.secSettingsFile}</h3>
              <p className={descriptionClassName}>{labels.descSettingsFile}</p>
              {showEncryptExport ? (
                <label className="pm-check-row mb-2.5">
                  <Checkbox checked={encryptExport} onCheckedChange={(value) => onEncryptExportChange(value === true)} />
                  <span>{labels.lblEncryptExport}</span>
                </label>
              ) : null}
              <div className={actionsClassName}>
                <button className="btn" type="button" onClick={onExportSettings} disabled={busy}>{labels.btnExportSettings}</button>
                <button className="btn" type="button" onClick={onImportSettings} disabled={busy}>{labels.btnImportSettings}</button>
              </div>
            </div>

            {showEncryptExport ? (
              <div className={sectionClassName}>
                <h3 className={sectionTitleClassName}>{labels.lblProfileEncryption}</h3>
                <p className={descriptionClassName}>{labels.helpProfileEncryption}</p>
                <div className={actionsClassName}>
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setProfileKeyStatus("");
                      void onResetProfileEncryption().then((message) => {
                        if (message) setProfileKeyStatus(message);
                      });
                    }}
                  >
                    {labels.btnResetProfileEncryption}
                  </button>
                </div>
                {profileKeyStatus ? <p className={descriptionClassName}>{profileKeyStatus}</p> : null}
              </div>
            ) : null}

            <div className={sectionClassName}>
              <h3 className={sectionTitleClassName}>{labels.secProfileArchive}</h3>
              <p className={descriptionClassName}>{labels.descProfileArchive}</p>
              <div className={actionsClassName}>
                <button className="btn" type="button" onClick={onExportArchive} disabled={busy}>{labels.btnExportArchive}</button>
                <button className="btn" type="button" onClick={onImportArchive} disabled={busy}>{labels.btnImportArchive}</button>
              </div>
            </div>

            {encryptedBackupControls(true)}

            {secureAssets.length ? (
              <div className={sectionClassName}>
                <h3 className={sectionTitleClassName}>{labels.secSecureAssets ?? "Secure assets"}</h3>
                <p className={descriptionClassName}>
                  {labels.descSecureAssets ?? "Edit, import, or export signed config assets stored as pm://config documents."}
                </p>
                <div className={assetListClassName}>
                  {secureAssets.map((asset) => (
                    <div className={assetRowClassName} key={asset.id}>
                      <div className={assetMainClassName}>
                        <strong className="text-[13px]">{asset.label}</strong>
                        <span className={assetMetaClassName}>{asset.uri}</span>
                        {asset.description ? <small className={assetMetaClassName}>{asset.description}</small> : null}
                      </div>
                      <div className={actionsClassName}>
                        {showEditAsset ? (
                          <button className="btn" type="button" onClick={() => onEditSecureAsset?.(asset)} disabled={busy || !onEditSecureAsset}>
                            {labels.btnEditAsset ?? "Edit"}
                          </button>
                        ) : null}
                        <button className="btn" type="button" onClick={() => onImportSecureAsset?.(asset)} disabled={busy || !onImportSecureAsset}>
                          {labels.btnImportAsset ?? "Import"}
                        </button>
                        <button className="btn" type="button" onClick={() => onExportSecureAsset?.(asset)} disabled={busy || !onExportSecureAsset}>
                          {labels.btnExportAsset ?? "Export"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className={sectionClassName}>
              <h3 className={sectionTitleClassName}>{labels.secClipboard}</h3>
              <p className={descriptionClassName}>{labels.descClipboard}</p>
              <div className={actionsClassName}>
                <button className="btn" type="button" onClick={onCopyToClipboard} disabled={busy}>{labels.btnCopyToClipboard}</button>
                <button className="btn" type="button" onClick={onPasteFromClipboard} disabled={busy}>{labels.btnPasteFromClipboard}</button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
