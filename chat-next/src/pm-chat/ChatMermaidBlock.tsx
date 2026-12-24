/**
 * Mermaid fence renderer for chat — port of viewer-next MermaidBlock
 * (theme-aware mermaid package, pan, fullscreen zoom, hover overlay).
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";

import { renderMermaidSvg, sweepOrphanMermaidErrors } from "./mermaidLoader";
import { copyTextToClipboard } from "./textUtils";

let mermaidRenderSeq = 0;
let mermaidBlockSeq = 0;

type MermaidTransform = { scale: number; x: number; y: number };
type MermaidSvgFit = { svg: string; width: number; height: number };
type MermaidRegistryItem = { id: string; svg: string };

const MERMAID_FULLSCREEN_INITIAL_SCALE = 0.9;
const MERMAID_FULLSCREEN_MAX_SCALE = 4;
const mermaidRegistry: MermaidRegistryItem[] = [];
const mermaidRegistryListeners = new Set<() => void>();

function currentMermaidTheme(): "dark" | "default" {
  const root = document.documentElement;
  if (root.classList.contains("dark") || root.classList.contains("xblox-theme-dark")) return "dark";
  if (root.classList.contains("xblox-theme-light")) return "default";
  if (document.querySelector(".xblox-theme-dark")) return "dark";
  if (document.querySelector(".xblox-theme-light")) return "default";
  return "default";
}

function subscribeMermaidTheme(listener: () => void): () => void {
  const observer = new MutationObserver((mutations) => {
    if (mutations.some((m) => m.type === "attributes" && m.attributeName === "class")) {
      listener();
    }
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: true });
  return () => observer.disconnect();
}

function emitMermaidRegistryChange() {
  mermaidRegistryListeners.forEach((listener) => listener());
}

function mermaidRegistrySnapshot(): MermaidRegistryItem[] {
  return mermaidRegistry.filter((item) => item.svg);
}

function subscribeMermaidRegistry(listener: () => void): () => void {
  mermaidRegistryListeners.add(listener);
  return () => mermaidRegistryListeners.delete(listener);
}

function registerMermaidDiagram(id: string, svg: string): () => void {
  const existing = mermaidRegistry.find((item) => item.id === id);
  if (existing) existing.svg = svg;
  else mermaidRegistry.push({ id, svg });
  emitMermaidRegistryChange();
  return () => {
    const index = mermaidRegistry.findIndex((item) => item.id === id);
    if (index >= 0) {
      mermaidRegistry.splice(index, 1);
      emitMermaidRegistryChange();
    }
  };
}

function clampScale(scale: number): number {
  return Math.min(MERMAID_FULLSCREEN_MAX_SCALE, Math.max(0.1, scale));
}

function svgViewBoxSize(svgText: string): { width: number; height: number } | null {
  try {
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const svg = doc.documentElement;
    const viewBox = svg.getAttribute("viewBox");
    if (viewBox) {
      const parts = viewBox.split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
        return { width: parts[2], height: parts[3] };
      }
    }
    const width = parseFloat(svg.getAttribute("width") || "");
    const height = parseFloat(svg.getAttribute("height") || "");
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width, height };
    }
  } catch {
    /* keep fallback */
  }
  return null;
}

function normalizeMermaidSvg(svgText: string): string {
  try {
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const svg = doc.documentElement;
    svg.removeAttribute("style");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    return new XMLSerializer().serializeToString(svg);
  } catch {
    return svgText;
  }
}

function isSequenceMermaidSvg(svg: SVGSVGElement): boolean {
  const cls = svg.getAttribute("class") || "";
  if (/\bsequence\b/i.test(cls)) return true;
  return Boolean(svg.querySelector(".actor, .messageLine0, .messageLine1, .messageText, .noteText, .loopText"));
}

function tightenMermaidSvg(container: HTMLElement | null): MermaidSvgFit | null {
  const svg = container?.querySelector("svg");
  if (!(svg instanceof SVGSVGElement)) return null;

  if (isSequenceMermaidSvg(svg)) {
    const fallback = svgViewBoxSize(svg.outerHTML);
    return fallback ? { svg: svg.outerHTML, ...fallback } : null;
  }

  const content = svg.querySelector<SVGGraphicsElement>("g.root") ?? svg.querySelector<SVGGraphicsElement>("svg > g");
  let box: DOMRect | SVGRect | null = null;
  try {
    box = content?.getBBox() ?? null;
  } catch {
    /* Some SVG nodes cannot report a bbox in all WebView2 builds. */
  }

  if (!box || !Number.isFinite(box.width) || !Number.isFinite(box.height) || box.width <= 0 || box.height <= 0) {
    const fallback = svgViewBoxSize(svg.outerHTML);
    return fallback ? { svg: svg.outerHTML, ...fallback } : null;
  }

  const pad = 16;
  const x = box.x - pad;
  const y = box.y - pad;
  const width = Math.max(1, box.width + pad * 2);
  const height = Math.max(1, box.height + pad * 2);
  svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.removeAttribute("style");
  return { svg: svg.outerHTML, width, height };
}

