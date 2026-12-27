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
