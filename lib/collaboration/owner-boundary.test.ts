import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const { rawAuth, allowIdentity, access, authHandler, authOptions, getKeys, listGSCProperties }=vi.hoisted(()=>({
 rawAuth:vi.fn(),allowIdentity:vi.fn(),access:vi.fn(),authHandler:vi.fn(),authOptions:vi.fn(),getKeys:vi.fn(),listGSCProperties:vi.fn(),
}));
vi.mock("next-auth",()=>({default:(options:unknown)=>{authOptions(options);return {auth:rawAuth,handlers:{GET:authHandler,POST:authHandler},signIn:vi.fn(),signOut:vi.fn()};}}));
vi.mock("next-auth/providers/google",()=>({default:()=>({})}));
vi.mock("@auth/prisma-adapter",()=>({PrismaAdapter:()=>({})}));
vi.mock("@/lib/db",()=>({db:{}}));
vi.mock("./request",()=>({ownerIdentityAllowed:allowIdentity,requestAccess:access}));
vi.mock("@/lib/registration",()=>({isSignInAllowed:vi.fn(async()=>true)}));
vi.mock("@/lib/google/token-store",()=>({storeSignInTokens:vi.fn()}));
vi.mock("@/lib/google/profile",()=>({syncGoogleProfile:vi.fn()}));
vi.mock("@/lib/api-keys",()=>({apiKeyStatus:getKeys,API_KEY_PROVIDERS:["dataforseo"]}));
vi.mock("@/lib/google",()=>({listGSCProperties,ReauthRequiredError:class extends Error{}}));

const session={user:{email:"owner@example.com",id:"owner-user"}};
const owner={email:session.user.email,subject:"owner-sub"};
const collaborator={email:"reader@example.com",subject:"reader-sub"};
vi.stubEnv("SKIP_ENV_VALIDATION","1");
const {auth}=await import("@/lib/auth");
const authRoute=await import("@/app/api/auth/[...nextauth]/route");
const keysRoute=await import("@/app/api/user/api-keys/route");
const gscPropertiesRoute=await import("@/app/api/gsc/properties/route");

beforeEach(()=>{
 rawAuth.mockReset().mockResolvedValue(session);
 allowIdentity.mockReset().mockResolvedValue(false);
 access.mockReset().mockResolvedValue({enabled:true,identity:collaborator,grant:{email:collaborator.email}});
 authHandler.mockReset().mockResolvedValue(new Response("owner-session"));
 getKeys.mockReset();
 listGSCProperties.mockReset();
});
describe("owner session and credential isolation with collaborator identity",()=>{
 it("refuses stale owner app session on the collaborator request",async()=>{
   expect(await auth()).toBeNull();
   expect(rawAuth).not.toHaveBeenCalled();
   expect((await keysRoute.GET()).status).toBe(401);
   expect((await gscPropertiesRoute.GET()).status).toBe(401);
   expect(getKeys).not.toHaveBeenCalled();
   expect(listGSCProperties).not.toHaveBeenCalled();
 });
 it("refuses direct Auth.js session and sign-in API access for collaborator",async()=>{
   for(const path of ["/api/auth/session","/api/auth/signin","/api/auth/callback/google"]){
     const req=new Request("https://seo.example.com"+path) as NextRequest;
     expect((await authRoute.GET(req)).status).toBe(401);
     expect((await authRoute.POST(req)).status).toBe(401);
   }
   expect(authHandler).not.toHaveBeenCalled();
 });
 it("blocks direct credentials and Auth.js session endpoint for removed grants even with a stale owner cookie",async()=>{
   access.mockResolvedValue({enabled:true,identity:collaborator,grant:undefined});
   expect((await authRoute.GET(new Request("https://seo.example.com/api/auth/session") as NextRequest)).status).toBe(401);
   expect((await keysRoute.GET()).status).toBe(401);
   expect(authHandler).not.toHaveBeenCalled();
 });
 it("preserves a verified owner account's existing session and credentials API",async()=>{
   allowIdentity.mockResolvedValue(true);
   access.mockResolvedValue({enabled:true,identity:owner,grant:undefined});
   getKeys.mockResolvedValue({providers:[]});
   listGSCProperties.mockResolvedValue([{siteUrl:"sc-domain:example.com"}]);
   expect(await auth()).toEqual(session);
   expect((await authRoute.GET(new Request("https://seo.example.com/api/auth/session") as NextRequest)).status).toBe(200);
   expect((await keysRoute.GET()).status).toBe(200);
   expect((await gscPropertiesRoute.GET()).status).toBe(200);
   expect(listGSCProperties).toHaveBeenCalledWith(session.user.id);
 });
});
