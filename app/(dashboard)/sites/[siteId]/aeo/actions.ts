"use server";
import { getViewer } from "@/lib/collaboration/viewer";
import { collaboratorOriginAllowed } from "@/lib/collaboration/request";
import { audit, lockGrantedSite } from "@/lib/collaboration/mutations";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { campaignSchema, importSchema, toObservation, toCampaign, toAggregate } from "@/lib/aeo/evidence";

export type ImportState = { message: string; error: boolean };
export async function importAeo(siteId: string, _previous: ImportState, form: FormData): Promise<ImportState> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.kind === "collaborator" && !(await collaboratorOriginAllowed())) return { message: "Invalid request origin.", error: true };
  if (viewer.kind === "owner") {
    const site = await db.site.findFirst({ where: { id: siteId, userId:viewer.user.id }, select: { id: true } });
    if (!site) return { message: "Site not found.", error: true };
  } else if (!viewer.allowedSiteIds.includes(siteId)) return { message: "Site not found.", error: true };
  const raw = form.get("evidence");
  if (typeof raw !== "string" || raw.length > 250_000) return { message: "Enter JSON up to 250,000 characters.", error: true };
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return { message: "Invalid JSON.", error: true }; }
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { message: parsed.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).slice(0,5).join("; "), error: true };
  if (viewer.kind === "collaborator" && parsed.data.aggregates.some(v=>v.family==="business_hub_status")) return {message:"Only the owner may record Business Hub connection status.",error:true};
  const observations = parsed.data.observations.map(v => ({ siteId, ...toObservation(v) }));
  const campaigns = parsed.data.campaigns.map(v => ({ siteId, ...toCampaign(v) }));
  const aggregates = parsed.data.aggregates.map(v=>({siteId,...toAggregate(v)}));
  try {
    const result = viewer.kind === "collaborator" ? await db.$transaction(async tx => {
      if (!(await lockGrantedSite(tx,viewer,siteId))) return null;
      const [o,c,a] = await Promise.all([
        tx.aeoObservation.createManyAndReturn({data:observations,skipDuplicates:true,select:{id:true}}),
        tx.campaignEvent.createManyAndReturn({data:campaigns,skipDuplicates:true,select:{id:true}}),
        tx.aeoAggregate.createManyAndReturn({data:aggregates,skipDuplicates:true,select:{id:true}}),
      ]);
      await audit(tx,viewer,siteId,"aeo.import",{observationIds:o.map(v=>v.id),campaignIds:c.map(v=>v.id),aggregateIds:a.map(v=>v.id)});
      return [{count:o.length},{count:c.length},{count:a.length}];
    }) : await db.$transaction([
      db.aeoObservation.createMany({ data: observations, skipDuplicates: true }),
      db.campaignEvent.createMany({ data: campaigns, skipDuplicates: true }),
      db.aeoAggregate.createMany({data:aggregates,skipDuplicates:true})
    ]);
    if (!result) return {message:"Site not found.",error:true};
    const [o,c,a] = result;
    revalidatePath(`/sites/${siteId}/aeo`);
    return { message: `Imported ${o.count} observations and ${c.count} campaign events. ${a.count} aggregate reports imported. Duplicate samples or exact reports were skipped.`, error: false };
  } catch { return { message: "Import failed. No records were saved.", error: true }; }
}

/** Edits one existing campaign with actor, exact before/after data and a
 * version check. No moving to another site or changing the record ID. */
export async function editCampaign(siteId:string,eventId:string,_previous:ImportState,form:FormData):Promise<ImportState> {
  const viewer=await getViewer();
  if(!viewer) redirect("/login");
  if(viewer.kind==="collaborator"&&!(await collaboratorOriginAllowed())) return {message:"Invalid request origin.",error:true};
  const expected=form.get("expectedDigest");
  if(typeof expected!=="string"||!/^([a-f0-9]{64})$/.test(expected)) return {message:"Invalid campaign version.",error:true};
  const parsed=campaignSchema.safeParse({title:form.get("title"),details:form.get("details"),occurredAt:form.get("occurredAt"),url:form.get("url")||null});
  if(!parsed.success) return {message:"Enter a valid title, description, date and optional HTTP(S) evidence URL.",error:true};
  try{
    const result=await db.$transaction(async tx=>{
      if(!(await lockGrantedSite(tx,viewer,siteId))) return "missing";
      const before=await tx.campaignEvent.findFirst({where:{id:eventId,siteId},select:{id:true,digest:true,title:true,details:true,url:true,occurredAt:true}});
      if(!before) return "missing";
      if(before.digest!==expected) return "conflict";
      const after=toCampaign(parsed.data);
      const change=await tx.campaignEvent.updateMany({where:{id:eventId,siteId,digest:expected},data:after});
      if(!change.count) return "conflict";
      await audit(tx,viewer,siteId,"campaign.edit",{eventId,before:{...before,occurredAt:before.occurredAt.toISOString()},after:{...after,occurredAt:after.occurredAt.toISOString()}});
      return "saved";
    });
    if(result==="missing") return {message:"Campaign not found.",error:true};
    if(result==="conflict") return {message:"The campaign changed. Refresh and try again.",error:true};
    revalidatePath(`/sites/${siteId}/aeo`);
    return {message:"Campaign updated. Revision recorded.",error:false};
  }catch{return {message:"Edit failed. No changes were saved.",error:true};}
}
