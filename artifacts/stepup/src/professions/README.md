# Profession-specific modules

Each role has a folder named by its stable profession key. Keep role-only form
data in that folder so a change to one profession does not require editing
another profession's definition.

- `session-form.json` is the single source of truth for private and organization
  session fields, options, wording, and quick tags.
- `organization-profile.json` is for organization-only profile forms; it is not
  added to the private therapist profession list.

Intake questionnaire sources, session-note templates, and approved clinical
knowledge remain in `md/<profession_key>/`. The shared generators create a
separate generated module per profession and a small registry for existing
consumers. Edit the source file, never the generated module.

The shared UI components and registries are intentionally common: they render
and validate a selected profession's data without copying UI logic between
roles. Compatibility adapters for older private-dialog branches are derived
from `session-form.json`; do not add a second source of session options.
Add new profession-specific behavior in the relevant profession folder, then
register it and add an isolation test. Do not solve a missing role by borrowing
another profession's questions, session fields, or clinical knowledge.
