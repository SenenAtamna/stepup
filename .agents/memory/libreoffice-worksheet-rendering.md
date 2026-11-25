---
name: LibreOffice worksheet rendering
description: Reliable print-layout validation for DOCX worksheets rendered through LibreOffice.
---

LibreOffice can render an embedded worksheet SVG as PDF vector paths instead of an embedded raster image. In that case `pdfimages -list` reports no images even though the artwork is visible on the printed page. Rasterize the converted PDF and inspect pixels in the expected artwork area to verify it rendered.

**Why:** An early print-regression check incorrectly treated the absence of PDF image objects as missing worksheet art, while the LibreOffice page render showed the SVG correctly.

**How to apply:** For DOCX documents that embed SVG, convert with LibreOffice, verify page dimensions and text bounds from the PDF, then rasterize the page for artwork checks.
