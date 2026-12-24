import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState, type FocusEvent, type MouseEvent } from "react";

const TOOLTIP_MAX_HEIGHT = 280;
const TOOLTIP_DELAY_MS = 1000;

export type ParamFieldTooltipState = {
  text: string;
  left: number;
  top: number;
  placement: "top" | "bottom";
} | null;

function positionParamFieldTooltip(target: HTMLElement, text: string): ParamFieldTooltipState {
  const rect = target.getBoundingClientRect();
  const width = 280;
  const margin = 10;
  const left = Math.max(margin, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - margin));
  const bottomTop = rect.bottom + 8;
  const useTop = bottomTop + TOOLTIP_MAX_HEIGHT > window.innerHeight && rect.top > TOOLTIP_MAX_HEIGHT;
  return {
    text,
    left,
    top: useTop
      ? Math.max(margin, rect.top - 8)
      : Math.max(margin, Math.min(bottomTop, window.innerHeight - TOOLTIP_MAX_HEIGHT - margin)),
    placement: useTop ? "top" : "bottom",
  };
}

export function ParamFieldTooltipPortal({ tooltip }: { tooltip: ParamFieldTooltipState }) {
  if (!tooltip) return null;
  return createPortal(
    <div
      className={`xblox-param-tooltip xblox-param-tooltip--${tooltip.placement}`}
      style={{ left: tooltip.left, top: tooltip.top }}
    >
      {tooltip.text}
    </div>,
    document.body,
  );
}

export function useParamFieldTooltip() {
  const timerRef = useRef<number | null>(null);
  const [tooltip, setTooltip] = useState<ParamFieldTooltipState>(null);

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

  const tooltipProps = useCallback((text: string | undefined) => {
    if (!text) return {};
    const show = (target: HTMLElement) => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setTooltip(positionParamFieldTooltip(target, text));
      }, TOOLTIP_DELAY_MS);
    };
    return {
      onMouseEnter: (event: MouseEvent<HTMLElement>) => show(event.currentTarget),
      onMouseLeave: hideTooltip,
      onFocus: (event: FocusEvent<HTMLElement>) => show(event.currentTarget),
      onBlur: hideTooltip,
    };
  }, [hideTooltip]);

  return { tooltip, tooltipProps, TooltipPortal: () => <ParamFieldTooltipPortal tooltip={tooltip} /> };
}
