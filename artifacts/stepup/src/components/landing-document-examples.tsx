import React, { useState } from "react";
import { ArrowLeft, Check, Download, FileText, HeartPulse, LockKeyhole, School, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  SELF_SIGNUP_PROFESSION_LABELS,
  getProfessionFormConfig,
} from "@/utils/profession-form-config";

type ProgramId = "individual" | "ecological" | "tachi";

const PROGRAMS: Array<{ id: ProgramId; label: string; shortLabel: string }> = [
  { id: "individual", label: "תל״א אישית לפי מקצוע", shortLabel: "תל״א מקצועית" },
  { id: "ecological", label: "תל״א משותפת (אקולוגית)", shortLabel: "תל״א משותפת" },
  { id: "tachi", label: "תח״י — תוכנית חינוכית יחידנית", shortLabel: "תח״י" },
];

const LANDING_CASE_STUDY = {
  child: "א׳ ל׳",
  age: "5",
  schoolYear: "תשפ״ז",
  institution: "גן אופק — גן חובה משלב (דוגמה)",
  strengths: "מגלה סקרנות ומשתתף/ת במשחק; מגיב/ה היטב לבחירה ולהדגמה חזותית.",
  challenges: "נדרשת תמיכה בהתחלת פעילות עצמאית, במעבר בין שגרות ובבקשת עזרה בזמן.",
  team: [
    "גננת מובילה",
    "מורת שילוב",
    "ריפוי בעיסוק",
    "קלינאות תקשורת",
    "פיזיותרפיה",
    "טיפול רגשי",
    "ניתוח התנהגות",
  ],
} as const;

const INDIVIDUAL_EXAMPLES: Record<
  string,
  { focus: string; goal: string; objectives: [string, string, string] }
