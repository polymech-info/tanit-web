import {
  getBezierPath,
  useStore,
  type ConnectionLineComponentProps,
} from "@xyflow/react";
import { resolveWiringConnectionKinds } from "./wiringConnection";
import { useWiringFlowProjection } from "./WiringFlowContext";

export function WiringConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  toPosition,
}: ConnectionLineComponentProps) {
  const projection = useWiringFlowProjection();
  const connection = useStore((state) => state.connection);
  const [path] = getBezierPath({
    sourceX: fromX,
    sourceY: fromY,
    sourcePosition: fromPosition,
    targetX: toX,
    targetY: toY,
    targetPosition: toPosition,
  });

  const { typeMismatch, rejected, rejectionMessage } = projection && connection.inProgress
    ? resolveWiringConnectionKinds(projection, connection)
    : {};

  const lineClass = rejected
    ? "xblox-wiring-connection-line--rejected"
    : typeMismatch
      ? "xblox-wiring-connection-line--mismatch"
      : "";

  return (
    <g>
      <path
        fill="none"
        strokeWidth={2}
        className={["xblox-wiring-connection-line", lineClass].filter(Boolean).join(" ")}
        d={path}
      />
      {rejectionMessage || typeMismatch ? (
        <title>{rejectionMessage ?? typeMismatch}</title>
      ) : null}
    </g>
  );
}
