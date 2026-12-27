import { competitorSchema, type Surface } from "./evidence";

export interface Observation {
  observedAt: Date;
  surface: string;
  engine: string;
  market: string;
  prompt: string;
  mentioned: boolean | null;
  recommended?: boolean | null;
  caseId?: string | null;
  model?: string | null;
  competitors?: unknown;
  urlsKnown: boolean;
  urls: string[];
  fanoutsKnown: boolean;
  fanouts: string[];
}

export const surfaceLabel: Record<Surface, string> = {
  workspace_web_search: "Synthetic web-search sources",
  public_ai_answer: "Observed public AI answer",
  official_api_answer: "Synthetic official API answer",
};

export function hostname(url: string): string | null {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, ""); }
  catch { return null; }
}
export function ownLink(url: string, domain: string) {
  const site = hostname("https://" + domain);
  return site !== null && hostname(url) === site;
}
export function ratio(n: number, d: number): string {
  return d ? `${(n/d*100).toFixed(1)}% (${n}/${d})` : "Not measured";
}
const normalize = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();

export function summarize(rows: Observation[], domain: string) {
  const cohorts = new Map<string, Observation[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.surface, row.engine, row.market, row.model??null]);
    const list = cohorts.get(key) ?? [];
    list.push(row); cohorts.set(key, list);
  }
  return [...cohorts.values()].map(group => {
    const [head] = group;
    const observedDays = group.map(r=>r.observedAt.toISOString().slice(0,10)).sort();
    const cases=new Set(group.map(r=>JSON.stringify([r.caseId??null,r.prompt]))).size;
    const mentions = group.filter(row => row.mentioned !== null && row.surface !== "workspace_web_search");
    const recommendations = group.filter(row=>row.surface!=="workspace_web_search" && row.recommended!=null);
    const links = group.filter(row => row.urlsKnown);
    const fanout = group.filter(row => row.fanoutsKnown && row.surface !== "workspace_web_search");
    const domains = new Map<string, number>(), queries = new Map<string, number>();
    for (const row of links) {
      const unique = new Set(row.urls.map(hostname).filter((v): v is string => Boolean(v)));
      for (const host of unique) domains.set(host, (domains.get(host) ?? 0) + 1);
    }
    for (const row of fanout) {
      const unique = new Set(row.fanouts.map(normalize).filter(q => q && q !== normalize(row.prompt)));
      for (const q of unique) queries.set(q, (queries.get(q) ?? 0) + 1);
    }
    function breakdown(key: (r: Observation)=>string, limit: number) {
      const buckets=new Map<string, Observation[]>();
      for (const row of group) {
        const k=key(row); const bucket=buckets.get(k)??[]; bucket.push(row); buckets.set(k,bucket);
      }
      return [...buckets.entries()].sort((a,b)=>b[1].length-a[1].length || a[0].localeCompare(b[0])).slice(0,limit).map(([name,items])=>{
        const observedMentions=items.filter(r=>r.mentioned!==null && r.surface!=="workspace_web_search");
        const observedLinks=items.filter(r=>r.urlsKnown);
        return {name,runs:items.length,mentions:ratio(observedMentions.filter(r=>r.mentioned).length, observedMentions.length),recommendations:ratio(items.filter(r=>r.surface!=="workspace_web_search" && r.recommended===true).length,items.filter(r=>r.surface!=="workspace_web_search" && r.recommended!=null).length),links:ratio(observedLinks.filter(r=>r.urls.some(u=>ownLink(u,domain))).length,observedLinks.length)};
      });
    }
    // Paired comparisons only: the same observed answer must explicitly score
    // both brands. Missing competitors are not assumed absent or invented.
    const paired=new Map<string,{brand:string; measured:number; own:number; competitor:number; recommendedMeasured:number; ownRecommended:number; competitorRecommended:number}>();
    if(head.surface!=="workspace_web_search")for(const row of group){
      if(!Array.isArray(row.competitors))continue;
      for(const value of row.competitors){
        const parsed=competitorSchema.safeParse(value);
        if(!parsed.success)continue;
        const c=parsed.data;
        const k=normalize(c.brand);
        const p=paired.get(k)??{brand:c.brand,measured:0,own:0,competitor:0,recommendedMeasured:0,ownRecommended:0,competitorRecommended:0};
        if(row.mentioned!==null&&c.mentioned!==null){p.measured++;if(row.mentioned)p.own++;if(c.mentioned)p.competitor++;}
        if(row.recommended!=null&&c.recommended!==null){p.recommendedMeasured++;if(row.recommended)p.ownRecommended++;if(c.recommended)p.competitorRecommended++;}
        paired.set(k,p);
      }
    }
    const competitorRates=[...paired.values()].sort((a,b)=>b.measured-a.measured||a.brand.localeCompare(b.brand)).map(p=>({
      brand:p.brand,ownMentions:ratio(p.own,p.measured),competitorMentions:ratio(p.competitor,p.measured),
      ownRecommendations:ratio(p.ownRecommended,p.recommendedMeasured),competitorRecommendations:ratio(p.competitorRecommended,p.recommendedMeasured),
    }));
    const top = (m: Map<string,number>) => [...m.entries()].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,10);
    return {
      surface: head.surface, engine: head.engine, market: head.market, model:head.model??null, runs: group.length, cases, firstDay:observedDays[0], lastDay:observedDays.at(-1), competitorRates,
      mentionRate: ratio(mentions.filter(row => row.mentioned).length, mentions.length),
      recommendationRate:ratio(recommendations.filter(row=>row.recommended===true).length,recommendations.length),
      mentionCounts:{yes:mentions.filter(row=>row.mentioned).length,measured:mentions.length},
      citationCounts:{yes:links.filter(row=>row.urls.some(u=>ownLink(u,domain))).length,measured:links.length},
      linkRate: ratio(links.filter(row => row.urls.some(u => ownLink(u,domain))).length, links.length),
      fanoutEvidence: `${fanout.length}/${group.length}`, topDomains: top(domains), topFanouts: top(queries),
      prompts:breakdown(r=>r.caseId?`${r.caseId} · ${r.prompt}`:r.prompt,20),
      days:breakdown(r=>r.observedAt.toISOString().slice(0,10),5000).sort((a,b)=>b.name.localeCompare(a.name)).slice(0,14),
    };
  });
}
