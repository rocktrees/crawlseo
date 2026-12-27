import type { JobView } from "@/lib/jobs/site-jobs";

// Outbound notification jobs and provider diagnostic payloads are not
// collaborator reports. Only the listed report jobs may be polled.
export const SHARED_REPORT_JOB_TYPES = ["gsc-sync", "gsc-ai-sync", "crawl", "vitals", "index-status"] as const;
export function isSharedReportJob(type: string): boolean {
  return (SHARED_REPORT_JOB_TYPES as readonly string[]).includes(type);
}

export function redactReportError(error: string | null): string | null {
  return error ? "Ask the workspace owner for error details." : null;
}

// A report job may have provider-specific errors or arbitrary diagnostics.
// Only the typed Search Console counts/dates are needed by the sync status UI.
function syncResult(result: unknown) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  const record = result as Record<string, unknown>;
  const safe: Record<string, unknown> = {};
  for (const key of ["keywordsInserted", "pagesInserted", "daysWithTotals", "daysEmpty", "daysTotal", "daysImported", "daysTruncated", "daysFailed"]) {
    if (typeof record[key] === "number" && Number.isFinite(record[key])) safe[key] = record[key];
  }
  for (const key of ["startDate", "endDate"]) {
    if (typeof record[key] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record[key])) safe[key] = record[key];
  }
  if (["complete", "partial", "failed"].includes(String(record.status))) safe.status = record.status;
  return safe;
}

export function sharedJobView(view: JobView): JobView {
  return {
    ...view,
    result: view.type === "gsc-sync" ? syncResult(view.result) : null,
    lastError: redactReportError(view.lastError),
    errorCode: view.errorCode === "REAUTH_REQUIRED" ? view.errorCode : null,
    crawl: view.crawl && { ...view.crawl, error: redactReportError(view.crawl.error) },
  };
}
