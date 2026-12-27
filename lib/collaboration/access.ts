import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

const siteGrant = z.object({
  id: z.string().min(1).max(128),
  domain: z.string().min(1).max(253),
  gscProperty: z.string().min(1).max(1024),
}).strict();
const grantSchema = z.object({
  email: z.string().email().transform((v) => v.toLowerCase()),
  ownerId: z.string().min(1).max(128),
  sites: z.array(siteGrant).min(1).max(50),
}).strict();
export type Grant = z.infer<typeof grantSchema>;

export type AccessConfig = {
  issuer: string;
  audience: string;
  origin: string;
  grants: Grant[];
};
export type AccessIdentity = { email: string; subject: string };
export type AccessState = { enabled: false } | { enabled: true; config: AccessConfig | null };

export function accessConfig(env: Record<string, string | undefined> = process.env): AccessState {
  const issuer = env.COLLABORATOR_CF_ISSUER;
  const audience = env.COLLABORATOR_CF_AUDIENCE;
  const raw = env.COLLABORATOR_GRANTS_JSON;
  if (issuer === undefined && audience === undefined && raw === undefined) return { enabled: false };
  try {
    // Only Cloudflare's team host, never a value taken from the token.
    if (!issuer || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) throw Error();
    if (!audience || !/^[a-f0-9]{64}$/.test(audience)) throw Error();
    const origin = new URL(env.NEXTAUTH_URL ?? "").origin;
    if (!origin.startsWith("https://")) throw Error();
    const grants = z.array(grantSchema).max(50).parse(JSON.parse(raw ?? "[]"));
    if (new Set(grants.map(g => g.email)).size !== grants.length) throw Error();
    if (grants.some(g => new Set(g.sites.map(s => s.id)).size !== g.sites.length)) throw Error();
    return { enabled: true, config: { issuer, audience, origin, grants } };
  } catch {
    // A partial/invalid setup fails closed. Never silently leave owner sessions
    // unbound to the edge identity after enabling collaboration.
    return { enabled: true, config: null };
  }
}

export function findGrant(config: AccessConfig, identity: AccessIdentity): Grant | undefined {
  return config.grants.find(g => g.email === identity.email);
}

let remote: { issuer: string; keySet: JWTVerifyGetKey } | undefined;
function remoteKeys(issuer: string): JWTVerifyGetKey {
  if (remote?.issuer !== issuer) {
    remote = { issuer, keySet: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer), { timeoutDuration: 5000 }) };
  }
  return remote.keySet;
}

/**
 * Cloudflare Access application token. No Authorization bearer, cookie, or
 * unsigned authentication email header is accepted. JWKS is pinned to config.
 * Identity is evaluated each request; no collaborator session cookie is minted.
 */
export async function verifyAccess(
  header: string | null,
  config: AccessConfig,
  keySet: JWTVerifyGetKey = remoteKeys(config.issuer),
  now = new Date(),
): Promise<AccessIdentity | null> {
  if (!header || header.length > 16384 || !/^[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+$/.test(header)) return null;
  try {
    const { payload } = await jwtVerify(header, keySet, {
      issuer: config.issuer,
      audience: config.audience,
      algorithms: ["RS256"],
      requiredClaims: ["iss", "aud", "iat", "exp", "sub", "email", "type"],
      currentDate: now,
      maxTokenAge: "24h",
      clockTolerance: 0,
    });
    // App-only tokens with one exact audience; reject service/non-user tokens.
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (aud.length !== 1 || aud[0] !== config.audience || payload.type !== "app") return null;
    if (typeof payload.sub !== "string" || !payload.sub.trim() || payload.sub.length > 256) return null;
    if (typeof payload.iat !== "number" || typeof payload.exp !== "number" || payload.exp <= payload.iat || payload.exp - payload.iat > 86400) return null;
    const email = z.string().email().max(320).safeParse(payload.email);
    if (!email.success) return null;
    return { email: email.data.toLowerCase(), subject: payload.sub };
  } catch { return null; }
}

export function isAllowedOrigin(origin: string | null, config: AccessConfig): boolean {
  return origin === config.origin;
}
