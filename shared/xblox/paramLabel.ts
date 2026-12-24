/**
 * Format a camelCase param name into a readable label.
 * "outputPath"     → "Output Path"
 * "maxDurationMs"  → "Max Duration ms"
 * "silenceMs"      → "Silence ms"
 */
export function formatParamLabel(name: string): string {
  const spaced = name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  const words = spaced.split(" ").map((w, i) =>
    i === 0 ? w.charAt(0).toUpperCase() + w.slice(1)
      : /^[A-Z]+$/.test(w) ? w
        : w.toLowerCase(),
  );
  return words.join(" ");
}

/** Same label resolution as the block property panel. */
export function resolveParamLabel(name: string, label?: string): string {
  return typeof label === "string" && label.trim() ? label : formatParamLabel(name);
}

/** Inverse of formatParamLabel for From Variable: "Audio Source" → "audioSource". */
export function variableNameFromLabel(label: string): string {
  const words = label
    .replace(/\*/g, " ")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length)
    return "";
  const [first, ...rest] = words;
  const ident = first.toLowerCase()
    + rest.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join("");
  return /^[A-Za-z_]/.test(ident) ? ident : "";
}
