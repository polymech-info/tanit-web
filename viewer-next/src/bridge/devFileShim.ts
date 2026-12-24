/**
 * Browser dev-mode shim — loads a real file into the viewer via URL param.
 *
 * Usage: http://localhost:5180/?file=relative/path/to/file.md&theme=dark
 *
 * The `?file=` value is a path relative to the repo root (`.`).
 * The rspack dev server exposes `/dev-file?path=<rel>` to read it off disk.
 *
 * No-ops silently when the C++ host is present (WebView2) or `?file=` is absent.
 *
 * Additional URL params:
 *   ?viewer=<kind>   force a specific viewer (overrides extension-based detection)
 *   ?edit=1          open in edit mode (pages)
 *   ?theme=dark|light
 */

import type { ViewerWebStatus } from "@/bridge/hostBridge";

// File extensions → viewerKind, matching C++ FileViewer.cpp priority order.
const EXT_KIND: Record<string, string> = {
  // markdown
  md: "markdown", markdown: "markdown",
  // pages
  page: "page",
  // pdf
  pdf: "pdf",
  // office
  docx: "office", odt: "office",
  // spreadsheet
  csv: "spreadsheet", xls: "spreadsheet", xlsx: "spreadsheet",
  // 3D
  stl: "three", obj: "three", gltf: "three", glb: "three",
  ply: "three", step: "three", stp: "three", dxf: "three",
  // openscad
  scad: "openscad",
  // audio (actual codec support follows the browser/WebView2 runtime)
  mp3: "audio", wav: "audio", wave: "audio", flac: "audio", m4a: "audio",
  aac: "audio", ogg: "audio", oga: "audio", opus: "audio", weba: "audio",
  aiff: "audio", aif: "audio",
  // video
  mp4: "video", webm: "video", mov: "video", ogv: "video", mkv: "video",
  // image
  svg: "image", jpg: "image", jpeg: "image", png: "image",
  gif: "image", webp: "image", avif: "image", bmp: "image",
  // html
  html: "html", htm: "html",
};

// Kinds where we push the raw text content (hostedFileText / markdownText / openscadSourceText).
const TEXT_KINDS = new Set(["markdown", "text", "openscad", "html", "editor"]);

function extOf(filePath: string): string {
  return (filePath.split(".").pop() ?? "").toLowerCase();
}

function kindFromExt(ext: string): string {
  return EXT_KIND[ext] ?? "text";
}

function fileNameOf(filePath: string): string {
  return filePath.replace(/\\/g, "/").split("/").pop() ?? filePath;
}

/** Poll until `window.pmViewer?.setStatus` is installed by `installPmViewerHost`. */
function waitForViewerApi(): Promise<NonNullable<Window["pmViewer"]>> {
  return new Promise((resolve) => {
    if (window.pmViewer?.setStatus) {
      resolve(window.pmViewer!);
      return;
    }
    const id = setInterval(() => {
      if (window.pmViewer?.setStatus) {
        clearInterval(id);
        resolve(window.pmViewer!);
      }
    }, 20);
  });
}

async function loadFile(relPath: string) {
  const ext = extOf(relPath);
  const kind = kindFromExt(ext);
  const fileName = fileNameOf(relPath);
  const devUrl = `/dev-file?path=${encodeURIComponent(relPath)}`;

  const viewer = await waitForViewerApi();

  // Allow ?viewer= URL param to override the extension-based kind.
  const params = new URLSearchParams(window.location.search);
  const effectiveKind = params.get("viewer") ?? kind;

  const status: ViewerWebStatus = {
    selection: [relPath],
    folder: relPath.replace(/\\/g, "/").split("/").slice(0, -1).join("/"),
    viewerKind: effectiveKind,
    features: {
      hostedFileName: fileName,
      editable: true,
      ...(params.get("theme") === "dark" || params.get("theme") === "light"
        ? { theme: params.get("theme") as "dark" | "light" }
        : {}),
    },
  };

  if (TEXT_KINDS.has(effectiveKind)) {
    try {
      const res = await fetch(devUrl);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const text = await res.text();
      status.features!.hostedFileText = text;
      if (effectiveKind === "markdown") status.features!.markdownText = text;
      if (effectiveKind === "openscad") status.features!.openscadSourceText = text;
    } catch (e) {
      console.error("[dev-shim] Failed to fetch file:", relPath, e);
      return;
    }
  } else if (effectiveKind === "three" || effectiveKind === "openscad") {
    status.features!.threeModelUrl = devUrl;
    status.features!.threeFileName = fileName;
  } else {
    // pdf, spreadsheet, audio, video, image, office, page
    status.features!.hostedFileUrl = devUrl;
  }

  viewer.setStatus(status);
  console.info(`[dev-shim] Loaded ${effectiveKind} ← ${relPath}`);
}

/**
 * Call once at app startup (after installPolyMechHostApi).
 * Safe to call unconditionally — bails if C++ host or no ?file= param.
 */
export function installDevFileShim(): void {
  // In WebView2 the C++ host injects window.chrome.webview — real host, no shim needed.
  if (typeof window === "undefined") return;
  if ((window as unknown as { chrome?: { webview?: unknown } }).chrome?.webview) return;

  const params = new URLSearchParams(window.location.search);
  const filePath = params.get("file");
  if (!filePath) return;

  loadFile(filePath).catch((e) => console.error("[dev-shim] Unexpected error:", e));
}
