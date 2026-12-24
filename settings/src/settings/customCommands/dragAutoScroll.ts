import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type DragScrollEdge = "up" | "down" | null;

const MIN_EDGE_PX = 56;
const MAX_EDGE_PX = 120;
const EDGE_RATIO = 0.28;
const MIN_SPEED = 6;
const MAX_SPEED = 24;

function edgeZoneHeight(containerHeight: number): number {
  return Math.max(MIN_EDGE_PX, Math.min(MAX_EDGE_PX, containerHeight * EDGE_RATIO));
}

function speedForDepth(depth: number): number {
  const clamped = Math.min(1.6, Math.max(0, depth));
  return Math.round(MIN_SPEED + clamped * (MAX_SPEED - MIN_SPEED));
}

export function useDragContainerAutoScroll(
  scrollRef: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  const velocityRef = useRef(0);
  const rafRef = useRef(0);
  const [edge, setEdge] = useState<DragScrollEdge>(null);

  const stop = useCallback(() => {
    velocityRef.current = 0;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    setEdge((current) => (current == null ? current : null));
  }, []);

  const tick = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !enabled || velocityRef.current === 0) {
      rafRef.current = 0;
      if (!enabled) stop();
      return;
    }
    el.scrollTop += velocityRef.current;
    rafRef.current = window.requestAnimationFrame(tick);
  }, [enabled, scrollRef, stop]);

  const updateFromClientY = useCallback((clientY: number) => {
    if (!enabled) {
      stop();
      return;
    }
    const el = scrollRef.current;
    if (!el) {
      stop();
      return;
    }

    const rect = el.getBoundingClientRect();
    const zone = edgeZoneHeight(rect.height);
    let velocity = 0;
    let nextEdge: DragScrollEdge = null;

    const topDepth = (zone - (clientY - rect.top)) / zone;
    const bottomDepth = (zone - (rect.bottom - clientY)) / zone;

    if (topDepth > 0) {
      velocity = -speedForDepth(topDepth);
      nextEdge = "up";
    } else if (bottomDepth > 0) {
      velocity = speedForDepth(bottomDepth);
      nextEdge = "down";
    }

    velocityRef.current = velocity;
    setEdge((current) => (current === nextEdge ? current : nextEdge));

    if (velocity !== 0 && !rafRef.current) {
      rafRef.current = window.requestAnimationFrame(tick);
    } else if (velocity === 0) {
      velocityRef.current = 0;
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    }
  }, [enabled, scrollRef, stop, tick]);

  useEffect(() => {
    if (!enabled) {
      stop();
      return;
    }
    function onDragOver(event: DragEvent) {
      updateFromClientY(event.clientY);
    }
    function onDragEnd() {
      stop();
    }
    document.addEventListener("dragover", onDragOver);
    document.addEventListener("dragend", onDragEnd);
    return () => {
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("dragend", onDragEnd);
      stop();
    };
  }, [enabled, stop, updateFromClientY]);

  return { edge, updateFromClientY, stop };
}
