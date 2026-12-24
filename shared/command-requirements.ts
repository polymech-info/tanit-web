export const COMMAND_REQUIREMENTS = [
  "gpu",
  "cuda",
  "paid-provider",
  "llm-local"
] as const;

export type CommandRequirementId = (typeof COMMAND_REQUIREMENTS)[number];
