import type { WiringEdgePortLabelSegment } from "./wiringEdgePorts";
import { wiringKindClass } from "../../../wiringPortUi";

export type WiringEdgePinLabelProps = {
  segments: WiringEdgePortLabelSegment[];
  side: "in" | "out";
  muted?: boolean;
  /** Align name/type/value with grouped columns that show a header above. */
  groupHeaderSpacer?: boolean;
};

export function WiringEdgePinLabel({
  segments,
  side,
  muted = false,
  groupHeaderSpacer = false,
}: WiringEdgePinLabelProps) {
  return (
    <span className={`xblox-wiring-edge-pin-stack xblox-wiring-edge-pin-stack--${side}`}>
      {groupHeaderSpacer ? (
        <span className="xblox-wiring-edge-pin-line xblox-wiring-edge-pin-line--group-spacer" aria-hidden="true" />
      ) : null}
      {segments.map((segment) => (
        <span
          key={segment.kind}
          className={[
            "xblox-wiring-edge-pin-line",
            `xblox-wiring-edge-pin-line--${segment.kind}`,
            segment.kind === "type" && segment.kindToken
              ? wiringKindClass("xblox-wiring-edge-pin-line--kind", segment.kindToken)
              : "",
            muted && segment.kind !== "name" ? "xblox-wiring-edge-pin-line--muted" : "",
            muted && segment.kind === "name" ? "xblox-wiring-edge-pin-line--name-muted" : "",
          ].filter(Boolean).join(" ")}
          title={segment.text}
        >
          {segment.text}
        </span>
      ))}
    </span>
  );
}
