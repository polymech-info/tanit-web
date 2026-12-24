/**
 * Viewer shell (top toolbar) strings.
 *
 * Locale comes from the host via `setLocale()` (installPmViewerHost) or
 * `SYSTEM_CONTEXT.language.displayLanguage`. Product name placeholders
 * `{app}` / `{appId}` / `{vendor}` resolve from `SYSTEM_CONTEXT.brand`.
 */

import { getBrandInfo } from "@pm/shared/brand";

type ShellStrings = {
  loadingViewer: string;
  selectViewer: string;
  viewerFallbackTitle: string;
  viewerMarkdown: string;
  viewerMarkdownDesc: string;
  viewerText: string;
  viewerTextDesc: string;
  viewerPdf: string;
  viewerPdfDesc: string;
  viewerOffice: string;
  viewerOfficeDesc: string;
  viewerSpreadsheet: string;
  viewerSpreadsheetDesc: string;
  viewerAudio: string;
  viewerAudioDesc: string;
  viewerVideo: string;
  viewerVideoDesc: string;
  viewerImage: string;
  viewerImageDesc: string;
  viewerHtml: string;
  viewerHtmlDesc: string;
  viewerPage: string;
  viewerPageDesc: string;
  viewer3d: string;
  viewer3dDesc: string;
  viewerOpenscad: string;
  viewerOpenscadDesc: string;
  viewerEditor: string;
  viewerEditorDesc: string;
  editingPageTip: string;
  editingEditorTip: string;
  openPageEditorTip: string;
  openFileEditorTip: string;
  editingLabel: string;
  openInEditorLabel: string;
  revealInExplorer: string;
  revealInExplorerGeneric: string;
  referenceInChat: string;
  referenceInChatGeneric: string;
  reloadViewer: string;
  reloadViewerGeneric: string;
};

const EN: ShellStrings = {
  loadingViewer: "Loading {0}…",
  selectViewer: "Select viewer",
  viewerFallbackTitle: "Viewer",
  viewerMarkdown: "Markdown",
  viewerMarkdownDesc: "Markdown preview with formatting",
  viewerText: "Text",
  viewerTextDesc: "Syntax highlighted source code",
  viewerPdf: "PDF",
  viewerPdfDesc: "PDF document viewer",
  viewerOffice: "Office",
  viewerOfficeDesc: "Word, Excel, and PowerPoint",
  viewerSpreadsheet: "Spreadsheet",
  viewerSpreadsheetDesc: "CSV / Excel viewer",
  viewerAudio: "Audio",
  viewerAudioDesc: "Waveform audio player",
  viewerVideo: "Video",
  viewerVideoDesc: "Video player with subtitles",
  viewerImage: "Image",
  viewerImageDesc: "SVG / browser image preview",
  viewerHtml: "HTML",
  viewerHtmlDesc: "Web page preview",
  viewerPage: "Page",
  viewerPageDesc: "{app} page renderer",
  viewer3d: "3D Model",
  viewer3dDesc: "3D mesh / CAD viewer",
  viewerOpenscad: "OpenSCAD",
  viewerOpenscadDesc: "OpenSCAD preview via generated mesh",
  viewerEditor: "Editor",
  viewerEditorDesc: "Monaco code / text editor",
  editingPageTip: "Editing this page (click to return to page view)",
  editingEditorTip: "Editing in the code editor (click to return to the default viewer)",
  openPageEditorTip: "Open this page in the page editor",
  openFileEditorTip: "Open this file in the code editor",
  editingLabel: "Editing",
  openInEditorLabel: "Open in editor",
  revealInExplorer: "Reveal current file in Explorer",
  revealInExplorerGeneric: "Reveal current viewer file in Explorer",
  referenceInChat: "Reference current file in Chat",
  referenceInChatGeneric: "Reference current viewer file in Chat",
  reloadViewer: "Reload current file",
  reloadViewerGeneric: "Reload current viewer file",
};

