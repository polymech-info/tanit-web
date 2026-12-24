type FeatureWindow = Window & {
  APP_FEATURES?: Record<string, unknown>;
  pm?: {
    features?: Record<string, unknown>;
  };
};

export function isAppFeatureEnabled(name: string): boolean {
  if (typeof window === "undefined") return false;
  const w = window as FeatureWindow;
  const raw = w.APP_FEATURES?.[name] ?? w.pm?.features?.[name];
  return raw === true || raw === "true" || raw === 1;
}

export function isChatWebEnabled(): boolean {
  return isAppFeatureEnabled("FEATURE_CHAT_WEB");
}

/** Agent edit review / ChangeStore. Off on viewer SKU (`features-viewer.json`). */
export function isCommandLlmEnabled(): boolean {
  return isAppFeatureEnabled("FEATURE_COMMAND_LLM");
}
