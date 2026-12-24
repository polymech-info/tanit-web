import type { WorkflowId, WorkflowTurnOverride } from "./types";

/** Filmstrip stills for image_transform / image_create. Order is not start/end. */
export function renderStillsBagInject(contextPaths: string[]): string {
  const stills = contextPaths.map((p) => p.trim()).filter(Boolean);
  if (!stills.length) return "";
  let s = "Filmstrip: stills\n";
  for (const p of stills) s += `  - ${p}\n`;
  s +=
    "paths = the destination being edited (one image).\n" +
    "Other stills MUST go in options.reference_images (content to insert, logo, style).\n" +
    "Naming a file in the prompt does not send its pixels.\n" +
    "Do not put both files in paths — that edits each independently.\n";
  return s;
}

export function stillsBagTurnOverride(
  id: WorkflowId,
  contextPaths: string[],
): WorkflowTurnOverride {
  const stills = contextPaths.map((p) => p.trim()).filter(Boolean);
  if (stills.length < 2) return { id };
  return {
    id,
    inject: renderStillsBagInject(stills),
  };
}
