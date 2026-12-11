import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ClipboardList,
  FileText,
  LockKeyhole,
  Sparkles,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import AddChildDialog from "@/components/AddChildDialog";
import SessionProgressChart from "@/components/SessionProgressChart";
import ClinicalInsights from "@/components/ClinicalInsights";
import { AgreedGoalsSummary } from "@/components/AgreedGoalsSummary";
import { GoalSessionProgress } from "@/components/GoalSessionProgress";
import { ChildProfileTabSwitcher } from "@/components/child-profile/ChildProfileTabSwitcher";
import type { AgreedGoal } from "@/lib/agreed-goals";
import type { Session } from "@/lib/models";

type DemoSession = Pick<Session, "date" | "observations"> & {
  id?: string;
  formData: {
    worked_goals: Array<{ id: string; status: "in_progress" | "achieved" }>;
    actual_support_level: "partial" | "independent";
  };
};

function recentSessionDate(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(9, 0, 0, 0);
  return date.toISOString();
}

const demoGoals: AgreedGoal[] = [
  {
    id: "sample-goal-communication",
    description: "בחירה עצמאית בין שתי פעילויות בתחילת מפגש",
    profession: "דוגמה התפתחותית כללית",
    environment: "קליניקה",
    successIndicator: "בוחר פעילות מתאימה ב-4 מתוך 5 הזדמנויות, לאחר הצגת שתי אפשרויות.",
    sourceLabel: "דוגמה בלבד",
    status: "in_progress",
  },
  {
    id: "sample-goal-attention",
    description: "התמדה בפעילות מובנית במשך שמונה דקות",
    profession: "דוגמה התפתחותית כללית",
    environment: "קליניקה",
    successIndicator: "משלים פעילות קצרה עם עד תזכורת אחת, בשלושה מפגשים רצופים.",
    sourceLabel: "דוגמה בלבד",
    status: "in_progress",
  },
  {
    id: "sample-goal-transition",
    description: "מעבר בין פעילויות בעזרת לוח חזותי",
    profession: "דוגמה התפתחותית כללית",
    environment: "קליניקה",
    successIndicator: "עובר לפעילות הבאה בתוך שתי דקות, תוך שימוש בלוח החזותי.",
    sourceLabel: "דוגמה בלבד",
    status: "not_started",
  },
];

const demoSessions: DemoSession[] = [
  {
    date: recentSessionDate(21),
    observations: "**שיתוף פעולה:** טוב\n**מיקוד וריכוז:** בינוני\n**התקדמות במפגש:** מתונה\nהשתתף בפעילות התאמה, ונעזר בתזכורת חזותית כדי לחזור למשימה.",
    formData: { worked_goals: [{ id: demoGoals[0].id, status: "in_progress" }], actual_support_level: "partial" },
  },
  {
    date: recentSessionDate(14),
    observations: "**שיתוף פעולה:** טוב\n**מיקוד וריכוז:** בינוני\n**התקדמות במפגש:** מתונה\nביקש עזרה לאחר רמז מילולי והמשיך בפעילות עד סופה.",
    formData: { worked_goals: [{ id: demoGoals[0].id, status: "in_progress" }, { id: demoGoals[1].id, status: "in_progress" }], actual_support_level: "partial" },
  },
  {
    date: recentSessionDate(7),
    observations: "**שיתוף פעולה:** מצוין\n**מיקוד וריכוז:** גבוה\n**התקדמות במפגש:** משמעותית\nהתמיד במשימה שמונה דקות ובחר בעצמו כרטיס לבקשת הפסקה.",
    formData: { worked_goals: [{ id: demoGoals[0].id, status: "achieved" }, { id: demoGoals[1].id, status: "in_progress" }], actual_support_level: "partial" },
  },
  {
    date: recentSessionDate(0),
    observations: "**שיתוף פעולה:** מצוין\n**מיקוד וריכוז:** גבוה\n**התקדמות במפגש:** משמעותית\nהתחיל משימה באופן עצמאי והשתמש בלוח התמונות כדי להתכונן למעבר.",
    formData: { worked_goals: [{ id: demoGoals[0].id, status: "achieved" }, { id: demoGoals[1].id, status: "achieved" }], actual_support_level: "independent" },
  },
];

