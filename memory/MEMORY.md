# Project Memory Index: SuperProfile (`superprofile.bio`)

**Status:** Complete Deep Analysis, Data Packs, REA Forensics & Architecture Blueprints (no runnable app scaffolded by design).  
**Last Verified:** 2026-12-08

## Navigation Map
- **AI Memory Pack (`memory/`):**
  - [`ARCHITECTURE.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/memory/ARCHITECTURE.md) — Multi-stack routing, Next.js `153` routes, `15` backend hosts, `14` Redux slices, `6` payment gateways, MCP OAuth/OpenAPI.
  - [`GLOSSARY.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/memory/GLOSSARY.md) — Canonical product, internal codename (`Mozart`, `SuperAI`, `Agent Platform`), and onboarding terminology.
  - [`FORENSIC-BUGS.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/memory/FORENSIC-BUGS.md) — Proven defects, security debt, and exact remediation specs with Evidence IDs.
- **Machine-Readable Data Packs (`data/`):**
  - [`routes-manifest.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/routes-manifest.json) (`153` Next.js `sortedPages`, `97` `afterFiles` rewrites, `27` Framer routes, sitemap audit summary)
  - [`api-endpoints.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/api-endpoints.json) (`129` REST paths, `15` backend hosts, `14` Redux slices, `6` payment gateways)
  - [`mcp-tools-catalog.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/mcp-tools-catalog.json) (`254` OpenAPI `POST /tools/*` ops, `104` OAuth scopes, `9` unlisted `leads`/`agency` scopes)
  - [`pages-and-copy-index.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/pages-and-copy-index.json) (`191` main pages + `376` blog posts = `567` crawled URLs)
  - [`pricing-and-geo-rules.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/pricing-and-geo-rules.json) (India INR vs Global USD tiers, `220` ISO country dial codes/formats, onboarding geo branching)
  - [`tracking-and-pixels.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/data/tracking-and-pixels.json) (GA4, GTM rules, Meta Pixels, 4 Clarity IDs, Mixpanel, OAuth ID, attribution scripts)
- **Deep Reports & Engineering Blueprints (`superprofile-analysis/`):**
  - [`00-executive-deep-analysis.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/00-executive-deep-analysis.md) | [`01-seo-technical-geo-audit.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/01-seo-technical-geo-audit.md) | [`02-ux-ui-cro-flows-audit.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/02-ux-ui-cro-flows-audit.md) | [`03-all-pages-catalog.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/03-all-pages-catalog.md)
  - [`04-rea-reverse-engineering-report.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/04-rea-reverse-engineering-report.md) (`39` cryptographic `ev_*` artifacts in [`evidence-inventory.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/evidence-inventory.json))
  - [`05-website-ui-logic-blueprint.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/05-website-ui-logic-blueprint.md)
  - [`06-application-routes-fsm-blueprint.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/06-application-routes-fsm-blueprint.md)
  - [`07-backend-apis-auth-payments-blueprint.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/07-backend-apis-auth-payments-blueprint.md)
  - [`08-mcp-254-tools-oauth-blueprint.md`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/08-mcp-254-tools-oauth-blueprint.md)

## Non-Negotiable Grounding Rules for Future Work
- Never conflate static JS findings (`shipped-artifact`) with live authenticated server execution (`UNK-03`).
- Headless traffic on `/signup` triggers **Vercel Security Checkpoint** and `/superads/*` triggers **HTTP 429 `X-Vercel-Mitigated: challenge`** — never attempt automated anti-bot/challenge bypasses.
- Verified evidence IDs live strictly in [`evidence-inventory.json`](file:///c:/Users/priyanshu.rajput/Downloads/New%20folder/Super%20profile/superprofile-analysis/rea/evidence-inventory.json).
