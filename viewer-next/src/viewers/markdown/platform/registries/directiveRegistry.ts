import type { DirectiveDefinition } from "@/viewers/markdown/platform/types";

const directiveRegistry = new Map<string, DirectiveDefinition>();

export function registerDirective(definition: DirectiveDefinition): void {
  directiveRegistry.set(definition.name.toLowerCase(), definition);
}

export function getDirective(name: string): DirectiveDefinition | undefined {
  return directiveRegistry.get(name.toLowerCase());
}

export function listDirectives(): DirectiveDefinition[] {
  return [...directiveRegistry.values()];
}

export function isKnownDirective(name: string): boolean {
  return directiveRegistry.has(name.toLowerCase());
}

/** Unknown directives are ignored (content stays plain text) for security. */
export function assertDirectiveRegistered(name: string): boolean {
  return isKnownDirective(name);
}
