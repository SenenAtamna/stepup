---
name: Organization profile questionnaire refresh
description: How profile saves affect the organization questionnaire's in-progress domain.
---

Organization clinical-profile navigation saves call the parent workspace reload, which temporarily clears the workspace and remounts the editor. The questionnaire can therefore return to its first unanswered domain instead of remaining on the next domain after a skip.

**Why:** the saved profile does not persist a separate skipped-domain marker; resuming at the first unanswered domain is the durable behavior, while the transient post-click index can be reset by workspace reload.

**How to apply:** browser smoke tests should wait for the workspace refresh, reload the child page, and assert the skipped domain is blank and editable while previously answered domains remain persisted.
