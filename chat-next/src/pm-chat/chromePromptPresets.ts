import { t } from "./i18n.js";

type PromptPreset = { id: string; name: string; prompt: string; icon: string };

const LS_CHROME_PROMPT_PRESETS = "pm-chat-next.chrome.promptPresets";

export function chromePromptPresetSeeds(): PromptPreset[] {
  return [
    {
      id: "chrome-summarize-md",
      name: t("chromePromptSeedMdName"),
      prompt: t("chromePromptSeedMdPrompt"),
      icon: "",
    },
    {
      id: "chrome-summarize-speak",
      name: t("chromePromptSeedSpeakName"),
      prompt: t("chromePromptSeedSpeakPrompt"),
      icon: "",
    },
  ];
}

export function loadChromePromptPresets(normalize: (row: unknown) => PromptPreset | null): PromptPreset[] {
  try {
    const raw = localStorage.getItem(LS_CHROME_PROMPT_PRESETS);
    if (raw == null) return chromePromptPresetSeeds();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return chromePromptPresetSeeds();
    return parsed.map(normalize).filter((row): row is PromptPreset => row != null);
  } catch {
    return chromePromptPresetSeeds();
  }
}

export function saveChromePromptPresets(list: PromptPreset[]) {
  try {
    localStorage.setItem(LS_CHROME_PROMPT_PRESETS, JSON.stringify(list));
  } catch {
    /* storage can be unavailable in a private frame */
  }
}
