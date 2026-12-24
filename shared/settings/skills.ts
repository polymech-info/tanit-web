export type SkillEntry = {
  name: string;
  description?: string;
  source?: "roaming" | "workspace" | string;
  available?: boolean;
  active?: boolean;
  always?: boolean;
  pinned?: boolean;
  disabled?: boolean;
  missing_requirements?: string[] | string;
  path?: string;
};

export type SkillsSettings = {
  enabled: boolean;
  roaming_enabled: boolean;
  workspace_enabled: boolean;
  pinned: string[];
  disabled: string[];
  roots?: { roaming?: string; workspace?: string };
  skills?: SkillEntry[];
};

export function normalizeSkillName(value: string): string {
  return value.trim().toLowerCase();
}

export function missingRequirementList(value: SkillEntry["missing_requirements"]): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value.split(/[,;\n]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

/** Host tags: `os:<current>` when OS does not match, `bin:<name>`, `env:<name>`. */
export function formatMissingRequirement(tag: string): string {
  if (tag.startsWith("os:")) return `this OS (${tag.slice(3)})`;
  if (tag.startsWith("bin:")) return `binary not on PATH: ${tag.slice(4)}`;
  if (tag.startsWith("env:")) return `env var not set: ${tag.slice(4)}`;
  return tag;
}
