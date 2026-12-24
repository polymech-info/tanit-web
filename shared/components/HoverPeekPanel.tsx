import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type HoverPeekPanelSide = "left" | "right" | "top" | "bottom";

export type HoverPeekPanelProps = {
  children: ReactNode;
  collapsed: boolean;
  side?: HoverPeekPanelSide;
  className: string;
  collapsedClassName?: string;
  peekClassName?: string;
  buttonClassName?: string;
  arcClassName?: string;
  title: string;
  ariaLabel?: string;
  onToggle?: () => void;
};

export function HoverPeekPanel({
  children,
  collapsed,
  side = "left",
  className,
  collapsedClassName = "",
  peekClassName = "",
  buttonClassName = "",
  arcClassName = "",
  title,
  ariaLabel = title,
  onToggle,
}: HoverPeekPanelProps) {
  const [hoverPeeking, setHoverPeeking] = useState(false);
  const hoverLeaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHoverLeaveTimer = useCallback(() => {
    if (!hoverLeaveTimer.current) return;
    clearTimeout(hoverLeaveTimer.current);
    hoverLeaveTimer.current = null;
  }, []);

  const onRailMouseEnter = useCallback(() => {
    clearHoverLeaveTimer();
    setHoverPeeking(true);
  }, [clearHoverLeaveTimer]);

  const onRailMouseLeave = useCallback(() => {
    hoverLeaveTimer.current = setTimeout(() => setHoverPeeking(false), 320);
  }, []);

  useEffect(() => clearHoverLeaveTimer, [clearHoverLeaveTimer]);

  if (!collapsed) return <aside className={className}>{children}</aside>;

  return (
    <aside
      className={`${className} ${collapsedClassName} pm-hover-peek pm-hover-peek--${side}`.trim()}
      data-open={hoverPeeking ? "true" : "false"}
      onMouseEnter={onRailMouseEnter}
      onMouseLeave={onRailMouseLeave}
      onFocus={onRailMouseEnter}
      onBlur={(event) => {
        const nextFocus = event.relatedTarget;
        if (!(nextFocus instanceof Node) || !event.currentTarget.contains(nextFocus)) {
          onRailMouseLeave();
        }
      }}
    >
      <button
        type="button"
        className={`${buttonClassName} pm-hover-peek__trigger`.trim()}
        onMouseEnter={onRailMouseEnter}
        onClick={onToggle}
        title={title}
        aria-label={ariaLabel}
        aria-expanded={hoverPeeking}
      >
        <span className={`${arcClassName} pm-hover-peek__knob`.trim()} aria-hidden="true" />
      </button>
      <div className={`${className} ${peekClassName} pm-hover-peek__panel`.trim()} onMouseEnter={onRailMouseEnter} onMouseLeave={onRailMouseLeave}>
        {children}
      </div>
    </aside>
  );
}
