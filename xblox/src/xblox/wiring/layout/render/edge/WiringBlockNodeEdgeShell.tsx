import type { CSSProperties, ReactNode } from "react";
import { WiringFlowOrderHandles } from "../../../WiringFlowOrderHandles";
import { WiringAcceptanceBadge } from "../../../WiringAcceptanceBadge";
import { WIRING_INDENT_STEP_PX } from "../../../blockPathDepth";
import { wiringNodeLayoutClass } from "../../variant";
import type { WiringBlockNodeRenderProps } from "../types";
import { wiringRunStatusClass } from "../../../wiringPortUi";

type WiringBlockNodeEdgeShellProps = WiringBlockNodeRenderProps & {
  nodeWidth: number;
  body: ReactNode;
  handles: ReactNode;
  tooltipPortal: ReactNode;
};

export function WiringBlockNodeEdgeShell({
  data,
  selected,
  nodeWidth,
  body,
  handles,
  tooltipPortal,
}: WiringBlockNodeEdgeShellProps) {
  const status = data.runState?.status;
  const depth = Math.max(0, data.depth ?? 0);

  return (
    <div
      className={[
        "xblox-wiring-node",
        wiringNodeLayoutClass("edge"),
        selected ? "xblox-wiring-node--selected" : "",
        data.enabled === false ? "xblox-wiring-node--disabled" : "",
        wiringRunStatusClass(status),
        depth > 0 ? "xblox-wiring-node--indented" : "",
      ].filter(Boolean).join(" ")}
      style={{
        "--xblox-wiring-depth": depth,
        "--xblox-wiring-indent-step": `${WIRING_INDENT_STEP_PX}px`,
        width: `${nodeWidth}px`,
        minWidth: `${nodeWidth}px`,
        maxWidth: `${nodeWidth}px`,
      } as CSSProperties}
      data-depth={depth}
      data-run-status={status && status !== "idle" ? status : undefined}
      data-pin-layout="edge"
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

      <div className="xblox-wiring-edge-node">
        <div className="xblox-wiring-edge-node__title">
          <span className="xblox-wiring-edge-node__label">{data.label}</span>
          {status && status !== "idle" ? (
            <WiringAcceptanceBadge status={status} error={data.runState?.error} />
          ) : null}
        </div>
        {body}
      </div>

      <WiringFlowOrderHandles />
      {handles}
      {tooltipPortal}
    </div>
  );
}
