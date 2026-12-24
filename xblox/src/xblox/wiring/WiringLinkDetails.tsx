import { ArrowRight } from "lucide-react";
import { describeWiringEdge, type WiringLinkDetails as WiringLinkDetailsData } from "./edgeDetails";
import type { WiringProjection } from "./types";

type WiringLinkDetailsProps = {
  projection: WiringProjection;
  selectedEdgeId: string;
};

function EndpointBadge({ kind }: { kind: string }) {
  const safe = kind.replace(/[^a-z0-9_-]/gi, "");
  return (
    <span className={`xblox-wiring-link-bar__kind xblox-wiring-link-bar__kind--${safe || "unknown"}`}>
      {kind}
    </span>
  );
}

function EndpointCard({
  endpoint,
  label,
}: {
  endpoint: WiringLinkDetailsData["source"];
  label: string;
}) {
  return (
    <div className="xblox-wiring-link-bar__card">
      <div className="xblox-wiring-link-bar__card-label">{label}</div>
      <div className="xblox-wiring-link-bar__card-node">
        <span className="xblox-wiring-link-bar__node-label">{endpoint.nodeLabel}</span>
        {endpoint.nodeKind ? (
          <span className="xblox-wiring-link-bar__node-kind">{endpoint.nodeKind}</span>
        ) : null}
      </div>
      <div className="xblox-wiring-link-bar__card-port">
        <span className="xblox-wiring-link-bar__port-label">{endpoint.portLabel}</span>
        <EndpointBadge kind={endpoint.portKind} />
      </div>
    </div>
  );
}

function formatLinkTitle(details: WiringLinkDetailsData): string {
  const source = `${details.source.nodeLabel} · ${details.source.portLabel} (${details.source.portKind})`;
  const target = `${details.target.nodeLabel} · ${details.target.portLabel} (${details.target.portKind})`;
  return `${details.edgeKindLabel}: ${source} → ${target}`;
}

export function WiringLinkDetails({ projection, selectedEdgeId }: WiringLinkDetailsProps) {
  const edge = projection.edges.find((entry) => entry.id === selectedEdgeId);
  const details = describeWiringEdge(projection, edge);
  if (!details) return null;

  return (
    <div className="xblox-wiring-link-bar__details" title={formatLinkTitle(details)}>
      <div className="xblox-wiring-link-bar__meta">
        <span className={`xblox-wiring-link-bar__edge-kind xblox-wiring-link-bar__edge-kind--${details.edgeKind}`}>
          {details.edgeKindLabel}
        </span>
        {details.typeMismatch ? (
          <span className="xblox-wiring-link-bar__mismatch" title={details.typeMismatch}>
            type mismatch
          </span>
        ) : null}
        {details.readOnly ? (
          <span className="xblox-wiring-link-bar__hint" title={details.readOnlyReason}>
            {details.edgeKind === "previous" ? "read-only · PREVIOUS" : "read-only"}
          </span>
        ) : null}
      </div>

      <div className="xblox-wiring-link-bar__route">
        <EndpointCard endpoint={details.source} label="Source" />
        <ArrowRight className="xblox-wiring-link-bar__arrow" aria-hidden="true" />
        <EndpointCard endpoint={details.target} label="Target" />
      </div>
    </div>
  );
}

export function wiringLinkDetailsForEdge(
  projection: WiringProjection,
  selectedEdgeId: string | null,
) {
  if (!selectedEdgeId) return null;
  const edge = projection.edges.find((entry) => entry.id === selectedEdgeId);
  return describeWiringEdge(projection, edge);
}
