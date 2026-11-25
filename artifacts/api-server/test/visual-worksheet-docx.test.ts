import express from "express";
import type { Server } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createStandaloneWorksheetDocx, renderWorksheetArtworkSvg } from "../src/lib/visual-worksheet-docx";
import { VISUAL_WORKSHEET_CATALOG } from "../src/lib/visual-worksheets";

const fixtures = vi.hoisted(() => ({
  child: {
    id: "4a448e27-5e77-4dd3-a94a-1b2f28f0b111",
    name: "שם חסוי שלא מיוצא",
    age: 5,
    yearly_goals: [{ id: "approved-goal-1", description: "תרגול בדיקה", status: "in_progress" }],
  },
  user: {
    id: "therapist-1",
    email: "verified.therapist@example.test",
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
  },
  profile: { profession: "ריפוי בעיסוק" },
  selections: [] as string[],
  writes: 0,
}));
const emailMocks = vi.hoisted(() => ({
  sendEmailViaProvider: vi.fn(),
}));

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
    fixtures.child.yearly_goals = [
      { id: "approved-goal-1", description: "תרגול בדיקה", status: "in_progress" },
    ];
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
      expect(documentXmlText).toContain(template.instructions);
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
      for (const xml of hebrewTextParagraphs) {
        expect(xml).toContain("<w:bidi/>");
        expect(xml).toContain("<w:jc w:val=\"right\"/>");
        expect(xml).toContain("<w:rtl/>");
        expect(xml).toContain("w:val=\"he-IL\"");
        expect(xml).toContain("w:bidi=\"he-IL\"");
      }

      const stylesXml = execFileSync("unzip", ["-p", filePath, "word/styles.xml"]).toString("utf8");
      expect(stylesXml).toContain("w:val=\"he-IL\"");
      expect(stylesXml).toContain("w:bidi=\"he-IL\"");
      expect(readFileSync(filePath).byteLength).toBeGreaterThan(10_000);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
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
    expect(fixtures.selections).toContain("children:id, age, yearly_goals");
    expect(fixtures.selections).not.toContain("children:name, age, yearly_goals");
    expect(fixtures.writes).toBe(0);
    expect(fixtures.selections.some((selection) => selection.includes("session_preparations"))).toBe(false);
  });

  it("rejects an unavailable child, mismatched age, or a goal not on the active goal list", async () => {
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

    const wrongGoal = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "matching-shapes",
        difficulty: "easy",
        goalId: "another-child-goal",
      }),
    });
    expect(wrongGoal.status).toBe(422);

    fixtures.child.yearly_goals.push({
      id: "achieved-goal",
      description: "מטרה שהושלמה",
      status: "achieved",
    });
    const achievedGoal = await fetch(`${baseUrl}/visual-worksheets/docx`, {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        childId: fixtures.child.id,
        templateId: "matching-shapes",
        difficulty: "easy",
        goalId: "achieved-goal",
      }),
    });
    expect(achievedGoal.status).toBe(422);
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
        templateId: "cut-paste-shapes",
        difficulty: "challenge",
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
    expect(fixtures.selections).toEqual([]);
    expect(fixtures.writes).toBe(0);
  });

  it("rejects unverified accounts and recipient overrides without sending", async () => {
    fixtures.user.email_confirmed_at = null;
    const unverified = await fetch(`${baseUrl}/visual-worksheets/email`, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ templateId: "cut-paste-shapes", difficulty: "easy" }),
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
      body: JSON.stringify({ templateId: "coloring-garden", difficulty: "easy" }),
    });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: "שליחת דף העבודה נכשלה. אפשר לנסות שוב או להוריד את הקובץ.",
    });
  });
});
