import express from "express";
import type { Server } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { Document, Packer, Paragraph, Table, TableCell, TableRow } from "docx";
import {
  createStandaloneWorksheetDocx,
  enforceFullRtlInDocxBuffer,
  renderWorksheetArtworkSvg,
  sanitizeWorksheetInstructions,
} from "../src/lib/visual-worksheet-docx";
import { VISUAL_WORKSHEET_CATALOG } from "../src/lib/visual-worksheets";
import {
  buildWorksheetImageSpec,
  WORKSHEET_PROFESSION_MODULES,
} from "@workspace/stepup-catalog/worksheet-professions";

const fixtures = vi.hoisted(() => ({
  child: {
    id: "4a448e27-5e77-4dd3-a94a-1b2f28f0b111",
    name: "שם חסוי שלא מיוצא",
    age: 5,
    sensory_status: "תקין",
    sensory_notes: "[stepup:selected-domains:v1] sensory_processing\nמידע תפקודי מספק",
    motor_gross_status: "תקין",
    motor_fine_status: "נדרש תרגול",
    social_status: "",
    cognitive_status: "",
    adl_status: "",
    yearly_goals: [{ id: "approved-goal-1", category: "מוטוריקה עדינה", description: "תרגול מוטוריקה עדינה", status: "in_progress" }],
  },
  user: {
    id: "therapist-1",
    email: "verified.therapist@example.test",
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
  },
  profile: { profession: "ריפוי בעיסוק" },
  selections: [] as string[],
  writes: 0,
  quotaCounts: new Map<string, number>(),
  quotaReservations: new Map<string, string>(),
  nextQuotaReservation: 0,
  QuotaExceeded: class extends Error {},
  QuotaUnavailable: class extends Error {},
}));
const emailMocks = vi.hoisted(() => ({
  sendEmailViaProvider: vi.fn(),
}));

function visualSpecFor(templateId: string, difficulty: "easy" | "medium" | "challenge") {
  const profession = Object.entries(WORKSHEET_PROFESSION_MODULES)
    .find(([, module]) => module.templateIds.includes(templateId))?.[0];
  return profession ? buildWorksheetImageSpec({ profession, templateId, difficulty }) : null;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: fixtures.user }, error: null }) },
    from: (table: string) => {
      let selected = "";
      let id = "";
      const query: any = {
        select: (columns: string) => {
          selected = columns;
          fixtures.selections.push(`${table}:${columns}`);
          return query;
        },
        eq: (field: string, value: string) => {
          if (field === "id") id = value;
          return query;
        },
        maybeSingle: async () => ({
          data: table === "children" && id === fixtures.child.id
            ? fixtures.child
            : table === "profiles"
              ? fixtures.profile
              : null,
          error: null,
        }),
        insert: () => {
          fixtures.writes += 1;
          throw new Error("Unexpected database write");
        },
        update: () => {
          fixtures.writes += 1;
          throw new Error("Unexpected database write");
        },
        upsert: () => {
          fixtures.writes += 1;
          throw new Error("Unexpected database write");
        },
        delete: () => {
          fixtures.writes += 1;
          throw new Error("Unexpected database write");
        },
      };
      return query;
    },
  }),
}));

vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: async () => ({ allowed: true }),
}));

vi.mock("../src/lib/worksheet-usage-quota", () => ({
  WORKSHEET_DAILY_LIMIT: 5,
  WorksheetQuotaExceededError: fixtures.QuotaExceeded,
  WorksheetQuotaUnavailableError: fixtures.QuotaUnavailable,
  worksheetQuota: {
    reserve: async (_therapistId: string, childId: string) => {
      const used = fixtures.quotaCounts.get(childId) || 0;
      if (used >= 5) throw new fixtures.QuotaExceeded("worksheet_quota_exceeded");
      const reservationId = `quota-reservation-${++fixtures.nextQuotaReservation}`;
      fixtures.quotaCounts.set(childId, used + 1);
      fixtures.quotaReservations.set(reservationId, childId);
      return { id: reservationId, used: used + 1, remaining: 5 - used - 1 };
    },
    release: async (_therapistId: string, childId: string, reservation: { id: string }) => {
      if (!fixtures.quotaReservations.has(reservation.id)) return;
      fixtures.quotaReservations.delete(reservation.id);
      fixtures.quotaCounts.set(childId, Math.max(0, (fixtures.quotaCounts.get(childId) || 0) - 1));
    },
  },
}));

vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: () => process.env.EMAIL_DELIVERY_DISABLED === "1",
  sendEmailViaProvider: emailMocks.sendEmailViaProvider,
}));

import visualWorksheetDocxRouter from "../src/routes/visual-worksheet-docx";

