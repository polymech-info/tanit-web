import type { BlockManifestParam } from "@pm/shared/xblox/manifest";
import { formatManifestValue, formatParamTooltipText } from "@pm/shared/xblox/paramHelpText";
import type { WiringBinding, WiringParamValueState } from "./types";

export function formatWiringParamValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    return trimmed;
  }

  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;

  if (Array.isArray(value)) {
    if (!value.length) return null;
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }

  if (typeof value === "object") {
    const keys = Object.keys(value as object);
    if (!keys.length) return null;
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }

  const text = String(value).trim();
  return text || null;
}

function formatBindingDisplay(binding: WiringBinding): string | undefined {
  if (binding.kind === "scopeVariable" && binding.variable) {
    return `\${${binding.variable}}`;
  }
  if (binding.kind === "previous") return "PREVIOUS";
  if (binding.kind === "blockOutput") {
    const block = binding.blockId ?? "?";
    const output = binding.output ?? "result";
    return `${block}.${output}`;
  }
  if (binding.kind === "parameterOperation") return "operation";
  return undefined;
}

function valuesMatchManifest(current: unknown, fallback: unknown): boolean {
  return formatManifestValue(current) === formatManifestValue(fallback);
}

export function resolveWiringParamPresentation(
  param: BlockManifestParam,
  rawValue: unknown,
  binding?: WiringBinding,
): {
  valueState: WiringParamValueState;
  displayValue?: string;
  tooltip?: string;
} {
  const tooltip = formatParamTooltipText(param, rawValue);

  if (binding) {
    return {
      valueState: "bound",
      displayValue: formatBindingDisplay(binding),
      tooltip,
    };
  }

  const displayValue = formatWiringParamValue(rawValue);
  if (displayValue === null) {
    return { valueState: "unset", tooltip };
  }

  if (valuesMatchManifest(rawValue, param.default)) {
    return { valueState: "default", tooltip };
  }

  return { valueState: "custom", displayValue, tooltip };
}
