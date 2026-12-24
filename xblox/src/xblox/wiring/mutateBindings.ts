import type { BlockNode } from "@/schema/blocks-file";
import { getBlockAtPath, updateAtPath } from "@/xblox/react/BlockModel";
import type { WiringEdgeDeleteAction } from "./types";

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function removeBindingAtPath(
  blocks: BlockNode[],
  blockPath: string,
  param: string,
): BlockNode[] {
  const block = getBlockAtPath(blocks, blockPath);
  const record = objectRecord(block);
  if (!record) return blocks;

  const rawBindings = record.bindings;
  if (!rawBindings || typeof rawBindings !== "object" || Array.isArray(rawBindings)) {
    return blocks;
  }

  const bindings = { ...(rawBindings as Record<string, unknown>) };
  delete bindings[param];
  if (!Object.keys(bindings).length) {
    // updateAtPath merges patches; omitting the key would preserve the old map.
    // `undefined` removes it from the live projection and JSON serialization.
    return updateAtPath(blocks, blockPath, { bindings: undefined });
  }
  return updateAtPath(blocks, blockPath, { bindings });
}

export function addBlockOutputBinding(
  blocks: BlockNode[],
  blockPath: string,
  param: string,
  sourceBlockId: string,
  outputSlot: string,
): BlockNode[] {
  const block = getBlockAtPath(blocks, blockPath);
  const record = objectRecord(block);
  if (!record) return blocks;

  const rawBindings = record.bindings;
  const bindings = rawBindings && typeof rawBindings === "object" && !Array.isArray(rawBindings)
    ? { ...(rawBindings as Record<string, unknown>) }
    : {};

  bindings[param] = {
    kind: "blockOutput",
    blockId: sourceBlockId,
    output: outputSlot,
  };

  return updateAtPath(blocks, blockPath, { bindings });
}

export function setBlockStoreAs(
  blocks: BlockNode[],
  blockPath: string,
  storeAs: string,
): BlockNode[] {
  const name = storeAs.trim();
  if (!name) return blocks;
  return updateAtPath(blocks, blockPath, { storeAs: name });
}

/** Read a scope variable name from an inline param value (not a binding). */
export function parseScopeVariableRef(
  value: unknown,
  paramKind = "string",
): string | null {
  if (paramKind === "variable_ref") {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = trimmed.match(/^\$\{([^}]+)\}$/);
  return match?.[1]?.trim() || null;
}

/** Point a param at a scope variable via inline value — no binding object. */
export function setParamScopeReference(
  blocks: BlockNode[],
  blockPath: string,
  param: string,
  variableName: string,
  paramKind = "string",
): BlockNode[] {
  const block = getBlockAtPath(blocks, blockPath);
  const record = objectRecord(block);
  if (!record) return blocks;

  const name = variableName.trim();
  if (!name) return blocks;

  const value = paramKind === "variable_ref" ? name : `\${${name}}`;
  const rawBindings = record.bindings;
  const patch: Record<string, unknown> = { [param]: value };

  if (rawBindings && typeof rawBindings === "object" && !Array.isArray(rawBindings)) {
    const bindings = { ...(rawBindings as Record<string, unknown>) };
    delete bindings[param];
    patch.bindings = Object.keys(bindings).length ? bindings : undefined;
  }

  return updateAtPath(blocks, blockPath, patch);
}

export function addScopeVariableBinding(
  blocks: BlockNode[],
  blockPath: string,
  param: string,
  variableName: string,
): BlockNode[] {
  const block = getBlockAtPath(blocks, blockPath);
  const record = objectRecord(block);
  if (!record) return blocks;

  const rawBindings = record.bindings;
  const bindings = rawBindings && typeof rawBindings === "object" && !Array.isArray(rawBindings)
    ? { ...(rawBindings as Record<string, unknown>) }
    : {};

  const name = variableName.trim();
  if (!name) return blocks;

  bindings[param] = {
    kind: "scopeVariable",
    variable: name,
    name,
  };

  return updateAtPath(blocks, blockPath, { bindings, [param]: undefined });
}

export function clearParamAtPath(
  blocks: BlockNode[],
  blockPath: string,
  param: string,
  expectedVariable?: string,
): BlockNode[] {
  const block = getBlockAtPath(blocks, blockPath);
  const record = objectRecord(block);
  if (!record || !(param in record)) return blocks;

  const current = record[param];
  if (expectedVariable) {
    const ref = parseScopeVariableRef(current);
    const mentions = typeof current === "string" && current.includes(`\${${expectedVariable}}`);
    if (ref && ref !== expectedVariable && !mentions) return blocks;
  }

  // Keep the key as an empty string so JSON/native round-trips cannot drop
  // sibling blocks or other interpolations the way `undefined` can.
  return updateAtPath(blocks, blockPath, { [param]: "" });
}

export function clearBlockStoreAs(
  blocks: BlockNode[],
  blockPath: string,
): BlockNode[] {
  const block = getBlockAtPath(blocks, blockPath);
  const record = objectRecord(block);
  if (!record || record.storeAs === undefined) return blocks;
  return updateAtPath(blocks, blockPath, { storeAs: undefined });
}

export function applyWiringEdgeDelete(
  blocks: BlockNode[],
  action: WiringEdgeDeleteAction,
): BlockNode[] {
  if (action.kind === "binding") {
    return removeBindingAtPath(blocks, action.blockPath, action.param);
  }
  if (action.kind === "clearParam") {
    return clearParamAtPath(blocks, action.blockPath, action.param, action.variable);
  }
  if (action.kind === "clearStoreAs") {
    return clearBlockStoreAs(blocks, action.blockPath);
  }
  return blocks;
}
