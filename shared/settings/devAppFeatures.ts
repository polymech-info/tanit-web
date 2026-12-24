import type { AppFeatureMap } from "./featurePolicy";
import { hasSettingsHostBridge } from "./hostRpc";

function asFeatureMap(value: unknown): AppFeatureMap {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return {};
  const out: AppFeatureMap = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === "boolean")
      out[key] = entry;
  }
  return out;
}

function readDevSkuParam(): "viewer" | "default" {
  const read = (params: URLSearchParams): "viewer" | "default" | null => {
    for (const name of ["sku", "features", "preset"]) {
      const value = params.get(name)?.trim().toLowerCase();
      if (!value) continue;
      if (value === "viewer" || value === "release-viewer" || value === "tanit-viewer")
        return "viewer";
      if (value === "default" || value === "release")
        return "default";
    }
    return null;
  };

  const fromSearch = read(new URLSearchParams(window.location.search));
  if (fromSearch) return fromSearch;

  const hashQuery = window.location.hash.split("?")[1];
  if (!hashQuery) return "default";
  return read(new URLSearchParams(hashQuery)) ?? "default";
}

function devFeaturesFileName(): string {
  return readDevSkuParam() === "viewer" ? "features-viewer.json" : "features.json";
}

function installAppFeatures(features: AppFeatureMap): AppFeatureMap {
  const frozen = Object.freeze({ ...features });
  try {
    Object.defineProperty(window, "APP_FEATURES", {
      value: frozen,
      writable: false,
      configurable: false,
    });
  } catch {
    window.APP_FEATURES = frozen;
  }
  return frozen;
}

/**
 * WebView2 injects APP_FEATURES before the bundle runs. In rspack dev (no host
 * bridge) fetch dist/shared/features*.json so sidebar gating matches the SKU.
 *
 * Viewer dev: `npm run features:viewer` then open `http://localhost:5182/?sku=viewer`
 */
export async function ensureDevAppFeatures(): Promise<AppFeatureMap> {
  if (typeof window === "undefined")
    return {};

  const existing = window.APP_FEATURES;
  if (existing && Object.keys(existing).length > 0)
    return asFeatureMap(existing);

  if (hasSettingsHostBridge())
    return asFeatureMap(existing);

  const fileName = devFeaturesFileName();
  for (const url of [`/${fileName}`, `/shared/${fileName}`]) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok)
        continue;
      const features = asFeatureMap(await response.json());
      if (Object.keys(features).length > 0)
        return installAppFeatures(features);
    } catch {
      // dev server may not be serving dist/shared yet
    }
  }

  return asFeatureMap(existing);
}
