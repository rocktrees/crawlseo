import { createHash } from "node:crypto";
import { z } from "zod";
import { hostname, ownLink, type Observation } from "./metrics";
import { surfaces, type Surface } from "./evidence";

export const workflowStates = ["planned", "pr_linked", "deployed", "measured", "dismissed"] as const;
export type WorkflowState = (typeof workflowStates)[number];

export function canTransition(from: string, to: WorkflowState) {
  if (from === to) return true;
  if (to === "dismissed" && ["planned", "pr_linked"].includes(from)) return true;
  return (from === "planned" && to === "pr_linked") ||
    (from === "pr_linked" && to === "deployed") ||
    (from === "deployed" && to === "measured") ||
    (from === "dismissed" && to === "planned");
}

export const gapEvidenceSchema = z.object({
  key: z.string().regex(/^[a-f0-9]{64}$/),
  surface: z.enum(surfaces),
  engine: z.string(),
  market: z.string(),
  model: z.string().nullable(),
  prompt: z.string(),
  observedAt: z.iso.datetime(),
  mention: z.boolean().nullable(),
  domains: z.array(z.string()),
  sources: z.array(z.string()),
  repeatedSourcePrompts: z.number().int().nonnegative(),
  suggestions: z.string(),
});
export type GapEvidence = z.infer<typeof gapEvidenceSchema>;

const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

function safeSource(url: string): string | null {
  try {
    const u = new URL(url);
    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password) return null;
    // Briefs do not need private tracking/query parameters or anchor fragments.
    return u.origin + u.pathname;
  } catch {
    return null;
  }
}

/** Keep the latest observation for each exact prompt on each distinct surface.
 * A newer unknown source result is unknown, not an older known result. No
 * provider calls, inferred demand, or cross-engine comparison. */
export function sourceGapCohorts(rows: Observation[], domain: string) {
  const groups = new Map<string, Map<string, Observation>>();
  for (const row of rows) {
    if (!surfaces.includes(row.surface as Surface)) continue;
    const cohort = JSON.stringify([row.surface, row.engine, row.market, row.model ?? null]);
    const prompts = groups.get(cohort) ?? new Map<string, Observation>();
    const prev = prompts.get(row.prompt);
    if (!prev || prev.observedAt < row.observedAt) prompts.set(row.prompt, row);
    groups.set(cohort, prompts);
  }
  return [...groups.entries()].map(([key, latest]) => {
    const samples = [...latest.values()];
    const head = samples[0];
    const measured = samples.filter(row => row.urlsKnown);
    const own = measured.filter(row => row.urls.some(url => ownLink(url, domain)));
    const missing = measured.filter(row => !row.urls.some(url => ownLink(url, domain)));
    const domains = new Map<string, number>();
    const otherDomains = (r: Observation) => [...new Set(r.urls.map(hostname).filter((h): h is string => !!h && !ownLink("https://" + h, domain)))].sort();
    for (const row of missing) {
      for (const host of otherDomains(row)) domains.set(host, (domains.get(host) ?? 0) + 1);
    }
    const candidates: GapEvidence[] = missing.map(r => {
      const hosts = otherDomains(r);
      const mention = r.surface === "workspace_web_search" ? null : r.mentioned;
      const repeatedSourcePrompts = Math.max(0, ...hosts.map(h => domains.get(h) ?? 0));
      return {
        key: hash([key, r.prompt]), surface: r.surface as Surface, engine: r.engine, market: r.market,
        model: r.model ?? null, prompt: r.prompt, observedAt: r.observedAt.toISOString(), mention,
        domains: hosts,
        sources: [...new Set(r.urls.map(safeSource).filter((u): u is string => !!u))].slice(0, 15),
        repeatedSourcePrompts,
        suggestions: mention === true
          ? "Brand named but site not cited. Review existing relevant page, add a direct evidence-backed answer and investigate the cited third-party sources."
          : hosts.length
            ? "Review the returned sources and match the query intent to an existing public page before proposing a new one. Check source opportunities and actual Search Console demand."
            : "No source URLs were returned. Recheck the prompt and surface before prioritizing a content change.",
      };
    }).sort((a,b) => Number(b.mention === true) - Number(a.mention === true) ||
      b.repeatedSourcePrompts - a.repeatedSourcePrompts || a.prompt.localeCompare(b.prompt));
    return {
      key, surface: head.surface as Surface, engine: head.engine, market: head.market, model: head.model ?? null,
      total: samples.length, measured: measured.length, own: own.length, missing: missing.length,
      unknown: samples.length - measured.length,
      from: samples.map(r=>r.observedAt.toISOString()).sort()[0],
      to: samples.map(r=>r.observedAt.toISOString()).sort().at(-1)!,
      domains: [...domains.entries()].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0, 12),
      outcomes: samples.map(row => ({
        key: hash([key, row.prompt]), observedAt: row.observedAt.toISOString(),
        own: row.urlsKnown ? row.urls.some(u=>ownLink(u, domain)) : null,
        mention: row.surface === "workspace_web_search" ? null : row.mentioned,
      })),
      candidates,
    };
  }).sort((a,b) => b.to.localeCompare(a.to) || a.key.localeCompare(b.key));
}

/** Treat the human's target as a candidate to inspect, not a proven canonical. */
export function validTarget(url: string, domain: string) {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash && ownLink(url, domain);
  } catch { return false; }
}
export function validPr(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "github.com" && !u.username && !u.password &&
      !u.search && !u.hash && /^\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*\/?$/.test(u.pathname);
  } catch { return false; }
}
export function validEvidence(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}
