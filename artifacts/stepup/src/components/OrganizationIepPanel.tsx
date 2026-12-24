import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, History, Loader2, Pencil, Plus, Save, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { downloadApiBlob, invokeApi } from "@/lib/apiClient";
import { buildExportFilename } from "@/lib/export-filename";
import { showError, showSuccess } from "@/utils/toast";
import {
  isOrganizationClinicalProfileComplete,
  type OrganizationClinicalProfile,
} from "@/utils/organization-clinical-profile";
import { getCurrentSchoolYear } from "@/lib/utils";
import { displayGoalCategory } from "@/utils/goal-bank";
import { getProfessionFormConfig } from "@/utils/profession-form-config";
import { hasQuestionnaireNoteContent } from "@/utils/questionnaire-storage";
import GoalBankDialog from "@/components/GoalBankDialog";
import type { GoalSelectionDetails } from "@workspace/stepup-catalog";
import type { EcoPlan, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import { StudentDataPrivacyNotice } from "@/components/StudentDataPrivacyNotice";
import { startAIGenerationJob } from "@/lib/smartContent";
import { deliverDocxDocument } from "@/lib/docx-delivery";

export type OrganizationIepGoal = {
  description: string;
  category: string;
  indicators: string;
  strategies: string;
  timeline: string;
  approvedGoalId?: string;
  profession?: string;
  environmentLabel?: string;
  overarchingGoalId?: string;
  objectives?: string[];
  accommodations?: string[];
};
export type OrganizationIepContent = {
  summary: string;
  strengths_and_successes: string;
  present_level: string;
  goals: OrganizationIepGoal[];
  recommendations: string;
  parent_recommendations: string;
  history?: string;
};
type OrganizationIepSourceSummary = {
  observations: Array<{ id: string; date: string; location: string; excerpt: string }>;
  sessions: Array<{ id: string; date: string; type: string; excerpt: string }>;
  notes: Array<{ id: string; date: string; excerpt: string }>;
  goals: Array<{ id: string; title: string; category: string }>;
  suggestedGoals: Array<{ title: string; category: string }>;
  priorPlan: { schoolYear: string; period: string } | null;
  professionalProfile: { id: string; profession: string };
};
export type OrganizationIepSourceProfile = {
  profileId: string;
  therapistId: string;
  therapistName: string;
  profession: string;
};
export type OrganizationIep = {
  id: string;
  childId: string;
  schoolYear: string;
  period: string;
  isActive: boolean;
  content: OrganizationIepContent;
  createdAt: string;
  createdBy?: string;
  sourceProfile?: OrganizationIepSourceProfile | null;
};
type OrganizationIepAiDraft = {
  id: string;
  sourceProfileId: string | null;
  profession: string;
  schoolYear: string;
  period: string;
  content: OrganizationIepContent;
  createdAt: string;
  isActive: false;
};

const emptyGoal = (): OrganizationIepGoal => ({ description: "", category: "", indicators: "", strategies: "", timeline: "" });
const emptyContent = (): OrganizationIepContent => ({
  summary: "", strengths_and_successes: "", present_level: "", goals: [emptyGoal()],
  recommendations: "", parent_recommendations: "",
});

function organizationProfileReadiness(profile: OrganizationClinicalProfile) {
  const config = getProfessionFormConfig(profile.profession);
  const content = profile.content;
  const selectedIds = content.selectedDomainIds;
  const selected = selectedIds
    ? config.domains.filter((domain) => selectedIds.includes(domain.id))
    : [];
  const missingDomainLabels = selected.flatMap((domain) => {
    const hasAnswer = domain.questions.some((question) =>
      (content.answers[question.id] || []).some((answer) => answer.trim()),
    );
    const hasNote = hasQuestionnaireNoteContent(content.notes[domain.id] || "");
    return hasAnswer || hasNote ? [] : [domain.label];
  });
  return {
    complete:
      profile.isComplete
      && isOrganizationClinicalProfileComplete(content, config.domains),
    missingDomainLabels,
    missingContext: !(
      content.background.trim()
      || content.strengths.trim()
      || content.adaptations.trim()
    ),
    hasSelection: selectedIds === undefined || selectedIds.length > 0,
  };
}

type GoalOption = { id: string; title: string; category?: string };
type GoalSuggestion = { id: string; description: string; category?: string };
type SharedPlanGoalProposal = {
  key: string;
  planYear: string;
  planPeriod: string;
  candidateId: string;
  profession: string;
  description: string;
  category: string;
  indicators: string;
  strategies: string;
  timeline: string;
  environmentLabel: string;
  overarchingGoalId?: string;
  objectives: string[];
  accommodations: string[];
};
const periodValues = {
  "תחילת שנה": "beginning",
  "אמצע שנה": "mid",
  "סוף שנה": "end",
} as const;
const periodLabels: Record<string, string> = {
  beginning: "תחילת שנה",
  mid: "אמצע שנה",
  end: "סוף שנה",
};

function sharedPlanGoalProposals(
  workspace: EcoWorkspace,
  selectedProfession: string,
): SharedPlanGoalProposal[] {
  const normalize = (value: string) => value.trim().replace(/[\s/_־–-]+/gu, "").toLocaleLowerCase("he-IL");
  const expectedProfession = normalize(
    Object.entries(ECO_QUESTIONNAIRES).find(([key, questionnaire]) =>
      normalize(key) === normalize(selectedProfession) || normalize(questionnaire.profession) === normalize(selectedProfession),
    )?.[1].profession || selectedProfession,
  );
  const latestFinal = workspace.plans
    .filter((plan) => plan.status === "final")
    .sort((a, b) => b.version - a.version)[0] as EcoPlan | undefined;
  if (!latestFinal) return [];
  const candidateById = new Map(latestFinal.content.candidates.map((candidate) => [candidate.id, candidate]));
  return latestFinal.content.goals.flatMap((goal, index) => {
    const candidate = candidateById.get(goal.candidateId);
    if (!candidate) return [];
    const profession = ECO_QUESTIONNAIRES[candidate.profession]?.profession || candidate.profession;
    if (normalize(profession) !== expectedProfession) return [];
    const environmentLabel = (goal.environmentIds ?? [])
      .map((id) => latestFinal.content.environments.find((environment) => environment.id === id)?.label)
      .filter((label): label is string => Boolean(label))
      .join(" · ");
    const objectives = (goal.objectives ?? []).flatMap((objective) => {
      const linked = candidateById.get(objective.candidateId);
      return linked ? [linked.goal] : [];
    });
    return [{
      key: `${latestFinal.id}:${index}`,
      planYear: latestFinal.school_year,
      planPeriod: periodLabels[latestFinal.period] || latestFinal.period,
      candidateId: candidate.id,
      profession,
      description: candidate.goal,
      category: candidate.domainLabel,
      indicators: goal.evaluation,
      strategies: [candidate.activity, candidate.materials].filter(Boolean).join(" · "),
      timeline: goal.timeline,
      environmentLabel,
      overarchingGoalId: goal.overarchingGoalIds?.[0],
      objectives,
      accommodations: candidate.adaptations,
    }];
  });
}

type Props = {
  childId: string;
  childName?: string | null;
  childAge?: number | null;
  settingType?: string | null;
  organizationId?: string;
  ieps: OrganizationIep[];
  goalOptions: GoalOption[];
  currentUserId?: string;
  clinicalProfiles?: OrganizationClinicalProfile[];
  clinicalProfileSetupRequired?: boolean;
  canManage: boolean;
  onSaved: () => Promise<void> | void;
};

export function OrganizationIepPanel({
  childId,
  childName,
  childAge = null,
  settingType,
  organizationId,
  ieps,
  goalOptions,
  currentUserId,
  clinicalProfiles = [],
  clinicalProfileSetupRequired = false,
  canManage,
  onSaved,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [pendingSourceProfileId, setPendingSourceProfileId] = useState<string | null>(null);
  const [selectedGoalIds, setSelectedGoalIds] = useState<string[]>([]);
  const [goalSuggestions, setGoalSuggestions] = useState<GoalSuggestion[]>([]);
  const [selectedSuggestedGoals, setSelectedSuggestedGoals] = useState<string[]>([]);
  const [suggestedGoalEdits, setSuggestedGoalEdits] = useState<Record<string, string>>({});
  const [loadingGoalSuggestions, setLoadingGoalSuggestions] = useState(false);
  const [goalSuggestionError, setGoalSuggestionError] = useState<string | null>(null);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiStage, setAiStage] = useState("");
  const [aiError, setAiError] = useState<string | null>(null);
  const [draftSources, setDraftSources] = useState<OrganizationIepSourceSummary | null>(null);
  const [aiDrafts, setAiDrafts] = useState<OrganizationIepAiDraft[]>([]);
  const [aiDraftLoadError, setAiDraftLoadError] = useState<string | null>(null);
  const [sharedPlanProposals, setSharedPlanProposals] = useState<SharedPlanGoalProposal[]>([]);
  const [loadingSharedPlanProposals, setLoadingSharedPlanProposals] = useState(false);
  const [sharedPlanProposalError, setSharedPlanProposalError] = useState<string | null>(null);
  const [sharedProposalRequested, setSharedProposalRequested] = useState(false);
  const [organizationDifficultyEnvironments, setOrganizationDifficultyEnvironments] = useState<Array<{ environment: string; documentsDifficulty: boolean }>>([]);
  const [organizationObservationMessage, setOrganizationObservationMessage] = useState<string | null>(null);
  const [loadingOrganizationObservations, setLoadingOrganizationObservations] = useState(false);
  const organizationGoalEvidenceKey = useRef("");
  const hasValidChildAge =
    childAge !== null
    && Number.isFinite(childAge)
    && childAge >= 0
    && childAge <= 120;
  const visibleClinicalProfiles = useMemo(
    () => clinicalProfiles.filter((profile) =>
      canManage || profile.therapistId === currentUserId,
    ),
    [canManage, clinicalProfiles, currentUserId],
  );
  const incompleteClinicalProfile = visibleClinicalProfiles.find((profile) =>
    !organizationProfileReadiness(profile).complete,
  );
  const incompleteClinicalProfileReadiness = incompleteClinicalProfile
    ? organizationProfileReadiness(incompleteClinicalProfile)
    : null;
  const profileGateMessage = !hasValidChildAge
    ? "יש להשלים גיל תקין בתיק הילד/ה לפני יצירת תל״א."
    : !visibleClinicalProfiles.length
      ? "יש ליצור ולשמור פרופיל מקצועי של מטפל/ת משויך/ת לפני יצירת תל״א."
      : incompleteClinicalProfileReadiness?.missingDomainLabels.length
        ? `יש להשלים מידע בכל התחומים שנבחרו בפרופיל: ${incompleteClinicalProfileReadiness.missingDomainLabels.join(", ")}.`
        : incompleteClinicalProfileReadiness?.hasSelection === false
          ? "יש לבחור תחום תפקודי אחד לפחות בפרופיל המקצועי."
          : incompleteClinicalProfileReadiness?.missingContext
            ? "יש למלא רקע, חוזקות או התאמות בפרופיל המקצועי."
            : "יש להשלים את הפרופיל המקצועי לפני יצירת תל״א.";
  const completeProfiles = useMemo(
    () => visibleClinicalProfiles.filter((profile) =>
      hasValidChildAge && organizationProfileReadiness(profile).complete,
    ),
    [hasValidChildAge, visibleClinicalProfiles],
  );
  const active = useMemo(() => ieps.find((iep) => iep.isActive) || ieps[0], [ieps]);
  const [schoolYear, setSchoolYear] = useState(active?.schoolYear || "");
  const [period, setPeriod] = useState(periodLabels[active?.period || ""] || active?.period || "תחילת שנה");
  const [content, setContent] = useState<OrganizationIepContent>(active?.content || emptyContent());
  const selectedClinicalProfile = useMemo(
    () => completeProfiles.find((profile) => profile.id === selectedProfileId) ?? null,
    [completeProfiles, selectedProfileId],
  );
  const loadAiDrafts = useCallback(async () => {
    if (!organizationId) {
      setAiDrafts([]);
      return;
    }
    const result = await invokeApi(
      `school-clinic/children/${childId}/iep-ai-drafts`,
      {},
      { method: "GET", organizationId },
    );
    if (result.error || result.data?.error) {
      setAiDraftLoadError(result.data?.error || result.error?.message || "לא ניתן לטעון טיוטות שמורות");
      return;
    }
    setAiDraftLoadError(null);
    setAiDrafts(Array.isArray(result.data?.drafts) ? result.data.drafts : []);
  }, [childId, organizationId]);

  useEffect(() => { void loadAiDrafts(); }, [loadAiDrafts]);
  useEffect(() => {
    window.addEventListener("stepup:ai-job-completed", loadAiDrafts);
    return () => window.removeEventListener("stepup:ai-job-completed", loadAiDrafts);
  }, [loadAiDrafts]);

  useEffect(() => {
    organizationGoalEvidenceKey.current = `${childId}:${selectedClinicalProfile?.id || ""}`;
    setOrganizationDifficultyEnvironments([]);
    setOrganizationObservationMessage(null);
    setLoadingOrganizationObservations(false);
  }, [childId, selectedClinicalProfile?.id]);

  useEffect(() => {
    if (!editing || !sharedProposalRequested || !organizationId || !selectedClinicalProfile) {
      setSharedPlanProposals([]);
      setSharedPlanProposalError(null);
      return;
    }
    let current = true;
    setLoadingSharedPlanProposals(true);
    setSharedPlanProposalError(null);
    const requestPeriod = periodValues[period as keyof typeof periodValues] || "beginning";
    void invokeApi(
      `school-clinic/children/${childId}/ecological`,
      {},
      {
        method: "GET",
        query: { schoolYear: schoolYear || getCurrentSchoolYear(), period: requestPeriod },
        organizationId,
      },
    ).then((result) => {
      if (!current) return;
      if (result.error || result.data?.error) {
        setSharedPlanProposals([]);
        setSharedPlanProposalError(result.data?.error || result.error?.message || "לא ניתן לטעון הצעות מהתוכנית האקולוגית.");
        return;
      }
      setSharedPlanProposals(sharedPlanGoalProposals(
        result.data as EcoWorkspace,
        selectedClinicalProfile.profession,
      ));
    }).catch(() => {
      if (current) {
        setSharedPlanProposals([]);
        setSharedPlanProposalError("לא ניתן לטעון הצעות מהתוכנית האקולוגית.");
      }
    }).finally(() => {
      if (current) setLoadingSharedPlanProposals(false);
    });
    return () => { current = false; };
  }, [childId, editing, organizationId, period, schoolYear, selectedClinicalProfile, sharedProposalRequested]);

  const addApprovedGoal = (selection: GoalSelectionDetails) => {
    if (!selectedClinicalProfile) return;
    const candidate = selection.candidate;
    const strategies = [...new Set(selection.strategies)].filter(Boolean);
    const accommodations = [...new Set(selection.accommodations)].filter(Boolean);
    setContent((current) => ({
      ...current,
      goals: [
        ...current.goals.filter((goal) => goal.description.trim()),
        {
          description: candidate.goal,
          category: candidate.domain,
          indicators: selection.successIndicator,
          strategies: strategies.join(" · "),
          timeline: selection.timeline,
          approvedGoalId: candidate.id,
          profession: selection.profession,
          environmentLabel: selection.environmentLabel,
          overarchingGoalId: selection.overarchingGoalId || undefined,
          objectives: [...selection.objectives],
          accommodations,
        },
      ],
    }));
    setPendingSourceProfileId(selectedClinicalProfile.id);
    showSuccess("המטרה המאושרת נוספה לתל״א.");
  };

  const addSharedPlanProposal = (proposal: SharedPlanGoalProposal) => {
    if (!selectedClinicalProfile) return;
    setContent((current) => {
      if (current.goals.some((goal) => goal.approvedGoalId === proposal.candidateId)) return current;
      return {
        ...current,
        goals: [
          ...current.goals.filter((goal) => goal.description.trim()),
          {
            description: proposal.description,
            category: proposal.category,
            indicators: proposal.indicators,
            strategies: proposal.strategies,
            timeline: proposal.timeline || "עד הערכת אמצע שנה (ינואר 2027)",
            approvedGoalId: proposal.candidateId,
            profession: proposal.profession,
            environmentLabel: proposal.environmentLabel,
            overarchingGoalId: proposal.overarchingGoalId,
            objectives: proposal.objectives,
            accommodations: proposal.accommodations,
          },
        ],
      };
    });
    setPendingSourceProfileId(selectedClinicalProfile.id);
    showSuccess("המטרה מהתוכנית האקולוגית נוספה לבדיקה בתל״א האישית.");
  };

  const loadOrganizationGoalEvidence = () => {
    if (!organizationId || !selectedClinicalProfile || loadingOrganizationObservations) return;
    const requestKey = `${childId}:${selectedClinicalProfile.id}`;
    organizationGoalEvidenceKey.current = requestKey;
    setLoadingOrganizationObservations(true);
    setOrganizationObservationMessage(null);
    void invokeApi(
      `school-clinic/children/${childId}/ieps/recommend-goals`,
      { profileId: selectedClinicalProfile.id },
      { organizationId },
    ).then((result) => {
      if (organizationGoalEvidenceKey.current !== requestKey) return;
      if (result.error || result.data?.error) {
        setOrganizationDifficultyEnvironments([]);
        setOrganizationObservationMessage("רישומי התצפיות לא נטענו; לא חושב ניקוד לפי סביבות.");
        return;
      }
      const ids = Array.isArray(result.data?.difficultyEnvironments)
        ? result.data.difficultyEnvironments.filter((id: unknown): id is string => typeof id === "string")
        : [];
      setOrganizationDifficultyEnvironments(ids.map((environment: string) => ({ environment, documentsDifficulty: true })));
    }).catch(() => {
      if (organizationGoalEvidenceKey.current !== requestKey) return;
      setOrganizationDifficultyEnvironments([]);
      setOrganizationObservationMessage("רישומי התצפיות לא נטענו; לא חושב ניקוד לפי סביבות.");
    }).finally(() => {
      if (organizationGoalEvidenceKey.current === requestKey) setLoadingOrganizationObservations(false);
    });
  };

  useEffect(() => {
    if (editing) return;
    setSchoolYear(active?.schoolYear || "");
    setPeriod(periodLabels[active?.period || ""] || active?.period || "תחילת שנה");
    setContent(active?.content || emptyContent());
  }, [active, editing]);

  useEffect(() => {
    if (!completeProfiles.some((profile) => profile.id === selectedProfileId)) {
      const ownProfile = completeProfiles.find((profile) => profile.therapistId === currentUserId);
      setSelectedProfileId(ownProfile?.id || completeProfiles[0]?.id || "");
    }
  }, [completeProfiles, currentUserId, selectedProfileId]);

  useEffect(() => {
    if (!aiOpen || !selectedProfileId) return;
    let current = true;
    setLoadingGoalSuggestions(true);
    setGoalSuggestionError(null);
    setGoalSuggestions([]);
    setSelectedSuggestedGoals([]);
    setSuggestedGoalEdits({});
    void invokeApi(
      `school-clinic/children/${childId}/ieps/recommend-goals`,
      { profileId: selectedProfileId },
      { organizationId },
    ).then((result) => {
      if (!current) return;
      if (result.error || result.data?.error) {
        setGoalSuggestionError(result.data?.error || result.error?.message || "לא ניתן להציע מטרות כרגע.");
        return;
      }
      const suggestions = Array.isArray(result.data?.recommendations)
        ? result.data.recommendations.filter((item: any) =>
            typeof item?.description === "string" && item.description.trim(),
          ).slice(0, 6) as GoalSuggestion[]
        : [];
      setGoalSuggestions(suggestions);
      if (!suggestions.length) {
        setGoalSuggestionError(result.data?.message || "לא נמצאו מטרות מתאימות. אפשר לבחור מטרות שכבר שמורות בתיק.");
      }
    }).catch((error: any) => {
      if (current) {
        setGoalSuggestionError(error?.message || "לא ניתן להציע מטרות כרגע.");
      }
    }).finally(() => {
      if (current) setLoadingGoalSuggestions(false);
    });
    return () => { current = false; };
  }, [aiOpen, childId, organizationId, selectedProfileId]);

  const beginCreate = () => {
    if (!completeProfiles.length) {
      setError(profileGateMessage);
      return;
    }
    setSchoolYear(getCurrentSchoolYear());
    setPeriod("תחילת שנה");
    setContent(emptyContent());
    setError(null);
    setAiOpen(false);
    setAiError(null);
    setDraftSources(null);
    setPendingSourceProfileId(null);
    setSharedProposalRequested(false);
    setSelectedGoalIds([]);
    setGoalSuggestions([]);
    setSelectedSuggestedGoals([]);
    setGoalSuggestionError(null);
    setEditing(true);
  };
  const beginEdit = () => {
    if (!active) return beginCreate();
    setSchoolYear(active.schoolYear);
    setPeriod(periodLabels[active.period] || active.period);
    setContent({ ...emptyContent(), ...active.content, goals: active.content?.goals?.length ? active.content.goals : [emptyGoal()] });
    setError(null);
    setAiOpen(false);
    setAiError(null);
    setDraftSources(null);
    setPendingSourceProfileId(null);
    setSharedProposalRequested(false);
    setSelectedGoalIds([]);
    setGoalSuggestions([]);
    setSelectedSuggestedGoals([]);
    setGoalSuggestionError(null);
    setEditing(true);
  };
  const updateContent = (field: keyof OrganizationIepContent, value: string) => setContent((current) => ({ ...current, [field]: value }));
  const updateGoal = (index: number, field: keyof OrganizationIepGoal, value: string) => setContent((current) => ({ ...current, goals: current.goals.map((goal, goalIndex) => goalIndex === index ? { ...goal, [field]: value } : goal) }));

  const save = async () => {
    if (!schoolYear.trim() || saving || !canManage) return;
    setSaving(true);
    setError(null);
    const payload = {
      schoolYear: schoolYear.trim(),
      period: periodValues[period as keyof typeof periodValues] || "beginning",
      content: { ...content, goals: content.goals.filter((goal) => goal.description.trim()).map((goal) => ({ ...goal, description: goal.description.trim() })) },
      ...(pendingSourceProfileId ? { sourceProfileId: pendingSourceProfileId } : {}),
    };
    const result = active && active.isActive
      ? await invokeApi(`school-clinic/children/${childId}/ieps/${active.id}`, payload, { method: "PATCH", organizationId })
      : await invokeApi(`school-clinic/children/${childId}/ieps`, payload, { organizationId });
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את התל״א הארגונית";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setEditing(false);
    setSaving(false);
    await onSaved();
    if (result.data?.emailWarning) {
      showError(result.data.emailWarning);
    } else if (result.data?.emailSent) {
      showSuccess("התל״א נשמרה ונשלח קישור מאובטח למייל החשבון");
    } else {
      showSuccess("התל״א הארגונית נשמרה");
    }
  };

  const generateDraft = async () => {
    if (!canManage || !schoolYear.trim() || !selectedClinicalProfile || generatingAi) {
      if (!selectedClinicalProfile) setAiError(profileGateMessage);
      return;
    }
    setGeneratingAi(true);
    setAiError(null);
    setDraftSources(null);
    setAiStage("שולח את הבקשה לעבודה ברקע");
    try {
      const suggestedGoalIds = goalSuggestions
        .filter((goal) => selectedSuggestedGoals.includes(goal.id))
        .map((goal) => goal.id);
      const started = await startAIGenerationJob({
        operation: "organization_iep_draft",
        childId,
        organizationId,
        input: {
          profileId: selectedProfileId,
          schoolYear: schoolYear.trim(),
          period: periodValues[period as keyof typeof periodValues] || "beginning",
          goalIds: selectedGoalIds,
          suggestedGoalIds,
          suggestedGoalEdits: Object.fromEntries(
            Object.entries(suggestedGoalEdits)
              .filter(([id]) => suggestedGoalIds.includes(id))
              .map(([id, description]) => [id, description.trim()])
              .filter(([, description]) => Boolean(description)),
          ),
        },
      });
      if (!started.ok || !started.jobId) {
        setAiError(started.error || "לא ניתן להתחיל הכנת טיוטה כרגע");
        return;
      }
      setAiOpen(false);
      showSuccess("הבקשה התקבלה. הטיוטה תישמר בנפרד ברקע, בלי לשנות את התוכנית הפעילה.");
    } catch {
      setAiError("התרחשה תקלה בשליחת הבקשה. אפשר לנסות שוב.");
    } finally {
      setGeneratingAi(false);
      setAiStage("");
    }
  };

  const download = async (iep: OrganizationIep) => {
    setDownloading(iep.id);
    const result = await downloadApiBlob(
      `school-clinic/children/${childId}/ieps/${iep.id}/docx`,
      { organizationId },
    );
    if (result.error || !result.blob) {
      showError(result.error?.message || "הורדת קובץ Word נכשלה");
      setDownloading(null);
      return;
    }
    deliverDocxDocument({
      blob: result.blob,
      fileName: buildExportFilename("תל״א ארגונית", childName, "docx"),
      title: "תל״א ארגונית",
    });
    setDownloading(null);
  };

  return (
    <Card className="border-none bg-white shadow-sm" dir="rtl" data-testid="organization-iep-panel">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-lg"><FileText className="h-5 w-5 text-primary" />תוכנית תל״א ארגונית</CardTitle>
        <div className="flex flex-wrap gap-2">
          {canManage && <Button type="button" size="sm" onClick={active ? beginEdit : beginCreate} disabled={!active && !completeProfiles.length} className="gap-2" data-testid="button-edit-organization-iep">{active ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{active ? "עריכת תוכנית" : "יצירת תוכנית"}</Button>}
          {ieps.length > 1 && <Button type="button" size="sm" variant="outline" onClick={() => setShowHistory((value) => !value)} className="gap-2" data-testid="button-toggle-organization-iep-history"><History className="h-4 w-4" />היסטוריה</Button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-iep-error">{error}</p>}
        {clinicalProfileSetupRequired && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-iep-profile-setup-required">נדרשת השלמת הגדרת הפרופילים המקצועיים במסד הנתונים. יש לפנות למנהל/ת המערכת לפני יצירת תוכנית חדשה.</p>}
        {!clinicalProfileSetupRequired && !completeProfiles.length && (
          <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-iep-profile-completeness-guidance">
            {profileGateMessage}
          </p>
        )}
        {!active && !editing && (
          <div className="space-y-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500" data-testid="organization-iep-empty">
            <p>אין עדיין תוכנית תל״א ארגונית.</p>
          </div>
        )}
        {active && !editing && (
          <div className="space-y-4" data-testid={`organization-iep-${active.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary/[0.04] p-4">
              <div><p className="font-semibold text-slate-900">{active.schoolYear} · {active.period}</p><p className="mt-1 text-xs text-slate-500">נוצרה בתאריך {active.createdAt}</p>{active.sourceProfile && <IepSavedSource source={active.sourceProfile} testId={`organization-iep-saved-source-${active.id}`} />}</div>
              <Button type="button" size="sm" variant="outline" onClick={() => void download(active)} disabled={downloading === active.id} className="gap-2" data-testid={`button-download-organization-iep-${active.id}`}>{downloading === active.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}הורדת Word</Button>
            </div>
            <IepReadOnly content={active.content} />
          </div>
        )}
        {aiDraftLoadError && (
          <p role="status" className="text-xs text-slate-500" data-testid="organization-iep-ai-draft-load-error">
            טיוטות AI שמורות אינן זמינות כרגע. אפשר לנסות שוב לאחר רענון.
          </p>
        )}
        {aiDrafts.length > 0 && (
          <section className="space-y-3 border-t border-slate-100 pt-4" data-testid="organization-iep-ai-drafts">
            <div>
              <h3 className="font-semibold text-slate-800">טיוטות AI שמורות · לא פעילות</h3>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                הטיוטות נשמרות בנפרד ואינן משנות תוכנית פעילה.
              </p>
            </div>
            {aiDrafts.map((draft) => (
              <details key={draft.id} className="rounded-xl border border-violet-100 bg-violet-50/40 p-3" data-testid={`organization-iep-ai-draft-${draft.id}`}>
                <summary className="cursor-pointer text-sm font-medium text-slate-800">
                  {draft.schoolYear} · {periodLabels[draft.period] || draft.period} · {draft.profession}
                  <span className="mr-2 text-xs font-normal text-slate-500">
                    {draft.createdAt ? new Date(draft.createdAt).toLocaleDateString("he-IL") : ""}
                  </span>
                </summary>
                <div className="mt-3 border-t border-violet-100 pt-3">
                  <IepReadOnly content={draft.content} />
                </div>
              </details>
            ))}
          </section>
        )}
        {editing && (
          <div className="space-y-5" data-testid="organization-iep-editor">
            <StudentDataPrivacyNotice />
            <ClinicalWorkDisclaimer />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="organization-iep-school-year">שנת לימודים</Label><Input id="organization-iep-school-year" value={schoolYear} onChange={(event) => setSchoolYear(event.target.value)} placeholder="2026–2027" required data-testid="input-organization-iep-school-year" /></div>
              <div className="space-y-2"><Label htmlFor="organization-iep-period">תקופה</Label><select id="organization-iep-period" value={period} onChange={(event) => setPeriod(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-organization-iep-period"><option>תחילת שנה</option><option>אמצע שנה</option><option>סוף שנה</option></select></div>
            </div>
            {canManage && (
              <div className="rounded-xl border border-violet-100 bg-violet-50/50 p-4" data-testid="organization-iep-ai-draft">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">הכנת טיוטה בעזרת AI</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600">הטיוטה תתבסס רק על נתוני התיק הארגוני. היא תיכנס לעורך ולא תישמר עד שתאשר/י.</p>
                  </div>
                  {!aiOpen && <Button type="button" size="sm" variant="outline" onClick={() => { setAiOpen(true); setAiError(null); }} className="gap-2" data-testid="button-open-organization-iep-ai"><Sparkles className="h-4 w-4" />הכנת טיוטה</Button>}
                </div>
                {aiOpen && (
                  <div className="mt-4 space-y-4 border-t border-violet-100 pt-4">
                    <div className="space-y-2">
                       <Label htmlFor="organization-iep-ai-profile">פרופיל מקצועי לתל״א</Label>
                       <select id="organization-iep-ai-profile" value={selectedProfileId} onChange={(event) => setSelectedProfileId(event.target.value)} disabled={generatingAi || !completeProfiles.length} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-organization-iep-ai-profile">
                         {completeProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.profession} · {profile.therapistName}</option>)}
                      </select>
                       {!completeProfiles.length && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">יש להשלים ולשמור פרופיל מקצועי בלשונית „פרופיל מקצועי” לפני הכנת טיוטת התל״א.</p>}
                    </div>
                     <fieldset className="space-y-2" data-testid="organization-iep-goal-suggestions">
                       <legend className="text-sm font-medium">מטרות מוצעות לפי הפרופיל שנבחר</legend>
                       {loadingGoalSuggestions ? (
                         <p role="status" className="flex items-center gap-2 rounded-lg border border-violet-100 bg-white p-3 text-sm text-slate-600" data-testid="organization-iep-goal-suggestions-loading"><Loader2 className="h-4 w-4 animate-spin" />מחפש מטרות מתאימות לפרופיל...</p>
                       ) : goalSuggestions.length ? (
                         <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                           <div className="flex flex-wrap gap-2">
                             <Button
                               type="button"
                               size="sm"
                               variant="outline"
                               disabled={generatingAi}
                               onClick={() => setSelectedSuggestedGoals(goalSuggestions.map((goal) => goal.id))}
                             >
                               בחירת כל ההצעות
                             </Button>
                             <Button
                               type="button"
                               size="sm"
                               variant="ghost"
                               disabled={generatingAi}
                               onClick={() => setSelectedSuggestedGoals([])}
                             >
                               ניקוי הבחירה
                             </Button>
                           </div>
                           {goalSuggestions.map((goal) => (
                             <div key={goal.id} className="flex items-start gap-2 rounded-lg border border-slate-100 p-2 text-sm leading-5 text-slate-700">
                               <input
                                 type="checkbox"
                                 className="mt-1"
                                 checked={selectedSuggestedGoals.includes(goal.id)}
                                 disabled={generatingAi}
                                 onChange={(event) => setSelectedSuggestedGoals((current) => event.target.checked
                                   ? [...current, goal.id]
                                   : current.filter((id) => id !== goal.id))}
                                 aria-label={`בחירת הצעה: ${goal.description}`}
                                 data-testid={`checkbox-organization-iep-suggested-goal-${goal.id}`}
                               />
                               <div className="min-w-0 flex-1 space-y-2">
                                 {goal.category && <span className="block text-xs text-slate-500">· {displayGoalCategory(goal.category)}</span>}
                                 <Textarea
                                   value={suggestedGoalEdits[goal.id] ?? goal.description}
                                   disabled={generatingAi}
                                   onChange={(event) => setSuggestedGoalEdits((current) => ({
                                     ...current,
                                     [goal.id]: event.target.value,
                                   }))}
                                   aria-label={`עריכת הצעה: ${goal.description}`}
                                   data-testid={`organization-iep-suggested-goal-edit-${goal.id}`}
                                   className="min-h-16 text-sm leading-6"
                                 />
                               </div>
                             </div>
                           ))}
                         </div>
                       ) : null}
                       {goalSuggestionError && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-iep-goal-suggestion-message">{goalSuggestionError}</p>}
                       <p className="text-xs leading-5 text-slate-500">לא נבחרו מטרות מראש. אפשר לבחור ולערוך הצעות; רק מטרות שתאשר/י ייכללו בטיוטה.</p>
                       {goalOptions.length > 0 && (
                         <details className="rounded-lg border border-slate-200 bg-white p-3">
                           <summary className="cursor-pointer text-sm font-medium text-slate-700">בחירה ממטרות שכבר שמורות בתיק</summary>
                           <div className="mt-3 max-h-40 space-y-2 overflow-y-auto">
                             {goalOptions.slice(0, 15).map((goal) => (
                               <label key={goal.id} className="flex cursor-pointer items-start gap-2 text-sm leading-5 text-slate-700">
                                 <input
                                   type="checkbox"
                                   className="mt-1"
                                   checked={selectedGoalIds.includes(goal.id)}
                                   disabled={generatingAi}
                                   onChange={(event) => setSelectedGoalIds((current) => event.target.checked
                                     ? [...current, goal.id].slice(0, 15)
                                     : current.filter((id) => id !== goal.id))}
                                   data-testid={`checkbox-organization-iep-approved-goal-${goal.id}`}
                                 />
                                  <span>{goal.title}{goal.category ? <span className="mr-2 text-xs text-slate-500">· {displayGoalCategory(goal.category)}</span> : null}</span>
                               </label>
                             ))}
                           </div>
                         </details>
                       )}
                     </fieldset>
                    {aiError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="organization-iep-ai-error">{aiError}</p>}
                    {generatingAi && <p role="status" className="text-sm text-violet-800" data-testid="organization-iep-ai-progress"><Loader2 className="ml-2 inline h-4 w-4 animate-spin" />{aiStage}</p>}
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                      <Button type="button" variant="outline" onClick={() => setAiOpen(false)} disabled={generatingAi}>סגירה</Button>
                       <Button type="button" onClick={() => void generateDraft()} disabled={generatingAi || !schoolYear.trim() || !selectedClinicalProfile || !hasValidChildAge} className="gap-2" data-testid="button-generate-organization-iep-ai">
                        {generatingAi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                        {generatingAi ? "מכין טיוטה..." : "יצירת טיוטה"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {draftSources && <IepDraftSources sources={draftSources} />}
            {(["summary", "strengths_and_successes", "present_level", "recommendations", "parent_recommendations"] as const).map((field) => {
              const labels = { summary: "סיכום התוכנית", strengths_and_successes: "חוזקות והצלחות", present_level: "רמה נוכחית", recommendations: "המלצות לצוות", parent_recommendations: "המלצות להורים" };
              return <div className="space-y-2" key={field}><Label htmlFor={`organization-iep-${field}`}>{labels[field]}</Label><Textarea id={`organization-iep-${field}`} value={content[field]} onChange={(event) => updateContent(field, event.target.value)} className="min-h-24" data-testid={`textarea-organization-iep-${field}`} /></div>;
            })}
            <div className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h3 className="font-semibold text-slate-800">מטרות</h3>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-52 space-y-1">
                    <Label htmlFor="organization-iep-goal-owner" className="text-xs">מקצוע אחראי</Label>
                    <select
                      id="organization-iep-goal-owner"
                      value={selectedProfileId}
                      onChange={(event) => setSelectedProfileId(event.target.value)}
                      disabled={!completeProfiles.length || saving}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                      data-testid="select-organization-iep-goal-owner"
                    >
                      {completeProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.profession} · {profile.therapistName}</option>)}
                    </select>
                  </div>
                  <GoalBankDialog
                    onSelect={addApprovedGoal}
                    profession={selectedClinicalProfile?.profession}
                    age={childAge}
                    settingType={settingType}
                    observations={organizationDifficultyEnvironments}
                    organizationObservationMessage={loadingOrganizationObservations
                      ? "טוען רישומי תצפיות של הילד/ה במסגרת..."
                      : organizationObservationMessage}
                    onOpen={loadOrganizationGoalEvidence}
                    overarchingGoals={goalOptions.map((goal) => ({
                      id: goal.id,
                      label: goal.title,
                      status: "פעילה",
                    }))}
                    supportFocuses={[
                      ...Object.values(selectedClinicalProfile?.content.answers ?? {}).flat(),
                      ...Object.values(selectedClinicalProfile?.content.notes ?? {}),
                      selectedClinicalProfile?.content.strengths ?? "",
                      selectedClinicalProfile?.content.adaptations ?? "",
                    ].filter(Boolean)}
                  />
                  <Button type="button" size="sm" variant="outline" onClick={() => setContent((current) => ({ ...current, goals: [...current.goals, emptyGoal()] }))} className="gap-2" data-testid="button-add-organization-iep-goal"><Plus className="h-4 w-4" />הוספת מטרה ידנית</Button>
                </div>
              </div>
              {!sharedProposalRequested && selectedClinicalProfile && organizationId && <Button type="button" size="sm" variant="ghost" onClick={() => setSharedProposalRequested(true)} data-testid="button-check-shared-iep-goals">בדיקת מטרות מהתוכנית האקולוגית</Button>}
              {loadingSharedPlanProposals && <p role="status" className="text-xs text-slate-500" data-testid="organization-iep-shared-goal-proposals-loading">בודק אם קיימות מטרות מאושרות מהתוכנית האקולוגית...</p>}
              {sharedPlanProposalError && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900" data-testid="organization-iep-shared-goal-proposals-error">לא ניתן לטעון הצעות מהתוכנית האקולוגית כרגע. שמירת התל״א האישית לא הושפעה.</p>}
              {sharedProposalRequested && !loadingSharedPlanProposals && !sharedPlanProposalError && sharedPlanProposals.length === 0 && <p role="status" className="text-xs text-slate-500" data-testid="organization-iep-no-shared-goal-proposals">לא נמצאו מטרות סופיות מהתוכנית האקולוגית למקצוע שנבחר.</p>}
              {sharedPlanProposals.length > 0 && <details className="rounded-xl border border-sky-200 bg-sky-50/60 p-3" data-testid="organization-iep-shared-goal-proposals">
                <summary className="cursor-pointer text-sm font-semibold text-slate-800">הצעות מהתוכנית האקולוגית לבדיקה · {sharedPlanProposals.length}</summary>
                <p className="mt-2 text-xs leading-5 text-slate-600">המטרות אינן מועתקות אוטומטית. הוספה מכניסה אותן לעורך בלבד; יש לבדוק ולשמור את התל״א האישית.</p>
                <div className="mt-3 space-y-2">
                  {sharedPlanProposals.map((proposal) => {
                    const alreadyAdded = content.goals.some((goal) => goal.approvedGoalId === proposal.candidateId);
                    const missingApprovedDetails = !proposal.indicators.trim() || proposal.objectives.length === 0;
                    return <div key={proposal.key} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-sky-100 bg-white p-3" data-testid={`organization-iep-shared-goal-proposal-${proposal.key}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-800">{proposal.description}</p>
                        <p className="mt-1 text-xs leading-5 text-slate-500">{[proposal.profession, proposal.planYear, proposal.planPeriod, proposal.environmentLabel].filter(Boolean).join(" · ")}</p>
                        {proposal.indicators && <p className="mt-1 text-xs text-slate-600">מדד: {proposal.indicators}</p>}
                        {proposal.objectives.length > 0 && <p className="mt-1 text-xs text-slate-600">יעדים קצרים: {proposal.objectives.join(" · ")}</p>}
                        {missingApprovedDetails && <p role="status" className="mt-1 text-xs text-amber-800">לא ניתן להוסיף לפני שיש בתוכנית יעד קצר ומדד הצלחה.</p>}
                      </div>
                      <Button type="button" size="sm" variant="outline" disabled={alreadyAdded || saving || missingApprovedDetails} onClick={() => addSharedPlanProposal(proposal)} data-testid={`button-add-shared-goal-proposal-${proposal.key}`}>
                        {alreadyAdded ? "נוספה לעורך" : "הוספה לבדיקה"}
                      </Button>
                    </div>;
                  })}
                </div>
              </details>}
              {content.goals.map((goal, index) => <div key={index} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4" data-testid={`organization-iep-goal-${index}`}><div className="flex items-center justify-between"><p className="text-sm font-semibold">מטרה {index + 1}</p>{content.goals.length > 1 && <Button type="button" variant="ghost" size="icon" onClick={() => setContent((current) => ({ ...current, goals: current.goals.filter((_, goalIndex) => goalIndex !== index) }))} aria-label={`מחיקת מטרה ${index + 1}`}><X className="h-4 w-4" /></Button>}</div><Textarea value={goal.description} onChange={(event) => updateGoal(index, "description", event.target.value)} placeholder="תיאור מטרה תפקודית ומדידה" required className="min-h-20" data-testid={`textarea-organization-iep-goal-description-${index}`} /><div className="grid gap-3 sm:grid-cols-2">{(["category", "indicators", "strategies", "timeline"] as const).map((field) => <Input key={field} value={field === "category" ? displayGoalCategory(goal.category) : goal[field]} onChange={(event) => updateGoal(index, field, event.target.value)} placeholder={{ category: "תחום", indicators: "אמות מידה להערכה", strategies: "דרכי פעולה", timeline: "לוח זמנים" }[field]} data-testid={`input-organization-iep-goal-${field}-${index}`} />)}</div>{(goal.environmentLabel || goal.objectives?.length || goal.accommodations?.length) ? <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-5 text-slate-600">{goal.environmentLabel && <p>סביבה: {goal.environmentLabel}</p>}{goal.objectives?.map((objective, objectiveIndex) => <p key={`${objectiveIndex}-${objective}`}>יעד קצר {objectiveIndex + 1}: {objective}</p>)}{goal.accommodations?.length ? <p>התאמות: {goal.accommodations.join(" · ")}</p> : null}</div> : null}</div>)}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => setEditing(false)} disabled={saving}>ביטול</Button><Button type="button" onClick={() => void save()} disabled={saving || !schoolYear.trim()} className="gap-2" data-testid="button-save-organization-iep">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירת תוכנית</Button></div>
          </div>
        )}
        {showHistory && <div className="space-y-2 border-t border-slate-100 pt-4" data-testid="organization-iep-history"><h3 className="font-semibold text-slate-800">תוכניות קודמות</h3>{ieps.filter((iep) => iep.id !== active?.id).map((iep) => <div key={iep.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 p-3 text-sm"><div><p>{iep.schoolYear} · {iep.period}</p>{iep.sourceProfile && <IepSavedSource source={iep.sourceProfile} testId={`organization-iep-saved-source-${iep.id}`} />}</div><Button type="button" variant="ghost" size="sm" onClick={() => void download(iep)} disabled={downloading === iep.id} data-testid={`button-download-organization-iep-${iep.id}`}>{downloading === iep.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} הורדה</Button></div>)}</div>}
      </CardContent>
    </Card>
  );
}

function IepSavedSource({ source, testId }: { source: OrganizationIepSourceProfile; testId: string }) {
  return (
    <p className="mt-1 text-xs text-slate-600" data-testid={testId}>
      פרופיל מקצועי שנבחר: {source.therapistName} · {source.profession}
    </p>
  );
}

function IepDraftSources({ sources }: { sources: OrganizationIepSourceSummary }) {
  const hasSources = sources.observations.length
    + sources.sessions.length
    + sources.notes.length
    + sources.goals.length
    + sources.suggestedGoals.length
    + Number(Boolean(sources.priorPlan));
  return (
    <section className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4" aria-labelledby="organization-iep-draft-sources-title" data-testid="organization-iep-draft-sources">
      <div>
        <h3 id="organization-iep-draft-sources-title" className="font-semibold text-slate-900">מקורות ששימשו להכנת הטיוטה</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">המקורות הם מתיק הארגון בלבד. הטיוטה עדיין ניתנת לעריכה ולא נשמרה.</p>
      </div>
      {!hasSources && <p className="text-sm text-slate-600">לא נמצאו הערות, תצפיות, מפגשים או מטרות ארגוניות נוספות ששימשו לטיוטה.</p>}
      {sources.professionalProfile && <p className="text-sm text-slate-700" data-testid="organization-iep-source-profile">פרופיל מקצועי שנבחר: {sources.professionalProfile.profession}</p>}
      {sources.observations.length > 0 && <SourceList title="תצפיות" testId="organization-iep-source-observations">
        {sources.observations.map((item, index) => <li key={item.id || index} data-testid={`organization-iep-source-observation-${item.id || index}`}>{[item.date, item.location, item.excerpt].filter(Boolean).join(" · ")}</li>)}
      </SourceList>}
      {sources.sessions.length > 0 && <SourceList title="מפגשים" testId="organization-iep-source-sessions">
        {sources.sessions.map((item, index) => <li key={item.id || index} data-testid={`organization-iep-source-session-${item.id || index}`}>{[item.date, item.type, item.excerpt].filter(Boolean).join(" · ")}</li>)}
      </SourceList>}
      {sources.notes.length > 0 && <SourceList title="הערות צוות" testId="organization-iep-source-notes">
        {sources.notes.map((item, index) => <li key={item.id || index} data-testid={`organization-iep-source-note-${item.id || index}`}>{[item.date, item.excerpt].filter(Boolean).join(" · ")}</li>)}
      </SourceList>}
      {sources.goals.length > 0 && <SourceList title="מטרות שנבחרו מהתיק הארגוני" testId="organization-iep-source-goals">
        {sources.goals.map((item, index) => <li key={item.id || index} data-testid={`organization-iep-source-goal-${item.id || index}`}>{[item.title, item.category].filter(Boolean).join(" · ")}</li>)}
      </SourceList>}
      {sources.suggestedGoals.length > 0 && <SourceList title="מטרות מאושרות ממאגר המטרות" testId="organization-iep-source-suggested-goals">
        {sources.suggestedGoals.map((item, index) => <li key={`${item.title}-${index}`} data-testid={`organization-iep-source-suggested-goal-${index}`}>{[item.title, item.category].filter(Boolean).join(" · ")}</li>)}
      </SourceList>}
      {sources.priorPlan && <p className="text-sm text-slate-700" data-testid="organization-iep-source-prior-plan">תוכנית קודמת: {sources.priorPlan.schoolYear} · {periodLabels[sources.priorPlan.period] || sources.priorPlan.period}</p>}
    </section>
  );
}

function SourceList({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return <div className="space-y-1 text-sm text-slate-700" data-testid={testId}>
    <h4 className="font-medium text-slate-800">{title}</h4>
    <ul className="list-disc space-y-1 pr-5">{children}</ul>
  </div>;
}

function IepReadOnly({ content }: { content?: OrganizationIepContent }) {
  const safe = content || emptyContent();
  const blocks = [
    ["סיכום", safe.summary],
    ["חוזקות והצלחות", safe.strengths_and_successes],
    ["רמה נוכחית", safe.present_level],
    ["המלצות לצוות", safe.recommendations],
    ["המלצות להורים", safe.parent_recommendations],
  ] as const;
  return <div className="space-y-4">{blocks.filter(([, value]) => value).map(([label, value]) => <div key={label}><h3 className="text-sm font-semibold text-slate-800">{label}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{value}</p></div>)}{safe.goals?.length ? <div><h3 className="text-sm font-semibold text-slate-800">מטרות</h3><div className="mt-2 space-y-2">{safe.goals.map((goal, index) => <div key={index} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm"><p className="font-medium text-slate-800">{goal.description}</p><p className="mt-1 text-xs text-slate-500">{[displayGoalCategory(goal.category), goal.environmentLabel ? `סביבה: ${goal.environmentLabel}` : "", goal.indicators, goal.strategies, goal.timeline].filter(Boolean).join(" · ")}</p>{goal.objectives?.length ? <ul className="mt-2 list-disc space-y-1 pr-5 text-xs text-slate-600">{goal.objectives.map((objective, objectiveIndex) => <li key={`${objectiveIndex}-${objective}`}>{objective}</li>)}</ul> : null}{goal.accommodations?.length ? <p className="mt-2 text-xs text-slate-600">התאמות: {goal.accommodations.join(" · ")}</p> : null}</div>)}</div></div> : null}</div>;
}