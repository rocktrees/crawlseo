import { cache } from "react";
import type { Metadata } from "next";
import { getViewer, siteWhere } from "@/lib/collaboration/viewer";
import { db } from "@/lib/db";

// Browser tab titles. The root layout adds " · crawlseo" (app/layout.tsx), so
// a site page reads "Keywords · quilltab.app · crawlseo".

/** The site's domain when the signed-in user owns it; null otherwise, so a URL never reveals another user's domain. */
const ownedDomain = cache(async (siteId: string): Promise<string | null> => {
  const viewer = await getViewer();
  if (!viewer) return null;
  const site = await db.site.findFirst({ where: viewer.kind === "owner" ? { id: siteId, userId: viewer.user.id } : { AND: [siteWhere(viewer), { id: siteId }] }, select: { domain: true } });
  return site?.domain ?? null;
});

/** "Page · domain" for a page of one site, or the page name alone when the site is not the user's. */
export async function siteTitle(siteId: string, page: string): Promise<string> {
  const domain = await ownedDomain(siteId);
  return domain ? `${page} · ${domain}` : page;
}

/** generateMetadata for a page under /sites/[siteId]: `export const generateMetadata = siteMetadata("Keywords");` */
export function siteMetadata(page: string) {
  return async function generateMetadata({ params }: { params: Promise<{ siteId: string }> }): Promise<Metadata> {
    const { siteId } = await params;
    return { title: await siteTitle(siteId, page) };
  };
}
