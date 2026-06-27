---
name: StepUp AI architecture
description: Where StepUp's AI/LLM features are hosted and how auth/RLS flows through them.
---

StepUp's AI generation (IEPs, progress checks, intake chat, briefing, chat, health check)
runs through the **api-server** artifact at `POST /api/generate-smart-content`, NOT the old
Supabase Edge Function `generate-smart-content` (which was dead — returned 503 BOOT_ERROR).

**Why:** The Supabase Edge Function was unreliable/dead. The logic was ported into the
api-server so it runs on Replit infra and uses the Replit OpenAI integration (no user API key).

**How to apply:**
- The server uses the Replit OpenAI integration client (`@workspace/integrations-openai-ai-server`),
  configured via `AI_INTEGRATIONS_OPENAI_*` env vars. Do not reintroduce a raw `OPENAI_API_KEY`.
- RLS is preserved by forwarding the caller's Supabase auth token: the frontend helper
  (`artifacts/stepup/src/lib/smartContent.ts`) attaches the session access token as a Bearer
  header; the server builds a per-request Supabase client with that token (anon key + shared
  `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`). Never use a service-role key here.
- Models: all smart-content tasks use gpt-5 / gpt-5-mini (upgraded from gpt-4o / gpt-4o-mini).
  Don't change models without an explicit request.
- gpt-5/o-series models reject custom `temperature` (must be 1) and use `max_completion_tokens`
  instead of `max_tokens`. There are TWO chat-completion call sites that must branch on this:
  `engine.ts` `callOpenAI` (already guarded via `/^(gpt-5|o\d)/`) and the `intake_chat` path in
  `index.ts`. Any new chat call or model bump must apply the same gpt-5 parameter detection.
- Response shapes must stay byte-compatible with the old edge function (frontend reads
  `data`, `success`, `alreadyExists`, `childName`, `usedFallback`, etc.).

**`generate-pdf` and `create-user` have ALSO been ported to the api-server** (`POST /api/generate-pdf`,
`POST /api/create-user`), mirroring the smart-content pattern. The frontend no longer calls
`supabase.functions.invoke`; all three go through the generic helper `artifacts/stepup/src/lib/apiClient.ts`
(`invokeApi(route, body, { allowAnon })`), which forwards the session token (or the anon key when
`allowAnon` is set and there's no session, e.g. public self-signup).

**Why:** consolidate server logic on Replit infra instead of Supabase Edge Functions. Originally only
`generate-smart-content` was dead (503 BOOT_ERROR); the other two were healthy but were ported anyway
for consistency. Don't reintroduce edge-function calls for these.

**generate-pdf XSS note:** templates interpolate user/AI data into HTML, then `pdf.ts` renders it via
`window.open` + `document.write`. All data fields are HTML-escaped server-side (`esc()` in the route)
and `filename`/restored real name are escaped client-side. The ONE intentional exception is
`worksheet.instructions`, which is trusted hardcoded app HTML (rich tables/lists in HelperPages.tsx)
and is rendered raw — never feed user input into that field.

**PHI redaction egress guard:** `smart-content/redaction.ts` is the authoritative PHI scrubber. It runs
INSIDE `engine.ts` `callOpenAIWithRetry` (redacts system+user prompt right before `openai.create`) plus
directly on the `intake_chat` `apiMessages` in `index.ts` — those are the ONLY two OpenAI egress points
(briefing is local-compute, no LLM call). So any NEW AI path is auto-guarded for *structured* PHI
(email/phone/9-digit-ID/keyword-anchored DOB/address/relative) with zero caller effort.
**Why:** child health data must never leave the system; a single chokepoint beats per-caller redaction.
**How to apply:** (1) structured identifiers get neutral, non-restorable tokens; (2) the patient NAME is
the one restorable token (`[PATIENT_NAME]`) and ONLY redacts when the caller passes `{patientName}` ctx —
so a new caller that wants the name scrubbed MUST pass it and call `restorePatientName(result, name)` on
output. (3) Restoring the name into persisted report content is safe because every later generation
re-redacts `previousReport.content`/`chatContext` through the same chokepoint. `privacy.ts` on the web
client mirrors these patterns but is defense-in-depth ONLY — never rely on it as the control.