function MermaidFullscreen({
  diagramId,
  svg,
  onClose,
}: {
  diagramId: string;
  svg: string;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const diagramRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const [activeId, setActiveId] = useState(diagramId);
  const [registryItems, setRegistryItems] = useState(mermaidRegistrySnapshot);
  const activeIndex = registryItems.findIndex((item) => item.id === activeId);
  const activeItem = activeIndex >= 0 ? registryItems[activeIndex] : undefined;
  const activeSvg = activeItem?.svg ?? svg;
  const [fittedSvg, setFittedSvg] = useState<MermaidSvgFit | null>(null);
  const svgSize = fittedSvg ?? svgViewBoxSize(activeSvg) ?? { width: 800, height: 500 };
  const [transform, setTransform] = useState<MermaidTransform>({
    scale: MERMAID_FULLSCREEN_INITIAL_SCALE,
    x: 0,
    y: 0,
  });
  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex >= 0 && activeIndex < registryItems.length - 1;

  const zoomBy = useCallback((factor: number) => {
    const canvas = canvasRef.current;
    setTransform((current) => {
      const scale = clampScale(current.scale * factor);
      if (scale === current.scale) return current;
      const width = svgSize.width * scale;
      const height = svgSize.height * scale;
      if (canvas) {
        requestAnimationFrame(() => {
          canvas.scrollLeft = Math.max(0, (width - canvas.clientWidth) / 2);
          canvas.scrollTop = Math.max(0, (height - canvas.clientHeight) / 2);
        });
      }
      return {
        scale,
        x: canvas ? Math.max(0, (canvas.clientWidth - width) / 2) : 0,
        y: canvas ? Math.max(0, (canvas.clientHeight - height) / 2) : 0,
      };
    });
  }, [svgSize.height, svgSize.width]);

  const fitToBounds = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      setTransform({ scale: MERMAID_FULLSCREEN_INITIAL_SCALE, x: 0, y: 0 });
      return;
    }
    const availableWidth = Math.max(1, canvas.clientWidth - 48);
    const availableHeight = Math.max(1, canvas.clientHeight - 48);
    const scale = clampScale(Math.min(
      availableWidth / svgSize.width,
      availableHeight / svgSize.height,
    ));
    const width = svgSize.width * scale;
    const height = svgSize.height * scale;
    setTransform({
      scale,
      x: Math.max(0, (canvas.clientWidth - width) / 2),
      y: Math.max(0, (canvas.clientHeight - height) / 2),
    });
    canvas.scrollLeft = 0;
    canvas.scrollTop = 0;
  }, [svgSize.height, svgSize.width]);

  const reset = fitToBounds;

  const goPrev = useCallback(() => {
    setActiveId((currentId) => {
      const currentIndex = registryItems.findIndex((item) => item.id === currentId);
      if (currentIndex <= 0) return currentId;
      return registryItems[currentIndex - 1].id;
    });
  }, [registryItems]);

  const goNext = useCallback(() => {
    setActiveId((currentId) => {
      const currentIndex = registryItems.findIndex((item) => item.id === currentId);
      if (currentIndex < 0 || currentIndex >= registryItems.length - 1) return currentId;
      return registryItems[currentIndex + 1].id;
    });
  }, [registryItems]);

  useEffect(() => subscribeMermaidRegistry(() => setRegistryItems(mermaidRegistrySnapshot())), []);

  useLayoutEffect(() => {
    fitToBounds();
  }, [fitToBounds]);

  useLayoutEffect(() => {
    const next = tightenMermaidSvg(diagramRef.current);
    if (!next) return;
    setFittedSvg((prev) =>
      prev?.svg === next.svg && prev.width === next.width && prev.height === next.height ? prev : next,
    );
  }, [activeSvg]);

  useEffect(() => {
    setFittedSvg(null);
    reset();
  }, [activeId, reset]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
      if (ev.key === "0") reset();
      if (ev.key === "+" || ev.key === "=") zoomBy(1.2);
      if (ev.key === "-" || ev.key === "_") zoomBy(1 / 1.2);
      if (ev.key === "ArrowLeft") goPrev();
      if (ev.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, [goNext, goPrev, onClose, reset, zoomBy]);

  const onPointerDown = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    dragRef.current = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      originX: transform.x,
      originY: transform.y,
    };
  };

  const onPointerMove = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== ev.pointerId) return;
    setTransform((next) => ({
      ...next,
      x: drag.originX + ev.clientX - drag.startX,
      y: drag.originY + ev.clientY - drag.startY,
    }));
  };

  const onPointerUp = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === ev.pointerId) dragRef.current = null;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const rawDelta = ev.deltaY * (
        ev.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : ev.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? 100
            : 1
      );
      const delta = Math.max(-40, Math.min(40, rawDelta));
      zoomBy(Math.exp(-delta * 0.002));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  return (
    <div className="pm-mermaid-modal" role="dialog" aria-modal="true" aria-label="Mermaid diagram viewer">
      <div className="pm-mermaid-modal-toolbar">
        <button type="button" onClick={goPrev} disabled={!hasPrev} aria-label="Previous diagram">
          Prev
        </button>
        <button type="button" onClick={goNext} disabled={!hasNext} aria-label="Next diagram">
          Next
        </button>
        <button type="button" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out">
          −
        </button>
        <button type="button" onClick={fitToBounds}>
          Fit
        </button>
        <button
          type="button"
          title="Reset zoom to 100%"
          aria-label={`Reset zoom to 100% (currently ${Math.round(transform.scale * 100)}%)`}
          onClick={() => {
            const canvas = canvasRef.current;
            if (canvas) {
              requestAnimationFrame(() => {
                canvas.scrollLeft = Math.max(0, (svgSize.width - canvas.clientWidth) / 2);
                canvas.scrollTop = Math.max(0, (svgSize.height - canvas.clientHeight) / 2);
              });
            }
            setTransform({
              scale: 1,
              x: canvas ? Math.max(0, (canvas.clientWidth - svgSize.width) / 2) : 0,
              y: canvas ? Math.max(0, (canvas.clientHeight - svgSize.height) / 2) : 0,
            });
          }}
        >
          {Math.round(transform.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          aria-label="Zoom in"
          disabled={transform.scale >= MERMAID_FULLSCREEN_MAX_SCALE}
        >
          +
        </button>
        <button ref={closeRef} type="button" className="pm-mermaid-modal-close" onClick={onClose}>
          Close
        </button>
      </div>
      <div
        ref={canvasRef}
        className="pm-mermaid-modal-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          ref={diagramRef}
          className="pm-mermaid-modal-diagram"
          style={{
            width: svgSize.width * transform.scale,
            height: svgSize.height * transform.scale,
            transform: `translate(${transform.x}px, ${transform.y}px)`,
          }}
          dangerouslySetInnerHTML={{ __html: fittedSvg?.svg ?? activeSvg }}
        />
      </div>
    </div>
  );
}

export function ChatMermaidBlock({ chart }: { chart: string }) {
  const diagramIdRef = useRef(`pm-mermaid-diagram-${++mermaidBlockSeq}`);
  const blockRef = useRef<HTMLDivElement>(null);
  const inlineRef = useRef<HTMLSpanElement>(null);
  const scrollDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [svg, setSvg] = useState("");
  const [fittedSvg, setFittedSvg] = useState<MermaidSvgFit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [panning, setPanning] = useState(false);
  const [inlineScale, setInlineScale] = useState(1);
  const [copied, setCopied] = useState(false);
  const [theme, setTheme] = useState(currentMermaidTheme);
  const svgSize = fittedSvg ?? svgViewBoxSize(svg) ?? { width: 800, height: 500 };

  useEffect(() => {
    const syncTheme = () => setTheme(currentMermaidTheme());
    syncTheme();
    return subscribeMermaidTheme(syncTheme);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const id = `pm-mermaid-${++mermaidRenderSeq}`;

    (async () => {
      try {
        const rendered = await renderMermaidSvg(chart, { id, theme });
        if (cancelled) return;
        setSvg(normalizeMermaidSvg(rendered));
        setFittedSvg(null);
        setError(null);
        setInlineScale(1);
      } catch (e) {
        sweepOrphanMermaidErrors();
        if (cancelled) return;
        setSvg("");
        setError(e instanceof Error ? e.message : "Failed to render Mermaid diagram");
      }
    })();

    return () => {
      cancelled = true;
      sweepOrphanMermaidErrors();
    };
  }, [chart, theme]);

  useLayoutEffect(() => {
    if (!svg) return;
    const next = tightenMermaidSvg(inlineRef.current);
    if (!next) return;
    setFittedSvg((prev) =>
      prev?.svg === next.svg && prev.width === next.width && prev.height === next.height ? prev : next,
    );
  }, [svg]);

  useEffect(() => {
    if (!svg) return undefined;
    return registerMermaidDiagram(diagramIdRef.current, fittedSvg?.svg ?? svg);
  }, [fittedSvg?.svg, svg]);

  const openFullscreen = () => {
    if (svg) setFullscreen(true);
  };

  const zoomInline = (delta: number) => {
    setInlineScale((s) => clampScale(s + delta));
  };

  const copyChart = (event: { preventDefault(): void; stopPropagation(): void }) => {
    event.preventDefault();
    event.stopPropagation();
    const text = chart.trim();
    if (!text) return;
    void copyTextToClipboard(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  const onScrollPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 1) return;
    const el = blockRef.current;
    if (!el) return;
    event.preventDefault();
    event.stopPropagation();
    el.setPointerCapture(event.pointerId);
    scrollDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
    setPanning(true);
  };

  const onScrollPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = scrollDragRef.current;
    const el = blockRef.current;
    if (!drag || !el || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    el.scrollLeft = drag.scrollLeft - (event.clientX - drag.startX);
    el.scrollTop = drag.scrollTop - (event.clientY - drag.startY);
  };

  const stopScrollPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (scrollDragRef.current?.pointerId !== event.pointerId) return;
    scrollDragRef.current = null;
    setPanning(false);
  };

  const displayWidth = Math.min(svgSize.width, 960) * inlineScale;

  return (
    <div
      ref={blockRef}
      className={`pm-mermaid-block${panning ? " pm-mermaid-block--panning" : ""}`}
      onPointerDown={onScrollPointerDown}
      onPointerMove={onScrollPointerMove}
      onPointerUp={stopScrollPan}
      onPointerCancel={stopScrollPan}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
    >
      {error ? (
        <>
          <div className="pm-mermaid-controls" role="group" aria-label="Diagram controls">
            <button
              type="button"
              onClick={copyChart}
              aria-label={copied ? "Copied" : "Copy mermaid source"}
              title={copied ? "Copied" : "Copy mermaid source"}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className="pm-mermaid-error">{error}</pre>
        </>
      ) : (
        <>
          <div className="pm-mermaid-controls" role="group" aria-label="Diagram controls">
            <button type="button" onClick={() => zoomInline(-0.15)} aria-label="Zoom out" title="Zoom out">
              −
            </button>
            <button type="button" onClick={() => setInlineScale(1)} aria-label="Reset zoom" title="Reset zoom">
              {Math.round(inlineScale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => zoomInline(0.15)}
              aria-label="Zoom in"
              title="Zoom in"
              disabled={inlineScale >= MERMAID_FULLSCREEN_MAX_SCALE}
            >
              +
            </button>
            <button
              type="button"
              onClick={copyChart}
              aria-label={copied ? "Copied" : "Copy mermaid source"}
              title={copied ? "Copied" : "Copy mermaid source"}
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" onClick={openFullscreen} aria-label="Open fullscreen" title="Open fullscreen">
              FS
            </button>
          </div>
          <button
            type="button"
            className="pm-mermaid-open"
            onClick={openFullscreen}
            title="Open diagram fullscreen"
            aria-label="Open Mermaid diagram fullscreen"
          >
            <span className="pm-mermaid-open-label">Open fullscreen</span>
            <span
              ref={inlineRef}
              className="pm-mermaid-svg"
              style={{
                width: displayWidth,
                aspectRatio: `${svgSize.width} / ${svgSize.height}`,
              }}
              dangerouslySetInnerHTML={{ __html: fittedSvg?.svg ?? svg }}
            />
          </button>
          {fullscreen && svg
            ? createPortal(
                <MermaidFullscreen
                  diagramId={diagramIdRef.current}
                  svg={fittedSvg?.svg ?? svg}
                  onClose={() => setFullscreen(false)}
                />,
                document.body,
              )
            : null}
        </>
      )}
    </div>
  );
}
