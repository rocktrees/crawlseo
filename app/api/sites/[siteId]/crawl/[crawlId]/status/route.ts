import { redactReportError } from "@/lib/collaboration/report-privacy";
import { getViewer, canReadSite, siteWhere } from "@/lib/collaboration/viewer";
import { db } from "@/lib/db";
import { recoverStaleCrawls } from "@/lib/crawler/lifecycle";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ siteId: string; crawlId: string }> }
) {
  try {
    const viewer = await getViewer();
    if (!viewer) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { siteId, crawlId } = await params;

    const site = await db.site.findUnique({
      where: { id: siteId, ...(viewer.kind === "collaborator" && { AND: [siteWhere(viewer)] }) },
      select: { userId: true, domain: true, gscProperty: true },
    });
    if (!site || !canReadSite(viewer, siteId, site)) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    // A crawl whose process died reads as FAILED, so the banner stops (#57).
    await recoverStaleCrawls(db, { siteId, crawlId });

    const crawl = await db.crawl.findUnique({
      where: { id: crawlId },
      select: {
        id: true,
        siteId: true,
        status: true,
        pagesFound: true,
        issuesFound: true,
        healthScore: true,
        startedAt: true,
        finishedAt: true,
        error: true,
      },
    });

    if (!crawl || crawl.siteId !== siteId) {
      return Response.json({ error: "Crawl not found" }, { status: 404 });
    }

    return Response.json({
      id: crawl.id,
      status: crawl.status,
      pagesFound: crawl.pagesFound,
      issuesFound: crawl.issuesFound,
      healthScore: crawl.healthScore,
      startedAt: crawl.startedAt,
      finishedAt: crawl.finishedAt,
      error: viewer.kind === "owner" ? crawl.error : redactReportError(crawl.error),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Crawl status error:", error);
    return Response.json(
      { error: "Failed to load crawl status" },
      { status: 500 }
    );
  }
}
