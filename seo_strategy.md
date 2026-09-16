# SEO Strategy

## In scope
- Public-facing StepUp web application routes and standalone web artifacts in `artifacts/stepup`, `artifacts/stepup-pitch-deck`, `artifacts/stepup-promo-video`, `artifacts/stepup-school-clinic`, and `artifacts/mockup-sandbox`.
- Public marketing, authentication, pricing, helper/resource, organization-join, and share/download routes; authenticated dashboards and admin screens are out of scope for search indexing unless they affect the public shell.
- Source-detectable accessibility issues in public web markup.

## Out of scope
- API-only service routes, authenticated dashboards/admin tools, and native mobile screens as independently indexed web pages.
- The explicitly noindex internal Canvas design surface as a search or social-sharing target.
- Live URL checks, browser audits, Lighthouse, analytics, and backlink analysis.

## Target audience
- Hebrew-speaking paramedical/clinical therapy teams, schools, and organizations managing children, sessions, plans, and reports.

## Primary keywords
- Unknown — Hebrew queries related to פרא-רפואי, ניהול טיפולים, תל״א, טיפול בילדים, school clinic management, and therapy team management.

## Crawler assumptions
- Public web artifacts are Vite client-side applications unless source proves SSR/SSG or route pre-generation. Social and AI crawlers are assumed not to execute JavaScript.
- HTTPS deployment is provided by Replit; canonical host is the deployment domain unless source emits another canonical.

## Dismissed categories
- SEO and social-preview optimization for the explicitly noindex internal Canvas design surface.
