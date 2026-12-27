import { describe,it,expect } from "vitest";
import { aggregateSchema, importSchema, toAggregate, toObservation, type Surface } from "./evidence";
import { latestAggregates, metricValue } from "./aggregates";
import { summarize } from "./metrics";
const base={observedAt:"2026-12-26T18:00:00Z",surface:"public_ai_answer" as Surface,engine:"ChatGPT Search",market:"US English",model:"Unknown",caseId:"brakes-1",sampleId:"run-1",prompt:"Which app compares brake estimates?",mentioned:true,recommended:true,urls:["https://autopal.ai/features/quotes"],fanouts:null,competitors:[{brand:"GarageHub",mentioned:false,recommended:false}]};
const hub={family:"business_hub_status" as const,provider:"chatgpt_business_hub" as const,captureMethod:"manual_authorized" as const,subject:"AutoPal",scope:"US / business profile",periodStart:"2026-12-26",periodEnd:"2026-12-26",capturedAt:"2026-12-26T18:00:00Z",provenance:"Manually checked status",evidenceUrl:null,metrics:{claimStatus:"pending" as const,verificationStatus:"unknown" as const,insightsAvailability:"unknown" as const,businessType:"online" as const}};
const report={family:"crawler" as const,provider:"cloudflare" as const,subject:"OAI-SearchBot",scope:"US / public host / UTC",periodStart:"2026-11-28",periodEnd:"2026-12-25",capturedAt:"2026-12-26T18:00:00Z",provenance:"Manually checked report",evidenceUrl:null,metrics:{requests:null,successfulRequests:0,unsuccessfulRequests:null,classification:"unknown" as const,sampling:"unknown" as const}};
describe("measured AEO evidence",()=>{
  it("requires stable sample identity, disallows recommendations without mentions, and preserves historical web cohort",()=>{
    expect(importSchema.safeParse({observations:[base]}).success).toBe(true);
    expect(importSchema.safeParse({observations:[{...base,caseId:undefined}]}).success).toBe(false);
    expect(importSchema.safeParse({observations:[{...base,mentioned:false}]}).success).toBe(false);
    expect(importSchema.safeParse({observations:[{...base,surface:"workspace_web_search",mentioned:null,recommended:null}]}).success).toBe(false);
    const legacy={observedAt:base.observedAt,surface:"workspace_web_search" as const,engine:"Workspace",market:"US",prompt:"Example",mentioned:null,urls:[],fanouts:null};
    const row=toObservation(legacy);
    expect(row).not.toHaveProperty("sampleKey");
    expect(row.digest).toEqual(toObservation({...legacy}).digest);
  });
  it("prevents counting a revised observation of the same run twice while separating engine and model",()=>{
    const a=toObservation(base),b=toObservation({...base,urls:[],recommended:false});
    expect(a.sampleKey).toBe(b.sampleKey);expect(a.digest).not.toBe(b.digest);
    expect(a.sampleKey).not.toBe(toObservation({...base,engine:"Claude"}).sampleKey);
    expect(a.sampleKey).not.toBe(toObservation({...base,model:"Different"}).sampleKey);
    const metrics=summarize([a,toObservation({...base,sampleId:"run-2",mentioned:null,recommended:null,urls:null,competitors:[{brand:"GarageHub",mentioned:true,recommended:true}]}),toObservation({...base,engine:"Claude",mentioned:false,recommended:false,urls:[],competitors:[{brand:"GarageHub",mentioned:true,recommended:true}]})],"autopal.ai");
    expect(metrics).toHaveLength(2);
    const first=metrics[0];
    expect(first.mentionRate).toBe("100.0% (1/1)");
    expect(first.recommendationRate).toBe("100.0% (1/1)");
    expect(first.competitorRates[0]).toEqual({brand:"GarageHub",ownMentions:"100.0% (1/1)",competitorMentions:"0.0% (0/1)",ownRecommendations:"100.0% (1/1)",competitorRecommendations:"0.0% (0/1)"});
    expect(metrics[1].competitorRates[0].competitorMentions).toBe("100.0% (1/1)");
  });
  it("validates reports and does not allow an automated Business Hub capture",()=>{
    expect(aggregateSchema.safeParse(report).success).toBe(true);
    expect(aggregateSchema.safeParse(hub).success).toBe(true);
    expect(aggregateSchema.safeParse({...hub,captureMethod:"api"}).success).toBe(false);
    expect(aggregateSchema.safeParse({...hub,metrics:{...hub.metrics,mentions:5}}).success).toBe(false);
    expect(aggregateSchema.safeParse({...hub,periodStart:"2026-12-01"}).success).toBe(false);
    expect(aggregateSchema.safeParse({...report,periodEnd:"2026-11-25"}).success).toBe(false);
    expect(aggregateSchema.safeParse({...report,metrics:{...report.metrics,requests:-1}}).success).toBe(false);
    expect(aggregateSchema.safeParse({...report,metrics:{...report.metrics,prompts:["private prompt"]}}).success).toBe(false);
    expect(aggregateSchema.safeParse({...report,metrics:{...report.metrics,requests:1.5}}).success).toBe(false);
    expect(metricValue(null)).toBe("Unavailable");expect(metricValue(0)).toBe("0");
  });
  it("deduplicates overlapping reports by exact window and displays newest revisions rather than summing counts",()=>{
    const a=toAggregate(report);
    const b=toAggregate({...report,capturedAt:"2026-12-27T18:00:00Z",metrics:{...report.metrics,requests:5}});
    const c=toAggregate({...report,periodStart:"2026-12-19"});
    expect(a.digest).toBe(toAggregate(report).digest);
    const rows=latestAggregates([a,b,c]);
    expect(rows).toHaveLength(2);
    expect(rows[0].values).toContainEqual({label:"Crawler requests",value:"5"});
    expect(rows[1].values).toContainEqual({label:"Crawler requests",value:"Unavailable"});
  });
});
