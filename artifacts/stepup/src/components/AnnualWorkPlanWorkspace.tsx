import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, FileText, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getGetStoredAnnualWorkPlanQueryKey,
  useGetStoredAnnualWorkPlan,
} from "@workspace/api-client-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/components/AuthProvider";
import { downloadApiBlob } from "@/lib/apiClient";
import { fetchAIGenerationJobStatus, startAIGenerationJob } from "@/lib/smartContent";
import { buildExportFilename } from "@/lib/export-filename";
import { getAIJobErrorMessage } from "@/lib/aiJobErrorMessages";
import { deliverDocxDocument } from "@/lib/docx-delivery";
import { resolveWorksheetProfession } from "@workspace/stepup-catalog/worksheet-professions";
import { getDomainEvidenceQuestions, getProfessionFormConfig } from "@/utils/profession-form-config";
import {
  getCategoryNote,
  getCategoryQuestionNote,
  getDomainStatusEntries,
  hasDomainClinicalEvidence,
  hasQuestionnaireNoteContent,
  isPrimaryNotesCategory,
  parseStoredStatus,
} from "@/utils/questionnaire-storage";
import {
  isOrganizationClinicalProfileComplete,
  type OrganizationClinicalProfile,
} from "@/utils/organization-clinical-profile";
import { showError } from "@/utils/toast";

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
  compactHeader?: boolean;
  childId: string;
  childName?: string | null;
  profession?: string;
  scope?: "private" | "organization";
  organizationId?: string;
  approvedGoals?: Array<{
    id: string;
    description: string;
    category?: string;
    profession?: string;
    status?: "not_started" | "in_progress" | "achieved";
  }>;
  approvedGoalsReady?: boolean;
  ageBand?: string;
  canGenerate?: boolean;
  professionMismatchDetected?: boolean;
  privateChildProfile?: PrivateAnnualPlanChildProfile;
  organizationClinicalProfile?: OrganizationClinicalProfile | null;
  organizationChildAge?: unknown;
  onCompleteProfile: () => void;
  onEditChildProfile?: () => void;
  onEditApprovedGoals?: () => void;
  onOpenOrgClinicalProfile?: () => void;
};

type PrivateAnnualPlanChildProfile = {
  age: unknown;
  birthDate?: unknown;
  selectedDomainIds?: string[] | null;
  sensory_status?: unknown;
  motor_gross_status?: unknown;
  motor_fine_status?: unknown;
  social_status?: unknown;
  cognitive_status?: unknown;
  adl_status?: unknown;
  sensory_notes?: unknown;
  motor_gross_notes?: unknown;
  motor_fine_notes?: unknown;
  social_notes?: unknown;
  cognitive_notes?: unknown;
  adl_notes?: unknown;
};

type PrivateAnnualPlanProfilePrecheck = {
  hasValidAge: boolean;
  filledFunctionalDomainsCount: number;
  missingDomainsNeeded: number;
  missingDomainLabels: string[];
  selectedDomainCount: number | null;
  isProfileReadyForAnnualPlan: boolean;
};

const PRIVATE_ANNUAL_PLAN_PROFILE_FIELDS = [
  "sensory_status",
  "motor_gross_status",
  "motor_fine_status",
  "social_status",
  "cognitive_status",
  "adl_status",
] as const;

function normalizeClinicalAge(age: unknown): number | null {
  if (typeof age === "number") {
    return Number.isFinite(age) && age >= 0 && age <= 120 ? age : null;
  }
  if (typeof age !== "string") return null;
  const normalized = age.trim().replace(",", ".");
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 120 ? parsed : null;
}

function clinicalAgeFromBirthDate(value: unknown, today: Date): number | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const birthDate = new Date(Date.UTC(year, month - 1, day));
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day
  ) {
    return null;
  }

  const currentYear = today.getUTCFullYear();
  const currentMonth = today.getUTCMonth();
  const currentDay = today.getUTCDate();
  let age = currentYear - year;
  if (
    currentMonth < month - 1 ||
    (currentMonth === month - 1 && currentDay < day)
  ) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function getPrivateAnnualPlanProfilePrecheck(
  profile: PrivateAnnualPlanChildProfile,
  profession: string | undefined,
  today: Date,
): PrivateAnnualPlanProfilePrecheck {
  const hasValidAge = normalizeClinicalAge(profile.age) !== null
    || clinicalAgeFromBirthDate(profile.birthDate, today) !== null;
  const filledFunctionalDomainsCount = PRIVATE_ANNUAL_PLAN_PROFILE_FIELDS.filter((field) =>
    typeof profile[field] === "string" && Boolean(profile[field].trim()),
  ).length;
  const selectedDomainIds = profile.selectedDomainIds;
  if (selectedDomainIds !== undefined && selectedDomainIds !== null) {
    const config = profession ? getProfessionFormConfig(profession) : null;
    const selectedDomains = config
      ? config.domains.filter((domain) => selectedDomainIds.includes(domain.id))
      : [];
    const validSelection =
      Boolean(config)
      && selectedDomainIds.length > 0
      && selectedDomains.length === selectedDomainIds.length;
    const statusByStorageKey: Record<string, unknown> = {
      sensory: profile.sensory_status,
      motor_gross: profile.motor_gross_status,
      motor_fine: profile.motor_fine_status,
      social: profile.social_status,
      cognitive: profile.cognitive_status,
      adl: profile.adl_status,
    };
    const notesByStorageKey: Record<string, unknown> = {
      sensory: profile.sensory_notes,
      motor_gross: profile.motor_gross_notes,
      motor_fine: profile.motor_fine_notes,
      social: profile.social_notes,
      cognitive: profile.cognitive_notes,
      adl: profile.adl_notes,
    };
    const missingDomainLabels = validSelection
      ? selectedDomains.flatMap((domain) => {
          const index = config!.domains.indexOf(domain);
          const storedNotes = String(notesByStorageKey[domain.notesStorageKey] || "");
          const isPrimary = isPrimaryNotesCategory(config!.domains, index);
          const notes = [
            getCategoryNote(storedNotes, config!.professionKey, domain.id, isPrimary),
            ...getDomainEvidenceQuestions(domain).map((question) =>
              getCategoryQuestionNote(
                storedNotes,
                config!.professionKey,
                domain.id,
                isPrimary,
                question.id,
              ),
            ),
          ].join("\n");
          return hasDomainClinicalEvidence(
            domain,
            getDomainStatusEntries(domain, config!.domains, (storageKey) =>
              parseStoredStatus(String(statusByStorageKey[storageKey] || "")),
            ),
            notes,
            isPrimary,
          ) ? [] : [domain.label];
        })
      : selectedDomainIds.map((domainId) =>
          config?.domains.find((domain) => domain.id === domainId)?.label || domainId,
        );
    return {
      hasValidAge,
      filledFunctionalDomainsCount: selectedDomains.length - missingDomainLabels.length,
      missingDomainsNeeded: missingDomainLabels.length,
      missingDomainLabels,
      selectedDomainCount: selectedDomainIds.length,
      isProfileReadyForAnnualPlan:
        hasValidAge && validSelection && missingDomainLabels.length === 0,
    };
  }

  return {
    hasValidAge,
    filledFunctionalDomainsCount,
    missingDomainsNeeded: Math.max(0, 3 - filledFunctionalDomainsCount),
    missingDomainLabels: [],
    selectedDomainCount: null,
    isProfileReadyForAnnualPlan: hasValidAge && filledFunctionalDomainsCount >= 3,
  };
}

