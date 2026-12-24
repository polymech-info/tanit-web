/** Trigger-sourced extra typeahead rows: types, filtering, selection resolution. */
import type { LucideIcon } from "lucide-react";

/** Minimum shape for a trigger-sourced typeahead row (pre-sorted by caller). */
export type SearchExtraItem = {
  id: string;
  /** Semantic kind, e.g. `file`, `folder`, or any custom host label. */
  kind: string;
  label: string;
  /** Muted secondary line — path, scope, hint, etc. */
  description: string;
  icon: LucideIcon;
  iconColor?: string;
  /** Tabler filled stem (`zoom-in-area`). When set, the row loads the host SVG. */
  iconName?: string;
  /** Opaque host payload (command id, path, etc.). */
  payload?: unknown;
  /** Hidden from the list; still occupies a slot in some host catalogs. */
  virtual?: boolean;
};

export type SearchExtraItemsConfig = {
  /** Activates when query starts with this prefix (`#cmd`) or via `context.trigger`. */
  trigger: string;
  /** Min chars after trigger before rows appear (default 0). */
  minQueryLength?: number;
  /** Pre-sorted; client filters by label/description substring. */
  items: SearchExtraItem[];
};

/** External editor stripped the trigger prefix (e.g. chat `@play` → `{ trigger: "@", query: "play" }`). */
export type SearchExtraItemsContext = {
  trigger: string;
  query: string;
};

export function filterExtraItems(items: SearchExtraItem[], query: string): SearchExtraItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((item) => {
    const label = item.label.toLowerCase();
    const description = item.description.toLowerCase();
    return label.includes(needle) || description.includes(needle);
  });
}

export function resolveActiveExtraItems(
  optionsQuery: string,
  groups: SearchExtraItemsConfig[] | undefined,
  context?: SearchExtraItemsContext | null,
): SearchExtraItem[] {
  if (!groups?.length) return [];

  if (context) {
    const group = groups.find((entry) => entry.trigger === context.trigger);
    if (!group) return [];
    const minLen = group.minQueryLength ?? 0;
    if (context.query.trim().length < minLen) return [];
    return filterExtraItems(group.items, context.query);
  }

  const query = optionsQuery.trim();
  for (const group of groups) {
    if (!group.trigger) continue;
    if (!query.startsWith(group.trigger)) continue;
    const fragment = query.slice(group.trigger.length);
    const minLen = group.minQueryLength ?? 0;
    if (fragment.trim().length < minLen) return [];
    return filterExtraItems(group.items, fragment);
  }

  return [];
}

export function isTypeaheadOpen(params: {
  optionsQuery: string;
  minSearchQueryLength?: number;
  hitCount: number;
  extraItemCount: number;
}): boolean {
  const minSearch = params.minSearchQueryLength ?? 2;
  const searchOpen = params.optionsQuery.trim().length >= minSearch && params.hitCount >= 1;
  const extraOpen = params.extraItemCount >= 1;
  return searchOpen || extraOpen;
}

export function typeaheadRowCount(hitCount: number, extraItemCount: number): number {
  return Math.max(0, hitCount) + Math.max(0, extraItemCount);
}

export function resolveTypeaheadSelection<TExtra extends SearchExtraItem, THit>(
  selectedIndex: number,
  extraItems: TExtra[],
  hits: THit[],
): { type: "extra"; item: TExtra; index: number } | { type: "hit"; hit: THit; index: number } | null {
  if (selectedIndex < 0) return null;
  if (selectedIndex < extraItems.length) {
    const item = extraItems[selectedIndex];
    return item ? { type: "extra", item, index: selectedIndex } : null;
  }
  const hitIndex = selectedIndex - extraItems.length;
  const hit = hits[hitIndex];
  return hit ? { type: "hit", hit, index: hitIndex } : null;
}
