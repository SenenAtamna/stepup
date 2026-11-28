import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileText,
  FileDown,
  LockKeyhole,
  RefreshCw,
  Save,
  Sparkles,
  Target,
} from "lucide-react";
import {
  getGetAdaptiveSessionCycleQueryKey,
  getGetStoredAnnualWorkPlanQueryKey,
  useCreateAdaptiveSessionCycle,
  useDownloadAdaptiveSessionPreparationDocx,
  useGetAdaptiveSessionCycle,
  useGetStoredAnnualWorkPlan,
  usePrepareNextAdaptiveSessionStep,
  useResolveAdaptiveSessionStepAdaptation,
  useRecordAdaptiveSessionStep,
  useSaveStoredAnnualWorkPlan,
  useUpdateAdaptiveSessionPreparation,
} from "@workspace/api-client-react";
import type {
  AdaptiveSessionPreparationEditInput,
  AdaptiveSessionRecordInput,
  AdaptiveSessionStep,
  StandaloneVisualWorksheetDocxInput,
} from "@workspace/api-client-react";
import {
  getWorksheetDifficultyForAge,
  getWorksheetGoalTemplateIds,
  getWorksheetProfessionModule,
} from "@workspace/stepup-catalog/worksheet-professions";
import { useAuth } from "@/components/AuthProvider";
import { VISUAL_WORKSHEET_TEMPLATES } from "@/lib/visual-worksheets";
import { downloadVisualWorksheetDocx } from "@/utils/visual-worksheet-docx";
import { buildExportFilename } from "@/lib/export-filename";

type Goal = { id: string; description: string; category?: string };
type Props = {
  scope: "private" | "organization";
  childId: string;
  organizationId?: string;
  childName?: string;
  profession: string;
  approvedGoals: Goal[];
  worksheetAge?: number;
  worksheetProfileComplete?: boolean;
};

const outcomeOptions: Array<{ value: AdaptiveSessionRecordInput["outcome"]; label: string }> = [
  { value: "achieved", label: "הושג" },
  { value: "in_progress", label: "בתהליך" },
  { value: "needs_more_practice", label: "נדרש תרגול נוסף" },
];
const supportOptions: Array<{ value: AdaptiveSessionRecordInput["actualSupportLevel"]; label: string }> = [
  { value: "independent", label: "עצמאות" },
  { value: "partial", label: "תיווך חלקי" },
  { value: "full", label: "תיווך מלא" },
];
const statusLabels: Record<AdaptiveSessionStep["status"], string> = {
  planned: "מתוכנן",
  prepared: "מוכן",
  completed: "תועד",
  postponed: "נדחה",
};
const supportLabels: Record<AdaptiveSessionStep["targetSupportLevel"], string> = {
  full: "תיווך מלא",
  partial: "תיווך חלקי",
  independent: "עצמאות",
};
const difficultyLabels: Record<AdaptiveSessionStep["difficultyLevel"], string> = {
  foundation: "בסיס",
  standard: "רגיל",
  challenge: "אתגר",
};
const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" ? value : "";
const list = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const orgRequest = (scope: Props["scope"], organizationId?: string) =>
  scope === "organization" && organizationId ? { headers: { "x-organization-id": organizationId } } : undefined;
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "לא ניתן להשלים את הפעולה כרגע. אפשר לנסות שוב.";

function SkeletonWorkspace() {
  return (
    <div className="animate-pulse space-y-4" data-testid="adaptive-session-loading" aria-label="טוען את מחזור המפגשים">
      <div className="h-24 rounded-2xl bg-slate-100" />
      <div className="grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((item) => <div key={item} className="h-20 rounded-xl bg-slate-100" />)}
      </div>
      <div className="h-56 rounded-2xl bg-slate-100" />
    </div>
  );
}

