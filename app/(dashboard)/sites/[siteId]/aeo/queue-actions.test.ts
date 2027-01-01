import { beforeEach, describe, expect, it, vi } from "vitest";
import { sourceGapCohorts } from "@/lib/aeo/source-gaps";
import type { Observation } from "@/lib/aeo/metrics";
const f=vi.hoisted(()=>({viewer:vi.fn(),origin:vi.fn(),tx:vi.fn(),query:vi.fn(),audit:vi.fn(),rows:vi.fn(),create:vi.fn(),find:vi.fn(),update:vi.fn(),campaign:vi.fn(),revalidate:vi.fn()}));
vi.mock("@/lib/db",()=>({db:{$transaction:f.tx}}));
vi.mock("@/lib/collaboration/viewer",()=>({getViewer:f.viewer}));
vi.mock("@/lib/collaboration/request",()=>({collaboratorOriginAllowed:f.origin}));
vi.mock("next/navigation",()=>({redirect:(url:string)=>{throw Error("REDIRECT "+url)}}));
vi.mock("next/cache",()=>({revalidatePath:f.revalidate}));
import { trackGap, updateSeoAction } from "./queue-actions";

const site={id:"site-a",userId:"owner",domain:"mine.example",gscProperty:"sc-domain:mine.example"};
const collaborator={kind:"collaborator",user:{email:"member@example.test"},subject:"verified",grant:{ownerId:"owner",sites:[{id:site.id,domain:site.domain,gscProperty:site.gscProperty}]},allowedSiteIds:[site.id]};
const observation:Observation={observedAt:new Date("2026-12-28"),surface:"workspace_web_search",engine:"Search",market:"US",prompt:"A buyer query",mentioned:null,urlsKnown:true,urls:["https://other.example"],fanoutsKnown:false,fanouts:[]};
const gap=sourceGapCohorts([observation],site.domain)[0].candidates[0];
const record={id:"action-a",siteId:site.id,baseline:gap,status:"planned",targetUrl:null,prUrl:null,evidenceUrl:null,notes:"",deployedAt:null,version:1};
const state={message:"",error:false};
const form=(fields:Record<string,string>)=>{const data=new FormData();for(const [key,value] of Object.entries(fields))data.set(key,value);return data;};
const addForm=(overrides:Record<string,string>={})=>form({key:gap.key,expectedAt:gap.observedAt,targetUrl:"https://mine.example/guide",...overrides});
const editForm=(overrides:Record<string,string>={})=>form({version:"1",status:"pr_linked",targetUrl:"https://mine.example/guide",prUrl:"https://github.com/example/site/pull/42",evidenceUrl:"",notes:"",deployedAt:"",...overrides});

