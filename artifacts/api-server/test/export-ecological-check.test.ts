import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { it } from "vitest";
import { ECO_QUESTIONNAIRES, KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  emptyEcoContext,
  emptyEcoContribution,
  type EcoContribution,
  type EcoWorkspace,
} from "@workspace/stepup-catalog/ecological-types";
import { buildEcologicalDraft } from "../src/lib/ecological-knowledge";
import { buildEcologicalDocx } from "../src/lib/ecological-docx";

it("exports a clearly marked ecological TALA file for visual review", async () => {
  const sources: EcoContribution[] = [
    {
      id: "review-kindergarten-source",
      organization_id: "review-organization",
      child_id: "review-child",
      school_year: "2026",
      period: "beginning",
      author_id: "review-teacher",
      author_name: "גננת — נתוני בדיקה",
      profession: "kindergarten_teacher",
      version: 1,
      created_at: "2026-11-15T00:00:00.000Z",
      content: {
        ...emptyEcoContribution(),
        domainEvidence: {
          kt_goal_01: "בישיבת צוות סינתטית תועדה השתתפות במפגש עם תמיכה חזותית.",
          kt_goal_03: "בפעילות שולחן סינתטית תועדה השלמת שני שלבים עם תיווך.",
        },
      },
    },
    {
      id: "review-occupational-source",
      organization_id: "review-organization",
      child_id: "review-child",
      school_year: "2026",
      period: "beginning",
      author_id: "review-occupational-therapist",
      author_name: "מרפאה בעיסוק — נתוני בדיקה",
      profession: "occupational_therapist",
      version: 1,
      created_at: "2026-11-15T00:00:00.000Z",
      content: {
        ...emptyEcoContribution(),
        domainEvidence: {
          ot_sensory_regulation: "תצפית בדיקה תיארה צורך בתנועה קצרה לפני ישיבה ממושכת.",
        },
      },
    },
  ];
  const workspace: EcoWorkspace = {
    manager: true,
    canContribute: true,
    profession: "kindergarten_teacher",
    currentUserId: "review-manager",
    organizationId: "review-organization",
    child: { name: "א.ר. — נתוני בדיקה", age: 5 },
    educationalSettingType: "special_ed_kindergarten",
    questionnaire: ECO_QUESTIONNAIRES.kindergarten_teacher,
    domains: [],
    contributions: sources,
    plans: [],
    environments: KINDERGARTEN_ENVIRONMENTS.filter((environment) =>
      ["group_meeting", "table_games", "workshop_art", "transitions"].includes(environment.id)),
    overarchingGoals: [
      {
        id: "45e9c79b-c54a-4da5-860f-d657a00cae01",
        label: "השתתפות בגן · השתתפות במשחק, בקבוצה ובפעילויות הגן",
        status: "פעילה",
      },
      {
        id: "45e9c79b-c54a-4da5-860f-d657a00cae02",
        label: "ויסות · ויסות והבעת צרכים במצבי שינוי ועומס",
        status: "פעילה",
      },
    ],
    configVersion: 1,
    team: [],
  };
  const content = buildEcologicalDraft(workspace, sources);
  content.context = {
    ...emptyEcoContext(),
    institution: "גן שקד — נתוני בדיקה",
    meetingDate: "2026-11-10",
    meetingDetails: "ישיבת צוות סינתטית לצורך בדיקת הפקת המסמך. אבחנת אוטיזם מופיעה כאן כנתון בדיקה בלבד.",
    documentsUsed: "תצפיות ופרופילים מסונתזים שנוצרו לצורך בדיקת מבנה המסמך.",
    childWishes: "לבחור פעילות מוכרת, לשחק לצד ילדים נוספים ולהשתתף במפגש קצר.",
    parentRequests: "לשמור על שגרה ברורה ולשתף את המשפחה בהתקדמות.",
    team: "גננת; מרפאה בעיסוק; הורים — כל הפרטים מסונתזים.",
    signOff: "",
    formativeEvaluation: "נתוני בדיקה ראשוניים בלבד; אין בהם הערכה קלינית.",
    continuationRecommendations: "להמשיך לאסוף תצפיות בסביבות הגן ולבחון את ההתאמות יחד עם המשפחה.",
    disagreements: "לא הוזנו חילוקי דעות בנתוני הבדיקה.",
    accessibilityPhysical: "המרחבים נבדקו לצורך הדמיה; אין בכך קביעה לגבי מסגרת אמיתית.",
    accessibilityFurniture: "שולחן וכיסא מותאמים לגובה הילד/ה לפי תרחיש הבדיקה.",
    accessibilityTrips: "ביציאה מהגן תיבדק הכנה חזותית מראש.",
    accessibilityAssistiveTech: "לוח חזותי פשוט יוצג לצד ההנחיות.",
    evaluationDate: "2026-11-10",
    evaluationTeam: "גננת ומרפאה בעיסוק — נתוני בדיקה.",
    accessibilityRecommendations: "לצמצם עומס חזותי, להכין לשינויים ולהציע בחירה בין שתי אפשרויות.",
    communityReferrals: "לא נוצרה הפניה לגורם קהילתי בתרחיש הבדיקה.",
  };
  content.professionalProfileFallbacks = [
    {
      sourceId: sources[0].id,
      profession: sources[0].profession,
      strengths: ["נהנה/ית מפעילויות מוכרות ומגיב/ה היטב ללוח חזותי."],
      supportFocuses: ["נדרשת הכנה קצרה לפני מעבר והצגת שלב אחד בכל פעם."],
      homeRecommendations: ["לתרגל רצף של שתי פעולות מוכרות בעזרת תמונות."],
    },
    {
      sourceId: sources[1].id,
      profession: sources[1].profession,
      strengths: ["מגיב/ה היטב לתנועה קצרה ולחומרים מוחשיים."],
      supportFocuses: ["נדרשות הפסקות תנועה מתוכננות בסביבה עמוסה."],
      homeRecommendations: ["לשלב פעילות תנועה קצרה לפני פעילות ישיבה בבית."],
    },
  ];
  Object.assign(content, {
    fictionalDemo: true,
    demoLabel: "נתונים מסונתזים לבדיקת מבנה בלבד; אין להשתמש לקבלת החלטות קליניות.",
  });

  const candidate = (domainId: string, includes: string) => {
    const match = content.candidates.find((item) =>
      item.domainId === domainId && item.goal.includes(includes));
    if (!match) throw new Error(`No approved test candidate found for ${domainId}`);
    return match;
  };
  const meetingGoal = candidate("kt_goal_01", "ישתתף במפגש קבוצתי");
  const meetingObjective = candidate("kt_goal_01", "יישב במקום המוסכם");
  const tabletopGoal = candidate("kt_goal_03", "יבצע רצף פעילות מובנית");
  const tabletopObjective = candidate("kt_goal_03", "יבחר משחק");
  const sensoryGoal = candidate("ot_sensory_regulation", "מתן קלט פרופריוצפטיבי");
  const sensoryObjective = candidate("ot_sensory_regulation", "אפשרות לתנועה עדינה");
  content.goals = [
    {
      candidateId: meetingGoal.id,
      environmentIds: ["transitions"],
      timeline: "עד הערכת אמצע שנה (ינואר 2027)",
      evaluation: "ב־4 מתוך 5 מפגשים בשבוע",
      objectives: [{
        candidateId: meetingObjective.id,
        timeline: "עד אמצע שנה",
        evaluation: "7 דקות לפחות ב־4 מתוך 5 מפגשים",
      }],
    },
    {
      candidateId: tabletopGoal.id,
      environmentIds: ["table_games"],
      timeline: "שנת לימודים 2026–2027",
      evaluation: "ב־3 מתוך 4 פעילויות שבועיות",
      overarchingGoalIds: [workspace.overarchingGoals[0].id],
      objectives: [{
        candidateId: tabletopObjective.id,
        timeline: "עד אמצע שנה",
        evaluation: "בחירה עצמאית ב־4 מתוך 5 הזדמנויות",
      }],
    },
    {
      candidateId: sensoryGoal.id,
      environmentIds: ["table_games"],
      timeline: "עד הערכת אמצע שנה (ינואר 2027)",
      evaluation: "ב־4 מתוך 5 הזדמנויות",
      objectives: [{
        candidateId: sensoryObjective.id,
        timeline: "עד אמצע שנה",
        evaluation: "חזרה לפעילות בתוך 2 דקות",
      }],
    },
  ];
  const buffer = await buildEcologicalDocx({
    id: "synthetic-ecological-review",
    version: 1,
    status: "draft",
    school_year: "2026–2027",
    period: "beginning",
    author_name: "מנהלת — נתוני בדיקה",
    created_at: "2026-11-15",
    content,
  });
  const outputPath = resolve(process.cwd(), "../../generated-artifacts/תלא-אקולוגית-מעודכנת-לבדיקה.docx");
  mkdirSync(resolve(process.cwd(), "../../generated-artifacts"), { recursive: true });
  writeFileSync(outputPath, buffer);
  console.log(`Wrote ${outputPath}`);
});
