import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { buildOrganizationDossierReports } from "../src/lib/organization-child-dossier";
import { buildChildDossierDocx } from "../src/routes/smart-content/iep-docx";

function visibleText(buffer: Buffer): string {
  const directory = mkdtempSync(join(tmpdir(), "organization-child-dossier-"));
  try {
    const file = join(directory, "dossier.docx");
    writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    return [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join(" ");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("organization child dossier Word export", () => {
  it("includes the shared plan and only active team members' individual plans", async () => {
    const activeMemberIds = ["teacher-id", "speech-id", "ot-id"];
    const individualPlans = [
      {
        document_type: "individual_discipline_tala",
        discipline_key: "kindergarten_teacher",
        school_year: "2026-2027",
        period: "beginning",
        status: "submitted",
        author_id: "teacher-id",
        updated_at: "2026-11-15T00:00:00.000Z",
        content: {
          values: { domain_strengths: "משתתף במשחק קבוצתי." },
          repeatSections: { discipline_goals: [{
            id: "teacher-goal",
            values: {
              goal_domain_category: "השתתפות",
              long_term_goal: "יצטרף לפעילות משותפת.",
              measurable_objectives: "ב־4 מתוך 5 הזדמנויות.",
              intervention_strategies: "הכנה חזותית.",
            },
          }] },
        },
      },
      {
        document_type: "individual_discipline_tala",
        discipline_key: "speech_language_therapy",
        school_year: "2026-2027",
        period: "beginning",
        status: "submitted",
        author_id: "speech-id",
        updated_at: "2026-11-15T00:00:00.000Z",
        content: {
          values: { domain_strengths: "מבין הוראות קצרות." },
          repeatSections: { discipline_goals: [{
            id: "speech-goal",
            values: {
              goal_domain_category: "תקשורת",
              long_term_goal: "יבקש עזרה באופן עצמאי.",
              measurable_objectives: "ב־4 מתוך 5 הזדמנויות.",
              intervention_strategies: "דגם מילולי ובחירה.",
            },
          }] },
        },
      },
      {
        document_type: "individual_discipline_tala",
        discipline_key: "occupational_therapy",
        school_year: "2026-2027",
        period: "beginning",
        status: "submitted",
        author_id: "ot-id",
        updated_at: "2026-11-15T00:00:00.000Z",
        content: {
          values: { domain_strengths: "מתמיד בפעילות יצירה." },
          repeatSections: { discipline_goals: [{
            id: "ot-goal",
            values: {
              goal_domain_category: "מוטוריקה עדינה",
              long_term_goal: "ישלים רצף של שלבי יצירה.",
              measurable_objectives: "ב־3 מתוך 4 פעילויות.",
              intervention_strategies: "התאמת כלי יצירה.",
            },
          }] },
        },
      },
      {
        document_type: "individual_discipline_tala",
        discipline_key: "physiotherapy",
        school_year: "2026-2027",
        period: "beginning",
        status: "submitted",
        author_id: "inactive-id",
        updated_at: "2026-11-15T00:00:00.000Z",
        content: { values: { domain_strengths: "אין לכלול איש צוות לא פעיל." } },
      },
    ];

    const ecology = {
      id: "ecological-plan-id",
      version: 1,
      status: "final",
      school_year: "2026-2027",
      period: "beginning",
      created_at: "2026-11-15T00:00:00.000Z",
      author_name: "מנהלת",
      content: {
        schemaVersion: 1,
        configVersion: 1,
        educationalSettingType: "special_ed_kindergarten",
        child: { name: "ילד בדיקה", age: 5 },
        context: {
          institution: "גן בדיקה",
          meetingDate: "2026-11-15",
          meetingDetails: "ישיבת צוות",
          documentsUsed: "תצפיות",
          childWishes: "לבחור משחק.",
          parentRequests: "לשמור על שגרה.",
          team: "גננת, קלינאית, מרפאה בעיסוק",
        },
        environments: [{ id: "group_meeting", label: "מפגש קבוצתי" }],
        overarchingGoals: [{
          id: "overarching-1",
          label: "השתתפות · השתתפות בפעילויות הגן",
          status: "פעילה",
        }],
        sources: [
          { id: "source-teacher", author_id: "teacher-id", profession: "kindergarten_teacher" },
          { id: "source-speech", author_id: "speech-id", profession: "speech_language_pathologist" },
          { id: "source-ot", author_id: "ot-id", profession: "occupational_therapist" },
          { id: "source-inactive", author_id: "inactive-id", profession: "physical_therapist" },
        ],
        candidates: [
          {
            id: "candidate-teacher",
            profession: "kindergarten_teacher",
            domainLabel: "השתתפות",
            goal: "ישתתף במפגש קבוצתי.",
            evidenceContributionIds: ["source-teacher"],
          },
          {
            id: "candidate-speech",
            profession: "speech_language_pathologist",
            domainLabel: "תקשורת",
            goal: "יבקש עזרה במפגש.",
            evidenceContributionIds: ["source-speech"],
          },
          {
            id: "candidate-ot",
            profession: "occupational_therapist",
            domainLabel: "מוטוריקה",
            goal: "ישלים פעילות יצירה.",
            evidenceContributionIds: ["source-ot"],
          },
          {
            id: "candidate-inactive",
            profession: "physical_therapist",
            domainLabel: "תנועה",
            goal: "לא לכלול מטרה ממטפל לא פעיל.",
            evidenceContributionIds: ["source-inactive"],
          },
        ],
        goals: [
          { candidateId: "candidate-teacher", environmentIds: ["group_meeting"], overarchingGoalIds: ["overarching-1"], evaluation: "ב־4 מתוך 5 מפגשים", timeline: "עד אמצע שנה" },
          { candidateId: "candidate-speech", environmentIds: ["group_meeting"], overarchingGoalIds: ["overarching-1"], evaluation: "ב־4 מתוך 5 הזדמנויות", timeline: "עד אמצע שנה" },
          { candidateId: "candidate-ot", environmentIds: ["group_meeting"], overarchingGoalIds: ["overarching-1"], evaluation: "ב־3 מתוך 4 פעילויות", timeline: "עד אמצע שנה" },
          { candidateId: "candidate-inactive", environmentIds: ["group_meeting"], evaluation: "לא להציג", timeline: "לא להציג" },
        ],
        professionalProfileFallbacks: [],
      },
    } as unknown as EcoPlan;

    const reports = buildOrganizationDossierReports({
      individualPlans,
      ecologicalPlans: [ecology],
      activeMemberIds,
      currentSchoolYear: "2026-2027",
      authorNames: new Map([
        ["teacher-id", "גננת"],
        ["speech-id", "קלינאית"],
        ["ot-id", "מרפאה בעיסוק"],
      ]),
    });
    const ecologicalReport = reports.find((report) => report.title.startsWith("תל״א כללית"));
    expect(JSON.stringify(ecologicalReport?.content.dossier_sections)).toContain("ישתתף במפגש קבוצתי.");
    expect(JSON.stringify(ecologicalReport?.content.dossier_sections)).toContain("השתתפות בפעילויות הגן");
    const buffer = await buildChildDossierDocx({
      child: {
        name: "ילד בדיקה",
        age: 5,
        class_name: "גן בדיקה",
      },
      reports,
      sessions: [],
      files: [],
    });
    const text = visibleText(buffer);

    expect(reports).toHaveLength(4);
    expect(text).toContain("תל״א כללית");
    expect(text).toContain("ריכוז המטרות המוסכמות לתוכנית");
    expect(text).toContain("תחום / מקצוע");
    expect(text).toContain("המטרה המוסכמת");
    expect(text).toContain("סביבת יישום");
    expect(text).toContain("מדד הצלחה");
    expect(text).toContain("תל״א אישית · גננת");
    expect(text).toContain("תל״א אישית · קלינאות תקשורת");
    expect(text).toContain("תל״א אישית · ריפוי בעיסוק");
    expect(text).toContain("השתתפות בפעילויות הגן");
    expect(text).toContain("מפגש קבוצתי");
    expect(text).toContain("ישתתף במפגש קבוצתי.");
    expect(text).toContain("יבקש עזרה במפגש.");
    expect(text).toContain("ישלים פעילות יצירה.");
    expect(text).toContain("ב־4 מתוך 5 הזדמנויות.");
    expect(text).not.toContain("לא לכלול מטרה ממטפל לא פעיל.");
    expect(text).not.toContain("אין לכלול איש צוות לא פעיל.");
    expect(text).not.toContain("discipline_goals");
    expect(text).not.toContain("evidenceContributionIds");
    expect(text).not.toContain("physiotherapy");
  });
});