beforeEach(()=>{
  vi.resetAllMocks();
  f.viewer.mockResolvedValue(collaborator);f.origin.mockResolvedValue(true);f.query.mockResolvedValue([site]);
  f.tx.mockImplementation(fn=>fn({$queryRaw:f.query,collaborationAudit:{create:f.audit},aeoObservation:{findMany:f.rows},seoAction:{createManyAndReturn:f.create,findFirst:f.find,updateMany:f.update},campaignEvent:{createMany:f.campaign}}));
  f.rows.mockResolvedValue([observation]);f.create.mockResolvedValue([{id:record.id}]);f.find.mockResolvedValue(record);f.update.mockResolvedValue({count:1});
});
describe("review-only action queue",()=>{
  it("authenticates and locks the exact site grant before reading gap evidence",async()=>{
    f.viewer.mockResolvedValueOnce(null);
    await expect(trackGap(site.id,state,addForm())).rejects.toThrow("REDIRECT /login");
    f.origin.mockResolvedValueOnce(false);
    expect((await trackGap(site.id,state,addForm())).error).toBe(true);
    expect(f.tx).not.toHaveBeenCalled();
    f.query.mockResolvedValueOnce([{...site,domain:"different.example"}]);
    expect((await trackGap(site.id,state,addForm())).error).toBe(true);
    expect(f.rows).not.toHaveBeenCalled();expect(f.create).not.toHaveBeenCalled();
  });
  it("recomputes current baseline on the server, records actor, and deduplicates",async()=>{
    expect((await trackGap(site.id,state,addForm())).error).toBe(false);
    expect(f.rows).toHaveBeenCalledWith(expect.objectContaining({where:{siteId:site.id}}));
    expect(f.create).toHaveBeenCalledWith(expect.objectContaining({data:[{siteId:site.id,key:gap.key,baseline:gap,targetUrl:"https://mine.example/guide"}],skipDuplicates:true}));
    expect(f.audit).toHaveBeenCalledWith({data:expect.objectContaining({siteId:site.id,action:"seo.action.create",actorSubject:"cloudflare:verified"})});
    f.audit.mockClear();f.create.mockResolvedValueOnce([]);
    expect((await trackGap(site.id,state,addForm())).message).toContain("Already tracked");
    expect(f.audit).not.toHaveBeenCalled();
  });
  it("rejects stale observations, foreign URLs and keys from another site",async()=>{
    expect((await trackGap(site.id,state,addForm({expectedAt:"2025-01-01T00:00:00.000Z"}))).error).toBe(true);
    expect((await trackGap(site.id,state,addForm({targetUrl:"https://evil.example/"}))).error).toBe(true);
    expect((await trackGap(site.id,state,addForm({key:"b".repeat(64)}))).error).toBe(true);
    expect(f.create).not.toHaveBeenCalled();
  });
  it("requires current revision and real PR link before next stage",async()=>{
    expect((await updateSeoAction(site.id,record.id,state,editForm({prUrl:"https://evil.example/pull/1"}))).error).toBe(true);
    expect((await updateSeoAction(site.id,record.id,state,editForm({version:"2"}))).error).toBe(true);
    expect((await updateSeoAction(site.id,record.id,state,editForm({status:"deployed",deployedAt:"2026-12-30",evidenceUrl:"https://example.org/deploy"}))).error).toBe(true);
    expect(f.update).not.toHaveBeenCalled();
    expect((await updateSeoAction(site.id,record.id,state,editForm())).error).toBe(false);
    expect(f.update).toHaveBeenCalledWith(expect.objectContaining({where:{siteId:site.id,id:record.id,version:1},data:expect.objectContaining({status:"pr_linked",version:{increment:1}})}));
    expect(f.campaign).not.toHaveBeenCalled();
  });
  it("rejects deployment dates before the observed baseline",async()=>{
    f.find.mockResolvedValueOnce({...record,status:"pr_linked"});
    expect((await updateSeoAction(site.id,record.id,state,editForm({status:"deployed",deployedAt:"2026-12-27",evidenceUrl:"https://example.org/deploy"}))).error).toBe(true);
    expect(f.update).not.toHaveBeenCalled();
  });
  it("records a deployment only from a linked PR and writes the timeline event and actor audit",async()=>{
    f.find.mockResolvedValueOnce({...record,status:"pr_linked"});
    expect((await updateSeoAction(site.id,record.id,state,editForm({status:"deployed",deployedAt:"2026-12-30",evidenceUrl:"https://example.org/deploy"}))).error).toBe(false);
    expect(f.campaign).toHaveBeenCalledWith(expect.objectContaining({data:[expect.objectContaining({siteId:site.id,title:expect.stringContaining("SEO action deployment"),occurredAt:new Date("2026-12-30")})]}));
    expect(f.audit).toHaveBeenCalledWith({data:expect.objectContaining({action:"seo.action.update",actorSubject:"cloudflare:verified"})});
  });
  it("rejects cross-site action and concurrent writes",async()=>{
    f.find.mockResolvedValueOnce(null);
    expect((await updateSeoAction(site.id,"other-action",state,editForm())).error).toBe(true);
    expect(f.find).toHaveBeenCalledWith({where:{id:"other-action",siteId:site.id}});
    f.update.mockResolvedValueOnce({count:0});
    expect((await updateSeoAction(site.id,record.id,state,editForm())).error).toBe(true);
    expect(f.audit).not.toHaveBeenCalled();
  });
});
