import type { TranslationKeys } from "../i18n/types";

export type SettingsErrorDetail = {
  code?: string;
  httpStatus?: number;
  fileSizeBytes?: number;
  remotePath?: string;
  filename?: string;
  keyPath?: string;
  keyFileName?: string;
  backupVersion?: number;
  bodyPreview?: string;
  timeoutMs?: number;
};

export class SettingsRpcError extends Error {
  readonly errorDetail?: SettingsErrorDetail;
  readonly method?: string;

  constructor(message: string, opts?: { errorDetail?: SettingsErrorDetail; method?: string }) {
    super(message);
    this.name = "SettingsRpcError";
    this.errorDetail = opts?.errorDetail;
    this.method = opts?.method;
  }
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function replacePlaceholders(template: string, values: string[]): string {
  return values.reduce((out, value, index) => out.replace(`{${index}}`, value), template);
}

export function formatSettingsRpcError(error: unknown, tr: TranslationKeys): string {
  if (!(error instanceof SettingsRpcError)) {
    return error instanceof Error ? error.message : tr.errGeneralAction;
  }

  const detail = error.errorDetail ?? {};
  const code = detail.code ?? "";
  const method = error.method ?? "";

  if (code === "rpc_timeout") {
    const seconds = detail.timeoutMs ? String(Math.round(detail.timeoutMs / 1000)) : "?";
    if (method.includes("CloudUpload") || method.includes("ExportPmbackup")) {
      return replacePlaceholders(tr.errRpcTimeoutBackupUpload, [seconds]);
    }
    if (method.includes("CloudDownload") || method.includes("ImportPmbackup")) {
      return replacePlaceholders(tr.errRpcTimeoutBackupDownload, [seconds]);
    }
    return replacePlaceholders(tr.errRpcTimeoutGeneric, [seconds, method]);
  }

  if (code === "missing_key_file") {
    const keyPath = detail.keyPath || detail.keyFileName || ".cloud_storage_key";
    return replacePlaceholders(tr.errBackupMissingKey, [keyPath]);
  }

  if (code === "missing_passphrase") {
    return tr.errBackupMissingPassphrase;
  }

  if (code === "decrypt_failed") {
    const filename = typeof detail.filename === "string" ? detail.filename.trim() : "";
    if (filename) return `${tr.errBackupDecryptFailed} (${filename})`;
    return tr.errBackupDecryptFailed;
  }

  if (code === "cloud_upload_http" || code === "cloud_upload_failed") {
    const parts: string[] = [];
    if (detail.httpStatus) parts.push(`HTTP ${detail.httpStatus}`);
    if (detail.fileSizeBytes) parts.push(formatBytes(detail.fileSizeBytes));
    const suffix = parts.length ? ` (${parts.join(", ")})` : "";
    const remote = detail.remotePath ? ` → ${detail.remotePath}` : "";
    const preview = detail.bodyPreview ? `\n${detail.bodyPreview}` : "";
    return `${tr.errCloudUploadFailed}${suffix}${remote}${preview}`.trim();
  }

  if (code === "cloud_download_failed") {
    const remote = detail.remotePath ? ` (${detail.remotePath})` : "";
    return `${tr.errCloudDownloadFailed}${remote}: ${error.message}`.trim();
  }

  return error.message || tr.errGeneralAction;
}
