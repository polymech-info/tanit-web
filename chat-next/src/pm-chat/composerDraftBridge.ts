/** Live Lexical composer plain text — store `inputDraft` lags while typing. */
let liveComposerPlainText = "";

export function setLiveComposerPlainText(text: string): void {
  liveComposerPlainText = text;
}

export function getLiveComposerPlainText(): string {
  return liveComposerPlainText;
}

export function mergeAppendComposerDraft(existing: string, addition: string): string {
  const draft = String(existing || "").trimEnd();
  const p = String(addition || "").trim();
  if (!p) return draft;
  return draft ? `${draft}\n\n${p}` : p;
}
