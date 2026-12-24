import type { CommandPlatformId } from "../command-platforms";
import type { CommandRequirementId } from "../command-requirements";
import type { CommandTagId } from "../command-tags";
import { reassignGroupIds } from "./commandTransfer";
import type { CommandExtensionMap, CustomCommandGroup, CustomCommandItem, CustomCommandsDocument } from "./types";
import { normalizeExtensionMaps } from "./extensionMaps";

export type RemoteCommandPackMeta = {
  title: string;
  description: string;
  tags: CommandTagId[];
  requirements: CommandRequirementId[];
  platforms: Partial<Record<CommandPlatformId, boolean>> | undefined;
  pricing: CustomCommandItem["pricing"];
  author: CustomCommandItem["author"];
  uuid: string | undefined;
  extension_maps: CommandExtensionMap[] | undefined;
};

export type RemoteCommandPack = {
  folder: string;
  document: CustomCommandsDocument;
  meta: RemoteCommandPackMeta;
  remoteBytes: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function collectCommandItems(groups: CustomCommandGroup[]): CustomCommandItem[] {
  const items: CustomCommandItem[] = [];
  for (const group of groups) {
    for (const item of group.items || []) {
      if (item.type === "separator") continue;
      items.push(item);
      if (item.type === "dropdown") {
        for (const child of item.items || []) {
          if (child.type !== "separator") items.push(child);
        }
      }
    }
  }
  return items;
}

function uniqueTags(items: readonly CustomCommandItem[]): CommandTagId[] {
  const tags = new Set<CommandTagId>();
  for (const item of items) {
    for (const tag of item.tags || []) tags.add(tag);
  }
  return [...tags];
}

function uniqueRequirements(items: readonly CustomCommandItem[]): CommandRequirementId[] {
  const requirements = new Set<CommandRequirementId>();
  for (const item of items) {
    for (const req of item.requirements || []) requirements.add(req);
  }
  return [...requirements];
}

function mergeExtensionMaps(items: readonly CustomCommandItem[]): CommandExtensionMap[] | undefined {
  const rows: CommandExtensionMap[] = [];
  for (const item of items) {
    rows.push(...(normalizeExtensionMaps(item.extension_maps) || []));
  }
  return rows.length ? rows : undefined;
}

function humanizeFolderName(folder: string): string {
  return folder
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function extractPackMeta(
  folder: string,
  document: CustomCommandsDocument,
): RemoteCommandPackMeta {
  const groups = document.ribbon?.groups || [];
  const group = groups[0];
  const items = collectCommandItems(groups);
  const item = items[0];
  return {
    title: group?.label || item?.label || humanizeFolderName(folder),
    description: group?.description || item?.description || item?.tooltip || "",
    tags: uniqueTags(items),
    requirements: uniqueRequirements(items),
    platforms: item?.platforms,
    pricing: item?.pricing,
    author: item?.author,
    uuid: item?.uuid,
    extension_maps: mergeExtensionMaps(items),
  };
}

export function parseRemoteCommandDocument(json: string, folder: string): CustomCommandsDocument {
  const trimmed = json.trim();
  if (!trimmed) throw new Error("commands.json is empty");
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error("Invalid commands.json");
  }
  if (!isRecord(parsed)) throw new Error("Invalid commands.json shape");

  if (parsed.ribbon && isRecord(parsed.ribbon)) {
    return parsed as CustomCommandsDocument;
  }
  if (parsed.command && isRecord(parsed.command)) {
    const command = parsed.command as CustomCommandItem;
    const meta = isRecord(parsed.meta) ? parsed.meta : parsed;
    return {
      ribbon: {
        groups: [{
          id: folder,
          label: typeof meta.title === "string" ? meta.title : humanizeFolderName(folder),
          description: typeof meta.description === "string" ? meta.description : undefined,
          items: [command],
        }],
      },
    };
  }
  if (Array.isArray(parsed.items)) {
    return { ribbon: { groups: [parsed as CustomCommandGroup] } };
  }
  if (parsed.type === "button" || parsed.type === "dropdown" || parsed.type === "separator" || parsed.label) {
    return {
      ribbon: {
        groups: [{
          id: folder,
          label: humanizeFolderName(folder),
          items: [parsed as CustomCommandItem],
        }],
      },
    };
  }
  throw new Error("Unrecognized commands.json shape");
}

export function buildRemoteCommandPack(
  folder: string,
  json: string,
  remoteBytes = 0,
): RemoteCommandPack {
  const document = parseRemoteCommandDocument(json, folder);
  return {
    folder,
    document,
    meta: extractPackMeta(folder, document),
    remoteBytes,
  };
}

export function mergeRemoteCommandPack(
  groups: CustomCommandGroup[],
  pack: RemoteCommandPack,
): CustomCommandGroup[] {
  const imported = (pack.document.ribbon?.groups || []).map(reassignGroupIds);
  if (!imported.length) {
    const fallback = reassignGroupIds({
      label: pack.meta.title,
      description: pack.meta.description,
      items: [],
    });
    return [...groups, fallback];
  }
  return [...groups, ...imported];
}
