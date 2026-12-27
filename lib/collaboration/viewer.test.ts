import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, findMany, requestAccess } = vi.hoisted(()=>({auth:vi.fn(),findMany:vi.fn(),requestAccess:vi.fn()}));
vi.mock("@/lib/auth",()=>({auth}));
vi.mock("@/lib/db",()=>({db:{site:{findMany}}}));
vi.mock("./request",()=>({requestAccess}));
import { canReadSite, getViewer, siteWhere } from "./viewer";

const sites=[{id:"allowed",domain:"example.com",gscProperty:"sc-domain:example.com"},{id:"moved",domain:"example.org",gscProperty:"sc-domain:example.org"}];
const grant={ownerId:"owner",email:"reader@example.com",sites};
beforeEach(()=>{
 vi.resetAllMocks();
 auth.mockResolvedValue(null);
 requestAccess.mockResolvedValue({enabled:true,identity:{email:grant.email,subject:"verified-sub"},grant});
 findMany.mockResolvedValue([{id:"allowed"}]);
});
describe("viewer scope",()=>{
 it("retains owner account identity without granting another owner's sites",async()=>{
   auth.mockResolvedValue({user:{id:"owner",email:"owner@example.com"}});
   const viewer=(await getViewer())!;
   expect(viewer).toMatchObject({kind:"owner",user:{id:"owner"}});
   expect(siteWhere(viewer)).toEqual({userId:"owner"});
   expect(canReadSite(viewer,"allowed",{userId:"not-owner"})).toBe(false);
   expect(findMany).not.toHaveBeenCalled();
 });
 it("uses separate collaborator identity and requires exact site owner/domain/property",async()=>{
   const viewer=(await getViewer())!;
   expect(viewer).toMatchObject({kind:"collaborator",user:{email:grant.email},subject:"verified-sub",allowedSiteIds:["allowed"]});
   expect(viewer.user).not.toHaveProperty("id");
   expect(findMany).toHaveBeenCalledWith({where:{userId:"owner",OR:sites},select:{id:true}});
   expect(siteWhere(viewer)).toEqual({userId:"owner",OR:[sites[0]]});
   expect(canReadSite(viewer,"allowed",{userId:"owner",domain:"example.com",gscProperty:"sc-domain:example.com"})).toBe(true);
   for(const [id,site] of [
     ["new-site",{userId:"owner"}],["moved",{userId:"owner"}],["allowed",{userId:"other-owner"}],["allowed",{userId:"owner",domain:"moved.com"}],["allowed",{userId:"owner",gscProperty:"sc-domain:moved.com"}],
   ] as [string,{userId:string;domain?:string;gscProperty?:string}][]) expect(canReadSite(viewer,id,site)).toBe(false);
 });
 it("denies unauthenticated or an authenticated edge identity without a current grant",async()=>{
   for(const access of [{enabled:false},{enabled:true,identity:null,grant},{enabled:true,identity:{email:grant.email,subject:"verified-sub"},grant:undefined}]){
     requestAccess.mockResolvedValue(access);
     expect(await getViewer()).toBeNull();
   }
   expect(findMany).not.toHaveBeenCalled();
   expect(canReadSite(null,"allowed",{userId:"owner"})).toBe(false);
 });
});
