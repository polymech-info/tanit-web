/** Live text selection: composer pill preview and the send-time prompt block. */

export const SELECTED_TEXT_MAX = 200000;

export function clipSelectedText(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.replace(/\u0000/g, "").trim();
  if (!text) return "";
  if (text.length <= SELECTED_TEXT_MAX) return text;
  return `${text.slice(0, SELECTED_TEXT_MAX - 1).trimEnd()}…`;
}

export function selectedTextPreview(text: string, max = 72): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** Chrome turns have no editor caret. Put the page selection in the user prompt. */
export function promptWithSelectedText(prompt: string, selected: string): string {
  const text = clipSelectedText(selected);
  if (!text) return prompt;
  return `Selected text (${text.length} chars):\n${text}\n\n${prompt}`;
}
