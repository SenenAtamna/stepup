"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { 
  UserCog, 
  Save, 
  Plus,
  Trash2,
  LayoutList,
  Wand2,
  Lock,
  Loader2,
  Stethoscope
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Child, YearlyGoal, ScheduleItem } from '@/lib/models';
import { StudentDataPrivacyNotice } from '@/components/StudentDataPrivacyNotice';
import GoalBankDialog from './GoalBankDialog';
import GuidedQuestionnaire from './GuidedQuestionnaire';
import ProfileGoalSuggestions from './ProfileGoalSuggestions';
import ClinicalDomainSelectionCard from "@/components/ClinicalDomainSelectionCard";
import ClinicalProfileSummaryFields, {
  type ClinicalProfileSummaryField,
} from "@/components/ClinicalProfileSummaryFields";
import DiagnosisEditor from './DiagnosisEditor';
import {
  getDomainEvidenceQuestions,
  getProfessionFormConfig,
  isDomainRecommendedForDiagnosis,
  resolveVisibleDomainQuestions,
  type FormQuestion,
} from '@/utils/profession-form-config';
import { displayClinicalText } from '@/utils/goal-bank';
import { fetchGoalRecommendations, type GoalRecommendation } from '@/lib/smartContent';
import {
  goalRecommendationGateMessage,
  isGoalRecommendationGateError,
} from "@/lib/goal-recommendation-gate";
import { resolveClinicalAgeFromProfile } from "@workspace/stepup-catalog/clinical-age";
import { GOAL_WORDING_ADVISORY, shouldShowFutureTenseGoalAdvisory } from "@workspace/stepup-catalog/goal-wording";
import type { GoalSelectionDetails } from "@workspace/stepup-catalog";
import { EDUCATIONAL_SETTINGS, isEducationalSettingType } from "@workspace/stepup-catalog/educational-settings";
import { invokeApi } from "@/lib/apiClient";
import {
  NOTES_FORM_KEY_BY_STORAGE,
  STATUS_FORM_KEY_BY_STORAGE,
  getCategoryQuestionNote,
  getCategoryNote,
  getDomainStatusEntries,
  hasDomainClinicalEvidence,
  inferSelectedDomainIds,
  getUnclassifiedHistoricalNotes,
  isPrimaryNotesCategory,
  isQuestionOptionSelected,
  parseStoredStatus,
  serializeStoredStatus,
  setCategoryNote,
  setCategoryQuestionNote,
  setSelectedDomainIdsInNotes,
  trimCategoryNotesForSave,
  toggleQuestionOption,
  type QuestionnaireStatusFormKey,
} from '@/utils/questionnaire-storage';
import {
  detectDiagnosisClusters,
  getDiagnosisRelatedDomainIds,
  parseStructuredDiagnosis,
} from "@/utils/diagnosis";

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  /** Therapist's profession — controls which form fields are shown */
  therapistProfession?: string | null;
}