const demoProgressSessions: DemoSession[] = demoSessions.map((session, index) => {
  const workedGoals = session.formData.worked_goals;
  const goalMarkers = [
    `**מטרות שנעבדו:** ${workedGoals.map((goal) => goal.id).join("; ")}`,
    `**התקדמות מטרות:** ${workedGoals.map((goal) => `${goal.id}=${goal.status}`).join("; ")}`,
  ];
  return { ...session, observations: `${session.observations}\n${goalMarkers.join("\n")}`, id: `demo-session-${index + 1}` };
});

const demoAdaptiveSequence = [
  { title: "בחירת פעילות מתוך שתי אפשרויות", status: "בוצע", note: "בחירה עצמאית לאחר הצגת התמונות" },
  { title: "התמדה במשימה קצרה", status: "בוצע", note: "נשאר בפעילות עד לסיומה" },
  { title: "בקשת עזרה בזמן קושי", status: "השלב הבא", note: "מוכן לתרגול במפגש הבא" },
  { title: "מעבר עצמאי בין שתי פעילויות", status: "בהמשך", note: "לאחר תרגול בקשת העזרה" },
];

const tabItems = [
  { id: "sessions", label: "מפגשים", icon: <CalendarDays className="h-4 w-4" />, testId: "tab-demo-sessions" },
  { id: "programs", label: "תוכניות", icon: <Target className="h-4 w-4" />, testId: "tab-demo-programs" },
  { id: "documents", label: "מסמכים", icon: <FileText className="h-4 w-4" />, testId: "tab-demo-documents" },
];

