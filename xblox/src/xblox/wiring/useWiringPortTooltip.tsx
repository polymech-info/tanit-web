import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

const TOOLTIP_WIDTH = 300;
const TOOLTIP_MAX_HEIGHT = 320;
const TOOLTIP_DELAY_MS = 650;

export type WiringPortTooltipState = {
  content: ReactNode;
  left: number;
  top: number;
  placement: "top" | "bottom";
} | null;

function positionWiringPortTooltip(target: HTMLElement, content: ReactNode): WiringPortTooltipState {
  const rect = target.getBoundingClientRect();
  const margin = 10;
  const left = Math.max(
    margin,
    Math.min(rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2, window.innerWidth - TOOLTIP_WIDTH - margin),
  );
  const bottomTop = rect.bottom + 10;
  const useTop = bottomTop + TOOLTIP_MAX_HEIGHT > window.innerHeight && rect.top > TOOLTIP_MAX_HEIGHT;
  return {
    content,
    left,
    top: useTop
      ? Math.max(margin, rect.top - 10)
      : Math.max(margin, Math.min(bottomTop, window.innerHeight - TOOLTIP_MAX_HEIGHT - margin)),
    placement: useTop ? "top" : "bottom",
  };
}

export function WiringPortTooltipPortal({ tooltip }: { tooltip: WiringPortTooltipState }) {
  if (!tooltip) return null;
  return createPortal(
    <div
      className={`xblox-param-tooltip xblox-wiring-port-tooltip-popover xblox-param-tooltip--${tooltip.placement}`}
      style={{ left: tooltip.left, top: tooltip.top, width: TOOLTIP_WIDTH }}
      role="tooltip"
    >
      {tooltip.content}
    </div>,
    document.body,
  );
}

export function useWiringPortTooltip() {
  const timerRef = useRef<number | null>(null);
  const [tooltip, setTooltip] = useState<WiringPortTooltipState>(null);

  useEffect(() => () => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
  }, []);

  const hideTooltip = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setTooltip(null);
  }, []);

  const showTooltip = useCallback((target: HTMLElement, content: ReactNode, immediate = false) => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const reveal = () => setTooltip(positionWiringPortTooltip(target, content));
    if (immediate) {
      reveal();
      return;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      reveal();
    }, TOOLTIP_DELAY_MS);
  }, []);

  return {
    tooltip,
    showTooltip,
    hideTooltip,
    TooltipPortal: () => <WiringPortTooltipPortal tooltip={tooltip} />,
  };
}
