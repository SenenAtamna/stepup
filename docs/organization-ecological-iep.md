# Shared ecological organization IEP

The joint workflow is separate from the legacy single-professional IEP. It is
available in both organization web child screens, gated by `ecological_iep`.
Only an approved organization manager can generate or save a joint plan.
Contributors require an active documenting child assignment and edit only their
own profession's records. Kindergarten teacher status is independent from
manager status; manager status alone never grants teacher editing.

## Sources and evidence

Six profession-specific ecological session questionnaires come from the uploaded
JSON definitions. The separately authored kindergarten questionnaire was explicitly
authorized by the user. `scripts/generate-ecological-questionnaires.mjs` validates
and reproducibly compiles these, independently from the legacy markdown pipeline.

Clinical suggestions come only from the generated clinical-decision JSON module.
Eligible age, profession and saved observed domain evidence gate each candidate.
Candidate identifiers include a content hash, preventing later corpus changes
from silently changing their meaning. Teacher observations remain independent:
there is no approved teacher clinical-goal corpus, so no teacher-specific clinical
goals are invented or borrowed. Selected teacher answers still appear in the
manager review and saved/exported source snapshots.

AI receives approved candidate text and IDs only, not patient narratives. It may
select IDs, never author clinical prose. Output with additional fields, unknown
or duplicated IDs is rejected. Managers edit context, select approved goals and
objectives, and enter their timeframes/evaluation. Missing coverage is explicit.
The uploaded PDF contributes structure only; no examples or artwork are imported.

## Persistence and authorization

Forward-only migrations add immutable contribution and plan versions, organization
template labels, explicit teacher permissions, and metadata-only audit rows.
Every record is scoped by organization, child, school year and period. Direct
authenticated/anonymous access to ecological tables and RPC is denied; the API
authenticates the user before calling the service-only transaction with that actor.

The RPC checks membership, assignment, manager role, deletion state and effective
capability. It locks profiles consistently with organization departure, serializes
updates and compares expected versions. Plans snapshot exact selected current
contributions without changing them. Source updates never mutate an older plan.
Configuration versions are checked from draft to save. AI requests are synchronous,
bounded and retryable, without global job caches; access and source versions are
rechecked before returning their results. Existing billing gates protect generation,
saving plans and export. No automatic approval, delivery or signature is added.

Both web entry points use the same shared panel and API. Context changes remount
editors; background refresh does not silently overwrite edits. Source selection is
explicit. Saved plan versions can be inspected, reopened into a new version, or
downloaded. The ten original environments remain; organizations may rename labels
and add scoped environments without expanding clinical knowledge.

## Export and verification

Word export includes Hebrew RTL sections, context, environmental observations,
selected professional/teacher contributions with provenance, all goals/objectives,
methods, adaptations, timeframes, sign-off fields, formative evaluation and
continuation recommendations. It embeds the existing StepUp brand asset. It is
generated on demand after permission checks and never stored at a public URL.
Legacy exporters and existing plans are untouched.

Run `pnpm check:ecological` for source contracts, a disposable local PostgreSQL
authorization/concurrency fixture, HTTP boundary tests, DOCX XML/logo checks and
shared-panel tests. No production clinical test rows are created.

For the isolated browser UI journey, generate the real sample Word file using
`ECO_BROWSER_FIXTURE=1 pnpm --filter @workspace/api-server exec vitest run test/ecological-iep.test.ts`
and open `/test/ecological-smoke.html` through the StepUp development preview.
This test-only entry uses memory, not Supabase or real AI; its downloaded fixture
document is independently validated by the export test, not generated from browser
inputs. It is excluded from deployment and is not part of the production entry.
Full live-provider suites remain blocked until separate Supabase test credentials
are configured; the release guard must not be bypassed by pointing tests at production.
