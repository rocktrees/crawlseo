import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import {toObservation,toCampaign,toAggregate} from "./evidence";
let t: TestDb;
beforeAll(async()=>{t=await createTestDb()},120000);
afterAll(async()=>{await t?.close()});
it("applies the migration, persists disjoint sites, skips duplicate imports and cascades delete",async()=>{
 const db=t.db;
 const user=await db.user.create({data:{email:"test@example.test"}});
 const [a,b]=await Promise.all([db.site.create({data:{userId:user.id,domain:"a.example"}}),db.site.create({data:{userId:user.id,domain:"b.example"}})]);
 const v=toObservation({observedAt:"2026-12-24T18:00:00Z",surface:"workspace_web_search",engine:"Workspace",market:"Unspecified",prompt:"Example",mentioned:null,urls:[],fanouts:null});
 const c=toCampaign({occurredAt:"2026-12-24T18:00:00Z",title:"Test",details:"Fixture",url:null});
 expect((await db.aeoObservation.createMany({data:[{siteId:a.id,...v},{siteId:a.id,...v},{siteId:b.id,...v}],skipDuplicates:true})).count).toBe(2);
 await db.campaignEvent.createMany({data:[{siteId:a.id,...c},{siteId:b.id,...c}]});
 expect(await db.aeoObservation.count({where:{siteId:a.id}})).toBe(1);
 const sample=toObservation({observedAt:"2026-12-26T18:00:00Z",surface:"public_ai_answer",engine:"ChatGPT",market:"US",model:"Unknown",caseId:"case-1",sampleId:"run-1",prompt:"Example",mentioned:true,recommended:true,urls:[],fanouts:null,competitors:[{brand:"Example",mentioned:false,recommended:false}]});
 expect((await db.aeoObservation.createMany({data:[{siteId:a.id,...sample},{siteId:a.id,...sample,digest:"changed"}],skipDuplicates:true})).count).toBe(1);
 const report=toAggregate({family:"business_hub_status",provider:"chatgpt_business_hub",captureMethod:"manual_authorized",subject:"Example",scope:"US",periodStart:"2026-12-26",periodEnd:"2026-12-26",capturedAt:"2026-12-26T18:00:00Z",provenance:"Manual fixture",evidenceUrl:null,metrics:{claimStatus:"pending",verificationStatus:"unknown",insightsAvailability:"unknown",businessType:"online"}});
 expect((await db.aeoAggregate.createMany({data:[{siteId:a.id,...report},{siteId:a.id,...report},{siteId:b.id,...report}],skipDuplicates:true})).count).toBe(2);
 expect(await db.aeoAggregate.count({where:{siteId:b.id}})).toBe(1);

 await db.site.delete({where:{id:a.id}});
 expect(await db.aeoObservation.count({where:{siteId:a.id}})).toBe(0);
 expect(await db.campaignEvent.count({where:{siteId:a.id}})).toBe(0);
 expect(await db.aeoAggregate.count({where:{siteId:a.id}})).toBe(0);
 expect(await db.aeoAggregate.count({where:{siteId:b.id}})).toBe(1);
 expect(await db.aeoObservation.count({where:{siteId:b.id}})).toBe(1);
},30000);
