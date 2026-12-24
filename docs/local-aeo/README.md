# Local SEO / AEO dashboard fork
Base: CrawlSEO https://github.com/crawlseo/crawlseo at 7f06948973c995cd59e330885d15be12fb500bee (MIT).
Analytics inspiration: Elmo https://github.com/elmohq/elmo at 25a93274e35cb220a4d8355a5cfa832ee7ca3a27 (MIT; license included). Our independent module uses the ideas of cohort-level mentions, citations, source frequency and fan-out counts. It does not bundle Elmo's scrapers, providers, answer judge, or hosted UI. No external API calls in the new module.
## Local setup
1. Install Docker Engine or Docker Desktop with Compose v2. Copy .env.example to .env. Set POSTGRES_PASSWORD and NEXTAUTH_SECRET to independent strong random strings. Keep .env out of version control.
2. Create a Google OAuth web client for your own app, enable Search Console API, use callback `http://localhost:3000/api/auth/callback/google`, add your Google account as a test user if consent screen is in testing. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. Search Console uses read-only Webmaster scope. Do not reuse unrelated production credentials.
3. Run `docker compose up --build -d`. Both app and worker build the fork image. The web port and database port bind only to loopback. Visit http://localhost:3000; sign in, then add your two domain properties. Set DISABLE_REGISTRATION=true after your first authorized login and restart. For a headless server use an SSH tunnel to localhost; do not publish ports or share credentials.
4. Let Search Console sync; Google AI search is in Overview. Paid keyword/backlink providers optional; leave their credentials unset. AEO & campaigns is per site; switch sites using the existing workspace switcher. Import JSON here, see example below. No model calls, no automatic scraping. Use only authorized public synthetic checks.
## Evidence schema
```json
{
  "observations": [
    {
      "observedAt": "2026-12-24T18:00:00Z",
      "surface": "workspace_web_search",
      "engine": "Workspace search",
      "market": "US English",
      "prompt": "Example buyer question",
      "mentioned": null,
      "urls": ["https://example.org/"],
      "fanouts": null
    }
  ],
  "campaigns": [
    {
      "occurredAt": "2026-12-24T18:00:00Z",
      "title": "Example published guide",
      "details": "Example release note; compare matching windows.",
      "url": null
    }
  ]
}
```
Other surfaces: public_ai_answer (visible answer, explicit citations), official_api_answer (synthetic API answer, no calls made by this app). Set mentioned to true/false only if you inspected the answer, otherwise null. urls are returned sources for web search, actual answer citations for AI surfaces. null means unavailable; [] means measured and none. Fan-outs must be actually observed, never invented; null when unavailable. Exact matches are de-duplicated, domain checks use exact normalized apex/www host, never substring. A cohort is surface + engine + market; no aggregate across incompatible surfaces. Counts are not true consumer ChatGPT rank or query traffic. Exclude sensitive user records. UI displays last 5,000 observations / 100 campaigns. Back up the PostgreSQL volume; exports and ingestion automation can be added later. No verified conversion integration yet.

## Verification (Dec 24, 2026)
- Prisma client generation and schema validation passed; TypeScript and production Next build passed.
- Targeted metrics/import/ownership/design/navigation tests: 26 passed. PGlite persistence test: 1 passed, including migration, duplicate import, isolation and cascade.
- Built app tested with actual disposable PostgreSQL 16.16, full 25 migrations and headless Chromium. Auth redirect, site ownership, mobile layout, evidence import, duplicate import, metrics and campaign timeline passed.
- Docker Compose runtime and real Google OAuth sync still need verification on the deployment host. Docker is not installed in the development workspace.
- To repeat the browser smoke test: create a dedicated empty local database named `aeo_smoke`, apply migrations with `DATABASE_URL=... npx prisma migrate deploy`, build with `npm run build`, install Chromium via `npx playwright install chromium`, and run `AEO_SMOKE_DATABASE_URL=... node scripts/local-aeo-smoke.mjs`. This script uses only synthetic accounts, blocks external browser requests, and stops the preview it starts. Never point it at a working or production database.
