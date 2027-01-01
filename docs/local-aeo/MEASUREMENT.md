# AEO measurement layer (local fork)

The existing AEO & campaigns page separates several measurements that cannot be added together:

| Surface | Measurement | Source / caveat |
| --- | --- | --- |
| Google generative search | Actual Search Console impressions and clicks | Existing Google AI synchronization and Overview; not duplicated |
| ChatGPT Business Hub | Claim / verification / insight availability status only | Actual official mentions, clicks, profile views and discovery topics stay in Business Hub. No import or extraction of Insight Data pending a permitted interface. A brand-name mention alone is not necessarily counted. Suppressed/blank does not mean zero. |
| Public assistant / official API | Sampled mention, recommendation, source link and competitor frequency | Synthetic, repeated prompts, not consumer impressions; separate surface, engine, model, market |
| Workspace web search | Domains among returned sources | Existing synthetic proxy, never treated as a consumer assistant answer |
| Cloudflare AI Crawl Control | Bot requests, successful/unsuccessful requests | Distinguish verified bots, user-agent classification and possible sampling. Request counts are not human referrals or impressions. |
| PostHog | Attributed sessions and conversion counts | Report consented, deduplicated aggregates; no invented signups, activations or complete coverage. |

## Manual aggregate import (no new subscriptions or credentials)

Open the owner's site in AEO & campaigns and use the existing Evidence JSON import form.
There are four copyable example JSON shapes under **Example import formats**, with all unknown counts set to null.
Use `aggregates`, `observations`, and/or `campaigns` as top-level arrays. Example data is illustrative, never import it as measured evidence.