> = {
  occupational_therapist: {
    focus: "מוטוריקה עדינה, תכנון פעולה ועצמאות בשגרת יצירה",
    goal: "ישלים/תשלים משימת יצירה קצרה תוך ארגון החומרים ושימוש בכלי עבודה מותאמים.",
    objectives: [
      "במשך 4 שבועות, יבחר/תבחר כלי וחומר אחד מתוך שתי אפשרויות ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, ישלים/תשלים רצף של 3 שלבי יצירה עם תזכורת חזותית אחת לכל היותר ב־4 מתוך 5 ניסיונות.",
      "עד סוף התקופה, יארגן/תארגן את החומרים ויחזיר/תחזיר אותם למקום עם רמז מילולי אחד לכל היותר ב־4 מתוך 5 מפגשים.",
    ],
  },
  speech_language_pathologist: {
    focus: "הבנת הוראות, הבעת בחירה והשתתפות בתור בשיחה",
    goal: "יביע/תביע בחירה או צורך וייקח/תיקח תור בשיחה קצרה בפעילות משותפת.",
    objectives: [
      "במשך 4 שבועות, יבחר/תבחר בין שתי אפשרויות באמצעות אמצעי התקשורת המתאים ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, יענה/תענה או ייזום/תיזום מסר רלוונטי אחד בשיחה קצרה ב־3 מתוך 4 פעילויות.",
      "עד סוף התקופה, יחליף/תחליף שני תורות תקשורת רצופים בתיווך פוחת ב־4 מתוך 5 הזדמנויות.",
    ],
  },
  physical_therapist: {
    focus: "שיווי משקל, תכנון תנועה והשתתפות במעבר בין פעילויות",
    goal: "יעבור/תעבור בין שתי תחנות פעילות תוך שמירה על יציבה בטוחה ותמיכה מותאמת.",
    objectives: [
      "במשך 4 שבועות, יעבור/תעבור במסלול של 3 תחנות עם הדגמה אחת ב־4 מתוך 5 ניסיונות.",
      "במשך 8 שבועות, יעלה/תעלה וירד/תרד מדרגה מותאמת תוך שימוש במעקה לפי הצורך ב־4 מתוך 5 הזדמנויות.",
      "עד סוף התקופה, ישלים/תשלים מעבר בין שתי פעילויות עם רמז חזותי בלבד ב־4 מתוך 5 ימי פעילות.",
    ],
  },
  emotional_therapist: {
    focus: "זיהוי רגשות, הבעת צורך ובחירת דרך לוויסות",
    goal: "יזהה/תזהה מצב של קושי ויבחר/תבחר דרך מוסכמת לבקש תמיכה או הפסקה.",
    objectives: [
      "במשך 4 שבועות, יבחר/תבחר סמל או מילה המתארים רגש מתוך שתי אפשרויות ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, יבקש/תבקש עזרה או הפסקה לפני עזיבת הפעילות ב־3 מתוך 4 מצבים מתאימים.",
      "עד סוף התקופה, יחזור/תחזור לפעילות לאחר שימוש באסטרטגיית ויסות שנבחרה ב־4 מתוך 5 הזדמנויות.",
    ],
  },
  behavior_analyst: {
    focus: "השתתפות, מעבר בין פעילויות ושימוש בתגובה חלופית",
    goal: "יבצע/תבצע מעבר מתוכנן בין פעילויות תוך שימוש בתגובה חלופית מוסכמת.",
    objectives: [
      "במשך 4 שבועות, יגיב/תגיב ללוח חזותי ויתחיל/תתחיל מעבר בתוך 2 דקות ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, יבקש/תבקש עזרה או זמן נוסף באמצעות תגובה חלופית ב־4 מתוך 5 הזדמנויות מתאימות.",
      "עד סוף התקופה, ישלים/תשלים מעבר עם רמז אחד לכל היותר ב־4 מתוך 5 ימי פעילות.",
    ],
  },
  class_teacher: {
    focus: "השתתפות בלמידה, הבנת הוראות והשלמת משימה מותאמת",
    goal: "ישתתף/תשתתף במשימה כיתתית מותאמת ויציג/תציג תוצר בהתאם ליעד הלימודי.",
    objectives: [
      "במשך 4 שבועות, יתחיל/תתחיל משימה לאחר הצגת הוראה אחת וצעד פתיחה חזותי ב־4 מתוך 5 שיעורים.",
      "במשך 8 שבועות, ישלים/תשלים 3 מתוך 4 שלבי משימה בעזרת התאמה מוסכמת ב־4 מתוך 5 הזדמנויות.",
      "עד סוף התקופה, יציג/תציג תשובה או תוצר בדרך שנבחרה מראש ב־4 מתוך 5 משימות.",
    ],
  },
  kindergarten_teacher: {
    focus: "השתתפות בשגרות הגן, מפגש קבוצתי והבעת בחירה",
    goal: "ישתתף/תשתתף בשגרה קבוצתית ויביע/תביע בחירה או צורך באמצעי המתאים.",
    objectives: [
      "במשך 4 שבועות, יצטרף/תצטרף למפגש לאחר הכנה חזותית ויישאר/תישאר במשך 5 דקות ב־4 מתוך 5 ימים.",
      "במשך 8 שבועות, יביע/תביע בחירה או צורך במהלך פעילות גנית ב־4 מתוך 5 הזדמנויות.",
      "עד סוף התקופה, יעבור/תעבור לפעילות הבאה עם תזכורת חזותית אחת לכל היותר ב־4 מתוך 5 מעברים.",
    ],
  },
};

const ECOLOGICAL_ENVIRONMENTS = [
  { environment: "מפגש קבוצתי", action: "בחירה והשתתפות בתור", measure: "4 מתוך 5 מפגשים" },
  { environment: "סדנה ויצירה", action: "השלמת רצף של 3 שלבים", measure: "4 מתוך 5 פעילויות" },
  { environment: "מעברים ושגרות", action: "מעבר עם רמז חזותי", measure: "4 מתוך 5 ימים" },
];

const TACHI_OBJECTIVES = [
  {
    objective: "יתחיל/תתחיל פעילות גנית לאחר בחירת צעד ראשון מתוך שתי אפשרויות.",
    measure: "בתוך 2 דקות, ב־4 מתוך 5 הזדמנויות.",
    support: "כרטיס חזותי ורשימת שלבים קצרה.",
  },
  {
    objective: "ישלים/תשלים רצף קצר של שלושה שלבים בעזרת לוח חזותי.",
    measure: "3 מתוך 4 שלבים, ב־4 מתוך 5 פעילויות.",
    support: "חלוקת הפעילות לחלקים והפחתת רמזים.",
  },
  {
    objective: "יבקש/תבקש עזרה או התאמה במהלך מעבר בין שגרות.",
    measure: "ב־4 מתוך 5 הזדמנויות מתאימות.",
    support: "בחירה בין סימן מוסכם, מילה או כרטיס עזרה.",
  },
];

