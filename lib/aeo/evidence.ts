import { z } from "zod";
import { createHash } from "node:crypto";

export const surfaces = ["workspace_web_search", "public_ai_answer", "official_api_answer"] as const;
export type Surface = (typeof surfaces)[number];
const text = (max: number) => z.string().trim().min(1).max(max);
const date = z.iso.datetime({ offset: true }).refine(v => Number.isFinite(Date.parse(v)), "Valid ISO timestamp required");
const day = z.iso.date();
const url = text(2048).refine(v => {
  try { const u = new URL(v); return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password; }
  catch { return false; }
}, "HTTP(S) URL without credentials required");
const identifier = z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9_.:-]+$/);
const brandKey = (s: string) => s.trim().replace(/\s+/g," ").toLowerCase();
export const competitorSchema = z.object({ brand: text(100), mentioned: z.boolean().nullable(), recommended: z.boolean().nullable() }).strict().refine(v=>v.recommended!==true||v.mentioned===true,"A recommendation must also be a mention");
const competitorsSchema = z.array(competitorSchema).max(25).refine(v=>new Set(v.map(c=>brandKey(c.brand))).size===v.length,"Competitors must be unique");
export const observationSchema = z.object({
  observedAt: date,
  surface: z.enum(surfaces),
  engine: text(100),
  market: text(100),
  prompt: text(1000),
  mentioned: z.boolean().nullable(),
  urls: z.array(url).max(50).nullable(),
  fanouts: z.array(text(500)).max(50).nullable(),
  caseId: identifier.optional(),
  sampleId: identifier.optional(),
  model: text(100).optional(),
  recommended: z.boolean().nullable().optional(),
  competitors: competitorsSchema.nullable().optional(),
  evidenceUrl: url.nullable().optional(),
}).strict().superRefine((v,ctx) => {
  if (v.surface === "workspace_web_search" && (v.mentioned !== null || v.fanouts !== null || v.recommended != null || v.competitors != null)) {
    ctx.addIssue({ code: "custom", message: "Web-search results are not answer mentions, recommendations or fan-outs.", path: ["surface"] });
  }
  if (v.recommended === true && v.mentioned !== true) ctx.addIssue({code:"custom",message:"A recommendation must also be a mention",path:["recommended"]});
  const enhanced = v.caseId !== undefined || v.sampleId !== undefined || v.model !== undefined || v.recommended !== undefined || v.competitors !== undefined || v.evidenceUrl !== undefined;
  if (enhanced && !(v.caseId && v.sampleId && v.model)) ctx.addIssue({code:"custom",message:"New measured samples require caseId, sampleId and model (use Unknown if not disclosed).",path:["caseId"]});
});
const count = z.number().int().nonnegative().safe().nullable();
const baseReport = {
  subject: text(150), scope: text(250), periodStart: day, periodEnd: day,
  capturedAt: date, provenance: text(500), evidenceUrl: url.nullable(),
};
export const aggregateSchema = z.discriminatedUnion("family",[
  z.object({...baseReport,family:z.literal("business_hub_status"), provider:z.literal("chatgpt_business_hub"),captureMethod:z.literal("manual_authorized"),
    metrics:z.object({claimStatus:z.enum(["not_started","pending","claimed","unknown"]),verificationStatus:z.enum(["not_started","pending","verified","unavailable","unknown"]),insightsAvailability:z.enum(["available","below_threshold_or_unavailable","unknown"]),businessType:z.enum(["online","local","unknown"])}).strict()}).strict(),
  z.object({...baseReport,family:z.literal("crawler"),provider:z.literal("cloudflare"),
    metrics:z.object({requests:count,successfulRequests:count,unsuccessfulRequests:count,classification:z.enum(["user_agent","verified_bot","unknown"]),sampling:z.enum(["sampled","unsampled","unknown"])}).strict()}).strict(),
  z.object({...baseReport,family:z.literal("referral"),provider:z.literal("posthog"),
    metrics:z.object({sessions:count,signups:count,activations:count,attribution:z.enum(["referrer","utm","combined_deduplicated"]),conversionDefinition:text(300).nullable()}).strict()}).strict(),
]).superRefine((v,ctx)=>{
  if(v.periodStart>v.periodEnd)ctx.addIssue({code:"custom",message:"Start must precede end",path:["periodEnd"]});
  if(v.periodEnd>new Date(v.capturedAt).toISOString().slice(0,10))ctx.addIssue({code:"custom",message:"Reporting window cannot end after capture",path:["periodEnd"]});
  if(v.family==="business_hub_status"){
    if(v.periodStart!==v.periodEnd)ctx.addIssue({code:"custom",message:"Business Hub status is a point-in-time check, not a metric reporting window",path:["periodEnd"]});
    if(v.evidenceUrl!==null && !["https://chatgpt.com/business-hub","https://chatgpt.com/business-hub/"].includes(v.evidenceUrl))ctx.addIssue({code:"custom",message:"Only the official Business Hub home link is allowed; no private profile or access links.",path:["evidenceUrl"]});
  }
  if(v.family==="crawler"){
    const m=v.metrics;
    if(m.requests!==null && ((m.successfulRequests??0)+(m.unsuccessfulRequests??0)>m.requests))ctx.addIssue({code:"custom",message:"Successful plus unsuccessful cannot exceed total requests",path:["metrics"]});
  }
  if(v.family==="referral" && (v.metrics.signups!==null||v.metrics.activations!==null) && !v.metrics.conversionDefinition)ctx.addIssue({code:"custom",message:"Supply the conversion definition whenever reporting conversions",path:["metrics","conversionDefinition"]});
});
export const campaignSchema = z.object({ occurredAt: date, title: text(200), details: text(2000), url: url.nullable() }).strict();
export const importSchema = z.object({
  observations: z.array(observationSchema).max(200).default([]),
  campaigns: z.array(campaignSchema).max(100).default([]),
  aggregates: z.array(aggregateSchema).max(200).default([]),
}).strict().refine(v => v.observations.length + v.campaigns.length + v.aggregates.length > 0, "No records to import");

