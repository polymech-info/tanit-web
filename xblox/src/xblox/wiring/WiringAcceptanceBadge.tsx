import { Check, Loader2, Minus, X } from "lucide-react";
import type { BlockRunStatus } from "@/xblox/react/xblox-builder";

export type WiringAcceptanceBadgeProps = {
  status?: BlockRunStatus;
  error?: string;
};

const LABEL: Record<Exclude<BlockRunStatus, "idle">, string> = {
  running: "running",
  ok: "ok",
  error: "error",
  skipped: "skipped",
};

export function WiringAcceptanceBadge({ status, error }: WiringAcceptanceBadgeProps) {
  if (!status || status === "idle") return null;

  const label = LABEL[status];
  const title = error?.trim() ? `${label}: ${error}` : label;

  return (
    <span
      className={`xblox-wiring-acceptance xblox-wiring-acceptance--${status}`}
      title={title}
      aria-label={`Run ${label}`}
    >
      {status === "running" ? (
        <Loader2 className="xblox-wiring-acceptance__icon xblox-wiring-acceptance__icon--spin" aria-hidden="true" />
      ) : status === "ok" ? (
        <Check className="xblox-wiring-acceptance__icon" aria-hidden="true" />
      ) : status === "skipped" ? (
        <Minus className="xblox-wiring-acceptance__icon" aria-hidden="true" />
      ) : (
        <X className="xblox-wiring-acceptance__icon" aria-hidden="true" />
      )}
      <span className="xblox-wiring-acceptance__label">{label}</span>
    </span>
  );
}
