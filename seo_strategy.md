# SEO Strategy

## In scope
- Public-facing StepUp web routes and public standalone artifacts in `artifacts/stepup`, `artifacts/stepup-pitch-deck`, `artifacts/stepup-promo-video`, and the invitation surface of `artifacts/stepup-school-clinic`.
- Public marketing, registration, privacy and pricing information; public authentication and tokenized share/download markup for source-detectable accessibility, not indiscriminate indexing.
- Source-detectable WCAG 2.2 A/AA issues in public web markup.

## Out of scope
- API-only routes, authenticated dashboards/admin tools, helper resources behind the subscription/authenticated shell, and native mobile screens as independently indexed web pages.
- The explicitly noindex internal Canvas design surface (`artifacts/mockup-sandbox`) as a search or social-sharing target.
- School-clinic workspace/dashboard pages, intentionally noindex; public invitation pages are separate.
- Live URL checks, browser audits, Lighthouse, analytics, and backlink analysis.

## Target audience
- Hebrew-speaking paramedical/clinical therapy teams, schools, and organizations managing children, sessions, plans, and reports.

## Primary keywords
- Inferred topics, not verified keyword research: פרא-רפואי, ניהול טיפולים, תל״א, טיפול בילדים, school clinic management, and therapy team management.

## Rendering and crawler assumptions
- Main StepUp is Vite/React with build-time route HTML for `/join`, `/privacy`, and `/pricing`, plus a semantic homepage shell; production runs `artifacts/stepup/server.mjs`. These are hand-written static fallbacks, not full React SSR.
- School-clinic production runs its own server, injecting public invitation content and route metadata for `/join/:code`; its empty generic shell is not evidence that production invitations lack initial content.
- Pitch deck and promo video contain substantive static introductions alongside client-rendered presentations.
- Social and AI crawlers are assumed not to execute JavaScript; Google can render JavaScript but initial HTML remains important.
- HTTPS deployment is provided by Replit. Source consistently establishes `https://stepupapp.co` as the production origin.
- `/pricing` is listed for public indexing but currently checks authentication in its React page; this is an unresolved availability mismatch, not authorization to expose account-specific requests/status.
- Tokenized child/report shares and document downloads should not be made indexable merely because they can be opened without signing in.

## Content strategy
- Prefer shared product facts in both initial HTML and visible React pages; the free patient allowance is sourced from `lib/stepup-catalog`, not duplicated marketing constants.
- No blog, glossary, or large public editorial/pSEO corpus was detected; do not treat missing editorial schemas or llms.txt as blockers.

## Dismissed categories
- SEO and social-preview optimization for the explicitly noindex internal Canvas design surface.
