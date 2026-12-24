import type { WiringDiagnostic } from "./types";

export function WiringDiagnosticsBanner({ diagnostics }: { diagnostics: WiringDiagnostic[] }) {
  if (!diagnostics.length) return null;

  return (
    <div className="xblox-wiring-diagnostics" role="status">
      {diagnostics.slice(0, 3).map((diag) => (
        <div
          key={`${diag.code}:${diag.path ?? ""}:${diag.param ?? ""}:${diag.message}`}
          className={`xblox-wiring-diagnostic xblox-wiring-diagnostic--${diag.severity}`}
        >
          {diag.message}
        </div>
      ))}
      {diagnostics.length > 3 ? (
        <div className="xblox-wiring-diagnostic xblox-wiring-diagnostic--info">
          {diagnostics.length - 3} more diagnostic(s)
        </div>
      ) : null}
    </div>
  );
}
