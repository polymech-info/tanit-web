export const COMMAND_CURRENCIES = [
  { id: "eur", code: "EUR", symbol: "€" },
] as const;

export type CommandCurrencyId = (typeof COMMAND_CURRENCIES)[number]["id"];

export const DEFAULT_COMMAND_CURRENCY: CommandCurrencyId = "eur";

export const COMMAND_PRICING_KINDS = ["free", "paid"] as const;

export type CommandPricingKind = (typeof COMMAND_PRICING_KINDS)[number];

export type CommandPricing = {
  kind: CommandPricingKind;
  amount?: number;
  currency?: CommandCurrencyId;
};
