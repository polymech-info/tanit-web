/** Element-pick pill, and the send-time sentence derived from it. */

const LABEL_MAX = 40;
const TEXT_MAX = 240;
const SELECTOR_MAX = 1500;
const TEXT_SEP = "\n";

function oneLine(value: string, max: number): string {
  const flat = value.replace(/\s+/g, " ").trim();
  if (!flat) return "";
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}

function escapeBracket(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\]/g, "\\]");
}

function escapeParen(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\)/g, "\\)");
}

function unescapeParen(value: string): string {
  return value.replace(/\\\)/g, ")").replace(/\\\\/g, "\\");
}

/** Composer chip only. Selector and truncated text ride in the pill payload. */
export function formatPickedElementDraft(input: {
  selector: string;
  label: string;
  text: string;
}): string {
  const selector = oneLine(input.selector, SELECTOR_MAX);
  if (!selector) return "";
  const label = oneLine(input.label, LABEL_MAX) || "element";
  const text = oneLine(input.text, TEXT_MAX).replace(/"/g, "'");
  const description = text ? `${selector}${TEXT_SEP}${text}` : selector;
  return `@[element:${escapeBracket(label)}](${escapeParen(description)})`;
}

function elementPillRe(): RegExp {
  return /@\[((?:[^\]\\]|\\.)*)\]\(((?:[^)\\]|\\.)*)\)/gu;
}

function splitPayload(description: string): { selector: string; text: string } {
  const raw = unescapeParen(description);
  const cut = raw.indexOf(TEXT_SEP);
  const selector = (cut < 0 ? raw : raw.slice(0, cut)).trim();
  const text = cut < 0 ? "" : raw.slice(cut + 1).replace(/\s+/g, " ").trim();
  return { selector, text };
}

function elementSentence(selector: string, text: string): string {
  if (!selector) return "";
  return text
    ? `User picked this element (${selector}). Text: "${text}"`
    : `User picked this element (${selector}).`;
}

/**
 * Prepend one guidance line per element pill still in the composer.
 * The pill the model sees keeps the selector only.
 */
export function withPickedElementGuidance(composer: string): string {
  const lines: string[] = [];
  let out = "";
  let last = 0;
  let found = false;
  for (const match of composer.matchAll(elementPillRe())) {
    const bracket = match[1] ?? "";
    const colon = bracket.indexOf(":");
    if (colon < 0 || bracket.slice(0, colon) !== "element") continue;
    const payload = splitPayload(match[2] ?? "");
    const sentence = elementSentence(payload.selector, payload.text);
    if (!sentence) continue;
    const index = match.index ?? 0;
    lines.push(sentence);
    out += composer.slice(last, index);
    out += `@[${bracket}](${escapeParen(payload.selector)})`;
    last = index + match[0].length;
    found = true;
  }
  if (!found) return composer;
  out += composer.slice(last);
  return `${lines.join("\n")}\n\n${out}`;
}
