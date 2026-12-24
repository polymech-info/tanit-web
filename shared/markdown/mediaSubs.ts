export type MarkdownSubMode = "auto" | "off" | "on";
export type MarkdownSubAuto = "no" | "exact" | "fuzzy" | "all";

export type MarkdownSubProfile = {
  mode?: MarkdownSubMode;
  slang?: string;
  subAuto?: MarkdownSubAuto;
  file?: string;
};

export type HostSubPayload = {
  mode: MarkdownSubMode;
  slang: string;
  sid: "auto" | "no";
  subAuto?: MarkdownSubAuto;
  file?: string;
};

export function parseSubMode(raw: string | undefined): MarkdownSubMode | undefined {
  if (!raw) return undefined;
  const text = raw.trim().toLowerCase();
  if (text === "auto") return "auto";
  if (text === "on" || text === "true" || text === "yes" || text === "1") return "on";
  if (text === "off" || text === "false" || text === "no" || text === "0" || text === "none") return "off";
  return undefined;
}

export function parseSubAuto(raw: string | undefined): MarkdownSubAuto | undefined {
  if (!raw) return undefined;
  const text = raw.trim().toLowerCase();
  if (text === "no" || text === "exact" || text === "fuzzy" || text === "all") return text;
  return undefined;
}

export function parseSlang(raw: string | undefined): string | undefined {
  const text = raw?.trim();
  if (!text) return undefined;
  return text;
}

export function resolveHostSubs(profile: MarkdownSubProfile | undefined): HostSubPayload | undefined {
  if (!profile || (!profile.mode && !profile.slang && !profile.subAuto && !profile.file))
    return undefined;
  const mode = profile.mode ?? "auto";
  return {
    mode,
    slang: profile.slang ?? "app",
    sid: mode === "off" ? "no" : "auto",
    subAuto: profile.subAuto,
    file: profile.file,
  };
}

export function preferredSubtitleLang(
  profile?: MarkdownSubProfile,
  displayLanguage = "en",
): string | undefined {
  if (profile?.mode === "off") return undefined;
  const slang = profile?.slang;
  if (!slang || /^(app|auto|ui)$/i.test(slang)) return displayLanguage;
  if (/^(none|off|os)$/i.test(slang)) return undefined;
  return slang.split(",")[0]?.trim().toLowerCase() || undefined;
}