function InlineDemoNotice() {
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border border-[#c9ded5] bg-[#edf5f0] p-4 sm:flex-row sm:items-center sm:justify-between"
      role="status"
      data-testid="demo-readonly-notice"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#386658]">
          <LockKeyhole className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-bold text-[#294e43]" data-testid="text-demo-notice-title">תצוגת דוגמה · לא נשמר</p>
          <p className="mt-0.5 text-xs leading-5 text-[#506c62]" data-testid="text-demo-notice-description">
            נתונים להמחשה בלבד — אינם נשמרים בחשבון.
          </p>
        </div>
      </div>
      <AddChildDialog
        onSuccess={() => undefined}
        trigger={
          <Button
            type="button"
            className="min-h-11 shrink-0 rounded-xl bg-[#315f50] px-4 text-sm text-white hover:bg-[#254b3e]"
            data-testid="button-create-real-child"
          >
            פתיחת תיק אמיתי ראשון
          </Button>
        }
      />
    </div>
  );
}

function ReadOnlyActionMessage({ children }: { children: string }) {
  return (
    <div
      className="rounded-xl border border-dashed border-[#cfddd5] bg-[#f5f8f5] px-4 py-3 text-sm leading-6 text-[#50675e]"
      role="status"
      data-testid="demo-action-unavailable"
    >
      <p>{children} כדי לבצע את הפעולה, יש לפתוח תיק אמיתי.</p>
      <AddChildDialog
        onSuccess={() => undefined}
        trigger={
          <Button
            type="button"
            variant="ghost"
            className="mt-1 min-h-10 px-0 font-semibold text-[#315f50] underline underline-offset-2"
            data-testid="button-create-real-child-from-demo-action"
          >
            פתיחת תיק אמיתי ראשון
          </Button>
        }
      />
    </div>
  );
}

export default function DemoChildProfile() {
  const [activeTab, setActiveTab] = useState("sessions");
  const navigate = useNavigate();

  return (
    <main dir="rtl" className="mx-auto w-full max-w-6xl space-y-5 px-3 pb-10 pt-3 sm:px-5 md:space-y-6 md:px-8">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 xl:top-2" data-testid="demo-notice-sticky">
        <InlineDemoNotice />
      </div>

      <header className="overflow-hidden rounded-[1.75rem] border border-[#e1e8e2] bg-[#f8faf7]">
        <div className="flex flex-col gap-5 p-5 sm:p-7 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#dceae1] text-xl font-bold text-[#315f50]" aria-hidden="true">
              נ׳
            </div>
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#315f50] px-2.5 py-1 text-[11px] font-bold text-white" data-testid="badge-demo-profile">תיק לדוגמה</span>
                <span className="rounded-full border border-[#d5e0d9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#53675d]" data-testid="status-demo-fictional">פרטים בדיוניים</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#253b32] sm:text-3xl" data-testid="text-demo-child-name">נועם · תיק לדוגמה</h1>
              <p className="mt-1 text-sm text-[#64766d]" data-testid="text-demo-child-details">בן 7 · כיתה ב׳ · דוגמה לתיק טיפולי</p>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#53675d]" data-testid="text-demo-profile-summary">
                תמונת מצב קצרה: ארבעה מפגשים לדוגמה, שלוש מטרות מוסכמות ורצף תרגול שמראה מה כבר נעשה ומה הצעד הבא.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row md:flex-col lg:flex-row">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2 rounded-xl border-[#d7e1da] bg-white text-[#40574c]"
              onClick={() => navigate("/dashboard")}
              data-testid="button-back-dashboard"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              חזרה ללוח המטפל
            </Button>
            <AddChildDialog
              onSuccess={() => undefined}
              trigger={
                <Button type="button" className="min-h-11 gap-2 rounded-xl bg-[#315f50] text-white hover:bg-[#254b3e]" data-testid="button-create-real-child-header">
                  פתיחת תיק אמיתי ראשון
                </Button>
              }
            />
          </div>
        </div>
        <div className="grid grid-cols-2 border-t border-[#e1e8e2] bg-white/70 sm:grid-cols-4">
          {[
            { value: "4", label: "מפגשים לדוגמה", testId: "metric-demo-sessions" },
            { value: "3", label: "מטרות מוסכמות", testId: "metric-demo-goals" },
            { value: "2 / 4", label: "שלבי רצף שתועדו", testId: "metric-demo-sequence" },
            { value: "השבוע", label: "מפגש אחרון לדוגמה", testId: "metric-demo-last-session" },
          ].map((metric) => (
            <div key={metric.testId} className="border-b border-l border-[#e7ece8] px-4 py-3 last:border-l-0 sm:border-b-0">
              <p className="font-mono text-lg font-semibold tabular-nums text-[#315f50]" data-testid={metric.testId}>{metric.value}</p>
              <p className="text-[11px] leading-5 text-[#6a7b72]">{metric.label}</p>
            </div>
          ))}
        </div>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} dir="rtl" className="space-y-5">
        <ChildProfileTabSwitcher
          items={tabItems}
          activeTab={activeTab}
          onSelect={setActiveTab}
          ariaLabel="חלקי תיק הדוגמה"
          testId="demo-profile-tabs"
          layout="single-row"
        />

        <TabsContent value="sessions" className="mt-0 space-y-5 focus-visible:outline-none" data-testid="panel-demo-sessions">
          <section className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.8fr)]">
            <Card className="overflow-hidden border-[#e0e8e2] shadow-sm">
              <CardHeader className="pb-1">
                <CardTitle className="flex items-center gap-2 text-base text-[#2d4539]">
                  <Sparkles className="h-4 w-4 text-[#648a76]" aria-hidden="true" />
                  תמונת התקדמות
                </CardTitle>
                <p className="text-xs leading-5 text-[#6a7b72]" data-testid="text-demo-chart-caption">
                  מדדים לדוגמה לאורך ארבעה מפגשים. הערכים משקפים תרחיש בדיוני בלבד.
                </p>
              </CardHeader>
              <CardContent className="pt-0">
                <SessionProgressChart sessions={demoSessions} />
              </CardContent>
            </Card>
            <div className="space-y-4">
              <ClinicalInsights sessions={demoSessions} />
              <Card className="border-[#e0e8e2] bg-[#f5f8f5] shadow-none">
                <CardContent className="p-4">
                  <p className="text-xs font-bold text-[#40594c]">מה רואים כאן?</p>
                  <p className="mt-1 text-sm leading-6 text-[#5e7066]" data-testid="text-demo-insight-explainer">
                    בדוגמה הזו שיתוף הפעולה והמיקוד משתפרים. בתיק אמיתי התובנות מחושבות מתוך תיעוד המפגשים שלך.
                  </p>
                </CardContent>
              </Card>
            </div>
          </section>

          <Card className="border-[#e0e8e2] shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-[#2d4539]">ארבעת המפגשים האחרונים</CardTitle>
              <p className="text-xs text-[#6a7b72]">סיכום קצר עם המדדים המרכזיים בכל מפגש</p>
            </CardHeader>
            <CardContent className="space-y-3">
              {demoSessions.map((session, index) => (
                <article
                  key={session.date}
                  className="grid gap-3 rounded-xl border border-[#e8ede9] bg-white p-3 sm:grid-cols-[130px_1fr] sm:items-start sm:p-4"
                  data-testid={`card-demo-session-${index + 1}`}
                >
                  <div>
                    <p className="text-sm font-bold text-[#40594c]">
                      {new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "long" }).format(new Date(session.date))}
                    </p>
                    <p className="mt-1 text-[11px] text-[#839087]">מפגש {index + 1} · דוגמה</p>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        session.observations.match(/\*\*שיתוף פעולה:\*\* ([^\n]+)/)?.[1],
                        session.observations.match(/\*\*מיקוד וריכוז:\*\* ([^\n]+)/)?.[1],
                        session.observations.match(/\*\*התקדמות במפגש:\*\* ([^\n]+)/)?.[1],
                      ].map((value, metricIndex) => (
                        <span key={metricIndex} className="rounded-full bg-[#eef4ef] px-2.5 py-1 text-[11px] font-medium text-[#486356]" data-testid={`text-demo-session-${index + 1}-metric-${metricIndex + 1}`}>
                          {["שיתוף פעולה", "מיקוד", "התקדמות"][metricIndex]} · {value}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 text-sm leading-6 text-[#596d62]">{session.observations.split("\n").slice(3).join(" ")}</p>
                  </div>
                </article>
              ))}
            </CardContent>
          </Card>
          <AgreedGoalsSummary goals={demoGoals} privateMode />
          <GoalSessionProgress goals={demoGoals} sessions={demoProgressSessions} mode="private" />
          <ReadOnlyActionMessage>רישום מפגש או שינוי מדדים</ReadOnlyActionMessage>
        </TabsContent>

        <TabsContent value="programs" className="mt-0 space-y-5 focus-visible:outline-none" data-testid="panel-demo-programs">
          <AgreedGoalsSummary goals={demoGoals} privateMode />
          <section className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)]">
            <Card className="border-[#dce7df] shadow-sm" data-testid="card-demo-adaptive-sequence">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base text-[#2d4539]">
                  <BookOpen className="h-4 w-4 text-[#648a76]" aria-hidden="true" />
                  רצף תרגול אדפטיבי
                </CardTitle>
                <p className="text-xs leading-5 text-[#6a7b72]" data-testid="status-demo-sequence-progress">2 מתוך 4 שלבים תועדו · השלב הבא מוכן</p>
              </CardHeader>
              <CardContent>
                <ol className="space-y-0">
                  {demoAdaptiveSequence.map((step, index) => {
                    const isDone = index < 2;
                    const isNext = index === 2;
                    return (
                      <li key={step.title} className="relative flex gap-3 pb-5 last:pb-0" data-testid={`step-demo-sequence-${index + 1}`}>
                        {index < demoAdaptiveSequence.length - 1 && <span className="absolute right-[15px] top-8 h-[calc(100%-1.5rem)] w-px bg-[#dce7df]" aria-hidden="true" />}
                        <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                          isDone ? "border-[#6a9680] bg-[#6a9680] text-white" : isNext ? "border-[#7a9f89] bg-[#eef5ef] text-[#315f50]" : "border-[#d7e0d9] bg-white text-[#849188]"
                        }`} data-testid={`status-demo-sequence-step-${index + 1}`}>
                          {isDone ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
                        </span>
                        <div className="min-w-0 flex-1 rounded-xl border border-[#e8ede9] bg-white p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#40594c]">{step.title}</p>
                            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                              isDone ? "bg-[#e8f2eb] text-[#426b55]" : isNext ? "bg-[#f5efdf] text-[#806b39]" : "bg-[#f1f3f1] text-[#748078]"
                            }`}>{step.status}</span>
                          </div>
                          <p className="mt-1 text-xs leading-5 text-[#718077]">{step.note}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </CardContent>
            </Card>
            <div className="space-y-4">
              <GoalSessionProgress goals={demoGoals} sessions={demoProgressSessions} mode="private" />
              <ReadOnlyActionMessage>התחלת רצף חדש, סימון שלב כהושלם או שינוי תוכנית</ReadOnlyActionMessage>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="documents" className="mt-0 space-y-5 focus-visible:outline-none" data-testid="panel-demo-documents">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="border-[#e0e8e2] shadow-sm" data-testid="card-demo-iep">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base text-[#2d4539]">
                      <FileText className="h-4 w-4 text-[#648a76]" aria-hidden="true" />
                      תוכנית לימודים אישית
                    </CardTitle>
              <p className="mt-1 text-xs text-[#7a8980]">דוגמה בדיונית · שנת לימודים להמחשה</p>
                  </div>
                  <span className="rounded-full bg-[#f1f3ef] px-2.5 py-1 text-[10px] font-semibold text-[#66756b]" data-testid="status-demo-document">להמחשה בלבד</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl bg-[#f5f8f5] p-3">
                  <p className="text-xs font-bold text-[#40594c]">מוקד התוכנית</p>
                  <p className="mt-1 text-sm leading-6 text-[#5e7066]" data-testid="text-demo-iep-focus">
                    חיזוק תקשורת תפקודית והשתתפות בפעילויות מובנות, תוך שימוש ברמזים חזותיים ובהדרגת הפחתת תיווך.
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold text-[#40594c]">התאמות מוצעות בדוגמה</p>
                  <ul className="mt-2 space-y-2 text-sm leading-6 text-[#5e7066]" data-testid="list-demo-iep-accommodations">
                    <li className="flex gap-2"><span className="text-[#74957f]" aria-hidden="true">—</span>לוח חזותי קצר בתחילת פעילות ובמעברים.</li>
                    <li className="flex gap-2"><span className="text-[#74957f]" aria-hidden="true">—</span>חלוקת משימה לשלבים קצרים עם סיום ברור.</li>
                    <li className="flex gap-2"><span className="text-[#74957f]" aria-hidden="true">—</span>המתנה לתגובה לפני מתן רמז נוסף.</li>
                  </ul>
                </div>
                <ReadOnlyActionMessage>הורדת התוכנית או שיתוף שלה</ReadOnlyActionMessage>
              </CardContent>
            </Card>

            <Card className="border-[#e0e8e2] shadow-sm" data-testid="card-demo-treatment-summary">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base text-[#2d4539]">
                  <ClipboardList className="h-4 w-4 text-[#648a76]" aria-hidden="true" />
                  סיכום טיפול
                </CardTitle>
                <p className="text-xs text-[#7a8980]">קטע לדוגמה · נכתב לצורך המחשה</p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3 text-sm leading-6 text-[#5e7066]" data-testid="text-demo-treatment-summary">
                  <p><strong className="text-[#40594c]">השתתפות:</strong> נועם משתתף ברצון בפעילויות בחירה ומגיב היטב למבנה צפוי.</p>
                  <p><strong className="text-[#40594c]">התקדמות:</strong> נצפתה עלייה בהתמדה וביכולת לבקש עזרה לאחר רמז מילולי קצר.</p>
                  <p><strong className="text-[#40594c]">המשך מומלץ:</strong> להמשיך לתרגל בקשות תפקודיות ולשלב לוח חזותי במעברים.</p>
                </div>
                <div className="rounded-xl border border-[#e5ebe6] bg-[#fafbf9] p-3">
                  <p className="text-xs font-bold text-[#40594c]">חשוב לדעת</p>
                  <p className="mt-1 text-xs leading-5 text-[#718077]">המסמך אינו מסמך קליני ואינו מיועד לשימוש או להעברה. כל הפרטים בדיוניים.</p>
                </div>
                <ReadOnlyActionMessage>יצירת מסמך או עריכת הסיכום</ReadOnlyActionMessage>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <footer className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#e1e8e2] bg-white px-4 py-4 sm:flex-row sm:items-center" data-testid="demo-page-footer">
        <div>
          <p className="text-sm font-semibold text-[#40594c]">רוצים לראות את זה עם מטופל אמיתי?</p>
          <p className="mt-1 text-xs leading-5 text-[#718077]">הדוגמה לא נשמרת ולא משנה נתונים. פתיחת תיק אמיתי תתחיל תהליך רגיל.</p>
        </div>
        <AddChildDialog
          onSuccess={() => undefined}
          trigger={
            <Button type="button" className="min-h-11 gap-2 rounded-xl bg-[#315f50] px-4 text-white hover:bg-[#254b3e]" data-testid="button-create-real-child-footer">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              פתיחת תיק אמיתי ראשון
            </Button>
          }
        />
      </footer>
    </main>
  );
}
