---
name: StepUp mobile metric parity
description: Keep mobile chart metric correction options consistent with web scoring.
---

Mobile session correction options mirror the web chart's metric labels and recognized values.

**Why:** mobile edits are later scored and interpreted by the web chart and clinical insights; a label or scale mismatch would leave corrected data unknown or mis-scored.

**How to apply:** when chart metrics change, update the mobile options and parser alongside the web metric definitions, and verify valid values and unknown-value exclusion in both clients.