const DE: Partial<ShellStrings> = {
  loadingViewer: "{0} wird geladen…",
  selectViewer: "Viewer wählen",
  viewerFallbackTitle: "Viewer",
  viewerMarkdown: "Markdown",
  viewerMarkdownDesc: "Markdown-Vorschau mit Formatierung",
  viewerText: "Text",
  viewerTextDesc: "Syntaxhervorgehobener Quellcode",
  viewerPdf: "PDF",
  viewerPdfDesc: "PDF-Dokumentenviewer",
  viewerOffice: "Office",
  viewerOfficeDesc: "Word, Excel und PowerPoint",
  viewerSpreadsheet: "Tabelle",
  viewerSpreadsheetDesc: "CSV- / Excel-Viewer",
  viewerAudio: "Audio",
  viewerAudioDesc: "Wellenform-Audioplayer",
  viewerVideo: "Video",
  viewerVideoDesc: "Videoplayer mit Untertiteln",
  viewerImage: "Bild",
  viewerImageDesc: "SVG- / Browser-Bildvorschau",
  viewerHtml: "HTML",
  viewerHtmlDesc: "Webseiten-Vorschau",
  viewerPage: "Seite",
  viewerPageDesc: "{app}-Seitenrenderer",
  viewer3d: "3D-Modell",
  viewer3dDesc: "3D-Mesh- / CAD-Viewer",
  viewerOpenscad: "OpenSCAD",
  viewerOpenscadDesc: "OpenSCAD-Vorschau über generiertes Mesh",
  viewerEditor: "Editor",
  viewerEditorDesc: "Monaco-Code- / Texteditor",
  editingPageTip: "Seite wird bearbeitet (klicken für Seitenansicht)",
  editingEditorTip: "Im Code-Editor (klicken für Standard-Viewer)",
  openPageEditorTip: "Diese Seite im Seiteneditor öffnen",
  openFileEditorTip: "Diese Datei im Code-Editor öffnen",
  editingLabel: "Bearbeitung",
  openInEditorLabel: "Im Editor öffnen",
  revealInExplorer: "Aktuelle Datei im Explorer anzeigen",
  revealInExplorerGeneric: "Aktuelle Viewer-Datei im Explorer anzeigen",
  referenceInChat: "Aktuelle Datei im Chat referenzieren",
  referenceInChatGeneric: "Aktuelle Viewer-Datei im Chat referenzieren",
  reloadViewer: "Aktuelle Datei neu laden",
  reloadViewerGeneric: "Aktuelle Viewer-Datei neu laden",
};

const CATALOG: Record<string, Partial<ShellStrings>> = {
  en: EN,
  de: DE,
};

let activeLocale = "en";
let rev = 0;
const listeners = new Set<() => void>();

function normalizeLocale(code: string | undefined | null): string {
  if (!code) return "en";
  const base = String(code).trim().toLowerCase().split(/[-_]/, 1)[0];
  return Object.prototype.hasOwnProperty.call(CATALOG, base) ? base : "en";
}

function readHostLocale(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("lang") || params.get("locale");
    if (fromUrl) return fromUrl;
  } catch {
    /* ignore */
  }
  const ctx = (window as Window & {
    SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } };
  }).SYSTEM_CONTEXT;
  return ctx?.language?.displayLanguage ?? null;
}

activeLocale = normalizeLocale(readHostLocale());

export function setShellLocale(code: string | undefined | null): void {
  const next = normalizeLocale(code);
  if (next === activeLocale) return;
  activeLocale = next;
  rev += 1;
  listeners.forEach((listener) => listener());
}

export function getShellLocale(): string {
  return activeLocale;
}

/** Subscribe to locale changes (for React re-render). Returns unsubscribe. */
export function subscribeShellLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getShellLocaleRev(): number {
  return rev;
}

export function formatShell(template: string, ...args: Array<string | number>): string {
  return template.replace(/\{(\d+)\}/g, (_, idx) => {
    const value = args[Number(idx)];
    return value === undefined ? "" : String(value);
  });
}

export function tShell(key: keyof ShellStrings, vars?: Record<string, string | number>): string {
  const table = CATALOG[activeLocale] || EN;
  let s = table[key] ?? EN[key] ?? String(key);
  const brand = getBrandInfo();
  const all: Record<string, string | number> = {
    app: brand.display,
    appId: brand.id,
    vendor: brand.vendor,
    ...(vars || {}),
  };
  s = s.replace(/\{(\w+)\}/g, (_, k: string) =>
    all[k] != null ? String(all[k]) : `{${k}}`,
  );
  return s;
}
