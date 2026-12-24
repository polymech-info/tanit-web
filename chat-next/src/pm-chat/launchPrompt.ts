import { installPolyMechHostApi } from "@pm/shared/web/hostBridge";

import { setLiveComposerPlainText } from "./composerDraftBridge";
import { isLaunchAutoSendConsumed, usePmChatStore } from "./pmChatStore";

/** CLI / host `--prompt` value (empty when absent). */
export function readLaunchPromptFromArgs(): string {
  try {
    const prompt = installPolyMechHostApi().args().options["prompt"];
    if (typeof prompt === "string" && prompt.trim()) return prompt;
    if (Array.isArray(prompt)) {
      const last = prompt
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .pop();
      if (last) return last;
    }
  } catch {
    // no host / no argv — dev / browser mode
  }
  return "";
}

/** Seed the composer from `--prompt` unless auto-send already consumed it. */
export function applyLaunchPromptToComposer(): void {
  if (isLaunchAutoSendConsumed()) return;
  const text = readLaunchPromptFromArgs();
  if (!text) return;
  usePmChatStore.getState().setInputDraft(text);
  setLiveComposerPlainText(text);
}

/** Draft to keep when restoring a saved session (preserve CLI `--prompt`). */
export function launchPromptDraftOrEmpty(): string {
  return readLaunchPromptFromArgs() || "";
}
