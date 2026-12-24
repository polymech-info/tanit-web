import type { WiringOutputPort } from "./types";
import { PortKindBadge, wiringOutputPortLabel } from "./wiringPortUi";

type PortTooltipHandlers = {
  onMouseEnter: (event: React.MouseEvent<HTMLElement>) => void;
  onMouseLeave: () => void;
  onClick: (event: React.MouseEvent<HTMLElement>) => void;
};

export type WiringOutputPortRowProps = {
  port: WiringOutputPort;
  rowHeight: number;
  label?: string;
  showTypeBadge?: boolean;
  tooltipHandlers?: PortTooltipHandlers;
  onDoubleClick?: (event: React.MouseEvent<HTMLElement>) => void;
};

export function WiringOutputPortRow({
  port,
  rowHeight,
  label,
  showTypeBadge = true,
  tooltipHandlers,
  onDoubleClick,
}: WiringOutputPortRowProps) {
  const displayLabel = label ?? wiringOutputPortLabel(port);
  return (
    <div
      className={[
        "xblox-wiring-node__port-row",
        "xblox-wiring-node__port-row--out",
        tooltipHandlers ? "xblox-wiring-node__port-row--tooltip" : "",
      ].filter(Boolean).join(" ")}
      style={{ height: rowHeight }}
      onDoubleClick={onDoubleClick}
      {...tooltipHandlers}
    >
      {showTypeBadge ? <PortKindBadge kind={port.kind ?? "value"} /> : null}
      <span className="xblox-wiring-port__label">{displayLabel}</span>
      {port.exportName ? (
        <span className="xblox-wiring-port__export" title={`Exported as ${port.exportName}`}>
          → {port.exportName}
        </span>
      ) : null}
    </div>
  );
}
