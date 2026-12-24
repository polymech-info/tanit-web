/** Collected-entity model: kind resolution, label/description helpers, icon style. */
import { Sparkles } from "lucide-react";

import { CATEGORY_STYLE, getExt, getMimeCategory } from "./helpers";
import type { SearchExtraItem } from "./searchExtraItems";
import type { SearchHit } from "./SearchResults";

export type SearchCollectEntityKind = string;

export type SearchCollectedEntity = {
  id: string;
  kind: SearchCollectEntityKind;
  label: string;
  description: string;
  hit?: SearchHit;
  extraItem?: SearchExtraItem;
};

export function collectEntityLabel(entity: SearchCollectedEntity): string {
  if (entity.extraItem) return entity.extraItem.label;
  if (entity.label) return entity.label;
  return collectEntityLabelFromHit(entity.hit);
}

export function collectEntityDescription(entity: SearchCollectedEntity): string {
  if (entity.extraItem) return entity.extraItem.description;
  if (entity.description) return entity.description;
  return entity.hit?.path || "";
}

function collectEntityLabelFromHit(hit?: SearchHit): string {
  if (!hit) return "(untitled)";
  const path = hit.path || "";
  const normalized = path.replace(/[\\/]+$/, "");
  const parts = normalized.split(/[\\/]+/);
  return parts[parts.length - 1] || hit.title || "(untitled)";
}

export function resolveCollectEntityKind(hit: SearchHit): "file" | "folder" {
  const metaType = hit.metadata?.type;
  if (metaType === "dir" || metaType === "folder") return "folder";
  if (hit.contentType === "inode/directory") return "folder";
  const path = hit.path || "";
  if (/[\\/]$/.test(path)) return "folder";
  return "file";
}

export function createCollectedEntity(hit: SearchHit): SearchCollectedEntity {
  const kind = resolveCollectEntityKind(hit);
  const label = collectEntityLabelFromHit(hit);
  return {
    id: `${hit.path || hit.title || "hit"}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    label,
    description: hit.path || "",
    hit,
  };
}

/** Filesystem path on a typeahead extra (string payload, `{ path }`, or a path-like description). */
export function extraItemPath(item: SearchExtraItem): string {
  const payload = item.payload;
  if (typeof payload === "string") {
    const path = payload.trim();
    if (path) return path;
  } else if (payload && typeof payload === "object") {
    const path = String((payload as { path?: unknown }).path || "").trim();
    if (path) return path;
  }
  const desc = String(item.description || "").trim();
  if ((item.kind === "file" || item.kind === "folder") && /[\\/]/.test(desc))
    return desc;
  return "";
}

export function collectEntityPath(entity: SearchCollectedEntity): string {
  if (entity.extraItem) {
    const fromExtra = extraItemPath(entity.extraItem);
    if (fromExtra) return fromExtra;
  }
  const hitPath = String(entity.hit?.path || "").trim();
  if (hitPath) return hitPath;
  const desc = String(entity.description || "").trim();
  if ((entity.kind === "file" || entity.kind === "folder" || entity.kind === "skill") && /[\\/]/.test(desc))
    return desc;
  return "";
}

export function createCollectedEntityFromExtra(item: SearchExtraItem): SearchCollectedEntity {
  const path = extraItemPath(item);
  return {
    id: `${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: item.kind,
    label: item.label,
    description: path || item.description,
    extraItem: item,
    hit: path ? { title: item.label, path } : undefined,
  };
}

export function collectEntityIconStyle(entity: SearchCollectedEntity) {
  if (entity.extraItem) {
    return {
      Icon: entity.extraItem.icon,
      color: entity.extraItem.iconColor,
    };
  }
  if (entity.kind === "skill") {
    return { Icon: Sparkles, color: "#0d9488" };
  }
  const hit = entity.hit;
  if (!hit) {
    const fallback = CATEGORY_STYLE.other;
    return { Icon: fallback.icon, color: fallback.color };
  }
  const kind = entity.kind === "folder" ? "folder" : resolveCollectEntityKind(hit);
  const name = collectEntityLabelFromHit(hit);
  const category = kind === "folder"
    ? "dir"
    : getMimeCategory({
      name,
      path: hit.path || name,
      mime: hit.contentType,
      type: "file",
    } as Parameters<typeof getMimeCategory>[0]);
  const style = CATEGORY_STYLE[category];
  const Icon = style.icon;
  return { Icon, color: style.color, ext: getExt(name) };
}