export default function AdaptiveSessionLogWorkspace({
  scope,
  childId,
  organizationId,
  profession,
  approvedGoals,
  childName,
  worksheetAge,
  worksheetProfileComplete,
}: Props) {
  const { session, loading: authLoading } = useAuth();
  const authReady = !authLoading && Boolean(session?.access_token);
  const request = orgRequest(scope, organizationId);
  const cycleKey = getGetAdaptiveSessionCycleQueryKey(scope, childId);
  const planKey = getGetStoredAnnualWorkPlanQueryKey(scope, childId);
  const cycleQuery = useGetAdaptiveSessionCycle(scope, childId, {
    query: {
      enabled: authReady && Boolean(childId) && (scope !== "organization" || Boolean(organizationId)),
      queryKey: cycleKey,
    },
    request,
  });
  const planQuery = useGetStoredAnnualWorkPlan(scope, childId, {
    query: {
      enabled: authReady && Boolean(childId) && (scope !== "organization" || Boolean(organizationId)),
      queryKey: planKey,
    },
    request,
  });
  const createCycle = useCreateAdaptiveSessionCycle({ request });
  const prepareStep = usePrepareNextAdaptiveSessionStep({ request });
  const recordStep = useRecordAdaptiveSessionStep({ request });
  const savePlan = useSaveStoredAnnualWorkPlan({ request });
  const updatePreparation = useUpdateAdaptiveSessionPreparation({ request });
  const downloadPreparationDocx = useDownloadAdaptiveSessionPreparationDocx({ request });

  const response = cycleQuery.data;
  const cycle = response?.cycle ?? null;
  const storedPlan = planQuery.data?.plan ?? response?.annualPlan ?? null;
  const currentStep = cycle?.steps.find((step) => step.stepNumber === cycle.currentStep) ?? null;
  const [sessionDate, setSessionDate] = useState(localDate);
  const [outcome, setOutcome] = useState<AdaptiveSessionRecordInput["outcome"]>("in_progress");
  const [support, setSupport] = useState<AdaptiveSessionRecordInput["actualSupportLevel"]>("partial");
  const [note, setNote] = useState("");
  const [recordError, setRecordError] = useState("");
  const [createError, setCreateError] = useState("");
  const [prepareError, setPrepareError] = useState("");
  const [planError, setPlanError] = useState("");
  const [planSaved, setPlanSaved] = useState(false);
  const [worksheetError, setWorksheetError] = useState("");
  const [worksheetDownloading, setWorksheetDownloading] = useState(false);
  const [preparation, setPreparation] = useState<{ stepId: string; content: Record<string, unknown> } | null>(null);
  const [preparationDraft, setPreparationDraft] = useState<AdaptiveSessionPreparationEditInput | null>(null);
  const [preparationEditError, setPreparationEditError] = useState("");
  const resolveAdaptation = useResolveAdaptiveSessionStepAdaptation({ request });
  const [planOpen, setPlanOpen] = useState(false);

  const activeGoal = useMemo(
    () => approvedGoals.find((goal) => goal.id === currentStep?.goalId),
    [approvedGoals, currentStep?.goalId],
  );
  const content = preparation?.stepId === currentStep?.id
    ? preparation?.content ?? {}
    : asRecord(currentStep?.preparationContent);
  const visiblePreparationContent = preparationDraft || {
    opening: text(content.opening),
    core: text(content.core),
    closing: text(content.closing),
    materials: list(content.materials),
  };
  const preparationExists = currentStep?.status === "prepared" || preparation?.stepId === currentStep?.id;
  const recordedCount = cycle?.steps.filter((step) => step.status === "completed").length ?? 0;
  const pendingSuggestion = currentStep?.adaptationSuggestion?.trim()
    && currentStep.suggestedSupportLevel
    && currentStep.suggestedDifficultyLevel
    ? {
        text: currentStep.adaptationSuggestion,
        support: supportLabels[currentStep.suggestedSupportLevel],
        difficulty: difficultyLabels[currentStep.suggestedDifficultyLevel],
      }
    : null;
  const professionModule = getWorksheetProfessionModule(profession);
  const worksheetTemplates = professionModule?.implementation === "implemented"
    ? VISUAL_WORKSHEET_TEMPLATES.filter((template) => professionModule.templateIds.includes(template.templateId))
    : [];
  const ageMatchedTemplates = typeof worksheetAge === "number"
    ? worksheetTemplates.filter((template) => {
        const range = template.ageRange.match(/^(\d+)[–-](\d+)$/);
        return Boolean(range && worksheetAge >= Number(range[1]) && worksheetAge <= Number(range[2]));
      })
    : worksheetTemplates;
  const goalTemplateIds = currentStep
    ? getWorksheetGoalTemplateIds(profession, { description: currentStep.goalTitle, category: currentStep.goalArea })
    : [];
  const worksheetTemplate = ageMatchedTemplates.find((template) => goalTemplateIds.includes(template.templateId))
    || ageMatchedTemplates.find((template) => template.templateId === professionModule?.defaultFallbackTemplateId)
    || ageMatchedTemplates[0];

  const refreshCycle = () => void cycleQuery.refetch();
  const refreshPlan = () => void planQuery.refetch();

  const startCycle = () => {
    setCreateError("");
    createCycle.mutate(
      { scope, childId, data: {} },
      { onSuccess: () => { refreshCycle(); }, onError: (error) => setCreateError(errorMessage(error)) },
    );
  };

  const prepareCurrentStep = () => {
    if (!cycle || !currentStep || !sessionDate) return;
    setPrepareError("");
    prepareStep.mutate(
      { cycleId: cycle.id, data: { stepId: currentStep.id, sessionDate } },
      {
        onSuccess: (result) => {
          setPreparation({ stepId: result.step.id, content: asRecord(result.preparationContent) });
          refreshCycle();
        },
        onError: (error) => setPrepareError(errorMessage(error)),
      },
    );
  };

  const recordCurrentStep = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cycle || !currentStep || !sessionDate) return;
    setRecordError("");
    recordStep.mutate(
      {
        cycleId: cycle.id,
        stepId: currentStep.id,
        data: { outcome, actualSupportLevel: support, sessionDate, ...(note.trim() ? { therapistNote: note.trim() } : {}) },
      },
      {
        onSuccess: (result) => {
          setNote("");
          setPreparation(null);
          refreshCycle();
        },
        onError: (error) => setRecordError(errorMessage(error)),
      },
    );
  };

  const resolveCurrentSuggestion = (accept: boolean) => {
    if (!cycle || !currentStep || !pendingSuggestion) return;
    setRecordError("");
    resolveAdaptation.mutate(
      { cycleId: cycle.id, stepId: currentStep.id, data: { accept } },
      {
        onSuccess: () => refreshCycle(),
        onError: (error) => setRecordError(errorMessage(error)),
      },
    );
  };

  const saveExistingPlan = () => {
    if (!storedPlan) return;
    setPlanError("");
    setPlanSaved(false);
    savePlan.mutate(
      { scope, childId, data: { planJson: storedPlan.planJson } },
      {
        onSuccess: () => { setPlanSaved(true); refreshPlan(); },
        onError: (error) => setPlanError(errorMessage(error)),
      },
    );
  };

  const savePlanFromApprovedGoals = () => {
    if (storedPlan || approvedGoals.length === 0) return;
    setPlanError("");
    setPlanSaved(false);
    savePlan.mutate(
      {
        scope,
        childId,
        data: {
          planJson: {
            version: 1,
            title: "תוכנית עבודה שנתית",
            goals: approvedGoals.slice(0, 30).map((goal) => ({
              id: goal.id,
              description: goal.description,
              ...(goal.category ? { category: goal.category } : {}),
            })),
            sessionActivities: [],
          },
        },
      },
      {
        onSuccess: () => { setPlanSaved(true); refreshPlan(); },
        onError: (error) => setPlanError(errorMessage(error)),
      },
    );
  };

  const downloadWorksheet = async () => {
    if (!currentStep || !worksheetTemplate || worksheetProfileComplete !== true) return;
    setWorksheetError("");
    setWorksheetDownloading(true);
    try {
      await downloadVisualWorksheetDocx({
        childId,
        scope,
        templateId: worksheetTemplate.templateId as StandaloneVisualWorksheetDocxInput["templateId"],
        difficulty: typeof worksheetAge === "number" ? getWorksheetDifficultyForAge(worksheetAge) : "easy",
      }, childName, scope === "organization" && organizationId
        ? { "x-organization-id": organizationId }
        : {}, `דף עבודה מפגש ${currentStep.stepNumber}`);
    } catch (error) {
      setWorksheetError(errorMessage(error));
    } finally {
      setWorksheetDownloading(false);
    }
  };

  const savePreparationEdits = () => {
    if (!cycle || !currentStep || !preparationDraft) return;
    setPreparationEditError("");
    updatePreparation.mutate(
      { cycleId: cycle.id, stepId: currentStep.id, data: preparationDraft },
      {
        onSuccess: (result) => {
          setPreparation({ stepId: result.step.id, content: asRecord(result.preparationContent) });
          setPreparationDraft(null);
          refreshCycle();
        },
        onError: (error) => setPreparationEditError(errorMessage(error)),
      },
    );
  };

  const downloadPreparation = async () => {
    if (!cycle || !currentStep || preparationDraft) return;
    setPrepareError("");
    try {
      const blob = await downloadPreparationDocx.mutateAsync({
        cycleId: cycle.id,
        stepId: currentStep.id,
      });
      if (!blob.size) throw new Error("הקובץ שהתקבל ריק");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = buildExportFilename(`הכנת מפגש ${currentStep.stepNumber}`, childName, "docx");
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      setPrepareError(errorMessage(error));
    }
  };

  if (authLoading || cycleQuery.isLoading || planQuery.isLoading) return <SkeletonWorkspace />;
  if (!session?.access_token) {
    return (
      <section dir="rtl" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-right" role="alert" data-testid="adaptive-session-auth-required">
        <h2 className="font-bold text-amber-950">נדרשת התחברות</h2>
        <p className="mt-1 text-sm leading-6 text-amber-900">יש להתחבר מחדש כדי לטעון את יומן המפגשים.</p>
      </section>
    );
  }
  if (cycleQuery.isError) {
    return (
      <section dir="rtl" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-right" data-testid="adaptive-session-query-error" role="alert">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
          <div className="flex-1">
            <h2 className="font-bold text-rose-950">מחזור המפגשים לא נטען</h2>
            <p className="mt-1 text-sm leading-6 text-rose-800">{errorMessage(cycleQuery.error)}</p>
            <button type="button" onClick={() => void cycleQuery.refetch()} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-rose-300 bg-white px-3 text-sm font-semibold text-rose-900 transition hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500" data-testid="button-retry-adaptive-cycle">
              <RefreshCw className="h-4 w-4" /> ניסיון חוזר
            </button>
          </div>
        </div>
      </section>
    );
  }

  const planErrorBlock = planQuery.isError ? (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="alert" data-testid="adaptive-plan-query-error">
      <span>לא ניתן לטעון את תוכנית העבודה. אפשר להמשיך לפי נתוני המחזור.</span>
      <button type="button" onClick={() => void planQuery.refetch()} className="shrink-0 font-bold underline underline-offset-2" data-testid="button-retry-annual-plan">ניסיון חוזר</button>
    </div>
  ) : null;

  return (
    <section dir="rtl" className="space-y-5 text-right" data-testid="adaptive-session-log-workspace">
      <header className="overflow-hidden rounded-2xl border border-[#d9e5e6] bg-[#f3f8f7]">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dfefeb] px-2.5 py-1 text-xs font-bold text-[#285a54]" data-testid="badge-adaptive-scope">
                <LockKeyhole className="h-3.5 w-3.5" />
                {scope === "organization" ? "תיק ארגוני" : "תיק פרטי"}
              </span>
              <span className="text-xs text-slate-500" data-testid="text-adaptive-profession">{profession}</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-[#203b3c] sm:text-2xl">רצף מפגשים מסתגל</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600" data-testid="text-adaptive-workflow-description">
              תכנון בארבעה צעדים, הכנה ממוקדת ותיעוד קצר שמעדכן את הצעד הבא. הנתונים נשמרים {scope === "organization" ? "בתיק הארגוני בלבד" : "בתיק הפרטי בלבד"}.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 rounded-xl border border-white/80 bg-white/80 px-4 py-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e4f0ed] text-[#346b63]"><ClipboardCheck className="h-5 w-5" /></div>
            <div>
              <p className="text-lg font-bold leading-5 text-[#203b3c]" data-testid="text-cycle-progress">{recordedCount} מתוך 4</p>
              <p className="mt-1 text-xs text-slate-500">צעדים שתועדו</p>
            </div>
          </div>
        </div>
      </header>

      {planErrorBlock}
      {planQuery.isSuccess && !storedPlan && (
        <div className="flex gap-3 rounded-xl border border-[#e2e8e5] bg-[#fafcfb] p-4" data-testid="adaptive-plan-empty">
          <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#718782]" />
          <div>
            <p className="text-sm font-bold text-[#354b48]">לא נשמרה תוכנית עבודה שנתית</p>
            <p className="mt-1 text-xs leading-5 text-slate-600">אפשר לשמור את המטרות המאושרות הקיימות כתוכנית בסיס, או ליצור מחזור ישירות מהן. לא יומצאו מטרות חדשות.</p>
            {approvedGoals.length > 0 && (
              <button
                type="button"
                onClick={savePlanFromApprovedGoals}
                disabled={savePlan.isPending}
                className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#b9d0ca] bg-white px-3 text-sm font-bold text-[#35675f] transition hover:bg-[#eef6f3] disabled:opacity-50"
                data-testid="button-save-plan-from-goals"
              >
                {savePlan.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                שמירת תוכנית מהמטרות הקיימות
              </button>
            )}
            {planSaved && <p className="mt-2 text-xs font-semibold text-emerald-800" role="status" data-testid="status-save-annual-plan">התוכנית נשמרה.</p>}
          </div>
        </div>
      )}

      {!cycle && (
        <div className="rounded-2xl border border-dashed border-[#b9ceca] bg-white p-6 text-center sm:p-8" data-testid="adaptive-cycle-empty">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e8f2ef] text-[#37675f]"><Sparkles className="h-6 w-6" /></div>
          <h3 className="mt-3 text-lg font-bold text-[#263e3b]">אין עדיין מחזור פעיל</h3>
          <p className="mx-auto mt-1 max-w-lg text-sm leading-6 text-slate-600">יצירת מחזור משתמשת בתוכנית השמורה או במטרות המאושרות שהמערכת מחזירה. לא נשלח שם ילד/ה בבקשה.</p>
          {approvedGoals.length === 0 && !storedPlan && (
            <p className="mx-auto mt-3 max-w-lg rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700" data-testid="adaptive-cycle-goals-note">
              המערכת תבדוק מטרות פעילות ישירות בתיק. אם אין נתונים מתאימים, תוצג הודעה ברורה לאחר ניסיון היצירה.
            </p>
          )}
          {createError && <p className="mt-3 text-sm text-rose-700" role="alert" data-testid="error-create-adaptive-cycle">{createError}</p>}
          <button
            type="button"
            onClick={startCycle}
            disabled={createCycle.isPending}
            className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#35675f] px-5 text-sm font-bold text-white transition hover:bg-[#2b5751] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35675f] focus-visible:ring-offset-2"
            data-testid="button-create-adaptive-cycle"
          >
            {createCycle.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {createCycle.isPending ? "יוצר מחזור..." : "יצירת מחזור בן ארבעה צעדים"}
          </button>
        </div>
      )}

      {cycle && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="adaptive-cycle-steps">
            {cycle.steps.map((step) => {
              const isCurrent = step.stepNumber === cycle.currentStep;
              const isComplete = step.status === "completed";
              return (
                <div
                  key={step.id}
                  className={`relative min-w-0 rounded-xl border p-3 transition-colors ${isCurrent ? "border-[#79a69c] bg-[#edf6f2] shadow-sm" : isComplete ? "border-[#d7e7df] bg-[#f5faf7]" : "border-slate-200 bg-white"}`}
                  data-testid={`adaptive-step-${step.id}`}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${isComplete ? "bg-[#dceee5] text-[#286047]" : isCurrent ? "bg-[#35675f] text-white" : "bg-slate-100 text-slate-500"}`} data-testid={`adaptive-step-number-${step.id}`}>
                      {isComplete ? <Check className="h-4 w-4" /> : step.stepNumber}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500" data-testid={`adaptive-step-status-${step.id}`}>{statusLabels[step.status]}</span>
                  </div>
                  <p className="mt-3 line-clamp-2 min-h-10 text-xs font-bold leading-5 text-[#334846]" data-testid={`adaptive-step-goal-${step.id}`}>{step.goalTitle}</p>
                  <p className="mt-1 truncate text-[11px] text-slate-500" data-testid={`adaptive-step-activity-${step.id}`}>{step.goalArea}</p>
                </div>
              );
            })}
          </div>

          {pendingSuggestion && (
            <aside className="rounded-2xl border border-[#d7c9a3] bg-[#fbf8ef] p-4 sm:p-5" data-testid="adaptive-adjustment-suggestion">
              <div className="flex items-start gap-3">
                <Target className="mt-0.5 h-5 w-5 shrink-0 text-[#7b6939]" />
                <div className="flex-1">
                  <p className="text-sm font-bold text-[#3c4437]">הצעה להתאמה לצעד הבא</p>
                  <p className="mt-1 text-sm leading-6 text-[#50564a]" data-testid="text-adaptation-suggestion">{pendingSuggestion.text}</p>
                  <p className="mt-2 text-xs leading-5 text-slate-700" data-testid="text-proposed-adjustment-levels">הצעה: {pendingSuggestion.support} · רמת קושי {pendingSuggestion.difficulty}</p>
                  <p className="mt-2 text-xs leading-5 text-slate-600">ההצעה אינה משנה את התוכנית עד לאישור המטפל/ת.</p>
                  {recordError && <p className="mt-2 text-xs text-rose-700" role="alert" data-testid="error-resolve-adaptation">{recordError}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => resolveCurrentSuggestion(true)} disabled={resolveAdaptation.isPending} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#b5c6a7] bg-white px-3 text-sm font-bold text-[#445638] transition hover:bg-[#f5f8ef] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#879a67]" data-testid="button-accept-adaptation">
                      {resolveAdaptation.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} אישור ההצעה
                    </button>
                    <button type="button" onClick={() => resolveCurrentSuggestion(false)} disabled={resolveAdaptation.isPending} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400" data-testid="button-dismiss-adaptation">
                      השארת התוכנית כפי שהיא
                    </button>
                  </div>
                </div>
              </div>
            </aside>
          )}

          {currentStep ? (
            <article className="overflow-hidden rounded-2xl border border-[#dfe7e4] bg-white shadow-sm" data-testid={`adaptive-current-step-${currentStep.id}`}>
              <div className="border-b border-[#e8eeeb] bg-[#fbfcfb] p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#50736d]">
                      <span data-testid="text-current-step-label">צעד {currentStep.stepNumber} מתוך 4</span>
                      <span aria-hidden="true">·</span>
                      <span data-testid="text-cycle-number">מחזור {cycle.cycleNumber}</span>
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-[#263e3b]" data-testid="text-current-step-title">{currentStep.goalTitle}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600" data-testid="text-current-step-activity">{currentStep.plannedActivity}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-full bg-[#e9f1ee] px-2.5 py-1 font-semibold text-[#41635d]" data-testid="text-current-step-support">יעד: {supportLabels[currentStep.targetSupportLevel]}</span>
                    <span className="rounded-full bg-[#f0f1ed] px-2.5 py-1 font-semibold text-[#606659]" data-testid="text-current-step-difficulty">{difficultyLabels[currentStep.difficultyLevel]}</span>
                  </div>
                </div>
                {activeGoal?.description && <p className="mt-3 border-r-2 border-[#86a9a1] pr-3 text-xs leading-5 text-slate-600" data-testid={`text-linked-approved-goal-${activeGoal.id}`}>מטרה מאושרת: {activeGoal.description}</p>}
              </div>

              <div className="space-y-5 p-4 sm:p-5">
                <div className="flex flex-col gap-3 rounded-xl border border-[#e3ebe7] bg-[#f9fbfa] p-3 sm:flex-row sm:items-end">
                  <label className="min-w-0 flex-1 text-xs font-bold text-slate-700">
                    תאריך המפגש
                    <span className="relative mt-1.5 block">
                      <CalendarDays className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input type="date" value={sessionDate} onChange={(event) => setSessionDate(event.target.value)} className="min-h-11 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-sm font-normal text-slate-800 focus:border-[#709b91] focus:outline-none focus:ring-2 focus:ring-[#709b91]/20" data-testid="input-adaptive-session-date" />
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={prepareCurrentStep}
                    disabled={prepareStep.isPending || !sessionDate || currentStep.status === "completed"}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#b9d0ca] bg-white px-4 text-sm font-bold text-[#35675f] transition hover:bg-[#eef6f3] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c8a80]"
                    data-testid="button-prepare-current-step"
                  >
                    {prepareStep.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {preparationExists ? "רענון ההכנה" : "הכנת הצעד"}
                  </button>
                </div>
                {prepareError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert" data-testid="error-prepare-adaptive-step">{prepareError}</p>}

                {preparationExists ? (
                  <section className="space-y-3" aria-label="תוכנית הכנה למפגש" data-testid="adaptive-preparation-content">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#304a46]">הכנה למפגש</h4>
                      <span className="text-[11px] text-slate-500">הצעה לעיון ולהתאמה מקצועית</span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {[
                        { key: "opening", label: "1 · פתיחה" },
                        { key: "core", label: "2 · פעילות מרכזית" },
                        { key: "closing", label: "3 · סגירה" },
                      ].map(({ key, label }) => (
                        <div key={key} className="rounded-xl border border-[#e3ebe7] bg-white p-3" data-testid={`preparation-${key}`}>
                          <p className="text-xs font-bold text-[#52746d]">{label}</p>
                          {preparationDraft ? (
                            <textarea
                              value={String(visiblePreparationContent[key as keyof AdaptiveSessionPreparationEditInput] || "")}
                              onChange={(event) => setPreparationDraft((draft) => draft ? { ...draft, [key]: event.target.value } : draft)}
                              maxLength={key === "core" ? 1000 : 500}
                              rows={4}
                              className="mt-1 min-h-24 w-full rounded-lg border border-slate-200 p-2 text-sm leading-6 text-slate-700 focus:border-[#709b91] focus:outline-none focus:ring-2 focus:ring-[#709b91]/20"
                              data-testid={`textarea-preparation-${key}`}
                            />
                          ) : (
                            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{text(content[key]) || "לא נמסר פירוט לשלב זה."}</p>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg bg-[#f4f7f5] px-3 py-2" data-testid="preparation-materials">
                        <p className="text-[11px] font-bold text-slate-600">ציוד וחומרים</p>
                        {preparationDraft ? (
                          <textarea
                            value={visiblePreparationContent.materials.join("\n")}
                            onChange={(event) => setPreparationDraft((draft) => draft ? { ...draft, materials: event.target.value.split("\n").slice(0, 10) } : draft)}
                            maxLength={1200}
                            rows={3}
                            className="mt-1 min-h-20 w-full rounded-lg border border-slate-200 p-2 text-sm leading-5 text-slate-700 focus:border-[#709b91] focus:outline-none focus:ring-2 focus:ring-[#709b91]/20"
                            data-testid="textarea-preparation-materials"
                          />
                        ) : (
                          <p className="mt-1 text-sm leading-5 text-slate-700">{list(content.materials).join(" · ") || text(content.materials) || "לא צוינו חומרים."}</p>
                        )}
                      </div>
                      <div className="rounded-lg bg-[#f4f7f5] px-3 py-2" data-testid="preparation-support-description">
                        <p className="text-[11px] font-bold text-slate-600">אופן התיווך</p>
                        <p className="mt-1 text-sm leading-5 text-slate-700">{text(content.supportDescription) || "לא נמסר פירוט נוסף."}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!preparationDraft ? (
                        <button
                          type="button"
                          onClick={() => setPreparationDraft({
                            opening: text(content.opening),
                            core: text(content.core),
                            closing: text(content.closing),
                            materials: list(content.materials),
                          })}
                          className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                          data-testid="button-edit-adaptive-preparation"
                        >
                          עריכת ההכנה
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={savePreparationEdits}
                            disabled={updatePreparation.isPending}
                            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#35675f] px-3 text-sm font-bold text-white transition hover:bg-[#2b5751] disabled:opacity-50"
                            data-testid="button-save-adaptive-preparation"
                          >
                            {updatePreparation.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            שמירת העריכה
                          </button>
                          <button
                            type="button"
                            onClick={() => { setPreparationDraft(null); setPreparationEditError(""); }}
                            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"
                            data-testid="button-cancel-adaptive-preparation"
                          >
                            ביטול
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void downloadPreparation()}
                        disabled={downloadPreparationDocx.isPending || Boolean(preparationDraft)}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#b9d0ca] bg-white px-3 text-sm font-bold text-[#35675f] transition hover:bg-[#eef6f3] disabled:opacity-50"
                        data-testid="button-download-adaptive-preparation"
                      >
                        {downloadPreparationDocx.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                        הורדה ל-Word
                      </button>
                    </div>
                    {preparationEditError && <p className="text-xs text-rose-700" role="alert" data-testid="error-save-adaptive-preparation">{preparationEditError}</p>}
                    {prepareError && <p className="text-xs text-rose-700" role="alert" data-testid="error-download-adaptive-preparation">{prepareError}</p>}
                  </section>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#d4e0dc] px-4 py-5 text-center" data-testid="adaptive-preparation-empty">
                    <p className="text-sm font-semibold text-slate-700">עדיין אין הכנה לצעד הזה</p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">בחרו תאריך והכינו את הצעד כדי להציג את הפתיחה, הפעילות המרכזית והסגירה.</p>
                  </div>
                )}

                {preparationExists && worksheetTemplate && (
                  <section className="rounded-xl border border-[#dfe7e4] bg-[#fbfcfb] p-4" data-testid="adaptive-worksheet-action">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h4 className="flex items-center gap-2 text-sm font-bold text-[#304a46]"><FileDown className="h-4 w-4" />דף עבודה לצעד הזה</h4>
                        <p className="mt-1 text-xs leading-5 text-slate-600">
                          {worksheetTemplate
                            ? `תבנית מקצועית: ${worksheetTemplate.title}. לא ייכללו שם או פרטי תיק בקובץ.`
                            : "אין תבנית תואמת למקצוע ולטווח הגיל. לא תוצע תבנית ממקצוע אחר."}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void downloadWorksheet()}
                        disabled={!worksheetTemplate || worksheetProfileComplete !== true || worksheetDownloading}
                        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#b9d0ca] bg-white px-3 text-sm font-bold text-[#35675f] transition hover:bg-[#eef6f3] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c8a80]"
                        data-testid="button-download-adaptive-worksheet"
                      >
                        {worksheetDownloading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                        {worksheetDownloading ? "יוצר קובץ..." : "הורדת דף עבודה"}
                      </button>
                    </div>
                    {worksheetProfileComplete !== true && <p className="mt-2 text-xs text-amber-800" role="status" data-testid="text-adaptive-worksheet-profile-required">יש להשלים פרופיל מקצועי מלא לפני הפקת דף עבודה.</p>}
                    {worksheetError && <p className="mt-2 text-xs text-rose-700" role="alert" data-testid="error-download-adaptive-worksheet">{worksheetError}</p>}
                  </section>
                )}

                {currentStep.status !== "completed" && (
                  <form onSubmit={recordCurrentStep} className="space-y-4 border-t border-[#e8eeeb] pt-4" data-testid="form-record-adaptive-step">
                    <div>
                      <h4 className="text-sm font-bold text-[#304a46]">תיעוד קצר לאחר המפגש</h4>
                      <p className="mt-1 text-xs text-slate-500">נשמר בתיק שבחרת. שם הילד/ה אינו נשלח בבקשה.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <fieldset>
                        <legend className="mb-1.5 text-xs font-bold text-slate-700">תוצאה</legend>
                        <div className="grid grid-cols-3 gap-1.5">
                          {outcomeOptions.map((option) => (
                            <button key={option.value} type="button" onClick={() => setOutcome(option.value)} aria-pressed={outcome === option.value} className={`min-h-10 rounded-lg border px-2 text-xs font-semibold transition ${outcome === option.value ? "border-[#629187] bg-[#edf6f2] text-[#315b53]" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`} data-testid={`button-outcome-${option.value}`}>{option.label}</button>
                          ))}
                        </div>
                      </fieldset>
                      <fieldset>
                        <legend className="mb-1.5 text-xs font-bold text-slate-700">רמת התמיכה בפועל</legend>
                        <div className="grid grid-cols-3 gap-1.5">
                          {supportOptions.map((option) => (
                            <button key={option.value} type="button" onClick={() => setSupport(option.value)} aria-pressed={support === option.value} className={`min-h-10 rounded-lg border px-2 text-xs font-semibold transition ${support === option.value ? "border-[#629187] bg-[#edf6f2] text-[#315b53]" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`} data-testid={`button-support-${option.value}`}>{option.label}</button>
                          ))}
                        </div>
                      </fieldset>
                    </div>
                    <label className="block text-xs font-bold text-slate-700">
                      הערת מטפל/ת · רשות
                      <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} placeholder="תצפית קצרה או הקשר שחשוב לזכור..." className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-sm font-normal leading-6 text-slate-800 placeholder:text-slate-400 focus:border-[#709b91] focus:outline-none focus:ring-2 focus:ring-[#709b91]/20" data-testid="textarea-adaptive-therapist-note" />
                      <span className="mt-1 block text-left text-[11px] font-normal text-slate-400" data-testid="text-note-character-count">{note.length}/2000</span>
                    </label>
                    {recordError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert" data-testid="error-record-adaptive-step">{recordError}</p>}
                    <button type="submit" disabled={recordStep.isPending || !sessionDate} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#35675f] px-4 text-sm font-bold text-white transition hover:bg-[#2b5751] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35675f] focus-visible:ring-offset-2" data-testid="button-record-adaptive-step">
                      {recordStep.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      {recordStep.isPending ? "שומר תיעוד..." : "שמירת התיעוד"}
                    </button>
                  </form>
                )}
                {currentStep.status === "completed" && (
                  <div className="rounded-xl border border-[#d6e8dd] bg-[#f3f9f5] p-4" data-testid={`adaptive-recorded-step-${currentStep.id}`}>
                    <div className="flex items-center gap-2 text-sm font-bold text-[#38644d]"><CheckCircle2 className="h-4 w-4" /> הצעד תועד</div>
                    <p className="mt-2 text-xs text-slate-600" data-testid={`text-recorded-outcome-${currentStep.id}`}>תוצאה: {outcomeOptions.find((item) => item.value === currentStep.outcome)?.label || "נשמרה במערכת"}</p>
                    {currentStep.therapistNote && <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700" data-testid={`text-recorded-note-${currentStep.id}`}>{currentStep.therapistNote}</p>}
                  </div>
                )}
              </div>
            </article>
          ) : (
            <div className="rounded-2xl border border-[#dfe7e4] bg-white p-6 text-center" data-testid="adaptive-cycle-complete">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#53816e]" />
              <h3 className="mt-2 font-bold text-[#263e3b]">המחזור הושלם</h3>
              <p className="mt-1 text-sm text-slate-600">כל ארבעת צעדי המחזור תועדו.</p>
            </div>
          )}
        </>
      )}

      {storedPlan && (
        <section className="overflow-hidden rounded-xl border border-[#e1e8e5] bg-white" data-testid="adaptive-annual-plan-panel">
          <button type="button" aria-expanded={planOpen} onClick={() => setPlanOpen((open) => !open)} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-right transition hover:bg-[#fafcfb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#709b91]" data-testid="button-toggle-adaptive-plan">
            <span className="flex items-center gap-2 text-sm font-bold text-[#344d48]"><FileText className="h-4 w-4 text-[#66847e]" />תוכנית עבודה שנתית שמורה</span>
            <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${planOpen ? "rotate-180" : ""}`} />
          </button>
          {planOpen && (
            <div className="space-y-3 border-t border-[#e8eeeb] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500" data-testid="text-adaptive-plan-updated">
                <span>עדכון אחרון: {new Date(storedPlan.updatedAt).toLocaleDateString("he-IL")}</span>
                <span>תוכנית קיימת — לא נוצרו נתונים חדשים</span>
              </div>
              <button type="button" onClick={saveExistingPlan} disabled={savePlan.isPending} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#c9d8d3] bg-white px-3 text-xs font-bold text-[#42635c] transition hover:bg-[#f3f8f6] disabled:opacity-50" data-testid="button-save-adaptive-plan">
                {savePlan.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {savePlan.isPending ? "שומר..." : "שמירת התוכנית הקיימת"}
              </button>
              {planSaved && <p className="text-xs font-semibold text-[#397451]" role="status" data-testid="status-adaptive-plan-saved">התוכנית נשמרה.</p>}
              {planError && <p className="text-xs text-rose-700" role="alert" data-testid="error-save-adaptive-plan">{planError}</p>}
            </div>
          )}
        </section>
      )}

      <p className="text-center text-[11px] leading-5 text-slate-500" data-testid="text-adaptive-clinical-note">
        התכנון וההתאמות הם כלי עזר לעבודה מקצועית. שיקול הדעת הקליני נשאר בידי המטפל/ת.
      </p>
    </section>
  );
}
