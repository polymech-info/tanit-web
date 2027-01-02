export * from "@pm/shared/providers/catalog";
export type { ImageModelRow, ReplicateCollectionRow } from "@pm/shared/providers/types";

/**
 * Trial flag: render A2UI v0.9/v1.0 surfaces (`role: "ui"` and fenced ```a2ui blocks).
 * Flip to `false` to disable completely (lazy chunk will never load).
 */
export const PM_A2UI_ENABLED = true;

/** Trial flag: allow A2UI `Html` component (sandboxed `allow-scripts` iframe without same-origin). */
export const PM_A2UI_HTML_ENABLED = true;
