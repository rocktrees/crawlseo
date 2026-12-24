import {describe,expect,it} from "vitest";
import {importSchema,toObservation} from "./evidence";
import {summarize,ownLink} from "./metrics";
const base={observedAt:"2026-12-24T18:00:00Z",surface:"workspace_web_search" as const,engine:"Workspace",market:"US English",prompt:"Example buyer prompt",mentioned:null,urls:["https://www.example.org/","https://example.org/other","https://example.org.evil.test/"],fanouts:null};
describe("AEO evidence",()=>{
 it("separates returned sources from answer mentions and fan-outs",()=>{
  expect(importSchema.safeParse({observations:[{...base,mentioned:true}]}).success).toBe(false);
  expect(importSchema.safeParse({observations:[{...base,fanouts:[]}]}).success).toBe(false);
  const rows=[toObservation(base),toObservation({...base,surface:"public_ai_answer",engine:"Other",mentioned:false,urls:null,fanouts:[" example buyer prompt ","Compare costs","compare costs"]})];
  const [web,ai]=summarize(rows,"example.org");
  expect(web.mentionRate).toBe("Not measured");expect(web.linkRate).toBe("100.0% (1/1)");
  expect(web.topDomains).toContainEqual(["example.org",1]);expect(web.prompts[0].links).toBe("100.0% (1/1)");expect(web.days[0].name).toBe("2026-12-24");expect(ai.linkRate).toBe("Not measured");
  expect(ai.mentionRate).toBe("0.0% (0/1)");expect(ai.topFanouts).toEqual([["compare costs",1]]);
 });
 it("rejects unsafe URLs, unknown keys and hostname spoofing",()=>{
  expect(importSchema.safeParse({observations:[{...base,urls:["javascript:alert(1)"]}]}).success).toBe(false);
  expect(importSchema.safeParse({observations:[{...base,siteId:"other"}]}).success).toBe(false);
  expect(ownLink("https://example.org.evil.test/","example.org")).toBe(false);
 });
 it("deduplicates equivalent imported evidence and distinguishes unknown from none",()=>{
  expect(toObservation(base).digest).toBe(toObservation({...base,urls:[...base.urls].reverse()}).digest);
  expect(toObservation({...base,urls:null}).digest).not.toBe(toObservation({...base,urls:[]}).digest);
 });
});
