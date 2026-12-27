import { redactReportError, SHARED_REPORT_JOB_TYPES } from "@/lib/collaboration/report-privacy";
import { getViewer, canReadSite, siteWhere } from "@/lib/collaboration/viewer";
import { db } from "@/lib/db";
import { recoverStaleJobs } from "@/lib/jobs/queue";

/**
 * The site's jobs: those queued or running, and the latest finished one of
 * each type.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ siteId: string }> }
) {
  try {
    const viewer = await getViewer();
    if (!viewer) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { siteId } = await params;
    const site = await db.site.findUnique({ where: { id: siteId, ...(viewer.kind === "collaborator" && { AND: [siteWhere(viewer)] }) }, select: { userId: true, domain: true, gscProperty: true } });
    if (!site || !canReadSite(viewer, siteId, site)) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recoverStaleJobs(db, { siteId });
    const select = {
      id: true,
      type: true,
      status: true,
      source: true,
      attempts: true,
      maxAttempts: true,
      runAt: true,
      startedAt: true,
      finishedAt: true,
      lastError: true,
      errorCode: true,
      crawlId: true,
    } as const;

    const types = viewer.kind === "owner" ? {} : { type: { in: [...SHARED_REPORT_JOB_TYPES] } };
    const [active, finished] = await Promise.all([
      db.job.findMany({
        where: { siteId, ...types, status: { in: ["QUEUED", "RUNNING"] } },
        orderBy: { createdAt: "asc" },
        select,
      }),
      db.job.findMany({
        where: { siteId, ...types, status: { in: ["SUCCEEDED", "FAILED"] } },
        orderBy: { finishedAt: "desc" },
        distinct: ["type"],
        select,
      }),
    ]);

    const redact = <T extends { lastError: string | null; errorCode: string | null }>(job: T) => ({ ...job, lastError: redactReportError(job.lastError), errorCode: job.errorCode === "REAUTH_REQUIRED" ? job.errorCode : null });
    return Response.json({ active: viewer.kind === "owner" ? active : active.map(redact), latest: viewer.kind === "owner" ? finished : finished.map(redact) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Site jobs error:", error);
    return Response.json({ error: "Failed to load jobs" }, { status: 500 });
  }
}
