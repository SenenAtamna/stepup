# Changelog - StepUp MVP

All notable changes to the StepUp platform are documented in this file.

---

## [1.0.0-mvp] - 2026-06-18

### Added
- **Smart Professional AI Assistant**: Integrated OpenAI API via Supabase Edge Functions for generating Individualized Education Programs (IEPs), Treatment Summaries, and Parent Snapshots.
- **Admin AI Training Dashboard**: Added a control panel for administrators to manage AI settings, including:
  - **System Context Editor**: Custom system prompts/rules.
  - **File Uploader**: Allows uploading `.txt`, `.md`, and `.json` documents to load custom context or reference guidelines.
  - **Goal Bank Manager**: Add, edit, and delete default goals according to clinical profession.
  - **AI Connection Status**: Automatic health-check checks on page mount with green ✅ / red ❌ badges.
- **RTL Support & Localization**: Clean RTL support with Arabic/Hebrew (Cairo font) interface and custom localization.
- **Collaborator Management**: Added ability for therapists to share patient records with co-therapists securely.
- **Progress Tracking**: Dynamic charts illustrating weekly patient engagement and goal status.

### Fixed
- **Dropdown Filtering Bug**: Fixed issue on the AI Training dashboard where changing the selected profession dropdown did not filter the listed goal bank items.
- **RTL Alignment in AI Cards**: Solved an alignment issue where AI report cards and insight boxes had left-aligned or centered text instead of proper right-to-left alignment.
- **Database RLS Recursion**: Resolved infinite recursion bug in `children` and `child_collaborators` RLS policies by writing a security-definer helper function `is_child_therapist`.
- **IEP Duplicate Guard**: Added a unique database index to prevent duplicate IEP generations per child unless requested via the override flag.
