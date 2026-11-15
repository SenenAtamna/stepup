import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { ECO_QUESTIONNAIRES, KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  emptyEcoContext,
  emptyEcoContribution,
  type EcoContribution,
  type EcoWorkspace,
} from "@workspace/stepup-catalog/ecological-types";
import { buildEcologicalDraft } from "../src/lib/ecological-knowledge";
import { buildEcologicalDocx } from "../src/lib/ecological-docx";

it("produces an ecological TALA with approved links and linked-profile fallbacks", async () => {
  const sources: EcoContribution[] = [
    {
      id: "review-kindergarten-source", organization_id: "review-organization", child_id: "review-child",
      school_year: "2026", period: "beginning", author_id: "review-teacher",
      author_name: "גננת — נתוני בדיקה", profession: "kindergarten_teacher",
      version: 1, created_at: "2026-11-15T00:00:00.000Z",
      content: { ...emptyEcoContribution(), domainEvidence: {
        kt_goal_01: "תועדה השתתפות במפגש עם תמיכה חזותית.",
        kt_goal_03: "תועדה השלמת שלבים בפעילות שולחן.",
      } },
    },
    {
      id: "review-occupational-source", organization_id: "review-organization", child_id: "review-child",
      school_year: "2026", period: "beginning", author_id: "review-occupational-therapist",
      author_name: "מרפאה בעיסוק — נתוני בדיקה", profession: "occupational_therapist",
      version: 1, created_at: "2026-11-15T00:00:00.000Z",
      content: { ...emptyEcoContribution(), domainEvidence: {
        ot_sensory_regulation: "תועדה תנועתיות לפני ישיבה ממושכת.",
      } },
    },
  ];
  const workspace: EcoWorkspace = {
    manager: true, canContribute: true, profession: "kindergarten_teacher", currentUserId: "review-manager",
    organizationId: "review-organization", child: { name: "א.ר. — נתוני בדיקה", age: 5 },
    educationalSettingType: "special_ed_kindergarten",
    questionnaire: ECO_QUESTIONNAIRES.kindergarten_teacher, domains: [],
    contributions: sources, plans: [],
    environments: KINDERGARTEN_ENVIRONMENTS.filter((environment) =>
      ["group_meeting", "table_games", "workshop_art", "transitions"].includes(environment.id)),
    overarchingGoals: [
      { id: "45e9c79b-c54a-4da5-860f-d657a00cae01", label: "השתתפות בגן · השתתפות במשחק, בקבוצה ובפעילויות הגן", status: "פעילה" },
      { id: "45e9c79b-c54a-4da5-860f-d657a00cae02", label: "ויסות · ויסות והבעת צרכים במצבי שינוי ועומס", status: "פעילה" },
    ],
    configVersion: 1, team: [],
  };
  const content = buildEcologicalDraft(workspace, sources);
  content.context = {
    ...emptyEcoContext(),
    institution: "גן שקד — נתוני בדיקה",
    meetingDate: "2026-11-10",
    meetingDetails: "ישיבת צוות סינתטית. אבחנת אוטיזם מופיעה לצורך בדיקת מסמך בלבד.",
    documentsUsed: "תצפיות ופרופילים מסונתזים לבדיקת מבנה.",
    childWishes: "לבחור פעילות מוכרת, לשחק לצד ילדים ולהשתתף במפגש קצר.",
    parentRequests: "לשמור על שגרה ברורה ולשתף את המשפחה בהתקדמות.",
    team: "גננת; מרפאה בעיסוק; הורים — נתוני בדיקה.",
    signOff: "",
    formativeEvaluation: "נתוני בדיקה בלבד; אין בהם הערכה קלינית.",
    continuationRecommendations: "להמשיך לאסוף תצפיות ולבחון התאמות יחד עם המשפחה.",
    disagreements: "לא הוזנו חילוקי דעות בתרחיש הבדיקה.",
    accessibilityPhysical: "המרחבים נבדקו לצורך הדמיה בלבד.",
    accessibilityFurniture: "שולחן וכיסא מותאמים לפי תרחיש הבדיקה.",
    accessibilityTrips: "לפני יציאה תינתן הכנה חזותית.",
    accessibilityAssistiveTech: "לוח חזותי יוצג לצד ההנחיות.",
    evaluationDate: "2026-11-10",
    evaluationTeam: "גננת ומרפאה בעיסוק — נתוני בדיקה.",
    accessibilityRecommendations: "לצמצם עומס חזותי, להכין לשינויים ולהציע בחירה.",
    communityReferrals: "לא נוצרה הפניה בתרחיש הבדיקה.",
  };
  content.professionalProfileFallbacks = [
    {
      sourceId: sources[0].id, profession: sources[0].profession,
      strengths: ["נהנה/ית מפעילויות מוכרות ומגיב/ה ללוח חזותי."],
      supportFocuses: ["נדרשת הכנה קצרה לפני מעבר."],
      homeRecommendations: ["לתרגל רצף של שתי פעולות מוכרות בעזרת תמונות."],
    },
    {
      sourceId: sources[1].id, profession: sources[1].profession,
      strengths: ["מגיב/ה היטב לתנועה קצרה."],
      supportFocuses: ["נדרשות הפסקות תנועה מתוכננות."],
      homeRecommendations: ["לשלב פעילות תנועה קצרה לפני ישיבה בבית."],
    },
  ];
  Object.assign(content, {
    fictionalDemo: true,
    demoLabel: "נתונים מסונתזים לבדיקת מבנה בלבד; אין להשתמש לקבלת החלטות קליניות.",
  });

  const candidate = (domainId: string, text: string) => {
    const found = content.candidates.find((item) => item.domainId === domainId && item.goal.includes(text));
    if (!found) throw new Error(`No approved test candidate found for ${domainId}`);
    return found;
  };
  const meeting = candidate("kt_goal_01", "ישתתף במפגש קבוצתי");
  const meetingObjective = candidate("kt_goal_01", "יישב במקום המוסכם");
  const tabletop = candidate("kt_goal_03", "יבצע רצף פעילות מובנית");
  const tabletopObjective = candidate("kt_goal_03", "יבחר משחק");
  const sensory = candidate("ot_sensory_regulation", "מתן קלט פרופריוצפטיבי");
  const sensoryObjective = candidate("ot_sensory_regulation", "אפשרות לתנועה עדינה");
  content.goals = [
    {
      candidateId: meeting.id, environmentIds: ["transitions"],
      timeline: "עד הערכת אמצע שנה (ינואר 2027)", evaluation: "ב־4 מתוך 5 מפגשים",
      objectives: [{ candidateId: meetingObjective.id, timeline: "עד אמצע שנה", evaluation: "7 דקות ב־4 מתוך 5 מפגשים" }],
    },
    {
      candidateId: tabletop.id, environmentIds: ["table_games"],
      timeline: "שנת לימודים 2026–2027", evaluation: "ב־3 מתוך 4 פעילויות",
      overarchingGoalIds: [workspace.overarchingGoals[0].id],
      objectives: [{ candidateId: tabletopObjective.id, timeline: "עד אמצע שנה", evaluation: "בחירה ב־4 מתוך 5 הזדמנויות" }],
    },
    {
      candidateId: sensory.id, environmentIds: ["table_games"],
      timeline: "עד הערכת אמצע שנה (ינואר 2027)", evaluation: "ב־4 מתוך 5 הזדמנויות",
      objectives: [{ candidateId: sensoryObjective.id, timeline: "עד אמצע שנה", evaluation: "חזרה לפעילות בתוך 2 דקות" }],
    },
  ];

  const plan = {
    id: "synthetic-ecological-review", version: 1, status: "draft" as const,
    school_year: "2026–2027", period: "beginning",
    author_name: "מנהלת — נתוני בדיקה", created_at: "2026-11-15", content,
  };
  const buffer = await buildEcologicalDocx(plan);
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "ecological-docx-review-"));
  try {
    const temporaryFile = join(temporaryDirectory, "plan.docx");
    writeFileSync(temporaryFile, buffer);
    const xml = execFileSync("unzip", ["-p", temporaryFile, "word/document.xml"], { encoding: "utf8" });
    const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join(" ");
    expect(visibleText).toContain("מפגש קבוצתי");
    expect(visibleText).toContain("סדנה ויצירה ומשחקי שולחן");
    expect(visibleText).toContain("ויסות והבעת צרכים במצבי שינוי ועומס");
    expect(visibleText).toContain("נהנה/ית מפעילויות מוכרות ומגיב/ה ללוח חזותי.");
    expect(visibleText).toContain("לשלב פעילות תנועה קצרה לפני ישיבה בבית.");
    expect(visibleText).toContain("נתוני בדיקה");
    expect(visibleText).toContain("הופק ע״י STEPUP");
    expect(visibleText).toContain("טרם אושרה");
    expect(visibleText).not.toContain("טיוטה");
    expect(visibleText).not.toContain("לא נמצאה מטרת־על מאושרת מתאימה.");
    expect(visibleText).not.toContain("לא תועד");
    if (process.env.ECO_EXPORT_REVIEW === "1") {
      const outputDirectory = resolve(process.cwd(), "../../generated-artifacts");
      mkdirSync(outputDirectory, { recursive: true });
      writeFileSync(join(outputDirectory, "תלא-אקולוגית-מעודכנת-לבדיקה.docx"), buffer);
    }
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
