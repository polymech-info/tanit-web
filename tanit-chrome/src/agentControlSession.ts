/** Shows and clears the page frame while the agent is driving a tab. */

const REV = 1;

const LABELS: Record<string, { title: string; takeControl: string }> = {
  en: { title: "Tanit is using this page", takeControl: "Take Control" },
  de: { title: "Tanit steuert diese Seite", takeControl: "Steuerung übernehmen" },
  fr: { title: "Tanit utilise cette page", takeControl: "Reprendre la main" },
  es: { title: "Tanit está usando esta página", takeControl: "Tomar el control" },
  it: { title: "Tanit sta usando questa pagina", takeControl: "Prendi il controllo" },
  pt: { title: "O Tanit está a usar esta página", takeControl: "Assumir o controlo" },
};

const CONTROL_TOOLS = new Set(["browser_click", "browser_type", "browser_select", "browser_batch"]);

let active = false;
let aborted = false;
let controlTabId = 0;
let watchInstalled = false;

function labels(): { title: string; takeControl: string } {
  const lang = chrome.i18n.getUILanguage().toLowerCase().split("-")[0] || "en";
  return LABELS[lang] ?? LABELS.en;
}

export function agentTookControl(): boolean {
  return aborted;
}

/** A new chat turn may drive the browser again. */
export function allowAgentControl(): void {
  aborted = false;
}

export function controlsPage(name: string, args: Record<string, unknown>): boolean {
  if (CONTROL_TOOLS.has(name)) return true;
  if (name !== "browser_navigate") return false;
  const url = typeof args.url === "string" ? args.url.trim() : "";
  const action = typeof args.action === "string" && args.action ? args.action : url ? "goto" : "tabs";
  return action === "goto" || action === "back" || action === "reload" || action === "new";
}

async function disarm(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        (window as { __tanitAgentControl?: { disarm: () => void } }).__tanitAgentControl?.disarm();
      },
    });
  } catch {
    /* the tab may already have closed */
  }
}

export async function showAgentControl(tabId: number): Promise<void> {
  if (!tabId || aborted) return;
  const previous = controlTabId;
  active = true;
  controlTabId = tabId;
  if (previous && previous !== tabId) await disarm(previous);
  if (aborted || controlTabId !== tabId) return;
  const next = labels();
  try {
    const [installed] = await chrome.scripting.executeScript({
      target: { tabId },
      func: (rev: number) =>
        (window as { __tanitAgentControl?: { rev?: number } }).__tanitAgentControl?.rev === rev,
      args: [REV],
    });
    if (!installed?.result) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["agentControl.js"],
      });
    }
    if (aborted || controlTabId !== tabId) return;
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (copy: { title: string; takeControl: string }) => {
        (
          window as {
            __tanitAgentControl?: { arm: (labels: { title: string; takeControl: string }) => void };
          }
        ).__tanitAgentControl?.arm(copy);
      },
      args: [next],
    });
  } catch {
    /* chrome:// and unloaded tabs cannot host the frame */
  }
}

export async function hideAgentControl(): Promise<void> {
  const tabId = controlTabId;
  active = false;
  controlTabId = 0;
  if (!tabId) return;
  await disarm(tabId);
}

/** The page button. Returns true when this tab was the one under agent control. */
export function takeAgentControl(tabId: number): boolean {
  if (!active || tabId !== controlTabId) return false;
  aborted = true;
  void hideAgentControl();
  return true;
}

export function chatEventsEndedTurn(message: unknown): boolean {
  const events = (message as { events?: unknown }).events;
  if (!Array.isArray(events)) return false;
  return events.some((event) => (event as { method?: unknown }).method === "agentDone");
}

export function installAgentControlWatch(): void {
  if (watchInstalled) return;
  watchInstalled = true;
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (!active || aborted || tabId !== controlTabId) return;
    if (info.status !== "complete") return;
    void showAgentControl(tabId);
  });
}
