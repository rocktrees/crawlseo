import { beforeEach, describe, expect, it, vi } from "vitest";
const {auth, findFirst, observations, campaigns, aggregates, transaction, redirect, revalidatePath} = vi.hoisted(()=>({
  auth:vi.fn(),findFirst:vi.fn(),observations:vi.fn(),campaigns:vi.fn(),aggregates:vi.fn(),transaction:vi.fn(),redirect:vi.fn((url:string)=>{throw Error("REDIRECT "+url)}),revalidatePath:vi.fn(),
}));
vi.mock("@/lib/auth",()=>({auth}));
vi.mock("@/lib/db",()=>({db:{site:{findFirst},aeoObservation:{createMany:observations},campaignEvent:{createMany:campaigns},aeoAggregate:{createMany:aggregates},$transaction:transaction}}));
vi.mock("next/navigation",()=>({redirect}));
vi.mock("next/cache",()=>({revalidatePath}));
import {importAeo} from "./actions";
const state={message:"",error:false};
function form(evidence:unknown){const f=new FormData(); f.set("evidence",JSON.stringify(evidence)); return f;}
const input={observations:[{observedAt:"2026-12-24T18:00:00Z",surface:"workspace_web_search",engine:"Workspace",market:"No region",prompt:"Example",mentioned:null,urls:[],fanouts:null}]};
describe("AEO import ownership and validation",()=>{
 beforeEach(()=>{vi.clearAllMocks();auth.mockResolvedValue({user:{id:"owner"}});findFirst.mockResolvedValue({id:"one"});transaction.mockResolvedValue([{count:1},{count:0},{count:0}]);});
 it("requires an authenticated owner",async()=>{
   auth.mockResolvedValueOnce(null);
   await expect(importAeo("one",state,form(input))).rejects.toThrow("REDIRECT /login");
   expect(findFirst).not.toHaveBeenCalled();
   findFirst.mockResolvedValueOnce(null);
   expect((await importAeo("other-site",state,form(input))).error).toBe(true);
   expect(findFirst).toHaveBeenCalledWith({where:{id:"other-site",userId:"owner"},select:{id:true}});
   expect(transaction).not.toHaveBeenCalled();
 });
 it("rejects unknown data fields and does not write",async()=>{
   expect((await importAeo("one",state,form({observations:[{...input.observations[0],siteId:"other"}]}))).error).toBe(true);
   expect(transaction).not.toHaveBeenCalled();
 });
 it("rejects prohibited Business Hub insight fields before database writes",async()=>{
   const hub={family:"business_hub_status",provider:"chatgpt_business_hub",captureMethod:"manual_authorized",subject:"AutoPal",scope:"US",periodStart:"2026-12-26",periodEnd:"2026-12-26",capturedAt:"2026-12-26T18:00:00Z",provenance:"Manual status",evidenceUrl:null,metrics:{claimStatus:"pending",verificationStatus:"unknown",insightsAvailability:"unknown",businessType:"online",mentions:10}};
   expect((await importAeo("one",state,form({aggregates:[hub]}))).error).toBe(true);
   expect(transaction).not.toHaveBeenCalled();
 });
 it("writes only to the authorized site and deduplicates",async()=>{
   expect((await importAeo("one",state,form(input))).error).toBe(false);
   expect(observations).toHaveBeenCalledWith({data:[expect.objectContaining({siteId:"one",urlsKnown:true,fanoutsKnown:false})],skipDuplicates:true});
   expect(aggregates).toHaveBeenCalledWith({data:[],skipDuplicates:true});
   expect(revalidatePath).toHaveBeenCalledWith("/sites/one/aeo");
 });
});
