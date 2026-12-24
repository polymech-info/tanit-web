/** localStorage + <html class="dark">; Tailwind `dark:` uses @custom-variant in styles.css */
import { peekLastHostTheme } from "../web/hostBridge";

export const COLOR_SCHEME_STORAGE_KEY = "pm-chat-next.theme";

const CHANGE_EVENT = "pm-chat-color-scheme";

function parseHostTheme(theme: unknown): "dark" | "light" | undefined {
  if (theme === "dark" || theme === "light") return theme;
  if (!theme || typeof theme !== "object") return undefined;
  const o = theme as { mode?: unknown; dark?: unknown };
  if (o.mode === "dark" || o.mode === "light") return o.mode;
  if (o.dark === true) return "dark";
  if (o.dark === false) return "light";
  return undefined;
}

export function getColorSchemeDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

export function subscribeColorScheme(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const fn = () => onStoreChange();
  window.addEventListener(CHANGE_EVENT, fn);
  return () => window.removeEventListener(CHANGE_EVENT, fn);
}

function persist(mode: "light" | "dark") {
  try {
    localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

function applyColorSchemeDark(dark: boolean, persistChoice: boolean): void {
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  if (persistChoice) persist(dark ? "dark" : "light");
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function applyHostColorScheme(theme: unknown): void {
  const mode = parseHostTheme(theme);
  if (!mode) return;
  // Persist so the next standalone boot matches the last host theme. Hosted
  // embeds must still prefer a live `cweb_theme` (or document-created seed)
  // over a stale localStorage value.
  applyColorSchemeDark(mode === "dark", true);
}

function parseHostMessage(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return typeof raw === "object" ? (raw as Record<string, unknown>) : null;
}

export function installHostColorSchemeBridge(): () => void {
  if (typeof window === "undefined") return () => {};

  const applyMessage = (raw: unknown) => {
    const msg = parseHostMessage(raw);
    if (msg?.t === "cweb_theme") applyHostColorScheme(msg.theme);
  };

  const peeked = peekLastHostTheme();
  if (peeked) applyHostColorScheme(peeked.theme);
  else if (typeof document !== "undefined") {
    const seeded = document.documentElement.getAttribute("data-theme");
    if (seeded !== "dark" && seeded !== "light") {
      const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      applyColorSchemeDark(dark, false);
    }
  }

  const w = window as Window & {
    chrome?: { webview?: { addEventListener?: typeof window.addEventListener; removeEventListener?: typeof window.removeEventListener } };
    cwWebOnHostMessage?: (msg: unknown) => void;
  };

  const listener = (ev: MessageEvent) => applyMessage(ev.data);
  w.chrome?.webview?.addEventListener?.("message", listener as EventListener);

  const previous = w.cwWebOnHostMessage;
  w.cwWebOnHostMessage = (msg: unknown) => {
    applyMessage(msg);
    previous?.(msg);
  };

  return () => {
    w.chrome?.webview?.removeEventListener?.("message", listener as EventListener);
    if (w.cwWebOnHostMessage !== previous)
      w.cwWebOnHostMessage = previous;
  };
}

export function toggleColorScheme(): void {
  const nextDark = !document.documentElement.classList.contains("dark");
  applyColorSchemeDark(nextDark, true);
}
