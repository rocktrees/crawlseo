import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { siteMetadata } from "@/lib/page-title";
import { summarize, surfaceLabel, ownLink } from "@/lib/aeo/metrics";
import type { Surface } from "@/lib/aeo/evidence";
import { ImportForm } from "./import-form";

export const generateMetadata = siteMetadata("AEO & campaigns");
const label = (s: string) => surfaceLabel[s as Surface] ?? s;

export default async function AeoPage({ params }: { params: Promise<{ siteId: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) redirect("/login");
  const {siteId} = await params;
  const site = await db.site.findFirst({ where: { id: siteId, userId }, select: { domain: true } });
  if (!site) redirect("/sites");
  const [rows, campaigns] = await Promise.all([
    db.aeoObservation.findMany({ where: { siteId }, orderBy: [{ observedAt: "desc" },{id:"desc"}], take: 5000 }),
    db.campaignEvent.findMany({ where: { siteId }, orderBy: [{ occurredAt:"desc" },{id:"desc"}], take: 100 }),
  ]);
  const metrics = summarize(rows,site.domain);
  return <Page header={{title:"AEO & campaigns", description:"Track synthetic tests, observed citations and release history without conflating them with real Google search traffic.", slot:{kind:"as-of",date:rows[0]?.observedAt ?? campaigns[0]?.occurredAt ?? null}}}>
    <Card><CardHeader title="Visibility by measurement surface" description="Most recent 5,000 imported observations, grouped by surface, engine and market. Never a consumer ranking or search volume."/>
      {metrics.length === 0 && <p className="text-small text-muted-foreground">No observations imported yet. Google AI Search performance remains on the Overview.</p>}
      {metrics.map(m => <Card variant="inset" key={JSON.stringify([m.surface,m.engine,m.market])}>
        <CardHeader title={label(m.surface)} description={`${m.engine} · ${m.market} · ${m.runs} observations`}/>
        <dl className="grid gap-4 sm:grid-cols-3">
          <div><dt className="text-small text-muted-foreground">Brand mentioned</dt><dd className="font-data">{m.mentionRate}</dd></div>
          <div><dt className="text-small text-muted-foreground">{m.surface==="workspace_web_search"?"Site among returned sources":"Site cited"}</dt><dd className="font-data">{m.linkRate}</dd></div>
          <div><dt className="text-small text-muted-foreground">Fan-out evidence available</dt><dd className="font-data">{m.fanoutEvidence}</dd></div>
        </dl>
        <div className="grid gap-4 sm:grid-cols-2"><div><h3 className="font-medium text-small">Top source domains (observations)</h3>
          {m.topDomains.map(([d,n])=><p key={d} className="text-small break-all">{d}: {n}</p>)}</div>
          <div><h3 className="font-medium text-small">Top observed fan-outs</h3>
            {m.topFanouts.length===0 && <p className="text-small text-muted-foreground">None recorded.</p>}
            {m.topFanouts.map(([q,n])=><p key={q} className="text-small break-words">{q}: {n}</p>)}</div></div>
        {[{title:"Prompt performance",list:m.prompts},{title:"Latest observation days (UTC)",list:m.days}].map(({title,list})=>{
          return <details key={String(title)}><summary className="font-medium text-small">{String(title)}</summary>
            <div className="overflow-x-auto"><table className="w-full text-small"><thead><tr><th scope="col" className="text-left">Prompt / day</th><th scope="col">Runs</th><th scope="col">Mentions</th><th scope="col">{m.surface==="workspace_web_search"?"Sources":"Citations"}</th></tr></thead>
              <tbody>{list.map(row=><tr key={row.name} className="border-b border-border-soft"><th scope="row" className="text-left font-normal p-2 break-words">{row.name}</th><td className="text-center">{row.runs}</td><td className="text-center">{row.mentions}</td><td className="text-center">{row.links}</td></tr>)}</tbody>
            </table></div></details>;
        })}
      </Card>)}
    </Card>
    <Card><CardHeader title="Campaign timeline" description="Latest 100 release or campaign events. Compare these dates against the Search Console reporting periods."/>
      {campaigns.length===0 && <p className="text-small text-muted-foreground">No campaign events yet.</p>}
      {campaigns.map(c=><article key={c.id} className="border-b border-border-soft pb-3"><p className="text-small text-muted-foreground">{c.occurredAt.toISOString()}</p><h3 className="font-medium">{c.title}</h3><p className="whitespace-pre-wrap text-small break-words">{c.details}</p>{c.url && <a className="text-link text-small break-all" href={c.url} target="_blank" rel="noreferrer">Evidence link</a>}</article>)}
    </Card>
    <Card><CardHeader title="Recent observations" description="Latest 100 records. Unknown values remain unmeasured."/>
      {rows.slice(0,100).map(row=><article key={row.id} className="border-b border-border-soft pb-3">
        <p className="text-small text-muted-foreground">{row.observedAt.toISOString()} · {label(row.surface)} · {row.engine} · {row.market}</p>
        <h3 className="font-medium break-words">{row.prompt}</h3>
        <p className="text-small">Mention: {row.mentioned===null?"Not measured":row.mentioned?"Yes":"No"} · {row.surface==="workspace_web_search"?"Source":"Citation"}: {!row.urlsKnown?"Not measured":row.urls.some(u=>ownLink(u,site.domain))?"Own site found":"Own site not found"}</p>
        <details><summary className="text-small">Evidence</summary><ul className="text-small">{row.urls.map(u=><li className="break-all" key={u}>{u}</li>)}</ul><p className="text-small">Fan-outs: {row.fanoutsKnown?row.fanouts.join(" · ")||"None returned":"Not available"}</p></details>
      </article>)}
    </Card>
    <Card><CardHeader title="Import evidence" description="Data stays in your own PostgreSQL database. No API keys or subscriptions needed for imports."/><ImportForm siteId={siteId}/></Card>
  </Page>;
}
