import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileDown,
  LockKeyhole,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import {
  getGetAdaptiveSessionCycleQueryKey,
  useCreateAdaptiveSessionCycle,
  useGetAdaptiveSessionCycle,
  useResolveAdaptiveSessionStepAdaptation,
  useRecordAdaptiveSessionStep,
  useUpdateAdaptiveSessionPreparation,
} from "@workspace/api-client-react";
import type {
  AdaptiveSessionPreparationEditInput,
  AdaptiveSessionRecordInput,
  AdaptiveSessionStep,
} from "@workspace/api-client-react";
import {
  getWorksheetDifficultyForAge,
  getWorksheetGoalTemplateIds,
  getWorksheetProfessionModule,
  selectFirstPreferredWorksheetTemplate,
} from "@workspace/stepup-catalog/worksheet-professions";
import { useAuth } from "@/components/AuthProvider";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { VISUAL_WORKSHEET_TEMPLATES } from "@/lib/visual-worksheets";
import { buildAdaptiveSessionPrintHtml } from "@/lib/adaptive-session-print";
import { AdaptiveSessionPrintView } from "@/components/AdaptiveSessionPrintView";
import { buildExportFilename } from "@/lib/export-filename";
import { downloadAdaptiveSessionBundle } from "@/lib/session-preparations";
import { deliverDocxDocument } from "@/lib/docx-delivery";
import { VisualWorksheetCanvas } from "@/components/VisualWorksheetCanvas";
import { startAIGenerationJob } from "@/lib/smartContent";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type Goal = { id: string; description: string; category?: string };
type Props = {
  scope: "private" | "organization";
  compact?: boolean;
  childId: string;
  organizationId?: string;
  childName?: string;
  profession: string;
  approvedGoals: Goal[];
  approvedGoalsLoading?: boolean;
  onNoApprovedGoals?: () => void;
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
const toHebrewDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
};
const fromHebrewDate = (value: string) => {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));
  if (parsed.getFullYear() !== Number(year) || parsed.getMonth() !== Number(month) - 1 || parsed.getDate() !== Number(day)) return null;
  return `${year}-${month}-${day}`;
};
const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" ? value : "";
const sanitizePrintText = (value: string, childName?: string) => {
  let safe = value;
  if (childName?.trim()) {
    safe = safe.replace(new RegExp(childName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), "הילד/ה");
  }
  return safe
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, "[פרט הוסר]")
    .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, "[פרט הוסר]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/giu, "[פרט הוסר]");
};
const list = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const orgRequest = (scope: Props["scope"], organizationId?: string) =>
  scope === "organization" && organizationId ? { headers: { "x-organization-id": organizationId } } : undefined;
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "לא ניתן להשלים את הפעולה כרגע. אפשר לנסות שוב.";
const hasCompletePreparationContent = (value: unknown) => {
  const candidate = asRecord(value);
  return ["opening", "core", "closing"].every(
    (key) => typeof candidate[key] === "string" && String(candidate[key]).trim().length > 0,
  );
};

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
  compact = false,
  childId,
  organizationId,
  profession,
  approvedGoals,
  approvedGoalsLoading = false,
  onNoApprovedGoals,
  childName,
  worksheetAge,
  worksheetProfileComplete,
}: Props) {
  const { session, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const authReady = !authLoading && Boolean(session?.access_token);
  const request = orgRequest(scope, organizationId);
  const cycleKey = getGetAdaptiveSessionCycleQueryKey(scope, childId);
  const cycleQuery = useGetAdaptiveSessionCycle(scope, childId, {
    query: {
      enabled: authReady && Boolean(childId) && (scope !== "organization" || Boolean(organizationId)),
      queryKey: cycleKey,
    },
    request,
  });
  const createCycle = useCreateAdaptiveSessionCycle({ request });
  const recordStep = useRecordAdaptiveSessionStep({ request });
  const updatePreparation = useUpdateAdaptiveSessionPreparation({ request });

  const response = cycleQuery.data;
  const cycle = response?.cycle ?? null;
  const currentStep = cycle?.steps.find((step) => step.stepNumber === cycle.currentStep) ?? null;
  const [sessionDate, setSessionDate] = useState(localDate);
  const [sessionDateDraft, setSessionDateDraft] = useState(() => toHebrewDate(localDate()));
  const [outcome, setOutcome] = useState<AdaptiveSessionRecordInput["outcome"]>("in_progress");
  const [support, setSupport] = useState<AdaptiveSessionRecordInput["actualSupportLevel"]>("partial");
  const [note, setNote] = useState("");
  const [recordError, setRecordError] = useState("");
  const [createError, setCreateError] = useState("");
  const [prepareError, setPrepareError] = useState("");
  const [isBackgroundPreparing, setIsBackgroundPreparing] = useState(false);
  const [backgroundJobId, setBackgroundJobId] = useState("");
  const [bundleDownloading, setBundleDownloading] = useState(false);
  const [printHtml, setPrintHtml] = useState<string | null>(null);
  const [preparation, setPreparation] = useState<{ stepId: string; content: Record<string, unknown> } | null>(null);
  const [preparationDraft, setPreparationDraft] = useState<AdaptiveSessionPreparationEditInput | null>(null);
  const [preparationEditError, setPreparationEditError] = useState("");
  const [planSheetOpen, setPlanSheetOpen] = useState(false);
  const [compactExpanded, setCompactExpanded] = useState(false);
  const [focusRecordForm, setFocusRecordForm] = useState(false);
  const resolveAdaptation = useResolveAdaptiveSessionStepAdaptation({ request });
  const autoPrepareAttempt = useRef("");
  const printSessionPageRef = useRef<HTMLElement>(null);
  const printWorksheetPageRef = useRef<HTMLDivElement>(null);
  const recordFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setSessionDateDraft(toHebrewDate(sessionDate));
  }, [sessionDate]);

  useEffect(() => {
    if (!compactExpanded || !focusRecordForm) return;
    const form = recordFormRef.current;
    if (form) {
      form.scrollIntoView?.({ behavior: "smooth", block: "center" });
      form.querySelector<HTMLInputElement>('input[type="text"]')?.focus();
    }
    setFocusRecordForm(false);
  }, [compactExpanded, focusRecordForm, currentStep?.id]);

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
  const preparationExists = hasCompletePreparationContent(content);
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
  const ageMatchedTemplateIds = typeof worksheetAge === "number"
    ? worksheetTemplates.filter((template) => {
        const range = template.ageRange.match(/^(\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)$/);
        return Boolean(range && worksheetAge >= Number(range[1]) && worksheetAge <= Number(range[2]));
      }).map((template) => template.templateId)
    : [];
  const goalTemplateIds = currentStep
    ? getWorksheetGoalTemplateIds(profession, { description: currentStep.goalTitle, category: currentStep.goalArea })
    : [];
  const worksheetTemplateId = selectFirstPreferredWorksheetTemplate(goalTemplateIds, ageMatchedTemplateIds);
  const worksheetTemplate = worksheetTemplates.find((template) => template.templateId === worksheetTemplateId);
  const printVisual = worksheetTemplate && typeof worksheetAge === "number"
    ? {
        templateId: worksheetTemplate.templateId,
        activityType: worksheetTemplate.activityType,
        skill: professionModule?.templateSkills?.[worksheetTemplate.templateId] || worksheetTemplate.skill,
        difficulty: getWorksheetDifficultyForAge(worksheetAge),
        ageRange: worksheetTemplate.ageRange,
      }
    : null;

  const refreshCycle = useCallback(() => void cycleQuery.refetch(), [cycleQuery.refetch]);

  const startCycle = () => {
    setCreateError("");
    createCycle.mutate(
      { scope, childId, data: {} },
      { onSuccess: () => { refreshCycle(); }, onError: (error) => setCreateError(errorMessage(error)) },
    );
  };

  const prepareCurrentStep = useCallback(async (forceRegenerate = false) => {
    if (!cycle || !currentStep || !sessionDate) return;
    setPrepareError("");
    if (preparationExists && !forceRegenerate) return;
    setIsBackgroundPreparing(true);
    const started = await startAIGenerationJob({
      operation: "adaptive_session_preparation",
      childId,
      organizationId: scope === "organization" ? organizationId : undefined,
      input: {
        cycleId: cycle.id,
        stepId: currentStep.id,
        sessionDate,
        ...(forceRegenerate ? { forceRegenerate: true } : {}),
      },
    });
    setIsBackgroundPreparing(false);
    if (!started.ok || !started.jobId) {
      setPrepareError(started.error || "לא ניתן להתחיל את ההכנה ברקע.");
      return;
    }
    setBackgroundJobId(started.jobId);
    setPrepareError("");
  }, [cycle?.id, currentStep?.id, sessionDate, preparationExists, childId, scope, organizationId]);

  useEffect(() => {
    if (
      !cycle ||
      !currentStep ||
      currentStep.status === "completed" ||
      !sessionDate ||
      hasCompletePreparationContent(currentStep.preparationContent) ||
      preparation?.stepId === currentStep.id ||
      isBackgroundPreparing
    ) return;
    const requestKey = `${cycle.id}:${currentStep.id}:${sessionDate}`;
    if (autoPrepareAttempt.current === requestKey) return;
    autoPrepareAttempt.current = requestKey;
    prepareCurrentStep();
  }, [
    cycle?.id,
    currentStep?.id,
    currentStep?.status,
    currentStep?.preparationContent,
    preparation?.stepId,
    sessionDate,
    isBackgroundPreparing,
    prepareCurrentStep,
  ]);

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
          window.dispatchEvent(new CustomEvent("stepup:adaptive-session-recorded", {
            detail: { scope, childId, organizationId },
          }));
          if (scope === "private") {
            void queryClient.invalidateQueries({ queryKey: ["sessions", "child", childId] });
            void queryClient.invalidateQueries({ queryKey: ["adaptive-session-goal-evidence", childId] });
          }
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
    setBundleDownloading(true);
    try {
      const bundle = await downloadAdaptiveSessionBundle({
        cycleId: cycle.id,
        stepId: currentStep.id,
        organizationId: scope === "organization" ? organizationId : undefined,
      });
      const blob = bundle.blob;
      if (!blob.size) throw new Error("הקובץ שהתקבל ריק");
      const fileLabel = bundle.worksheetIncluded
        ? `מפגש ${currentStep.stepNumber} ודף עבודה`
        : `מפגש ${currentStep.stepNumber}`;
      deliverDocxDocument({
        blob,
        fileName: buildExportFilename(fileLabel, childName, "docx"),
        title: fileLabel,
      });
    } catch (error) {
      setPrepareError(errorMessage(error));
    } finally {
      setBundleDownloading(false);
    }
  };

  const printSessionBundle = () => {
    if (preparationDraft || !preparationExists) return;
    const sessionHtml = printSessionPageRef.current?.innerHTML;
    const worksheetHtml = printWorksheetPageRef.current?.innerHTML;
    if (!sessionHtml) return;
    const stylesheets = [...document.head.querySelectorAll('link[rel="stylesheet"]')]
      .map((link) => {
        const clone = link.cloneNode(false) as HTMLLinkElement;
        clone.href = (link as HTMLLinkElement).href;
        return clone.outerHTML;
      });
    const inlineStyles = [...document.head.querySelectorAll("style")]
      .map((style) => style.outerHTML);
    const printHtml = buildAdaptiveSessionPrintHtml({
      sessionHtml,
      worksheetHtml: printVisual && worksheetProfileComplete ? worksheetHtml || "" : "",
      stylesheets: [...stylesheets, ...inlineStyles],
    });
    const parsedPrintDocument = new DOMParser().parseFromString(printHtml, "text/html");
    if (!parsedPrintDocument.getElementById("stepup-print-document")) {
      setPrepareError("לא ניתן להכין מסמך להדפסה. אפשר לנסות שוב.");
      return;
    }
    setPrintHtml(printHtml);
  };

  if (authLoading || cycleQuery.isLoading) return <SkeletonWorkspace />;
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
  if (printHtml) {
    return <AdaptiveSessionPrintView documentHtml={printHtml} onBack={() => setPrintHtml(null)} />;
  }
  if (scope === "private" && compact && !cycle && approvedGoals.length === 0) {
    if (approvedGoalsLoading) return <SkeletonWorkspace />;
    return (
      <section
        dir="rtl"
        className="rounded-xl border border-dashed border-[#cbdcd7] bg-[#f8faf8] p-4 text-right"
        data-testid="adaptive-cycle-needs-goals"
      >
        <h3 className="text-sm font-bold text-[#315c50]">רצף מפגשים מסתגל</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          הרצף נבנה מתוך מטרות התיק. לאחר שמירת מטרות אפשר ליצור רצף בן ארבעה צעדים.
        </p>
        <button
          type="button"
          onClick={onNoApprovedGoals}
          disabled={!onNoApprovedGoals}
          className="mt-2 min-h-10 rounded-lg px-2 text-xs font-semibold text-[#315c50] underline underline-offset-2 disabled:opacity-50"
          data-testid="button-create-goals-before-adaptive-cycle"
        >
          הגדרת מטרות ותל״א
        </button>
      </section>
    );
  }

  return (
    <>
    {compact && (
      <section
        className="space-y-2 rounded-xl border border-[#d9e5e6] bg-white p-3 shadow-sm"
        data-testid="adaptive-session-compact-disclosure"
        dir="rtl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[#263e3b]">רצף מפגשים מסתגל</h3>
              <span className="shrink-0 rounded-full bg-[#e8f2ef] px-2 py-0.5 text-[10px] font-bold text-[#315c50]" data-testid="adaptive-session-compact-progress">
                {recordedCount}/{cycle?.steps.length ?? 4}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-xs font-medium leading-5 text-slate-700" data-testid="adaptive-session-compact-current-goal">
              {currentStep ? `צעד ${currentStep.stepNumber}: ${currentStep.goalTitle}` : cycle ? "המחזור הושלם" : "עדיין לא נוצר מחזור"}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-9 shrink-0 gap-1 px-2.5 text-xs"
            aria-expanded={compactExpanded}
            aria-controls="adaptive-session-compact-content"
            aria-label={compactExpanded ? "סגור רצף מפגשים" : "פתח רצף מפגשים"}
            onClick={() => setCompactExpanded((expanded) => !expanded)}
            data-testid="button-expand-adaptive-sequence"
          >
            {compactExpanded ? "סגור" : "פתח"}
            <ChevronDown className={`h-4 w-4 transition-transform ${compactExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {scope === "private" && currentStep && preparationExists && (
            <Button
              type="button"
              variant="outline"
              className="min-h-10 shrink-0 border-[#cbdcd7] bg-[#f4f8f6] px-3 text-xs font-semibold text-[#315c50]"
              onClick={() => setPlanSheetOpen(true)}
              data-testid="button-open-compact-session-plan"
            >
              מערך מלא
            </Button>
          )}
          {currentStep && currentStep.status !== "completed" && (
            <Button
              type="button"
              className="min-h-10 shrink-0 bg-[#35675f] px-3 text-xs font-semibold text-white hover:bg-[#2b5751]"
              onClick={() => {
                setCompactExpanded(true);
                setFocusRecordForm(true);
              }}
              data-testid="button-focus-adaptive-step-recording"
            >
              תעד צעד
            </Button>
          )}
        </div>
      </section>
    )}
    <div
      id={compact ? "adaptive-session-compact-content" : undefined}
      hidden={compact && !compactExpanded}
      className={compact ? "space-y-5" : "contents"}
    >
    <section dir="rtl" className="space-y-5 text-right print:hidden" data-testid="adaptive-session-log-workspace">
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

      {compact && <p className="text-xs leading-5 text-slate-500" data-testid="adaptive-step-recording-distinction">כאן מתעדים צעד ברצף; מפגש מלא נשמר בנפרד בהיסטוריית המפגשים.</p>}

      {!cycle && (
        <div className="rounded-2xl border border-dashed border-[#b9ceca] bg-white p-6 text-center sm:p-8" data-testid="adaptive-cycle-empty">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e8f2ef] text-[#37675f]"><Sparkles className="h-6 w-6" /></div>
          <h3 className="mt-3 text-lg font-bold text-[#263e3b]">אין עדיין מחזור פעיל</h3>
          <p className="mx-auto mt-1 max-w-lg text-sm leading-6 text-slate-600">יצירת מחזור משתמשת בתוכנית השמורה או במטרות המאושרות שהמערכת מחזירה. לא נשלח שם ילד/ה בבקשה.</p>
          {approvedGoals.length === 0 && (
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
                {scope === "private" && (
                  <>
                    <article className="rounded-xl border border-[#d7e7df] bg-[#f5faf7] p-4" data-testid="adaptive-session-plan-summary">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold text-[#263e3b]">צעד {currentStep.stepNumber} · מה עושים במפגש</h4>
                            <span className="rounded-full bg-[#e4efea] px-2 py-1 text-[11px] font-semibold text-[#41635d]" data-testid="badge-preparation-ready-summary">{preparationExists ? "מוכן לביצוע" : statusLabels[currentStep.status]}</span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-800">{activeGoal?.description || currentStep.goalTitle}</p>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                            {["opening", "core", "closing"].map((key) => text(content[key])).filter(Boolean).join(" · ") || currentStep.plannedActivity}
                          </p>
                        </div>
                        <button type="button" onClick={() => setPlanSheetOpen(true)} className="min-h-11 shrink-0 rounded-lg bg-[#35675f] px-3 text-xs font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35675f]" data-testid="button-open-full-session-plan">
                          פתח מערך מפגש מלא
                        </button>
                      </div>
                    </article>
                    <Sheet open={planSheetOpen} onOpenChange={setPlanSheetOpen}>
                      <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-2xl bg-[#f7faf8] p-4 sm:p-6" data-testid="full-session-plan-sheet">
                        <SheetHeader className="mb-4 text-right">
                          <SheetTitle>מערך מפגש מלא · צעד {currentStep.stepNumber}</SheetTitle>
                          <SheetDescription>מטרה מאושרת: {activeGoal?.description || currentStep.goalTitle}. אפשר לעיין, לערוך ולהפיק להדפסה.</SheetDescription>
                        </SheetHeader>
                        <div className="space-y-4" dir="rtl">
                          <div className="grid gap-3 sm:grid-cols-3">
                            {[
                              { key: "opening", label: "פתיחה" },
                              { key: "core", label: "פעילות ליבה" },
                              { key: "closing", label: "סגירה והכללה" },
                            ].map(({ key, label }) => <section key={key} className="rounded-xl border bg-white p-3">
                              <h4 className="text-sm font-bold text-[#52746d]">{label}</h4>
                              {preparationDraft ? <textarea
                                value={String(preparationDraft[key as keyof AdaptiveSessionPreparationEditInput] || "")}
                                onChange={(event) => setPreparationDraft((draft) => draft ? { ...draft, [key]: event.target.value } : draft)}
                                maxLength={key === "core" ? 1000 : 500}
                                rows={4}
                                className="mt-2 min-h-24 w-full rounded-lg border p-2 text-sm leading-6"
                                data-testid={`sheet-preparation-${key}`}
                              /> : <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{text(content[key]) || "לא נמסר פירוט לשלב זה."}</p>}
                            </section>)}
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <section className="rounded-xl border bg-white p-3">
                              <h4 className="text-sm font-bold">ציוד וחומרים</h4>
                              {preparationDraft ? <textarea value={preparationDraft.materials.join("\n")} onChange={(event) => setPreparationDraft((draft) => draft ? { ...draft, materials: event.target.value.split("\n").slice(0, 10) } : draft)} rows={3} className="mt-2 min-h-20 w-full rounded-lg border p-2 text-sm" data-testid="sheet-preparation-materials" /> : <p className="mt-1 text-sm leading-6 text-slate-700">{list(content.materials).join(" · ") || text(content.materials) || "לא צוינו חומרים."}</p>}
                            </section>
                            <section className="rounded-xl border bg-white p-3">
                              <h4 className="text-sm font-bold">אופן התיווך</h4>
                              <p className="mt-1 text-sm leading-6 text-slate-700">{text(content.supportDescription) || `רמת תיווך: ${supportLabels[currentStep.targetSupportLevel]}`}</p>
                            </section>
                          </div>
                          <p className="text-xs text-slate-500" data-testid="text-sheet-worksheet-notice">
                            {worksheetTemplate && worksheetProfileComplete
                              ? `התבנית ״${worksheetTemplate.title}״ תצורף לקובץ ההדפסה.`
                              : worksheetProfileComplete
                                ? "לא נמצאה תבנית מתאימה למטרה, למקצוע ולגיל; קובץ ההורדה יכלול את מערך המפגש בלבד."
                                : "דף עבודה ייכלל רק לאחר השלמת הפרופיל המקצועי."}
                          </p>
                          {prepareError && <p className="text-sm text-rose-700" role="alert">{prepareError}</p>}
                          {preparationEditError && <p className="text-sm text-rose-700" role="alert">{preparationEditError}</p>}
                          <div className="flex flex-wrap gap-2">
                            {!preparationDraft ? <button type="button" onClick={() => setPreparationDraft({
                              opening: text(content.opening), core: text(content.core), closing: text(content.closing), materials: list(content.materials),
                            })} className="min-h-11 rounded-lg border bg-white px-3 text-sm font-semibold" data-testid="button-sheet-edit-preparation">עריכת ההכנה</button> : <>
                              <button type="button" onClick={savePreparationEdits} disabled={updatePreparation.isPending} className="min-h-11 rounded-lg bg-[#35675f] px-3 text-sm font-bold text-white" data-testid="button-sheet-save-preparation">שמירת העריכה</button>
                              <button type="button" onClick={() => { setPreparationDraft(null); setPreparationEditError(""); }} className="min-h-11 rounded-lg border bg-white px-3 text-sm" data-testid="button-sheet-cancel-preparation">ביטול עריכה</button>
                            </>}
                            <button type="button" onClick={() => void downloadPreparation()} disabled={!preparationExists || bundleDownloading || Boolean(preparationDraft)} className="min-h-11 rounded-lg bg-[#35675f] px-3 text-sm font-bold text-white disabled:opacity-50" data-testid="button-sheet-download-preparation">{bundleDownloading ? "מכינים קובץ..." : "הורדת מערך המפגש"}</button>
                            <button type="button" onClick={printSessionBundle} disabled={!preparationExists || Boolean(preparationDraft)} className="min-h-11 rounded-lg border bg-white px-3 text-sm font-semibold disabled:opacity-50" data-testid="button-sheet-print-preparation">תצוגת הדפסה</button>
                            {!preparationExists && <button type="button" onClick={() => prepareCurrentStep(true)} disabled={isBackgroundPreparing || !sessionDate} className="min-h-11 rounded-lg border bg-white px-3 text-sm font-semibold" data-testid="button-sheet-refresh-preparation">רענון הכנה</button>}
                          </div>
                        </div>
                      </SheetContent>
                    </Sheet>
                  </>
                )}
                <section className={`${scope === "private" ? "hidden" : ""} rounded-xl border border-[#d7e7df] bg-[#f5faf7] p-4`} data-testid="adaptive-session-plan">
                  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-[#263e3b]" data-testid="adaptive-session-plan-heading">1. מה עושים במפגש {currentStep.stepNumber}</h4>
                        {preparationExists && <span className="rounded-full bg-[#dceee5] px-2.5 py-1 text-[11px] font-bold text-[#286047]" data-testid="badge-preparation-ready">מוכן לביצוע</span>}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">המערך נוצר מהמטרה ומהמידע הקיים בתוכנית ובתיעוד, ונשאר לעיון ולהתאמה מקצועית.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void downloadPreparation()}
                        disabled={!preparationExists || bundleDownloading || Boolean(preparationDraft)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#35675f] px-3 text-sm font-bold text-white transition hover:bg-[#2b5751] disabled:opacity-50"
                        data-testid="button-download-adaptive-preparation"
                      >
                        {bundleDownloading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                        {bundleDownloading ? "מכינים קובץ..." : worksheetTemplate && worksheetProfileComplete ? "הורדת מפגש + דף עבודה להדפסה" : "הורדת מערך המפגש"}
                      </button>
                      <button
                        type="button"
                        onClick={printSessionBundle}
                        disabled={!preparationExists || Boolean(preparationDraft)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#b9d0ca] bg-white px-3 text-sm font-bold text-[#35675f] transition hover:bg-[#eef6f3] disabled:opacity-50"
                        data-testid="button-print-adaptive-session"
                      >
                        תצוגת הדפסה
                      </button>
                      {!preparationExists && (
                        <button
                          type="button"
                          onClick={() => prepareCurrentStep(true)}
                          disabled={isBackgroundPreparing || !sessionDate || currentStep.status === "completed"}
                          className="min-h-11 rounded-lg border border-[#b9d0ca] bg-white px-3 text-sm font-semibold text-[#35675f] transition hover:bg-[#eef6f3] disabled:opacity-50"
                          data-testid="button-prepare-current-step"
                        >
                          {isBackgroundPreparing ? "מתחילים..." : "רענון הכנה"}
                        </button>
                      )}
                    </div>
                  </div>
                {prepareError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert" data-testid="error-prepare-adaptive-step">{prepareError}</p>}
                {backgroundJobId && !preparationExists && (
                  <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm leading-6 text-sky-900" role="status" data-testid="adaptive-preparation-background-status">
                    ההכנה נוצרת ברקע. אפשר להמשיך לעבוד או לצאת מהמסך; נעדכן כשהיא תהיה מוכנה.
                  </p>
                )}

                {preparationExists ? (
                  <section className="space-y-3" aria-label="תוכנית הכנה למפגש" data-testid="adaptive-preparation-content">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-sm font-bold text-[#304a46]">מערך מפורט לביצוע</h5>
                      <span className="text-[11px] text-slate-500">פתיחה · פעילות ליבה · סגירה</span>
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
                    </div>
                    {preparationEditError && <p className="text-xs text-rose-700" role="alert" data-testid="error-save-adaptive-preparation">{preparationEditError}</p>}
                    {prepareError && <p className="text-xs text-rose-700" role="alert" data-testid="error-download-adaptive-preparation">{prepareError}</p>}
                  </section>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#d4e0dc] bg-white px-4 py-5 text-center" role="status" data-testid="adaptive-preparation-loading">
                    {isBackgroundPreparing ? (
                      <p className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700"><RefreshCw className="h-4 w-4 animate-spin" /> מכינים אוטומטית את הצעד הנוכחי...</p>
                    ) : (
                      <p className="text-sm font-semibold text-slate-700">ההכנה עדיין לא זמינה. אפשר להשתמש ב״רענון הכנה״.</p>
                    )}
                  </div>
                )}

                {preparationExists && (
                  <section className="rounded-xl border border-[#dfe7e4] bg-white p-3" data-testid="adaptive-worksheet-action">
                    <h5 className="text-sm font-bold text-[#304a46]">דף עבודה למפגש</h5>
                    <p className="mt-1 text-xs leading-5 text-slate-600" data-testid="adaptive-worksheet-summary">
                      {worksheetTemplate && worksheetProfileComplete
                        ? `התבנית ״${worksheetTemplate.title}״ תצורף לקובץ ההדפסה.`
                        : worksheetProfileComplete
                          ? "לא נמצאה תבנית מתאימה למטרה, למקצוע ולגיל; קובץ ההורדה יכלול את מערך המפגש בלבד."
                          : "המערך זמין להורדה; דף עבודה ייכלל לאחר השלמת הפרופיל המקצועי."}
                    </p>
                    {worksheetProfileComplete !== true && <p className="mt-2 text-xs text-amber-800" role="status" data-testid="text-adaptive-worksheet-profile-required">יש להשלים פרופיל מקצועי מלא לפני צירוף דף עבודה.</p>}
                  </section>
                )}
                </section>

                {currentStep.status !== "completed" && (
                  <form ref={recordFormRef} onSubmit={recordCurrentStep} className="space-y-4 rounded-xl border-2 border-[#d6e4e0] bg-[#f7faf9] p-4 sm:p-5" data-testid="form-record-adaptive-step">
                    <div>
                      <h4 className="text-base font-bold text-[#304a46]" data-testid="adaptive-documentation-heading">2. תיעוד לאחר המפגש</h4>
                      <p className="mt-1 text-sm leading-5 text-slate-600">יש לסמן איך הלך המפגש כדי שהמערכת תתאים את הצעד הבא. התיעוד נשמר {scope === "organization" ? "בתיק הארגוני בלבד" : "בתיק הפרטי בלבד"}.</p>
                    </div>
                    <label className="block text-xs font-bold text-slate-700">
                      תאריך המפגש
                      <span className="relative mt-1.5 block w-full min-w-0 max-w-xs">
                        <CalendarDays className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={sessionDateDraft}
                          placeholder="DD/MM/YYYY"
                          aria-label="תאריך המפגש בפורמט יום/חודש/שנה"
                          onChange={(event) => {
                            const value = event.target.value.replace(/[^\d/]/g, "").slice(0, 10);
                            setSessionDateDraft(value);
                            const parsed = fromHebrewDate(value);
                            if (parsed) setSessionDate(parsed);
                          }}
                          className="box-border min-h-11 w-full min-w-0 max-w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-center text-base font-normal text-slate-800 focus:border-[#709b91] focus:outline-none focus:ring-2 focus:ring-[#709b91]/20 sm:text-sm"
                          data-testid="input-adaptive-session-date"
                        />
                        <input
                          type="date"
                          value={sessionDate}
                          aria-label="בחירת תאריך המפגש בלוח שנה"
                          onChange={(event) => {
                            if (event.target.value) setSessionDate(event.target.value);
                          }}
                          className="absolute right-0 top-0 z-10 h-11 w-11 cursor-pointer opacity-0"
                          data-testid="input-adaptive-session-date-picker"
                        />
                      </span>
                    </label>
                    {sessionDateDraft && !fromHebrewDate(sessionDateDraft) && <p className="text-xs text-rose-700" role="alert">יש להזין תאריך תקין בפורמט DD/MM/YYYY.</p>}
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
                    <button type="submit" disabled={recordStep.isPending || !sessionDate || !fromHebrewDate(sessionDateDraft)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#35675f] px-4 text-sm font-bold text-white transition hover:bg-[#2b5751] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35675f] focus-visible:ring-offset-2" data-testid="button-record-adaptive-step">
                      {recordStep.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      {recordStep.isPending ? "שומר תיעוד..." : "שמירת תיעוד ועדכון המפגש הבא"}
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

      {scope === "organization" && <p className="text-center text-[11px] leading-5 text-slate-500" data-testid="text-adaptive-clinical-note">
        התכנון וההתאמות הם כלי עזר לעבודה מקצועית. שיקול הדעת הקליני נשאר בידי המטפל/ת.
      </p>}
    </section>
    </div>
    {cycle && currentStep && preparationExists && (
      <div
        className="adaptive-print-layout"
        dir="rtl"
        aria-hidden="true"
        data-testid="adaptive-print-layout"
        style={{ position: "fixed", left: "-10000px", top: 0, width: "190mm", pointerEvents: "none" }}
      >
        <article ref={printSessionPageRef} className="adaptive-print-page text-right" data-testid="adaptive-print-session-page">
          <header className="mb-6 border-b-2 border-slate-400 pb-4">
            <p className="text-sm font-bold text-slate-600">
              {sanitizePrintText(professionModule?.label || profession, childName)} · גיל {typeof worksheetAge === "number" ? worksheetAge : "לא צוין"} · מפגש {currentStep.stepNumber} מתוך 4
            </p>
            <h1 className="mt-2 text-2xl font-black text-slate-900">הכנה ממוקדת למפגש הבא</h1>
            <h2 className="mt-2 text-lg font-bold text-slate-800">מיקוד אחד</h2>
            <p className="mt-1 text-sm text-slate-700">{sanitizePrintText(currentStep.goalTitle, childName)}</p>
            <p className="mt-1 text-xs text-slate-600">המיקוד מבוסס על מטרה מאושרת אחת מהתיק.</p>
          </header>
          <section className="space-y-5">
            <div>
              <h3 className="mb-2 text-base font-bold text-slate-900">פעילות מוצעת</h3>
              <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">
                {sanitizePrintText(currentStep.plannedActivity || currentStep.goalTitle, childName)}
              </p>
            </div>
            <div>
              <h3 className="mb-2 text-base font-bold text-slate-900">צעדים ותיווך · 1. פתיחה וגיוס</h3>
              <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">{sanitizePrintText(text(content.opening), childName)}</p>
            </div>
            <div>
              <h3 className="mb-2 text-base font-bold text-slate-900">2. פעילות ליבה</h3>
              <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">{sanitizePrintText(text(content.core), childName)}</p>
            </div>
            <div>
              <h3 className="mb-2 text-base font-bold text-slate-900">3. סגירה והכללה</h3>
              <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">{sanitizePrintText(text(content.closing), childName)}</p>
            </div>
            <div className="rounded-lg border border-slate-300 p-3">
              <h3 className="text-sm font-bold text-slate-900">רמת תיווך</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-800">{sanitizePrintText(text(content.supportDescription) || supportLabels[currentStep.targetSupportLevel], childName)}</p>
            </div>
            {list(content.materials).length > 0 && (
              <div>
                <h3 className="mb-1 text-sm font-bold text-slate-900">חומרים</h3>
                <p className="text-sm leading-6 text-slate-800">{sanitizePrintText(list(content.materials).join(" · "), childName)}</p>
              </div>
            )}
          </section>
        </article>
        {printVisual && worksheetProfileComplete && worksheetTemplate && (
          <div ref={printWorksheetPageRef} className="adaptive-print-worksheet-page pt-2" data-testid="adaptive-print-worksheet-page">
            <VisualWorksheetCanvas
              visual={printVisual}
              title={professionModule?.templateTitles?.[worksheetTemplate.templateId] || worksheetTemplate.title}
              instructions={professionModule?.templateInstructions?.[worksheetTemplate.templateId] || worksheetTemplate.instructions}
              professionKey={professionModule?.key}
            />
            <div className="mt-5 flex justify-between gap-8 text-sm text-slate-900" dir="rtl">
              <span>שם: ____________________</span>
              <span>תאריך: ____________________</span>
            </div>
          </div>
        )}
      </div>
    )}
    </>
  );
}
