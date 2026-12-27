import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import type { CollaboratorViewer } from "./viewer";
import { audit, delegatedScopeAllowed, lockGrantedSite, syncScope } from "./mutations";

const site={id:"allowed",userId:"owner",domain:"example.com",gscProperty:"sc-domain:example.com"};
const grant={ownerId:site.userId,email:"reader@example.com",sites:[{id:site.id,domain:site.domain,gscProperty:site.gscProperty}]};
const viewer:CollaboratorViewer={kind:"collaborator",user:{email:grant.email},subject:"verified-actor",grant,allowedSiteIds:[site.id]};
const scope=()=>({collaborator:syncScope(viewer,site)});
const env=()=>{
 vi.stubEnv("COLLABORATOR_CF_ISSUER","https://example.cloudflareaccess.com");
 vi.stubEnv("COLLABORATOR_CF_AUDIENCE","a".repeat(64));
 vi.stubEnv("NEXTAUTH_URL","https://seo.example.com");
 vi.stubEnv("COLLABORATOR_GRANTS_JSON",JSON.stringify([grant]));
};
beforeEach(env);
afterEach(()=>vi.unstubAllEnvs());
describe("queued collaborator authority",()=>{
 it("permits only current exact owner/property",()=>{
   expect(delegatedScopeAllowed(scope(),site)).toBe(true);
   for(const changed of [{...site,id:"other"},{...site,userId:"other"},{...site,domain:"other.com"},{...site,gscProperty:"sc-domain:other.com"},{...site,gscProperty:null}]) expect(delegatedScopeAllowed(scope(),changed)).toBe(false);
 });
 it("denies revoked, malformed, disabled or altered grants",()=>{
   expect(delegatedScopeAllowed({collaborator:[]},site)).toBe(false);
   expect(delegatedScopeAllowed({collaborator:{...scope().collaborator,subject:""}},site)).toBe(false);
   vi.stubEnv("COLLABORATOR_GRANTS_JSON","[]");
   expect(delegatedScopeAllowed(scope(),site)).toBe(false);
   vi.stubEnv("COLLABORATOR_GRANTS_JSON",JSON.stringify([{...grant,ownerId:"other"}]));
   expect(delegatedScopeAllowed(scope(),site)).toBe(false);
   vi.stubEnv("COLLABORATOR_CF_ISSUER",undefined);
   expect(delegatedScopeAllowed(scope(),site)).toBe(false);
   expect(delegatedScopeAllowed(null,site)).toBe(true);
 });
});
describe("transactional site lock and attribution",()=>{
 const create=vi.fn();
 const query=vi.fn();
 const tx={$queryRaw:query,collaborationAudit:{create}} as unknown as Prisma.TransactionClient;
 it("locks the current site and rejects cross-owner or moved grants",async()=>{
   query.mockResolvedValue([site]);
   expect(await lockGrantedSite(tx,viewer,site.id)).toEqual(site);
   expect(query.mock.calls[0][0].join("")).toContain("FOR UPDATE");
   for(const result of [[],[{...site,userId:"other"}],[{...site,gscProperty:"sc-domain:other.com"}],[{...site,domain:"other.com"}]]){
      query.mockResolvedValueOnce(result);
      expect(await lockGrantedSite(tx,viewer,site.id)).toBeNull();
   }
   query.mockResolvedValueOnce([site]);
   expect(await lockGrantedSite(tx,{...viewer,allowedSiteIds:[]},site.id)).toBeNull();
 });
 it("attributes writes to the independently verified actor, not the property owner",async()=>{
   await audit(tx,viewer,site.id,"campaign.edit",{eventId:"event"});
   expect(create).toHaveBeenCalledWith({data:{siteId:site.id,actorEmail:grant.email,actorSubject:"cloudflare:verified-actor",action:"campaign.edit",details:{eventId:"event"}}});
 });
});
