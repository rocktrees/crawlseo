export interface Aggregate {
  family: string; provider: string; subject: string; scope: string; periodStart: string; periodEnd: string;
  capturedAt: Date; metrics: unknown; provenance: string; evidenceUrl: string | null;
}
export const aggregateLabels = {
  business_hub_status: "ChatGPT Business Hub connection status",
  crawler: "Crawler and retrieval traffic",
  referral: "Website referral and conversion attribution",
} as const;
const providerNames: Record<string,string> = {chatgpt_business_hub:"ChatGPT Business Hub",cloudflare:"Cloudflare AI Crawl Control",posthog:"PostHog"};
export const metricNames:Record<string,string> = {
  claimStatus:"Claim status", verificationStatus:"Verification status", insightsAvailability:"Insights availability", businessType:"Business type",
  requests:"Crawler requests", successfulRequests:"Successful requests", unsuccessfulRequests:"Unsuccessful requests",
  classification:"Bot classification", sampling:"Sampling",
  sessions:"Attributed sessions", signups:"Attributed signups", activations:"Attributed activations",
  attribution:"Attribution method", conversionDefinition:"Conversion definition",
};
const labels:Record<string,string>={not_started:"Not started",pending:"Pending",claimed:"Claimed",verified:"Verified",available:"Available in Business Hub",below_threshold_or_unavailable:"Below threshold or unavailable",unavailable:"Unavailable",online:"Online business",local:"Local business",user_agent:"User agent (not independently verified)",verified_bot:"Verified bot classification",unknown:"Unknown",sampled:"Sampled",unsampled:"Unsampled",referrer:"Referrer",utm:"UTM",combined_deduplicated:"Referrer + UTM, deduplicated"};
export function metricValue(v: unknown): string {
  if(v===null || v===undefined)return "Unavailable";
  if(typeof v==="number")return new Intl.NumberFormat("en-US").format(v);
  if(Array.isArray(v))return v.length?v.map(String).join(" · "):"None reported";
  return typeof v==="string" ? labels[v]??v : "Unavailable";
}
export function formatMetrics(metrics: unknown) {
  if(!metrics||typeof metrics!=="object"||Array.isArray(metrics))return [];
  return Object.entries(metrics).filter(([key])=>key in metricNames).map(([key,value])=>({label:metricNames[key],value:metricValue(value)}));
}
// Different reporting windows (especially rolling 7- and 28-day ranges) may overlap.
// Take latest capture for each exact window and scope, never sum reports.
export function latestAggregates<T extends Aggregate>(rows:T[]){
  const seen=new Set<string>();
  return [...rows].sort((a,b)=>b.capturedAt.getTime()-a.capturedAt.getTime()).filter(row=>{
    const key=JSON.stringify([row.family,row.provider,row.subject,row.scope,row.periodStart,row.periodEnd]);
    if(seen.has(key))return false;
    seen.add(key);return true;
  }).map(row=>({...row,providerName:providerNames[row.provider]??row.provider,values:formatMetrics(row.metrics)}));
}
