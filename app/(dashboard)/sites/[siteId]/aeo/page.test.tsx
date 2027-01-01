import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Viewer } from "@/lib/collaboration/viewer";

const state = vi.hoisted(() => ({
  viewer: null as Viewer | null,
  db: {
    site: { findFirst: vi.fn() },
    aeoObservation: { findMany: vi.fn() },
    campaignEvent: { findMany: vi.fn() },
    aeoAggregate: { findMany: vi.fn() },
    seoAction: { findMany: vi.fn() },
    collaborationAudit: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/collaboration/viewer", () => ({
  getViewer: async () => state.viewer,
  siteWhere: (viewer: Viewer) => viewer.kind === "owner" ? { userId: viewer.user.id } : {
    userId: viewer.grant.ownerId, OR: viewer.grant.sites.map(s => ({ id: s.id, domain: s.domain, gscProperty: s.gscProperty })),
  },
}));
vi.mock("@/lib/db", () => ({ db: state.db }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`redirect:${url}`); },
}));
vi.mock("@/lib/page-title", () => ({ siteMetadata: () => undefined }));
vi.mock("./actions", () => ({
  editCampaign: vi.fn(async () => ({ message: "", error: false })),
  importAeo: vi.fn(async () => ({ message: "", error: false })),
}));

vi.mock("./queue-actions", () => ({
  trackGap: vi.fn(async()=>({message:"",error:false})),
  updateSeoAction: vi.fn(async()=>({message:"",error:false})),
}));

const { default: AeoPage } = await import("./page");
const date = new Date("2026-12-26T18:00:00Z");
const siteGrant = { id: "site-a", domain: "a.example", gscProperty: "sc-domain:a.example" };
const grant = { email: "collaborator@example.test", ownerId: "owner-1", sites: [siteGrant] };
function collaborator(): Viewer {
  return { kind: "collaborator", user: { email: grant.email }, subject: "subject-1", grant, allowedSiteIds: ["site-a"] };
}
const render = async (siteId = "site-a") => renderToStaticMarkup(await AeoPage({ params: Promise.resolve({ siteId }) }));

beforeEach(() => {
  vi.clearAllMocks();
  state.viewer = collaborator();
  state.db.site.findFirst.mockResolvedValue({ domain: "a.example" });
  state.db.aeoObservation.findMany.mockResolvedValue([]);
  state.db.aeoAggregate.findMany.mockResolvedValue([]);
  state.db.seoAction.findMany.mockResolvedValue([]);
  state.db.campaignEvent.findMany.mockResolvedValue([{ id:"campaign-a", digest:"a".repeat(64), title:"Guide launch", details:"A new guide", occurredAt:date, url:null }]);
  state.db.collaborationAudit.findMany.mockResolvedValue([{ id:"audit-a", createdAt:date, action:"campaign.edit", actorEmail:grant.email }]);
});

describe("shared AEO report UI", () => {
  it("scopes activity to the collaborator and offers versioned edit forms", async () => {
    const html = await render();
    expect(state.db.site.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [{ userId:grant.ownerId, OR:[siteGrant] }, { id:"site-a" }] } }));
    expect(state.db.collaborationAudit.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where:{ siteId:"site-a", actorSubject:"cloudflare:subject-1" },
      select:{id:true,actorEmail:true,action:true,createdAt:true},take:30,
    }));
    expect(html).toContain("Edit campaign event");
    expect(html).toContain('name="expectedDigest"');
    expect(html).toContain('value="'+ "a".repeat(64) + '"');
    expect(html).toContain("Your latest 30 recorded actions for this site.");
    expect(html).toContain("Campaign edit");
    expect(html).toContain("Business Hub imports are restricted to the owner.");
    expect(html).not.toContain("manual_authorized");
  });

  it("shows an owner all site activity and owner-only Business Hub import example", async () => {
    state.viewer = { kind: "owner", user: { id: "owner-1", email: "owner@example.test" } };
    const html = await render();
    expect(state.db.collaborationAudit.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where:{siteId:"site-a"},select:{id:true,actorEmail:true,action:true,createdAt:true},take:30,
    }));
    expect(html).toContain("The latest 30 recorded actions for this site.");
    expect(html).toContain("manual_authorized");
  });

  it("redirects before querying any report on an unshared site", async () => {
    state.db.site.findFirst.mockResolvedValue(null);
    await expect(render("other-site")).rejects.toThrow("redirect:/sites");
    expect(state.db.aeoObservation.findMany).not.toHaveBeenCalled();
    expect(state.db.campaignEvent.findMany).not.toHaveBeenCalled();
    expect(state.db.aeoAggregate.findMany).not.toHaveBeenCalled();
    expect(state.db.seoAction.findMany).not.toHaveBeenCalled();
    expect(state.db.collaborationAudit.findMany).not.toHaveBeenCalled();
  });
});
