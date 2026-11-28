---
name: DOCX RTL enforcement
description: Keep Hebrew direction consistent across the generated Word package, including documents that merge multiple DOCX bodies.
---

For generated StepUp worksheet and session-preparation DOCX files, apply RTL normalization to the finished OOXML package after packing and after any body merge. Set section bidi, paragraph bidi, right alignment for Hebrew text, RTL and Hebrew language properties on Hebrew text runs, and visual bidi on any tables; keep numbering definitions RTL as well.

For Hebrew tables, `bidiVisual` alone is not sufficient: set explicit right table alignment, fixed layout, and calculate `tblW`, `tblGrid`, and every cell's `tcW` from the exact page content width. The DOCX library's table `columnWidths` may populate the grid without writing per-cell widths. Annual-work-plan tables additionally use physical left-to-right XML order with the primary Hebrew label in the final cell and omit `bidiVisual`, preventing iOS Quick Look's ignored-direction fallback and Word's double flip.

**Why:** document-library defaults cover ordinary text but do not guarantee consistent properties on blank paragraphs, table columns, mixed Hebrew runs, or content inserted from a second DOCX package. Some viewers ignore table visual-direction metadata, so annual-plan columns must already be physically ordered for RTL.

**How to apply:** route standalone worksheets and combined session-preparation exports through the shared final package normalizer, then assert the actual unzipped XML and A4 page dimensions in tests. Keep `bidiVisual` for tables that rely on it; annual-plan tables must instead assert physical header/cell order, absence of `bidiVisual`, right alignment, fixed layout, and matching full-width grid and cell widths. Inspect target viewers when table direction changes.
