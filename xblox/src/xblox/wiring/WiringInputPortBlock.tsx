import { AlertTriangle, ArrowRight } from "lucide-react";
import type { WiringInputPort } from "./types";
import { PortKindBadge, wiringPortHasValue } from "./wiringPortUi";

type PortTooltipHandlers = {
  onMouseEnter: (event: React.MouseEvent<HTMLElement>) => void;
  onMouseLeave: () => void;
  onClick: (event: React.MouseEvent<HTMLElement>) => void;
};

export type WiringInputPortBlockProps = {
  port: WiringInputPort;
  label: string;
  height: number;
  showTypeBadge?: boolean;
  showValueRow?: boolean;
  tooltipHandlers?: PortTooltipHandlers;
  onDoubleClick?: (event: React.MouseEvent<HTMLElement>) => void;
};

export function WiringInputPortBlock({
  port,
  label,
  height,
  showTypeBadge = true,
  showValueRow = true,
  tooltipHandlers,
  onDoubleClick,
}: WiringInputPortBlockProps) {
  const hasValue = wiringPortHasValue(port);

  return (
    <div
      className={[
        "xblox-wiring-node__port-block",
        tooltipHandlers ? "xblox-wiring-node__port-block--tooltip" : "",
        port.valueState === "unset" ? "xblox-wiring-node__port-block--unset" : "",
        hasValue ? "xblox-wiring-node__port-block--set" : "",
        port.typeMismatch ? "xblox-wiring-node__port-block--mismatch" : "",
      ].filter(Boolean).join(" ")}
      style={{ height }}
      title={port.typeMismatch}
      onDoubleClick={onDoubleClick}
      {...tooltipHandlers}
    >
      <div className="xblox-wiring-node__port-row xblox-wiring-node__port-row--in">
        <span className="xblox-wiring-port__label">{label}</span>
        {showTypeBadge ? <PortKindBadge kind={port.kind} /> : null}
        {port.typeMismatch ? (
          <span className="xblox-wiring-port__mismatch" title={port.typeMismatch} aria-label={port.typeMismatch}>
            <AlertTriangle aria-hidden="true" />
          </span>
        ) : null}
        {port.required ? <span className="xblox-wiring-port__req">req</span> : null}
        {port.usesPrevious ? <span className="xblox-wiring-port__prev">prev</span> : null}
      </div>
      {showValueRow ? (
      <div
        className={[
          "xblox-wiring-port__value",
          hasValue
            ? port.valueState === "bound"
              ? "xblox-wiring-port__value--bound"
              : "xblox-wiring-port__value--custom"
            : "xblox-wiring-port__value--empty",
        ].join(" ")}
        title={hasValue ? port.displayValue : undefined}
        aria-hidden={hasValue ? undefined : true}
      >
        {hasValue ? (
          <>
            <ArrowRight className="xblox-wiring-port__value-icon" aria-hidden="true" />
            <span className="xblox-wiring-port__value-text">{port.displayValue}</span>
          </>
        ) : null}
      </div>
      ) : null}
    </div>
  );
}
