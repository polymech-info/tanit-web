const KEY = "pm-viewer-spreadsheet-rich";

export function readSheetRich(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSheetRich(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private mode can reject storage; the toggle still applies to this session.
  }
}
