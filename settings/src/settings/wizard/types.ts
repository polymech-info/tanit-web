/** Pages the wizard collects. Add a page here; OK commits the whole draft. */
export const WIZARD_PAGES = [
  { id: "general" },
  { id: "ai" },
  { id: "audio" },
  { id: "local" },
  { id: "chrome" },
] as const;

export type WizardPageId = (typeof WIZARD_PAGES)[number]["id"];

export type WizardPresetId = "claude" | "codex" | "tanit" | "openrouter" | "openai";

export const PRESET_IDS = ["claude", "codex", "tanit", "openrouter", "openai"] as const;

export type WizardAppScan = {
  status: "idle" | "searching" | "found" | "missing";
  path: string;
};

/** Browser profile used to open Tanit or OpenRouter OAuth. Not stored in settings. */
export type WizardBrowserIdentity = {
  browserId: string;
  profileId: string;
};

export type WizardDraft = {
  display_language: string;
  font_size_extra_pt: number;
  presets: Record<WizardPresetId, boolean>;
  /** Undefined until discovery finishes. Null opens the OS default browser. */
  browserIdentity?: WizardBrowserIdentity | null;
  /** Remote path on the models mount -> download on OK. */
  voice: Record<string, boolean>;
  /** Create a chat preset named Local when one is not already saved. */
  localPreset: boolean;
  /** Hugging Face repo id -> quant downloaded when the wizard is confirmed. */
  localPicks: Record<string, { aliasOrRepo: string; variant: string }>;
};

export function defaultWizardPresets(): Record<WizardPresetId, boolean> {
  return { claude: true, codex: true, tanit: true, openrouter: true, openai: true };
}

export function defaultWizardVoice(): Record<string, boolean> {
  return {};
}

export function wizardVoiceBasename(path: string): string {
  const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return slash >= 0 ? path.slice(slash + 1) : path;
}

export type WizardAiStatus = {
  claude: WizardAppScan;
  codex: WizardAppScan;
  tanitReady: boolean;
  openrouterReady: boolean;
  openaiReady: boolean;
  credsLoaded: boolean;
  existingNames: string[];
};

export function presetReady(id: WizardPresetId, ai: WizardAiStatus): boolean {
  if (id === "claude") return ai.claude.status === "found";
  if (id === "codex") return ai.codex.status === "found";
  if (!ai.credsLoaded) return false;
  if (id === "tanit") return ai.tanitReady;
  if (id === "openrouter") return ai.openrouterReady;
  return ai.openaiReady;
}

export function presetName(id: WizardPresetId): string {
  if (id === "claude") return "Claude";
  if (id === "codex") return "Codex";
  if (id === "tanit") return "Tanit";
  if (id === "openrouter") return "OpenRouter";
  return "OpenAI";
}
