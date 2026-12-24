import { useCallback, type MouseEvent, type ReactNode } from "react";
import { WiringAcceptanceBadge } from "../../WiringAcceptanceBadge";
import { wiringNodeLayoutClass, type WiringPinLayoutVariant } from "../variant";
import { wiringBlockNodeStyleVars, WIRING_INDENT_STEP_PX } from "./shared";
import type { WiringBlockNodeRenderProps } from "./types";
import { wiringRunStatusClass } from "../../wiringPortUi";
import { WiringFlowOrderHandles } from "../../WiringFlowOrderHandles";
import { useWiringBridge } from "../../WiringBridge";

type WiringBlockNodeShellProps = WiringBlockNodeRenderProps & {
  pinLayout: WiringPinLayoutVariant;
  body: ReactNode;
  handles: ReactNode;
  tooltipPortal: ReactNode;
};

export function WiringBlockNodeShell({
  id,
  data,
  selected,
  pinLayout,
  body,
  handles,
  tooltipPortal,
}: WiringBlockNodeShellProps) {
  const bridge = useWiringBridge();
  const status = data.runState?.status;
  const depth = Math.max(0, data.depth ?? 0);

  const onContextMenu = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (!bridge?.openContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    bridge.openContextMenu(id, event.clientX, event.clientY);
  }, [bridge, id]);

  return (
    <div
      className={[
        "xblox-wiring-node",
        wiringNodeLayoutClass(pinLayout),
        selected ? "xblox-wiring-node--selected" : "",
        data.enabled === false ? "xblox-wiring-node--disabled" : "",
        wiringRunStatusClass(status),
        depth > 0 ? "xblox-wiring-node--indented" : "",
      ].filter(Boolean).join(" ")}
      style={wiringBlockNodeStyleVars(data)}
      data-depth={depth}
      data-run-status={status && status !== "idle" ? status : undefined}
      data-pin-layout={pinLayout}
      onContextMenu={onContextMenu}
    >
      {depth > 0 ? (
        <div className="xblox-wiring-node__indent-gutter" aria-hidden="true">
          {Array.from({ length: depth }, (_, level) => (
            <span
              key={level}
              className={[
                "xblox-wiring-node__indent-guide",
                level === depth - 1 ? "xblox-wiring-node__indent-guide--branch" : "",
              ].filter(Boolean).join(" ")}
              style={{ left: `${(level + 0.5) * WIRING_INDENT_STEP_PX}px` }}
            />
          ))}
        </div>
      ) : null}
      <header className="xblox-wiring-node__header">
        <span className="xblox-wiring-node__label">{data.label}</span>
        <div className="xblox-wiring-node__header-meta">
          <WiringAcceptanceBadge status={status} error={data.runState?.error} />
          <span className="xblox-wiring-node__kind">{data.kind}</span>
        </div>
      </header>

      {body}
      {handles}
      <WiringFlowOrderHandles />
      {tooltipPortal}
    </div>
  );
}
