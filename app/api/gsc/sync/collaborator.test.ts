import { beforeEach, describe, expect, it, vi } from "vitest";

const { getViewer, origin, siteQuery, latest, auditCreate, enqueueJob, dispatchJob, requestSiteJob, transaction }=vi.hoisted(()=>({
 getViewer:vi.fn(),origin:vi.fn(),siteQuery:vi.fn(),latest:vi.fn(),auditCreate:vi.fn(),enqueueJob:vi.fn(),dispatchJob:vi.fn(),requestSiteJob:vi.fn(),transaction:vi.fn(),
}));
const tx={$queryRaw:siteQuery,collaborationAudit:{findFirst:latest,create:auditCreate}};
const db=vi.hoisted(()=>({$transaction:transaction}));
vi.mock("@/lib/db",()=>({db}));
vi.mock("@/lib/collaboration/viewer",()=>({getViewer}));
vi.mock("@/lib/collaboration/request",()=>({collaboratorOriginAllowed:origin}));
vi.mock("@/lib/jobs/handlers",()=>({GSC_SYNC_JOB:"gsc-sync"}));
vi.mock("@/lib/jobs/queue",()=>({enqueueJob,MANUAL_PRIORITY:100}));
vi.mock("@/lib/jobs/site-jobs",()=>({requestSiteJob}));
vi.mock("@/lib/jobs/dispatch",()=>({dispatchJob}));
import { POST } from "./route";

const site={id:"allowed",userId:"owner",domain:"example.com",gscProperty:"sc-domain:example.com"};
const viewer={kind:"collaborator",user:{email:"reader@example.com"},subject:"verified-actor",grant:{email:"reader@example.com",ownerId:"owner",sites:[{id:site.id,domain:site.domain,gscProperty:site.gscProperty}]},allowedSiteIds:[site.id]};
const job={id:"job1",status:"QUEUED"};
const request=(payload:unknown={siteId:site.id})=>new Request("https://seo.example.com/api/gsc/sync",{method:"POST",body:JSON.stringify(payload),headers:{"cf-access-authenticated-user-email":"owner@example.com"}});
beforeEach(()=>{
 vi.resetAllMocks();
 transaction.mockImplementation(fn=>fn(tx));
 getViewer.mockResolvedValue(viewer);origin.mockResolvedValue(true);
 siteQuery.mockResolvedValue([site]);latest.mockResolvedValue(null);
 enqueueJob.mockResolvedValue({job,created:true});
});
describe("delegated GSC sync",()=>{
 it("does not trust unsigned owner identity",async()=>{
   getViewer.mockResolvedValue(null);
   expect((await POST(request())).status).toBe(401);
   expect(transaction).not.toHaveBeenCalled();
 });
 it("requires origin and accepts only a literal site id body",async()=>{
   origin.mockResolvedValueOnce(false);
   expect((await POST(request())).status).toBe(403);
   for(const invalid of [{siteId:""},{siteId:site.id,userId:"other"},{siteId:site.id,gscProperty:"sc-domain:other.com"},{siteId:site.id,token:"fake"},{siteId:site.id,ownerId:"other"},null]) expect((await POST(request(invalid))).status).toBe(400);
   expect(transaction).not.toHaveBeenCalled();
 });
 it("does not permit an unshared or altered site",async()=>{
   for(const changed of [{...site,id:"other"},{...site,userId:"other"},{...site,domain:"other.com"},{...site,gscProperty:"sc-domain:other.com"}]){
     siteQuery.mockResolvedValueOnce([changed]);
     expect((await POST(request({siteId:changed.id}))).status).toBe(404);
   }
   expect(enqueueJob).not.toHaveBeenCalled();
   expect(auditCreate).not.toHaveBeenCalled();
 });
 it("enqueues only scoped existing property and audits in the same transaction",async()=>{
   const res=await POST(request());
   expect(res.status).toBe(202);
   expect(await res.json()).toEqual({jobId:job.id,status:"QUEUED"});
   expect(enqueueJob).toHaveBeenCalledWith(tx,{siteId:site.id,type:"gsc-sync",source:"manual",priority:100,payload:{collaborator:{email:viewer.user.email,subject:viewer.subject,ownerId:site.userId,siteId:site.id,domain:site.domain,gscProperty:site.gscProperty}}});
   expect(auditCreate).toHaveBeenCalledWith({data:{siteId:site.id,actorEmail:viewer.user.email,actorSubject:"cloudflare:"+viewer.subject,action:"gsc.sync.request",details:{jobId:job.id,created:true}}});
   expect(dispatchJob).toHaveBeenCalledWith(db,job);
   expect(requestSiteJob).not.toHaveBeenCalled();
 });
 it("rate limits repeat requests and does not enqueue or dispatch",async()=>{
   latest.mockResolvedValue({createdAt:new Date()});
   expect((await POST(request())).status).toBe(429);
   expect(enqueueJob).not.toHaveBeenCalled();
   expect(dispatchJob).not.toHaveBeenCalled();
 });
 it("does not dispatch a job if attribution fails",async()=>{
   auditCreate.mockRejectedValue(Error("audit failed"));
   const logger=vi.spyOn(console,"error").mockImplementation(()=>{});
   try {
     expect((await POST(request())).status).toBe(500);
     expect(dispatchJob).not.toHaveBeenCalled();
   } finally{logger.mockRestore();}
 });
});
