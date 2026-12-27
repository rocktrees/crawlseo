import { getViewer, canReadSite, siteWhere } from "@/lib/collaboration/viewer";
import { db } from "@/lib/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { dataAsOf } from "@/lib/data-as-of";
import { EvaluateAlertsButton } from "@/components/sites/evaluate-alerts-button";
import { formatDay } from "@/lib/format";
import { Pill } from "@/components/ui/pill";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Alerts");

/** Names for types whose enum name does not read well. */
const ALERT_LABELS: Record<string, string> = { NOINDEX_SITEWIDE: "Most pages are noindex" };

/** TRAFFIC_DROP reads "Traffic drop": a name in sentence case. */
function alertLabel(type: string): string {
  if (ALERT_LABELS[type]) return ALERT_LABELS[type];
  const words = type.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface Props {
  params: Promise<{ siteId: string }>;
}

export default async function AlertsPage({ params }: Props) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId, ...(viewer.kind === "collaborator" && { AND: [siteWhere(viewer)] }) },
    select: { userId: true, domain: true, gscProperty: true },
  });
  if (!site || !canReadSite(viewer, siteId, site)) redirect("/sites");

  // Rendering only reads: the default alerts are added when the site is added
  // and before each evaluation (lib/alerts/evaluate.ts), never here.
  const alerts = await db.alert.findMany({
    where: { userId: site.userId, siteId },
    orderBy: { type: "asc" },
    select: { id: true, type: true, lastFired: true, enabled: true, config: viewer.kind === "owner" },
  });

  return (
    <div>
      <PageHeader
        title="Alerts"
        description="Rules for traffic drops, position changes, crawl health, mostly noindex sites and vitals."
        slot={{ kind: "as-of", date: await dataAsOf.gsc(siteId) }}
        actions={viewer.kind === "owner" ? <EvaluateAlertsButton siteId={siteId} /> : undefined}
      >
        {viewer.kind === "owner" && <p className="text-small text-muted-foreground">
          Checked after each GSC or Bing sync, after each crawl and when you click Evaluate now. Fired alerts show here
          and go to your{" "}
          <Link href="/settings#webhook" className="text-link">
            alert webhook
          </Link>{" "}
          and{" "}
          <Link href="/settings#email" className="text-link">
            email
          </Link>{" "}
          if you set them up.
        </p>}
      </PageHeader>

      {alerts.length === 0 ? (
        <p className="panel px-5 py-4 text-small text-muted-foreground">
          {viewer.kind === "owner" ? "This site has no alert rules. Click Evaluate now to add the default rules and check them." : "This site has no alert rules."}
        </p>
      ) : (
        <div className="panel divide-y divide-border-soft">
          {alerts.map((a) => (
            <div
              key={a.id}
              className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-small font-medium text-text-strong">
                  {alertLabel(a.type)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {a.lastFired
                    ? `Last fired ${formatDay(a.lastFired, { year: true, time: true })}`
                    : "Never fired"}
                </p>
                {viewer.kind === "owner" && <p className="mt-1 font-data text-[11px] text-muted-foreground">
                  {JSON.stringify(a.config)}
                </p>}
              </div>
              <Pill tone={a.enabled ? "success" : "muted"}>{a.enabled ? "Enabled" : "Off"}</Pill>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
