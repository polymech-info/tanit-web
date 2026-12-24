import type { ParamKind } from "@pm/shared/xblox/manifest";
import { resolveParamLabel } from "@pm/shared/xblox/paramLabel";
import type { WiringInputPort, WiringOutputPort } from "./types";

export function wiringRunStatusClass(status?: string): string {
  if (status === "running") return "xblox-wiring-node--running";
  if (status === "ok") return "xblox-wiring-node--ok";
  if (status === "error") return "xblox-wiring-node--error";
  if (status === "skipped") return "xblox-wiring-node--skipped";
  return "";
}

export function wiringKindClass(prefix: string, kind: string): string {
  const safe = kind.replace(/[^a-z0-9_-]/gi, "");
  return safe ? `${prefix}--${safe}` : "";
}

export function wiringInputPortLabel(port: WiringInputPort): string {
  return resolveParamLabel(port.param, port.label);
}

export function wiringOutputPortLabel(port: WiringOutputPort): string {
  return resolveParamLabel(port.slot, port.label);
}

export function wiringPortHasValue(port: WiringInputPort): boolean {
  return (port.valueState === "custom" || port.valueState === "bound") && !!port.displayValue;
}

export function PortKindBadge({ kind, classPrefix = "xblox-wiring-port__kind" }: {
  kind: ParamKind | string;
  classPrefix?: string;
}) {
  return (
    <span className={[classPrefix, wiringKindClass(classPrefix, kind)].filter(Boolean).join(" ")}>
      {kind}
    </span>
  );
}
