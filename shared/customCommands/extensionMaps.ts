import type { CommandExtensionMap } from "./types";

export function normalizeFileExtension(raw: string): string {
  return raw.trim().replace(/^\.+/, "").toLowerCase().replace(/[^a-z0-9+]/g, "");
}

export function parseExtensionTokens(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const ext = normalizeFileExtension(part);
    if (ext && !out.includes(ext)) out.push(ext);
  }
  return out;
}

export function cloneExtensionMaps(maps: CommandExtensionMap[] | undefined): CommandExtensionMap[] {
  if (!Array.isArray(maps)) return [];
  return maps.map((row) => ({
    accepts: Array.isArray(row.accepts) ? [...row.accepts] : [],
    generates: Array.isArray(row.generates) ? [...row.generates] : [],
    description: row.description?.trim() || undefined,
  }));
}

export function normalizeExtensionMaps(
  maps: CommandExtensionMap[] | undefined,
): CommandExtensionMap[] | undefined {
  const next = cloneExtensionMaps(maps)
    .map((row) => ({
      accepts: [...new Set((row.accepts || []).map(normalizeFileExtension).filter(Boolean))],
      generates: [...new Set((row.generates || []).map(normalizeFileExtension).filter(Boolean))],
      description: row.description?.trim() || undefined,
    }))
    .filter((row) => row.accepts.length || row.generates.length);
  return next.length ? next : undefined;
}

export function addExtensionMap(maps: CommandExtensionMap[] | undefined): CommandExtensionMap[] {
  return [...cloneExtensionMaps(maps), { accepts: [], generates: [] }];
}

export function removeExtensionMap(
  maps: CommandExtensionMap[] | undefined,
  index: number,
): CommandExtensionMap[] | undefined {
  const next = cloneExtensionMaps(maps);
  next.splice(index, 1);
  return next.length ? next : undefined;
}

export function patchExtensionMap(
  maps: CommandExtensionMap[] | undefined,
  index: number,
  patch: Partial<CommandExtensionMap>,
): CommandExtensionMap[] {
  const next = cloneExtensionMaps(maps);
  if (!next[index]) return next;
  next[index] = {
    accepts: patch.accepts ?? next[index].accepts,
    generates: patch.generates ?? next[index].generates,
    description: patch.description !== undefined
      ? (patch.description.trim() || undefined)
      : next[index].description,
  };
  return next;
}

export function addExtensionToList(values: string[] | undefined, raw: string): string[] {
  const next = [...(values || [])];
  for (const ext of parseExtensionTokens(raw)) {
    if (!next.includes(ext)) next.push(ext);
  }
  return next;
}

export function removeExtensionFromList(values: string[] | undefined, ext: string): string[] {
  const next = (values || []).filter((value) => value !== ext);
  return next;
}

function formatExtensionList(values: string[] | undefined): string {
  if (!values?.length) return "—";
  return values.map((ext) => `.${ext}`).join(", ");
}

export function formatExtensionMapSummary(row: CommandExtensionMap): string {
  return `${formatExtensionList(row.accepts)} → ${formatExtensionList(row.generates)}`;
}
