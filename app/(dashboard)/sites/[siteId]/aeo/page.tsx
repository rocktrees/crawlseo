import { getViewer, siteWhere } from "@/lib/collaboration/viewer";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { siteMetadata } from "@/lib/page-title";
import { summarize, surfaceLabel, ownLink } from "@/lib/aeo/metrics";
import type { Surface } from "@/lib/aeo/evidence";
import { AggregateReports } from "./aggregate-reports";
import { ImportForm } from "./import-form";
import { EditCampaignForm } from "./edit-campaign-form";
import { gapEvidenceSchema, sourceGapCohorts } from "@/lib/aeo/source-gaps";
import { SourceGapPanel } from "./source-gap-panel";

export const generateMetadata = siteMetadata("AEO & campaigns");
const label = (s: string) => surfaceLabel[s as Surface] ?? s;
const activityLabels: Record<string, string> = {"aeo.import":"AEO import","campaign.edit":"Campaign edit","gsc.sync.request":"GSC sync request","seo.action.create":"SEO action created","seo.action.update":"SEO action updated"};

export default async function AeoPage({ params }: { params: Promise<{ siteId: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const {siteId} = await params;
  const site = await db.site.findFirst({ where: { AND: [siteWhere(viewer), {id: siteId}] }, select: { domain: true } });
  if (!site) redirect("/sites");
  const [rows, campaigns, reports, activity, actions] = await Promise.all([
    db.aeoObservation.findMany({ where: { siteId }, orderBy: [{ observedAt: "desc" },{id:"desc"}], take: 5000 }),
    db.campaignEvent.findMany({ where: { siteId }, orderBy: [{ occurredAt:"desc" },{id:"desc"}], take: 100 }),
    db.aeoAggregate.findMany({where:{siteId},orderBy:[{capturedAt:"desc"},{id:"desc"}],take:500}),
    db.collaborationAudit.findMany({where:{siteId,...(viewer.kind === "collaborator" && {actorSubject:`cloudflare:${viewer.subject}`})},select:{id:true,actorEmail:true,action:true,createdAt:true},orderBy:{createdAt:"desc"},take:30}),
    db.seoAction.findMany({where:{siteId},orderBy:[{updatedAt:"desc"},{id:"desc"}],take:200}),
  ]);
  const queue = actions.flatMap(item=>{const baseline=gapEvidenceSchema.safeParse(item.baseline); return baseline.success?[{id:item.id,key:item.key,status:item.status,baseline:baseline.data,targetUrl:item.targetUrl,prUrl:item.prUrl,evidenceUrl:item.evidenceUrl,notes:item.notes,version:item.version,deployedAt:item.deployedAt?.toISOString()??null}]:[];});
  const trackedKeys=new Set(queue.map(item=>item.key));
  const gaps=sourceGapCohorts(rows,site.domain).map(c=>({...c,candidates:c.candidates.slice(0,15),outcomes:c.outcomes.filter(o=>trackedKeys.has(o.key))}));
  const metrics = summarize(rows,site.domain);
  const latest = [rows[0]?.observedAt,campaigns[0]?.occurredAt,reports[0]?.capturedAt].filter((v):v is Date=>!!v).sort((a,b)=>b.getTime()-a.getTime())[0]??null;
  return <Page header={{title:"AEO & campaigns", description:"Compare measured platform reports, synthetic answer visibility, crawler traffic and attribution without confusing them with real impressions.", slot:{kind:"as-of",date:latest}}}>
    <SourceGapPanel siteId={siteId} cohorts={gaps} queue={queue}/>
    <AggregateReports reports={reports}/>
    <Card><CardHeader title="Visibility by measurement surface" description="Most recent 5,000 imported observations, grouped by surface, engine, model and market. Compare only identical prompt mixes and time windows. Never a consumer ranking or search volume."/>
      {metrics.length>0&&<div className="overflow-x-auto"><table className="w-full text-small"><thead><tr><th className="text-left" scope="col">Engine and cohort</th><th scope="col">Mention rate</th><th scope="col">Own-source rate</th></tr></thead><tbody>{metrics.map(m=><tr className="border-b border-border-soft" key={JSON.stringify([m.surface,m.engine,m.market,m.model])}><th scope="row" className="text-left font-normal p-2 min-w-32">{m.engine} · {m.model??"Model unrecorded"}<p className="text-muted-foreground">{label(m.surface)} · {m.market}</p></th><td className="text-center p-2">{m.mentionRate}{m.mentionCounts.measured>0&&<meter className="block w-full" min={0} max={m.mentionCounts.measured} value={m.mentionCounts.yes} aria-label={`Sampled mentions for ${m.engine}: ${m.mentionRate}`}/>}</td><td className="text-center p-2">{m.linkRate}{m.citationCounts.measured>0&&<meter className="block w-full" min={0} max={m.citationCounts.measured} value={m.citationCounts.yes} aria-label={`Own sources for ${m.engine}: ${m.linkRate}`}/>}</td></tr>)}</tbody></table></div>}
      {metrics.length === 0 && <p className="text-small text-muted-foreground">No observations imported yet. Google AI Search performance remains on the Overview.</p>}
      {metrics.map(m => <Card variant="inset" key={JSON.stringify([m.surface,m.engine,m.market,m.model])}>
        <CardHeader title={label(m.surface)} description={`${m.engine} · ${m.model??"Model unrecorded"} · ${m.market} · ${m.runs} observations · ${m.cases} distinct prompts · ${m.firstDay} to ${m.lastDay} UTC`}/>
        <dl className="grid gap-4 sm:grid-cols-4">
          <div><dt className="text-small text-muted-foreground">Brand mentioned</dt><dd className="font-data">{m.mentionRate}</dd></div>
          <div><dt className="text-small text-muted-foreground">{m.surface==="workspace_web_search"?"Site among returned sources":"Site cited"}</dt><dd className="font-data">{m.linkRate}</dd></div>
          <div><dt className="text-small text-muted-foreground">Brand recommended</dt><dd className="font-data">{m.recommendationRate}</dd></div>
          <div><dt className="text-small text-muted-foreground">Fan-out evidence available</dt><dd className="font-data">{m.fanoutEvidence}</dd></div>
        </dl>
        <div className="grid gap-4 sm:grid-cols-2"><div><h3 className="font-medium text-small">Top source domains (observations)</h3>
          {m.topDomains.map(([d,n])=><p key={d} className="text-small break-all">{d}: {n}</p>)}</div>
          <div><h3 className="font-medium text-small">Top observed fan-outs</h3>
            {m.topFanouts.length===0 && <p className="text-small text-muted-foreground">None recorded.</p>}
            {m.topFanouts.map(([q,n])=><p key={q} className="text-small break-words">{q}: {n}</p>)}</div></div>
        {m.competitorRates.length>0&&<div className="overflow-x-auto"><h3 className="font-medium text-small">Competitor visibility (paired answer samples only)</h3><p className="text-small text-muted-foreground">Both brands must be explicitly scored in the same answer. These frequencies can overlap; they do not sum to 100%.</p><table className="w-full text-small"><thead><tr><th scope="col" className="text-left">Competitor</th><th scope="col">Our mentions</th><th scope="col">Their mentions</th><th scope="col">Our recs.</th><th scope="col">Their recs.</th></tr></thead><tbody>{m.competitorRates.map(r=><tr className="border-b border-border-soft" key={r.brand}><th scope="row" className="text-left font-normal p-2">{r.brand}</th><td className="text-center">{r.ownMentions}</td><td className="text-center">{r.competitorMentions}</td><td className="text-center">{r.ownRecommendations}</td><td className="text-center">{r.competitorRecommendations}</td></tr>)}</tbody></table></div>}
        {[{title:"Prompt performance",list:m.prompts},{title:"Latest observation days (UTC)",list:m.days}].map(({title,list})=>{
          return <details key={String(title)}><summary className="font-medium text-small">{String(title)}</summary>
            <div className="overflow-x-auto"><table className="w-full text-small"><thead><tr><th scope="col" className="text-left">Prompt / day</th><th scope="col">Runs</th><th scope="col">Mentions</th><th scope="col">Recs.</th><th scope="col">{m.surface==="workspace_web_search"?"Sources":"Citations"}</th></tr></thead>
              <tbody>{list.map(row=><tr key={row.name} className="border-b border-border-soft"><th scope="row" className="text-left font-normal p-2 break-words">{row.name}</th><td className="text-center">{row.runs}</td><td className="text-center">{row.mentions}</td><td className="text-center">{row.recommendations}</td><td className="text-center">{row.links}</td></tr>)}</tbody>
            </table></div></details>;
        })}
      </Card>)}
    </Card>
    <Card><CardHeader title="Campaign timeline" description="Latest 100 release or campaign events. Compare these dates against the Search Console reporting periods."/>
      {campaigns.length===0 && <p className="text-small text-muted-foreground">No campaign events yet.</p>}
      {campaigns.map(c=><article key={c.id} className="border-b border-border-soft pb-3"><p className="text-small text-muted-foreground">{c.occurredAt.toISOString()}</p><h3 className="font-medium">{c.title}</h3><p className="whitespace-pre-wrap text-small break-words">{c.details}</p>{c.url && <a className="text-link text-small break-all" href={c.url} target="_blank" rel="noreferrer">Evidence link</a>}<EditCampaignForm siteId={siteId} eventId={c.id} title={c.title} details={c.details} url={c.url} occurredAt={c.occurredAt.toISOString()} expectedDigest={c.digest}/></article>)}
    </Card>
    <Card><CardHeader title="Recent shared activity" description={viewer.kind === "owner" ? "The latest 30 recorded actions for this site." : "Your latest 30 recorded actions for this site."}/>
      {activity.length === 0 ? <p className="text-small text-muted-foreground">No shared activity recorded yet.</p> : <ul className="divide-y divide-border-soft">
        {activity.map(item => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-small"><div><p className="font-medium">{activityLabels[item.action] ?? item.action}</p><p className="break-all text-muted-foreground">{item.actorEmail}</p></div><time dateTime={item.createdAt.toISOString()} className="text-muted-foreground">{item.createdAt.toISOString()}</time></li>)}
      </ul>}
    </Card>
    <Card><CardHeader title="Recent observations" description="Latest 100 records. Unknown values remain unmeasured."/>
      {rows.slice(0,100).map(row=><article key={row.id} className="border-b border-border-soft pb-3">
        <p className="text-small text-muted-foreground">{row.observedAt.toISOString()} · {label(row.surface)} · {row.engine} · {row.model??"Model unrecorded"} · {row.market}</p>
        <h3 className="font-medium break-words">{row.prompt}</h3>
        {row.caseId&&<p className="text-small text-muted-foreground">Case: {row.caseId} · sample: {row.sampleId}</p>}
        <p className="text-small">Mention: {row.mentioned===null?"Not measured":row.mentioned?"Yes":"No"} · Recommended: {row.recommended===null?"Not measured":row.recommended?"Yes":"No"} · {row.surface==="workspace_web_search"?"Source":"Citation"}: {!row.urlsKnown?"Not measured":row.urls.some(u=>ownLink(u,site.domain))?"Own site found":"Own site not found"}</p>
        <details><summary className="text-small">Evidence</summary>{row.evidenceUrl&&<a className="text-link text-small break-all" href={row.evidenceUrl} target="_blank" rel="noreferrer">Evidence link</a>}<ul className="text-small">{row.urls.map(u=><li className="break-all" key={u}>{u}</li>)}</ul><p className="text-small">Fan-outs: {row.fanoutsKnown?row.fanouts.join(" · ")||"None returned":"Not available"}</p></details>
      </article>)}
    </Card>
    <Card><CardHeader title="Import evidence" description="Data stays in your own PostgreSQL database. No API keys or subscriptions needed for imports."/><ImportForm siteId={siteId} collaborator={viewer.kind === "collaborator"}/></Card>
  </Page>;
}
