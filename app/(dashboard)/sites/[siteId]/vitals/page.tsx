import { getViewer, canReadSite, siteWhere } from "@/lib/collaboration/viewer";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { VitalsButton, IndexCheckButton } from "@/components/sites/action-buttons";
import { VitalsTable } from "@/components/sites/vitals-table";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Core Web Vitals");

interface Props {
  params: Promise<{ siteId: string }>;
}

export default async function VitalsPage({ params }: Props) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId, ...(viewer.kind === "collaborator" && { AND: [siteWhere(viewer)] }) },
    select: { userId: true, domain: true, gscProperty: true },
  });
  if (!site || !canReadSite(viewer, siteId, site)) redirect("/sites");

  const reports = await db.vitalsReport.findMany({
    where: { siteId },
    orderBy: { date: "desc" },
    take: 40,
  });

  return (
    <div>
      <PageHeader
        title="Core Web Vitals"
        description={viewer.kind === "owner" ? "PageSpeed Insights lab data for your top pages. Set GOOGLE_PAGESPEED_KEY for a higher quota." : "Stored PageSpeed Insights lab data for this site."}
        slot={{ kind: "as-of", date: reports[0]?.date ?? null }}
        actions={viewer.kind === "owner" ? <VitalsButton siteId={siteId} /> : undefined}
      />

      {reports.length === 0 ? (
        <EmptyState
          illustration="empty-vitals"
          title="No vitals yet"
          description={viewer.kind === "owner" ? "Run a check on your top landing pages (mobile Lighthouse)." : "Results will appear here after the workspace owner runs a check."}
        />
      ) : (
        <VitalsTable
          rows={reports.map((r) => ({
            id: r.id,
            url: r.url,
            perfScore: r.perfScore,
            lcp: r.lcp,
            cls: r.cls,
            inp: r.inp,
            ttfb: r.ttfb,
            date: r.date.toISOString(),
          }))}
        />
      )}

      {viewer.kind === "owner" && <div className="panel mt-6 p-5">
        <h2 className="text-[15px] leading-5 font-semibold">Index coverage</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Live URL Inspection for top pages (uses your GSC OAuth token)
        </p>
        <IndexCheckButton siteId={siteId} />
      </div>}
    </div>
  );
}
