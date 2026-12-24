/**
 * Viewer surface lifecycle — web → host handshake.
 *
 * Mirrors `viewer_web_contract.hpp` § View surface lifecycle and
 * `CViewerWebPanel::handle_vw_view_surface`.
 *
 * Phases (strict order within a navigation generation):
 *   view-ready              — shell bridge up (`pmViewer` installed, ViewerApp mounted)
 *   view-navigating         — active surface loading a new path/kind
 *   view-ready-navigated    — surface content ready; locate applied or none pending
 *   view-failed             — shell cannot honour the host request (kind mismatch, load/parse error)
 */

export const VIEW_SURFACE_PHASES = [
  "view-ready",
  "view-navigating",
  "view-ready-navigated",
  "view-failed",
] as const;

export type ViewSurfacePhase = (typeof VIEW_SURFACE_PHASES)[number];

/** Web → host: `{ t: "vw_view_surface", … }` */
export type ViewSurfaceMessage = {
  t: "vw_view_surface";
  phase: ViewSurfacePhase;
  /** Host request epoch echoed from the latest accepted viewer status. */
  requestEpoch?: number;
  /** Web document epoch echoed from the latest accepted viewer status. */
  documentEpoch?: number;
  /** Monotonic within the current request/document epoch; increments on each view-navigating. */
  generation?: number;
  /** Absolute or workspace path of the active selection (when navigating / navigated). */
  path?: string;
  /** Effective viewer kind rendering the surface (`text`, `editor`, `markdown`, …). */
  kind?: string;
  /** Present on view-ready-navigated when a locate request was consumed. */
  locateRequestId?: string;
  /** Machine-readable failure reason (`kind_mismatch`, `load_error`, `parse_error`, …). */
  reason?: string;
  /** Human-readable detail for logs / optional UI. */
  detail?: string;
};

export function isViewSurfacePhase(value: unknown): value is ViewSurfacePhase {
  return typeof value === "string" && (VIEW_SURFACE_PHASES as readonly string[]).includes(value);
}

export function viewSurfaceMessageKey(
  message: Pick<
    ViewSurfaceMessage,
    | "phase"
    | "requestEpoch"
    | "documentEpoch"
    | "generation"
    | "path"
    | "kind"
    | "locateRequestId"
    | "reason"
    | "detail"
  >,
): string {
  return [
    message.phase,
    String(message.requestEpoch ?? ""),
    String(message.documentEpoch ?? ""),
    String(message.generation ?? 0),
    message.path ?? "",
    message.kind ?? "",
    message.locateRequestId ?? "",
    message.reason ?? "",
    message.detail ?? "",
  ].join("\n");
}
