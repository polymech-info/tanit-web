declare module "../../../../scripts/_session-report-lib.mjs" {
  export function buildSessionReport(
    sessionDoc: Record<string, unknown>,
    opts?: { memoryDoc?: unknown; sourceFile?: string },
  ): {
    id: string;
    title: string;
    turnCount: number;
    [key: string]: unknown;
  };
  export function renderReportHtmlBody(report: unknown, generatedAt?: string): string;
}
