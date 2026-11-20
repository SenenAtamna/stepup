import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validatePlanDocumentContent, type PlanDocumentContent } from "@workspace/stepup-catalog/plan-documents";
import { buildTachiInclusionDocx } from "../src/lib/tachi-docx";

const classTeacherId = "00000000-0000-4000-8000-000000000001";
const inclusionTeacherId = "00000000-0000-4000-8000-000000000002";
const managerId = "00000000-0000-4000-8000-000000000003";
const therapistId = "00000000-0000-4000-8000-000000000004";

const input = (stage: string, extraValues: Record<string, unknown> = {}) => ({
  documentType: "tachi_inclusion_plan" as const,
  childName: "תלמידה לבדיקה",
  age: 5,
  className: "גן חובה",
  organizationName: "גן שקד",
  schoolYear: "2026-2027",
  period: "תחילת שנה",
  status: "submitted" as const,
  version: 1,
  authorName: "צוות הגן",
  updatedAt: "2026-11-19T09:00:00.000Z",
  generatedAt: "2026-11-19T10:00:00.000Z",
  content: {
    values: {
      evaluation_stage: stage,
      student_strengths_and_interests: "נהנית ממשחקי בנייה.",
      student_voice: "מבקשת לבחור עם מי לשחק.",
      parent_requests: "ההורים מבקשים עדכון תקופתי.",
      support_services_allocated: ["הוראה מותאמת (גננת שילוב / מורה שילוב)"],
      intervention_models: ["טיפול מוכלל בסביבת הלמידה", "היוועצות"],
      aide_eligibility: "כן",
      aide_role_definition: "לעודד יוזמה ולהפחית תיווך בהדרגה.",
      evaluation_date: "2027-01-15",
      progress_and_adjustments_needed: extraValues.progress_and_adjustments_needed ?? "",
      ...extraValues,
    },
    repeatSections: {
      functional_profile: [{
        id: "profile-domain-1",
        values: {
          functional_domain: "חברתי",
          strengths: "יוזמת משחק עם חברה מוכרת.",
          support_focus: "זקוקה לתמיכה בהצטרפות לקבוצה.",
          documented_evidence: "תצפית מתאריך 10.11.",
        },
      }],
      tachi_goals: [{
        id: "goal-1",
        values: {
          goal_area: "חברתי והשתתפות בקבוצת השווים",
          annual_goal: "תצטרף לפעילות קבוצתית ותישאר בה.",
          class_curriculum_link: "השתתפות בפעילות חברתית בגן.",
          goal_baseline: "נדרשת הזמנה אישית.",
          goal_success_criteria: "בארבע מתוך חמש הזדמנויות.",
          goal_timeframe: "עד סוף השנה",
          goal_responsible_role: "מחנכת / גננת",
          goal_responsible_person_id: classTeacherId,
        },
        objectives: [
          {
            id: "objective-1",
            values: {
              objective: "תבחר פעילות קבוצתית מתוך שתי אפשרויות.",
              success_criteria: "בארבע מתוך חמש הזדמנויות.",
              timeframe: "עד דצמבר",
              accommodation_types: ["התאמה"],
              accommodations: "בחירה חזותית.",
              responsible_role: "מחנכת / גננת",
              responsible_person_id: classTeacherId,
            },
          },
          {
            id: "objective-2",
            values: {
              objective: "תצטרף למשחק לאחר הזמנה אחת.",
              success_criteria: "בארבע מתוך חמש הזדמנויות.",
              timeframe: "עד ינואר",
              accommodation_types: ["שינוי"],
              accommodations: "קבוצה קטנה בתחילת התרגול.",
              responsible_role: "מורת שילוב",
              responsible_person_id: inclusionTeacherId,
            },
          },
          {
            id: "objective-3",
            values: {
              objective: "תשתתף בשלושה תורות במשחק.",
              success_criteria: "בארבע מתוך חמש הזדמנויות.",
              timeframe: "עד מרץ",
              accommodation_types: ["חלופה"],
              accommodations: "אפשרות להצביע על כרטיס תור.",
              responsible_role: "צוות פרא־רפואי / טיפולי",
              responsible_person_id: therapistId,
            },
          },
        ],
      }],
    },
  } as PlanDocumentContent,
  overarchingGoalLabels: {},
  institutionalApproverName: "",
  institutionalApprovedAt: "",
  teamMembers: [
    { id: managerId, name: "מנהלת הגן", role: "מנהל/ת המסגרת", isManager: true },
    { id: classTeacherId, name: "מחנכת הכיתה (א.ר.)", profession: "גננת" },
    { id: inclusionTeacherId, name: "מורת שילוב (נ.ד.)", profession: "מורת שילוב" },
    { id: therapistId, name: "קלינאית תקשורת (ל.מ.)", profession: "קלינאות תקשורת" },
  ],
});