- The report kind and provider are fixed pairs. `periodStart` and `periodEnd` are inclusive calendar days in the report's time zone; record the time zone and reporting scope (profile, hostname, path, market or attribution filter) in `scope`. `capturedAt` is an ISO timestamp. Provide specific provenance (report, filter, verification status), optionally an authorized evidence link without access tokens.
- For ChatGPT Business Hub, set `captureMethod: "manual_authorized"` and enter only connection/claim status, verification state, business type and insight availability for a single capture day. No metric values, discovery topics, scraping, unofficial endpoints, reverse engineering, raw prompts/conversations, redistribution, public sharing, or commercial redistribution of Insight Data. Do not include identity or contact details. See [Business Hub guide](https://help.openai.com/en/articles/20001635-setting-up-your-business-on-chatgpt) and [Business Hub terms](https://openai.com/policies/businesses-in-chatgpt-terms/). This feature creates no provider account, profile or agent and does not publish agents.
- A null count means not available/unmeasured; zero means a measured zero. A blank or suppressed Business Hub card is unavailable, not zero; its figures are not imported at all. Exact duplicate reports are ignored, and a newer capture supersedes an older report for that identical provider, subject, scope and date window in the UI. Rolling 7/28-day windows are not summed. Audit history is retained.
- The dashboard is private and owner-gated. Use reports only for the owner's analytics. Never export them into a public repository or SEO campaign content. Do not include tokens or private URLs with access keys.

## Comparable synthetic answer measurements

Keep the original 16 campaign prompts intact. Each neutral answer run should use a new conversation, no AutoPal connection/plugin, consistent market/surface and a known model (use `Unknown` if not disclosed). Use fixed case ID and distinct sample ID; the composite site/surface/engine/model/market/case/sample identity is immutable, so reimporting the same run with altered numbers will not double-count. New samples require model, case and sample ID; historical Workspace rows remain unchanged.

Score actual answer evidence: explicit brand mention, recommendation, source URLs observed, and only genuinely visible query fan-outs (null if not exposed). Record each tested competitor's explicit mention and recommendation booleans or null if uncertain. An absent competitor record is not a negative. Pairwise comparisons use the intersection of answers where both our brand and that competitor were measured; rates can overlap and are not required to total 100%. Repeat like-for-like prompt cohorts instead of combining unlike engines, model versions, locales, dates or case mixes. No search volume is inferred. This import/analysis layer does not automate any consumer assistant or incur API cost.

## Free-source adapter plan

Phase 1 is this owner-only import/visualization layer. It incurs no external calls or paid fees. The data model is ready for existing authorized aggregate-only imports, not new API credentials:

- Cloudflare: wire a narrowly scoped existing Analytics Read token to the documented GraphQL [AI Crawl Control API](https://developers.cloudflare.com/ai-crawl-control/reference/graphql-api/) only after availability is verified. Request daily public-host/path aggregates; note classification and sampling. Exclude authenticated app paths. Use existing scheduler semantics for idempotent snapshots, don't alter firewall or bot-train permissions. Free analytics limits and metadata availability depend on the actual zone; no assumption of raw logs.
- PostHog: if the correct project is authorized, aggregate only first-party referral/UTM sessions and consented conversion events with exact definitions. Avoid patient/provider/user-level data, duplicate attribution, and invented labels. Existing PostHog connector can supply checked aggregates, not arbitrary API credentials for the dashboard. Document separate sessions, signups, and activations, and record unavailable when attribution is absent.
- Business Hub: manual authorized connection status only. Insight Data import deliberately disabled. No unofficial API or scrape. If an officially supported interface is published later, re-evaluate provider terms and narrow permission first.

Reference: [Prompting Company measurement method](https://docs.promptingcompany.com/guides/quickstart-guide), [Cloudflare AI traffic metrics](https://developers.cloudflare.com/ai-crawl-control/features/analyze-ai-traffic/).

## Evidence-to-action workflow

The source-gap panel uses the latest observation for each exact prompt, within the same measurement surface, engine, model and market. A newer unmeasured source result never borrows an older measured one. Domain counts deduplicate each prompt and normalize the leading `www.`; they are counts of prompts with other sources where the own-domain link was absent, not audience impressions, market share or necessarily competitors. Explicit brand-without-link samples are prioritized first, followed by repeated other domains. This is a transparent triage heuristic, not predicted search volume or sales.

1. Examine the latest gap alongside the existing Search Console Opportunities page and indexability evidence. Verify whether an existing page meets the search intent before proposing a new one. Other sources may be publications, stores, platforms or competitors; evaluate them rather than assuming outreach is appropriate.
2. Track the opportunity and optionally provide a candidate public page on the same site. The server rechecks the latest evidence under the current site grant and stores the original observation snapshot once. Duplicates do not overwrite the baseline. The review brief is available to copy into an agent; it clears URL query parameters and fragments.
3. Prepare and review a GitHub PR outside the dashboard (source evidence, defensible claims, before/after, internal links and tests). Record its exact URL. The dashboard only stores a user-reported status. It does not open, merge or publish a PR.
4. Once the approved change is live, record the target, UTC deployment date and evidence. This writes a campaign event and locks the historical deployment date, target and PR. A later same-cohort prompt is shown if it was observed after the deployment day; a same-day observation is ambiguous. Record measured results and scope separately. Compare equal finalized Search Console windows and fixed prompts; do not claim causation from an observed change alone.
5. Repeat the normal scheduled evidence collection, with no extra paid calls. Keep action logs private; do not copy business analytics or real source snapshots into public repos.

The queue uses site grants and optimistic revisions, with audit records for creation and each edit. No provider credentials, automated scraping, access changes, external communications, SEO publication, or indexing requests are introduced. Rollout order: source gaps and tracked actions first; next, experiment reporting with matched GSC dates and optional site-scoped read-only MCP tools. Reuse the current dashboard and measurement infrastructure rather than installing a separate service.

### Release ledger and result review

For every campaign change, keep one private action record and one linked GitHub PR. The PR records the reviewed content scope, test results, exact commit and rollback path; private campaign evidence belongs in the dashboard, not the public repository. Before marking deployed, verify the live canonical URL and record the exact merge and deployment evidence. Record failed or held releases as such instead of changing their baselines.

At review time, capture comparable finalized pre/post Search Console windows (impressions, clicks, CTR, position, and indexed target status); repeat the original prompt cohort and record source presence, mention/recommendation only when observable, and first-party attributed referrals and conversions only where measured. Check each metric independently. A later sample or a crawler fetch alone is not proof of an improvement or conversion. Keep unobserved values unavailable, not zero. Re-review priorities weekly and avoid duplicate actions for the same baseline.