function digest(value: unknown) { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }

export function toObservation(v: z.infer<typeof observationSchema>) {
  const row = {
    observedAt: new Date(v.observedAt), surface: v.surface, engine: v.engine, market: v.market, prompt: v.prompt,
    mentioned: v.mentioned, urlsKnown: v.urls !== null, urls: [...new Set(v.urls ?? [])],
    fanoutsKnown: v.fanouts !== null, fanouts: [...new Set(v.fanouts ?? [])],
  };
  // Preserve the original digest exactly for old imports, preventing duplicate history.
  const enhanced: {caseId?:string;sampleId?:string;model?:string;sampleKey?:string;recommended?:boolean|null;competitors?:z.infer<typeof competitorsSchema>;evidenceUrl?:string|null} = v.caseId && v.sampleId && v.model ? {
    caseId:v.caseId, sampleId:v.sampleId, model:v.model,
    sampleKey:digest([v.surface,v.engine,v.market,v.model,v.caseId,v.sampleId]),
    recommended:v.recommended??null,
    ...(v.competitors===null||v.competitors===undefined ? {} : {competitors:[...v.competitors].sort((a,b)=>brandKey(a.brand).localeCompare(brandKey(b.brand)))}),
    evidenceUrl:v.evidenceUrl??null,
  } : {};
  return { ...row, ...enhanced, digest: digest({ ...row, urls: [...row.urls].sort(), fanouts: [...row.fanouts].sort(), ...enhanced }) };
}
export function toCampaign(v: z.infer<typeof campaignSchema>) {
  const row = { ...v, occurredAt: new Date(v.occurredAt) };
  return { ...row, digest: digest(row) };
}
export function toAggregate(v:z.infer<typeof aggregateSchema>){
  const {captureMethod,...rest}=v.family==="business_hub_status"?v:{...v,captureMethod:null};
  const row = {...rest,provenance:captureMethod?`Manual authorized entry: ${rest.provenance}`:rest.provenance,capturedAt:new Date(v.capturedAt)};
  return {...row,digest:digest(row)};
}
