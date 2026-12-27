import { beforeEach, describe, expect, it, vi } from "vitest";
const { getViewer, origin, query, auditCreate, transaction, campaignsCreate, observationsCreate, aggregatesCreate, campaignFind, campaignUpdate, revalidatePath, redirect }=vi.hoisted(()=>({
 getViewer:vi.fn(),origin:vi.fn(),query:vi.fn(),auditCreate:vi.fn(),transaction:vi.fn(),campaignsCreate:vi.fn(),observationsCreate:vi.fn(),aggregatesCreate:vi.fn(),campaignFind:vi.fn(),campaignUpdate:vi.fn(),revalidatePath:vi.fn(),redirect:vi.fn((url:string)=>{throw Error("REDIRECT "+url)}),
}));
const tx={$queryRaw:query,collaborationAudit:{create:auditCreate},campaignEvent:{createManyAndReturn:campaignsCreate,findFirst:campaignFind,updateMany:campaignUpdate},aeoObservation:{createManyAndReturn:observationsCreate},aeoAggregate:{createManyAndReturn:aggregatesCreate}};
vi.mock("@/lib/db",()=>({db:{$transaction:transaction}}));
vi.mock("@/lib/collaboration/viewer",()=>({getViewer}));
vi.mock("@/lib/collaboration/request",()=>({collaboratorOriginAllowed:origin}));
vi.mock("next/navigation",()=>({redirect}));
vi.mock("next/cache",()=>({revalidatePath}));
import { editCampaign, importAeo } from "./actions";

