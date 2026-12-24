import { useSyncExternalStore } from "react";

import { isChromeChatHost } from "./chatHost";

export type ChromeDebugLine = {
  id: number;
  source: string;
  level: string;
  text: string;
};

const MAX_LINES = 400;
let nextId = 1;
let lines: ChromeDebugLine[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function clearChromeDebugLines(): void {
  lines = [];
  emit();
}

export function appendChromeDebugLine(source: string, level: string, text: string): void {
  const trimmed = text.trim();
  if (!trimmed) return;
  lines = [...lines, { id: nextId++, source, level, text: trimmed.slice(0, 2000) }];
  if (lines.length > MAX_LINES) lines = lines.slice(lines.length - MAX_LINES);
  emit();
}

export function useChromeDebugLines(): ChromeDebugLine[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => lines,
    () => lines,
  );
}

function formatConsoleArg(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack || value.message;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function installChromeConsoleCapture(): void {
  if (!isChromeChatHost() || typeof window === "undefined") return;
  const levels = ["debug", "log", "info", "warn", "error"] as const;
  for (const level of levels) {
    const original = console[level].bind(console);
    console[level] = ((...args: unknown[]) => {
      original(...args);
      appendChromeDebugLine("panel", level, args.map(formatConsoleArg).join(" "));
    }) as typeof console.log;
  }
  const runtime = (window as Window & {
    chrome?: { runtime?: { onMessage?: { addListener: (fn: (message: unknown) => void) => void } } };
  }).chrome?.runtime;
  runtime?.onMessage?.addListener((message: unknown) => {
    if (!message || typeof message !== "object") return;
    const row = message as { source?: unknown; from?: unknown; level?: unknown; text?: unknown };
    if (row.source !== "tanit-chat-debug") return;
    appendChromeDebugLine(
      typeof row.from === "string" ? row.from : "extension",
      typeof row.level === "string" ? row.level : "log",
      typeof row.text === "string" ? row.text : "",
    );
  });
}
