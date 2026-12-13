---
name: Calendar meeting-link freshness
description: Keep cached private and organization meeting links current when therapists browse calendar periods.
---

Keep calendar event-linked private session metadata in the bounded event query so calendar rendering does not wait for a second session-ID lookup. Load clinical session details only when the therapist opens a session. Organization meeting IDs remain an independent organization-wide query; because the result is not period-scoped, use its short cache and refresh interval rather than refetching it for every date navigation.

**Why:** Fetching events before requesting sessions creates a network waterfall, and calendar associations can point to a session outside the visible date range. The organization link list covers all periods, while regular refresh keeps it current without adding a request to each navigation.

**How to apply:** Keep bounded event, private session, and organization-link cache keys scoped by user and organization. Use minimal association fields in calendar views; fetch clinical details on demand, and invalidate the relevant keys after event or child-schedule changes.
