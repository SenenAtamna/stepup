import express from "express";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  LANDING_SAMPLE_PROFESSIONS,
  buildLandingDocumentExampleDocx,
} from "../src/lib/public-document-examples";
import publicDocumentExamplesRouter from "../src/routes/public-document-examples";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function getDocumentXml(buffer: Buffer) {
  const directory = mkdtempSync(join(tmpdir(), "stepup-public-docx-sample-"));
  const filePath = join(directory, "sample.docx");
  try {
    writeFileSync(filePath, buffer);
    execFileSync("unzip", ["-t", filePath], { encoding: "utf8" });
    return execFileSync("unzip", ["-p", filePath, "word/document.xml"], { encoding: "utf8" });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("public landing document examples", () => {
  it("creates nine non-empty, valid Word documents from the real exporters", async () => {
    const professions = Object.keys(LANDING_SAMPLE_PROFESSIONS) as Array<
      keyof typeof LANDING_SAMPLE_PROFESSIONS
    >;
    const samples = await Promise.all([
      ...professions.map((profession) => buildLandingDocumentExampleDocx("individual", profession)),
      buildLandingDocumentExampleDocx("ecological"),
      buildLandingDocumentExampleDocx("tachi"),
    ]);

    expect(samples).toHaveLength(9);
    for (const sample of samples) {
      expect(sample.byteLength).toBeGreaterThan(2_000);
      expect(sample.subarray(0, 2).toString("ascii")).toBe("PK");
      expect(getDocumentXml(sample)).toContain("דוגמה");
    }

    const caseMarkers = [
      "א׳ ל׳",
      "גן אופק",
      "תשפ״ז",
      "מגלה סקרנות ומשתתף/ת במשחק",
      "התחלת פעילות עצמאית",
    ];
    for (const [index, sample] of samples.entries()) {
      const xml = getDocumentXml(sample);
      for (const marker of caseMarkers) {
        expect(xml, `case marker "${marker}" in document ${index + 1}`).toContain(marker);
      }
    }

    for (const sample of samples.slice(0, 7)) {
      const xml = getDocumentXml(sample);
      expect(xml).toContain("מטרות שנתיות");
      expect(xml).toContain("במשך 4 שבועות");
      expect(xml).toContain("עד סוף התקופה");
      expect(xml).toContain("התאמה:");
    }
    const ecologicalXml = getDocumentXml(samples[7]);
    expect(ecologicalXml).toContain("תל״א");
    expect(ecologicalXml).toContain("מטרות שנתיות");
    expect(ecologicalXml).toContain("יעד 1:");
    for (const role of [
      "גננת מובילה",
      "מורת שילוב",
      "ריפוי בעיסוק",
      "קלינאות תקשורת",
      "פיזיותרפיה",
      "טיפול רגשי",
      "ניתוח התנהגות",
    ]) expect(ecologicalXml).toContain(role);
    expect(ecologicalXml).toContain("נתוני בדיקה");
    const tachiXml = getDocumentXml(samples[8]);
    expect(tachiXml).toContain("תח״י");
    expect(tachiXml).toContain("מטרה שנתית 1");
    expect(tachiXml).toContain("יתחיל/תתחיל פעילות גנית");
    expect(tachiXml).toContain("ישלים/תשלים רצף קצר של שלושה שלבים");
    expect(tachiXml).toContain("יבקש/תבקש עזרה או התאמה");
    expect(tachiXml).not.toContain("physical_therapist");
    expect(tachiXml).not.toContain("kindergarten_teacher");
    expect(tachiXml).toContain("נתוני בדיקה");
  });

  it("serves direct attachment downloads with the DOCX content type and no authentication", async () => {
    const app = express();
    app.use("/api", publicDocumentExamplesRouter);
    const response = await request(app)
      .get("/api/public/document-examples/individual?profession=kindergarten_teacher")
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain(DOCX_MIME);
    expect(response.headers["content-disposition"]).toMatch(/attachment; filename="STEPUP-TALA-kindergarten_teacher-sample\.docx"/);
    expect(response.headers["cache-control"]).toContain("max-age=86400");
    expect(Buffer.isBuffer(response.body)).toBe(true);
    expect(response.body.byteLength).toBeGreaterThan(2_000);
  });

  it("rejects unknown kinds and missing or invalid professions", async () => {
    const app = express();
    app.use("/api", publicDocumentExamplesRouter);

    await request(app).get("/api/public/document-examples/unknown").expect(404);
    await request(app).get("/api/public/document-examples/individual").expect(400);
    await request(app)
      .get("/api/public/document-examples/individual?profession=administrator")
      .expect(400);
    await request(app)
      .get("/api/public/document-examples/individual?profession=toString")
      .expect(400);
  });
});
