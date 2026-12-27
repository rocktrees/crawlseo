import { db } from "@/lib/db";
import { dispatchJob } from "@/lib/jobs/dispatch";
import { GSC_SYNC_JOB } from "@/lib/jobs/handlers";
import { requestSiteJob } from "@/lib/jobs/site-jobs";
import { enqueueJob, MANUAL_PRIORITY } from "@/lib/jobs/queue";
import { getViewer } from "@/lib/collaboration/viewer";
import { collaboratorOriginAllowed } from "@/lib/collaboration/request";
import { audit, lockGrantedSite, syncScope } from "@/lib/collaboration/mutations";
import { z } from "zod";

/** The owner connection performs the existing read-only site sync. A delegated
 * request may specify only a shared site ID, never a property, token or owner. */
export async function POST(req: Request) {
  try {
    const viewer = await getViewer();
    if (!viewer) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (viewer.kind === "collaborator" && !(await collaboratorOriginAllowed())) {
      return Response.json({ error: "Invalid request origin" }, { status: 403 });
    }
    const input = z.object({siteId:z.string().min(1).max(128)}).strict().safeParse(await req.json().catch(()=>null));
    if (!input.success) return Response.json({ error: "Invalid site request" }, { status: 400 });
    const { siteId } = input.data;

    if (viewer.kind === "collaborator") {
      // Atomic authorization, rate limit, enqueue, and actor audit.
      const result = await db.$transaction(async tx => {
        const site = await lockGrantedSite(tx,viewer,siteId);
        if (!site || !site.gscProperty) return { denied: true as const };
        const latest = await tx.collaborationAudit.findFirst({
          where:{ siteId, actorSubject:`cloudflare:${viewer.subject}`, action:"gsc.sync.request" },
          orderBy:{createdAt:"desc"}, select:{createdAt:true},
        });
        if (latest && Date.now() - latest.createdAt.getTime() < 300_000) return { limited: true as const };
        const requested = await enqueueJob(tx, {
          type:GSC_SYNC_JOB,siteId,source:"manual",priority:MANUAL_PRIORITY,
          payload:{collaborator:syncScope(viewer,site)},
        });
        await audit(tx,viewer,siteId,"gsc.sync.request",{jobId:requested.job.id,created:requested.created});
        return requested;
      });
      if ("denied" in result) return Response.json({error:"Site not found"}, {status:404});
      if ("limited" in result) return Response.json({error:"A sync was requested recently. Try again in five minutes."},{status:429});
      // If the normal scheduler or owner already queued work, don't take over
      // or change its payload. The owner-defined operation remains untouched.
      dispatchJob(db,result.job);
      return Response.json({jobId:result.job.id,status:result.job.status,...(!result.created&&{alreadyActive:true})},{status:202});
    }

    const site = await db.site.findUnique({where:{id:siteId},select:{userId:true,gscProperty:true}});
    if (!site || site.userId !== viewer.user.id) return Response.json({error:"Site not found or unauthorized"},{status:404});
    if (!site.gscProperty) return Response.json({error:"Site does not have GSC property connected"},{status:400});
    const { job, created } = await requestSiteJob(db, { type: GSC_SYNC_JOB, siteId, source: "manual" });
    dispatchJob(db, job);
    return Response.json({jobId:job.id,status:job.status,...(!created&&{alreadyActive:true})},{status:202});
  } catch (error) {
    console.error("Error queueing GSC sync:", error instanceof Error ? error.name : "unknown");
    return Response.json({error:"Failed to sync GSC data"},{status:500});
  }
}
