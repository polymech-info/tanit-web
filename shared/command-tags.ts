export const COMMAND_TAGS = [
  "productivity",
  "generative-ai",
  "office",
  "converter",
  "media",
  "developer",
] as const;

export type CommandTagId = (typeof COMMAND_TAGS)[number];
