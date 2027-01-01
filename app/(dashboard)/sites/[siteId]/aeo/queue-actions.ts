"use server";

import { getViewer } from "@/lib/collaboration/viewer";
import { collaboratorOriginAllowed } from "@/lib/collaboration/request";
import { audit, lockGrantedSite } from "@/lib/collaboration/mutations";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canTransition, gapEvidenceSchema, sourceGapCohorts, validEvidence, validPr, validTarget, workflowStates } from "@/lib/aeo/source-gaps";
import { toCampaign } from "@/lib/aeo/evidence";
import type { ImportState } from "./actions";

const failure = (message: string): ImportState => ({ message, error: true });
const ok = (message: string): ImportState => ({ message, error: false });

const keySchema = z.string().regex(/^[a-f0-9]{64}$/);
const urlField = z.string().trim().max(2048);

export async function trackGap(siteId: string, _state: ImportState, form: FormData): Promise<ImportState> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.kind === "collaborator" && !(await collaboratorOriginAllowed())) return failure("Invalid request origin.");
  const parsed = z.object({key:keySchema,targetUrl:urlField,expectedAt:z.iso.datetime()}).safeParse({key:form.get("key"),targetUrl:form.get("targetUrl") ?? "",expectedAt:form.get("expectedAt")});
  if (!parsed.success) return failure("Invalid opportunity or target URL.");
  try {
    const result = await db.$transaction(async tx => {
      const site = await lockGrantedSite(tx, viewer, siteId);
      if (!site) return "missing";
      const {key,targetUrl} = parsed.data;
      if (!validTarget(targetUrl,site.domain)) return "target";
      // Recompute the proposed evidence under the current site authorization;
      // no user-supplied observation IDs, baseline or status are trusted.
      const rows = await tx.aeoObservation.findMany({where:{siteId},orderBy:[{observedAt:"desc"},{id:"desc"}],take:5000});
      const gap = sourceGapCohorts(rows,site.domain).flatMap(c=>c.candidates).find(c=>c.key===key);
      if (!gap || gap.observedAt!==parsed.data.expectedAt) return "stale";
      const created = await tx.seoAction.createManyAndReturn({
        data:[{siteId,key,baseline:gap,targetUrl:targetUrl||null}],
        skipDuplicates:true,select:{id:true},
      });
      if (!created.length) return "duplicate";
      await audit(tx,viewer,siteId,"seo.action.create",{id:created[0].id,key,baseline:gap,targetUrl:targetUrl||null});
      return "saved";
    });
    if (result==="missing") return failure("Site not found.");
    if (result==="target") return failure("Enter a public HTTPS URL on this site, without a query or fragment.");
    if (result==="stale") return failure("This gap is no longer current. Refresh the report.");
    if (result==="duplicate") return ok("Already tracked. The existing action and baseline are unchanged.");
    revalidatePath(`/sites/${siteId}/aeo`);
    return ok("Action added. Baseline saved; nothing published.");
  } catch { return failure("Action could not be saved."); }
}

