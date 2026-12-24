import type { SearchExtraItem } from "./searchExtraItems";
import type { SearchHit, SearchScopeGroup } from "./SearchResults";

export type FlatTypeaheadRow =
  | { type: "extra"; item: SearchExtraItem; groupId: string }
  | { type: "hit"; hit: SearchHit; hitIndex: number; groupId: string };

function appendScopeGroupRows(group: SearchScopeGroup, hits: SearchHit[], rows: FlatTypeaheadRow[]) {
  for (const item of group.extraItems ?? []) {
    if (item.virtual) continue;
    rows.push({ type: "extra", item, groupId: group.id });
  }
  for (const hitIndex of group.hitIndices) {
    const hit = hits[hitIndex];
    if (hit) rows.push({ type: "hit", hit, hitIndex, groupId: group.id });
  }
  for (const sub of group.subgroups ?? [])
    appendScopeGroupRows(sub, hits, rows);
}

export function flattenScopeGroupRows(groups: SearchScopeGroup[], hits: SearchHit[]): FlatTypeaheadRow[] {
  const rows: FlatTypeaheadRow[] = [];
  for (const group of groups)
    appendScopeGroupRows(group, hits, rows);
  return rows;
}

function groupRowCount(group: SearchScopeGroup): number {
  const own = (group.extraItems?.filter((i) => !i.virtual).length ?? 0) + group.hitIndices.length;
  return (group.subgroups ?? []).reduce((n, sub) => n + groupRowCount(sub), own);
}

export function scopeGroupRowCount(groups: SearchScopeGroup[]): number {
  return groups.reduce((n, g) => n + groupRowCount(g), 0);
}

export function resolveScopedTypeaheadSelection(
  selectedIndex: number,
  groups: SearchScopeGroup[],
  hits: SearchHit[],
): { type: "extra"; item: SearchExtraItem; index: number } | { type: "hit"; hit: SearchHit; index: number } | null {
  const rows = flattenScopeGroupRows(groups, hits);
  const row = rows[selectedIndex];
  if (!row) return null;
  if (row.type === "extra") {
    return { type: "extra", item: row.item, index: selectedIndex };
  }
  return { type: "hit", hit: row.hit, index: row.hitIndex };
}
