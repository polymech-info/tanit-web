/** Nesting depth from a flattened block path (counts container segments like consequent/items). */
export function wiringBlockDepth(path: string): number {
  if (!path) return 0;
  return path
    .split("/")
    .filter((segment) => segment.length > 0 && !/^\d+$/.test(segment))
    .length;
}

export const WIRING_INDENT_STEP_PX = 26;
export const WIRING_BLOCK_NODE_WIDTH_PX = 500;
