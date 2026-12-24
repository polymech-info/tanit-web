import type { CommandVariableOption } from "../customCommands/types";

const RESERVED_CONTEXT_KEYS = new Set(["variable-description", "variable-public"]);

function readStoreName(block: Record<string, unknown>): string {
  for (const key of ["storeAs", "storeVariable", "storeResult"]) {
    const value = block[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  const runFlags = block.runFlags;
  if (runFlags && typeof runFlags === "object" && !Array.isArray(runFlags)) {
    for (const key of ["storeAs", "storeVariable"]) {
      const value = (runFlags as Record<string, unknown>)[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  return "";
}

function walkBlockTree(block: unknown, add: (name: string, description: string) => void) {
  if (!block || typeof block !== "object") return;
  const rec = block as Record<string, unknown>;

  const storeName = readStoreName(rec);
  if (storeName) add(storeName, "Block output stored via storeAs / storeVariable.");

  if (rec.kind === "setVariable" && typeof rec.name === "string" && rec.name.trim()) {
    add(rec.name.trim(), "Variable written by a setVariable block.");
  }
  if (rec.kind === "getVariable" && typeof rec.target === "string" && rec.target.trim()) {
    add(rec.target.trim(), "Variable target from a getVariable block.");
  }

  for (const value of Object.values(rec)) {
    if (Array.isArray(value)) {
      for (const child of value) walkBlockTree(child, add);
    }
  }
}

/** XBlox document scope: PREVIOUS, storeAs names, set/getVariable targets, root context keys. */
export function collectXbloxScopeVariables(
  roots: unknown[],
  context?: Record<string, unknown>,
): CommandVariableOption[] {
  const names = new Set<string>();
  const out: CommandVariableOption[] = [];

  const add = (name: string, description: string, group = "Block scope") => {
    const trimmed = name.trim();
    if (!trimmed || names.has(trimmed)) return;
    names.add(trimmed);
    out.push({ name: trimmed, group, description });
  };

  add("PREVIOUS", "Pipeline value from the previous block.", "Block scope");

  for (const root of roots) walkBlockTree(root, (name, description) => add(name, description));

  if (context && typeof context === "object") {
    for (const key of Object.keys(context)) {
      if (RESERVED_CONTEXT_KEYS.has(key)) continue;
      add(key, "Root scope variable from the document context.", "Context");
    }
  }

  return out;
}

export function mergeVariableOptions(...lists: Array<CommandVariableOption[] | undefined>): CommandVariableOption[] {
  const merged = new Map<string, CommandVariableOption>();
  for (const list of lists) {
    for (const option of list || []) {
      const name = option.name?.trim();
      if (!name) continue;
      merged.set(name, {
        name,
        group: option.group || "Other",
        description: option.description || "",
      });
    }
  }
  return sortVariableOptionsScopeFirst(Array.from(merged.values()));
}

const SCOPE_FIRST_GROUPS = ["Block scope", "Context", "User"];

/** Block scope, then context, then user, then built-ins grouped alphabetically. */
export function sortVariableOptionsScopeFirst(options: CommandVariableOption[]): CommandVariableOption[] {
  const groupRank = (group: string) => {
    const idx = SCOPE_FIRST_GROUPS.indexOf(group);
    return idx >= 0 ? idx : SCOPE_FIRST_GROUPS.length;
  };
  return [...options].sort((a, b) => {
    const ga = a.group || "Other";
    const gb = b.group || "Other";
    const rank = groupRank(ga) - groupRank(gb);
    if (rank !== 0) return rank;
    if (ga !== gb) return ga.localeCompare(gb);
    return a.name.localeCompare(b.name);
  });
}
