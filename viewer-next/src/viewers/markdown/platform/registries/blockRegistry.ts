import type { MarkdownBlockDefinition } from "@/viewers/markdown/platform/types";

const blockRegistry = new Map<string, MarkdownBlockDefinition>();

export function registerBlock(definition: MarkdownBlockDefinition): void {
  for (const language of definition.languages) {
    blockRegistry.set(language.toLowerCase(), definition);
  }
}

export function getBlock(language: string): MarkdownBlockDefinition | undefined {
  return blockRegistry.get(language.toLowerCase());
}

export function isBlockLanguage(language: string): boolean {
  return blockRegistry.has(language.toLowerCase());
}

export function isBlockCodeClass(className: string): boolean {
  const match = /\blanguage-([\w-]+)\b/.exec(className);
  return match ? isBlockLanguage(match[1]) : false;
}

export function listBlockLanguages(): string[] {
  return [...blockRegistry.keys()];
}
