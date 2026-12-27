import type { Prisma } from "@prisma/client";
import type { Viewer, CollaboratorViewer } from "./viewer";
import { accessConfig, findGrant } from "./access";
import { z } from "zod";

/** Lock the exact granted property until the audited mutation commits.
 * An owner moving the site to a different property cannot race this action.
 */
export async function lockGrantedSite(tx: Prisma.TransactionClient, viewer: Viewer, siteId: string) {
  const [site] = await tx.$queryRaw<{ id: string; userId: string; domain: string; gscProperty: string | null }[]>`
    SELECT "id","userId","domain","gscProperty" FROM "Site" WHERE "id" = ${siteId} FOR UPDATE
  `;
  if (!site) return null;
  if (viewer.kind === "owner") return site.userId === viewer.user.id ? site : null;
  const expected = viewer.grant.sites.find(s => s.id === siteId);
  if (!expected || !viewer.allowedSiteIds.includes(siteId) || site.userId !== viewer.grant.ownerId || site.domain !== expected.domain || site.gscProperty !== expected.gscProperty) return null;
  return site;
}

export function audit(tx: Prisma.TransactionClient, viewer: Viewer, siteId: string, action: string, details: Prisma.InputJsonValue) {
  return tx.collaborationAudit.create({ data: {
    siteId, actorEmail: viewer.user.email ?? "(owner)",
    actorSubject: viewer.kind === "owner" ? `owner:${viewer.user.id}` : `cloudflare:${viewer.subject}`,
    action, details,
  }});
}

const scopeSchema = z.object({
  email: z.string().email(), subject: z.string().min(1).max(256),
  ownerId: z.string().min(1), siteId: z.string().min(1), domain: z.string().min(1),
  gscProperty: z.string().min(1),
}).strict();
type SyncScope = z.infer<typeof scopeSchema>;
export function syncScope(viewer: CollaboratorViewer, site: {id:string;userId:string;domain:string;gscProperty:string|null}): SyncScope {
  if (!site.gscProperty) throw new Error("Property missing");
  return {email:viewer.user.email, subject:viewer.subject, ownerId:site.userId, siteId:site.id, domain:site.domain, gscProperty:site.gscProperty};
}

/** Recheck queued delegated jobs just before accessing owner credentials.
 * Existing owner/background jobs have no scope and retain existing behavior.
 */
export function delegatedScopeAllowed(payload: unknown, site: { id: string; userId: string; domain: string; gscProperty: string | null }) {
  if (!payload || typeof payload !== "object" || !("collaborator" in payload)) return true;
  const decoded = scopeSchema.safeParse(payload.collaborator);
  if (!decoded.success) return false;
  const scope = decoded.data;
  const state = accessConfig();
  if (!state.enabled || !state.config) return false;
  const grant = findGrant(state.config, {email:scope.email, subject:scope.subject});
  return !!grant && grant.ownerId === scope.ownerId && site.userId === scope.ownerId &&
    site.id === scope.siteId && site.domain === scope.domain && site.gscProperty === scope.gscProperty &&
    grant.sites.some(s=>s.id===scope.siteId && s.domain===scope.domain && s.gscProperty===scope.gscProperty);
}
