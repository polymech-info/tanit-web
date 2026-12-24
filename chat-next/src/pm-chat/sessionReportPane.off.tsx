/** Stub when `VITE_HAS_SESSION_REPORT` is off — keeps the session-report lib out of the bundle. */
export const SESSION_REPORT_ENABLED = false;

export function SessionReportPane(_props: { sessionId: string }) {
  return null;
}
