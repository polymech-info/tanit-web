import type { CommandPlatformId } from "../command-platforms";
import { COMMAND_PLATFORMS } from "../command-platforms";
import type { CommandRequirementId } from "../command-requirements";
import type { CommandTagId } from "../command-tags";
import type { CommandCurrencyId, CommandPricing, CommandPricingKind } from "../command-constants";
import { DEFAULT_COMMAND_CURRENCY } from "../command-constants";
import type { Translation } from "../i18n/types";
import type { CustomCommandItem } from "./types";

export function commandPricingKind(pricing: CustomCommandItem["pricing"]): CommandPricingKind {
  return pricing?.kind === "paid" ? "paid" : "free";
}

export function setCommandPricingKind(
  pricing: CustomCommandItem["pricing"],
  kind: CommandPricingKind,
): CustomCommandItem["pricing"] | undefined {
  if (kind === "free") return undefined;
  return normalizeCommandPricing({
    kind: "paid",
    amount: pricing?.amount,
    currency: pricing?.currency ?? DEFAULT_COMMAND_CURRENCY,
  });
}

export function patchCommandPricing(
  pricing: CustomCommandItem["pricing"],
  patch: Partial<CommandPricing>,
): CustomCommandItem["pricing"] | undefined {
  if (commandPricingKind(pricing) !== "paid" && patch.kind !== "paid") return undefined;
  return normalizeCommandPricing({
    kind: "paid",
    amount: pricing?.amount,
    currency: pricing?.currency ?? DEFAULT_COMMAND_CURRENCY,
    ...patch,
  });
}

export function normalizeCommandPricing(
  pricing: CommandPricing | undefined,
): CustomCommandItem["pricing"] | undefined {
  if (!pricing || pricing.kind !== "paid") return undefined;
  const currency = pricing.currency ?? DEFAULT_COMMAND_CURRENCY;
  const amount = typeof pricing.amount === "number" && Number.isFinite(pricing.amount) && pricing.amount >= 0
    ? pricing.amount
    : undefined;
  if (amount === undefined) return { kind: "paid", currency };
  return { kind: "paid", amount, currency };
}

export function commandCurrencyLabel(tr: Translation, id: CommandCurrencyId): string {
  switch (id) {
    case "eur": return tr.cmdCurrencyEur;
  }
}

export function formatCommandPricingLabel(
  tr: Translation,
  pricing: CustomCommandItem["pricing"],
): string {
  if (commandPricingKind(pricing) !== "paid") return tr.cmdOptPricingFree;
  const amount = pricing?.amount;
  const currency = (pricing?.currency ?? DEFAULT_COMMAND_CURRENCY).toUpperCase();
  if (typeof amount === "number" && Number.isFinite(amount)) {
    const digits = amount % 1 === 0 ? 0 : 2;
    return `${amount.toFixed(digits)} ${currency}`;
  }
  return tr.cmdOptPricingPaid;
}

export function isCommandPlatformEnabled(
  platforms: CustomCommandItem["platforms"],
  id: CommandPlatformId,
): boolean {
  return platforms?.[id] !== false;
}

export function patchCommandPlatform(
  platforms: CustomCommandItem["platforms"],
  id: CommandPlatformId,
  enabled: boolean,
): CustomCommandItem["platforms"] | undefined {
  const next: Partial<Record<CommandPlatformId, boolean>> = {
    win32: isCommandPlatformEnabled(platforms, "win32"),
    osx: isCommandPlatformEnabled(platforms, "osx"),
    linux: isCommandPlatformEnabled(platforms, "linux"),
    [id]: enabled,
  };
  return normalizeCommandPlatforms(next);
}

export function normalizeCommandPlatforms(
  platforms: CustomCommandItem["platforms"],
): CustomCommandItem["platforms"] | undefined {
  if (!platforms) return undefined;
  if (COMMAND_PLATFORMS.every((id) => platforms[id] !== false)) return undefined;
  const next: Partial<Record<CommandPlatformId, boolean>> = {};
  for (const id of COMMAND_PLATFORMS) {
    if (platforms[id] === false) next[id] = false;
  }
  return Object.keys(next).length ? next : undefined;
}

export function toggleCommandTag(
  tags: CustomCommandItem["tags"],
  id: CommandTagId,
): CustomCommandItem["tags"] | undefined {
  const selected = Array.isArray(tags) ? [...tags] : [];
  const next = selected.includes(id)
    ? selected.filter((tag) => tag !== id)
    : [...selected, id];
  return next.length ? next : undefined;
}

export function toggleCommandRequirement(
  requirements: CustomCommandItem["requirements"],
  id: CommandRequirementId,
): CustomCommandItem["requirements"] | undefined {
  const selected = Array.isArray(requirements) ? [...requirements] : [];
  const next = selected.includes(id)
    ? selected.filter((req) => req !== id)
    : [...selected, id];
  return next.length ? next : undefined;
}

export function commandPlatformLabel(tr: Translation, id: CommandPlatformId): string {
  switch (id) {
    case "win32": return tr.cmdPlatformWin32;
    case "osx": return tr.cmdPlatformOsx;
    case "linux": return tr.cmdPlatformLinux;
  }
}

export function commandTagLabel(tr: Translation, id: CommandTagId): string {
  switch (id) {
    case "productivity": return tr.cmdTagProductivity;
    case "generative-ai": return tr.cmdTagGenerativeAi;
    case "office": return tr.cmdTagOffice;
    case "converter": return tr.cmdTagConverter;
    case "media": return tr.cmdTagMedia;
    case "developer": return tr.cmdTagDeveloper;
  }
}

export function commandRequirementLabel(tr: Translation, id: CommandRequirementId): string {
  switch (id) {
    case "gpu": return tr.cmdReqGpu;
    case "cuda": return tr.cmdReqCuda;
    case "paid-provider": return tr.cmdReqPaidProvider;
  }
}
