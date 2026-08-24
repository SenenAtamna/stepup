# SEO Strategy

## In scope
- Public-facing StepUp web application routes and standalone web artifacts in `artifacts/stepup`, `artifacts/stepup-pitch-deck`, `artifacts/stepup-promo-video`, and `artifacts/mockup-sandbox`.
- Public marketing, authentication, pricing, helper/resource, and share/download routes; authenticated dashboards and admin screens are out of scope for search indexing unless they affect the public shell.
- Source-detectable accessibility issues in public web markup.

## Out of scope
- API-only service routes, authenticated dashboards/admin tools, and native mobile screens as independently indexed web pages.
- Live URL checks, browser audits, Lighthouse, analytics, and backlink analysis.

## Target audience
- Hebrew-speaking paramedical/clinical therapy teams and organizations managing children, sessions, plans, and reports.

## Primary keywords
- Unknown — Hebrew queries related to פרא-רפואי, ניהול טיפולים, תל״א, טיפול בילדים, and therapy team management.

## Crawler assumptions
- Public web artifacts are Vite client-side applications unless source proves SSR/SSG. Social and AI crawlers are assumed not to execute JavaScript.
- HTTPS deployment is provided by Replit; canonical host is the deployment domain unless source emits another canonical.

## Dismissed categories
- None yet.
