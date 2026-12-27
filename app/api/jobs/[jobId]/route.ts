import { getViewer, canReadSite, siteWhere } from "@/lib/collaboration/viewer";
import { isSharedReportJob, sharedJobView } from "@/lib/collaboration/report-privacy";
import { db } from "@/lib/db";
import { recoverStaleJobs } from "@/lib/jobs/queue";
import { jobView } from "@/lib/jobs/site-jobs";

/** The state of one job, scoped to its site. Collaborators see report jobs only. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    const viewer = await getViewer();
    if (!viewer) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobId } = await params;
    const job = await db.job.findUnique({
      where: { id: jobId, ...(viewer.kind === "collaborator" && { site: siteWhere(viewer) }) },
      select: { type: true, site: { select: { id: true, userId: true, domain: true, gscProperty: true } } },
    });
    // Same answer for a job that does not exist and one of another user's sites.
    if (!job || !canReadSite(viewer, job.site.id, job.site) || (viewer.kind === "collaborator" && !isSharedReportJob(job.type))) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    // A job whose process died reads as queued again or failed, not running (#57).
    await recoverStaleJobs(db, { siteId: job.site.id });
    const found = await jobView(db, jobId);
    if (!found || found.siteId !== job.site.id) return Response.json({ error: "Not found" }, { status: 404 });
    return Response.json(viewer.kind === "owner" ? found.view : sharedJobView(found.view), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Job status error:", error);
    return Response.json({ error: "Failed to load the job" }, { status: 500 });
  }
}
