import type { ParamKind } from "./manifest";
import { paramKind } from "./manifest";

const NUMERIC_KINDS = new Set<ParamKind>(["integer", "float", "duration_ms"]);
const STRING_KINDS = new Set<ParamKind>([
  "string",
  "prompt",
  "shortcut",
  "api_key",
  "tool_name",
  "device_name",
  "color",
  "enum",
]);
const PATH_KINDS = new Set<ParamKind>([
  "file_path",
  "dir_path",
  "audio_path",
  "image_path",
  "video_path",
  "output_path",
  "screen_input",
  "video_input",
]);

function normalizePortKind(kind: string | undefined): ParamKind | null {
  if (!kind || kind === "unknown" || kind === "value") return null;
  return paramKind({ kind });
}

export type WiringKindCompatOptions = {
  sourceSupportedKinds?: string[];
};

export function wiringKindsCompatible(
  sourceKind: string | undefined,
  targetKind: string | undefined,
  options: WiringKindCompatOptions = {},
): boolean {
  const supported = options.sourceSupportedKinds?.filter(Boolean);
  if (supported?.length) {
    return supported.some((kind) => wiringKindsCompatible(kind, targetKind));
  }

  const source = normalizePortKind(sourceKind);
  const target = normalizePortKind(targetKind);
  if (!source || !target) return true;
  if (source === target) return true;

  if (target === "json_value" || target === "expression" || target === "args_list") return true;
  if (source === "json_value") return true;

  if (NUMERIC_KINDS.has(source) && NUMERIC_KINDS.has(target)) return true;

  if (target === "string" || STRING_KINDS.has(target)) {
    if (STRING_KINDS.has(source) || NUMERIC_KINDS.has(source) || source === "boolean") return true;
    if (PATH_KINDS.has(source)) return true;
  }

  if (PATH_KINDS.has(target)) {
    if (source === "string" || PATH_KINDS.has(source)) return true;
  }

  if (target === "boolean") {
    if (source === "boolean" || NUMERIC_KINDS.has(source) || source === "string") return true;
    return false;
  }

  if (target === "integer" || target === "float" || target === "duration_ms") {
    if (NUMERIC_KINDS.has(source) || source === "boolean" || source === "string") return true;
  }

  if (target === "flags" && (NUMERIC_KINDS.has(source) || source === "integer")) return true;

  if (target === "variable_ref") {
    return source === "string" || STRING_KINDS.has(source);
  }

  return false;
}

export function formatWiringTypeMismatch(sourceKind: string, targetKind: string): string {
  return `Type mismatch: ${sourceKind} → ${targetKind}`;
}

export function wiringTypeMismatchMessage(
  sourceKind: string | undefined,
  targetKind: string | undefined,
  options: WiringKindCompatOptions = {},
): string | undefined {
  const source = sourceKind && sourceKind !== "unknown" && sourceKind !== "value" ? sourceKind : undefined;
  const target = targetKind && targetKind !== "unknown" ? targetKind : undefined;
  if (!source || !target) return undefined;
  if (wiringKindsCompatible(source, target, options)) return undefined;
  return formatWiringTypeMismatch(source, target);
}