async function extractDocumentText(document: Buffer) {
  const directory = mkdtempSync(join(tmpdir(), "stepup-tachi-docx-"));
  const filePath = join(directory, "plan.docx");
  try {
    writeFileSync(filePath, document);
    return execFileSync("unzip", ["-p", filePath, "word/document.xml"], { encoding: "utf8" });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("official TACHI DOCX output", () => {
  it("exports the student frame, functional profile, voice, SMART objectives, adaptations, and signatures", async () => {
    const xml = await extractDocumentText(await buildTachiInclusionDocx(input("גיבוש תחילת שנה") as any));

    for (const text of [
      "תח״י — תוכנית חינוכית יחידנית",
      "גן שקד",
      "גן חובה",
      "2026-2027",
      "גיבוש תחילת שנה",
      "תאריך הפקה",
      "הוגשה לבדיקה",
      "נהנית ממשחקי בנייה",
      "זקוקה לתמיכה בהצטרפות לקבוצה",
      "מבקשת לבחור עם מי לשחק",
      "ההורים מבקשים עדכון תקופתי",
      "תבחר פעילות קבוצתית מתוך שתי אפשרויות",
      "תצטרף למשחק לאחר הזמנה אחת",
      "תשתתף בשלושה תורות במשחק",
      "אמת מידה להצלחה",
      "התאמה",
      "שינוי",
      "חלופה",
      "טיפול מוכלל בסביבת הלמידה",
      "לעודד יוזמה ולהפחית תיווך בהדרגה",
      "מנהלת הגן",
      "מחנכת הכיתה (א.ר.)",
      "מורת שילוב",
      "קלינאית תקשורת (ל.מ.)",
      "הורה / אפוטרופוס",
      "הופק ע״י STEPUP",
    ]) expect(xml).toContain(text);
    expect(xml).not.toContain("מחנכת / גננת · מחנכת הכיתה (א.ר.)");
    expect(xml).not.toContain("מורת שילוב · מורת שילוב (נ.ד.)");
    expect(xml).toContain("מחנכת הכיתה (א.ר.)");
    expect(xml).toContain("מורת שילוב (נ.ד.)");
    expect(xml).toContain("צוות פרא־רפואי · קלינאית תקשורת (ל.מ.)");
    expect(xml).not.toContain("תיאור מוקדם שאסור להציג");
  });

  it("deduplicates role labels, removes demo-only sentences from real plans, and fills documented parent signers", async () => {
    const plan = input("גיבוש תחילת שנה") as any;
    plan.content.values.parent_guardian_names = "דנה כהן\nאבי כהן";
    plan.content.values.student_voice = "מבקשת לנסות לבד. נוסח המחשה שיש לאמת מול התלמידה.";
    plan.content.values.parent_requests = "מידע המחשה אנונימי בלבד. ההורים מבקשים עדכון תקופתי.";
    plan.content.values.support_schedule_summary = "נתוני בדיקה — שעות התמיכה ייקבעו לפי החלטות הצוות.";
    const xml = await extractDocumentText(await buildTachiInclusionDocx(plan));

    expect(xml).toContain("דנה כהן");
    expect(xml).toContain("אבי כהן");
    for (const parentName of ["דנה כהן", "אבי כהן"]) {
      const nameIndex = xml.indexOf(parentName);
      const rowStart = xml.lastIndexOf("<w:tr", nameIndex);
      const rowEnd = xml.indexOf("</w:tr>", nameIndex);
      const parentRow = xml.slice(rowStart, rowEnd);
      const cellTexts = [...parentRow.matchAll(/<w:t(?:\s+[^>]*)?>(.*?)<\/w:t>/g)]
        .map((match) => match[1]);
      expect(cellTexts).toHaveLength(4);
      expect(cellTexts[1]).toContain(parentName);
      expect(cellTexts[2]).toContain("________");
      expect(cellTexts[3]).toContain("________");
    }
    expect(xml).not.toContain("נוסח המחשה");
    expect(xml).not.toContain("מידע המחשה");
    expect(xml).not.toContain("נתוני בדיקה");

    const explicitSample = {
      ...plan,
      demoLabel: "נתונים אנונימיים להמחשה בלבד",
      content: {
        ...plan.content,
        values: { ...plan.content.values, student_voice: "נוסח המחשה שמותר בתבנית מסומנת." },
      },
    };
    const sampleXml = await extractDocumentText(await buildTachiInclusionDocx(explicitSample));
    expect(sampleXml).toContain("נתונים אנונימיים להמחשה בלבד");
    expect(sampleXml).toContain("נוסח המחשה שמותר בתבנית מסומנת");
  });

  it("renders linked practice counts, date, status, staff, and the latest note", async () => {
    const plan = {
      ...input("הערכת ביניים"),
      practiceSummary: [{
        parentGoal: "תצטרף לפעילות קבוצתית ותישאר בה.",
        objective: "תבחר פעילות קבוצתית מתוך שתי אפשרויות.",
        sessionCount: 3,
        lastPracticeDate: "2027-01-12",
        lastStatus: "in_progress",
        lastNote: "בחרה משחק בכרטיס חזותי.",
        teamMemberNames: ["מחנכת הגן"],
      }],
    } as any;
    const xml = await extractDocumentText(await buildTachiInclusionDocx(plan));
    expect(xml).toContain("תצטרף לפעילות קבוצתית ותישאר בה");
    expect(xml).toContain("תבחר פעילות קבוצתית מתוך שתי אפשרויות");
    expect(xml).toContain("3");
    expect(xml).toContain("12.01.2027");
    expect(xml).toContain("בתהליך");
    expect(xml).toContain("מחנכת הגן");
    expect(xml).toContain("בחרה משחק בכרטיס חזותי");
  });

  it("validates optional parent and guardian names in the TACHI schema", () => {
    const result = validatePlanDocumentContent("tachi_inclusion_plan", {
      values: { parent_guardian_names: "דנה כהן\nאבי כהן" },
      repeatSections: {},
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content.values.parent_guardian_names).toBe("דנה כהן\nאבי כהן");
  });

  it("leaves beginning-of-year evaluation blank and includes documented interim evaluation", async () => {
    const beginningXml = await extractDocumentText(await buildTachiInclusionDocx(input(
      "גיבוש תחילת שנה",
      { progress_and_adjustments_needed: "תיאור מוקדם שאסור להציג" },
    ) as any));
    expect(beginningXml).not.toContain("תיאור מוקדם שאסור להציג");
    expect(beginningXml).toContain("הערכת ביניים");
    expect(beginningXml).toContain("הערכה מסכמת");
    expect(beginningXml).toContain("למילוי במועד המתאים");

    const interimXml = await extractDocumentText(await buildTachiInclusionDocx(input(
      "הערכת ביניים",
      { progress_and_adjustments_needed: "מצטרפת למשחק בשלוש מתוך חמש הזדמנויות." },
    ) as any));
    expect(interimXml).toContain("מצטרפת למשחק בשלוש מתוך חמש הזדמנויות");
    expect(interimXml).toContain("הערכת ביניים");
  });
});
