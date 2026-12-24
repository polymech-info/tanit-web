import {
  isProviderAllowedByPolicy,
  readAppFeatures,
  readGpoSettings,
  resolveChatPresetCapabilities,
} from "../../settings/featurePolicy";

import type { ProviderOption } from "./options";

/** Filter a provider list by CMake `APP_FEATURES` (injected via CWebView) + GPO. */
export function filterProvidersForBuild(options: ProviderOption[]): ProviderOption[] {
  const features = readAppFeatures();
  const gpo = readGpoSettings();
  const caps = resolveChatPresetCapabilities(features, gpo);
  return options.filter((option) => {
    if (option.id === "vibevoice") return caps.vibevoice;
    if (option.id === "moss") return caps.moss;
    if (option.id === "whisper") return caps.whisper;
    if (option.id === "llama" || option.id === "vlm") return caps.llama;
    if (option.id === "onnx" || option.id === "paddle") return caps.onnx;
    if (!option.id) return true;
    return isProviderAllowedByPolicy(features, gpo, option.id);
  });
}
