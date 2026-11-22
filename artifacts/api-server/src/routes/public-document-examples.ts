import { Router, type IRouter } from "express";
import {
  LANDING_SAMPLE_PROFESSIONS,
  buildLandingDocumentExampleDocx,
  type LandingDocumentExampleKind,
  type LandingSampleProfession,
} from "../lib/public-document-examples";

const router: IRouter = Router();
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const KINDS = new Set<LandingDocumentExampleKind>(["individual", "ecological", "tachi"]);

router.get("/public/document-examples/:kind", async (req, res): Promise<void> => {
  const kind = Array.isArray(req.params.kind) ? req.params.kind[0] : req.params.kind;
  if (!KINDS.has(kind as LandingDocumentExampleKind)) {
    res.status(404).json({ error: "מסמך הדוגמה המבוקש לא נמצא." });
    return;
  }

  let profession: LandingSampleProfession | undefined;
  if (kind === "individual") {
    const rawProfession = req.query.profession;
    if (
      typeof rawProfession !== "string"
      || !Object.prototype.hasOwnProperty.call(LANDING_SAMPLE_PROFESSIONS, rawProfession)
    ) {
      res.status(400).json({ error: "יש לבחור מקצוע תקין להורדת תל״א לדוגמה." });
      return;
    }
    profession = rawProfession as LandingSampleProfession;
  }

  try {
    const buffer = await buildLandingDocumentExampleDocx(
      kind as LandingDocumentExampleKind,
      profession,
    );
    const filename = kind === "individual"
      ? `STEPUP-TALA-${profession}-sample.docx`
      : kind === "ecological"
        ? "STEPUP-shared-TALA-sample.docx"
        : "STEPUP-TACHI-sample.docx";

    res.setHeader("Content-Type", DOCX_MIME);
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(200).send(buffer);
  } catch (error) {
    req.log.error({ err: error, kind, profession }, "Failed to generate a public sample document");
    res.status(500).json({ error: "לא ניתן להפיק כרגע את קובץ הדוגמה. אפשר לנסות שוב מאוחר יותר." });
  }
});

export default router;
