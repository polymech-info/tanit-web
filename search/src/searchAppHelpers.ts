/** Utility types and pure functions for SearchApp — path resolution, host option patching, theme. */
import type { SearchIndexOptionsValue } from "@pm/shared/search/SearchIndexOptions";
import type { SearchOptionsValue } from "@pm/shared/search/searchOptionsModel";

export type HostContextView = {
  selection: string[];
  explorerSelection: string[];
  contextExtra: string[];
  folder: string;
  workspace: string;
  path: string;
};

export function normalizePath(value: string): string {
  return String(value || "").trim();
}

function parentDir(path: string): string {
  const value = normalizePath(path).replace(/[\\/]+$/, "");
  if (!value) return "";
  const idx = Math.max(value.lastIndexOf("\\"), value.lastIndexOf("/"));
  if (idx <= 0) return "";
  return value.slice(0, idx);
}

export function pickCurrentFile(context: HostContextView): string {
  const explicit = normalizePath(context.path);
  if (explicit) return explicit;
  const merged = [
    ...context.selection,
    ...context.explorerSelection,
    ...context.contextExtra,
  ].map(normalizePath).filter(Boolean);
  return merged[0] ?? "";
}

export function pickCurrentFolder(context: HostContextView, currentFile: string): string {
  const explicit = normalizePath(context.folder);
  if (explicit) return explicit;
  const fromFile = parentDir(currentFile);
  if (fromFile) return fromFile;
  return normalizePath(context.workspace);
}

/** True for install/build output roots that must not be used as search cwd. */
export function isInstallOrBuildOutputDir(path: string, installDir = ""): boolean {
  const value = normalizePath(path).replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  if (!value) return true;
  if (/(^|\\)dist\\win-x64$/i.test(value) || /\\dist\\win-x64\\/i.test(value + "\\")) return true;
  const install = normalizePath(installDir).replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  if (!install) return false;
  if (value === install) return true;
  const prefix = install.endsWith("\\") ? install : `${install}\\`;
  return value.startsWith(prefix);
}

export function resolveWorkspaceFallback(
  folder: string,
  path: string,
  launchCwd: string,
  installDir: string,
): string {
  const fromFolder = normalizePath(folder);
  if (fromFolder && !isInstallOrBuildOutputDir(fromFolder, installDir)) return fromFolder;
  const fromPath = parentDir(path);
  if (fromPath && !isInstallOrBuildOutputDir(fromPath, installDir)) return fromPath;
  const cwd = normalizePath(launchCwd);
  if (cwd && !isInstallOrBuildOutputDir(cwd, installDir)) return cwd;
  return "";
}

export function displayPath(path: string, basePath: string): string {
  const value = normalizePath(path).replace(/\//g, "\\").replace(/\\+$/, "");
  const base = normalizePath(basePath).replace(/\//g, "\\").replace(/\\+$/, "");
  if (!value) return "";
  if (!base) return value;
  if (value.toLowerCase() === base.toLowerCase()) return ".";
  const prefix = `${base}\\`;
  if (value.toLowerCase().startsWith(prefix.toLowerCase())) return value.slice(prefix.length);
  return value;
}

export function safeLocalStorageGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function safeLocalStorageSet(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* unavailable in some embedded dev contexts */ }
}

function stringListFromUnknown(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
}

export function patchOptionsFromHost(value: unknown): Partial<SearchOptionsValue> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const patch: Partial<SearchOptionsValue> = {};
  const contents = stringListFromUnknown(record.contents);
  const modes = stringListFromUnknown(record.modes);
  const backends = stringListFromUnknown(record.backends);
  const inputs = stringListFromUnknown(record.inputs);
  const indexDirs = stringListFromUnknown(record.indexDirs);
  if (contents) patch.contents = contents;
  if (modes) patch.modes = modes;
  if (backends) patch.backends = backends;
  if (inputs) patch.inputsText = inputs.join("\n");
  if (indexDirs) patch.indexDirsText = indexDirs.join("\n");
  if (typeof record.inputsText === "string") patch.inputsText = record.inputsText;
  if (typeof record.indexDirsText === "string") patch.indexDirsText = record.indexDirsText;
  if (typeof record.adapter === "string") patch.adapter = record.adapter;
  if (typeof record.fingerprint === "string") patch.fingerprint = record.fingerprint;
  if (typeof record.regex === "boolean") patch.regex = record.regex;
  if (typeof record.caseSensitive === "boolean") patch.caseSensitive = record.caseSensitive;
  if (typeof record.wholeWord === "boolean") patch.wholeWord = record.wholeWord;
  if (typeof record.headLimit === "number") patch.headLimit = record.headLimit;
  if (typeof record.offset === "number") patch.offset = record.offset;
  if (typeof record.sort === "string") patch.sort = record.sort as SearchOptionsValue["sort"];
  if (typeof record.includeDetail === "string") patch.includeDetail = record.includeDetail as SearchOptionsValue["includeDetail"];
  return patch;
}

export function patchIndexOptionsFromHost(value: unknown): { patch: Partial<SearchIndexOptionsValue>; start: boolean } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { patch: {}, start: false };
  const record = value as Record<string, unknown>;
  const patch: Partial<SearchIndexOptionsValue> = {};
  const inputs = stringListFromUnknown(record.inputs);
  const indexDirs = stringListFromUnknown(record.indexDirs);
  if (inputs) patch.inputsText = inputs.join("\n");
  if (indexDirs) patch.indexDirText = indexDirs.join("\n");
  if (typeof record.inputsText === "string") patch.inputsText = record.inputsText;
  if (typeof record.indexDirText === "string") patch.indexDirText = record.indexDirText;
  if (typeof record.content === "string") patch.content = record.content === "all" ? "any" : record.content;
  if (typeof record.backend === "string") patch.backend = record.backend;
  if (record.indexPolicy === "same-dir" || record.indexPolicy === "specific-dir" || record.indexPolicy === "disabled") {
    patch.indexPolicy = record.indexPolicy;
  }
  if (typeof record.adapter === "string") patch.adapter = record.adapter === "auto" ? "" : record.adapter;
  if (typeof record.fingerprint === "string") patch.fingerprint = record.fingerprint;
  if (typeof record.model === "string") patch.model = record.model;
  if (typeof record.threads === "number") patch.threads = Math.max(1, record.threads);
  if (typeof record.gpuLayers === "number") patch.gpuLayers = record.gpuLayers;
  if (typeof record.metaPrompt === "string") patch.metaPrompt = record.metaPrompt;
  if (typeof record.reindex === "boolean") patch.reindex = record.reindex;
  return { patch, start: record.start === true };
}
