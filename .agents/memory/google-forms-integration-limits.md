---
name: Google Forms integration limits
description: Current boundary between Replit's Google Drive/Sheets connections and native Google Forms operations.
---

The Google Drive connection proxies Drive API calls at `www.googleapis.com`, and the Google Sheets connection proxies Sheets API calls at `sheets.googleapis.com`. Neither connection provides the separate Forms API host, and no Google Forms or Apps Script connector appeared in the available integration catalog during this work. Creating and editing a native Form uses `forms.googleapis.com`; associating a response spreadsheet is not exposed by the Forms REST methods inspected and normally requires the Forms UI or Apps Script `Form.setDestination`.

**Why:** Connecting Drive and Sheets can look sufficient for a Google Form workflow, but it does not guarantee access to the Forms API or its response-destination controls.

**How to apply:** Before promising end-to-end Google Form creation, check the live integration catalog for Forms or Apps Script access. If unavailable, explain the limitation, offer to prepare a response spreadsheet, and make clear that form creation/linking still requires the Google Forms UI or another authorized method.
