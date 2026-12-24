import type { BlocksFile } from "@/schema/blocks-file";
import { hasXbloxHost } from "@/xblox/hostBridge";
import { xbloxGateway } from "@/xblox/rpc/gateway";
import {
  diagramExportBasename,
  diagramExportRpcPayload,
  type DiagramExportOptions,
  type DiagramType,
} from "./diagram-export-options";

export type DiagramRenderResult = {
  svg: string;
  pngBase64?: string;
  pngError?: string;
};

export type DiagramSaveResult = {
  saved: boolean;
  path?: string;
  cancelled?: boolean;
};

/** Tanit SVGs include a full-canvas background rect; drop it in embedded preview. */
export function stripDiagramPreviewCanvasBackground(svg: string): string {
  if (!svg) return svg;
  return svg.replace(
    /<rect\b(?=[^>]*\bwidth="100%")(?=[^>]*\bheight="100%")(?=[^>]*\bfill=")[^>]*\/?>\s*/i,
    "",
  );
}

export async function renderDocumentDiagram(
  document: BlocksFile,
  options: DiagramExportOptions,
  includePng = false,
): Promise<DiagramRenderResult> {
  const result = await xbloxGateway.renderDiagram({
    document,
    options: diagramExportRpcPayload(options),
    includePng,
  });
  if (!result.ok || !result.data?.svg) {
    throw new Error(result.error || "Diagram render failed.");
  }
  return {
    svg: result.data.svg,
    pngBase64: result.data.pngBase64,
    pngError: result.data.pngError,
  };
}

export function diagramSuggestedSavePath(
  documentPath: string | undefined,
  diagramType: DiagramType,
  format: "svg" | "png",
): string {
  const filename = format === "svg"
    ? diagramSvgFilename(documentPath, diagramType)
    : diagramPngFilename(documentPath, diagramType);
  if (!documentPath?.trim()) return filename;
  const normalized = documentPath.replace(/\\/g, "/");
  const slash = normalized.lastIndexOf("/");
  if (slash < 0) return filename;
  return `${normalized.slice(0, slash + 1)}${filename}`;
}

export async function saveDiagramFile(request: {
  documentPath?: string;
  diagramType: DiagramType;
  format: "svg" | "png";
  svg?: string;
  pngBase64?: string;
  title?: string;
}): Promise<DiagramSaveResult> {
  const suggestedPath = diagramSuggestedSavePath(request.documentPath, request.diagramType, request.format);
  if (hasXbloxHost()) {
    const result = await xbloxGateway.saveFileAs({
      suggestedPath,
      title: request.title,
      text: request.format === "svg" ? request.svg : undefined,
      base64: request.format === "png" ? request.pngBase64 : undefined,
    });
    if (!result.ok) throw new Error(result.error || "Save failed.");
    if (result.data?.cancelled) return { saved: false, cancelled: true };
    return { saved: true, path: result.data?.path };
  }

  if (request.format === "svg") {
    if (!request.svg) throw new Error("Missing SVG payload.");
    downloadTextFile(request.svg, diagramSvgFilename(request.documentPath, request.diagramType));
  } else {
    if (!request.pngBase64) throw new Error("Missing PNG payload.");
    downloadPngBase64(request.pngBase64, diagramPngFilename(request.documentPath, request.diagramType));
  }
  return { saved: true };
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.focus();
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);
}

function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function copySvgToClipboard(svg: string): Promise<void> {
  await copyTextToClipboard(svg);
}

export async function copyPngToClipboard(pngBase64: string): Promise<void> {
  const blob = base64ToBlob(pngBase64, "image/png");
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return;
  }
  await copyTextToClipboard(`data:image/png;base64,${pngBase64}`);
}

export function downloadTextFile(text: string, filename: string, mime = "image/svg+xml"): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  downloadBlob(blob, filename);
}

export function downloadPngBase64(pngBase64: string, filename: string): void {
  downloadBlob(base64ToBlob(pngBase64, "image/png"), filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function diagramSvgFilename(documentPath: string | undefined, diagramType: DiagramType): string {
  return `${diagramExportBasename(documentPath, diagramType)}.svg`;
}

export function diagramPngFilename(documentPath: string | undefined, diagramType: DiagramType): string {
  return `${diagramExportBasename(documentPath, diagramType)}.png`;
}
