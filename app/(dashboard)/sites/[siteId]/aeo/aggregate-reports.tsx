import { Card, CardHeader } from "@/components/ui/card";
import { aggregateLabels, latestAggregates, type Aggregate } from "@/lib/aeo/aggregates";

export function AggregateReports({reports}:{reports:(Aggregate&{id:string})[]}){
  const rows=latestAggregates(reports);
  const sections=[
    {family:"business_hub_status",detail:"Owner-entered claim/verification status only. Actual mention, citation, click and discovery-topic metrics remain in Business Hub; no Insight Data import or extraction. Google generative AI impressions and clicks remain on Overview. Availability and eligibility can vary."},
    {family:"crawler",detail:"Cloudflare crawl/retrieval requests. A crawler hit is not an impression, citation or customer session. User-agent classification or sampling may limit accuracy."},
    {family:"referral",detail:"Attributed site sessions and conversions from PostHog. Attribution coverage varies; missing referrers or consent are not counted as zero."},
  ] as const;
  return <Card><CardHeader title="Reported metrics and observed traffic" description="Latest 500 captures. Each reporting window stands alone, including overlapping windows. Latest capture per exact window and scope is shown; we never sum rolling reports."/>
    {sections.map(s=>{
      const group=rows.filter(r=>r.family===s.family);
      return <Card key={s.family} variant="inset"><CardHeader title={aggregateLabels[s.family]} description={s.detail}/>{s.family==="business_hub_status"&&<a className="text-link text-small" href="https://chatgpt.com/business-hub/" target="_blank" rel="noreferrer">Open official Business Hub</a>}
        {!group.length&&<p className="text-small text-muted-foreground">No reports imported. Status or metrics unavailable, not zero.</p>}
        {group.slice(0,12).map(row=><article key={row.id} className="border-b border-border-soft pb-3">
          <h3 className="font-medium break-words">{row.subject} · {row.providerName}</h3>
          <p className="text-small text-muted-foreground break-words">{row.periodStart} to {row.periodEnd} (inclusive) · {row.scope}</p>
          <dl className="grid gap-3 sm:grid-cols-3 mt-2">{row.values.map(m=><div key={m.label}><dt className="text-small text-muted-foreground">{m.label}</dt><dd className="font-data break-words">{m.value}</dd></div>)}</dl>
          <details className="mt-2"><summary className="text-small">Report provenance</summary><p className="text-small break-words">Captured {row.capturedAt.toISOString()} · {row.provenance}</p>{row.evidenceUrl&&<a className="text-link text-small break-all" href={row.evidenceUrl} target="_blank" rel="noreferrer">Evidence link</a>}</details>
        </article>)}
        {group.length>12&&<p className="text-small text-muted-foreground">Showing latest 12 of {group.length} reporting windows.</p>}
      </Card>;
    })}
  </Card>;
}
