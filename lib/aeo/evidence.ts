import { z } from "zod";
import { createHash } from "node:crypto";

export const surfaces = ["workspace_web_search", "public_ai_answer", "official_api_answer"] as const;
export type Surface = (typeof surfaces)[number];
const text = (max: number) => z.string().trim().min(1).max(max);
const date = z.iso.datetime({ offset: true }).refine(v => Number.isFinite(Date.parse(v)), "Valid ISO timestamp required");
const url = text(2048).refine(v => {
  try { const u = new URL(v); return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password; }
  catch { return false; }
}, "HTTP(S) URL without credentials required");
export const observationSchema = z.object({
  observedAt: date,
  surface: z.enum(surfaces),
  engine: text(100),
  market: text(100),
  prompt: text(1000),
  mentioned: z.boolean().nullable(),
  urls: z.array(url).max(50).nullable(),
  fanouts: z.array(text(500)).max(50).nullable(),
}).strict().superRefine((v,ctx) => {
  if (v.surface === "workspace_web_search" && (v.mentioned !== null || v.fanouts !== null)) {
    ctx.addIssue({ code: "custom", message: "Web-search results are not answer mentions or fan-outs.", path: ["surface"] });
  }
});
export const campaignSchema = z.object({ occurredAt: date, title: text(200), details: text(2000), url: url.nullable() }).strict();
export const importSchema = z.object({
  observations: z.array(observationSchema).max(200).default([]),
  campaigns: z.array(campaignSchema).max(100).default([]),
}).strict().refine(v => v.observations.length + v.campaigns.length > 0, "No records to import");

function digest(value: unknown) { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }

export function toObservation(v: z.infer<typeof observationSchema>) {
  const row = {
    observedAt: new Date(v.observedAt), surface: v.surface, engine: v.engine, market: v.market, prompt: v.prompt,
    mentioned: v.mentioned, urlsKnown: v.urls !== null, urls: [...new Set(v.urls ?? [])],
    fanoutsKnown: v.fanouts !== null, fanouts: [...new Set(v.fanouts ?? [])],
  };
  return { ...row, digest: digest({ ...row, urls: [...row.urls].sort(), fanouts: [...row.fanouts].sort() }) };
}
export function toCampaign(v: z.infer<typeof campaignSchema>) {
  const row = { ...v, occurredAt: new Date(v.occurredAt) };
  return { ...row, digest: digest(row) };
}