const updateSchema = z.object({
  version:z.coerce.number().int().positive(),
  status:z.enum(workflowStates),
  targetUrl:urlField,
  prUrl:urlField,
  evidenceUrl:urlField,
  notes:z.string().trim().max(2000),
  deployedAt:z.union([z.literal(""),z.iso.date()]),
});
export async function updateSeoAction(siteId:string,actionId:string,_state:ImportState,form:FormData):Promise<ImportState> {
  const viewer=await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.kind==="collaborator" && !(await collaboratorOriginAllowed())) return failure("Invalid request origin.");
  const input=updateSchema.safeParse(Object.fromEntries(["version","status","targetUrl","prUrl","evidenceUrl","notes","deployedAt"].map(k=>[k,form.get(k)??""])));
  if (!input.success) return failure("Enter a valid status, date, and URL.");
  const v=input.data;
  if (v.prUrl&&!validPr(v.prUrl)) return failure("Use an exact GitHub pull request URL.");
  if (v.evidenceUrl&&!validEvidence(v.evidenceUrl)) return failure("Use a public or authorized HTTPS evidence URL without query parameters or credentials.");
  if (["pr_linked","deployed","measured"].includes(v.status)&&!v.prUrl) return failure("Link the GitHub pull request first.");
  if (["deployed","measured"].includes(v.status)&&(!v.targetUrl||!v.deployedAt||!v.evidenceUrl)) return failure("Record the target page, actual deployment date, and evidence link.");
  if (v.deployedAt && v.deployedAt > new Date().toISOString().slice(0,10)) return failure("Deployment date cannot be in the future.");
  if (v.status==="measured"&&!v.notes) return failure("Record the measured result and its scope in the notes.");
  try {
    const result=await db.$transaction(async tx=>{
      const site=await lockGrantedSite(tx,viewer,siteId);
      if (!site) return "missing";
      if (!validTarget(v.targetUrl,site.domain)) return "target";
      const before=await tx.seoAction.findFirst({where:{id:actionId,siteId}});
      if (!before) return "missing";
      if (before.version!==v.version) return "conflict";
      if (!canTransition(before.status,v.status)) return "transition";
      // Keep historical deployment attribution immutable, even when noting
      // further measurements or dismissing an action.
      if (before.deployedAt && (v.deployedAt!==before.deployedAt.toISOString().slice(0,10) || v.targetUrl!==before.targetUrl || v.prUrl!==before.prUrl)) return "locked";
      const baseline=gapEvidenceSchema.safeParse(before.baseline);
      if (!baseline.success) return "missing";
      if (["deployed","measured"].includes(v.status) && v.deployedAt < baseline.data.observedAt.slice(0,10)) return "date";
      const after={
        status:v.status, targetUrl:v.targetUrl||null, prUrl:v.prUrl||null,
        evidenceUrl:v.evidenceUrl||null, notes:v.notes,
        deployedAt:before.deployedAt??(v.status==="deployed"?new Date(v.deployedAt+"T00:00:00Z"):null),
        version:{increment:1 as const},
      };
      const change=await tx.seoAction.updateMany({where:{id:actionId,siteId,version:v.version},data:after});
      if (!change.count) return "conflict";
      if (before.status!=="deployed"&&v.status==="deployed"){
        const event=toCampaign({
          title:"SEO action deployment: "+baseline.data.prompt.slice(0,160),
          details:`User-recorded deployment. Baseline ${baseline.data.engine}, ${baseline.data.observedAt}. Compare only equivalent cohorts and reporting windows. Target: ${v.targetUrl}. PR: ${v.prUrl}`.slice(0,2000),
          occurredAt:after.deployedAt!.toISOString(),url:v.evidenceUrl,
        });
        await tx.campaignEvent.createMany({data:[{siteId,...event}],skipDuplicates:true});
      }
      await audit(tx,viewer,siteId,"seo.action.update",{
        id:actionId,before:{status:before.status,targetUrl:before.targetUrl,prUrl:before.prUrl,evidenceUrl:before.evidenceUrl,notes:before.notes,deployedAt:before.deployedAt?.toISOString()??null,version:before.version},
        after:{...after,deployedAt:after.deployedAt?.toISOString()??null,version:before.version+1},
      });
      return "saved";
    });
    if(result==="missing") return failure("Action not found.");
    if(result==="target") return failure("Target must be a public HTTPS URL on this site.");
    if(result==="conflict") return failure("The action changed. Refresh and try again.");
    if(result==="transition") return failure("Complete the previous review stage first.");
    if(result==="locked") return failure("The recorded deployment target, PR and date are immutable.");
    if(result==="date") return failure("The recorded deployment cannot precede the baseline observation.");
    revalidatePath(`/sites/${siteId}/aeo`);
    return ok("Action updated and attributed. No publishing or indexing requests were sent.");
  } catch { return failure("Action could not be updated."); }
}