function currentSchoolYear() {
  const now = new Date();
  const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

const EditChildDialog = ({
  child,
  onSuccess,
  trigger,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  therapistProfession,
}: EditChildDialogProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '', gender: 'זכר', age: '', diagnosis: '', background: '',
    sensory: [] as string[], sensoryNotes: '',
    motorGross: [] as string[], motorGrossNotes: '',
    motorFine: [] as string[], motorFineNotes: '',
    social: [] as string[], socialNotes: '',
    cognitive: [] as string[], cognitiveNotes: '',
    adl: [] as string[], adlNotes: '',
    strengths: '', adaptations: ''
  });
  const [yearlyGoals, setYearlyGoals] = useState<YearlyGoal[]>([]);
  const [editedYearlyGoalIds, setEditedYearlyGoalIds] = useState<Set<string>>(() => new Set());
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [goalRecommendations, setGoalRecommendations] = useState<GoalRecommendation[]>([]);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationAttempted, setRecommendationAttempted] = useState(false);
  const [recommendationsStale, setRecommendationsStale] = useState(false);
  const [recommendationMessage, setRecommendationMessage] = useState<string | null>(null);
  const recommendationRequestIdRef = useRef(0);
  const recommendationAbortControllerRef = useRef<AbortController | null>(null);
  const [educationalSettingType, setEducationalSettingType] = useState("");
  const [settingLoadMessage, setSettingLoadMessage] = useState<string | null>(null);
  const [settingDirty, setSettingDirty] = useState(false);
  const [activeStage, setActiveStage] = useState<0 | 1 | 2 | 3>(0);
  const [ageError, setAgeError] = useState<string | null>(null);
  const [focusDomainId, setFocusDomainId] = useState<string | null>(null);
  const ageInputRef = useRef<HTMLInputElement>(null);
  const focusAgeAfterStageChangeRef = useRef(false);
  const [selectedDomainIds, setSelectedDomainIds] = useState<string[]>([]);
  const [selectedRecommendedGoalIds, setSelectedRecommendedGoalIds] = useState<string[]>([]);
  const [recommendedGoalEdits, setRecommendedGoalEdits] = useState<Record<string, string>>({});

  // Get profession-specific form configuration
  const formConfig = useMemo(() => getProfessionFormConfig(therapistProfession), [therapistProfession]);

  useEffect(() => {
    if (activeStage === 0 && focusAgeAfterStageChangeRef.current) {
      focusAgeAfterStageChangeRef.current = false;
      ageInputRef.current?.focus();
    }
  }, [activeStage]);

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name, gender: child.gender || 'זכר', age: String(resolveClinicalAgeFromProfile({
          age: child.age,
          birth_date: child.birthDate,
        }).age ?? ''), diagnosis: child.diagnosis || '', background: child.background || '',
        sensory: parseStoredStatus(child.sensoryStatus), sensoryNotes: child.sensoryNotes || '',
        motorGross: parseStoredStatus(child.motorGrossStatus), motorGrossNotes: child.motorGrossNotes || '',
        motorFine: parseStoredStatus(child.motorFineStatus), motorFineNotes: child.motorFineNotes || '',
        social: parseStoredStatus(child.socialStatus), socialNotes: child.socialNotes || '',
        cognitive: parseStoredStatus(child.cognitiveStatus), cognitiveNotes: child.cognitiveNotes || '',
        adl: parseStoredStatus(child.adlStatus), adlNotes: child.adlNotes || '',
        strengths: child.strengths || '', adaptations: child.adaptations || '',
      });
      setYearlyGoals(child.yearlyGoals || []);
      setEditedYearlyGoalIds(new Set());
      setActiveStage(0);
      setAgeError(null);
      const validSavedDomainIds = child.selectedDomainIds?.filter((id) =>
        formConfig.domains.some((domain) => domain.id === id),
      ) ?? [];
      setSelectedDomainIds(
        validSavedDomainIds.length > 0
          ? validSavedDomainIds
          : child.selectedDomainIds?.length === 0
            ? []
            : inferSelectedDomainIds(
          formConfig.domains,
          (storageKey) => parseStoredStatus({
            sensory: child.sensoryStatus,
            motor_gross: child.motorGrossStatus,
            motor_fine: child.motorFineStatus,
            social: child.socialStatus,
            cognitive: child.cognitiveStatus,
            adl: child.adlStatus,
          }[storageKey] ?? ""),
          (domain, index) => {
            const notes = {
              sensory: child.sensoryNotes,
              motor_gross: child.motorGrossNotes,
              motor_fine: child.motorFineNotes,
              social: child.socialNotes,
              cognitive: child.cognitiveNotes,
              adl: child.adlNotes,
            }[domain.notesStorageKey] ?? "";
            const primary = isPrimaryNotesCategory(formConfig.domains, index);
            return [
              getCategoryNote(notes, formConfig.professionKey, domain.id, primary),
              ...getDomainEvidenceQuestions(domain).map((question) =>
                getCategoryQuestionNote(notes, formConfig.professionKey, domain.id, primary, question.id),
              ),
            ].join("\n");
          },
        ),
      );
      setSelectedRecommendedGoalIds([]);
      setRecommendedGoalEdits({});
      setSchedule(child.schedule || []);
      setGoalRecommendations([]);
      setRecommendationLoading(false);
      setRecommendationAttempted(false);
      setRecommendationsStale(false);
      setRecommendationMessage(null);
      setEducationalSettingType("");
      setSettingDirty(false);
      setSettingLoadMessage(null);
      if (child.organizationId) return;
      void invokeApi("private-plans/settings", {}, {
        method: "GET",
        query: { childId: child.id },
        cache: "no-store",
      }).then(({ data, error }) => {
        if (!open) return;
        if (error) {
          setSettingLoadMessage("לא ניתן לטעון את המסגרת השנתית כרגע. אפשר להמשיך לערוך את הפרופיל.");
          return;
        }
        const current = data?.settings?.find((setting: any) => setting.school_year === currentSchoolYear());
        setEducationalSettingType(isEducationalSettingType(current?.setting_type) ? current.setting_type : "");
      });
    }
  }, [open, child, formConfig]);

  const invalidateGoalRecommendations = () => {
    if (recommendationAttempted) {
      recommendationRequestIdRef.current += 1;
      recommendationAbortControllerRef.current?.abort();
      recommendationAbortControllerRef.current = null;
      setRecommendationLoading(false);
      setRecommendationsStale(true);
      setSelectedRecommendedGoalIds([]);
    }
  };

  const selectedDomains = formConfig.domains.filter((domain) => selectedDomainIds.includes(domain.id));
  const selectedDiagnosisStatus = parseStructuredDiagnosis(formData.diagnosis).status;
  const isGroupAQuestionnaire = [
    "occupational_therapist",
    "speech_language_pathologist",
    "physical_therapist",
  ].includes(formConfig.professionKey);
  const questionnaireAgeYears = resolveClinicalAgeFromProfile({
    age: formData.age,
    birth_date: child.birthDate,
  }).age;
  const ageInputMessage = ageError || (questionnaireAgeYears === null
    ? "חסר גיל תקין. הזינו גיל בין 0 ל־120 כדי להמשיך."
    : null);
  const diagnosisClusters = isGroupAQuestionnaire
    ? detectDiagnosisClusters(
        formData.diagnosis,
        selectedDiagnosisStatus,
        formConfig.professionKey,
      )
    : [];
  const isProfileQuestionAnswered = (question: FormQuestion) => {
    const statusKey = STATUS_FORM_KEY_BY_STORAGE[question.storageKey];
    return question.options.some((option) =>
      isQuestionOptionSelected(formData[statusKey], question, option),
    );
  };
  const getProfileQuestionNote = (
    domain: (typeof formConfig.domains)[number],
    question: FormQuestion,
  ) => {
    const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
    const domainIndex = formConfig.domains.findIndex((item) => item.id === domain.id);
    return getCategoryQuestionNote(
      formData[notesKey],
      formConfig.professionKey,
      domain.id,
      isPrimaryNotesCategory(formConfig.domains, domainIndex),
      question.id,
    );
  };
  const resolveDomainQuestionPreview = (domain: (typeof formConfig.domains)[number]) =>
    resolveVisibleDomainQuestions(domain, {
      ageYears: questionnaireAgeYears,
      diagnosis: formData.diagnosis,
      diagnosisStatus: selectedDiagnosisStatus,
      profession: formConfig.professionKey,
      isQuestionAnswered: isProfileQuestionAnswered,
      hasSavedQuestionNote: (question) => Boolean(getProfileQuestionNote(domain, question).trim()),
    });
  const isSelectedDomainComplete = (domain: (typeof formConfig.domains)[number]) => {
    const index = formConfig.domains.findIndex((item) => item.id === domain.id);
    const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
    const primary = isPrimaryNotesCategory(formConfig.domains, index);
    const notes = formData[notesKey];
    const evidence = [
      getCategoryNote(notes, formConfig.professionKey, domain.id, primary),
      ...getDomainEvidenceQuestions(domain).map((question) =>
        getCategoryQuestionNote(notes, formConfig.professionKey, domain.id, primary, question.id),
      ),
    ].join("\n");
    return hasDomainClinicalEvidence(
      domain,
      getDomainStatusEntries(domain, formConfig.domains, (storageKey) =>
        formData[STATUS_FORM_KEY_BY_STORAGE[storageKey]],
      ),
      evidence,
      primary,
    );
  };
  const allSelectedDomainsComplete = selectedDomains.length > 0
    && selectedDomains.every(isSelectedDomainComplete);
  const suggestedDomainIds = isGroupAQuestionnaire
    ? formConfig.domains
        .filter((domain) =>
          isDomainRecommendedForDiagnosis(domain, diagnosisClusters, questionnaireAgeYears),
        )
        .map((domain) => domain.id)
    : getDiagnosisRelatedDomainIds(
        formData.diagnosis,
        selectedDiagnosisStatus,
        formConfig.domains,
      );

  const toggleSelectedDomain = (domainId: string) => {
    invalidateGoalRecommendations();
    setSelectedDomainIds((current) =>
      current.includes(domainId)
        ? current.filter((id) => id !== domainId)
        : [...current, domainId],
    );
  };

  const toggleRecommendedGoal = (goal: GoalRecommendation) => {
    const currentlySelected = selectedRecommendedGoalIds.includes(goal.id);
    const yearlyGoalId = `recommended-${goal.id}`;
    if (currentlySelected) {
      setSelectedRecommendedGoalIds((current) => current.filter((id) => id !== goal.id));
      setYearlyGoals((current) => current.filter((item) => item.id !== yearlyGoalId));
      return;
    }
    const description = recommendedGoalEdits[goal.id] ?? goal.description;
    setSelectedRecommendedGoalIds((current) => [...current, goal.id]);
    setYearlyGoals((current) => [
      ...current.filter((item) => item.id !== yearlyGoalId),
      {
        id: yearlyGoalId,
        description,
        status: "not_started",
        category: goal.category || "כללי",
        ...(description === goal.description && goal.suggestedObjectives?.length
          ? { objectives: [...goal.suggestedObjectives] }
          : {}),
      },
    ]);
  };

  const updateRecommendedGoal = (goal: GoalRecommendation, description: string) => {
    setRecommendedGoalEdits((current) => ({ ...current, [goal.id]: description }));
    if (selectedRecommendedGoalIds.includes(goal.id)) {
      setYearlyGoals((current) => current.map((item) =>
        item.id === `recommended-${goal.id}` ? {
          ...item,
          description,
          ...(description === goal.description && goal.suggestedObjectives?.length
            ? { objectives: [...goal.suggestedObjectives] }
            : { objectives: undefined }),
        } : item,
      ));
    }
  };

  const selectAllRecommendations = () => {
    setSelectedRecommendedGoalIds(goalRecommendations.map((goal) => goal.id));
    setYearlyGoals((current) => [
      ...current.filter((item) => !item.id.startsWith("recommended-")),
      ...goalRecommendations.map((goal) => ({
        id: `recommended-${goal.id}`,
        description: recommendedGoalEdits[goal.id] ?? goal.description,
        status: "not_started" as const,
        category: goal.category || "כללי",
        ...((recommendedGoalEdits[goal.id] ?? goal.description) === goal.description
          && goal.suggestedObjectives?.length
          ? { objectives: [...goal.suggestedObjectives] }
          : {}),
      })),
    ]);
  };

  const clearRecommendationSelection = () => {
    setSelectedRecommendedGoalIds([]);
    setYearlyGoals((current) => current.filter((item) => !item.id.startsWith("recommended-")));
  };

  const toggleOption = (
    field: QuestionnaireStatusFormKey,
    question: FormQuestion,
    option: string,
  ) => {
    invalidateGoalRecommendations();
    setFormData((current) => ({
      ...current,
      [field]: toggleQuestionOption(current[field], question, option),
    }));
  };

  const addGoal = (description: string = '') => {
    setYearlyGoals((current) => [...current, { id: crypto.randomUUID(), description, status: 'not_started', category: 'כללי' }]);
  };

  const addApprovedGoal = (selection: GoalSelectionDetails) => {
    const candidate = selection.candidate;
    setYearlyGoals((current) => current.some((goal) =>
      goal.approvedGoalId === candidate.id || goal.description.trim() === candidate.goal.trim(),
    ) ? current : [...current, {
      id: crypto.randomUUID(),
      description: candidate.goal,
      status: 'not_started',
      category: candidate.domain,
      profession: selection.profession,
      approvedGoalId: candidate.id,
      environmentId: selection.environmentId,
      environmentLabel: selection.environmentLabel,
      overarchingGoalId: selection.overarchingGoalId || undefined,
      objectives: selection.objectives,
      successIndicator: selection.successIndicator,
      strategies: selection.strategies,
      accommodations: selection.accommodations,
      timeline: selection.timeline,
    }]);
  };

  const updateGoal = (id: string, text: string) => {
    setYearlyGoals(yearlyGoals.map(g => g.id === id ? { ...g, description: text } : g));
  };

  const removeGoal = (id: string) => {
    setYearlyGoals(yearlyGoals.filter(g => g.id !== id));
  };

  const persistProfile = async () => {
    const age = resolveClinicalAgeFromProfile({
      age: formData.age,
      birth_date: child.birthDate,
    }).age;
    if (age === null) {
      const message = "חסר גיל תקין. הזינו גיל בין 0 ל־120 כדי לשמור את הפרופיל.";
      setAgeError(message);
      focusAgeAfterStageChangeRef.current = true;
      setActiveStage(0);
      showError(message);
      return false;
    }
    setLoading(true);
    try {
      const persistedSensoryNotes = trimCategoryNotesForSave(
        setSelectedDomainIdsInNotes(formData.sensoryNotes, selectedDomainIds),
      );
      const { error } = await supabase
        .from('children')
        .update({ 
          age,
          diagnosis: formData.diagnosis, background: formData.background,
           sensory_status: serializeStoredStatus(formData.sensory), sensory_notes: persistedSensoryNotes,
          motor_gross_status: serializeStoredStatus(formData.motorGross), motor_gross_notes: trimCategoryNotesForSave(formData.motorGrossNotes),
          motor_fine_status: serializeStoredStatus(formData.motorFine), motor_fine_notes: trimCategoryNotesForSave(formData.motorFineNotes),
          social_status: serializeStoredStatus(formData.social), social_notes: trimCategoryNotesForSave(formData.socialNotes),
          cognitive_status: serializeStoredStatus(formData.cognitive), cognitive_notes: trimCategoryNotesForSave(formData.cognitiveNotes),
          adl_status: serializeStoredStatus(formData.adl), adl_notes: trimCategoryNotesForSave(formData.adlNotes),
          strengths: formData.strengths, adaptations: formData.adaptations,
          yearly_goals: yearlyGoals, schedule: schedule,
        })
        .eq('id', child.id);

      if (error) {
        showError("שגיאה בעדכון הפרופיל");
        return false;
      }
      if (!child.organizationId && settingDirty) {
        const { error: settingError } = await invokeApi("private-plans/settings", {
          childId: child.id,
          schoolYear: currentSchoolYear(),
          settingType: isEducationalSettingType(educationalSettingType) ? educationalSettingType : null,
        }, { method: "PUT" });
        if (settingError) {
          showError(`הפרופיל נשמר, אך המסגרת לשנה לא נשמרה: ${settingError.message}`);
        }
      }
      return true;
    } catch {
      showError("לא הצלחנו לשמור את הטיוטה. בדקו את החיבור ונסו שוב.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await persistProfile())) return;
    showSuccess("הפרופיל עודכן בהצלחה!");
    setOpen(false);
    onSuccess();
  };

  const prepareGoalStep = async () => {
    if (resolveClinicalAgeFromProfile({
      age: formData.age,
      birth_date: child.birthDate,
    }).age === null) {
      const message = "חסר גיל תקין. הזינו גיל בין 0 ל־120 כדי לקבל המלצות.";
      setAgeError(message);
      focusAgeAfterStageChangeRef.current = true;
      setActiveStage(0);
      showError(message);
      return;
    }
    if (!allSelectedDomainsComplete) {
      showError(selectedDomains.length
        ? "יש להשלים בכל תחום שנבחר לפחות מענה אחד או הערה."
        : "יש לבחור לפחות תחום תפקודי אחד.");
      setActiveStage(selectedDomains.length ? 2 : 1);
      return;
    }
    if (!(await persistProfile())) return;
    showSuccess("הפרופיל נשמר. כעת אפשר לבחור מטרות.");
    setRecommendationAttempted(true);
    setRecommendationsStale(false);
    setGoalRecommendations([]);
    setSelectedRecommendedGoalIds([]);
    setRecommendedGoalEdits({});
    setRecommendationMessage(null);
    setRecommendationLoading(true);
    const requestId = ++recommendationRequestIdRef.current;
    const controller = new AbortController();
    recommendationAbortControllerRef.current?.abort();
    recommendationAbortControllerRef.current = controller;
    try {
      const result = await fetchGoalRecommendations({
        childId: child.id,
        profession: therapistProfession,
        signal: controller.signal,
      });
      if (
        recommendationRequestIdRef.current !== requestId
        || controller.signal.aborted
      ) return;
      setGoalRecommendations(result.recommendations.slice(0, 6));
      setRecommendationMessage(result.message || null);
      setActiveStage(3);
      showSuccess("הפרופיל נשלח לניתוח AI. כעת אפשר לבדוק את הצעות המטרות.");
    } catch (error) {
      if (
        recommendationRequestIdRef.current !== requestId
        || controller.signal.aborted
      ) return;
      if (isGoalRecommendationGateError(error)) {
        const message = goalRecommendationGateMessage(
          error,
          Object.fromEntries(formConfig.domains.map((domain) => [
            domain.id,
            displayClinicalText(domain.label || domain.id),
          ])),
        );
        setRecommendationMessage(message);
        if (error.missingAge) {
          setAgeError(message);
          focusAgeAfterStageChangeRef.current = true;
          setActiveStage(0);
        } else if (error.requiresDomainSelection) {
          setActiveStage(1);
        } else {
          const firstMissingDomainId = error.missingDomainIds.find((id) =>
            formConfig.domains.some((domain) => domain.id === id),
          );
          setFocusDomainId(firstMissingDomainId ?? null);
          setActiveStage(2);
        }
        return;
      }
      setRecommendationMessage(
        error instanceof Error
          ? error.message
          : "לא ניתן להציע מטרות כרגע. אפשר לבחור מטרות ידנית.",
      );
    } finally {
      if (recommendationRequestIdRef.current === requestId) {
        setRecommendationLoading(false);
        recommendationAbortControllerRef.current = null;
      }
    }
  };

  const goNextStage = () => {
    if (activeStage === 0) {
      if (resolveClinicalAgeFromProfile({
        age: formData.age,
        birth_date: child.birthDate,
      }).age === null) {
        const message = "חסר גיל תקין. הזינו גיל בין 0 ל־120 כדי להמשיך.";
        setAgeError(message);
        showError(message);
        ageInputRef.current?.focus();
        return;
      }
      setAgeError(null);
      setActiveStage(1);
      return;
    }
    if (activeStage === 1) {
      if (!selectedDomains.length) {
        showError("יש לבחור לפחות תחום תפקודי אחד.");
        return;
      }
      setActiveStage(2);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          {trigger || <Button variant="outline" size="sm" className="gap-2 rounded-xl border-primary/20 text-primary hover:bg-primary/5 text-xs md:text-sm"><UserCog className="w-4 h-4" />מילוי פרופיל ילד</Button>}
        </DialogTrigger>
      )}
      <DialogContent className="grid-cols-1 min-w-0 w-[95vw] max-w-[95vw] sm:max-w-[950px] max-h-[90dvh] overflow-x-hidden overflow-y-auto p-0" dir="rtl">
        <div className="w-full min-w-0 space-y-6 p-3 md:space-y-8 md:p-8">
          <DialogHeader>
            <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center">
              <DialogTitle className="min-w-0 flex-1 break-words pe-12 text-xl md:text-2xl font-bold text-right flex items-start gap-2"><Wand2 className="text-primary w-5 h-5 md:w-6 md:h-6 shrink-0" /><span className="min-w-0 break-words">בניית פרופיל חכם להפקת תל"א</span></DialogTitle>
              {therapistProfession && (
                <Badge variant="secondary" className="max-w-full flex items-center gap-1.5 break-words text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary border-primary/20 whitespace-normal">
                  <Stethoscope className="w-3 h-3" />
                  {therapistProfession}
                </Badge>
              )}
            </div>
            <DialogDescription className="text-slate-500 text-right text-xs md:text-sm">מילוי מדויק יאפשר למערכת לבנות תוכנית טיפול מקצועית.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="guided-profile-form w-full min-w-0 space-y-6 md:space-y-8">
            <StudentDataPrivacyNotice />
            {activeStage === 0 && (
              <>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 md:gap-4">
               <div className="space-y-2 md:col-span-2">
                 <Label htmlFor="edit-child-name" className="flex items-center gap-1 text-xs md:text-sm">
                   שם המטופל
                   <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                 </Label>
                 <Input
                   id="edit-child-name"
                   value={formData.name}
                   readOnly
                   aria-readonly="true"
                   required
                   className="h-10 md:h-11 cursor-not-allowed rounded-xl bg-slate-100 text-sm text-slate-500"
                 />
                 <p className="text-xs text-slate-500">שם המטופל אינו ניתן לשינוי במסך זה.</p>
               </div>
               <div className="space-y-2">
                 <Label htmlFor="edit-child-gender" className="flex items-center gap-1 text-xs md:text-sm">
                   מגדר
                   <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                 </Label>
                 <Select value={formData.gender} disabled>
                   <SelectTrigger id="edit-child-gender" aria-disabled="true" className="h-10 md:h-11 cursor-not-allowed bg-slate-100 text-right flex-row-reverse text-sm text-slate-500">
                     <SelectValue />
                   </SelectTrigger>
                   <SelectContent dir="rtl">
                     <SelectItem value="זכר">זכר</SelectItem>
                     <SelectItem value="נקבה">נקבה</SelectItem>
                   </SelectContent>
                 </Select>
               </div>
               <div className="space-y-2">
                 <Label htmlFor="edit-child-age" className="text-xs md:text-sm">גיל</Label>
                 <Input
                   id="edit-child-age"
                   data-testid="edit-child-age"
                   type="number"
                   min="0"
                   max="120"
                   step="0.01"
                   ref={ageInputRef}
                   value={formData.age}
                   aria-invalid={Boolean(ageInputMessage)}
                   aria-describedby={ageInputMessage ? "edit-child-age-error" : undefined}
                   required
                   onChange={(event) => {
                     invalidateGoalRecommendations();
                     setAgeError(null);
                     setFormData((current) => ({ ...current, age: event.target.value }));
                   }}
                   className="h-10 rounded-xl text-sm md:h-11"
                 />
                 {ageInputMessage && (
                   <p id="edit-child-age-error" role={ageError ? "alert" : "status"} className="text-sm text-red-700" data-testid="edit-child-age-error">
                     {ageInputMessage}
                   </p>
                 )}
               </div>
            </div>

           <p className="text-xs text-slate-500">
             מטופלים ארגוניים מנוהלים בנפרד מתוך מרחב הארגון.
           </p>
              {!child.organizationId && <div className="space-y-2">
                <Label htmlFor="edit-child-educational-setting" className="text-xs md:text-sm">
                  מסגרת חינוכית לשנת הלימודים {currentSchoolYear()}
                </Label>
                <Select
                  value={educationalSettingType || "unspecified"}
                  onValueChange={(value) => {
                    setEducationalSettingType(value === "unspecified" ? "" : value);
                    setSettingDirty(true);
                  }}
                  disabled={loading || recommendationLoading}
                >
                  <SelectTrigger id="edit-child-educational-setting" className="h-10 md:h-11 text-right flex-row-reverse text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    <SelectItem value="unspecified">אחר / לא צוין</SelectItem>
                    {EDUCATIONAL_SETTINGS.map((setting) => (
                      <SelectItem key={setting.id} value={setting.id}>{setting.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {settingLoadMessage && <p role="status" className="text-xs text-amber-700">{settingLoadMessage}</p>}
                <p className="text-xs text-slate-500">מסגרת לא מוגדרת לא תפעיל תוכנית. לשנים אחרות אפשר להגדיר מסגרת באזור התוכניות המשותפות.</p>
              </div>}
            
             <DiagnosisEditor
               idPrefix="edit-child"
               value={formData.diagnosis}
               persistStatusInValue
               onChange={(diagnosis) => {
                 invalidateGoalRecommendations();
                 setFormData((current) => ({ ...current, diagnosis }));
               }}
             />
             <div className="space-y-2">
               <Label htmlFor="edit-child-background" className="text-xs md:text-sm">סיבת הפניה והקשר כללי</Label>
               <Textarea
                 id="edit-child-background"
                 value={formData.background}
                 onChange={(event) => {
                   invalidateGoalRecommendations();
                   setFormData((current) => ({ ...current, background: event.target.value }));
                 }}
                 className="min-h-24 rounded-xl bg-slate-50 text-sm"
               />
             </div>
             <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4 md:pt-6">
              <div className="space-y-2">
                <Label htmlFor="edit-child-strengths" className="text-xs md:text-sm">חוזקות, תחומי עניין ומה שעובד היטב</Label>
                <Textarea id="edit-child-strengths" value={formData.strengths} onChange={(e) => { invalidateGoalRecommendations(); setFormData({ ...formData, strengths: e.target.value }); }} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" placeholder="באילו פעילויות הילד/ה משתתף/ת בהצלחה? מה מעורר בו/בה יוזמה? מה עוזר לו/לה להצליח?" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-child-adaptations" className="text-xs md:text-sm">התאמות סביבתיות</Label>
                <Textarea id="edit-child-adaptations" value={formData.adaptations} onChange={(e) => { invalidateGoalRecommendations(); setFormData({ ...formData, adaptations: e.target.value }); }} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" />
              </div>
            </div>
              </>
            )}

            {activeStage === 1 && (
              <section className="space-y-4" data-testid="edit-child-domain-selection">
                <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-sm leading-6 text-sky-950">
                  בחרו תחום אחד או יותר למילוי. לא נבחר תחום אוטומטית; אפשר לפתוח כל כרטיס כדי לראות את תתי־הנושאים.
                </div>
                <p className="text-xs text-slate-600" aria-live="polite">
                  נבחרו {selectedDomainIds.length} מתוך {formConfig.domains.length} תחומים
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {formConfig.domains.map((domain) => (
                    <ClinicalDomainSelectionCard
                      key={domain.id}
                      domain={domain}
                      checked={selectedDomainIds.includes(domain.id)}
                      suggested={suggestedDomainIds.includes(domain.id)}
                      previewQuestions={resolveDomainQuestionPreview(domain).questions}
                      hiddenDiagnosisQuestionsCount={
                        resolveDomainQuestionPreview(domain).hiddenDiagnosisQuestionsCount
                      }
                      onToggle={() => toggleSelectedDomain(domain.id)}
                      testId={`edit-child-domain-toggle-${domain.id}`}
                      />
                  ))}
                </div>
              </section>
            )}

            {activeStage === 2 && (
              <div className="space-y-4" data-testid="edit-child-questionnaire-step">
              {selectedDomains.length ? <GuidedQuestionnaire
              key={`${formConfig.professionKey}:${selectedDomainIds.join("|")}`}
              domains={selectedDomains}
              professionLabel={formConfig.professionLabel}
              ageYears={questionnaireAgeYears}
              diagnosis={formData.diagnosis}
              diagnosisStatus={selectedDiagnosisStatus}
              profession={formConfig.professionKey}
              focusDomainId={focusDomainId}
              onFocusDomainHandled={() => setFocusDomainId(null)}
              isOptionSelected={(question, option) => {
                const statusKey = STATUS_FORM_KEY_BY_STORAGE[question.storageKey];
                return isQuestionOptionSelected(formData[statusKey], question, option);
              }}
              isQuestionAnswered={isProfileQuestionAnswered}
              isDomainComplete={(domain) => isSelectedDomainComplete(domain)}
              onToggleOption={(question, option) => {
                const statusKey = STATUS_FORM_KEY_BY_STORAGE[question.storageKey];
                toggleOption(statusKey, question, option);
              }}
              getNote={(domain, index) => {
                const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
                return getCategoryNote(
                  formData[notesKey],
                  formConfig.professionKey,
                  domain.id,
                  isPrimaryNotesCategory(formConfig.domains, index),
                );
              }}
              getQuestionNote={(domain, question) => {
                return getProfileQuestionNote(domain, question);
              }}
              onQuestionNoteChange={(domain, question, value) => {
                invalidateGoalRecommendations();
                const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
                const domainIndex = formConfig.domains.findIndex((item) => item.id === domain.id);
                setFormData((current) => ({
                  ...current,
                  [notesKey]: setCategoryQuestionNote(
                    current[notesKey],
                    formConfig.professionKey,
                    domain.id,
                    isPrimaryNotesCategory(formConfig.domains, domainIndex),
                    question.id,
                    displayClinicalText(question.text),
                    value,
                  ),
                }));
              }}
              onNoteChange={(domain, index, value) => {
                  invalidateGoalRecommendations();
                const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
                const primaryNotesCategory = isPrimaryNotesCategory(formConfig.domains, index);
                setFormData((current) => ({
                  ...current,
                  [notesKey]: setCategoryNote(
                    current[notesKey],
                    formConfig.professionKey,
                    domain.id,
                    value,
                    primaryNotesCategory,
                  ),
                }));
              }}
              renderDomainNotice={(domain, index) => {
                const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
                const historicalNotes = isPrimaryNotesCategory(formConfig.domains, index)
                  ? getUnclassifiedHistoricalNotes(formData[notesKey])
                  : [];
                if (!historicalNotes.length) return null;
                return (
                  <div
                    className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"
                    data-testid={`historical-notes-${domain.notesStorageKey}`}
                  >
                    <p className="mb-1 font-bold">הערות קודמות ללא שיוך מקצועי</p>
                    <p className="mb-2 text-amber-800">
                      ההערות נשמרו בפורמט ישן. הן מוצגות לעיון, אך לא משויכות אוטומטית לשאלון הזה.
                    </p>
                    {historicalNotes.map((historical) => (
                      <p key={historical.categoryId} className="whitespace-pre-wrap">
                        {historical.note}
                      </p>
                    ))}
                  </div>
                );
              }}
              onBeforeNavigate={persistProfile}
              onAutoSave={persistProfile}
              navigationDisabled={loading || recommendationLoading}
            /> : <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">בחרו לפחות תחום אחד כדי להמשיך.</p>}
              {!allSelectedDomainsComplete && selectedDomains.length > 0 && (
                <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
                  עדיין חסר מענה או הערה ב: {selectedDomains.filter((domain) => !isSelectedDomainComplete(domain)).map((domain) => displayClinicalText(domain.label || domain.id)).join(", ")}. הערות מסכמות כלליות אינן מחליפות מענה או הערה בתוך התחום.
                  <div className="mt-1 flex flex-wrap gap-2">
                    {selectedDomains
                      .filter((domain) => !isSelectedDomainComplete(domain))
                      .map((domain) => (
                        <Button
                          key={domain.id}
                          type="button"
                          variant="link"
                          className="h-auto min-h-11 px-1 py-0 text-amber-950 underline"
                          onClick={() => setFocusDomainId(domain.id)}
                        >
                          מעבר לתחום {displayClinicalText(domain.label || domain.id)}
                        </Button>
                      ))}
                  </div>
                </div>
              )}
              <ClinicalProfileSummaryFields
                idPrefix="edit-child"
                title="הערות מסכמות לפני שליחה לניתוח"
                values={{
                  background: formData.background,
                  strengths: formData.strengths,
                  adaptations: formData.adaptations,
                }}
                onChange={(field: ClinicalProfileSummaryField, value) => {
                  invalidateGoalRecommendations();
                  setFormData((current) => ({ ...current, [field]: value }));
                }}
                disabled={loading || recommendationLoading}
              />
              {recommendationMessage && !recommendationLoading && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="edit-child-recommendation-status">
                  {recommendationMessage}
                </p>
              )}
              {recommendationLoading && (
                <p role="status" className="flex items-center gap-2 rounded-xl border border-violet-100 bg-violet-50 p-3 text-sm text-violet-900">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  הפרופיל נשמר ונשלח לניתוח AI. מסך המטרות ייפתח לאחר קבלת התשובה.
                </p>
              )}
              </div>
            )}

            {activeStage === 3 && (
              <>
            {(recommendationAttempted || recommendationLoading) && (
              <ProfileGoalSuggestions
                suggestions={recommendationsStale ? [] : goalRecommendations}
                loading={recommendationLoading}
                message={recommendationsStale
                  ? "הפרופיל השתנה מאז יצירת ההצעות. שמרו שוב כדי לקבל הצעות מעודכנות."
                  : recommendationMessage}
                selectedIds={selectedRecommendedGoalIds}
                editedDescriptions={recommendedGoalEdits}
                onToggle={recommendationsStale || recommendationLoading ? undefined : toggleRecommendedGoal}
                onEdit={recommendationsStale || recommendationLoading ? undefined : updateRecommendedGoal}
                onSelectAll={recommendationsStale || recommendationLoading ? undefined : selectAllRecommendations}
                onClearSelection={recommendationsStale || recommendationLoading ? undefined : clearRecommendationSelection}
                testId="private-profile-goal-suggestions"
              />
            )}

            <div className="space-y-3 md:space-y-4 border-t pt-4 md:pt-6">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base"><LayoutList className="w-4 h-4 md:w-5 md:h-5 text-primary" />מטרות שנתיות (תל"א)</h3>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                  <GoalBankDialog
                    onSelect={addApprovedGoal}
                    profession={therapistProfession}
                    age={child.age}
                    childId={child.id}
                    supportFocuses={[
                      ...formData.sensory,
                      ...formData.motorGross,
                      ...formData.motorFine,
                      ...formData.social,
                      ...formData.cognitive,
                      ...formData.adl,
                      formData.sensoryNotes,
                      formData.motorGrossNotes,
                      formData.motorFineNotes,
                      formData.socialNotes,
                      formData.cognitiveNotes,
                      formData.adlNotes,
                      formData.strengths,
                      formData.adaptations,
                    ].filter(Boolean)}
                  />
                  <Button type="button" variant="ghost" size="sm" onClick={() => addGoal()} className="text-primary gap-1 text-xs md:text-sm"><Plus className="w-4 h-4" />הוסף מטרה</Button>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                מטרת־על היא כיוון כללי בשם פעולה, כגון: קידום השתתפות ותקשורת במפגש; פעולה נצפית בעתיד מתאימה ליעד.
              </p>
              <div className="space-y-3">
                {yearlyGoals.map((goal) => (
                  <div key={goal.id} className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input
                        placeholder="כיוון כללי בשם פעולה, כגון: קידום השתתפות ותקשורת במפגש."
                        value={goal.description}
                        onChange={(e) => {
                          setEditedYearlyGoalIds((current) => new Set(current).add(goal.id));
                          updateGoal(goal.id, e.target.value);
                        }}
                        className="bg-white border-none h-10 text-xs md:text-sm"
                      />
                      {editedYearlyGoalIds.has(goal.id)
                        && shouldShowFutureTenseGoalAdvisory(goal.description)
                        && <p role="status" aria-live="polite" data-testid="goal-wording-advisory" className="text-[10px] leading-relaxed text-slate-600">{GOAL_WORDING_ADVISORY}</p>}
                      {(goal.successIndicator || goal.objectives?.length || goal.environmentId) && (
                        <div className="space-y-1 text-xs leading-5 text-slate-600">
                          {goal.environmentLabel && <p>סביבה: {goal.environmentLabel}</p>}
                          {goal.objectives?.map((objective) => <p key={objective}>יעד: {objective}</p>)}
                          {goal.successIndicator && <p>מדד הצלחה: {goal.successIndicator}</p>}
                          {goal.timeline && <p>לוח זמנים: {goal.timeline}</p>}
                        </div>
                      )}
                    </div>
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeGoal(goal.id)} className="text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></Button>
                  </div>
                ))}
              </div>
            </div>
              </>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-4 md:pt-6 sticky bottom-0 bg-white pb-2">
              {activeStage === 0 && (
                <>
                  <Button type="button" onClick={goNextStage} className="flex-1 h-11 rounded-2xl" data-testid="edit-child-next-domains">בחירת תחומים</Button>
                  <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-11 rounded-2xl">ביטול</Button>
                </>
              )}
              {activeStage === 1 && (
                <>
                  <Button type="button" variant="outline" onClick={() => setActiveStage(0)} className="h-11 rounded-2xl">חזרה לפרטים</Button>
                  <Button type="button" onClick={goNextStage} disabled={!selectedDomains.length} className="flex-1 h-11 rounded-2xl" data-testid="edit-child-next-questionnaire">מילוי התחומים שנבחרו</Button>
                </>
              )}
              {activeStage === 2 && (
                <>
                  <Button type="button" variant="outline" onClick={() => setActiveStage(1)} className="h-11 rounded-2xl">שינוי בחירת התחומים</Button>
                  <Button type="button" onClick={() => void prepareGoalStep()} disabled={loading || recommendationLoading || !allSelectedDomainsComplete} className="flex-1 h-11 rounded-2xl" data-testid="edit-child-save-profile-goals">
                    {loading ? "שומר/ת את הפרופיל..." : recommendationLoading ? "שולח/ת לניתוח AI..." : recommendationAttempted ? "שמירת העדכון ושליחה מחדש ל-AI" : "שמירת הפרופיל ושליחה ל-AI"}
                  </Button>
                </>
              )}
              {activeStage === 3 && (
                <>
                  <Button type="submit" className="flex-1 h-11 md:h-12 text-base shadow-lg shadow-primary/20 rounded-2xl" disabled={loading || recommendationLoading}>
                    <Save className="w-4 h-4 ml-2" />{loading ? "שומר..." : "שמירת מטרות וסיום"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setActiveStage(2)} disabled={loading || recommendationLoading} className="h-11 rounded-2xl">חזרה לפרופיל</Button>
                  <Button type="button" variant="ghost" onClick={() => setOpen(false)} className="h-11 rounded-2xl">ביטול</Button>
                </>
              )}
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EditChildDialog;
