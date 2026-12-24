/**
 * App version baked by scripts/ninja.mjs into `pm::version` and injected on
 * `window.SYSTEM_CONTEXT.version` for every WebView2 host.
 */

export type AppVersionInfo = {
  version: string;
  gitCommit: string;
  gitDirty: boolean;
  /** "1.0.77" or "1.0.77 (abc1234)". */
  label: string;
};

function readVersionRecord(): Record<string, unknown> | null {
  if (typeof window === "undefined") return null;
  const ctx = (window as Window & { SYSTEM_CONTEXT?: { version?: unknown } }).SYSTEM_CONTEXT;
  const version = ctx?.version;
  if (!version || typeof version !== "object" || Array.isArray(version)) return null;
  return version as Record<string, unknown>;
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

export function readAppVersion(): AppVersionInfo | null {
  const record = readVersionRecord();
  if (!record) return null;
  const version = readString(record, "version");
  const label = (readString(record, "label") || version).replace(/-dirty\b/g, "");
  if (!label) return null;
  return {
    version: version || label,
    gitCommit: readString(record, "gitCommit"),
    gitDirty: record.gitDirty === true,
    label,
  };
}
