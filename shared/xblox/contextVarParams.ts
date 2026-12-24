import type { BlockManifestParam } from "./manifest";

const SCOPE_REF = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/;

function soleScopeVarRef(value: unknown): string {
  if (typeof value !== "string") return "";
  const match = SCOPE_REF.exec(value);
  return match?.[1] ?? "";
}

/** Bindings of the form `"hud": "${hud}"` → ParamDef for that context var. */
export function paramsFromBlockBindings(
  block: Record<string, unknown> | null | undefined,
  params: BlockManifestParam[] | undefined,
): Record<string, BlockManifestParam> {
  const out: Record<string, BlockManifestParam> = {};
  if (!block || !params?.length) return out;
  for (const param of params) {
    const varName = soleScopeVarRef(block[param.name]);
    if (!varName) continue;
    if (!out[varName] || param.name === varName)
      out[varName] = { ...param, name: varName };
  }
  return out;
}
