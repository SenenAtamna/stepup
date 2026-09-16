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
  configured via `AI_INTEGRATIONS_OPENAI_API_KEY` (required) and optional
  `AI_INTEGRATIONS_OPENAI_BASE_URL` (defaults to https://api.openai.com/v1).
  Do not reintroduce a raw `OPENAI_API_KEY`.
- The server pings OpenAI (`models.retrieve` / tiny completion) before every
  generation. Failed pings fail fast instead of writing placeholder reports.
- Models: short reports (`briefing`, `parent_snapshot`, `session_note_improvement`) use
  gpt-5-nano; other fast work uses gpt-4o-mini and yearly תל"א uses gpt-4o. Override the
  fast/quality defaults with `AI_INTEGRATIONS_OPENAI_FAST_MODEL` /
  `AI_INTEGRATIONS_OPENAI_QUALITY_MODEL`. gpt-5-nano short reports need an 8192
  `max_completion_tokens` ceiling because the reasoning budget is included.
- RLS is preserved by forwarding the caller's Supabase auth token: the frontend helper
  (`artifacts/stepup/src/lib/smartContent.ts`) attaches the session access token as a Bearer
  header; the server builds a per-request Supabase client with that token (anon key + shared
  `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`). Never use a service-role key here.
- Short-report model changes require an explicit request; keep the short-report routing
  separate from the general fast-model override.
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

**Async job + polling for long generations:** slow smart-content types (IEP, progress check —
20–130s AI calls) run as background jobs: POST with `async:true` → 202 `{jobId}`, client polls
`GET /api/smart-content-jobs/:jobId` (stages collecting → ai → saving → done). The sync path still
exists for fast types and tests.
**Why:** browser/proxy timeouts killed long synchronous requests; the job keeps running server-side
even if the client dies mid-generation (verified e2e).
**How to apply:**
- Jobs use durable rows plus an in-memory execution mirror. A second POST while one is in flight
  reuses the same job (double-click guard).
- A server restart must never resume clinical generation with a service-role client. Incomplete jobs
  become `restart_requires_retry`; only an authenticated retry may continue through the caller's
  RLS-scoped client.
  **Why:** persisting or reconstructing user credentials is unsafe, and service-role execution can
  outlive ownership/subscription revocation and expose clinical data.
- Service role may inspect the durable job/profile/owner binding and update job metadata, but it must
  never be the client passed into clinical context collection or the LLM generation path.
- Legacy `child_collaborators` rows are not clinical access. Current AI child access is owner-only;
  accepted report shares expose only the shared report.
- Client persists the pending jobId in localStorage (`stepup_genjob_<childId>_<edgeType>`, 30min
  TTL) so refresh/reopen resumes polling; ChildProfile also resumes on mount.
- Lenient JSON salvage (`salvageJsonResponse` in engine.ts, jsonrepair-based) runs after strict
  validation fails, before the generic fallback; salvaged payloads carry `_salvaged:true`.

**PHI redaction egress guard:** `smart-content/redaction.ts` is the authoritative PHI scrubber, applied at
the server-side OpenAI chokepoint so every AI path is auto-guarded with zero caller effort. Redacts
structured identifiers (email, phone, Israeli ID in bare + keyword/separator formats, keyword-anchored DOB,
address, relatives) to neutral, non-restorable tokens.
**Why:** child health data must never leave the system; a single egress chokepoint beats per-caller redaction.
**How to apply:**
- The patient NAME is the ONE restorable token (`[PATIENT_NAME]`) and only redacts when the caller passes a
  `{patientName}` context — a caller that wants it scrubbed must pass it AND restore it on the output.
- Restoring the name into persisted report content is safe because later generations re-redact prior
  report/chat content through the same chokepoint.
- Record-driven redaction: pass known related-person/contact values via `extraValues` (helper
  `collectKnownIdentifiers`) so they're scrubbed verbatim. The `children` table currently has NO structured
  parent/guardian/sibling/contact columns, so this is defensive/future-proof — related-person names today
  live only in free text and are caught by the relative pattern.
- `privacy.ts` on the web client mirrors these patterns but is defense-in-depth ONLY — never the control.
