import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

import { useT } from "@pm/shared/i18n/I18nContext";
import { stripDiagramPreviewCanvasBackground } from "@/xblox/diagram/diagram-export";
import type { DiagramExportOptions } from "@/xblox/diagram/diagram-export-options";
import { DiagramOptionsPopover } from "./DiagramOptionsPopover";

type ViewTransform = {
  scale: number;
  x: number;
  y: number;
};

const MIN_SCALE = 0.12;
const MAX_SCALE = 10;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function parseSvgMetrics(svg: string): { width: number; height: number } {
  try {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const root = doc.documentElement;
    const viewBox = root.getAttribute("viewBox");
    if (viewBox) {
      const parts = viewBox.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
        return { width: Math.max(1, parts[2]), height: Math.max(1, parts[3]) };
      }
    }
    const width = Number.parseFloat(root.getAttribute("width") ?? "");
    const height = Number.parseFloat(root.getAttribute("height") ?? "");
    if (Number.isFinite(width) && Number.isFinite(height)) {
      return { width: Math.max(1, width), height: Math.max(1, height) };
    }
  } catch {
    /* ignore */
  }
  return { width: 800, height: 600 };
}

function fitTransform(viewport: DOMRect, svgWidth: number, svgHeight: number): ViewTransform {
  const scale = clamp(Math.min(viewport.width / svgWidth, viewport.height / svgHeight) * 0.94, MIN_SCALE, MAX_SCALE);
  return {
    scale,
    x: (viewport.width - svgWidth * scale) * 0.5,
    y: (viewport.height - svgHeight * scale) * 0.5,
  };
}

export const XbloxDiagramSvgPreview = memo(function XbloxDiagramSvgPreview({
  title,
  svg,
  status,
  options,
  onOptionsChange,
  lockDiagramType = false,
}: {
  title: string;
  svg: string;
  status: string;
  options: DiagramExportOptions;
  onOptionsChange: (next: DiagramExportOptions) => void;
  lockDiagramType?: boolean;
}) {
  const t = useT();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState<ViewTransform>({ scale: 1, x: 0, y: 0 });
  const panRef = useRef<{ active: boolean; x: number; y: number; originX: number; originY: number }>({
    active: false,
    x: 0,
    y: 0,
    originX: 0,
    originY: 0,
  });

  const previewSvg = useMemo(() => stripDiagramPreviewCanvasBackground(svg), [svg]);
  const svgMetrics = parseSvgMetrics(previewSvg);

  const applyFit = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || !previewSvg) return;
    setTransform(fitTransform(viewport.getBoundingClientRect(), svgMetrics.width, svgMetrics.height));
  }, [previewSvg, svgMetrics.height, svgMetrics.width]);

  useEffect(() => {
    applyFit();
  }, [applyFit, previewSvg]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => applyFit());
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [applyFit]);

  const zoomBy = useCallback((factor: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    setTransform((current) => {
      const nextScale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
      const worldX = (cx - current.x) / current.scale;
      const worldY = (cy - current.y) / current.scale;
      return {
        scale: nextScale,
        x: cx - worldX * nextScale,
        y: cy - worldY * nextScale,
      };
    });
  }, []);

  const resetView = useCallback(() => {
    setTransform({ scale: 1, x: 24, y: 24 });
  }, []);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    panRef.current = {
      active: true,
      x: event.clientX,
      y: event.clientY,
      originX: transform.x,
      originY: transform.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [transform.x, transform.y]);

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!panRef.current.active) return;
    setTransform((current) => ({
      ...current,
      x: panRef.current.originX + (event.clientX - panRef.current.x),
      y: panRef.current.originY + (event.clientY - panRef.current.y),
    }));
  }, []);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    panRef.current.active = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const factor = event.deltaY > 0 ? 0.9 : 1.1;
      setTransform((current) => {
        const nextScale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
        const worldX = (px - current.x) / current.scale;
        const worldY = (py - current.y) / current.scale;
        return {
          scale: nextScale,
          x: px - worldX * nextScale,
          y: py - worldY * nextScale,
        };
      });
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [previewSvg]);

  return (
    <section className="xblox-preview-panel xblox-preview-panel--diagram" aria-label={title}>
      <div className="xblox-preview-head">
        <p className="xblox-preview-head__status">{status}</p>
        <div
          className="xblox-preview-head__actions xblox-toolbar-group xblox-toolbar-group--view xblox-diagram-preview-toolbar"
          role="toolbar"
          aria-label={t.xbloxDiagramPreviewToolbarAria}
        >
          <button type="button" className="xblox-view-toggle-btn" title={t.xbloxDiagramZoomOut} disabled={!svg} onClick={() => zoomBy(0.85)}>
            <ZoomOut aria-hidden="true" />
          </button>
          <button type="button" className="xblox-view-toggle-btn" title={t.xbloxDiagramZoomIn} disabled={!svg} onClick={() => zoomBy(1.15)}>
            <ZoomIn aria-hidden="true" />
          </button>
          <button type="button" className="xblox-view-toggle-btn" title={t.xbloxDiagramFitView} disabled={!svg} onClick={applyFit}>
            <Maximize2 aria-hidden="true" />
          </button>
          <button type="button" className="xblox-view-toggle-btn" title={t.xbloxDiagramResetView} disabled={!svg} onClick={resetView}>
            <RotateCcw aria-hidden="true" />
          </button>
          <span className="xblox-diagram-preview-toolbar__sep" aria-hidden="true" />
          <DiagramOptionsPopover
            options={options}
            onOptionsChange={onOptionsChange}
            lockDiagramType={lockDiagramType}
          />
        </div>
      </div>
      {svg ? (
        <div
          ref={viewportRef}
          className="xblox-diagram-svg-viewport"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            className="xblox-diagram-svg-stage"
            style={{
              width: svgMetrics.width,
              height: svgMetrics.height,
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            }}
            dangerouslySetInnerHTML={{ __html: previewSvg.replace(/<\?xml[^?]*\?>\s*/i, "") }}
          />
        </div>
      ) : (
        <div className="xblox-preview-empty">{status || t.xbloxNoPreview}</div>
      )}
    </section>
  );
});
