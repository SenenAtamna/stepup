import React, { useState } from "react";
import { Download, FileText, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { invokeApi } from "@/lib/apiClient";

type AnnualPlanPeriod = {
  label: string;
  objective: string;
  strategies: string[];
  mediation: string[];
  activities: string[];
  successIndicators: string[];
  sessionActivityBank: Array<{ channel: string; activity: string }>;
};

type AnnualPlanSessionGoalAllocation = {
  goalId: string;
  description: string;
  sessionCount?: number;
};

type AnnualPlanSessionBlock = {
  label: string;
  sessionStart?: number;
  sessionEnd?: number;
  sessionEstimate?: number;
  guidance: string;
  allocationMode: string;
  goalAllocations: AnnualPlanSessionGoalAllocation[];
};

type AnnualPlanSessionPeriod = {
  label: string;
  sessionStart?: number;
  sessionEnd?: number;
  sessionEstimate?: number;
  goalAllocations: AnnualPlanSessionGoalAllocation[];
  blocks: AnnualPlanSessionBlock[];
};

type AnnualPlanGoal = {
  id: string;
  description: string;
  category?: string;
  matchingTemplateTitle?: string;
  periods: AnnualPlanPeriod[];
  practicalGuidance: {
    whatToDo: string[];
    whatToAvoid: string[];
    realTimeMediationExample: string;
    ifTooHard: string;
    ifTooEasy: string;
    recommendedMaterials: string[];
  };
};

type AnnualPlanSessionActivity = {
  sessionNumber: number;
  periodLabel: string;
  goalId: string;
  goalDescription: string;
  channel: string;
  activity: string;
};

type AnnualWorkPlanResult = {
  profession: string;
  ageBand: string;
  supportSummary: string[];
  estimatedSessions?: number;
  sessionBreakdown: AnnualPlanSessionPeriod[];
  overview: string;
  principles: string[];
  goals: AnnualPlanGoal[];
  parentRecommendations: string[];
  classroomActivities: string[];
  sessionActivities?: AnnualPlanSessionActivity[];
};

type AnnualWorkPlanWorkspaceProps = {
  childId: string;
  childName?: string | null;
  profession?: string;
  onCompleteProfile: () => void;
};

export function buildAnnualPlanFileName(
  childName: string | null | undefined,
  now = new Date(),
): string {
  const dateParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(now);
  const datePart = (type: "day" | "month" | "year") =>
    dateParts.find((part) => part.type === type)?.value ?? "";
  const date = `${datePart("day")}-${datePart("month")}-${datePart("year")}`;
  const safeName = (childName ?? "")
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return safeName
    ? `תוכנית שנתית - ${safeName} - ${date}.docx`
    : `תוכנית שנתית - ${date}.docx`;
}

function downloadDocx(base64: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatHebrewSessionCount(count: number): string {
  return count === 1 ? "מפגש אחד" : `${count} מפגשים`;
}

function formatSessionRange(start: number, end: number): string {
  return start === end
    ? `מפגש אחד (מס׳ ${start})`
    : `מפגשים ${start}–${end}`;
}

function formatGoalAllocation(allocation: AnnualPlanSessionGoalAllocation): string {
  return allocation.sessionCount === undefined
    ? allocation.description
    : `${allocation.description}: ${formatHebrewSessionCount(allocation.sessionCount)}`;
}

export function AnnualWorkPlanWorkspace({
  childId,
  childName,
  profession,
  onCompleteProfile,
}: AnnualWorkPlanWorkspaceProps) {
  const [estimatedSessions, setEstimatedSessions] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<AnnualWorkPlanResult | null>(null);
  const [docxBase64, setDocxBase64] = useState("");

  const generate = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setError("");
    setPlan(null);
    setDocxBase64("");
    const count = estimatedSessions.trim() ? Number(estimatedSessions) : undefined;
    if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 250)) {
      setError("יש להזין מספר מפגשים שלם בין 1 ל־250, או להשאיר את השדה ריק.");
      setIsGenerating(false);
      return;
    }
    try {
      const { data, error: requestError } = await invokeApi("annual-work-plans/generate", {
        childId,
        ...(count ? { estimatedSessions: count } : {}),
      });
      if (requestError) throw requestError;
      setPlan(data.annualPlan);
      setDocxBase64(data.docxBase64);
    } catch (requestError: any) {
      setError(requestError?.message || "לא ניתן ליצור כעת את תוכנית העבודה. אפשר לנסות שוב.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Card
      className="overflow-hidden border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50/70 shadow-sm"
      data-testid="annual-work-plan-workspace"
      dir="rtl"
    >
      <CardHeader className="space-y-3 pb-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-blue-100 p-2.5 text-blue-800">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <CardTitle className="text-lg font-bold text-slate-900">תוכנית עבודה שנתית</CardTitle>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              הצעה מקצועית המבוססת על הפרופיל, המטרות המאושרות והתמיכות שבתיק. אין צורך במפגש מתוזמן.
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-blue-100 bg-white/80 px-3 py-2 text-xs leading-5 text-slate-600">
          מקצוע נוכחי: <span className="font-semibold text-slate-800">{profession || "לא הוגדר"}</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">|</span>
          ההפקה משתמשת רק במטרות המאושרות המתאימות למקצוע שלך.
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="space-y-1.5">
            <label htmlFor="annual-plan-estimated-sessions" className="text-sm font-medium text-slate-800">
              מספר מפגשים משוער לשנה <span className="font-normal text-slate-500">(לא חובה)</span>
            </label>
            <Input
              id="annual-plan-estimated-sessions"
              type="number"
              min={1}
              max={250}
              step={1}
              inputMode="numeric"
              placeholder="השאירו ריק לתוכנית שנתית כללית"
              value={estimatedSessions}
              onChange={(event) => setEstimatedSessions(event.target.value)}
              disabled={isGenerating}
              className="bg-white"
              data-testid="input-annual-plan-estimated-sessions"
            />
          </div>
          <Button
            type="button"
            onClick={() => void generate()}
            disabled={isGenerating}
            className="min-h-11 w-full gap-2 sm:w-auto"
            data-testid="button-generate-annual-work-plan"
          >
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isGenerating ? "יוצרים תוכנית..." : "יצירת תוכנית שנתית"}
          </Button>
        </div>

        <p className="text-xs leading-5 text-slate-500">
          שם הילד/ה אינו נשלח ליצירת התוכנית; הוא מופיע רק בשם הקובץ שיורד למכשיר שלך.
        </p>
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert" data-testid="annual-plan-error">
            {error}
            {error.includes("להשלים גיל") && (
              <Button type="button" variant="link" className="mr-1 h-auto p-0 text-red-900 underline" onClick={onCompleteProfile}>
                להשלמת הפרופיל
              </Button>
            )}
          </div>
        )}

        {plan && (
          <div className="space-y-4 border-t border-blue-100 pt-4" data-testid="annual-plan-result" aria-live="polite">
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-slate-900">התוכנית מוכנה לעיון ולעריכה</p>
                <p className="mt-1 text-xs text-slate-500">
                  {plan.profession} · {plan.ageBand}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 gap-2"
                onClick={() => downloadDocx(docxBase64, buildAnnualPlanFileName(childName))}
                data-testid="button-download-annual-work-plan"
              >
                <Download className="h-4 w-4" />
                הורדת תוכנית Word
              </Button>
            </div>

            <section className="space-y-2">
              <h3 className="font-semibold text-slate-900">תמצית התוכנית</h3>
              <p className="rounded-xl bg-white p-3 text-sm leading-6 text-slate-700">{plan.overview}</p>
            </section>

            <section className="space-y-2">
              <h3 className="font-semibold text-slate-900">עקרונות התוכנית</h3>
              <ul className="list-inside list-disc space-y-1 rounded-xl bg-white p-3 text-sm leading-6 text-slate-700">
                {plan.principles.map((principle) => <li key={principle}>{principle}</li>)}
              </ul>
            </section>

            <section className="space-y-3" data-testid="annual-plan-session-breakdown">
              <h3 className="font-semibold text-slate-900">חלוקת מפגשים ובלוקים</h3>
              <p className="text-xs leading-5 text-slate-500">
                {plan.estimatedSessions
                  ? `חלוקה רציפה של ${formatHebrewSessionCount(plan.estimatedSessions)}, עם איזון בין המטרות.`
                  : "לא הוזן היקף מפגשים; השלבים מוצגים ללא מספור או כמות."}
              </p>
              {plan.sessionBreakdown.map((period) => (
                <article key={period.label} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
                  <div>
                    <h4 className="font-semibold text-slate-900">
                      {period.label}
                      {period.sessionStart !== undefined && period.sessionEnd !== undefined
                        ? <span className="mr-2 text-sm font-normal text-slate-600">{formatSessionRange(period.sessionStart, period.sessionEnd)}</span>
                        : period.sessionEstimate === 0
                          ? <span className="mr-2 text-sm font-normal text-slate-600">{formatHebrewSessionCount(0)} משוערים</span>
                          : <span className="mr-2 text-sm font-normal text-slate-600">שלבים יחסיים</span>}
                    </h4>
                    <p className="mt-2 text-xs leading-5 text-slate-600">
                      <span className="font-medium">חלוקה לתקופה:</span>{" "}
                      {period.goalAllocations.map(formatGoalAllocation).join(" · ")}
                    </p>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                    {period.blocks.map((block, blockIndex) => (
                      <div key={`${block.label}-${blockIndex}`} className="rounded-lg bg-slate-50 p-3">
                        <h5 className="font-semibold text-slate-800">{block.label}</h5>
                        {block.sessionStart !== undefined && block.sessionEnd !== undefined && (
                          <p className="mt-1 text-xs text-slate-500">
                            {formatSessionRange(block.sessionStart, block.sessionEnd)}
                          </p>
                        )}
                        <p className="mt-2 text-sm leading-5 text-slate-700">{block.guidance}</p>
                        <p className="mt-2 text-xs font-medium text-blue-800">{block.allocationMode}</p>
                        <ul className="mt-1 space-y-1 text-xs leading-5 text-slate-600">
                          {block.goalAllocations.map((allocation) => (
                            <li key={allocation.goalId}>{formatGoalAllocation(allocation)}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </section>

            {plan.sessionActivities?.length ? (
              <section className="space-y-2" data-testid="annual-plan-session-activities">
                <h3 className="font-semibold text-slate-900">פעילות מומלצת לכל מפגש</h3>
                <p className="text-xs leading-5 text-slate-500">
                  הפעילויות מחולקות לפי התקופה והמטרה, עם שינוי בערוץ הפעילות לאורך הרצף.
                </p>
                {plan.sessionBreakdown.map((period) => {
                  const activities = plan.sessionActivities?.filter((item) => item.periodLabel === period.label) ?? [];
                  if (!activities.length) return null;
                  return (
                    <details key={period.label} className="rounded-xl border border-slate-200 bg-white p-3">
                      <summary className="cursor-pointer font-medium text-slate-800">
                        {period.label} · {activities.length} מפגשים
                      </summary>
                      <ol className="mt-3 space-y-2">
                        {activities.map((item) => (
                          <li key={item.sessionNumber} className="rounded-lg bg-slate-50 p-3 text-sm leading-5">
                            <p className="font-medium text-slate-800">
                              מפגש {item.sessionNumber} · {item.goalDescription}
                            </p>
                            <p className="mt-1 text-xs text-blue-800">{item.channel}</p>
                            <p className="mt-1 text-slate-700">{item.activity}</p>
                          </li>
                        ))}
                      </ol>
                    </details>
                  );
                })}
              </section>
            ) : (
              <section className="space-y-2" data-testid="annual-plan-staged-activity-bank">
                <h3 className="font-semibold text-slate-900">בנק פעילויות מגוון לפי שלבי השנה</h3>
                <p className="text-xs leading-5 text-slate-500">לא הוזן מספר מפגשים, לכן הרעיונות מוצגים לפי שלב ולא כמפגשים ממוספרים.</p>
                {plan.sessionBreakdown.map((period, periodIndex) => (
                  <article key={period.label} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                    <h4 className="font-semibold text-slate-800">{period.label}</h4>
                    {plan.goals.map((goal) => {
                      const ideas = goal.periods[periodIndex]?.sessionActivityBank ?? [];
                      return (
                        <div key={goal.id}>
                          <p className="text-sm font-medium text-slate-700">{goal.description}</p>
                          <ul className="mt-1 space-y-1 text-sm leading-5 text-slate-600">
                            {ideas.map((idea) => <li key={`${idea.channel}-${idea.activity}`}><span className="font-medium">{idea.channel}:</span> {idea.activity}</li>)}
                          </ul>
                        </div>
                      );
                    })}
                  </article>
                ))}
              </section>
            )}

            <section className="space-y-3">
              <h3 className="font-semibold text-slate-900">עבודה מדורגת לפי מטרות</h3>
              {plan.goals.map((goal, goalIndex) => (
                <article key={goal.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
                  <div>
                    <h4 className="font-semibold text-slate-900">{goalIndex + 1}. {goal.description}</h4>
                    {goal.category && <p className="mt-1 text-xs text-slate-500">{goal.category}</p>}
                    {goal.matchingTemplateTitle && (
                      <p className="mt-1 text-xs text-blue-800">תבנית תואמת מהמאגר: {goal.matchingTemplateTitle}</p>
                    )}
                  </div>
                  <div className="grid gap-2 lg:grid-cols-3">
                    {goal.periods.map((period) => (
                      <div key={period.label} className="rounded-lg bg-slate-50 p-3">
                        <h5 className="font-semibold text-slate-800">{period.label}</h5>
                        <p className="mt-2 text-sm leading-5 text-slate-700">{period.objective}</p>
                        <p className="mt-2 text-xs leading-5 text-slate-600"><strong>אסטרטגיות:</strong> {period.strategies.join(" · ")}</p>
                        <p className="mt-2 text-xs leading-5 text-slate-600"><strong>תיווך:</strong> {period.mediation.join(" · ")}</p>
                        <p className="mt-2 text-xs leading-5 text-slate-600"><strong>פעילויות:</strong> {period.activities.join(" · ")}</p>
                        <p className="mt-2 text-xs leading-5 text-slate-600"><strong>מדדי הצלחה:</strong> {period.successIndicators.join(" · ")}</p>
                      </div>
                    ))}
                  </div>
                  <details className="rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-blue-950">הנחיות יישומיות למטרה</summary>
                    <div className="mt-3 grid gap-3 text-sm leading-5 text-slate-700 md:grid-cols-2">
                      <div>
                        <p className="font-semibold">מה נכון לעשות</p>
                        <ul className="mt-1 list-inside list-disc">{goal.practicalGuidance.whatToDo.map((item) => <li key={item}>{item}</li>)}</ul>
                      </div>
                      <div>
                        <p className="font-semibold">ממה כדאי להימנע</p>
                        <ul className="mt-1 list-inside list-disc">{goal.practicalGuidance.whatToAvoid.map((item) => <li key={item}>{item}</li>)}</ul>
                      </div>
                      <p><strong>דוגמה לתיווך ברגע האמת:</strong> {goal.practicalGuidance.realTimeMediationExample}</p>
                      <p><strong>אם קשה מדי:</strong> {goal.practicalGuidance.ifTooHard}</p>
                      <p><strong>אם קל מדי:</strong> {goal.practicalGuidance.ifTooEasy}</p>
                      <p><strong>ציוד וחומרים:</strong> {goal.practicalGuidance.recommendedMaterials.join(" · ")}</p>
                    </div>
                  </details>
                </article>
              ))}
            </section>

            <section className="space-y-2" data-testid="annual-plan-classroom-activities">
              <h3 className="font-semibold text-slate-900">פעילויות והתאמות ליישום בכיתה / בגן</h3>
              <ul className="list-inside list-disc space-y-1 rounded-xl bg-white p-3 text-sm leading-6 text-slate-700">
                {plan.classroomActivities.map((activity) => <li key={activity}>{activity}</li>)}
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="font-semibold text-slate-900">רעיונות פשוטים לבית</h3>
              <ul className="list-inside list-disc space-y-1 rounded-xl bg-white p-3 text-sm leading-6 text-slate-700">
                {plan.parentRecommendations.map((recommendation, index) => (
                  <li key={`${index}-${recommendation.slice(0, 24)}`}>{recommendation}</li>
                ))}
              </ul>
            </section>
            <p className="text-xs leading-5 text-slate-500">
              ההצעה אינה נשמרת בתיק ואינה מחליפה שיקול דעת מקצועי. אפשר להוריד את המסמך, לערוך אותו ולשמור באופן המתאים לכם.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
