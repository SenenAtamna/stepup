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
- Models are intentionally gpt-4o / gpt-4o-mini (legacy) — kept because the app already used them.
  Don't "upgrade" without an explicit request.
- Response shapes must stay byte-compatible with the old edge function (frontend reads
  `data`, `success`, `alreadyExists`, `childName`, `usedFallback`, etc.).
