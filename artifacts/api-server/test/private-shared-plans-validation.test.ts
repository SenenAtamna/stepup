import { describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { validatePlanDocumentContent } from "@workspace/stepup-catalog/plan-documents";
import { validatePrivateSharedPlanContent } from "../src/lib/private-shared-plan-validation";
import { buildPrivateSharedPlanDocx } from "../src/lib/private-shared-plan-docx";

function documentXml(docx: Buffer): string {
  let offset = 0;
  while (offset + 30 <= docx.length && docx.readUInt32LE(offset) === 0x04034b50) {
    const method = docx.readUInt16LE(offset + 8);
    const compressedSize = docx.readUInt32LE(offset + 18);
    const fileNameLength = docx.readUInt16LE(offset + 26);
    const extraLength = docx.readUInt16LE(offset + 28);
    const fileNameStart = offset + 30;
    const dataStart = fileNameStart + fileNameLength + extraLength;
    const fileName = docx.toString("utf8", fileNameStart, fileNameStart + fileNameLength);
    const compressed = docx.subarray(dataStart, dataStart + compressedSize);
    if (fileName === "word/document.xml") {
      return (method === 0 ? compressed : inflateRawSync(compressed)).toString("utf8");
    }
    offset = dataStart + compressedSize;
  }
  throw new Error("DOCX did not contain word/document.xml");
}

function xmlText(xml: string): string {
  return [...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
    .map((match) => match[1]
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, "\"")
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&"))
    .join("");
}

function documentTablePairs(xml: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (const row of xml.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)) {
    const cells = [...row[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)]
      .map((cell) => xmlText(cell[1]));
    for (let index = 0; index + 1 < cells.length; index += 2) {
      pairs.push([cells[index], cells[index + 1]]);
    }
  }
  return pairs;
}

describe("private shared-plan validation", () => {
  it("keeps incomplete TAHI drafts saveable without weakening complete validation", () => {
    const partial = { values: {}, repeatSections: {} };
    expect(validatePlanDocumentContent("tachi_inclusion_plan", partial, { requireComplete: true }).ok).toBe(false);
    expect(validatePrivateSharedPlanContent("shared_tahi", "draft", partial).ok).toBe(true);
  });

  it("keeps incomplete shared-TALA drafts saveable and requires a separate goal gate", () => {
    const partial = {
      values: {},
      repeatSections: {
        shared_ecological_goals: [{
          id: "goal-1",
          linkedGoalIds: [],
          values: { target_environments: [], measurable_objectives: "", measurable_success_indicators: "", timeframe: "" },
        }],
      },
    };
    expect(validatePrivateSharedPlanContent("shared_tala", "draft", partial).ok).toBe(true);
    expect(validatePrivateSharedPlanContent("shared_tala", "submitted", { values: {}, repeatSections: {} }))
      .toMatchObject({ ok: false, error: expect.stringContaining("לפחות מטרה") });
  });

  it("accepts a complete shared-TALA goal without applying the TAHI six-domain rule", () => {
    const completeGoal = {
      id: "goal-1",
      linkedGoalIds: [],
      values: {
        target_environments: ["חצר"],
        measurable_objectives: "יצטרף למשחק משותף",
        measurable_success_indicators: "ב-4 מתוך 5 הזדמנויות",
        timeframe: "עד סוף השנה",
      },
    };
    const result = validatePrivateSharedPlanContent("shared_tala", "submitted", {
      values: {},
      repeatSections: { shared_ecological_goals: [completeGoal] },
    });
    expect(result.ok).toBe(true);
  });

  it("builds a Word document with RTL-compatible DOCX output", async () => {
    const file = await buildPrivateSharedPlanDocx({
      planType: "shared_tala",
      childName: "ילד/ה",
      schoolYear: "2026-2027",
      settingLabel: "גן חינוך מיוחד",
      period: "beginning",
      status: "draft",
      version: 1,
      content: {
        values: {},
        repeatSections: {
          shared_ecological_goals: [{
            id: "goal-1",
            linkedGoalIds: [],
            values: {
              target_environments: ["חצר"],
              measurable_objectives: "השתתפות במשחק",
              measurable_success_indicators: "4 מתוך 5 פעמים",
              timeframe: "עד סוף השנה",
            },
          }],
        },
      },
      contributors: [{ name: "אשת צוות", profession: "גננת" }],
      teamMembers: [{ id: "therapist-1", name: "גננת" }],
    });
    expect(file.subarray(0, 2).toString()).toBe("PK");
    expect(file.length).toBeGreaterThan(500);
  });

  it("localizes period and status and keeps shared-TALA fields mapped by their own IDs", async () => {
    const file = await buildPrivateSharedPlanDocx({
      planType: "shared_tala",
      childName: "עידו ברק (Case Study לבדיקה)",
      schoolYear: "תשפ״ז",
      settingLabel: "גן חובה משלב",
      period: "beginning",
      status: "approved",
      version: 2,
      reviewedAt: "2026-01-15T23:30:00.000Z",
      content: {
        values: {
          participating_roles: ["גננת מובילה", "מרפאה בעיסוק"],
          child_voice_summary: "עידו בוחר משחקי בנייה ומבקש לשחק עם חבר.",
          family_priorities_summary: "המשפחה מבקשת לקדם עצמאות והתארגנות בבוקר.",
        },
        repeatSections: {
          shared_ecological_goals: [{
            id: "tala-goal-1",
            linkedGoalIds: [],
            values: {
              target_environments: ["משחק חופשי בגן"],
              environment_strengths: "במשחק הבנייה עידו מתמיד ומזמין חבר.",
              environment_focus_areas: "תיעוד סינתטי להמחשה בלבד — נדרשת תמיכה בכניסה למשחק חדש.",
              domain: "השתתפות חברתית",
              overarching_goal: "השתתפות פעילה ועצמאית יותר בשגרת הגן.",
              shared_participation_goal: "עידו ייזום הצטרפות למשחק עם בן גיל.",
              measurable_objectives: "ייזום או יצטרף למשחק זוגי בארבע הזדמנויות מתוך חמש.",
              measurable_success_indicators: "תיעוד הצלחה ב-4 מתוך 5 הזדמנויות במשך שבועיים.",
              timeframe: "בדיקה שבועית וסיכום עד סוף נובמבר.",
              environmental_adaptations: "הכנת שתי אפשרויות משחק והצגת כרטיס בחירה.",
              teacher_and_aide_role: "הגננת תציג בחירה ותמתין ליוזמה עצמאית לפני תיווך.",
              therapists_coordinated_role: "המרפאה בעיסוק תדגים משחק משותף ותדריך את הצוות.",
              family_partnership_role: "המשפחה תבחר משחק קצר לתרגול בבית, לפי רצונה.",
            },
          }],
        },
      },
      contributors: [{ name: "דנה כהן (בדיקה)", profession: "ריפוי בעיסוק" }],
      teamMembers: [],
      reviewer: { name: "יעל מזרחי (בדיקה)", profession: "חינוך מיוחד" },
      reviewNote: "הוחזר לתיקון: נוספה דרך תיעוד שבועית ונקבע מדד הצלחה.",
    });
    const xml = documentXml(file);
    const text = xmlText(xml);
    const pairs = documentTablePairs(xml);

    expect(text).toContain("תקופה: תחילת שנה · סטטוס: מאושרת · גרסה 2");
    expect(text).toContain("תאריך הבדיקה");
    expect(text).toContain("15/01/2026");
    expect(text).not.toContain("beginning");
    expect(text).not.toContain("approved");
    expect(text).toContain("הערת בדיקה: הוחזר לתיקון");
    expect(pairs.find(([label]) => label === "יעדים מדידים לטווח קצר")?.[1])
      .toBe("ייזום או יצטרף למשחק זוגי בארבע הזדמנויות מתוך חמש.");
    expect(pairs.find(([label]) => label.startsWith("חלקם של הגננת"))?.[1])
      .toBe("הגננת תציג בחירה ותמתין ליוזמה עצמאית לפני תיווך.");
    expect(pairs.find(([label]) => label === "לוח זמנים")?.[1])
      .toBe("בדיקה שבועית וסיכום עד סוף נובמבר.");
    expect(pairs.find(([label]) => label.startsWith("התאמות בסביבה"))?.[1])
      .toBe("הכנת שתי אפשרויות משחק והצגת כרטיס בחירה.");
    expect(pairs.find(([label]) => label.startsWith("מוקדי תמיכה בסביבה זו"))?.[1]).toBe("לא תועד");
    expect(text).not.toContain("תיעוד סינתטי");
  });

  it("keeps TAHI profile, annual goal, objectives, and measurement fields distinct", async () => {
    const file = await buildPrivateSharedPlanDocx({
      planType: "shared_tahi",
      childName: "עידו ברק (Case Study לבדיקה)",
      schoolYear: "תשפ״ז",
      settingLabel: "גן חובה משלב",
      period: "mid",
      status: "submitted",
      version: 1,
      reviewedAt: "2026-01-15T23:30:00.000Z",
      content: {
        values: {
          evaluation_stage: "הערכת ביניים",
          student_strengths_and_interests: "עידו מתעניין במכוניות, מזהה סמלים ומצליח במשחקי בנייה.",
          student_and_family_voice: "מידע קודם: עידו מבקש לעזור בחלוקת חומרים והמשפחה מבקשת עצמאות.",
          student_voice: "עידו בוחר פעילות באמצעות מילים או כרטיס תמונה.",
          parent_requests: "ההורים מבקשים לקדם התארגנות עצמאית בבוקר.",
        },
        repeatSections: {
          functional_profile: [{
            id: "profile-social",
            values: {
              functional_domain: "חברתי",
              strengths: "מזמין חבר למשחק מוכר.",
              support_focus: "זקוק לתיווך כדי להצטרף למשחק חדש.",
              documented_evidence: "תצפית בזמן משחק חופשי.",
            },
          }],
          tachi_goals: [{
            id: "tahi-goal-1",
            linkedGoalIds: [],
            values: {
              goal_area: "חברתי",
              annual_goal: "ייזום הצטרפות למשחק זוגי ויתמיד בו.",
              class_curriculum_link: "השתתפות במשחק משותף ובשגרת הגן.",
              goal_baseline: "כיום מצטרף לאחר תיווך מבוגר.",
              goal_success_criteria: "ייזום ב-4 מתוך 5 הזדמנויות בשתי סביבות.",
              goal_timeframe: "עד סוף שנת הלימודים תשפ״ז.",
              goal_responsible_role: "מחנכת הכיתה / גננת",
              goal_responsible_person_id: "staff-kindergarten",
              measurable_benchmarks: "התקדמות תיבדק לפי תצפית שבועית ורישום יוזמות.",
              homeroom_teacher_actions: "הגננת תציע משחק עם בן גיל ותפחית רמזים בהדרגה.",
              support_staff_actions: "צוות השילוב יתרגל יוזמה באמצעות משחק תפקידים.",
            },
            objectives: [
              {
                id: "objective-1",
                values: {
                  objective: "יבחר משחק אחד ויזמין אליו חבר במשפט קצר.",
                  success_criteria: "יוזמה עצמאית ב-3 מתוך 5 הזדמנויות.",
                  timeframe: "עד סוף חודש אוקטובר.",
                  measure_method: "טבלת תצפית שבועית עם סימון יוזמה עצמאית.",
                  accommodation_types: ["התאמה"],
                  accommodations: "כרטיס בחירה עם שתי אפשרויות משחק.",
                  responsible_role: "גננת",
                  responsible_person_id: "staff-kindergarten",
                },
              },
              {
                id: "objective-2",
                values: {
                  objective: "יתמיד במשחק זוגי במשך חמש דקות.",
                  success_criteria: "השתתפות במשך חמש דקות ב-4 מתוך 5 הזדמנויות.",
                  timeframe: "עד סוף חודש ינואר.",
                  measure_method: "רישום משך ההשתתפות בכל תצפית שבועית.",
                  accommodation_types: ["התאמה"],
                  accommodations: "בחירת משחק מוכר והכנה חזותית קצרה.",
                  responsible_role: "גננת",
                  responsible_person_id: "staff-kindergarten",
                },
              },
              {
                id: "objective-3",
                values: {
                  objective: "ינהל שני תורות במשחק עם תיווך שהולך ופוחת.",
                  success_criteria: "שני תורות ברצף ב-4 מתוך 5 הזדמנויות.",
                  timeframe: "עד סוף שנת הלימודים.",
                  measure_method: "ספירת התורות בטופס מעקב חודשי.",
                  accommodation_types: ["התאמה"],
                  accommodations: "סימן חזותי לתור והמתנה לתגובה עצמאית.",
                  responsible_role: "צוות שילוב",
                  responsible_person_id: "staff-inclusion",
                },
              },
            ],
          }],
        },
      },
      contributors: [{ name: "רונית לוי (בדיקה)", profession: "גננת" }],
      teamMembers: [
        { id: "staff-kindergarten", name: "רונית לוי (בדיקה)" },
        { id: "staff-inclusion", name: "יעל מזרחי (בדיקה)" },
      ],
    });
    const xml = documentXml(file);
    const text = xmlText(xml);
    const pairs = documentTablePairs(xml);
    const valueFor = (label: string) => pairs.find(([actual]) => actual === label)?.[1];

    expect(text).toContain("תקופה: הערכת ביניים · סטטוס: הוגשה לבדיקה · גרסה 1");
    expect(text).not.toContain("תאריך הבדיקה");
    expect(text).not.toContain("15/01/2026");
    expect(valueFor("חוזקות, תחומי עניין ומוקדי הצלחה במסגרת הרגילה"))
      .toBe("עידו מתעניין במכוניות, מזהה סמלים ומצליח במשחקי בנייה.");
    expect(valueFor("עמדת התלמיד/ה ובקשות ההורים — מידע שנשמר במבנה קודם"))
      .toBe("מידע קודם: עידו מבקש לעזור בחלוקת חומרים והמשפחה מבקשת עצמאות.");
    expect(valueFor("מטרה שנתית — פעולה נצפית של התלמיד/ה")).toBe("ייזום הצטרפות למשחק זוגי ויתמיד בו.");
    expect(valueFor("מועד להשגת המטרה")).toBe("עד סוף שנת הלימודים תשפ״ז.");
    expect(valueFor("יעדים ודרכי הערכה — מידע שנשמר במבנה קודם"))
      .toBe("התקדמות תיבדק לפי תצפית שבועית ורישום יוזמות.");
    expect(pairs.filter(([label]) => label === "כיצד יתועד וייבדק היעד").map(([, value]) => value))
      .toEqual([
        "טבלת תצפית שבועית עם סימון יוזמה עצמאית.",
        "רישום משך ההשתתפות בכל תצפית שבועית.",
        "ספירת התורות בטופס מעקב חודשי.",
      ]);
    expect(text).not.toContain("תיעוד סינתטי");
    expect(text).not.toContain("5.5");
  });
});
