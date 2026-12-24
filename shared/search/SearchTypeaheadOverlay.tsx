import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import {
  computeTypeaheadPlacement,
  placementsEqual,
  rectFromElement,
  type TypeaheadPlacement,
  type TypeaheadPlacementOptions,
} from "./typeaheadPlacement";

export type { TypeaheadPlacement, TypeaheadPlacementOptions } from "./typeaheadPlacement";

type SearchTypeaheadOverlayProps = {
  open: boolean;
  /** Clipping/positioning reference (e.g. app pane, chat shell). */
  boundaryRef: RefObject<HTMLElement | null>;
  /** Anchor near caret / composer (e.g. textarea, trigger marker). */
  anchorRef: RefObject<HTMLElement | null>;
  placementOptions?: TypeaheadPlacementOptions;
  onPlacementChange?: (placement: TypeaheadPlacement | null) => void;
  className?: string;
  children: ReactNode;
};

export function SearchTypeaheadOverlay(props: SearchTypeaheadOverlayProps) {
  const {
    open,
    boundaryRef,
    anchorRef,
    placementOptions,
    onPlacementChange,
    className,
    children,
  } = props;

  const [placement, setPlacement] = useState<TypeaheadPlacement | null>(null);
  const placementRef = useRef<TypeaheadPlacement | null>(null);
  const onPlacementChangeRef = useRef(onPlacementChange);
  const placementOptionsRef = useRef(placementOptions);
  onPlacementChangeRef.current = onPlacementChange;
  placementOptionsRef.current = placementOptions;

  useLayoutEffect(() => {
    if (!open) {
      if (placementRef.current !== null) {
        placementRef.current = null;
        setPlacement(null);
        onPlacementChangeRef.current?.(null);
      }
      return;
    }

    let rafId = 0;

    const commit = (next: TypeaheadPlacement | null) => {
      if (placementsEqual(placementRef.current, next)) return;
      placementRef.current = next;
      setPlacement(next);
      onPlacementChangeRef.current?.(next);
    };

    const measure = () => {
      const boundary = boundaryRef.current;
      const anchor = anchorRef.current;
      if (!boundary || !anchor) {
        commit(null);
        return;
      }
      commit(computeTypeaheadPlacement(
        rectFromElement(boundary),
        rectFromElement(anchor),
        placementOptionsRef.current,
      ));
    };

    const scheduleMeasure = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };

    scheduleMeasure();

    const boundary = boundaryRef.current;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;
    if (boundary) ro?.observe(boundary);
    window.addEventListener("resize", scheduleMeasure);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [open, boundaryRef, anchorRef]);

  if (!open || !placement) return null;

  const style: CSSProperties = {
    position: "absolute",
    left: placement.left,
    width: placement.width,
    maxHeight: placement.maxHeight,
    zIndex: 20,
    ...(placement.top != null ? { top: placement.top } : {}),
    ...(placement.bottom != null ? { bottom: placement.bottom } : {}),
  };

  return (
    <div
      className={className ? `search-typeahead-overlay ${className}` : "search-typeahead-overlay"}
      style={style}
      data-placement={placement.side}
      role="presentation"
    >
      {children}
    </div>
  );
}
