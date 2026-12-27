import { cache } from "react";
import { headers } from "next/headers";
import { accessConfig, verifyAccess, findGrant } from "./access";

export const requestAccess = cache(async () => {
  const state = accessConfig();
  if (!state.enabled) return { enabled: false as const };
  const config = state.config;
  if (!config) return { enabled: true as const, config: null, identity: null, grant: undefined };
  const identity = await verifyAccess((await headers()).get("cf-access-jwt-assertion"), config);
  return { enabled: true as const, config, identity, grant: identity ? findGrant(config, identity) : undefined };
});

/** Gate every existing owner session and sign-in to its independently verified
 * edge identity while collaboration is enabled. Never impersonate an owner.
 */
export async function ownerIdentityAllowed(email: string | null | undefined): Promise<boolean> {
  const access = await requestAccess();
  if (!access.enabled) return true;
  return !!access.identity && !access.grant && !!email && access.identity.email === email.toLowerCase();
}

export async function collaboratorOriginAllowed() {
  const access = await requestAccess();
  return !!(access.enabled && access.config && access.identity && access.grant && (await headers()).get("origin") === access.config.origin);
}
