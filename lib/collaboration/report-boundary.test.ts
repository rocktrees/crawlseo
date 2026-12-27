import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CollaboratorViewer } from "./viewer";
import type { JobView } from "@/lib/jobs/site-jobs";

const { getViewer, auth, db, exportKeywordsCsv, exportPagesCsv, jobView, recoverStaleJobs, recoverStaleCrawls }=vi.hoisted(()=>({
 getViewer:vi.fn(),auth:vi.fn(),
 db:{site:{findUnique:vi.fn(),findMany:vi.fn(),update:vi.fn(),delete:vi.fn()},job:{findUnique:vi.fn(),findMany:vi.fn()},crawl:{findUnique:vi.fn()}},
 exportKeywordsCsv:vi.fn(),exportPagesCsv:vi.fn(),jobView:vi.fn(),recoverStaleJobs:vi.fn(),recoverStaleCrawls:vi.fn(),
}));
vi.mock("./viewer",async(importOriginal)=>({...await importOriginal<typeof import("./viewer")>(),getViewer}));
vi.mock("@/lib/auth",()=>({auth}));
vi.mock("@/lib/db",()=>({db}));
vi.mock("@/lib/seo-opportunities",()=>({exportKeywordsCsv,exportPagesCsv}));
vi.mock("@/lib/jobs/site-jobs",()=>({jobView}));
vi.mock("@/lib/jobs/queue",()=>({recoverStaleJobs}));
vi.mock("@/lib/crawler/lifecycle",()=>({recoverStaleCrawls}));
vi.mock("@/lib/crawler/engine",()=>({assertPublicDomain:vi.fn()}));
vi.mock("@/lib/site-policy",()=>({canUpdateSite:vi.fn(),siteDeleted:vi.fn()}));
import { GET as exportRoute } from "@/app/api/sites/[siteId]/export/route";
import { GET as getSite, PUT as updateSite, DELETE as deleteSite } from "@/app/api/sites/[siteId]/route";
import { GET as getJob } from "@/app/api/jobs/[jobId]/route";
import { GET as getSiteJobs } from "@/app/api/sites/[siteId]/jobs/route";
import { GET as getCrawl } from "@/app/api/sites/[siteId]/crawl/[crawlId]/status/route";

