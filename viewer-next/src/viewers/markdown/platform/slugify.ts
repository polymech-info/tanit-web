/** Git-friendly heading slug (shared by renderer, TOC, and cross-references). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Extract optional explicit id from `## Title {#custom-id}`. */
export function parseHeadingId(raw: string): { text: string; id?: string } {
  const match = /\s*\{#([\w-]+)\}\s*$/.exec(raw);
  if (!match) return { text: raw.trim() };
  return {
    text: raw.slice(0, match.index).trim(),
    id: match[1],
  };
}

export function headingSlug(rawText: string, explicitId?: string): string {
  if (explicitId) return explicitId;
  const { text } = parseHeadingId(rawText);
  return slugify(text);
}
