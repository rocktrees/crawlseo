import { describe, expect, it } from "vitest";
import { sourceGapCohorts, validTarget, validPr, validEvidence, canTransition } from "./source-gaps";
import type { Observation } from "./metrics";

const sample=(prompt:string,overrides:Partial<Observation>={}):Observation=>({
  prompt,observedAt:new Date("2026-12-30T12:00:00Z"),surface:"workspace_web_search",engine:"Search",market:"US",
  mentioned:null,urlsKnown:true,urls:[],fanoutsKnown:false,fanouts:[],...overrides,
});
describe("source gaps",()=>{
  it("counts each latest exact prompt once, strips www and repeated URL paths, and ignores own-present prompts",()=>{
    const [g]=sourceGapCohorts([
      sample("one",{urls:["https://www.other.example/a","https://other.example/b?x=secret","https://other.example/b#x"]}),
      sample("two",{urls:["https://other.example/a","https://different.example"]}),
      sample("three",{urls:["https://mine.example","https://other.example"]}),
      sample("one",{observedAt:new Date("2026-12-28"),urls:["https://obsolete.example"]}),
    ],"www.mine.example");
    expect(g.total).toBe(3);expect(g.own).toBe(1);expect(g.missing).toBe(2);
    expect(g.domains).toEqual([["other.example",2],["different.example",1]]);
    expect(g.candidates[0].mention).toBeNull();
    expect(g.candidates.find(c=>c.prompt==="one")?.sources).toEqual(["https://www.other.example/a","https://other.example/b"]);
    expect(g.outcomes.find(c=>c.own===true)).toBeDefined();
  });
  it("never treats a more recent unobserved result as a gap or uses an old result to fill it",()=>{
    const [g]=sourceGapCohorts([
      sample("unknown",{urls:["https://other.example"]}),
      sample("unknown",{observedAt:new Date("2026-12-31"),urlsKnown:false,urls:[]}),
    ],"mine.example");
    expect(g).toMatchObject({total:1,measured:0,unknown:1,missing:0,candidates:[]});
  });
  it("separates engine, surface, market and model and prioritizes explicit brand without own source",()=>{
    const base={surface:"public_ai_answer",engine:"Assistant",model:"A",mentioned:true};
    const cohorts=sourceGapCohorts([
      sample("brand",{...base,urls:["https://x.example"]}),
      sample("competitor",{...base,mentioned:false,urls:["https://x.example"]}),
      sample("brand",{...base,market:"GB",urls:[]}),
      sample("brand",{...base,model:"B",urls:[]}),
      sample("brand",{...base,surface:"official_api_answer",urls:[]}),
      sample("brand",{...base,engine:"Other",urls:[]}),
      sample("brand",{urls:[]}),
    ],"mine.example");
    expect(cohorts).toHaveLength(6);
    const g=cohorts.find(c=>c.candidates.length===2)!;
    expect(g.candidates[0].prompt).toBe("brand");
    expect(g.candidates[0].suggestions).toContain("Brand named");
    expect(new Set(cohorts.flatMap(c=>c.candidates.map(x=>x.key))).size).toBe(7);
  });
  it("keeps baseline key stable after a later own-source win",()=>{
    const [missing]=sourceGapCohorts([sample("one",{urls:["https://other.example"]})],"mine.example");
    const [found]=sourceGapCohorts([sample("one",{observedAt:new Date("2026-12-31"),urls:["https://www.mine.example/"]})],"mine.example");
    expect(found.candidates).toEqual([]);
    expect(found.outcomes[0]).toMatchObject({key:missing.candidates[0].key,own:true});
  });
  it("rejects unsafe targets and verifies workflow order",()=>{
    expect(validTarget("https://mine.example/guide","mine.example")).toBe(true);
    for(const url of ["https://mine.example.evil.test/","http://mine.example","https://mine.example?a=b","https://secret@mine.example"])expect(validTarget(url,"mine.example")).toBe(false);
    expect(validPr("https://github.com/owner/repo/pull/123")).toBe(true);
    expect(validPr("https://github.com.evil.test/owner/repo/pull/123")).toBe(false);
    expect(validEvidence("https://example.com/report?secret=abc")).toBe(false);
    expect(canTransition("planned","deployed")).toBe(false);
    expect(canTransition("pr_linked","deployed")).toBe(true);
    expect(canTransition("deployed","dismissed")).toBe(false);
  });
});
