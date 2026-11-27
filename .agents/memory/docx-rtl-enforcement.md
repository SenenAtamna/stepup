---
name: DOCX RTL enforcement
description: Keep Hebrew direction consistent across the generated Word package, including documents that merge multiple DOCX bodies.
---

For generated StepUp worksheet and session-preparation DOCX files, apply RTL normalization to the finished OOXML package after packing and after any body merge. Set section bidi, paragraph bidi, right alignment for Hebrew text, RTL and Hebrew language properties on Hebrew text runs, and visual bidi on any tables; keep numbering definitions RTL as well.

**Why:** document-library defaults cover ordinary text but do not guarantee consistent properties on blank paragraphs, table columns, mixed Hebrew runs, or content inserted from a second DOCX package.

**How to apply:** route both standalone worksheet and combined session-preparation exports through the shared final package normalizer, then assert the actual unzipped XML and A4 page dimensions in tests.
