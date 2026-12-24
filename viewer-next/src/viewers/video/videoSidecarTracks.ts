import { fetchHostedText } from "@/bridge/hostedFileFetch";

export type SidecarTextTrack = {
  id: string;
  kind: "subtitles";
  label: string;
  lang?: string;
  type: "vtt" | "srt";
  default?: boolean;
  /** Browsed tracks keep the original filename for UI/removal. */
  fileName?: string;
} & ({ src: string } | { content: string });

export const SUBTITLE_FILE_ACCEPT =
  ".vtt,.srt,text/vtt,application/x-subrip,application/octet-stream";

const BASE_SIDECAR_SUFFIXES = [
  ".vtt",
  ".srt",
  ".en.vtt",
  ".en.srt",
  ".eng.vtt",
  ".eng.srt",
] as const;

function sidecarSuffixes(preferredLang?: string): string[] {
  const suffixes = [...BASE_SIDECAR_SUFFIXES];
  const lang = preferredLang?.trim().toLowerCase().split(",")[0];
  if (!lang || lang === "en" || lang === "eng") return suffixes;
  const tags = [lang];
  if (lang === "de") tags.push("deu", "ger");
  else if (lang === "es") tags.push("spa");
  else if (lang === "fr") tags.push("fra", "fre");
  else if (lang === "it") tags.push("ita");
  else if (lang === "zh") tags.push("chi", "zho");
  else if (lang === "ar") tags.push("ara");
  for (const tag of tags) {
    suffixes.push(`.${tag}.vtt`, `.${tag}.srt`, `_${tag}.srt`, `_${tag}.vtt`);
  }
  return suffixes;
}

function subtitleTypeFromName(name: string): "vtt" | "srt" | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "vtt") return "vtt";
  if (ext === "srt") return "srt";
  return null;
}

function labelFromFileName(name: string): { label: string; lang?: string } {
  const base = name.replace(/\.[^.]+$/, "");
  const langMatch = base.match(/(?:^|[._-])([a-z]{2}(?:-[A-Za-z]+)?)$/i);
  if (langMatch) {
    const lang = langMatch[1];
    return { label: lang, lang };
  }
  return { label: base || name };
}

function labelForSuffix(suffix: string, baseName: string): { label: string; lang?: string } {
  const langMatch = suffix.match(/^\.([a-z]{2}(?:-[A-Za-z]+)?)\.(vtt|srt)$/i);
  if (langMatch) {
    const lang = langMatch[1];
    return { label: lang, lang };
  }
  return { label: baseName || "Subtitles" };
}

function sidecarCandidates(videoUrl: string, preferredLang?: string): Array<{
  url: string;
  type: "vtt" | "srt";
  label: string;
  lang?: string;
  id: string;
}> {
  const withoutQuery = videoUrl.split("?")[0] ?? videoUrl;
  const base = withoutQuery.replace(/\.[^./]+$/i, "");
  const baseName = base.split(/[/\\]/).pop() ?? "Subtitles";

  return sidecarSuffixes(preferredLang).map((suffix) => {
    const { label, lang } = labelForSuffix(suffix, baseName);
    return {
      url: `${base}${suffix}`,
      type: suffix.endsWith(".srt") ? "srt" : "vtt",
      label,
      lang,
      id: `${base}${suffix}`,
    };
  });
}

function isNativeFilePath(url: string): boolean {
  return url.startsWith("file://");
}

/** Build a text track from a user-browsed subtitle file. */
export async function textTrackFromSubtitleFile(file: File): Promise<SidecarTextTrack> {
  const type = subtitleTypeFromName(file.name);
  if (!type) {
    throw new Error("Unsupported subtitle format (use .vtt or .srt)");
  }
  const content = await file.text();
  if (!content.trim()) {
    throw new Error("Subtitle file is empty");
  }
  const { label, lang } = labelFromFileName(file.name);
  return {
    id: `browse:${file.name}:${file.size}:${file.lastModified}`,
    kind: "subtitles",
    label,
    lang,
    type,
    content,
    fileName: file.name,
  };
}

/** Build a text track from a native host file-picker result. */
export function textTrackFromNativePick(file: {
  name: string;
  type: "vtt" | "srt";
  content: string;
}): SidecarTextTrack {
  const { label, lang } = labelFromFileName(file.name);
  return {
    id: `pick:${file.name}:${file.content.length}`,
    kind: "subtitles",
    label,
    lang,
    type: file.type,
    content: file.content,
    fileName: file.name,
  };
}

export function mergeTextTracks(
  sidecar: SidecarTextTrack[],
  browsed: SidecarTextTrack[],
  preferredLang?: string,
): SidecarTextTrack[] {
  const seen = new Set<string>();
  const merged: SidecarTextTrack[] = [];
  const want = preferredLang?.trim().toLowerCase().split(",")[0];

  for (const track of [...sidecar, ...browsed]) {
    const key = track.fileName ?? track.id;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ ...track, default: false });
  }

  if (merged.length === 0) return merged;
  const match = want
    ? merged.findIndex((track) => track.lang?.toLowerCase() === want || track.lang?.toLowerCase().startsWith(`${want}-`))
    : -1;
  const defaultIndex = match >= 0 ? match : 0;
  merged[defaultIndex] = { ...merged[defaultIndex], default: true };
  return merged;
}

/** Probe sibling `.vtt` / `.srt` files next to the hosted video URL. */
export async function discoverSidecarTextTracks(
  videoUrl: string,
  signal: AbortSignal,
  preferredLang?: string,
): Promise<SidecarTextTrack[]> {
  if (!videoUrl) return [];

  const tracks: SidecarTextTrack[] = [];
  let first = true;

  for (const candidate of sidecarCandidates(videoUrl, preferredLang)) {
    if (signal.aborted) break;
    try {
      const text = await fetchHostedText(candidate.url, signal);
      if (!text.trim()) continue;

      const useContent = isNativeFilePath(candidate.url) || isNativeFilePath(videoUrl);
      const track: SidecarTextTrack = {
        id: candidate.id,
        kind: "subtitles",
        label: candidate.label,
        lang: candidate.lang,
        type: candidate.type,
        default: first,
        ...(useContent ? { content: text } : { src: candidate.url }),
      };
      tracks.push(track);
      first = false;
    } catch {
      // Sidecar not present — expected for most files.
    }
  }

  return tracks;
}