function getOrganizationAnnualPlanProfilePrecheck(
  profile: OrganizationClinicalProfile | null | undefined,
  age: unknown,
): {
  hasValidAge: boolean;
  profileExists: boolean;
  profileComplete: boolean;
  missingDomainLabels: string[];
  missingContext: boolean;
} {
  const hasValidAge = normalizeClinicalAge(age) !== null;
  if (!profile) {
    return {
      hasValidAge,
      profileExists: false,
      profileComplete: false,
      missingDomainLabels: [],
      missingContext: true,
    };
  }
  const config = getProfessionFormConfig(profile.profession);
  const content = profile.content;
  const selectedDomainIds = content.selectedDomainIds;
  const selectedDomains = selectedDomainIds
    ? config.domains.filter((domain) => selectedDomainIds.includes(domain.id))
    : [];
  const missingDomainLabels = selectedDomainIds
    ? selectedDomains.flatMap((domain) => {
        const hasAnswer = domain.questions.some((question) =>
          (content.answers[question.id] || []).some((answer) => answer.trim()),
        );
        const hasNote = hasQuestionnaireNoteContent(content.notes[domain.id] || "");
        return hasAnswer || hasNote ? [] : [domain.label];
      })
    : [];
  const profileComplete = isOrganizationClinicalProfileComplete(
    content,
    config.domains,
  );
  return {
    hasValidAge,
    profileExists: true,
    profileComplete,
    missingDomainLabels,
    missingContext: !(
      content.background.trim()
      || content.strengths.trim()
      || content.adaptations.trim()
    ),
  };
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, any>
    : {};
}

function listOfStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeSavedPlan(value: unknown, profession: string): AnnualWorkPlanResult | null {
  const source = asRecord(value);
  const goals = Array.isArray(source.goals)
    ? source.goals.map((item: unknown, index: number) => {
        const goal = asRecord(item);
        const description = typeof goal.description === "string" ? goal.description : "";
        if (!description.trim()) return null;
        const periods = Array.isArray(goal.periods) ? goal.periods.map((item: unknown) => {
          const period = asRecord(item);
          return {
            label: typeof period.label === "string" ? period.label : "",
            objective: typeof period.objective === "string" ? period.objective : "",
            strategies: listOfStrings(period.strategies),
            mediation: listOfStrings(period.mediation),
            activities: listOfStrings(period.activities),
            successIndicators: listOfStrings(period.successIndicators),
            sessionActivityBank: Array.isArray(period.sessionActivityBank)
              ? period.sessionActivityBank.filter((idea: any) => idea && typeof idea.channel === "string" && typeof idea.activity === "string")
              : [],
          };
        }) : [];
        const practicalGuidance = asRecord(goal.practicalGuidance);
        return {
          id: typeof goal.id === "string" ? goal.id : `saved-goal-${index + 1}`,
          description,
          ...(typeof goal.category === "string" && goal.category ? { category: goal.category } : {}),
          ...(typeof goal.matchingTemplateTitle === "string" ? { matchingTemplateTitle: goal.matchingTemplateTitle } : {}),
          periods,
          practicalGuidance: {
            whatToDo: listOfStrings(practicalGuidance.whatToDo),
            whatToAvoid: listOfStrings(practicalGuidance.whatToAvoid),
            realTimeMediationExample: typeof practicalGuidance.realTimeMediationExample === "string" ? practicalGuidance.realTimeMediationExample : "",
            ifTooHard: typeof practicalGuidance.ifTooHard === "string" ? practicalGuidance.ifTooHard : "",
            ifTooEasy: typeof practicalGuidance.ifTooEasy === "string" ? practicalGuidance.ifTooEasy : "",
            recommendedMaterials: listOfStrings(practicalGuidance.recommendedMaterials),
          },
        } satisfies AnnualPlanGoal;
      }).filter((goal: AnnualPlanGoal | null): goal is AnnualPlanGoal => Boolean(goal))
    : [];
  if (!goals.length) return null;
  const sessionBreakdown = Array.isArray(source.sessionBreakdown)
    ? source.sessionBreakdown.map((item: unknown) => {
        const period = asRecord(item);
        const allocations = Array.isArray(period.goalAllocations)
          ? period.goalAllocations.filter((allocation: any) => allocation && typeof allocation.description === "string")
          : [];
        return {
          label: typeof period.label === "string" ? period.label : "",
          ...(typeof period.sessionStart === "number" ? { sessionStart: period.sessionStart } : {}),
          ...(typeof period.sessionEnd === "number" ? { sessionEnd: period.sessionEnd } : {}),
          ...(typeof period.sessionEstimate === "number" ? { sessionEstimate: period.sessionEstimate } : {}),
          goalAllocations: allocations,
          blocks: Array.isArray(period.blocks) ? period.blocks.filter((block: any) => block && typeof block.label === "string") : [],
        };
      })
    : [];
  return {
    profession: typeof source.profession === "string" ? source.profession : profession,
    ageBand: typeof source.ageBand === "string" ? source.ageBand : "לא צוין",
    supportSummary: listOfStrings(source.supportSummary),
    ...(typeof source.estimatedSessions === "number" ? { estimatedSessions: source.estimatedSessions } : {}),
    sessionBreakdown,
    overview: typeof source.overview === "string" ? source.overview : "טיוטת בסיס שנשמרה מהמטרות המאושרות שבתיק.",
    principles: listOfStrings(source.principles),
    goals,
    parentRecommendations: listOfStrings(source.parentRecommendations),
    classroomActivities: listOfStrings(source.classroomActivities),
    ...(Array.isArray(source.sessionActivities) ? { sessionActivities: source.sessionActivities } : {}),
  };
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

function AnnualPlanDisclosure({
  sectionId,
  title,
  open,
  onToggle,
  children,
  testId,
}: {
  sectionId: string;
  title: React.ReactNode;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <details
      open={open}
      onToggle={(event) => {
        if (event.currentTarget === event.target) onToggle(event.currentTarget.open);
      }}
      className="rounded-xl border border-slate-200 bg-white"
      data-annual-plan-section={sectionId}
      data-testid={testId}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 py-3 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </summary>
      <div className="space-y-3 border-t border-slate-100 p-3">{children}</div>
    </details>
  );
}

export function AnnualWorkPlanWorkspace({
  compactHeader = false,
  childId,
  childName,
  profession,
  scope = "private",
  organizationId,
  canGenerate = true,
  professionMismatchDetected = false,
  approvedGoals = [],
  approvedGoalsReady = false,
  privateChildProfile,
  organizationClinicalProfile,
  organizationChildAge,
  onCompleteProfile,
  onEditChildProfile,
  onEditApprovedGoals,
  onOpenOrgClinicalProfile,
}: AnnualWorkPlanWorkspaceProps) {
  const { session, loading: authLoading } = useAuth();
  const authReady = !authLoading && Boolean(session?.access_token);
  const request = scope === "organization" && organizationId
    ? { headers: { "x-organization-id": organizationId } }
    : undefined;
  const hasOrganizationGeneratePermission = scope !== "organization" || canGenerate;
  const planQuery = useGetStoredAnnualWorkPlan(scope, childId, {
    query: {
      enabled: authReady && Boolean(childId) && (scope !== "organization" || Boolean(organizationId)),
      queryKey: getGetStoredAnnualWorkPlanQueryKey(scope, childId),
    },
    request,
  });
  const privateProfilePrecheck = scope === "private" && privateChildProfile
    ? getPrivateAnnualPlanProfilePrecheck(privateChildProfile, profession, new Date())
    : null;
  const privateProfileIncomplete = scope === "private"
    && (!privateChildProfile || !privateProfilePrecheck?.isProfileReadyForAnnualPlan);
  const activeProfessionKey = resolveWorksheetProfession(profession);
  const hasActivePrivateApprovedGoal = approvedGoals.some((goal) => {
    const goalProfessionKey = resolveWorksheetProfession(goal.profession || profession);
    return Boolean(
      goal.description.trim()
      && goal.status !== "achieved"
      && activeProfessionKey
      && goalProfessionKey === activeProfessionKey,
    );
  });
  const privateApprovedGoalMissing = Boolean(
    scope === "private"
    && approvedGoalsReady
    && activeProfessionKey
    && !hasActivePrivateApprovedGoal,
  );
  const organizationProfilePrecheck = scope === "organization"
    ? getOrganizationAnnualPlanProfilePrecheck(organizationClinicalProfile, organizationChildAge)
    : null;
  const organizationProfileIncomplete = Boolean(
    organizationProfilePrecheck
    && (
      !organizationProfilePrecheck.hasValidAge
      || !organizationProfilePrecheck.profileExists
      || !organizationProfilePrecheck.profileComplete
    ),
  );
  const organizationApprovedGoalMissing = Boolean(
    scope === "organization"
    && approvedGoalsReady
    && activeProfessionKey
    && !hasActivePrivateApprovedGoal,
  );
  const showGenerationPrecheck = privateProfileIncomplete
    || privateApprovedGoalMissing
    || organizationProfileIncomplete
    || organizationApprovedGoalMissing;
  const canGeneratePlan =
    hasOrganizationGeneratePermission
    && !privateProfileIncomplete
    && !privateApprovedGoalMissing
    && !organizationProfileIncomplete
    && !organizationApprovedGoalMissing;
  const [estimatedSessions, setEstimatedSessions] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [replaceDraftConfirmationOpen, setReplaceDraftConfirmationOpen] = useState(false);
  const [partialExportConfirmationOpen, setPartialExportConfirmationOpen] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [backgroundJobId, setBackgroundJobId] = useState<string | null>(null);
  const backgroundJobIdRef = useRef<string | null>(null);
  const [precheckHighlighted, setPrecheckHighlighted] = useState(false);
  const precheckHighlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const precheckRef = useRef<HTMLDivElement>(null);
  const [openSections, setOpenSections] = useState<string[]>([]);
  const planContentRef = useRef<HTMLDivElement>(null);
  const prePrintOpenState = useRef<Map<HTMLDetailsElement, boolean>>(new Map());
  const isPreparingPrint = useRef(false);
  const storedPlan = planQuery.data?.plan ?? null;
  const hasExistingPlan = Boolean(storedPlan);
  const plan = useMemo(
    () => normalizeSavedPlan(storedPlan?.planJson, profession || ""),
    [profession, storedPlan?.planJson],
  );
  const updatedAt = storedPlan?.updatedAt || "";
  const planIsBasicDraft = scope === "organization"
    && Boolean(plan)
    && plan?.overview.includes("טיוטת בסיס")
    && !plan?.sessionBreakdown.length
    && Boolean(plan?.goals.length)
    && plan?.goals.every((goal) => !goal.periods.length);
  const planIsPartial = Boolean(plan) && (
    !plan?.sessionBreakdown.length
    || !plan?.goals.length
    || !plan?.goals.every((goal) => goal.periods.some((period) =>
      Boolean(period.objective.trim() || period.activities.some((activity) => activity.trim())),
    ))
    || !plan?.goals.every((goal) => [
      ...goal.practicalGuidance.whatToDo,
      ...goal.practicalGuidance.whatToAvoid,
      ...goal.practicalGuidance.recommendedMaterials,
      goal.practicalGuidance.realTimeMediationExample,
      goal.practicalGuidance.ifTooHard,
      goal.practicalGuidance.ifTooEasy,
    ].some((entry) => entry.trim()))
  );
  const sectionIds = plan
    ? [
        "overview",
        "principles",
        "session-breakdown",
        "activities",
        ...plan.goals.map((goal) => `goal:${goal.id}`),
        "classroom",
        "parents",
      ]
    : [];
  const allSectionsOpen = sectionIds.length > 0 && sectionIds.every((sectionId) => openSections.includes(sectionId));

  useEffect(() => {
    setOpenSections([]);
  }, [plan]);

  useEffect(() => {
    backgroundJobIdRef.current = backgroundJobId;
  }, [backgroundJobId]);

  useEffect(() => {
    if (!backgroundJobId) return;
    let checking = false;
    const reconcileJob = async () => {
      if (checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        const job = await fetchAIGenerationJobStatus(backgroundJobId);
        if (!job || backgroundJobIdRef.current !== backgroundJobId) return;
        if (job.status === "queued" || job.status === "running") return;
        backgroundJobIdRef.current = null;
        setBackgroundJobId(null);
        if (job.status === "completed") {
          setError("");
          setErrorCode(null);
        } else if (job.status === "failed" || job.status === "missing") {
          setError(job.status === "failed"
            ? "היצירה הסתיימה ללא הצלחה. אפשר לבדוק את ההתראות ולנסות שוב."
            : "לא נמצאה עוד משימת יצירה פעילה. מרעננים את מצב התוכנית.");
        }
        void planQuery.refetch();
      } finally {
        checking = false;
      }
    };
    void reconcileJob();
    const interval = window.setInterval(() => void reconcileJob(), 5000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reconcileJob();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [backgroundJobId, planQuery.refetch]);

  useEffect(() => () => {
    if (precheckHighlightTimeoutRef.current) clearTimeout(precheckHighlightTimeoutRef.current);
  }, []);

  useEffect(() => {
    const handleJobCompleted = (event: Event) => {
      const detail = (event as CustomEvent<{
        jobId?: string;
        kind?: string;
        errorCode?: string | null;
      }>).detail;
      if (!backgroundJobIdRef.current || detail?.jobId !== backgroundJobIdRef.current) return;
      backgroundJobIdRef.current = null;
      setBackgroundJobId(null);
      if (detail.kind === "ready") {
        setErrorCode(null);
        void planQuery.refetch();
      } else {
        setErrorCode(typeof detail.errorCode === "string" ? detail.errorCode : null);
        setError(
          getAIJobErrorMessage(detail.errorCode)
          || "יצירת התוכנית לא הושלמה. אם נשמרה טיוטת בסיס, היא נשארה ללא שינוי.",
        );
      }
    };
    window.addEventListener("stepup:ai-job-completed", handleJobCompleted);
    return () => window.removeEventListener("stepup:ai-job-completed", handleJobCompleted);
  }, [planQuery.refetch]);

  useEffect(() => {
    const prepareAllContentForPrint = () => {
      const details = [...(planContentRef.current?.querySelectorAll("details") ?? [])];
      prePrintOpenState.current = new Map(details.map((element) => [element, element.open]));
      isPreparingPrint.current = true;
      details.forEach((element) => {
        element.open = true;
      });
    };
    const restoreScreenDisclosureState = () => {
      prePrintOpenState.current.forEach((wasOpen, element) => {
        element.open = wasOpen;
      });
      prePrintOpenState.current.clear();
      isPreparingPrint.current = false;
    };
    window.addEventListener("beforeprint", prepareAllContentForPrint);
    window.addEventListener("afterprint", restoreScreenDisclosureState);
    return () => {
      window.removeEventListener("beforeprint", prepareAllContentForPrint);
      window.removeEventListener("afterprint", restoreScreenDisclosureState);
    };
  }, []);

  const setSectionOpen = (sectionId: string, open: boolean) => {
    if (isPreparingPrint.current) return;
    setOpenSections((current) => open
      ? current.includes(sectionId) ? current : [...current, sectionId]
      : current.filter((item) => item !== sectionId));
  };

  const toggleAllSections = () => {
    const shouldOpen = !allSectionsOpen;
    setOpenSections(shouldOpen ? sectionIds : []);
    planContentRef.current?.querySelectorAll("details[data-annual-plan-subsection]").forEach((element) => {
      (element as HTMLDetailsElement).open = shouldOpen;
    });
  };

  const explainBlockedGeneration = () => {
    if (showGenerationPrecheck) {
      const missing: string[] = [];
      if (scope === "private" && !privateChildProfile) {
        missing.push("טעינת פרופיל הילד/ה");
      }
      if (scope === "private" && privateProfileIncomplete && privateProfilePrecheck) {
        if (!privateProfilePrecheck.hasValidAge) missing.push("גיל תקין");
        if (privateProfilePrecheck.selectedDomainCount === 0) {
          missing.push("בחירת תחום תפקודי אחד לפחות");
        }
        if (privateProfilePrecheck.missingDomainLabels.length) {
          missing.push(`השלמת התחומים שנבחרו: ${privateProfilePrecheck.missingDomainLabels.join(", ")}`);
        } else if (
          privateProfilePrecheck.selectedDomainCount === null
          && privateProfilePrecheck.missingDomainsNeeded > 0
        ) {
          missing.push(`לפחות ${privateProfilePrecheck.missingDomainsNeeded} תחומי תפקוד נוספים`);
        }
      }
      if (scope === "organization" && organizationProfileIncomplete && organizationProfilePrecheck) {
        if (!organizationProfilePrecheck.hasValidAge) missing.push("גיל תקין בתיק הארגוני");
        if (!organizationProfilePrecheck.profileExists) missing.push("פרופיל מקצועי ארגוני");
        if (organizationProfilePrecheck.missingDomainLabels.length) {
          missing.push(`השלמת התחומים שנבחרו: ${organizationProfilePrecheck.missingDomainLabels.join(", ")}`);
        }
        if (organizationProfilePrecheck.missingContext) {
          missing.push("רקע, חוזקות או התאמות בפרופיל המקצועי");
        }
        if (
          organizationProfilePrecheck.profileExists
          && !organizationProfilePrecheck.profileComplete
          && !organizationProfilePrecheck.missingDomainLabels.length
          && !organizationProfilePrecheck.missingContext
        ) {
          missing.push("פרופיל מקצועי מלא");
        }
      }
      if (privateApprovedGoalMissing || organizationApprovedGoalMissing) {
        missing.push("מטרה פעילה המאושרת למקצוע הנוכחי");
      }
      showError(`כדי להפיק את התוכנית יש להשלים בתיק: ${missing.join(" וגם ")}.`);
      precheckRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      setPrecheckHighlighted(true);
      if (precheckHighlightTimeoutRef.current) clearTimeout(precheckHighlightTimeoutRef.current);
      precheckHighlightTimeoutRef.current = setTimeout(() => setPrecheckHighlighted(false), 1500);
      return;
    }
    if (scope === "organization" && !canGeneratePlan) {
      showError("נדרשים שיוך פעיל והרשאת תיעוד בתיק כדי להפיק תוכנית מלאה.");
      return;
    }
    if (planQuery.isError || (!planQuery.isSuccess && !planQuery.isLoading)) {
      showError("מצב התוכנית לא נטען. אפשר ללחוץ על „רענון מצב התוכנית” ולנסות שוב.");
      document.getElementById("annual-plan-query-retry")
        ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    }
  };

  const generate = async (replaceBasicDraft = false) => {
    if (
      isGenerating
      || backgroundJobId
      || !canGeneratePlan
      || privateProfileIncomplete
      || privateApprovedGoalMissing
      || organizationProfileIncomplete
      || organizationApprovedGoalMissing
    ) return;
    setIsGenerating(true);
    setError("");
    setErrorCode(null);
    const count = estimatedSessions.trim() ? Number(estimatedSessions) : undefined;
    if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 250)) {
      setError("יש להזין מספר מפגשים שלם בין 1 ל־250, או להשאיר את השדה ריק.");
      setIsGenerating(false);
      return;
    }
    try {
      if (scope === "organization") {
        if (!organizationId) throw new Error("לא נבחר ארגון פעיל לתיק הזה.");
      }
      const started = await startAIGenerationJob({
        operation: "annual_work_plan",
        childId,
        ...(scope === "organization" && organizationId ? { organizationId } : {}),
        input: {
          ...(count ? { estimatedSessions: count } : {}),
          ...(replaceBasicDraft ? { replaceBasicDraft: true } : {}),
        },
      });
      if (!started.ok || !started.jobId) {
        throw new Error(started.error || "לא ניתן להתחיל יצירה ברקע.");
      }
      backgroundJobIdRef.current = started.jobId;
      setBackgroundJobId(started.jobId);
      setError("");
    } catch (requestError: any) {
      setError(requestError?.message || "לא ניתן ליצור כעת את תוכנית העבודה. אפשר לנסות שוב.");
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadPlan = async (confirmPartial = false) => {
    if (!plan || isDownloading) return;
    if (planIsPartial && !confirmPartial) {
      setPartialExportConfirmationOpen(true);
      return;
    }
    const fileName = buildExportFilename(
      planIsPartial ? "טיוטה חלקית תוכנית עבודה שנתית" : "תוכנית עבודה שנתית",
      childName,
      "docx",
    );
    setIsDownloading(true);
    setError("");
    try {
      const result = await downloadApiBlob(
        `annual-work-plans/${scope}/${encodeURIComponent(childId)}/docx`,
        { organizationId: scope === "organization" ? organizationId : undefined },
      );
      if (result.error || !result.blob) throw result.error || new Error("לא ניתן להוריד את התוכנית כרגע.");
      deliverDocxDocument({
        blob: result.blob,
        fileName,
        title: "תוכנית עבודה שנתית",
        ...(scope === "private" && onEditApprovedGoals
          ? { onEditGoals: onEditApprovedGoals }
          : {}),
      });
    } catch (downloadError: any) {
      setError(downloadError?.message || "לא ניתן להוריד את התוכנית כרגע.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <Card
      className="overflow-hidden border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50/70 shadow-sm"
      data-testid={scope === "organization" ? "organization-annual-work-plan-workspace" : "annual-work-plan-workspace"}
      data-scope={scope}
      dir="rtl"
    >
      <CardHeader className="space-y-3 pb-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-blue-100 p-2.5 text-blue-800">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <CardTitle className="text-lg font-bold text-slate-900">תוכנית עבודה שנתית</CardTitle>
            {compactHeader ? (
              <p className="mt-1 text-sm leading-5 text-slate-600" data-testid="annual-plan-compact-status">
                {planQuery.isLoading
                  ? "טוענים את התוכנית…"
                  : backgroundJobId
                    ? "התוכנית נוצרת ברקע"
                    : planIsBasicDraft
                      ? "טיוטת בסיס ממתינה להשלמה מקצועית"
                      : hasExistingPlan
                        ? "תוכנית שנתית שמורה בתיק"
                        : plan
                          ? "טיוטה מוכנה לבדיקה"
                          : "עדיין לא נשמרה תוכנית"}
              </p>
            ) : (
              <p className="mt-1 text-sm leading-6 text-slate-600">
                {scope === "organization"
                  ? "הפקה מלאה באמצעות AI מתוך הפרופיל המקצועי והמטרות המאושרות בארגון, ללא גישה לתיק הפרטי."
                  : "הצעה מקצועית המבוססת על הפרופיל, המטרות המאושרות והתמיכות שבתיק. אין צורך במפגש מתוזמן."}
              </p>
            )}
          </div>
        </div>
        {compactHeader ? (
          <details className="rounded-lg border border-blue-100 bg-white/70 px-3 py-2 text-xs text-slate-600" data-testid="annual-plan-source-details">
            <summary className="min-h-8 cursor-pointer font-semibold">מקור התוכנית ופרטיות</summary>
            <p className="leading-5">
              מקצוע נוכחי: <span className="font-semibold text-slate-800">{profession || "לא הוגדר"}</span>. ההפקה משתמשת רק במטרות המאושרות המתאימות למקצוע שלך
              {scope === "organization" ? " ובנתונים הארגוניים, ללא גישה לתיק הפרטי." : " ובמידע שבתיק הפרטי."}
            </p>
          </details>
        ) : (
          <div className="rounded-xl border border-blue-100 bg-white/80 px-3 py-2 text-xs leading-5 text-slate-600">
            מקצוע נוכחי: <span className="font-semibold text-slate-800">{profession || "לא הוגדר"}</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">|</span>
            ההפקה משתמשת רק במטרות המאושרות המתאימות למקצוע שלך.
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {backgroundJobId && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm leading-6 text-sky-900" role="status" data-testid="annual-plan-background-status">
            {planIsBasicDraft
              ? "התוכנית המלאה נוצרת ברקע. טיוטת הבסיס תישאר פעילה עד שההפקה תסתיים בהצלחה."
              : "התוכנית נוצרת ברקע. אפשר להמשיך לעבוד או לצאת מהמסך; נעדכן כשהיא תהיה מוכנה."}
          </div>
        )}
        {(showGenerationPrecheck || (scope === "organization" && !hasOrganizationGeneratePermission)) && (
          <div
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-950"
            role="status"
            data-testid="annual-plan-blocked-guidance"
          >
            {showGenerationPrecheck && privateProfileIncomplete && (
              <p>
                {!privateChildProfile
                  ? "לפני ההפקה יש לטעון את פרופיל הילד/ה."
                  : !privateProfilePrecheck?.hasValidAge
                    ? "לפני ההפקה יש להשלים גיל תקין בפרופיל."
                    : privateProfilePrecheck.selectedDomainCount === 0
                      ? "לפני ההפקה יש לבחור תחום תפקודי אחד לפחות בפרופיל."
                      : privateProfilePrecheck.missingDomainLabels.length
                        ? `לפני ההפקה יש להשלים מידע קליני בכל תחום שנבחר: ${privateProfilePrecheck.missingDomainLabels.join(", ")}.`
                        : `לפני ההפקה יש להשלים לפחות ${privateProfilePrecheck.missingDomainsNeeded} תחומי תפקוד בפרופיל.`}
              </p>
            )}
            {showGenerationPrecheck && organizationProfileIncomplete && organizationProfilePrecheck && (
              <p>
                {!organizationProfilePrecheck.hasValidAge
                  ? "לפני ההפקה יש להשלים גיל תקין בתיק הארגוני."
                  : !organizationProfilePrecheck.profileExists
                    ? "לפני ההפקה יש ליצור פרופיל מקצועי ארגוני למטפל/ת הנוכחי/ת."
                    : organizationProfilePrecheck.missingDomainLabels.length
                      ? `יש להשלים מידע בכל התחומים שנבחרו בפרופיל: ${organizationProfilePrecheck.missingDomainLabels.join(", ")}.`
                      : organizationProfilePrecheck.missingContext
                        ? "יש להשלים רקע, חוזקות או התאמות בפרופיל המקצועי."
                        : "יש להשלים את הפרופיל המקצועי הארגוני לפני ההפקה."}
              </p>
            )}
            {showGenerationPrecheck && (privateApprovedGoalMissing || organizationApprovedGoalMissing) && (
              <p>יש לאשר לפחות מטרה פעילה אחת המשויכת למקצוע הנוכחי.</p>
            )}
            {scope === "organization" && !hasOrganizationGeneratePermission && (
              <p>הפקת תוכנית מלאה זמינה למטפל/ת עם שיוך פעיל והרשאת תיעוד בתיק.</p>
            )}
          </div>
        )}
        {(planQuery.isError || (!planQuery.isSuccess && !planQuery.isLoading)) && (
          <div className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-950 sm:flex-row sm:items-center sm:justify-between" role="alert" data-testid="annual-plan-query-retry">
            <span>
              {planQuery.isError
                ? "לא ניתן לטעון את מצב התוכנית. אפשר לנסות לרענן."
                : authLoading
                  ? "ממתינים לאימות החיבור לפני טעינת מצב התוכנית."
                  : "מצב התוכנית עדיין לא נטען. אפשר לנסות שוב."}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-10 shrink-0 border-amber-400 bg-white"
              onClick={() => void planQuery.refetch()}
              data-testid="button-refresh-annual-plan-state"
            >
              רענון מצב התוכנית
            </Button>
          </div>
        )}
        {!hasExistingPlan && (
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
                disabled={isGenerating || Boolean(backgroundJobId)}
                className="bg-white"
                data-testid="input-annual-plan-estimated-sessions"
              />
            </div>
            <div
              className="w-full sm:w-auto"
              onPointerDownCapture={(event) => {
                if (canGeneratePlan) return;
                event.preventDefault();
                explainBlockedGeneration();
              }}
              data-testid="annual-plan-generation-touch-target"
            >
              <Button
                type="button"
                onClick={() => void generate()}
                disabled={!canGeneratePlan || showGenerationPrecheck || isGenerating || Boolean(backgroundJobId) || !planQuery.isSuccess || planQuery.isLoading || (scope === "organization" && !organizationId)}
                className="min-h-11 w-full gap-2 sm:w-auto"
                data-testid="button-generate-annual-work-plan"
              >
                {isGenerating || backgroundJobId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {isGenerating || backgroundJobId
                  ? "יוצרים תוכנית..."
                  : scope === "organization" ? "הפקת תוכנית שנתית מלאה באמצעות AI" : "הפקת תוכנית שנתית"}
              </Button>
            </div>
            {showGenerationPrecheck && (
              <div
                ref={precheckRef}
                className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-sm leading-6 text-slate-700 sm:col-span-2"
                role="status"
                data-testid="annual-plan-profile-precheck"
                data-highlighted={precheckHighlighted ? "true" : "false"}
                style={{
                  transition: "box-shadow 180ms ease, border-color 180ms ease",
                  boxShadow: precheckHighlighted ? "0 0 0 4px rgb(245 158 11 / 35%)" : undefined,
                  borderColor: precheckHighlighted ? "rgb(217 119 6)" : undefined,
                }}
              >
                {scope === "private" && privateProfileIncomplete && (
                  <>
                    <p>
                      {!privateChildProfile
                        ? "כדי להפיק תוכנית שנתית, יש לטעון את פרופיל הילד/ה."
                        : !privateProfilePrecheck?.hasValidAge
                          ? "כדי להפיק תוכנית שנתית, צריך להשלים גיל תקין בפרופיל הילד/ה."
                          : privateProfilePrecheck?.selectedDomainCount === 0
                            ? "כדי להפיק תוכנית שנתית, צריך לבחור תחום תפקודי אחד לפחות."
                            : privateProfilePrecheck?.selectedDomainCount !== null
                              ? "כדי להפיק תוכנית שנתית, יש להשלים כל תחום שנבחר בפרופיל הילד/ה."
                              : "כדי להפיק תוכנית שנתית, צריך להשלים לפחות שלושה תחומי תפקוד בפרופיל הילד/ה."}
                    </p>
                    {privateProfilePrecheck?.missingDomainLabels.length ? (
                      <p className="font-semibold text-slate-800" data-testid="annual-plan-profile-domain-counter">
                        חסר מידע קליני בתחומים: {privateProfilePrecheck.missingDomainLabels.join(", ")}.
                      </p>
                    ) : privateProfilePrecheck?.selectedDomainCount === null && privateProfilePrecheck.missingDomainsNeeded > 0 ? (
                      <p className="font-semibold text-slate-800" data-testid="annual-plan-profile-domain-counter">
                        הושלמו {privateProfilePrecheck.filledFunctionalDomainsCount} מתוך 3 תחומי תפקוד נדרשים.
                        {" "}יש להשלים עוד {privateProfilePrecheck.missingDomainsNeeded}.
                      </p>
                    ) : null}
                  </>
                )}
                {scope === "organization" && organizationProfileIncomplete && organizationProfilePrecheck && (
                  <p data-testid="annual-plan-organization-profile-guidance">
                    {!organizationProfilePrecheck.hasValidAge
                      ? "יש להשלים גיל תקין בתיק הארגוני."
                      : !organizationProfilePrecheck.profileExists
                        ? "לא נמצא פרופיל מקצועי של המטפל/ת הנוכחי/ת."
                        : organizationProfilePrecheck.missingDomainLabels.length
                          ? `יש להשלים: ${organizationProfilePrecheck.missingDomainLabels.join(", ")}.`
                          : organizationProfilePrecheck.missingContext
                            ? "יש למלא רקע, חוזקות או התאמות."
                            : "יש להשלים את הפרופיל המקצועי הארגוני."}
                  </p>
                )}
                {(privateApprovedGoalMissing || organizationApprovedGoalMissing) && (
                  <p data-testid="annual-plan-approved-goal-guidance">
                    יש לוודא שקיימת לפחות מטרה פעילה אחת המשויכת למקצוע הנוכחי.
                  </p>
                )}
                {scope === "private" && privateProfileIncomplete && onEditChildProfile && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10 border-amber-300 bg-white/80 font-semibold text-slate-800 hover:bg-white"
                    onClick={onEditChildProfile}
                    data-testid="button-edit-child-profile-from-annual-plan"
                  >
                    להשלמת פרטים בפרופיל הילד/ה
                  </Button>
                )}
                {(privateApprovedGoalMissing || organizationApprovedGoalMissing) && onEditApprovedGoals && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10 border-amber-300 bg-white/80 font-semibold text-slate-800 hover:bg-white"
                    onClick={onEditApprovedGoals}
                    data-testid="button-edit-approved-goals-from-annual-plan"
                  >
                    עריכת מטרות
                  </Button>
                )}
                {scope === "organization" && organizationProfileIncomplete && onOpenOrgClinicalProfile && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10 border-amber-300 bg-white/80 font-semibold text-slate-800 hover:bg-white"
                    onClick={onOpenOrgClinicalProfile}
                    data-testid="button-edit-org-profile-from-annual-plan"
                  >
                    לפתיחת הפרופיל המקצועי
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {planQuery.isLoading && (
          <p className="text-sm text-slate-500" role="status" data-testid="annual-plan-loading">טוענים תוכנית שמורה…</p>
        )}
        {planQuery.isError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert" data-testid="annual-plan-load-error">
            <span>לא ניתן לטעון כרגע תוכנית שמורה.</span>
            <Button type="button" variant="link" className="h-auto p-0 font-semibold" onClick={() => void planQuery.refetch()}>ניסיון חוזר</Button>
          </div>
        )}
        {hasExistingPlan && !planIsBasicDraft && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm leading-6 text-emerald-900" role="status" data-testid="annual-plan-existing-notice">
            קיימת תוכנית שנתית פעילה בתיק. התאמות אמצע שנה מתבצעות דרך רצף המפגשים המסתגל, ולא באמצעות הפקת תוכנית נוספת.
          </p>
        )}
        {planQuery.isSuccess && !storedPlan && !plan && !planQuery.isLoading && (
          <p className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-600" data-testid="annual-plan-empty">
            עדיין לא נשמרה תוכנית שנתית בתיק. אפשר להפיק תוכנית כדי לשמור ולהציג אותה גם בכניסה הבאה.
          </p>
        )}
        {storedPlan?.updatedAt && (
          <p className="text-xs text-slate-500" data-testid="annual-plan-updated-at">
            עדכון אחרון: {new Date(storedPlan.updatedAt).toLocaleDateString("he-IL")}
          </p>
        )}
        {planIsBasicDraft && (
          <div className="space-y-3 rounded-xl border border-sky-100 bg-sky-50 px-3 py-3 text-xs leading-5 text-sky-900" data-testid="annual-plan-draft-note">
            <p>זו טיוטת בסיס מהמטרות המאושרות בלבד. היא אינה כוללת הצעות AI; יש להשלים ולבדוק אותה מקצועית לפני שימוש.</p>
            <div className="max-w-sm space-y-1.5">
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
                disabled={isGenerating || Boolean(backgroundJobId)}
                className="bg-white"
                data-testid="input-annual-plan-estimated-sessions"
              />
            </div>
            <div
              onPointerDownCapture={(event) => {
                if (!canGeneratePlan || !planQuery.isSuccess) {
                  event.preventDefault();
                  explainBlockedGeneration();
                }
              }}
              data-testid="annual-plan-draft-generation-touch-target"
            >
              <Button
                type="button"
                variant="outline"
                className="min-h-10 w-full gap-2 border-sky-300 bg-white"
                onClick={() => setReplaceDraftConfirmationOpen(true)}
                disabled={!canGeneratePlan || isGenerating || Boolean(backgroundJobId) || !planQuery.isSuccess}
                data-testid="button-generate-full-plan-from-basic-draft"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                הפקת תוכנית מלאה באמצעות AI
              </Button>
            </div>
          </div>
        )}
        {scope === "organization" && !hasOrganizationGeneratePermission && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900" role="status" data-testid="annual-plan-generation-read-only">
            הפקת תוכנית מלאה זמינה רק למטפל/ת עם שיוך פעיל והרשאת תיעוד בתיק.
          </p>
        )}

        <p className="text-xs leading-5 text-slate-500">
          שם הילד/ה אינו נשלח ליצירת התוכנית; הוא מופיע רק בשם הקובץ שיורד למכשיר שלך.
        </p>
        {professionMismatchDetected && !error && onOpenOrgClinicalProfile && (
          <p
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900"
            role="status"
            data-testid="annual-plan-profile-profession-mismatch"
          >
            הפרופיל המקצועי שלך נשמר בעבר תחת מקצוע אחר.
            <Button
              type="button"
              variant="link"
              className="mr-1 h-auto p-0 text-amber-950 underline"
              onClick={onOpenOrgClinicalProfile}
              data-testid="button-open-org-clinical-profile-for-mismatch"
            >
              מעבר לפרופיל המקצועי שלי
            </Button>
          </p>
        )}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert" data-testid="annual-plan-error">
            {error}
            {errorCode === "profile_profession_mismatch" && onOpenOrgClinicalProfile && (
              <Button
                type="button"
                variant="link"
                className="mr-1 h-auto p-0 text-red-900 underline"
                onClick={onOpenOrgClinicalProfile}
                data-testid="button-open-org-clinical-profile-from-mismatch"
              >
                מעבר לפרופיל המקצועי שלי
              </Button>
            )}
            {error.includes("להשלים גיל") && (
              <Button type="button" variant="link" className="mr-1 h-auto p-0 text-red-900 underline" onClick={onCompleteProfile}>
                להשלמת הפרופיל
              </Button>
            )}
          </div>
        )}

        {plan && (
          <div ref={planContentRef} className="space-y-4 border-t border-blue-100 pt-4" data-testid="annual-plan-result" aria-live="polite">
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-slate-900">
                  {planIsPartial ? "טיוטה חלקית — תוכנית שנתית לעיון ולהורדה" : "התוכנית השנתית מוכנה לעיון ולהורדה"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {plan.profession} · {plan.ageBand}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                {scope === "private" && onEditApprovedGoals && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={onEditApprovedGoals}
                    data-testid="button-edit-approved-goals-near-download"
                  >
                    עריכת מטרות
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 gap-2"
                  onClick={() => void downloadPlan()}
                  disabled={isDownloading}
                  data-testid="button-download-annual-work-plan"
                >
                  {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  הורדת תוכנית Word
                </Button>
              </div>
            </div>

            <div className="flex justify-start">
              <Button
                type="button"
                variant="outline"
                className="min-h-9 px-3 text-xs"
                onClick={toggleAllSections}
                data-testid="button-toggle-annual-plan-sections"
                aria-expanded={allSectionsOpen}
              >
                {allSectionsOpen ? "סגור הכל" : "פתח הכל"}
              </Button>
            </div>

            <AnnualPlanDisclosure
              sectionId="overview"
              title="תמצית התוכנית"
              open={openSections.includes("overview")}
              onToggle={(open) => setSectionOpen("overview", open)}
              testId="annual-plan-overview-section"
            >
              <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">{plan.overview}</p>
            </AnnualPlanDisclosure>

            <AnnualPlanDisclosure
              sectionId="principles"
              title="עקרונות התוכנית"
              open={openSections.includes("principles")}
              onToggle={(open) => setSectionOpen("principles", open)}
              testId="annual-plan-principles-section"
            >
              <ul className="list-inside list-disc space-y-1 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                {plan.principles.map((principle) => <li key={principle}>{principle}</li>)}
              </ul>
            </AnnualPlanDisclosure>

            <AnnualPlanDisclosure
              sectionId="session-breakdown"
              title="חלוקת מפגשים ובלוקים"
              open={openSections.includes("session-breakdown")}
              onToggle={(open) => setSectionOpen("session-breakdown", open)}
              testId="annual-plan-session-breakdown"
            >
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
            </AnnualPlanDisclosure>

            {plan.sessionActivities?.length ? (
              <AnnualPlanDisclosure
                sectionId="activities"
                title="פעילות מומלצת לכל מפגש"
                open={openSections.includes("activities")}
                onToggle={(open) => setSectionOpen("activities", open)}
                testId="annual-plan-activities-section"
              >
                <section className="space-y-2" data-testid="annual-plan-session-activities">
                <p className="text-xs leading-5 text-slate-500">
                  הפעילויות מחולקות לפי התקופה והמטרה, עם שינוי בערוץ הפעילות לאורך הרצף.
                </p>
                {plan.sessionBreakdown.map((period) => {
                  const activities = plan.sessionActivities?.filter((item) => item.periodLabel === period.label) ?? [];
                  if (!activities.length) return null;
                  return (
                    <details key={period.label} data-annual-plan-subsection className="rounded-xl border border-slate-200 bg-white p-3">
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
              </AnnualPlanDisclosure>
            ) : (
              <AnnualPlanDisclosure
                sectionId="activities"
                title="בנק פעילויות מגוון לפי שלבי השנה"
                open={openSections.includes("activities")}
                onToggle={(open) => setSectionOpen("activities", open)}
                testId="annual-plan-activities-section"
              >
                <section className="space-y-2" data-testid="annual-plan-staged-activity-bank">
                <p className="text-xs leading-5 text-slate-500">לא הוזן מספר מפגשים, לכן הרעיונות מוצגים לפי שלב ולא כמפגשים ממוספרים.</p>
                {plan.sessionBreakdown.map((period, periodIndex) => (
                  <details key={period.label} data-annual-plan-subsection className="rounded-xl border border-slate-200 bg-white p-3">
                    <summary className="cursor-pointer font-semibold text-slate-800">{period.label}</summary>
                    <div className="mt-2 space-y-2">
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
                    </div>
                  </details>
                ))}
                </section>
              </AnnualPlanDisclosure>
            )}

            <section className="space-y-3" aria-label="עבודה מדורגת לפי מטרות">
              <h3 className="font-semibold text-slate-900">עבודה מדורגת לפי מטרות</h3>
              {plan.goals.map((goal, goalIndex) => (
                <AnnualPlanDisclosure
                  key={goal.id}
                  sectionId={`goal:${goal.id}`}
                  title={<>{goalIndex + 1}. {goal.description}</>}
                  open={openSections.includes(`goal:${goal.id}`)}
                  onToggle={(open) => setSectionOpen(`goal:${goal.id}`, open)}
                  testId={`annual-plan-goal-${goalIndex + 1}`}
                >
                  <div>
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
                  <details data-annual-plan-subsection className="rounded-lg border border-blue-100 bg-blue-50/50 p-3">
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
                </AnnualPlanDisclosure>
              ))}
            </section>

            <AnnualPlanDisclosure
              sectionId="classroom"
              title="פעילויות והתאמות ליישום בכיתה / בגן"
              open={openSections.includes("classroom")}
              onToggle={(open) => setSectionOpen("classroom", open)}
              testId="annual-plan-classroom-section"
            >
              <section className="space-y-2" data-testid="annual-plan-classroom-activities">
                <ul className="list-inside list-disc space-y-1 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                  {plan.classroomActivities.map((activity) => <li key={activity}>{activity}</li>)}
                </ul>
              </section>
            </AnnualPlanDisclosure>

            <AnnualPlanDisclosure
              sectionId="parents"
              title="רעיונות פשוטים לבית"
              open={openSections.includes("parents")}
              onToggle={(open) => setSectionOpen("parents", open)}
              testId="annual-plan-parents-section"
            >
              <ul className="list-inside list-disc space-y-1 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                {plan.parentRecommendations.map((recommendation, index) => (
                  <li key={`${index}-${recommendation.slice(0, 24)}`}>{recommendation}</li>
                ))}
              </ul>
            </AnnualPlanDisclosure>
            <p className="text-xs leading-5 text-slate-500">
              התוכנית נשמרת בתיק המתאים ואינה מחליפה שיקול דעת מקצועי. שם המטופל/ת משמש רק להרכבת שם הקובץ בצד המכשיר.
            </p>
          </div>
        )}
      </CardContent>
      <AlertDialog open={replaceDraftConfirmationOpen} onOpenChange={setReplaceDraftConfirmationOpen}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>להפיק תוכנית מלאה במקום טיוטת הבסיס?</AlertDialogTitle>
            <AlertDialogDescription>
              הטיוטה הנוכחית תישאר פעילה אם ההפקה תיכשל. רק לאחר יצירה מוצלחת היא תוחלף בתוכנית המלאה.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setReplaceDraftConfirmationOpen(false);
                void generate(true);
              }}
              data-testid="confirm-replace-basic-annual-plan"
            >
              כן, להפיק תוכנית מלאה
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={partialExportConfirmationOpen} onOpenChange={setPartialExportConfirmationOpen}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>לייצא טיוטה חלקית?</AlertDialogTitle>
            <AlertDialogDescription>
              קובץ Word יסומן כטיוטה חלקית, משום שחסרים בו חלקים מהתוכנית. יש להשלים ולבדוק אותו מקצועית לפני שימוש.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setPartialExportConfirmationOpen(false);
                void downloadPlan(true);
              }}
              data-testid="confirm-download-partial-annual-plan"
            >
              אישור והורדת טיוטה
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
