import { describe, expect, it } from "vitest";
import {
  buildFallbackResponse,
  buildParentSnapshotPrompt,
  buildParentUpdateFromSessions,
  ensureParentUpdateContent,
  buildProgressPrompt,
  salvageJsonResponse,
} from "../src/routes/smart-content/engine";
import { buildProgressDocxBuffer } from "../src/routes/smart-content/iep-docx";
import { getLibraryReportTemplate } from "../src/routes/smart-content/library";
import { canonicalClientType } from "../src/lib/generation-jobs";

const child: any = {
  name: "נועה",
  gender: "נקבה",
  age: 7,
  strengths: "אוהבת שירים",
  yearly_goals: [{ description: "הרחבת אוצר מילים", status: "in_progress" }],
};

const sessions = [
  {
    id: "s1",
    date: "2026-08-01",
    observations: "הילדה שיתפה פעולה בשיר מוכר והוסיפה מילה חדשה.",
    is_locked: true,
    created_at: "2026-08-01T10:00:00Z",
  },
];

describe("one-click therapist professional outputs", () => {
  it("keeps parent updates on a separate track from treatment summaries", () => {
    expect(canonicalClientType("parent_snapshot")).toBe("parent_snapshot");
    expect(canonicalClientType("summary")).toBe("summary");
  });

  it("grounds a treatment summary in the profession MD template without a custom form", () => {
    const prompt = buildProgressPrompt(child, "קלינאית תקשורת", sessions);
    const library = getLibraryReportTemplate("קלינאית תקשורת");
    expect(library).toBeTruthy();
    expect(prompt).toContain("OFFICIAL PROFESSION REPORT TEMPLATE");
    expect(prompt).not.toContain("CUSTOM FORM/TEMPLATE/EXAMPLE PROVIDED BY THERAPIST");
  });

  it("writes a warm Hebrew parent update prompt without English status codes", () => {
    const prompt = buildParentSnapshotPrompt(child, "קלינאית תקשורת", sessions);
    expect(prompt).toContain("עדכון להורים");
    expect(prompt).toContain("Warm, clear, everyday Hebrew");
    expect(prompt).toContain("personal, natural, and lightly spontaneous");
    expect(prompt).toContain("no slang, emojis, baby talk");
    expect(prompt).toContain("peeling a banana");
    expect(prompt).toContain("If there is no clear link, return an empty string");
    expect(prompt).toContain("Never output English tokens");
    expect(prompt).toContain(sessions[0].observations);
  });

  it("salvages a parent update around the Hebrew summary", () => {
    const salvaged = salvageJsonResponse(
      JSON.stringify({
        title: "עדכון להורים",
        summary: "נועה נהנתה מהשיר והעזה להוסיף מילה.",
        strengths_and_successes: ["שיתפה פעולה"],
        homeTip: "",
      }),
      "parent_snapshot",
    );
    expect(salvaged?.kind).toBe("parent_snapshot");
    expect(salvaged?.summary).toContain("נועה");
  });

  it("builds a parent update from documented sessions when AI is unavailable", () => {
    const fromSessions = buildParentUpdateFromSessions(
      child,
      [
        {
          id: "s1",
          date: "2026-08-23",
          observations:
            "הצלחה מרכזית במפגש: הצטרף למעגל בוקר\nהערות נוספות: עבד על תורנות בחלוקת דפים\nהצעד הקטן הבא: לתרגל בחירה בין שני פריטים",
          is_locked: true,
          created_at: "2026-08-23T10:00:00Z",
        },
      ],
    );
    expect(fromSessions?.kind).toBe("parent_snapshot");
    expect(fromSessions?.summary).toContain("הצטרף למעגל בוקר");
    expect(fromSessions?.summary).not.toContain("לא ניתן היה ליצור");
    expect(fromSessions?.homeTip).toContain("בחירה");
    expect(buildParentUpdateFromSessions(child, [])).toBeNull();
    expect(buildFallbackResponse("parent_snapshot", "נועה").kind).toBe("parent_snapshot");
    const ensured = ensureParentUpdateContent(child, [], undefined, {
      summary: "",
    });
    expect(ensured.kind).toBe("parent_snapshot");
    expect(ensured.summary).toMatch(/עדכון קצר להורים|מפגש/);
    expect(ensured.summary).toContain("אוהבת שירים");
  });

  it("salvages a parent update when the model puts the letter in body/paragraphs", () => {
    const fromBody = salvageJsonResponse(
      JSON.stringify({
        title: "עדכון להורים",
        body: "במפגש האחרון נועה הצטרפה לשיר.",
      }),
      "parent_snapshot",
    );
    expect(fromBody?.kind).toBe("parent_snapshot");
    expect(fromBody?.summary).toContain("הצטרפה לשיר");

    const fromParagraphs = salvageJsonResponse(
      JSON.stringify({
        paragraphs: ["שלום להורים.", "נועה שיתפה פעולה במעגל."],
      }),
      "parent_snapshot",
    );
    expect(fromParagraphs?.summary).toContain("שיתפה פעולה");
  });

  it("builds a Word document for a treatment summary with Hebrew statuses", async () => {
    const buffer = await buildProgressDocxBuffer(
      {
        kind: "treatment_summary",
        overall_status: "good",
        summary: "נרשמה התקדמות באוצר המילים.",
        goal_analysis: [
          {
            goal_description: "הרחבת אוצר מילים",
            status: "progressing",
            evidence: "הוסיפה מילה חדשה בשיר.",
          },
        ],
        strengths_and_successes: ["שיתפה פעולה"],
      },
      { childName: "נועה" },
    );
    expect(Buffer.isBuffer(buffer) || buffer instanceof Uint8Array).toBe(true);
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });
});