describe("standalone printable worksheet DOCX", () => {
  let server: Server | null = null;
  let baseUrl = "";
  let previousUrl: string | undefined;
  let previousAnonKey: string | undefined;
  let previousMailFrom: string | undefined;
  let previousEmailDisabled: string | undefined;

  beforeEach(async () => {
    fixtures.selections = [];
    fixtures.writes = 0;
    fixtures.quotaCounts.clear();
    fixtures.quotaReservations.clear();
    fixtures.nextQuotaReservation = 0;
    fixtures.child.age = 5;
    fixtures.child.sensory_status = "תקין";
    fixtures.child.sensory_notes = "[stepup:selected-domains:v1] sensory_processing\nמידע תפקודי מספק";
    fixtures.child.motor_gross_status = "תקין";
    fixtures.child.motor_fine_status = "נדרש תרגול";
    fixtures.child.social_status = "";
    fixtures.child.cognitive_status = "";
    fixtures.child.adl_status = "";
    fixtures.child.yearly_goals = [
      { id: "approved-goal-1", category: "מוטוריקה עדינה", description: "תרגול מוטוריקה עדינה", status: "in_progress" },
    ];
    fixtures.profile.profession = "ריפוי בעיסוק";
    fixtures.user.email_confirmed_at = "2026-01-01T00:00:00.000Z";
    fixtures.user.email = "verified.therapist@example.test";
    emailMocks.sendEmailViaProvider.mockReset().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ id: "mock-message-id" }),
    });
    previousUrl = process.env.VITE_SUPABASE_URL;
    previousAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
    previousMailFrom = process.env.MAIL_FROM;
    previousEmailDisabled = process.env.EMAIL_DELIVERY_DISABLED;
    process.env.VITE_SUPABASE_URL = "https://isolated-test.invalid";
    process.env.VITE_SUPABASE_ANON_KEY = "synthetic-test-key";
    process.env.MAIL_FROM = "STEPUP <no-reply@example.test>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    const app = express();
    app.use(express.json());
    app.use(visualWorksheetDocxRouter);
    server = await new Promise((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    const address = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = null;
    if (previousUrl === undefined) delete process.env.VITE_SUPABASE_URL;
    else process.env.VITE_SUPABASE_URL = previousUrl;
    if (previousAnonKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = previousAnonKey;
    if (previousMailFrom === undefined) delete process.env.MAIL_FROM;
    else process.env.MAIL_FROM = previousMailFrom;
    if (previousEmailDisabled === undefined) delete process.env.EMAIL_DELIVERY_DISABLED;
    else process.env.EMAIL_DELIVERY_DISABLED = previousEmailDisabled;
  });

  it.each([
    ["coloring-garden", "easy"],
    ["cut-paste-shapes", "medium"],
    ["maze-garden", "easy"],
    ["matching-shapes", "challenge"],
    ["tracing-curves", "easy"],
  ] as const)("creates sharp SVG and PNG artwork for %s", async (templateId, difficulty) => {
    const template = VISUAL_WORKSHEET_CATALOG[templateId];
    const svg = renderWorksheetArtworkSvg({ templateId, difficulty });
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("שם חסוי");
    expect(svg).not.toContain("תרגול בדיקה");

    const docx = await createStandaloneWorksheetDocx({
      worksheet: {
        templateId,
        activityType: template.activityType,
        skill: template.skill,
        difficulty,
        ageRange: template.ageRange,
      },
      instructions: "הנחיה מותאמת <script>בדיקה</script>\u202E ושורה שנייה",
      goalDescription: "תרגול בדיקה",
      professionLabel: "ריפוי בעיסוק",
      demonstration: true,
      demonstrationPrompts: ["מיון מילים לקבוצות: תפוח, כלב, אוטובוס."],
    });
    expect(docx.byteLength).toBeGreaterThan(10_000);

    const tempDir = mkdtempSync(path.join(os.tmpdir(), "stepup-worksheet-"));
    try {
      const filePath = path.join(tempDir, "worksheet.docx");
      writeFileSync(filePath, docx);
      const contents = execFileSync("unzip", ["-Z1", filePath], { encoding: "utf8" });
      const pngPath = contents.match(/word\/media\/[a-f0-9]+\.png/)?.[0];
      const svgPath = contents.match(/word\/media\/[a-f0-9]+\.svg/)?.[0];
      expect(svgPath).toBeTruthy();
      expect(pngPath).toBeTruthy();
      const png = execFileSync("unzip", ["-p", filePath, pngPath!]);
      expect(png.toString("hex", 0, 8)).toBe("89504e470d0a1a0a");
      expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(3000);
      expect(png.readUInt32BE(20)).toBeGreaterThanOrEqual(1900);
      const documentXml = execFileSync("unzip", ["-p", filePath, "word/document.xml"]);
      const documentXmlText = documentXml.toString("utf8");
      expect(documentXmlText).toContain(template.title);
      expect(documentXmlText).toContain("הנחיה מותאמת scriptבדיקה/script ושורה שנייה");
      expect(documentXmlText).not.toContain("<script>");
      expect(documentXmlText).toContain("דוגמה סינתטית להמחשה בלבד");
      expect(documentXmlText).toContain("אתגר שפתי סינתטי לדוגמה");
      expect(documentXmlText).toContain("מטרה מקושרת");
      expect(documentXmlText).not.toContain("שם חסוי שלא מיוצא");
      expect(documentXmlText).toMatch(/<w:sectPr\b[\s\S]*?<w:bidi w:val="1"\/>[\s\S]*?<\/w:sectPr>/);
      expect(documentXmlText).toContain("<w:bidi w:val=\"1\"/>");
      expect(documentXmlText).toContain("<w:jc w:val=\"right\"/>");
      expect(documentXmlText).toContain("<w:rtl/>");
      const hebrewTextParagraphs = [...documentXmlText.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)]
        .map(([xml]) => xml)
        .filter((xml) => /<w:t\b[^>]*>[^<]*[\u0590-\u05FF]/.test(xml));
      expect(hebrewTextParagraphs.length).toBeGreaterThan(0);
      const allParagraphs = [...documentXmlText.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)]
        .map(([xml]) => xml);
      expect(allParagraphs.length).toBeGreaterThan(0);
      for (const xml of allParagraphs) expect(xml).toContain("<w:bidi/>");
      for (const xml of hebrewTextParagraphs) {
        expect(xml).toContain("<w:bidi/>");
        expect(xml).toContain("<w:jc w:val=\"right\"/>");
        expect(xml).toContain("<w:rtl/>");
        expect(xml).toContain("w:val=\"he-IL\"");
        expect(xml).toContain("w:bidi=\"he-IL\"");
      }
      const hebrewTextRuns = [...documentXmlText.matchAll(/<w:r\b[\s\S]*?<\/w:r>/g)]
        .map(([xml]) => xml)
        .filter((xml) => /<w:t\b[^>]*>[^<]*[\u0590-\u05FF]/.test(xml));
      expect(hebrewTextRuns.length).toBeGreaterThan(0);
      for (const xml of hebrewTextRuns) {
        expect(xml).toContain("<w:rtl/>");
        expect(xml).toContain("w:val=\"he-IL\"");
        expect(xml).toContain("w:bidi=\"he-IL\"");
      }

      const stylesXml = execFileSync("unzip", ["-p", filePath, "word/styles.xml"]).toString("utf8");
      expect(stylesXml).toContain("w:val=\"he-IL\"");
      expect(stylesXml).toContain("w:bidi=\"he-IL\"");
      expect(stylesXml).toContain("<w:rtl/>");
      expect(stylesXml).toContain("<w:bidi/>");
      expect(readFileSync(filePath).byteLength).toBeGreaterThan(10_000);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("enforces RTL on generated table properties, paragraphs, Hebrew runs, and sections", async () => {
    const source = await Packer.toBuffer(new Document({
      sections: [{
        children: [
          new Paragraph("כותרת בעברית"),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph("עמודה ימנית")] }),
                  new TableCell({ children: [new Paragraph("עמודה שמאלית")] }),
                ],
              }),
            ],
          }),
        ],
      }],
    }));
    const archive = await JSZip.loadAsync(await enforceFullRtlInDocxBuffer(source));
    const xml = await archive.file("word/document.xml")!.async("string");
    const paragraphs = [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(([value]) => value);
    const tables = [...xml.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/g)].map(([value]) => value);
    const hebrewRuns = [...xml.matchAll(/<w:r\b[\s\S]*?<\/w:r>/g)]
      .map(([value]) => value)
      .filter((value) => /<w:t\b[^>]*>[^<]*[\u0590-\u05FF]/.test(value));

    expect(xml).toContain('<w:bidi w:val="1"/>');
    expect(tables).toHaveLength(1);
    expect(tables[0]).toContain("<w:bidiVisual/>");
    expect(paragraphs.length).toBeGreaterThan(0);
    for (const paragraphXml of paragraphs) {
      expect(paragraphXml).toContain("<w:bidi/>");
      expect(paragraphXml).toContain('<w:jc w:val="right"/>');
    }
    expect(hebrewRuns.length).toBeGreaterThan(0);
    for (const runXml of hebrewRuns) {
      expect(runXml).toContain("<w:rtl/>");
      expect(runXml).toContain("w:val=\"he-IL\"");
      expect(runXml).toContain("w:bidi=\"he-IL\"");
    }
  });

  it("includes the physical-therapy scope notice and the shared three-lane circle-to-star worksheet art", async () => {
    const template = VISUAL_WORKSHEET_CATALOG["tracing-curves"];
    const visualSpec = {
      professionKey: "physical_therapy" as const,
      templateId: "tracing-curves",
      difficulty: "easy" as const,
      prompt: "Synthetic physical therapy visual tracking specification",
      altDescription: "פיזיותרפיה · מעקב חזותי",
    };
    const svg = renderWorksheetArtworkSvg(
      { templateId: "tracing-curves", difficulty: "easy" },
      visualSpec,
    );
    expect(svg.match(/<path d="M 117 /g)).toHaveLength(3);
    expect(svg.match(/<circle cx="75"/g)).toHaveLength(3);
    expect(svg.match(/<polygon points=/g)).toHaveLength(3);
    expect(svg).not.toContain("M 825 95 V 935");
    expect(svg).toContain("Synthetic physical therapy visual tracking specification");
    expect(svg).not.toContain("שם חסוי");
    expect(svg).toContain(
      await import("@workspace/stepup-catalog/worksheet-professions")
        .then(({ buildTracingWorksheetArtwork }) =>
          buildTracingWorksheetArtwork("tracing-curves", "easy")),
    );

    const docx = await createStandaloneWorksheetDocx({
      worksheet: {
        templateId: "tracing-curves",
        activityType: template.activityType,
        skill: template.skill,
        difficulty: "easy",
        ageRange: template.ageRange,
      },
      visualSpec,
    });
    const archive = await JSZip.loadAsync(docx);
    const documentXml = await archive.file("word/document.xml")!.async("string");
    const mediaFiles = Object.keys(archive.files).filter((name) => name.startsWith("word/media/"));
    expect(mediaFiles.some((name) => name.endsWith(".svg"))).toBe(true);
    expect(mediaFiles.some((name) => name.endsWith(".png"))).toBe(true);
    expect(documentXml).toContain("תרגול חזותי משלים בלבד");
    expect(documentXml).toContain("אינו מחליף הליכה");

    const tempDir = mkdtempSync(path.join(os.tmpdir(), "stepup-pt-worksheet-"));
    try {
      const docxPath = path.join(tempDir, "physical-therapy.docx");
      const pdfPath = path.join(tempDir, "physical-therapy.pdf");
      writeFileSync(docxPath, docx);
      execFileSync("libreoffice", [
        "--headless",
        `-env:UserInstallation=${pathToFileURL(path.join(tempDir, "lo-profile")).href}`,
        "--convert-to",
        "pdf",
        "--outdir",
        tempDir,
        docxPath,
      ], { stdio: "ignore", timeout: 60_000 });
      const pdfInfo = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
      expect(pdfInfo).toMatch(/Pages:\s+1\b/);
      expect(pdfInfo).toMatch(/Page size:\s+[\d.]+ x [\d.]+ pts \(A4\)/);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("includes the emotional-therapy creative scope notice in an A4 DOCX", async () => {
    const template = VISUAL_WORKSHEET_CATALOG["coloring-garden"];
    const visualSpec = buildWorksheetImageSpec({
      profession: "emotional_therapy",
      templateId: "coloring-garden",
      difficulty: "easy",
      interestId: "nature",
    });
    expect(visualSpec).toBeTruthy();
    const svg = renderWorksheetArtworkSvg(
      { templateId: "coloring-garden", difficulty: "easy" },
      visualSpec!,
    );
    expect(svg).toContain("Gentle, inclusive");
    expect(svg).toContain("Do not guess, label, or represent the learner&apos;s feelings");
    expect(svg).toContain("<circle");
    expect(svg).not.toContain("שם חסוי");

    const docx = await createStandaloneWorksheetDocx({
      worksheet: {
        templateId: "coloring-garden",
        activityType: template.activityType,
        skill: template.skill,
        difficulty: "easy",
        ageRange: template.ageRange,
      },
      instructions:
        "אפשר לבחור צבעים, להוסיף ציור או פרט משלכם, או להשאיר חלקים ריקים. אין דרך נכונה או לא נכונה ליצור.",
      visualSpec: visualSpec!,
    });
    const archive = await JSZip.loadAsync(docx);
    const mediaFiles = Object.keys(archive.files).filter((name) => name.startsWith("word/media/"));
    expect(mediaFiles.some((name) => name.endsWith(".svg"))).toBe(true);
    expect(mediaFiles.some((name) => name.endsWith(".png"))).toBe(true);
    const documentXml = await archive.file("word/document.xml")!.async("string");
    expect(documentXml).toContain("אינה תחליף לתהליך טיפולי");
    expect(documentXml).toContain("אין תשובה נכונה או לא נכונה");

    const tempDir = mkdtempSync(path.join(os.tmpdir(), "stepup-emotional-worksheet-"));
    try {
      const docxPath = path.join(tempDir, "emotional-therapy.docx");
      const pdfPath = path.join(tempDir, "emotional-therapy.pdf");
      writeFileSync(docxPath, docx);
      execFileSync("libreoffice", [
        "--headless",
        `-env:UserInstallation=${pathToFileURL(path.join(tempDir, "lo-profile")).href}`,
        "--convert-to",
        "pdf",
        "--outdir",
        tempDir,
        docxPath,
      ], { stdio: "ignore", timeout: 60_000 });
      const pdfInfo = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
      expect(pdfInfo).toMatch(/Pages:\s+1\b/);
      expect(pdfInfo).toMatch(/Page size:\s+[\d.]+ x [\d.]+ pts \(A4\)/);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("builds non-coercive behavior-analysis choice and short-step DOCX worksheets", async () => {
    const cases = [
      {
        templateId: "matching-shapes" as const,
        title: "בוחרים מה עכשיו",
        skill: "בחירה חזותית בין אפשרויות",
        visualSpec: buildWorksheetImageSpec({
          profession: "behavior_analysis",
          templateId: "matching-shapes",
          difficulty: "easy",
          interestId: "animals",
        }),
      },
      {
        templateId: "cut-paste-pattern" as const,
        title: "רצף צעדים קצר",
        skill: "רצף חזותי של שלבים",
        visualSpec: buildWorksheetImageSpec({
          profession: "behavior_analysis",
          templateId: "cut-paste-pattern",
          difficulty: "medium",
        }),
      },
    ];

    for (const testCase of cases) {
      const template = VISUAL_WORKSHEET_CATALOG[testCase.templateId];
      expect(testCase.visualSpec).toBeTruthy();
      const svg = renderWorksheetArtworkSvg(
        { templateId: testCase.templateId, difficulty: template.difficulty },
        testCase.visualSpec!,
      );
      expect(svg).toContain("ניתוח התנהגות");
      expect(svg).toContain("Do not show scores");
      expect(svg).toContain("Do not render words, letters, numbers, names");
      expect(svg).not.toContain("שם חסוי");

      const docx = await createStandaloneWorksheetDocx({
        worksheet: {
          templateId: testCase.templateId,
          activityType: template.activityType,
          skill: testCase.skill,
          difficulty: template.difficulty,
          ageRange: template.ageRange,
        },
        templateTitle: testCase.title,
        skill: testCase.skill,
        instructions: "אפשר לבחור, לשנות, לבקש עזרה או הפסקה, ולעצור בכל שלב.",
        visualSpec: testCase.visualSpec!,
      });
      const archive = await JSZip.loadAsync(docx);
      const documentXml = await archive.file("word/document.xml")!.async("string");
      expect(documentXml).toContain(testCase.title);
      expect(documentXml).toContain(testCase.skill);
      expect(documentXml).toContain("אינו מחליף הערכה תפקודית");
      expect(documentXml).toContain("אין להשתמש בו כטבלת חיזוק");
      expect(documentXml).not.toContain("שם חסוי שלא מיוצא");
      expect(Object.keys(archive.files).some((name) => name.endsWith(".svg"))).toBe(true);
      expect(Object.keys(archive.files).some((name) => name.endsWith(".png"))).toBe(true);
    }

    const testCase = cases[0];
    const template = VISUAL_WORKSHEET_CATALOG[testCase.templateId];
    const docx = await createStandaloneWorksheetDocx({
      worksheet: {
        templateId: testCase.templateId,
        activityType: template.activityType,
        skill: testCase.skill,
        difficulty: template.difficulty,
        ageRange: template.ageRange,
      },
      templateTitle: testCase.title,
      skill: testCase.skill,
      instructions: "אפשר לבחור, לשנות, לבקש עזרה או הפסקה, ולעצור בכל שלב.",
      visualSpec: testCase.visualSpec!,
    });
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "stepup-behavior-worksheet-"));
    try {
      const docxPath = path.join(tempDir, "behavior-choice.docx");
      const pdfPath = path.join(tempDir, "behavior-choice.pdf");
      writeFileSync(docxPath, docx);
      execFileSync("libreoffice", [
        "--headless",
        `-env:UserInstallation=${pathToFileURL(path.join(tempDir, "lo-profile")).href}`,
        "--convert-to",
        "pdf",
        "--outdir",
        tempDir,
        docxPath,
      ], { stdio: "ignore", timeout: 60_000 });
      const pdfInfo = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
      expect(pdfInfo).toMatch(/Pages:\s+1\b/);
      expect(pdfInfo).toMatch(/Page size:\s+[\d.]+ x [\d.]+ pts \(A4\)/);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it.each(Object.entries(VISUAL_WORKSHEET_CATALOG))(
    "prints %s as a readable single A4 page in LibreOffice",
    async (templateId, template) => {
      const docx = await createStandaloneWorksheetDocx({
        worksheet: {
          templateId: templateId as keyof typeof VISUAL_WORKSHEET_CATALOG,
          activityType: template.activityType,
          skill: template.skill,
          difficulty: template.difficulty,
          ageRange: template.ageRange,
        },
        goalDescription: "מטרה סינתטית לתרגול התאמה חזותית, מיון ותכנון. ".repeat(8).slice(0, 300),
        professionLabel: "ריפוי בעיסוק — נתון סינתטי לבדיקת פריסה ".repeat(2).slice(0, 80),
        interestLabel: "נושא סינתטי לבדיקת פריסה ".repeat(2).slice(0, 40),
        visualSpec: visualSpecFor(templateId, template.difficulty) || undefined,
      });

      const tempDir = mkdtempSync(path.join(os.tmpdir(), "stepup-worksheet-print-"));
      try {
        const docxPath = path.join(tempDir, "worksheet.docx");
        const pdfPath = path.join(tempDir, "worksheet.pdf");
        writeFileSync(docxPath, docx);
        execFileSync("libreoffice", [
          "--headless",
          `-env:UserInstallation=${pathToFileURL(path.join(tempDir, "lo-profile")).href}`,
          "--convert-to",
          "pdf",
          "--outdir",
          tempDir,
          docxPath,
        ], { stdio: "ignore", timeout: 60_000 });

        const pdfInfo = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
        expect(pdfInfo).toMatch(/Pages:\s+1\b/);
        const pageSize = pdfInfo.match(/Page size:\s+([\d.]+) x ([\d.]+) pts \(A4\)/);
        expect(pageSize, "LibreOffice should produce an A4 page").toBeTruthy();
        expect(Number(pageSize?.[1])).toBeCloseTo(595.28, 0);
        expect(Number(pageSize?.[2])).toBeCloseTo(841.89, 0);

        const printedText = execFileSync("pdftotext", ["-layout", pdfPath, "-"], {
          encoding: "utf8",
        });
        const normalizePrintedText = (text: string) =>
          text
            .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
            .replace(/[.,:;!?]/g, "")
            .replace(/\s+/g, "");
        const normalizedPrintedText = normalizePrintedText(printedText);
        expect(normalizedPrintedText).toContain(normalizePrintedText(template.title));
        expect(normalizedPrintedText).toContain(normalizePrintedText(template.instructions));
        expect(normalizedPrintedText).toContain(
          normalizePrintedText("מקום לעבודה, לציור או לתשובה:"),
        );

        const boundingBox = execFileSync("pdftotext", ["-bbox", pdfPath, "-"], {
          encoding: "utf8",
        });
        const page = boundingBox.match(/<page\b[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/);
        expect(page, "PDF text coordinates should include its page bounds").toBeTruthy();
        const pageWidth = Number(page?.[1]);
        const pageHeight = Number(page?.[2]);
        const words = [...boundingBox.matchAll(/<word\b([^>]*)>/g)];
        expect(words.length).toBeGreaterThan(0);
        for (const [, attributes] of words) {
          const coordinate = (name: string) => {
            const match = attributes.match(new RegExp(`\\b${name}="([\\d.]+)"`));
            return match ? Number(match[1]) : Number.NaN;
          };
          expect(coordinate("xMin")).toBeGreaterThanOrEqual(45);
          expect(coordinate("yMin")).toBeGreaterThanOrEqual(30);
          expect(coordinate("xMax")).toBeLessThanOrEqual(pageWidth - 45);
          expect(coordinate("yMax")).toBeLessThanOrEqual(pageHeight - 30);
        }

        const pagePrefix = path.join(tempDir, "rendered-page");
        execFileSync("pdftoppm", [
          "-f",
          "1",
          "-l",
          "1",
          "-png",
          "-scale-to-x",
          "596",
          "-scale-to-y",
          "842",
          pdfPath,
          pagePrefix,
        ], { stdio: "ignore" });
        const artworkInkRatio = Number(execFileSync("magick", [
          `${pagePrefix}-1.png`,
          "-crop",
          "476x354+60+168",
          "+repage",
          "-colorspace",
          "Gray",
          "-threshold",
          "85%",
          "-format",
          "%[fx:1-mean]",
          "info:",
        ], {
          encoding: "utf8",
        }));
        expect(artworkInkRatio, "the printed artwork should be visible on the page")
          .toBeGreaterThan(0.002);
        expect(fixtures.writes).toBe(0);
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    },
  );
  it("removes control and direction-override characters and caps edited instructions", () => {
    const sanitized = sanitizeWorksheetInstructions(`הנחיה\u0000\u202E <safe> ${"א".repeat(600)}`);
    expect(sanitized).not.toMatch(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069<>]/);
    expect(sanitized).toHaveLength(500);
    expect(sanitized.startsWith("הנחיה safe")).toBe(true);
  });

  it("downloads an age-matched DOCX without saving a preparation or selecting child PII", async () => {
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
        goalId: "approved-goal-1",
        themeInterest: "dinosaurs",
      }),
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(buffer.byteLength).toBeGreaterThan(10_000);
    const archive = await JSZip.loadAsync(buffer);
    const documentXml = await archive.file("word/document.xml")?.async("string");
    expect(documentXml).toContain("אפשר לשלב בתרגול נושא עניין: דינוזאורים");
    expect(documentXml).not.toContain("הנחיה מותאמת");
    expect(documentXml).not.toContain("שם חסוי שלא מיוצא");
    expect(documentXml).not.toContain("תרגול מוטוריקה עדינה");
    const svgPath = Object.keys(archive.files).find((name) => name.endsWith(".svg"));
    expect(svgPath).toBeTruthy();
    const svg = await archive.file(svgPath!)?.async("string");
    expect(svg).toContain("Optional theme: friendly, non-threatening dinosaur silhouettes");
    expect(svg).toContain("Do not include child records");
    expect(svg).not.toContain("שם חסוי שלא מיוצא");
    expect(svg).not.toContain("תרגול מוטוריקה עדינה");
    expect(fixtures.selections).toContain(
      "children:id, age, sensory_status, sensory_notes, motor_gross_status, motor_gross_notes, motor_fine_status, motor_fine_notes, social_status, social_notes, cognitive_status, cognitive_notes, adl_status, adl_notes",
    );
    expect(fixtures.selections).toContain("profiles:profession");
    expect(fixtures.selections).not.toContain("children:name");
    expect(fixtures.writes).toBe(0);
    expect(fixtures.selections.some((selection) => selection.includes("session_preparations"))).toBe(false);
  });

  it("rejects freeform instructions and oversized request bodies", async () => {
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
        instructions: "א".repeat(501),
      }),
    });
    expect(response.status).toBe(400);
    expect(fixtures.writes).toBe(0);
  });

  it("rejects an unavailable child or mismatched age without requiring any goal", async () => {
    const unavailableChild = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: "4a448e27-5e77-4dd3-a94a-1b2f28f0b999",
        templateId: "matching-shapes",
        difficulty: "easy",
      }),
    });
    expect(unavailableChild.status).toBe(404);

    const ageMismatch = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "maze-home",
        difficulty: "challenge",
      }),
    });
    expect(ageMismatch.status).toBe(422);

    const withoutGoal = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
      }),
    });
    expect(withoutGoal.status).toBe(200);
    expect(fixtures.writes).toBe(0);
  });

  it("requires only the complete profile, not a TALA, goal, session, or notes", async () => {
    fixtures.child.yearly_goals = [];
    fixtures.child.sensory_status = "";
    fixtures.child.sensory_notes = "[stepup:selected-domains:v1] sensory_processing";
    fixtures.child.motor_gross_status = "";
    fixtures.child.motor_fine_status = "";
    fixtures.child.social_status = "";
    fixtures.child.cognitive_status = "";
    fixtures.child.adl_status = "";
    const incomplete = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
      }),
    });
    expect(incomplete.status).toBe(422);
    expect(await incomplete.json()).toMatchObject({
      error: expect.stringContaining("מענה או הערה בכל תחום שנבחר"),
    });
    expect(fixtures.quotaCounts.get(fixtures.child.id) || 0).toBe(0);
    const incompleteEmail = await fetch(`${baseUrl}/visual-worksheets/email`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
      }),
    });
    expect(incompleteEmail.status).toBe(422);
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();

    fixtures.child.sensory_status = "תקין";
    fixtures.child.sensory_notes = "[stepup:selected-domains:v1] sensory_processing\nמידע תפקודי מספק";
    fixtures.child.motor_gross_status = "תקין";
    fixtures.child.motor_fine_status = "נדרש תרגול";
    const completeWithoutTala = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
      }),
    });
    expect(completeWithoutTala.status).toBe(200);
    expect(fixtures.quotaCounts.get(fixtures.child.id)).toBe(1);
  });

  it("blocks occupational-therapy worksheets for another profession", async () => {
    fixtures.profile.profession = "פיזיותרפיה";
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
        goalId: "approved-goal-1",
      }),
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("לא נשתמש בתבנית של מקצוע אחר"),
    });
    expect(fixtures.writes).toBe(0);
  });

  it("downloads an SLP-only worksheet for an active speech goal without sending email", async () => {
    fixtures.profile.profession = "speech_language_pathology";
    fixtures.child.yearly_goals = [{
      id: "approved-slp-goal",
      category: "slp_articulation_phonology",
      description: "הפקת הגה יציב בהברות ובמילים",
      status: "in_progress",
    }];
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "slp-speech-sounds",
        difficulty: "medium",
        goalId: "approved-slp-goal",
        themeInterest: "music",
      }),
    });
    expect(response.status).toBe(200);
    const zip = await JSZip.loadAsync(await response.arrayBuffer());
    const svgPath = Object.keys(zip.files).find((name) =>
      name.startsWith("word/media/") && name.endsWith(".svg"),
    );
    const svg = svgPath ? await zip.file(svgPath)?.async("string") : undefined;
    expect(svg).toContain("speech-language pathology");
    expect(svg).toContain("sound-wave cue");
    expect(svg).toContain("A4 portrait");
    expect(svg).toContain("musical-note motifs");
    expect(svg).not.toContain(fixtures.child.name);
    expect(svg).not.toContain("הפקת הגה יציב");
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(fixtures.writes).toBe(0);
    expect(fixtures.selections).toContain(
      "children:id, age, sensory_status, sensory_notes, motor_gross_status, motor_gross_notes, motor_fine_status, motor_fine_notes, social_status, social_notes, cognitive_status, cognitive_notes, adl_status, adl_notes",
    );
    expect(fixtures.selections).not.toContain("children:id, name");
  });

  it("rejects an OT template when the signed-in therapist is SLP", async () => {
    fixtures.profile.profession = "speech_language_pathology";
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "coloring-garden",
        difficulty: "easy",
      }),
    });
    expect(response.status).toBe(422);
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(fixtures.writes).toBe(0);
  });

  it("downloads a behavior-analysis choice worksheet using only synthetic profile context", async () => {
    fixtures.profile.profession = "ניתוח התנהגות";
    fixtures.child.yearly_goals = [{
      id: "approved-transition-goal",
      category: "היענות להוראות ומעברים חלקים בסדר היום",
      description: "הכנה צפויה למעבר מפעילות מועדפת",
      status: "in_progress",
    }];
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "matching-shapes",
        difficulty: "easy",
        goalId: "approved-transition-goal",
        themeInterest: "animals",
      }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(response.headers.get("content-disposition")).toContain("attachment");
    const docxBytes = await response.arrayBuffer();
    const archive = await JSZip.loadAsync(docxBytes);
    const svgPath = Object.keys(archive.files).find((name) =>
      name.startsWith("word/media/") && name.endsWith(".svg"),
    );
    const svg = svgPath ? await archive.file(svgPath)?.async("string") : undefined;
    expect(svg).toContain("two equally prominent");
    expect(svg).toContain("friendly animal outlines as optional decoration");
    expect(svg).not.toContain(fixtures.child.name);
    expect(svg).not.toContain("הכנה צפויה למעבר");
    const documentXml = await archive.file("word/document.xml")!.async("string");
    expect(documentXml).toContain("בוחרים מה עכשיו");
    expect(documentXml).toContain("הבהרה");
    expect(documentXml).toContain("אינו מחליף הערכה תפקודית");
    expect(documentXml).not.toContain(fixtures.child.name);
    expect(documentXml).not.toContain("הכנה צפויה למעבר מפעילות מועדפת");
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(fixtures.writes).toBe(0);
    expect(fixtures.selections).not.toContain("children:id, name, age, yearly_goals");
  });

  it("downloads a special-education sequence DOCX without exposing the student goal text", async () => {
    fixtures.profile.profession = "חינוך מיוחד והוראה מותאמת";
    fixtures.child.yearly_goals = [{
      id: "approved-learning-steps",
      category: "תפקודים ניהוליים, התארגנות ויוזמת משימה",
      description: "פירוק משימה מורכבת לשלבים ברורים: פתח ספר, מצא עמוד וקרא שאלה",
      status: "in_progress",
    }];
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-pattern",
        difficulty: "easy",
        goalId: "approved-learning-steps",
        themeInterest: "building",
      }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(response.headers.get("content-disposition")).toContain("attachment");
    const docxBytes = await response.arrayBuffer();
    const archive = await JSZip.loadAsync(docxBytes);
    const svgPath = Object.keys(archive.files).find((name) =>
      name.startsWith("word/media/") && name.endsWith(".svg"),
    );
    const pngPath = Object.keys(archive.files).find((name) =>
      name.startsWith("word/media/") && name.endsWith(".png"),
    );
    const svg = svgPath ? await archive.file(svgPath)?.async("string") : undefined;
    expect(svg).toContain("חינוך מיוחד והוראה מותאמת");
    expect(svg).toContain("two to four large blank step cards");
    expect(svg).not.toContain(fixtures.child.name);
    expect(svg).not.toContain("פירוק משימה מורכבת");
    expect(svgPath).toBeTruthy();
    expect(pngPath).toBeTruthy();
    const documentXml = await archive.file("word/document.xml")!.async("string");
    expect(documentXml).toContain("מחלקים משימה לצעדים");
    expect(documentXml).toContain("אינו מחליף הוראה מותאמת אישית או הערכה לימודית");
    expect(documentXml).not.toContain("פירוק משימה מורכבת");
    expect(documentXml).not.toContain(fixtures.child.name);

    fixtures.child.yearly_goals.push({
      id: "approved-organization-goal",
      category: "עצמאות והתארגנות",
      description: "סידור עצמאי של הילקוט בהתאם למערכת השעות",
      status: "in_progress",
    });
    const sortingResponse = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "matching-objects",
        difficulty: "easy",
        goalId: "approved-organization-goal",
      }),
    });
    expect(sortingResponse.status).toBe(200);
    const sortingArchive = await JSZip.loadAsync(await sortingResponse.arrayBuffer());
    const sortingSvgPath = Object.keys(sortingArchive.files).find((name) =>
      name.startsWith("word/media/") && name.endsWith(".svg"),
    );
    const sortingSvg = sortingSvgPath
      ? await sortingArchive.file(sortingSvgPath)?.async("string")
      : undefined;
    expect(sortingSvg).toContain("Show two large empty sorting areas");
    expect(sortingSvg).not.toContain("סידור עצמאי של הילקוט");
    const sortingXml = await sortingArchive.file("word/document.xml")!.async("string");
    expect(sortingXml).toContain("ממיינים ומארגנים");
    expect(sortingXml).toContain("אינו מחליף הוראה מותאמת אישית");
    expect(sortingXml).not.toContain("סידור עצמאי של הילקוט");

    const tempDir = mkdtempSync(path.join(os.tmpdir(), "stepup-special-education-worksheet-"));
    try {
      const docxPath = path.join(tempDir, "special-education.docx");
      const pdfPath = path.join(tempDir, "special-education.pdf");
      writeFileSync(docxPath, Buffer.from(docxBytes));
      execFileSync("libreoffice", [
        "--headless",
        `-env:UserInstallation=${pathToFileURL(path.join(tempDir, "lo-profile")).href}`,
        "--convert-to",
        "pdf",
        "--outdir",
        tempDir,
        docxPath,
      ], { stdio: "ignore", timeout: 60_000 });
      const pdfInfo = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
      expect(pdfInfo).toMatch(/Pages:\s+1\b/);
      expect(pdfInfo).toMatch(/Page size:\s+[\d.]+ x [\d.]+ pts \(A4\)/);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(fixtures.writes).toBe(0);
    expect(fixtures.selections).not.toContain("children:id, name, age, yearly_goals");
  });

  it("downloads profession-specific kindergarten DOCX sheets for supported goals", async () => {
    fixtures.profile.profession = "גננת";
    fixtures.child.age = 5;
    fixtures.child.yearly_goals = [
      {
        id: "kt-transition",
        category: "מעברים ושגרות יום-יום",
        description: "יעבור בין פעילויות ושגרות הגן לאחר הכנה חזותית",
        status: "in_progress",
      },
      {
        id: "kt-steps",
        category: "תפקודים ניהוליים והתארגנות במשימה",
        description: "ישלים רצף של 2–3 שלבי עבודה בעזרת כרטיסיית שלבים",
        status: "in_progress",
      },
      {
        id: "kt-choice",
        category: "תקשורת תפקודית ובקשת עזרה או הפסקה",
        description: "יביע צורך, בחירה, בקשת עזרה או בקשת הפסקה מול צוות הגן",
        status: "in_progress",
      },
      {
        id: "kt-turns",
        category: "משחק חברתי ושיתוף עם בני גיל",
        description: "ימתין לתורו במשחק מובנה בעזרת סימון חזותי ותיווך הגננת",
        status: "in_progress",
      },
      {
        id: "kt-routine",
        category: "עצמאות בשגרות אישיות",
        description: "ישלים את רצף שטיפת הידיים וניגובן בעזרת רצף תמונות",
        status: "in_progress",
      },
    ];

    const sampleCases = [
      ["kt-transition-board", "kt-transition", "מתכוננים לשלב הבא"],
      ["kt-activity-steps", "kt-steps", "עושים פעילות בצעדים"],
      ["kt-choice-board", "kt-choice", "בוחרים ומבקשים"],
      ["kt-turn-taking", "kt-turns", "משחקים בתורות"],
      ["kt-personal-routine", "kt-routine", "רצף בשגרה אישית"],
    ] as const;

    let firstDocx: ArrayBuffer | undefined;
    for (const [templateId, goalId, title] of sampleCases) {
      const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
        method: "POST",
        headers: {
          Authorization: "Bearer synthetic-test-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          childId: fixtures.child.id,
          templateId,
          difficulty: "easy",
          goalId,
        }),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
      expect(response.headers.get("content-disposition")).toContain("attachment");
      const docxBytes = await response.arrayBuffer();
      if (!firstDocx) firstDocx = docxBytes;
      const archive = await JSZip.loadAsync(docxBytes);
      const svgPath = Object.keys(archive.files).find((name) =>
        name.startsWith("word/media/") && name.endsWith(".svg"),
      );
      const pngPath = Object.keys(archive.files).find((name) =>
        name.startsWith("word/media/") && name.endsWith(".png"),
      );
      const svg = svgPath ? await archive.file(svgPath)?.async("string") : undefined;
      const documentXml = await archive.file("word/document.xml")!.async("string");
      expect(docxBytes.byteLength).toBeGreaterThan(1000);
      expect(svgPath).toBeTruthy();
      expect(pngPath).toBeTruthy();
      expect(svg).toContain("Age-appropriate");
      expect(svg).not.toContain(fixtures.child.name);
      expect(svg).not.toContain(fixtures.child.yearly_goals.find((goal) => goal.id === goalId)?.description);
      expect(documentXml).toContain(title);
      expect(documentXml).toContain("אינו מחליף שגרות גן בפועל");
      expect(documentXml).not.toContain(fixtures.child.name);
      expect(documentXml).not.toContain(fixtures.child.yearly_goals.find((goal) => goal.id === goalId)?.description);
    }

    fixtures.child.age = 7;
    const outsideAgeRange = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "kt-transition-board",
        difficulty: "easy",
      }),
    });
    expect(outsideAgeRange.status).toBe(422);

    const tempDir = mkdtempSync(path.join(os.tmpdir(), "stepup-kindergarten-worksheet-"));
    try {
      const docxPath = path.join(tempDir, "kindergarten.docx");
      const pdfPath = path.join(tempDir, "kindergarten.pdf");
      writeFileSync(docxPath, Buffer.from(firstDocx!));
      execFileSync("libreoffice", [
        "--headless",
        `-env:UserInstallation=${pathToFileURL(path.join(tempDir, "lo-profile")).href}`,
        "--convert-to",
        "pdf",
        "--outdir",
        tempDir,
        docxPath,
      ], { stdio: "ignore", timeout: 60_000 });
      const pdfInfo = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
      expect(pdfInfo).toMatch(/Pages:\s+1\b/);
      expect(pdfInfo).toMatch(/Page size:\s+[\d.]+ x [\d.]+ pts \(A4\)/);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(fixtures.writes).toBe(0);
    expect(fixtures.selections).not.toContain("children:id, name, age, yearly_goals");
  });

  it.each([
    "פיזיותרפיה",
    "טיפול רגשי",
    "ניתוח התנהגות",
    "חינוך מיוחד",
    "גננת",
  ])("rejects SLP templates for the non-SLP profession %s", async (profession) => {
    fixtures.profile.profession = profession;
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "slp-aac-choice-board",
        difficulty: "easy",
      }),
    });
    expect(response.status).toBe(422);
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(fixtures.writes).toBe(0);
  });

  it("does not block a worksheet when the optional goal has no template mapping", async () => {
    fixtures.child.yearly_goals.push({
      id: "daily-living-goal",
      category: "עצמאות (ADL)",
      description: "התארגנות עצמאית עם ציוד אישי",
      status: "in_progress",
    });
    const response = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
        goalId: "daily-living-goal",
      }),
    });
    expect(response.status).toBe(200);
    expect(fixtures.writes).toBe(0);
  });

  it("emails the generic generated DOCX only to the verified authenticated account", async () => {
    const response = await fetch(`${baseUrl}/visual-worksheets/email`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
        "Idempotency-Key": "worksheet-test-run-01",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "challenge",
        themeInterest: "dinosaurs",
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(emailMocks.sendEmailViaProvider).toHaveBeenCalledOnce();
    const providerRequest = emailMocks.sendEmailViaProvider.mock.calls[0][0];
    expect(providerRequest.body.to).toEqual(["verified.therapist@example.test"]);
    expect(providerRequest.body.attachments).toHaveLength(1);
    const attachment = providerRequest.body.attachments[0];
    expect(attachment.filename).toBe("STEPUP-worksheet-cut-paste-shapes.docx");
    expect(attachment.content_type).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const docx = Buffer.from(attachment.content, "base64");
    expect(docx.subarray(0, 2).toString()).toBe("PK");
    expect(docx.byteLength).toBeGreaterThan(10_000);
    const archive = await JSZip.loadAsync(docx);
    const documentXml = await archive.file("word/document.xml")?.async("string");
    expect(documentXml).toContain("גזרו לאורך");
    expect(documentXml).not.toContain("שם חסוי שלא מיוצא");
    expect(documentXml).not.toContain("תרגול בדיקה");
    expect(providerRequest.body.text).not.toContain("שם חסוי");
    expect(providerRequest.body.text).not.toContain("תרגול בדיקה");
    expect(providerRequest.body).not.toHaveProperty("childId");
    expect(providerRequest.body).not.toHaveProperty("goalId");
    expect(providerRequest.headers["Idempotency-Key"]).toContain("therapist-1");
    expect(fixtures.selections).toContain("profiles:profession");
    expect(fixtures.writes).toBe(0);
  });

  it("shares one five-per-child daily limit across downloads and email generation", async () => {
    for (let index = 0; index < 4; index += 1) {
      const download = await fetch(`${baseUrl}/visual-worksheets/docx`, {
        method: "POST",
        headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
        body: JSON.stringify({
          childId: fixtures.child.id,
          templateId: "cut-paste-shapes",
          difficulty: "easy",
        }),
      });
      expect(download.status).toBe(200);
    }

    const email = await fetch(`${baseUrl}/visual-worksheets/email`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
      }),
    });
    expect(email.status).toBe(200);

    const sixth = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
      }),
    });
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toMatchObject({
      error: expect.stringContaining("5 דפי עבודה"),
    });
    expect(fixtures.quotaCounts.get(fixtures.child.id)).toBe(5);
  });

  it("rejects unverified accounts and recipient overrides without sending", async () => {
    fixtures.user.email_confirmed_at = null;
    const unverified = await fetch(`${baseUrl}/visual-worksheets/email`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ childId: fixtures.child.id, templateId: "cut-paste-shapes", difficulty: "easy" }),
    });
    expect(unverified.status).toBe(403);

    fixtures.user.email_confirmed_at = "2026-01-01T00:00:00.000Z";
    const overridden = await fetch(`${baseUrl}/visual-worksheets/email`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "cut-paste-shapes",
        difficulty: "easy",
        to: "someone.else@example.test",
      }),
    });
    expect(overridden.status).toBe(400);
    expect(emailMocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(fixtures.writes).toBe(0);
  });

  it("returns a visible delivery error when the email provider rejects the message", async () => {
    emailMocks.sendEmailViaProvider.mockResolvedValueOnce({ ok: false, status: 503 });
    const response = await fetch(`${baseUrl}/visual-worksheets/email`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ childId: fixtures.child.id, templateId: "coloring-garden", difficulty: "easy" }),
    });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: "שליחת דף העבודה נכשלה. אפשר לנסות שוב או להוריד את הקובץ.",
    });
    expect(fixtures.quotaCounts.get(fixtures.child.id) || 0).toBe(0);
  });
});
