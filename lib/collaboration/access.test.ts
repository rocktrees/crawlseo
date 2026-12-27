import { beforeAll, describe, expect, it } from "vitest";
import { generateKeyPair, SignJWT, UnsecuredJWT, type JWTVerifyGetKey, type JWTPayload } from "jose";
import { accessConfig, findGrant, isAllowedOrigin, verifyAccess, type AccessConfig } from "./access";

const grant = {email:"reader@example.com",ownerId:"owner-a",sites:[{id:"site-a",domain:"example.com",gscProperty:"sc-domain:example.com"}]};
const config: AccessConfig = {issuer:"https://example.cloudflareaccess.com",audience:"a".repeat(64),origin:"https://seo.example.com",grants:[grant]};
const now = new Date("2026-12-27T12:00:00Z");
const seconds = now.getTime()/1000;
const validClaims: JWTPayload = {iss:config.issuer,aud:[config.audience],sub:"cf-subject",email:"Reader@EXAMPLE.com",type:"app",iat:seconds-60,exp:seconds+600};
let signer: Awaited<ReturnType<typeof generateKeyPair>>;
let other: Awaited<ReturnType<typeof generateKeyPair>>;
let keys: JWTVerifyGetKey;
beforeAll(async () => {
  signer=await generateKeyPair("RS256");
  other=await generateKeyPair("RS256");
  keys=async()=>signer.publicKey;
});
async function token(overrides: JWTPayload={}, missing?: string, wrongKey=false) {
  const claims={...validClaims,...overrides};
  if(missing) delete claims[missing];
  return new SignJWT(claims).setProtectedHeader({alg:"RS256",kid:"test-key"}).sign(wrongKey?other.privateKey:signer.privateKey);
}
const verify = (value:string|null) => verifyAccess(value,config,keys,now);

describe("Cloudflare Access JWT identity", () => {
  it("verifies the pinned RSA signature and signed identity",async()=>{
    expect(await verify(await token())).toEqual({email:grant.email,subject:"cf-subject"});
  });
  it("rejects a token signed by an unrelated key",async()=>{
    expect(await verify(await token({},undefined,true))).toBeNull();
  });
  it("rejects unsigned, symmetric, malformed, missing and bearer-style headers",async()=>{
    const unsigned=new UnsecuredJWT(validClaims).encode();
    const symmetric=await new SignJWT(validClaims).setProtectedHeader({alg:"HS256"}).sign(new Uint8Array(32));
    for (const value of [unsigned,symmetric,"forged",null,"Bearer "+await token()]) expect(await verify(value)).toBeNull();
  });
  it.each([
    ["expired",{exp:seconds-1}],
    ["wrong audience",{aud:["b".repeat(64)]}],
    ["mixed audiences",{aud:[config.audience,"b".repeat(64)]}],
    ["wrong issuer",{iss:"https://attacker.cloudflareaccess.com"}],
    ["future issued-at",{iat:seconds+1}],
    ["future not-before",{nbf:seconds+1}],
    ["old issuance",{iat:seconds-86401}],
    ["overlong lifetime",{exp:seconds+86401}],
    ["service token",{sub:"",email:"reader@example.com"}],
    ["non-user token",{type:"service"}],
    ["invalid email",{email:"invalid"}],
  ] as [string,JWTPayload][])("rejects %s",async(_name,claims)=>{
    expect(await verify(await token(claims))).toBeNull();
  });
  it.each(["sub","email","type","iat","exp","aud","iss"])("rejects missing %s",async(field)=>{
    expect(await verify(await token({},field))).toBeNull();
  });
  it("does not give an unknown signed identity a grant and removes revoked grants",async()=>{
    const unknown=await verify(await token({email:"unknown@example.com"}));
    expect(unknown).not.toBeNull();
    expect(findGrant(config,unknown!)).toBeUndefined();
    const known=await verify(await token());
    expect(findGrant(config,known!)).toEqual(grant);
    expect(findGrant({...config,grants:[]},known!)).toBeUndefined();
  });
});

describe("collaboration configuration",()=>{
  const env={COLLABORATOR_CF_ISSUER:config.issuer,COLLABORATOR_CF_AUDIENCE:config.audience,NEXTAUTH_URL:config.origin,COLLABORATOR_GRANTS_JSON:JSON.stringify([grant])};
  it("keeps optional collaboration disabled if entirely unconfigured",()=>{
    expect(accessConfig({})).toEqual({enabled:false});
  });
  it("requires the exact Cloudflare team, a pinned audience, HTTPS origin and strict grants",()=>{
    expect(accessConfig(env)).toEqual({enabled:true,config});
    for(const invalid of [
      {...env,COLLABORATOR_CF_ISSUER:"https://attacker.org"},
      {...env,COLLABORATOR_CF_ISSUER:config.issuer+"/path"},
      {...env,COLLABORATOR_CF_AUDIENCE:""},
      {...env,NEXTAUTH_URL:"http://seo.example.com"},
      {...env,COLLABORATOR_GRANTS_JSON:JSON.stringify([{...grant,sites:[]}])},
      {...env,COLLABORATOR_GRANTS_JSON:JSON.stringify([{...grant,role:"owner"}])},
      {...env,COLLABORATOR_GRANTS_JSON:JSON.stringify([grant,{...grant,email:"READER@EXAMPLE.COM"}])},
      {...env,COLLABORATOR_GRANTS_JSON:JSON.stringify([{...grant,sites:[...grant.sites,...grant.sites]}])},
      {COLLABORATOR_CF_ISSUER:config.issuer},
    ]) expect(accessConfig(invalid)).toEqual({enabled:true,config:null});
  });
  it("allows only the exact configured origin",()=>{
    expect(isAllowedOrigin(config.origin,config)).toBe(true);
    for(const spoof of [null,"null","http://seo.example.com","https://seo.example.com.attacker.com",config.origin+":8080",config.origin+"/"]) expect(isAllowedOrigin(spoof,config)).toBe(false);
  });
});
