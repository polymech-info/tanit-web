/**
 * Runtime product branding for web UIs.
 *
 * Native WebView2 bootstrap injects `window.SYSTEM_CONTEXT.brand` from
 * `pm::brand::*` (generated from `scripts/branding-constants.json`).
 * Browser/dev hosts without that inject fall back to the current brand.
 */

export type BrandInfo = {
  /** User-facing product name, e.g. "Tanit". */
  display: string;
  /** App id slug, e.g. "tanit". */
  id: string;
  /** Vendor name, e.g. "PolyMech". */
  vendor: string;
};

/** Matches scripts/branding-constants.json when SYSTEM_CONTEXT is absent. */
const FALLBACK_BRAND: BrandInfo = {
  display: "Tanit",
  id: "tanit",
  vendor: "PolyMech",
};

function readBrandRecord(): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  const ctx = (window as Window & { SYSTEM_CONTEXT?: Record<string, unknown> }).SYSTEM_CONTEXT;
  const brand = ctx?.brand;
  return brand && typeof brand === "object" && !Array.isArray(brand)
    ? (brand as Record<string, unknown>)
    : {};
}

function readBrandString(record: Record<string, unknown>, key: string, fallback: string): string {
  const value = record[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export function getBrandInfo(): BrandInfo {
  const record = readBrandRecord();
  return {
    display: readBrandString(record, "display", FALLBACK_BRAND.display),
    id: readBrandString(record, "id", FALLBACK_BRAND.id),
    vendor: readBrandString(record, "vendor", FALLBACK_BRAND.vendor),
  };
}

/** Replace `{app}`, `{appId}`, and `{vendor}` placeholders in a template. */
export function applyBrandPlaceholders(template: string): string {
  const brand = getBrandInfo();
  return template
    .replace(/\{app\}/g, brand.display)
    .replace(/\{appId\}/g, brand.id)
    .replace(/\{vendor\}/g, brand.vendor);
}
