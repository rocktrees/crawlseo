import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requestAccess } from "./request";
import type { Grant } from "./access";

export type OwnerViewer = { kind: "owner"; user: { id: string; email?: string | null; name?: string | null; image?: string | null } };
export type CollaboratorViewer = { kind: "collaborator"; user: { email: string; name?: string | null; image?: string | null }; subject: string; grant: Grant; allowedSiteIds: string[] };
export type Viewer = OwnerViewer | CollaboratorViewer;

export async function getViewer(): Promise<Viewer | null> {
  const session = await auth();
  if (session?.user?.id) return { kind: "owner", user: { ...session.user, id: session.user.id } };
  const access = await requestAccess();
  if (!access.enabled || !access.identity || !access.grant) return null;
  const grant = access.grant;
  // Explicit site identity/property/owner, no domain wildcard, no future site.
  const sites = await db.site.findMany({
    where: { userId: grant.ownerId, OR: grant.sites.map(s => ({ id: s.id, domain: s.domain, gscProperty: s.gscProperty })) },
    select: { id: true },
  });
  return { kind: "collaborator", user: { email: access.identity.email }, subject: access.identity.subject, grant, allowedSiteIds: sites.map(s => s.id) };
}

export function siteWhere(viewer: Viewer): Prisma.SiteWhereInput {
  return viewer.kind === "owner" ? { userId: viewer.user.id } : {
    userId: viewer.grant.ownerId,
    OR: viewer.grant.sites.filter(s => viewer.allowedSiteIds.includes(s.id)).map(s => ({ id: s.id, domain: s.domain, gscProperty: s.gscProperty })),
  };
}

export function canReadSite(viewer: Viewer | null, siteId: string, site: { userId: string; domain?: string; gscProperty?: string | null }): boolean {
  if (!viewer) return false;
  return viewer.kind === "owner" ? site.userId === viewer.user.id :
    site.userId === viewer.grant.ownerId && viewer.allowedSiteIds.includes(siteId) && viewer.grant.sites.some(g => g.id === siteId && (site.domain === undefined || site.domain === g.domain) && (site.gscProperty === undefined || site.gscProperty === g.gscProperty));
}
