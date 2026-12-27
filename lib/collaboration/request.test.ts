import { beforeEach, describe, expect, it, vi } from "vitest";

const { headers, verifyAccess, accessConfig, findGrant } = vi.hoisted(()=>({
  headers:vi.fn(),verifyAccess:vi.fn(),accessConfig:vi.fn(),findGrant:vi.fn(),
}));
vi.mock("next/headers",()=>({headers}));
vi.mock("./access",()=>({verifyAccess,accessConfig,findGrant}));
import { collaboratorOriginAllowed, ownerIdentityAllowed, requestAccess } from "./request";

const config={issuer:"https://example.cloudflareaccess.com",audience:"a".repeat(64),origin:"https://seo.example.com",grants:[{email:"reader@example.com"}]};
const owner={email:"owner@example.com",subject:"owner-sub"};
const collaborator={email:"reader@example.com",subject:"reader-sub"};

beforeEach(()=>{
  vi.resetAllMocks();
  accessConfig.mockReturnValue({enabled:true,config});
  headers.mockResolvedValue(new Headers({"cf-access-jwt-assertion":"signed-value",origin:config.origin}));
  verifyAccess.mockResolvedValue(collaborator);
  findGrant.mockImplementation((_config,identity)=>identity.email===collaborator.email?config.grants[0]:undefined);
});
describe("request identity boundary",()=>{
  it("ignores unsigned identity, Authorization and cookie headers",async()=>{
    headers.mockResolvedValue(new Headers({"cf-access-authenticated-user-email":"owner@example.com",authorization:"Bearer fake",cookie:"CF_Authorization=fake"}));
    verifyAccess.mockResolvedValue(null);
    expect(await ownerIdentityAllowed(owner.email)).toBe(false);
    expect(await collaboratorOriginAllowed()).toBe(false);
    expect(verifyAccess).toHaveBeenCalledWith(null,config);
  });
  it("requires signed edge identity to match the owner account",async()=>{
    verifyAccess.mockResolvedValue(owner);
    expect(await ownerIdentityAllowed("OWNER@EXAMPLE.COM")).toBe(true);
    expect(await ownerIdentityAllowed("other@example.com")).toBe(false);
    expect(await ownerIdentityAllowed(null)).toBe(false);
  });
  it("denies owner identity for collaborator even if a matching app session exists",async()=>{
    expect(await ownerIdentityAllowed(owner.email)).toBe(false);
    expect(await ownerIdentityAllowed(collaborator.email)).toBe(false);
    expect((await requestAccess()).enabled).toBe(true);
  });
  it("requires exact origin for collaborator writes",async()=>{
    expect(await collaboratorOriginAllowed()).toBe(true);
    for(const origin of ["https://evil.example","null","https://seo.example.com.attacker.example"]){
      headers.mockResolvedValue(new Headers({"cf-access-jwt-assertion":"signed-value",origin}));
      expect(await collaboratorOriginAllowed()).toBe(false);
    }
    headers.mockResolvedValue(new Headers({"cf-access-jwt-assertion":"signed-value"}));
    expect(await collaboratorOriginAllowed()).toBe(false);
  });
  it("preserves owner auth when disabled and fails closed when misconfigured",async()=>{
    accessConfig.mockReturnValue({enabled:false});
    expect(await ownerIdentityAllowed(owner.email)).toBe(true);
    expect(await collaboratorOriginAllowed()).toBe(false);
    expect(headers).not.toHaveBeenCalled();
    accessConfig.mockReturnValue({enabled:true,config:null});
    expect(await ownerIdentityAllowed(owner.email)).toBe(false);
    expect(await collaboratorOriginAllowed()).toBe(false);
  });
});
