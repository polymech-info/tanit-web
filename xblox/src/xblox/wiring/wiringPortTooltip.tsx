import type { WiringInputPort, WiringOutputPort, WiringParamValueState } from "./types";
import {
  PortKindBadge,
  wiringInputPortLabel,
  wiringOutputPortLabel,
  wiringPortHasValue,
} from "./wiringPortUi";

export type WiringPortTooltipModel = {
  title: string;
  subtitle?: string;
  kind?: string;
  flags: string[];
  value?: string;
  valueState?: WiringParamValueState;
  description?: string;
  typeMismatch?: string;
  exportName?: string;
  connections?: string[];
};

export function wiringInputPortTooltipModel(
  port: WiringInputPort,
  groupLabel?: string,
  connections?: string[],
): WiringPortTooltipModel {
  const title = groupLabel
    ? `${groupLabel} / ${wiringInputPortLabel(port)}`
    : wiringInputPortLabel(port);
  const flags: string[] = [];
  if (port.required) flags.push("required");
  if (port.usesPrevious) flags.push("previous");

  return {
    title,
    subtitle: port.param,
    kind: port.kind,
    flags,
    value: wiringPortHasValue(port) ? port.displayValue : undefined,
    valueState: port.valueState,
    description: port.tooltip,
    typeMismatch: port.typeMismatch,
    connections,
  };
}

export function wiringOutputPortTooltipModel(
  port: WiringOutputPort,
  connections?: string[],
): WiringPortTooltipModel {
  const flags: string[] = [];
  if (port.primary) flags.push("primary");
  if (port.conditional) flags.push("conditional");
  if (port.dynamic) flags.push("dynamic type");
  if (port.writesPrevious) flags.push("writes PREVIOUS");

  const descriptionParts: string[] = [];
  if (port.kind) descriptionParts.push(`Provides ${port.kind} values.`);
  if (port.supportedKinds?.length) {
    descriptionParts.push(`Supported output kinds: ${port.supportedKinds.join(", ")}.`);
  }

  return {
    title: wiringOutputPortLabel(port),
    subtitle: port.slot,
    kind: port.kind ?? "value",
    flags,
    exportName: port.exportName,
    description: descriptionParts.length ? descriptionParts.join(" ") : undefined,
    connections,
  };
}

export function WiringPortTooltipContent({ model }: { model: WiringPortTooltipModel }) {
  return (
    <div className="xblox-wiring-port-tooltip">
      <div className="xblox-wiring-port-tooltip__head">
        <div className="xblox-wiring-port-tooltip__titles">
          <div className="xblox-wiring-port-tooltip__title">{model.title}</div>
          {model.subtitle ? (
            <div className="xblox-wiring-port-tooltip__subtitle">{model.subtitle}</div>
          ) : null}
        </div>
        {model.kind ? <PortKindBadge kind={model.kind} classPrefix="xblox-wiring-port-tooltip__kind" /> : null}
      </div>

      {model.flags.length ? (
        <div className="xblox-wiring-port-tooltip__flags">
          {model.flags.map((flag) => (
            <span key={flag} className={`xblox-wiring-port-tooltip__flag xblox-wiring-port-tooltip__flag--${flag}`}>
              {flag}
            </span>
          ))}
        </div>
      ) : null}

      {model.value ? (
        <div className={[
          "xblox-wiring-port-tooltip__value",
          model.valueState === "bound" ? "xblox-wiring-port-tooltip__value--bound" : "",
          model.valueState === "custom" ? "xblox-wiring-port-tooltip__value--custom" : "",
        ].filter(Boolean).join(" ")}>
          <span className="xblox-wiring-port-tooltip__value-label">Value</span>
          <code className="xblox-wiring-port-tooltip__value-text">{model.value}</code>
        </div>
      ) : null}

      {model.exportName ? (
        <div className="xblox-wiring-port-tooltip__export">
          Exported as <code>{model.exportName}</code>
        </div>
      ) : null}

      {model.connections?.length ? (
        <div className="xblox-wiring-port-tooltip__connections">
          <span className="xblox-wiring-port-tooltip__connections-label">Wiring</span>
          <ul className="xblox-wiring-port-tooltip__connections-list">
            {model.connections.map((line) => (
              <li key={line}><code>{line}</code></li>
            ))}
          </ul>
        </div>
      ) : null}

      {model.typeMismatch ? (
        <div className="xblox-wiring-port-tooltip__mismatch">{model.typeMismatch}</div>
      ) : null}

      {model.description ? (
        <div className="xblox-wiring-port-tooltip__description">{model.description}</div>
      ) : null}
    </div>
  );
}