function getIndividualExample(professionLabel: string) {
  const professionKey = getProfessionFormConfig(professionLabel).professionKey;
  return INDIVIDUAL_EXAMPLES[professionKey] ?? INDIVIDUAL_EXAMPLES.occupational_therapist;
}

function getProfessionSampleKey(professionLabel: string) {
  if (professionLabel === "גננת") return "kindergarten_teacher";
  return getProfessionFormConfig(professionLabel).professionKey;
}

function getDownloadHref(programId: ProgramId, profession: string) {
  const kind = programId === "individual" ? "individual" : programId;
  const query = programId === "individual"
    ? `?profession=${encodeURIComponent(getProfessionSampleKey(profession))}`
    : "";
  return `/api/public/document-examples/${kind}${query}`;
}

interface LandingDocumentExamplesProps {
  onSignup: () => void;
}

export function LandingDocumentExamples({ onSignup }: LandingDocumentExamplesProps) {
  const [programId, setProgramId] = useState<ProgramId>("individual");
  const [profession, setProfession] = useState(SELF_SIGNUP_PROFESSION_LABELS[0] ?? "ריפוי בעיסוק");
  const individualExample = getIndividualExample(profession);
  const selectedProgram = PROGRAMS.find((program) => program.id === programId) ?? PROGRAMS[0];

  return (
    <section
      aria-labelledby="document-examples-title"
      id="document-examples"
      data-testid="landing-document-examples"
      dir="rtl"
      className="landing-deferred border-y border-slate-200 bg-[#f4f7f6] px-4 py-14 md:py-20"
    >
      <div className="mx-auto max-w-5xl">
        <div className="mx-auto mb-8 max-w-2xl text-center md:mb-10">
          <p className="mb-2 text-sm font-semibold text-primary">דוגמאות למסמכים · ללא מידע אמיתי</p>
          <h2 id="document-examples-title" className="text-2xl font-bold text-slate-900 md:text-3xl">
            מסמכים שמתחילים מתפקוד ומתחברים ליום־יום
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 md:text-base">
            בחרו מסלול וצפו בהמחשה. כל הפרטים בדויים ונועדו להדגים את מבנה המסמך בלבד.
          </p>
        </div>

        <aside
          aria-label="מקרה מבחן משותף לכל דוגמאות המסמכים"
          data-testid="landing-case-study"
          className="mb-6 rounded-2xl border border-teal-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">מקרה מבחן משותף לכל הדוגמאות</h3>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">נתונים בדויים להמחשה בלבד</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CaseFact label="תלמיד/ה" value={`${LANDING_CASE_STUDY.child} · גיל ${LANDING_CASE_STUDY.age}`} />
            <CaseFact label="מסגרת" value={LANDING_CASE_STUDY.institution} />
            <CaseFact label="שנת לימודים" value={LANDING_CASE_STUDY.schoolYear} />
            <CaseFact label="מסלולים לדוגמה" value="תל״א אישית, תל״א משותפת ותח״י" />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <CaseFact label="חוזקות משותפות" value={LANDING_CASE_STUDY.strengths} />
            <CaseFact label="מוקדים לחיזוק" value={LANDING_CASE_STUDY.challenges} />
          </div>
          <div className="mt-3">
            <p className="text-xs font-bold text-slate-500">צוות רב־מקצועי בדוי</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {LANDING_CASE_STUDY.team.map((role) => (
                <span key={role} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">{role}</span>
              ))}
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            המסמכים מציגים מסלולים שונים עבור אותו מקרה להמחשה, ואינם תוכניות המאושרות במקביל.
          </p>
        </aside>

        <div className="grid items-start gap-5 lg:grid-cols-[0.72fr_1.28fr] lg:gap-8">
          <nav aria-label="בחירת מסמך לדוגמה" className="space-y-2">
            {PROGRAMS.map((program) => {
              const selected = program.id === programId;
              return (
                <button
                  key={program.id}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`button-example-${program.id}`}
                  onClick={() => setProgramId(program.id)}
                  className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-right text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                    selected
                      ? "border-primary bg-primary text-white shadow-md"
                      : "border-slate-200 bg-white text-slate-700 hover:border-primary/50 hover:bg-primary/[0.03]"
                  }`}
                >
                  <span>{program.label}</span>
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              );
            })}

            {programId === "individual" && (
              <div className="pt-3">
                <label htmlFor="example-profession" className="mb-2 block text-xs font-bold text-slate-500">
                  בחירת מקצוע מתוך 7 מקצועות
                </label>
                <select
                  id="example-profession"
                  data-testid="select-example-profession"
                  value={profession}
                  onChange={(event) => setProfession(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {SELF_SIGNUP_PROFESSION_LABELS.map((label) => (
                    <option key={label} value={label}>{label}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="mt-4 rounded-2xl border border-teal-100 bg-teal-50/80 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-teal-800">
                  {programId === "individual" ? <HeartPulse className="h-4 w-4" /> : programId === "ecological" ? <Users className="h-4 w-4" /> : <School className="h-4 w-4" />}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">{selectedProgram.shortLabel}</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    {programId === "individual"
                      ? `${profession}: הערכה ממוקדת, מטרה מקצועית ויעדי SMART מדידים.`
                      : programId === "ecological"
                        ? "דוגמה לשילוב תרומות צוות, יישום בסביבות שונות ומעקב משותף."
                        : "דוגמה לתוכנית חינוכית יחידנית עם זיקה לכיתה, התאמות ויעדים מדידים."}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 pt-2 text-xs leading-relaxed text-slate-500">
              <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              <p>כל שמות התלמידים, המדדים והנתונים בדוגמאות בדויים. אפשר לצפות בהמחשה ולהוריד מסמך Word לדוגמה.</p>
            </div>
          </nav>

          <article
            dir="rtl"
            aria-label={`תצוגת מסמך: ${selectedProgram.label}`}
            data-testid="document-example-preview"
            className="overflow-hidden rounded-[1.75rem] border border-slate-200 bg-[#fffefa] shadow-[0_16px_45px_-28px_rgba(22,47,45,0.4)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-900 px-4 py-4 text-white sm:px-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold">{selectedProgram.label}</p>
                  <p className="mt-0.5 text-xs text-slate-300">
                    {programId === "individual" ? profession : "דוגמה להמחשה"}
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-amber-200/30 bg-amber-100/10 px-3 py-1 text-xs font-bold text-amber-100">
                דוגמה בדויה
              </span>
            </div>

            <div className="space-y-5 p-4 sm:p-6 md:p-7">
              <div className="flex flex-wrap justify-between gap-3 border-b border-dashed border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-semibold text-slate-400">תלמיד/ה</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">{LANDING_CASE_STUDY.child} · נתון בדוי</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400">שנת לימודים</p>
                  <p className="mt-1 text-sm font-medium text-slate-700">{LANDING_CASE_STUDY.schoolYear}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-400">מסגרת וגיל</p>
                  <p className="mt-1 text-sm font-medium text-slate-700">{LANDING_CASE_STUDY.institution} · גיל {LANDING_CASE_STUDY.age}</p>
                </div>
              </div>

              {programId === "individual" && (
                <IndividualPlanExample profession={profession} focus={individualExample.focus} goal={individualExample.goal} objectives={individualExample.objectives} />
              )}
              {programId === "ecological" && <EcologicalPlanExample />}
              {programId === "tachi" && <TachiPlanExample />}
            </div>
            <div className="border-t border-slate-100 bg-slate-50 p-4 sm:px-6">
              <a
                href={getDownloadHref(programId, profession)}
                download
                data-testid="button-download-example-docx"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-center text-sm font-bold text-white shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                הורדת קובץ לדוגמה (DOCX)
              </a>
              <p className="mt-2 text-center text-xs leading-relaxed text-slate-500">
                הקובץ נוצר ממנוע המסמכים של STEPUP ומשתמש בנתונים בדויים בלבד.
              </p>
            </div>
          </article>
        </div>

        <div className="mt-6 flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-slate-600">רוצים לבנות מסמך משלכם? התחילו במסלול ללא עלות.</p>
          <Button
            type="button"
            onClick={onSignup}
            data-testid="button-example-signup"
            className="min-h-12 w-full rounded-2xl px-7 text-base font-bold shadow-md shadow-primary/20 sm:w-auto"
          >
            פתיחת חשבון ללא עלות
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  );
}

function IndividualPlanExample({
  profession,
  focus,
  goal,
  objectives,
}: {
  profession: string;
  focus: string;
  goal: string;
  objectives: [string, string, string];
}) {
  return (
    <div className="space-y-4" data-testid="individual-plan-example">
      <p className="text-xs font-bold text-teal-800">{profession} · מוקדי הערכה</p>
      <p className="rounded-xl bg-teal-50 p-3 text-sm leading-6 text-slate-700">{focus}</p>
      <GoalBlock title="מטרה מקצועית לדוגמה" content={goal} />
      <div>
        <h3 className="text-sm font-bold text-slate-800">יעדי SMART לדוגמה</h3>
        <ol className="mt-2 space-y-2">
          {objectives.map((objective, index) => (
            <li key={objective} className="flex gap-3 rounded-xl border border-slate-100 bg-white p-3 text-sm leading-6 text-slate-700">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{index + 1}</span>
              <span>{objective}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function EcologicalPlanExample() {
  return (
    <div className="space-y-5" data-testid="ecological-plan-example">
      <div>
        <p className="text-xs font-bold text-teal-800">תל״א אקולוגית · עבודת צוות משותפת</p>
        <h3 className="mt-2 text-lg font-extrabold text-slate-900">השתתפות בפעילויות הגן ומעבר בין שגרות</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          מטרה משותפת שנבנית מתרומות אנשי הצוות ומיושמת בסביבות היומיום של הילד/ה.
        </p>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="צוות לדוגמה">
        {LANDING_CASE_STUDY.team.map((role) => (
          <span key={role} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">{role}</span>
        ))}
      </div>
      <div className="space-y-2">
        {ECOLOGICAL_ENVIRONMENTS.map((item, index) => (
          <div key={item.environment} className="grid grid-cols-[1fr_auto] gap-3 rounded-xl border border-slate-100 bg-white p-3">
            <div>
              <p className="text-sm font-bold text-slate-800">{item.environment}</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">{item.action}</p>
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-teal-800">{item.measure}</p>
              <div className="mt-2 h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-teal-600" style={{ width: `${50 + index * 10}%` }} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">המדדים בדוגמה להמחשה בלבד; התוכנית בפועל מותאמת לילד/ה ולצוות.</p>
    </div>
  );
}

function TachiPlanExample() {
  return (
    <div className="space-y-5" data-testid="tachi-plan-example">
      <div>
        <p className="text-xs font-bold text-teal-800">תח״י · תוכנית חינוכית יחידנית</p>
        <h3 className="mt-2 text-lg font-extrabold text-slate-900">השתתפות בשגרת למידה גנית</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          זיקה לתוכנית הגנית: השתתפות במפגש, במשחק ובלמידה לפי רצף קצר.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-teal-50 p-3">
          <p className="text-xs font-bold text-teal-900">מוקד כוח</p>
          <p className="mt-1 text-sm leading-5 text-slate-700">{LANDING_CASE_STUDY.strengths}</p>
        </div>
        <div className="rounded-xl bg-amber-50 p-3">
          <p className="text-xs font-bold text-amber-900">מוקד לחיזוק</p>
          <p className="mt-1 text-sm leading-5 text-slate-700">{LANDING_CASE_STUDY.challenges}</p>
        </div>
      </div>
      <div>
        <h3 className="text-sm font-bold text-slate-800">שלושה יעדים מדידים</h3>
        <ol className="mt-2 space-y-2">
          {TACHI_OBJECTIVES.map((item, index) => (
            <li key={item.objective} className="rounded-xl border border-slate-100 bg-white p-3">
              <div className="flex gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{index + 1}</span>
                <p className="text-sm font-semibold leading-6 text-slate-800">{item.objective}</p>
              </div>
              <p className="mt-2 mr-8 text-xs leading-5 text-slate-600"><strong>מדד:</strong> {item.measure}</p>
              <p className="mr-8 text-xs leading-5 text-slate-600"><strong>התאמה:</strong> {item.support}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="text-xs font-bold text-slate-800">הנחיית סייעת לדוגמה</p>
        <p className="mt-1 text-xs leading-5 text-slate-600">להציג את הכרטיס בתחילת המשימה, להמתין ליוזמת התלמיד/ה ולהפחית רמזים בהדרגה.</p>
      </div>
    </div>
  );
}

function CaseFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 p-3">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className="mt-1 break-words text-sm leading-6 text-slate-700">{value}</p>
    </div>
  );
}

function GoalBlock({ title, content }: { title: string; content: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 text-xs font-bold text-primary">
        <Check className="h-4 w-4" aria-hidden="true" />
        {title}
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-700">{content}</p>
    </div>
  );
}
