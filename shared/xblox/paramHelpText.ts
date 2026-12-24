import type { BlockManifestParam } from "./manifest";

/** Format a manifest default/current value the same way the Help panel does. */
export function formatManifestValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value === "" ? null : `"${value}"`;
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }
  return String(value);
}

function paramSourceLine(param: BlockManifestParam): string | null {
  if (param.uses_previous) return "← PREVIOUS";
  if (param.source === "variable" && param.source_ref) return `← ${param.source_ref}`;
  if (param.source === "expression" && param.source_ref) return `← expr ${param.source_ref}`;
  return null;
}

function resolveLine(param: BlockManifestParam): string | null {
  const tokens = param.resolve ?? [];
  const bits: string[] = [];
  if (tokens.includes("variables")) bits.push("${var}");
  if (tokens.includes("globs")) bits.push("glob");
  if (tokens.includes("custom")) bits.push("custom");
  return bits.length ? bits.join(" · ") : null;
}

/** Help-panel-style metadata lines for a manifest param (no React). */
export function formatParamHelpLines(
  param: BlockManifestParam,
  options?: { currentValue?: unknown },
): string[] {
  const lines: string[] = [];
  const description = typeof param.description === "string" ? param.description.trim() : "";
  if (description) lines.push(description);

  const header: string[] = [`type: ${param.kind}`];
  if (param.required) header.push("required");
  const source = paramSourceLine(param);
  if (source) header.push(source);
  lines.push(header.join(" · "));

  const dflt = formatManifestValue(param.default);
  if (dflt !== null) lines.push(`default: ${dflt}`);

  if (options && "currentValue" in options) {
    const currentStr = formatManifestValue(options.currentValue);
    if (currentStr !== null) lines.push(`current: ${currentStr}`);
  }

  if (Array.isArray(param.enum_values) && param.enum_values.length > 0) {
    lines.push(`values: ${param.enum_values.join(", ")}`);
  }

  if (Array.isArray(param.flags) && param.flags.length > 0) {
    lines.push(
      param.flags
        .map((flag) => (flag.description ? `${flag.label} — ${flag.description}` : flag.label))
        .join("\n"),
    );
  }

  if (param.min !== undefined && param.max !== undefined) {
    lines.push(`range: ${param.min}–${param.max}`);
  } else if (param.min !== undefined) {
    lines.push(`min: ${param.min}`);
  } else if (param.max !== undefined) {
    lines.push(`max: ${param.max}`);
  }

  if (Array.isArray(param.constraints) && param.constraints.length > 0) {
    lines.push(`requires: ${param.constraints.join(", ")}`);
  }

  const resolve = resolveLine(param);
  if (resolve) lines.push(resolve);

  return lines;
}

export function formatParamTooltipText(
  param: BlockManifestParam,
  currentValue?: unknown,
): string | undefined {
  const lines = formatParamHelpLines(param, { currentValue });
  const text = lines.join("\n\n").trim();
  return text || undefined;
}
