import { getViewer, siteWhere } from "@/lib/collaboration/viewer";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { APP_VERSION } from "@/lib/version";
import { availableUpdate } from "@/lib/update-check";
import { cloudHintsEnabled } from "@/lib/cloud-hints";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const sites = await db.site.findMany({
    where: siteWhere(viewer),
    select: { id: true, domain: true },
    orderBy: { domain: "asc" },
  });

  // Latest day of Search Console data per site, for the sidebar status block.
  const latest = sites.length
    ? await db.page.groupBy({
        by: ["siteId"],
        where: { siteId: { in: sites.map((s) => s.id) } },
        _max: { date: true },
      })
    : [];
  const dataThrough = Object.fromEntries(
    latest.map((row) => [row.siteId, row._max.date?.toISOString().slice(0, 10) ?? null])
  );

  return (
    <AppShell
      email={viewer.user.email}
      name={viewer.user.name}
      image={viewer.user.image}
      version={APP_VERSION}
      update={availableUpdate()}
      sites={sites.map((s) => ({ ...s, dataThrough: dataThrough[s.id] ?? null }))}
      showCloudPromo={viewer.kind === "owner" && cloudHintsEnabled()}
      collaborator={viewer.kind === "collaborator"}
    >
      {children}
    </AppShell>
  );
}
