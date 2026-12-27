# Shared collaborator access (private self-hosted instance)

Optional, disabled unless the following three environment values are configured on the application and worker together. No new OAuth client, API key, provider account or public registration. The specific Cloudflare Access application must already protect the private host; do not create public routes or trust unsigned email headers. The app uses the signed edge identity **on every request** and never gives collaborators an Auth.js database session, user ID, Google token or owner impersonation.

- `COLLABORATOR_CF_ISSUER`: exact team issuer, e.g. `https://your-team.cloudflareaccess.com`.
- `COLLABORATOR_CF_AUDIENCE`: exact 64-character lowercase app-specific audience from Cloudflare Access.
- `COLLABORATOR_GRANTS_JSON`: explicit records for approved identities and only the already shared site IDs, exact domains, current read-only GSC properties and existing owner ID.
- `NEXTAUTH_URL`: canonical HTTPS origin of this dashboard, used for collaborator mutation CSRF checks.

Example, **not actual deployment values**:

```json
[{"email":"collaborator@example.org","ownerId":"owner-fixture","sites":[{"id":"site-fixture","domain":"example.org","gscProperty":"sc-domain:example.org"}]}]
```

Enabled mode requires all owner browser sessions to match the signed edge identity's email; the owner's existing Google app OAuth stays unchanged. There is no collaborator OAuth consent or second Google Search Console connection. Unknown identities, unsigned headers, service tokens, invalid issuer/signature/audience, expired/future-issued tokens and invalid configuration fail closed. RS256 public signing keys are fetched only from the configured team's official endpoint. Use the official [token validation guide](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/). Use Cloudflare's approved browser Access sign-in and remove unauthorized identities in the Cloudflare Access app. Do not expose the dashboard directly or add private keys to configuration.

## Capability boundary

Collaborators get the existing stored report views (Overview including native Google AI data, keywords, pages, AEO/campaigns, crawl, vitals, opportunities, saved keywords read-only, alerts read-only), report exports, and the GSC sync button. DataForSEO live research, payment, owner settings, API keys, user/MCP/account management, add/edit/delete sites, connection settings, property changes, saved keyword mutations, direct crawl/vitals/index/alert operations and Business Hub status imports remain owner-only.

GSC sync takes only one whitelisted site ID. It queues the existing read-only owner-authorized operation; no Google access token or property override reaches the collaborator. Each delegated request is audited in the same DB transaction with the actor, exact site and job ID, and a five-minute per-actor/site cooldown limits repeats. An active owner/scheduled job is not altered. The worker rechecks the grant and exact site owner/domain/property before using its connection. The delegated sync chains Google AI sync with the same scope; it does not trigger alert notification delivery. Existing owner and scheduled sync/alert behavior is unchanged. A running request may finish after revocation; queued scoped jobs fail if the grant has been withdrawn or property changed.

Collaborators can add AEO evidence/campaigns and update existing campaign fields with an optimistic version check. AEO imports keep original validation and duplicate detection, but collaborator Business Hub connection status imports are denied. Each import records actor and exact inserted item IDs; edits preserve prior/next values. Audit records are read-only, private and tied to the scoped site. No raw tokens are stored in the audit. Deleting a site (owner only) cascades its records including audit; backup retention applies as normal.

## Release and revoke

1. Back up the existing database and verify restorable before adding the new migration. It creates one audit table; no site ownership or Google token data migration.
2. Enable only after checking the exact current Cloudflare Access issuer/audience and all intended site IDs, property values and owner ID. Add the three config values to both deployments and keep registration disabled. Keep credentials unchanged. Do not add a wildcard, route around Access, or expose the cluster.
3. Test from actual owner and collaborator browser accounts separately. Owner settings must work for owner and deny collaborator; verify all shared reports, edit a legitimately approved campaign and queue an explicitly authorized sync. No test records on production by default.
4. Revoke first at the Cloudflare Access policy, then remove the exact grant from configuration and restart both deployments. Leave issuer/audience configured with an empty JSON array to continue binding owner sessions. Newly received requests and not-yet-started scoped jobs deny; previously cached browser content cannot be retroactively withdrawn. For rollback return to the previous app/worker image while keeping the additive audit table and backup, and remove the collaborator's Access policy before reverting to the owner-only deployment.

No paid provider services are introduced.
