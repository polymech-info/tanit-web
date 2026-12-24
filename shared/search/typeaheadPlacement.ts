export type PlacementRect = {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

export type TypeaheadPlacementOptions = {
  /** Gap between anchor and popup edge. */
  gap?: number;
  /** Minimum popup height before flipping sides. */
  minHeight?: number;
  /** Preferred maximum popup height. */
  maxHeight?: number;
  /** Padding inside the boundary box. */
  padding?: number;
  /** Minimum popup width. */
  minWidth?: number;
};

export type TypeaheadPlacement = {
  side: "above" | "below";
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  availableAbove: number;
  availableBelow: number;
  boundaryWidth: number;
  boundaryHeight: number;
};

export function rectFromElement(element: HTMLElement): PlacementRect {
  const rect = element.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

export function relativeToBoundary(inner: PlacementRect, boundary: PlacementRect): PlacementRect {
  return {
    top: inner.top - boundary.top,
    left: inner.left - boundary.left,
    right: inner.right - boundary.left,
    bottom: inner.bottom - boundary.top,
    width: inner.width,
    height: inner.height,
  };
}

export function computeTypeaheadPlacement(
  boundary: PlacementRect,
  anchor: PlacementRect,
  options: TypeaheadPlacementOptions = {},
): TypeaheadPlacement {
  const gap = options.gap ?? 6;
  const minHeight = options.minHeight ?? 72;
  const maxHeight = options.maxHeight ?? 280;
  const padding = options.padding ?? 6;
  const minWidth = options.minWidth ?? 200;

  const anchorRel = relativeToBoundary(anchor, boundary);
  const availableBelow = Math.max(0, boundary.height - anchorRel.bottom - gap - padding);
  const availableAbove = Math.max(0, anchorRel.top - gap - padding);

  const canBelow = availableBelow >= minHeight;
  const canAbove = availableAbove >= minHeight;

  let side: "above" | "below";
  if (canBelow && canAbove) {
    side = availableBelow >= availableAbove ? "below" : "above";
  } else if (canAbove) {
    side = "above";
  } else if (canBelow) {
    side = "below";
  } else {
    side = availableAbove >= availableBelow ? "above" : "below";
  }

  const space = side === "below" ? availableBelow : availableAbove;
  const resolvedMaxHeight = Math.max(48, Math.min(maxHeight, space || maxHeight));
  const width = Math.min(
    boundary.width - padding * 2,
    Math.max(minWidth, anchorRel.width),
  );
  const left = Math.min(
    Math.max(padding, anchorRel.left),
    Math.max(padding, boundary.width - width - padding),
  );

  if (side === "below") {
    return {
      side,
      top: anchorRel.bottom + gap,
      left,
      width,
      maxHeight: resolvedMaxHeight,
      availableAbove,
      availableBelow,
      boundaryWidth: boundary.width,
      boundaryHeight: boundary.height,
    };
  }

  return {
    side,
    bottom: boundary.height - anchorRel.top + gap,
    left,
    width,
    maxHeight: resolvedMaxHeight,
    availableAbove,
    availableBelow,
    boundaryWidth: boundary.width,
    boundaryHeight: boundary.height,
  };
}

export function placementsEqual(
  left: TypeaheadPlacement | null | undefined,
  right: TypeaheadPlacement | null | undefined,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.side === right.side
    && left.top === right.top
    && left.bottom === right.bottom
    && left.left === right.left
    && left.width === right.width
    && left.maxHeight === right.maxHeight
  );
}
