const CHROME_WINDOW_SUFFIX = /\s*-\s*(Google Chrome|Chromium)\s*$/i;

/** Strip the browser suffix Win32 reports on Chrome top-level windows. */
export function normalizeChromeWindowTitle(title: string): string {
  return title.replace(CHROME_WINDOW_SUFFIX, "").trim();
}

export function tabTitleMatches(
  tabTitle: string | undefined,
  hint: string | undefined,
): boolean {
  if (!hint?.trim()) return true;
  if (!tabTitle) return false;

  const trimmedHint = hint.trim();
  if (tabTitle.includes(trimmedHint)) return true;
  if (trimmedHint.includes(tabTitle)) return true;

  const normalizedHint = normalizeChromeWindowTitle(trimmedHint);
  if (!normalizedHint) return false;
  if (tabTitle.includes(normalizedHint)) return true;
  if (normalizedHint.includes(tabTitle)) return true;

  return false;
}

export function pointInWindow(
  x: number,
  y: number,
  win: chrome.windows.Window,
): boolean {
  const { left, top, width, height } = win;
  if (left === undefined || top === undefined || width === undefined || height === undefined) {
    return false;
  }
  return x >= left && x < left + width && y >= top && y < top + height;
}

export async function resolveInspectTab(
  payload: {
    tabUrlIncludes?: string;
    tabTitleIncludes?: string;
    screenX?: number;
    screenY?: number;
  },
  queryTabs: typeof chrome.tabs.query = chrome.tabs.query.bind(chrome.tabs),
  getAllWindows: typeof chrome.windows.getAll = chrome.windows.getAll.bind(chrome.windows),
): Promise<chrome.tabs.Tab | null> {
  const hasTargetHint = Boolean(payload.tabUrlIncludes || payload.tabTitleIncludes);

  if (hasTargetHint) {
    const tabs = await queryTabs({});
    let candidates = tabs.filter((tab) => {
      if (payload.tabUrlIncludes && !tab.url?.includes(payload.tabUrlIncludes)) {
        return false;
      }
      if (!tabTitleMatches(tab.title, payload.tabTitleIncludes)) {
        return false;
      }
      return true;
    });

    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0] ?? null;

    if (payload.screenX !== undefined && payload.screenY !== undefined) {
      const windows = await getAllWindows();
      const inWindow = candidates.filter((tab) => {
        const win = windows.find((entry) => entry.id === tab.windowId);
        return win ? pointInWindow(payload.screenX!, payload.screenY!, win) : false;
      });
      if (inWindow.length >= 1) return inWindow[0] ?? null;
    }

    const activeInSet = candidates.find((tab) => tab.active);
    return activeInSet ?? candidates[0] ?? null;
  }

  const [active] = await queryTabs({ active: true, lastFocusedWindow: true });
  return active ?? null;
}