const site={id:"allowed",userId:"owner",domain:"example.com",gscProperty:"sc-domain:example.com"};
const viewer={kind:"collaborator",user:{email:"reader@example.com"},subject:"verified-actor",grant:{email:"reader@example.com",ownerId:"owner",sites:[{id:site.id,domain:site.domain,gscProperty:site.gscProperty}]},allowedSiteIds:[site.id]};
const record={id:"event1",title:"Before",details:"Old description",url:null,occurredAt:new Date("2026-12-24T18:00:00Z"),digest:"b".repeat(64)};
const evidence={campaigns:[{occurredAt:"2026-12-26T18:00:00Z",title:"Experiment",details:"Campaign notes",url:null}]};
const state={message:"",error:false};
function form(input:unknown){const f=new FormData();f.set("evidence",JSON.stringify(input));return f;}
function editForm(overrides:Record<string,string>={}){
 const f=new FormData();for(const [key,value] of Object.entries({expectedDigest:record.digest,title:"Updated",details:"Revised text",occurredAt:record.occurredAt.toISOString(),url:"",...overrides}))f.set(key,value);return f;
}
beforeEach(()=>{
 vi.resetAllMocks();redirect.mockImplementation((url:string)=>{throw Error("REDIRECT "+url)});
 transaction.mockImplementation(fn=>fn(tx));getViewer.mockResolvedValue(viewer);origin.mockResolvedValue(true);
 query.mockResolvedValue([site]);campaignsCreate.mockResolvedValue([{id:record.id}]);observationsCreate.mockResolvedValue([]);aggregatesCreate.mockResolvedValue([]);campaignFind.mockResolvedValue(record);campaignUpdate.mockResolvedValue({count:1});
});
describe("delegated AEO import",()=>{
 it("requires a signed viewer, origin and current site grant",async()=>{
   getViewer.mockResolvedValueOnce(null);
   await expect(importAeo(site.id,state,form(evidence))).rejects.toThrow("REDIRECT /login");
   origin.mockResolvedValueOnce(false);
   expect((await importAeo(site.id,state,form(evidence))).error).toBe(true);
   expect((await importAeo("other",state,form(evidence))).error).toBe(true);
   expect(transaction).not.toHaveBeenCalled();
   query.mockResolvedValueOnce([{...site,gscProperty:"sc-domain:other.com"}]);
   expect((await importAeo(site.id,state,form(evidence))).error).toBe(true);
   expect(campaignsCreate).not.toHaveBeenCalled();
 });
 it("rejects injected site id and owner-only Business Hub status",async()=>{
   expect((await importAeo(site.id,state,form({campaigns:[{...evidence.campaigns[0],siteId:"other"}]}))).error).toBe(true);
   const hub={family:"business_hub_status",provider:"chatgpt_business_hub",captureMethod:"manual_authorized",subject:"AutoPal",scope:"US",periodStart:"2026-12-26",periodEnd:"2026-12-26",capturedAt:"2026-12-26T18:00:00Z",provenance:"Manual status",evidenceUrl:null,metrics:{claimStatus:"pending",verificationStatus:"unknown",insightsAvailability:"unknown",businessType:"online"}};
   expect((await importAeo(site.id,state,form({aggregates:[hub]}))).message).toContain("Only the owner");
   expect(transaction).not.toHaveBeenCalled();
 });
 it("attributes imported and deduplicated records to signed actor in the transaction",async()=>{
   expect((await importAeo(site.id,state,form(evidence))).error).toBe(false);
   expect(campaignsCreate).toHaveBeenCalledWith({data:[expect.objectContaining({siteId:site.id,title:"Experiment"})],skipDuplicates:true,select:{id:true}});
   expect(auditCreate).toHaveBeenCalledWith({data:{siteId:site.id,actorEmail:viewer.user.email,actorSubject:"cloudflare:"+viewer.subject,action:"aeo.import",details:{observationIds:[],campaignIds:[record.id],aggregateIds:[]}}});
 });
});
describe("campaign edits",()=>{
 it("rejects edits to another site's record, missing grants and invalid fields",async()=>{
   origin.mockResolvedValueOnce(false);
   expect((await editCampaign(site.id,record.id,state,editForm())).error).toBe(true);
   expect((await editCampaign(site.id,record.id,state,editForm({url:"javascript:alert(1)"}))).error).toBe(true);
   expect((await editCampaign(site.id,record.id,state,editForm({expectedDigest:"fake"}))).error).toBe(true);
   expect((await editCampaign("other",record.id,state,editForm())).error).toBe(true);
   campaignFind.mockResolvedValueOnce(null);
   expect((await editCampaign(site.id,"other-event",state,editForm())).error).toBe(true);
   expect(campaignFind).toHaveBeenCalledWith(expect.objectContaining({where:{id:"other-event",siteId:site.id}}));
   expect(campaignUpdate).not.toHaveBeenCalled();
   expect(auditCreate).not.toHaveBeenCalled();
 });
 it("requires exact revision and attributes the actual before/after change",async()=>{
   expect((await editCampaign(site.id,record.id,state,editForm({expectedDigest:"e".repeat(64)}))).error).toBe(true);
   expect(campaignUpdate).not.toHaveBeenCalled();
   expect((await editCampaign(site.id,record.id,state,editForm())).error).toBe(false);
   expect(campaignUpdate).toHaveBeenCalledWith({where:{id:record.id,siteId:site.id,digest:record.digest},data:expect.objectContaining({title:"Updated",details:"Revised text"})});
   expect(auditCreate).toHaveBeenCalledWith({data:expect.objectContaining({siteId:site.id,actorEmail:viewer.user.email,actorSubject:"cloudflare:"+viewer.subject,action:"campaign.edit",details:expect.objectContaining({eventId:record.id,before:expect.objectContaining({title:"Before",digest:record.digest}),after:expect.objectContaining({title:"Updated"})})})});
 });
 it("rejects concurrent update and does not falsely record the audit",async()=>{
   campaignUpdate.mockResolvedValueOnce({count:0});
   expect((await editCampaign(site.id,record.id,state,editForm())).message).toContain("changed");
   expect(auditCreate).not.toHaveBeenCalled();
 });
});