const site={id:"allowed",userId:"owner",domain:"example.com",gscProperty:"sc-domain:example.com"};
const grant={email:"reader@example.com",ownerId:site.userId,sites:[{id:site.id,domain:site.domain,gscProperty:site.gscProperty}]};
const viewer:CollaboratorViewer={kind:"collaborator",user:{email:grant.email},subject:"verified-sub",grant,allowedSiteIds:[site.id]};
const scope={userId:site.userId,OR:grant.sites};
const req=new Request("https://seo.example.com/api/report");
const siteArgs=(siteId=site.id)=>({params:Promise.resolve({siteId})});
const jobArgs=(jobId="job")=>({params:Promise.resolve({jobId})});
const crawlArgs=(siteId=site.id,crawlId="crawl")=>({params:Promise.resolve({siteId,crawlId})});
const view:JobView={
 id:"job",type:"gsc-sync",status:"FAILED",attempts:1,maxAttempts:3,runAt:"2026-12-26T00:00:00Z",startedAt:null,finishedAt:null,lastError:"secret-owner-diagnostic",errorCode:"provider secret",result:{keywordsInserted:3,status:"partial",failureReason:"secret-owner-diagnostic",token:"secret-owner-token",pagesInserted:"secret-owner-token"},crawl:null,stalled:false,waiting:false,nextAttemptAt:null,
};
beforeEach(()=>{
 vi.resetAllMocks();getViewer.mockResolvedValue(viewer);auth.mockResolvedValue(null);
 db.site.findUnique.mockResolvedValue(site);db.job.findUnique.mockResolvedValue({type:"gsc-sync",site});db.job.findMany.mockResolvedValue([]);
 jobView.mockResolvedValue({siteId:site.id,view});exportKeywordsCsv.mockResolvedValue("keyword,clicks");
 db.crawl.findUnique.mockResolvedValue({id:"crawl",siteId:site.id,status:"FAILED",error:"secret-owner-diagnostic"});
});
describe("direct shared report API boundary",()=>{
 it("requires authentication before reading all report routes",async()=>{
   getViewer.mockResolvedValue(null);
   for(const res of [await exportRoute(req,siteArgs()),await getSite(req,siteArgs()),await getSiteJobs(req,siteArgs()),await getJob(req,jobArgs()),await getCrawl(req,crawlArgs())]) expect(res.status).toBe(401);
   expect(db.site.findUnique).not.toHaveBeenCalled();
   expect(db.job.findUnique).not.toHaveBeenCalled();
 });
 it("validates both site grants and current owner/property on export/details/job-list",async()=>{
   for(const changed of [{...site,userId:"other"},{...site,domain:"other.com"},{...site,gscProperty:"sc-domain:other.com"}]){
     db.site.findUnique.mockResolvedValue(changed);
     for(const res of [await exportRoute(req,siteArgs()),await getSite(req,siteArgs()),await getSiteJobs(req,siteArgs())]) expect(res.status).toBe(404);
   }
   db.site.findUnique.mockResolvedValue(site);
   for(const res of [await exportRoute(req,siteArgs("other")),await getSite(req,siteArgs("other")),await getSiteJobs(req,siteArgs("other"))]) expect(res.status).toBe(404);
   expect(exportKeywordsCsv).not.toHaveBeenCalled();
   expect(db.job.findMany).not.toHaveBeenCalled();
   expect(db.site.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{id:"other",AND:[scope]}}));
 });
 it("allows a valid site export and doesn't disclose owner identity in site details",async()=>{
   const res=await exportRoute(req,siteArgs());
   expect(res.status).toBe(200);
   expect(res.headers.get("cache-control")).toBe("private, no-store");
   expect(await res.text()).toBe("keyword,clicks");
   expect(exportKeywordsCsv).toHaveBeenCalledWith(site.id,expect.any(Number));
   const details=await getSite(req,siteArgs());
   expect(details.status).toBe(200);
   expect(await details.json()).not.toHaveProperty("userId");
   expect(db.site.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{id:site.id,AND:[scope]}}));
 });
 it("does not enable site mutation or deletion while collaborator can read it",async()=>{
   expect((await updateSite(new Request(req.url,{method:"PUT",body:"{}"}),siteArgs())).status).toBe(401);
   expect((await deleteSite(new Request(req.url,{method:"DELETE"}),siteArgs())).status).toBe(401);
   expect(db.site.update).not.toHaveBeenCalled();
   expect(db.site.delete).not.toHaveBeenCalled();
 });
 it("scopes individual job reads and blocks notification jobs",async()=>{
   for(const found of [{type:"alert-webhook",site},{type:"gsc-sync",site:{...site,id:"other"}},{type:"gsc-sync",site:{...site,gscProperty:"sc-domain:other.com"}}]){
     db.job.findUnique.mockResolvedValueOnce(found);
     expect((await getJob(req,jobArgs())).status).toBe(404);
   }
   expect(jobView).not.toHaveBeenCalled();
   expect(db.job.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{id:"job",site:scope}}));
 });
 it("returns only safe sync metrics and redacts provider diagnostics",async()=>{
   const result=await getJob(req,jobArgs());
   expect(result.status).toBe(200);
   expect(await result.json()).toMatchObject({result:{keywordsInserted:3,status:"partial"},lastError:"Ask the workspace owner for error details.",errorCode:null});
   const result2=await getJob(req,jobArgs());
   expect(await result2.text()).not.toContain("secret-owner");
   jobView.mockResolvedValueOnce({siteId:"other",view});
   expect((await getJob(req,jobArgs())).status).toBe(404);
 });
 it("filters site job lists to report jobs and redacts errors",async()=>{
   db.job.findMany.mockResolvedValue([view]);
   const res=await getSiteJobs(req,siteArgs());
   expect(res.status).toBe(200);
   expect(db.job.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({siteId:site.id,type:{in:["gsc-sync","gsc-ai-sync","crawl","vitals","index-status"]}})}));
   const body=await res.json();
   expect(body.active[0]).toMatchObject({lastError:"Ask the workspace owner for error details.",errorCode:null});
 });
 it("rejects mismatching crawl id and redacts valid crawl diagnostics",async()=>{
   db.crawl.findUnique.mockResolvedValueOnce({id:"other-crawl",siteId:"other"});
   expect((await getCrawl(req,crawlArgs())).status).toBe(404);
   const res=await getCrawl(req,crawlArgs());
   expect(res.status).toBe(200);
   expect(await res.json()).toMatchObject({error:"Ask the workspace owner for error details."});
 });
});
