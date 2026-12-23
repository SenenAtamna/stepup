"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Activity,
  Target,
  Wand2,
  Save,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  MessageSquare,
  ListChecks,
  Settings2,
  ChevronDown,
  Sparkles,
  Pencil,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  startBackgroundGeneration,
  resumePendingJob,
  getPendingJob,
  fetchGoalRecommendations,
  type GenerationStage,
  type GoalRecommendation,
} from '@/lib/smartContent';
import GenerationProgress from '@/components/GenerationProgress';
import { ClinicalWorkDisclaimer } from '@/components/ClinicalWorkDisclaimer';
import { StudentDataPrivacyNotice } from '@/components/StudentDataPrivacyNotice';
import { showSuccess, showError } from '@/utils/toast';
import { Child } from '@/lib/models';
import { getProfessionFormConfig, type FormQuestion } from '@/utils/profession-form-config';
import {
  userFacingGenerationMessage,
  isReplaceIepCode,
  REPLACE_IEP_MESSAGE,
  BACKGROUND_GENERATION_MESSAGE,
} from '@/lib/generation-alerts';
import {
  NOTES_FORM_KEY_BY_STORAGE,
  STATUS_FORM_KEY_BY_STORAGE,
  getCategoryNote,
  getUnclassifiedHistoricalNotes,
  isPrimaryNotesCategory,
  isQuestionOptionSelected,
  parseStoredStatus,
  serializeStoredStatus,
  setCategoryNote,
  trimCategoryNotesForSave,
  toggleQuestionOption,
  type QuestionnaireStatusFormKey,
} from '@/utils/questionnaire-storage';
import {
  displayClinicalText,
  displayDomainLabel,
  displayGoalCategory,
  displayGoalText,
  fetchGoalBankFromDB,
} from '@/utils/goal-bank';
import { getCurrentSchoolYear } from '@/lib/utils';
import { loadGenPrefs, saveGenPrefs } from '@/utils/gen-prefs';
import { IEP_PERIOD_LABELS, IEP_PERIOD_ORDER, inferIepPeriod, type IepPeriod } from '@/utils/iep-period';
import { useAuth } from '@/components/AuthProvider';
import {
  clearIepWizardDraft,
  iepWizardDraftKey,
  loadIepWizardDraft,
  saveIepWizardDraft,
  type CategoryNotesMap,
  type IepWizardDraftPayload,
  type IepWizardDraftScope,
} from '@/utils/iep-wizard-draft';

type WizardStep = 'profile' | 'goals' | 'generate' | 'review';

type WizardFormData = {
  diagnosis: string;
  background: string;
  sensory: string[];
  sensoryNotes: string;
  motorGross: string[];
  motorGrossNotes: string;
  motorFine: string[];
  motorFineNotes: string;
  social: string[];
  socialNotes: string;
  cognitive: string[];
  cognitiveNotes: string;
  adl: string[];
  adlNotes: string;
  strengths: string;
  adaptations: string;
};

const getInitialFormData = (child: Child): WizardFormData => ({
  diagnosis: child.diagnosis || '',
  background: child.background || '',
  sensory: parseStoredStatus(child.sensoryStatus),
  sensoryNotes: child.sensoryNotes || '',
  motorGross: parseStoredStatus(child.motorGrossStatus),
  motorGrossNotes: child.motorGrossNotes || '',
  motorFine: parseStoredStatus(child.motorFineStatus),
  motorFineNotes: child.motorFineNotes || '',
  social: parseStoredStatus(child.socialStatus),
  socialNotes: child.socialNotes || '',
  cognitive: parseStoredStatus(child.cognitiveStatus),
  cognitiveNotes: child.cognitiveNotes || '',
  adl: parseStoredStatus(child.adlStatus),
  adlNotes: child.adlNotes || '',
  strengths: child.strengths || '',
  adaptations: child.adaptations || '',
});

const restoreFormData = (
  stored: IepWizardDraftPayload['formData'],
  fallback: WizardFormData,
): WizardFormData => {
  const source = stored && typeof stored === 'object' ? stored : {};
  const text = (key: keyof WizardFormData) =>
    typeof source[key] === 'string' ? source[key] as string : fallback[key] as string;
  const selections = (key: keyof WizardFormData) =>
    Array.isArray(source[key])
      ? (source[key] as unknown[]).filter((value): value is string => typeof value === 'string')
      : fallback[key] as string[];

  return {
    diagnosis: text('diagnosis'),
    background: text('background'),
    sensory: selections('sensory'),
    sensoryNotes: text('sensoryNotes'),
    motorGross: selections('motorGross'),
    motorGrossNotes: text('motorGrossNotes'),
    motorFine: selections('motorFine'),
    motorFineNotes: text('motorFineNotes'),
    social: selections('social'),
    socialNotes: text('socialNotes'),
    cognitive: selections('cognitive'),
    cognitiveNotes: text('cognitiveNotes'),
    adl: selections('adl'),
    adlNotes: text('adlNotes'),
    strengths: text('strengths'),
    adaptations: text('adaptations'),
  };
};

// Seconds before one-click generation auto-starts (cancelable grace window).
const AUTO_START_SECONDS = 5;

interface OnboardingWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  child: Child;
  profession?: string | null;
  /**
   * 'profile' = full flow (new child);
   * 'goals' = only goal approval is missing (then generate);
   * 'generate' = one-click generation — everything is already known
   *   (approved goals + auto-resolved template), no questions asked.
   */
  startStep?: 'profile' | 'goals' | 'generate';
  /** Approved goals from the most recent prior תל"א / intake, used for one-click generation and goal pre-fill */
  priorGoals?: string[];
  /** True when an active תל"א exists and will be archived by the new annual plan */
  renewal?: boolean;
  onComplete: () => void;
}

const OnboardingWizard = ({
  open,
  onOpenChange,
  child,
  profession,
  startStep = 'profile',
  priorGoals,
  renewal = false,
  onComplete,
}: OnboardingWizardProps) => {
  const { user } = useAuth();
  const formConfig = getProfessionFormConfig(profession);
  const schoolYear = getCurrentSchoolYear();

  const [step, setStep] = useState<WizardStep>(startStep);
  const [savingProfile, setSavingProfile] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genStage, setGenStage] = useState<GenerationStage>('starting');

  const [formData, setFormData] = useState<WizardFormData>(() => getInitialFormData(child));
  const [categoryNotes, setCategoryNotes] = useState<CategoryNotesMap>({});
  const [initialObservation, setInitialObservation] = useState(child.initialObservation || '');

  // Goal approval state
  const [goalBank, setGoalBank] = useState<Record<string, string[]>>({});
  const [loadingBank, setLoadingBank] = useState(false);
  const [approvedGoals, setApprovedGoals] = useState<string[]>([]);
  const validApprovedGoals = approvedGoals.filter(goal => goal.trim().length > 0);
  const hasApprovedGoals = validApprovedGoals.length > 0;
  const [prefilledFromPrior, setPrefilledFromPrior] = useState(false);
  const [recommendedGoals, setRecommendedGoals] = useState<GoalRecommendation[]>([]);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [recommendationsAttempted, setRecommendationsAttempted] = useState(false);

  // Advanced generation options (optional — never required):
  // free-text instructions, collapsed by default. The professional MD
  // template is applied on the server from the therapist's profession.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [instructions, setInstructions] = useState('');

  // תל"א period (מועד): max 3 plans per school year — one per period.
  // Defaults to the period matching the current month; the therapist can change it.
  const [period, setPeriod] = useState<IepPeriod>(inferIepPeriod());

  // One-click auto-start: when the wizard opens directly at the generate step
  // with everything resolved, generation starts automatically after a short
  // countdown. Opening the advanced options (or editing goals) cancels it.
  const [autoStartArmed, setAutoStartArmed] = useState(false);
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null);
  const [replaceNeeded, setReplaceNeeded] = useState(false);

  // Result of generation
  const [result, setResult] = useState<any>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [discardDraftOpen, setDiscardDraftOpen] = useState(false);
  const initializedDraftKeyRef = useRef<string | null>(null);
  const draftDiscardedRef = useRef(false);
  const recommendationRequestIdRef = useRef(0);
  const recommendationAbortControllerRef = useRef<AbortController | null>(null);
  const activeChildIdRef = useRef(child.id);
  const activeProfessionRef = useRef<string | null>(profession);
  const goalBankRequestIdRef = useRef(0);
  activeChildIdRef.current = child.id;
  activeProfessionRef.current = profession;

  // Recommendations are tied to the child profile and profession that produced
  // them. Abort an old request and invalidate its result when the wizard is
  // reopened or the parent switches this mounted wizard to another context.
  useEffect(() => {
    recommendationRequestIdRef.current += 1;
    recommendationAbortControllerRef.current?.abort();
    recommendationAbortControllerRef.current = null;
    setLoadingRecommendations(false);
    setRecommendedGoals([]);
    setRecommendationError(null);
    setRecommendationsAttempted(false);
    return () => recommendationAbortControllerRef.current?.abort();
  }, [open, child.id, profession]);

  const draftScope: IepWizardDraftScope | null = user
    ? {
        userId: user.id,
        childId: child.id,
        professionKey: formConfig.professionKey,
        schoolYear,
        flowStartStep: startStep,
      }
    : null;
  const draftKey = draftScope ? iepWizardDraftKey(draftScope) : null;

  const currentDraftPayload: IepWizardDraftPayload = {
    currentStep: step,
    formData,
    categoryNotes,
    approvedGoals,
    prefilledFromPrior,
    advancedOpen,
    instructions,
    period,
    initialObservation,
    result,
  };

  const persistCurrentDraft = () => {
    if (!open || !draftReady || !draftScope || draftDiscardedRef.current) return;
    saveIepWizardDraft(draftScope, currentDraftPayload);
  };

  // Initialize form state from child whenever the wizard opens
  useEffect(() => {
    if (!open) {
      initializedDraftKeyRef.current = null;
      setDraftReady(false);
      setDraftRestored(false);
      setDiscardDraftOpen(false);
      return;
    }
    if (!draftScope || !draftKey || initializedDraftKeyRef.current === draftKey) return;
    initializedDraftKeyRef.current = draftKey;
    draftDiscardedRef.current = false;
    setDraftReady(false);

    const cleanedPrior = (priorGoals || [])
      .filter(g => typeof g === 'string' && g.trim().length > 0);
    // One-click mode goes straight to generation after goals are resolved.
    const effectiveStart: WizardStep =
      startStep === 'generate'
        ? cleanedPrior.length === 0
          ? 'goals'
          : 'generate'
        : startStep;
    const initialForm = getInitialFormData(child);
    const draft = loadIepWizardDraft(draftScope);
    const restoredForm = restoreFormData(draft?.formData, initialForm);
    const savedStep = draft?.currentStep;
    const restoredStep: WizardStep =
      savedStep === 'review' && !draft?.result
        ? 'goals'
        : savedStep === 'generate' && !draft?.result
          ? 'generate'
          : savedStep === 'observation'
            ? 'generate'
        : savedStep || effectiveStart;
    const restoredGoals = Array.isArray(draft?.approvedGoals)
      ? draft.approvedGoals.filter((goal): goal is string => typeof goal === 'string')
      : null;
    const usePrior = (startStep === 'goals' || startStep === 'generate') && cleanedPrior.length > 0;
    const restoredCategoryNotes = Object.fromEntries(
      formConfig.domains.map((domain, index) => {
        const savedNote = draft?.categoryNotes?.[domain.id];
        const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
        return [
          domain.id,
          typeof savedNote === 'string'
            ? savedNote
            : getCategoryNote(
                restoredForm[notesKey],
                formConfig.professionKey,
                domain.id,
                isPrimaryNotesCategory(formConfig.domains, index),
              ),
        ];
      }),
    );

    setStep(restoredStep);
    setResult(draft?.result ?? null);
    // A restored generate step never auto-starts a second request. An existing
    // in-flight job is resumed by the dedicated effect below.
    setAutoStartArmed(false);
    setReplaceNeeded(renewal);
    setApprovedGoals(restoredGoals ?? (usePrior ? cleanedPrior : []));
    setPrefilledFromPrior(draft?.prefilledFromPrior ?? usePrior);
    setRecommendedGoals([]);
    setRecommendationError(null);
    setRecommendationsAttempted(false);
    const prefs = loadGenPrefs(child.id, 'iep');
    setInstructions(
      typeof draft?.instructions === 'string' ? draft.instructions : prefs.instructions || '',
    );
    setAdvancedOpen(draft?.advancedOpen === true);
    setPeriod(
      draft?.period && IEP_PERIOD_ORDER.includes(draft.period)
        ? draft.period
        : inferIepPeriod(),
    );
    setInitialObservation(
      typeof draft?.initialObservation === 'string'
        ? draft.initialObservation
        : child.initialObservation || '',
    );
    setFormData(restoredForm);
    setCategoryNotes(restoredCategoryNotes);
    setDraftRestored(Boolean(draft));
    setDraftReady(true);
  }, [open, draftKey]);

  // Debounced browser-local autosave. This is intentionally separate from the
  // existing pending AI job record; generation resume continues to own that flow.
  useEffect(() => {
    if (!open || !draftReady || !draftScope || generating || draftDiscardedRef.current) return;
    const timeout = window.setTimeout(() => {
      if (draftDiscardedRef.current) return;
      saveIepWizardDraft(draftScope, currentDraftPayload);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [
    open,
    draftReady,
    draftKey,
    generating,
    step,
    formData,
    categoryNotes,
    approvedGoals,
    prefilledFromPrior,
    advancedOpen,
    instructions,
    period,
    initialObservation,
    result,
  ]);

  // Resume an in-flight תל"א generation (page refreshed / wizard reopened mid-run).
  useEffect(() => {
    if (!open) return;
    if (!getPendingJob(child.id, 'initial_iep')) return;
    setAutoStartArmed(false);
    setStep(startStep === 'generate' ? 'generate' : 'goals');
    setGenerating(true);
    setGenStage('collecting');
    resumePendingJob(child.id, 'initial_iep', setGenStage)
      .then((res) => {
        if (!res) return;
        if (res.error) throw res.error;
        const generated = res.data?.data;
        if (!generated) throw new Error(res.data?.error || 'לא התקבלו נתונים מהשרת');
        setResult(generated);
        setStep('review');
        showSuccess('התל"א נוצר בהצלחה');
      })
      .catch((err: any) => {
        console.error('IEP generation resume error:', err);
        showError(userFacingGenerationMessage(err?.message, 'שגיאה ביצירת התל"א'));
      })
      .finally(() => setGenerating(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, child.id]);

  // Load profession+age filtered goal bank when entering the goals step
  useEffect(() => {
    if (!open || step !== 'goals') return;
    const requestId = ++goalBankRequestIdRef.current;
    const requestProfession = profession;
    const isCurrentRequest = () =>
      goalBankRequestIdRef.current === requestId &&
      activeProfessionRef.current === requestProfession;

    setGoalBank({});
    const load = async () => {
      setLoadingBank(true);
      try {
        const bank = await fetchGoalBankFromDB(supabase, requestProfession || '', child.age);
        if (isCurrentRequest()) setGoalBank(bank);
      } catch {
        if (isCurrentRequest()) setGoalBank({});
      } finally {
        if (isCurrentRequest()) setLoadingBank(false);
      }
    };
    load();
    return () => {
      goalBankRequestIdRef.current += 1;
    };
  }, [open, step, profession]);

  const toggleOption = (
    field: QuestionnaireStatusFormKey,
    question: FormQuestion,
    option: string,
  ) => {
    setFormData((current) => ({
      ...current,
      [field]: toggleQuestionOption(current[field], question, option),
    }));
  };

  const toggleApproved = (goal: string) => {
    setApprovedGoals(prev =>
      prev.includes(goal) ? prev.filter(g => g !== goal) : [...prev, goal]
    );
  };

  const updateApproved = (index: number, text: string) => {
    setApprovedGoals(prev => prev.map((g, i) => (i === index ? text : g)));
  };

  const removeApproved = (index: number) => {
    setApprovedGoals(prev => prev.filter((_, i) => i !== index));
  };

  const addCustomApproved = () => {
    setApprovedGoals(prev => [...prev, '']);
  };

  const buildFormDataForSave = (): WizardFormData => {
    const persisted = { ...formData };
    formConfig.domains.forEach((domain, index) => {
      const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
      persisted[notesKey] = trimCategoryNotesForSave(
        setCategoryNote(
          persisted[notesKey],
          formConfig.professionKey,
          domain.id,
          categoryNotes[domain.id] || '',
          isPrimaryNotesCategory(formConfig.domains, index),
        ),
      );
    });
    return persisted;
  };

  const handleSaveAndClose = () => {
    if (generating) return;
    persistCurrentDraft();
    onOpenChange(false);
  };

  const handleWizardOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpenChange(true);
      return;
    }
    handleSaveAndClose();
  };

  const handleDiscardAndClose = () => {
    if (generating) return;
    draftDiscardedRef.current = true;
    if (draftScope) clearIepWizardDraft(draftScope);
    setDiscardDraftOpen(false);
    setDraftReady(false);
    onOpenChange(false);
  };

  const loadGoalRecommendations = async () => {
    const requestId = ++recommendationRequestIdRef.current;
    const requestChildId = child.id;
    const requestProfession = profession;
    const controller = new AbortController();
    recommendationAbortControllerRef.current?.abort();
    recommendationAbortControllerRef.current = controller;
    const isCurrentRequest = () =>
      recommendationRequestIdRef.current === requestId &&
      activeChildIdRef.current === requestChildId &&
      activeProfessionRef.current === requestProfession &&
      !controller.signal.aborted;

    setLoadingRecommendations(true);
    setRecommendationsAttempted(true);
    setRecommendationError(null);
    try {
      const response = await fetchGoalRecommendations({
        childId: requestChildId,
        profession: requestProfession,
        signal: controller.signal,
      });
      if (!isCurrentRequest()) return;
      setRecommendedGoals(response.recommendations);
      if (response.recommendations.length > 0) {
        setApprovedGoals((current) =>
          current.filter(Boolean).length > 0
            ? current
            : response.recommendations.map((goal) => goal.description),
        );
        setRecommendationError(
          response.reason && response.reason !== "ok"
            ? response.message ||
                "הוצגו מטרות חלופיות מתוך בנק המטרות המאושר. אפשר לערוך או להחליף אותן."
            : null,
        );
      } else {
        setRecommendationError(
          response.message ||
            "לא נמצאו המלצות מתאימות כרגע. אפשר לבחור מטרות מבנק המטרות ידנית.",
        );
      }
    } catch (error: any) {
      if (!isCurrentRequest()) return;
      const message =
        error?.message ||
        'לא ניתן ליצור המלצות כרגע. אפשר לבחור מטרות מבנק המטרות ידנית.';
      setRecommendedGoals([]);
      setRecommendationError(message);
      showError(message);
    } finally {
      if (isCurrentRequest()) {
        setLoadingRecommendations(false);
        recommendationAbortControllerRef.current = null;
      }
    }
  };

  // ── Step 1: save profile, advance to goals ──
  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      const persistedFormData = buildFormDataForSave();
      const { error } = await supabase
        .from('children')
        .update({
          diagnosis: persistedFormData.diagnosis,
          background: persistedFormData.background,
          sensory_status: serializeStoredStatus(persistedFormData.sensory), sensory_notes: persistedFormData.sensoryNotes,
          motor_gross_status: serializeStoredStatus(persistedFormData.motorGross), motor_gross_notes: persistedFormData.motorGrossNotes,
          motor_fine_status: serializeStoredStatus(persistedFormData.motorFine), motor_fine_notes: persistedFormData.motorFineNotes,
          social_status: serializeStoredStatus(persistedFormData.social), social_notes: persistedFormData.socialNotes,
          cognitive_status: serializeStoredStatus(persistedFormData.cognitive), cognitive_notes: persistedFormData.cognitiveNotes,
          adl_status: serializeStoredStatus(persistedFormData.adl), adl_notes: persistedFormData.adlNotes,
          strengths: persistedFormData.strengths, adaptations: persistedFormData.adaptations,
        })
        .eq('id', child.id);
      if (error) throw error;
      setFormData(persistedFormData);
      showSuccess('הפרופיל נשמר');
      setStep('goals');
      // Recommendations are helpful but never part of the profile-save
      // transaction. A failed/slow AI request must not undo the save.
      void loadGoalRecommendations();
    } catch (err: any) {
      showError(userFacingGenerationMessage(err.message, 'שגיאה בשמירת הפרופיל'));
    } finally {
      setSavingProfile(false);
    }
  };

  // ── Generate from approved goals (goals step + one-click generate step) ──
  const handleGenerate = async () => {
    if (generating) return; // double-click guard (server also dedupes per child+type)
    // Keep every approved description verbatim. Trimming is only used to
    // reject empty entries; it must not rewrite source-bank goal text.
    const cleanedGoals = validApprovedGoals;
    if (cleanedGoals.length === 0) {
      setAutoStartArmed(false);
      setStep('goals');
      return;
    }
    setGenerating(true);
    setGenStage('starting');
    try {
      const persistedFormData = buildFormDataForSave();
      const { error: saveError } = await supabase
        .from('children')
        .update({
          diagnosis: persistedFormData.diagnosis,
          background: persistedFormData.background,
          sensory_status: serializeStoredStatus(persistedFormData.sensory), sensory_notes: persistedFormData.sensoryNotes,
          motor_gross_status: serializeStoredStatus(persistedFormData.motorGross), motor_gross_notes: persistedFormData.motorGrossNotes,
          motor_fine_status: serializeStoredStatus(persistedFormData.motorFine), motor_fine_notes: persistedFormData.motorFineNotes,
          social_status: serializeStoredStatus(persistedFormData.social), social_notes: persistedFormData.socialNotes,
          cognitive_status: serializeStoredStatus(persistedFormData.cognitive), cognitive_notes: persistedFormData.cognitiveNotes,
          adl_status: serializeStoredStatus(persistedFormData.adl), adl_notes: persistedFormData.adlNotes,
          strengths: persistedFormData.strengths, adaptations: persistedFormData.adaptations,
          initial_observation: initialObservation.trim() || null,
          yearly_goals: cleanedGoals.map((description, idx) => ({
            id: `approved_${idx + 1}`,
            description,
            status: 'not_started',
            category: 'מאושר',
          })),
        })
        .eq('id', child.id);
      if (saveError) throw saveError;
      setFormData(persistedFormData);

      saveGenPrefs(child.id, 'iep', {
        templateId: undefined,
        instructions: instructions.trim() || undefined,
      });

      const { data, error, alreadyDone, code } = await startBackgroundGeneration({
        type: 'initial_iep',
        childId: child.id,
        profession: profession || undefined,
        approvedGoals: cleanedGoals,
        therapistNotes: instructions.trim() || undefined,
        initialObservation: initialObservation.trim() || null,
        force: renewal || replaceNeeded,
        period,
      });
      if (isReplaceIepCode(code)) {
        setReplaceNeeded(true);
        setAutoStartArmed(false);
        return;
      }
      if (error) throw error;
      if (alreadyDone) {
        const generated = data?.data;
        if (!generated) throw new Error(data?.error || 'לא התקבלו נתונים מהשרת');
        setResult(generated);
        setStep('review');
        showSuccess('התל"א כבר מוכן — מוצג הדוח הקיים');
        return;
      }
      showSuccess(BACKGROUND_GENERATION_MESSAGE);
      draftDiscardedRef.current = true;
      if (draftScope) clearIepWizardDraft(draftScope);
      onOpenChange(false);
      onComplete();
    } catch (err: any) {
      showError(userFacingGenerationMessage(err?.message, 'שגיאה ביצירת התל"א'));
    } finally {
      setGenerating(false);
    }
  };

  const handleFinish = () => {
    draftDiscardedRef.current = true;
    if (draftScope) clearIepWizardDraft(draftScope);
    onOpenChange(false);
    onComplete();
  };

  // Keep a ref to the latest handleGenerate so the countdown timer never
  // fires a stale closure.
  const handleGenerateRef = useRef(handleGenerate);
  handleGenerateRef.current = handleGenerate;

  const cancelAutoStart = () => setAutoStartArmed(false);

  // ── One-click auto-start ──
  // When the wizard opens directly at the generate step with approved goals,
  // start generation automatically after a short countdown. Opening the
  // advanced options, editing goals, or pressing "עצירה" cancels it.
  useEffect(() => {
    if (!open || step !== 'generate' || !autoStartArmed) return;
    if (!hasApprovedGoals) return;
    if (generating || result) return;
    if (getPendingJob(child.id, 'initial_iep')) return;
    setAutoCountdown(AUTO_START_SECONDS);
    const iv = setInterval(() => {
      setAutoCountdown(prev => (prev === null ? prev : Math.max(prev - 1, 0)));
    }, 1000);
    return () => {
      clearInterval(iv);
      setAutoCountdown(null);
    };
  }, [open, step, autoStartArmed, hasApprovedGoals, generating, result, child.id]);

  // Fire generation only when the countdown reaches zero while still armed —
  // a cancel that lands in the same render batch always wins over the timer.
  useEffect(() => {
    if (autoCountdown !== 0) return;
    if (!autoStartArmed) return;
    setAutoStartArmed(false);
    handleGenerateRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCountdown, autoStartArmed]);

  const stepIndex =
      step === 'profile'
        ? 0
        : step === 'goals'
          ? 1
          : step === 'generate'
            ? 2
            : 3;
  const totalSteps = startStep === 'profile' ? 4 : 3;
  const displayIndex = startStep === 'profile' ? stepIndex : Math.max(stepIndex - 1, 0);

  // תל"א period selector — shared by the goals + generate steps. Required
  // labeling: up to 3 plans per school year, one per period (מועד).
  const periodSection = (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 bg-slate-50 border border-slate-100 rounded-2xl p-3">
      <Label className="text-xs font-bold text-slate-600 shrink-0">
        תקופת התל"א (עד 3 תוכניות בשנה — אחת לכל תקופה):
      </Label>
      <div className="flex gap-1.5">
        {IEP_PERIOD_ORDER.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => { cancelAutoStart(); setPeriod(p); setReplaceNeeded(renewal); }}
            disabled={generating}
            className={`px-3 h-8 rounded-xl text-xs font-medium border transition-colors ${
              period === p
                ? 'bg-primary text-white border-primary shadow-sm'
                : 'bg-white text-slate-600 border-slate-200 hover:border-primary/40'
            }`}
          >
            {IEP_PERIOD_LABELS[p]}
          </button>
        ))}
      </div>
    </div>
  );

  // Optional, collapsed advanced options — shared by the goals + generation steps.
  const advancedSection = (
    <div className="border border-slate-100 rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => { cancelAutoStart(); setAdvancedOpen(!advancedOpen); }}
        className="w-full flex items-center justify-between p-3 text-xs font-bold text-slate-500 hover:bg-slate-50 transition-colors"
      >
        <span className="flex items-center gap-1.5"><Settings2 className="w-3.5 h-3.5" />אפשרויות מתקדמות (לא חובה)</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${advancedOpen ? 'rotate-180' : ''}`} />
      </button>
      {advancedOpen && (
        <div className="p-3 pt-1 space-y-3">
          <div className="space-y-1.5">
            <Label className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
              <Pencil className="w-3 h-3" />הנחיות מיוחדות
            </Label>
            <Textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="לדוגמה: דגש על ויסות חושי, ניסוח בשפה פשוטה להורים..."
              className="min-h-[60px] rounded-xl bg-slate-50 text-xs"
            />
          </div>
          {step === 'generate' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => { cancelAutoStart(); setStep('goals'); }}
              disabled={generating}
              className="text-primary gap-1.5 text-xs h-8"
            >
              <Target className="w-3.5 h-3.5" />עריכת המטרות המאושרות
            </Button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={handleWizardOpenChange}>
      <DialogContent
        className="sm:max-w-[900px] w-[95vw] max-h-[92vh] overflow-y-auto p-0"
        dir="rtl"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <div className="p-4 md:p-7 space-y-5">
          <DialogHeader>
            <DialogTitle className="text-xl md:text-2xl font-bold text-right flex items-center gap-2">
              <Wand2 className="text-primary w-5 h-5 md:w-6 md:h-6" />
              {startStep === 'profile' ? `אשף הקמת תל"א — ${child.name}` : `תל"א חדש לשנת ${schoolYear}`}
            </DialogTitle>
            <DialogDescription className="text-right text-xs md:text-sm">
              {step === 'profile' && 'שלב 1: מילוי פרופיל תפקודי מדויק עבור בניית התל"א.'}
              {step === 'goals' && 'אישור מטרות מתוך בנק המטרות. המערכת תנסח את התל"א רק על בסיס המטרות שתאשר/י.'}
              {step === 'generate' && (replaceNeeded || renewal
                ? 'כבר קיימת תל"א פעילה. אם ברצונך להחליף אותה — אשרי את ההחלפה ושלחי.'
                : 'זהו השלב האחרון לפני בניית התל"א. התצפיות שכבר תועדו במפגשים ייכללו בניתוח יחד עם הפרופיל והמטרות.')}
              {step === 'review' && 'סקירת התל"א שנוצר. ניתן לצפות בו במלואו בכרטיסיית הניתוח החכם.'}
            </DialogDescription>
          </DialogHeader>
          <StudentDataPrivacyNotice />
          <ClinicalWorkDisclaimer />

          {/* Stepper */}
          <div className="flex items-center gap-2">
            {Array.from({ length: totalSteps }).map((_, i) => (
              <div key={i} className="flex items-center gap-2 flex-1">
                <div className={`h-1.5 rounded-full flex-1 transition-colors ${i <= displayIndex ? 'bg-primary' : 'bg-slate-200'}`} />
              </div>
            ))}
          </div>

          {draftReady && (
            <div
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-sky-100 bg-sky-50 p-3"
              data-testid="iep-draft-status"
            >
              <p className="flex items-center gap-2 text-[11px] text-sky-900">
                <Save className="h-4 w-4 shrink-0 text-sky-600" />
                {draftRestored
                  ? 'הטיוטה האחרונה שוחזרה. כל שינוי חדש נשמר אוטומטית בדפדפן זה.'
                  : 'ההתקדמות נשמרת אוטומטית בדפדפן זה, ואפשר לחזור אליה מאוחר יותר.'}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDiscardDraftOpen(true)}
                disabled={generating}
                className="h-8 shrink-0 gap-1 text-[11px] text-red-600 hover:bg-red-50 hover:text-red-700"
                data-testid="discard-iep-draft"
              >
                <Trash2 className="h-3.5 w-3.5" />
                מחיקת הטיוטה
              </Button>
            </div>
          )}

          {discardDraftOpen && (
            <div
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-3"
              role="alert"
              data-testid="discard-iep-draft-confirmation"
            >
              <p className="text-xs text-red-900">
                למחוק את הטיוטה ולסגור את האשף? לא ניתן לשחזר את ההתקדמות שנמחקה.
              </p>
              <div className="flex shrink-0 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDiscardDraftOpen(false)}
                  className="h-8 text-xs"
                >
                  חזרה
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleDiscardAndClose}
                  className="h-8 bg-red-600 text-xs hover:bg-red-700"
                  data-testid="confirm-discard-iep-draft"
                >
                  מחיקה וסגירה
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP: PROFILE ── */}
          {step === 'profile' && (
            <div className="space-y-5" data-testid="wizard-profile-step">
              <div className="space-y-2">
                <Label className="text-xs md:text-sm">אבחנה פורמלית</Label>
                <Input value={formData.diagnosis} onChange={(e) => setFormData({ ...formData, diagnosis: e.target.value })} className="h-10 rounded-xl bg-slate-50 text-sm" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs md:text-sm">רקע כללי</Label>
                <Textarea value={formData.background} onChange={(e) => setFormData({ ...formData, background: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" />
              </div>

              <div className="space-y-4 border-t pt-4">
                <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base">
                  <Activity className="w-4 h-4 md:w-5 md:h-5 text-primary" />
                  ניתוח תחומי תפקוד — {formConfig.professionLabel}
                </h3>
                <div className="space-y-5">
                  {formConfig.domains.map((domain, index) => {
                    const notesKey = NOTES_FORM_KEY_BY_STORAGE[domain.notesStorageKey];
                    const primaryNotesCategory = isPrimaryNotesCategory(formConfig.domains, index);
                    const historicalNotes = primaryNotesCategory
                      ? getUnclassifiedHistoricalNotes(formData[notesKey])
                      : [];
                    return (
                      <div
                        key={domain.id}
                        className="grid grid-cols-1 lg:grid-cols-2 gap-4 bg-slate-50/50 p-3 md:p-4 rounded-2xl border border-slate-100"
                        data-testid={`questionnaire-category-${domain.id}`}
                      >
                        <div className="space-y-3">
                          <Label className="text-sm font-bold text-primary">{displayDomainLabel(domain.label || domain.id)}</Label>
                          <div className="space-y-3">
                            {domain.questions.map((question) => {
                              const stateKey = STATUS_FORM_KEY_BY_STORAGE[question.storageKey];
                              return (
                                <div key={question.id} className="space-y-1.5">
                          <p className="text-[10px] md:text-xs font-semibold text-slate-500">{displayClinicalText(question.text)}</p>
                                  <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 bg-white/60 p-3 rounded-xl border border-slate-100/80">
                                    {question.options.map((option) => (
                                      <div key={option} className="flex min-w-0 items-start gap-2 group">
                                        <Checkbox
                                          id={`wiz-${question.id}-${option}`}
                                          checked={isQuestionOptionSelected(formData[stateKey], question, option)}
                                          onCheckedChange={() => toggleOption(stateKey, question, option)}
                                          className="mt-0.5"
                                          data-testid={`question-option-${question.id}-${question.options.indexOf(option)}`}
                                        />
                                        <label htmlFor={`wiz-${question.id}-${option}`} className="min-w-0 flex-1 break-words text-[10px] md:text-xs leading-tight text-slate-600 group-hover:text-primary cursor-pointer">
                                          {displayClinicalText(option)}
                                        </label>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-[10px] md:text-xs font-bold text-slate-500 flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />פירוט נוסף, הצלחות ותמיכות עוזרות
                          </Label>
                          <Textarea
                            value={categoryNotes[domain.id] || ''}
                            onChange={(e) =>
                              setCategoryNotes((current) => ({
                                ...current,
                                [domain.id]: e.target.value,
                              }))
                            }
                            className="min-h-[90px] bg-white border-slate-200 rounded-xl text-xs"
                            placeholder="פרט/י כאן על הקשיים, אך גם: במה הילד/ה כבר מצליח/ה בתחום זה? איזו תמיכה או סביבה עוזרת לו/לה כיום?"
                            data-testid={`questionnaire-notes-${domain.id}`}
                          />
                          {historicalNotes.length > 0 && (
                            <div
                              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10px] text-amber-950"
                              data-testid={`historical-notes-${domain.notesStorageKey}`}
                            >
                              <p className="font-bold mb-1">
                                הערות היסטוריות ללא שיוך מקצועי
                              </p>
                              <p className="mb-2 text-amber-800">
                                ההערות נשמרו בפורמט ישן. הן מוצגות לשחזור, אך אינן משויכות אוטומטית לשאלון הנוכחי.
                              </p>
                              {historicalNotes.map((historical) => (
                                <p
                                  key={historical.categoryId}
                                  className="whitespace-pre-wrap"
                                >
                                  {historical.note}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4">
                <div className="space-y-2">
                  <Label className="text-xs md:text-sm">חוזקות, תחומי עניין ומה שעובד היטב</Label>
                  <Textarea value={formData.strengths} onChange={(e) => setFormData({ ...formData, strengths: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" placeholder="באילו פעילויות הילד/ה משתתף/ת בהצלחה? מה מעורר בו/בה יוזמה? מה עוזר לו/לה להצליח?" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs md:text-sm">התאמות סביבתיות</Label>
                  <Textarea value={formData.adaptations} onChange={(e) => setFormData({ ...formData, adaptations: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" />
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-2 border-t sticky bottom-0 bg-white pb-1 sm:flex-row sm:items-center sm:justify-between">
                <Button variant="outline" onClick={handleSaveAndClose} className="w-full h-11 rounded-2xl text-sm sm:w-auto">
                  שמירה וסגירה
                </Button>
                <Button
                  onClick={handleSaveProfile}
                  disabled={savingProfile}
                  className="w-full h-11 rounded-2xl gap-2 text-sm shadow-lg shadow-primary/20 sm:w-auto"
                  data-testid="wizard-save-profile"
                >
                  {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  שמירה והמשך לאישור מטרות
                  <ArrowLeft className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP: GOALS ── */}
          {step === 'goals' && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-2xl p-3">
                <ListChecks className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-[11px] text-amber-800 leading-relaxed">
                  ההמלצות מותאמות לפרופיל שנשמר ולמקצוע שלך. אפשר לערוך, להסיר, להחליף מבנק המטרות או להוסיף מטרה ידנית.
                  <strong> המערכת תשתמש אך ורק במטרות שתאשר/י ולא תמציא מטרות חדשות.</strong>
                </div>
              </div>

              {(loadingRecommendations || recommendationsAttempted) && (
                <Card className="rounded-2xl border border-violet-100 bg-violet-50/50">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      {loadingRecommendations
                        ? <Loader2 className="w-4 h-4 animate-spin text-violet-600" />
                        : <Sparkles className="w-4 h-4 text-violet-600" />}
                      <h3 className="text-sm font-bold text-violet-950">
                        המלצות מותאמות לפרופיל
                      </h3>
                      {!loadingRecommendations && recommendedGoals.length > 0 && (
                        <span className="text-[10px] text-violet-700 mr-auto">
                          {recommendedGoals.length} המלצות מבנק המטרות
                        </span>
                      )}
                    </div>
                    {loadingRecommendations && (
                      <p className="text-xs text-violet-800">
                        מנתח/ת את הפרופיל ובוחר/ת עד שלוש מטרות מתוך הבנק המאושר...
                      </p>
                    )}
                    {!loadingRecommendations && recommendedGoals.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] text-violet-800">
                          המטרות כבר נוספו לרשימת האישור. ניתן לסמן או להסיר אותן, ולערוך את הנוסח לפי שיקול דעתך.
                        </p>
                        {recommendedGoals.map((goal) => (
                          <div
                            key={goal.id}
                            className="flex items-start gap-2 rounded-xl border border-violet-100 bg-white p-2"
                          >
                            <Checkbox
                              id={`recommended-${goal.id}`}
                              checked={approvedGoals.includes(goal.description)}
                              onCheckedChange={() => toggleApproved(goal.description)}
                              className="mt-0.5"
                            />
                            <label
                              htmlFor={`recommended-${goal.id}`}
                              className="flex-1 cursor-pointer text-[11px] leading-relaxed text-slate-700"
                            >
                              <span className="mb-0.5 block text-[10px] font-bold text-violet-700">
                                {displayGoalCategory(goal.category)}
                              </span>
                              {displayGoalText(goal.description)}
                              <span className="mt-1 block text-[10px] leading-relaxed text-violet-800">
                                <strong>למה הוצעה?</strong>{" "}
                                {goal.fitReason?.trim()
                                  || `נבדקה התאמה למקצוע, לגיל ולנתוני הפרופיל, בתחום ${displayGoalCategory(goal.category)}.`}
                              </span>
                            </label>
                          </div>
                        ))}
                      </div>
                    )}
                    {!loadingRecommendations && recommendationError && (
                      <p className="text-xs leading-relaxed text-amber-800">
                        {recommendationError} בנק המטרות הידני נשאר זמין לבחירה.
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}

              {prefilledFromPrior && (
                <div className="flex items-start gap-3 bg-primary/5 border border-primary/10 rounded-2xl p-3">
                  <ListChecks className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div className="text-[11px] text-slate-600 leading-relaxed">
                    המטרות מהתל"א הקודם הוקדמו לרשימת המטרות המאושרות לשם המשכיות.
                    <strong> ניתן לערוך, להסיר או להוסיף מטרות לפני הפקת התל"א החדש.</strong>
                  </div>
                </div>
              )}

              {loadingBank ? (
                <div className="flex items-center justify-center py-10 text-slate-400 gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" /><span className="text-sm">טוען בנק מטרות...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Bank */}
                  <div className="space-y-3 max-h-[45vh] overflow-y-auto pl-1">
                    {Object.entries(goalBank).map(([category, goals]) => (
                      <div key={category} className="space-y-1.5">
                        <h4 className="text-xs font-bold text-slate-700 sticky top-0 bg-white py-1">{displayGoalCategory(category)}</h4>
                        {goals.map((goal) => (
                          <div key={goal} className="flex items-start gap-2 bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <Checkbox
                              id={`bank-${goal}`}
                              checked={approvedGoals.includes(goal)}
                              onCheckedChange={() => toggleApproved(goal)}
                              className="mt-0.5"
                            />
                            <label htmlFor={`bank-${goal}`} className="text-[11px] leading-tight text-slate-600 cursor-pointer">
                              {displayGoalText(goal)}
                            </label>
                          </div>
                        ))}
                      </div>
                    ))}
                    {Object.keys(goalBank).length === 0 && (
                      <p className="text-xs text-slate-400 text-center py-6">לא נמצאו מטרות בבנק. ניתן להוסיף מטרות ידנית.</p>
                    )}
                  </div>

                  {/* Approved */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4
                        className="text-sm font-bold text-primary flex items-center gap-1.5"
                        data-testid="wizard-approved-goals-count"
                      >
                        <Target className="w-4 h-4" />
                        מטרות מאושרות ({validApprovedGoals.length})
                      </h4>
                      <Button type="button" variant="ghost" size="sm" onClick={addCustomApproved} className="text-primary gap-1 text-xs h-8">
                        <Plus className="w-3.5 h-3.5" />הוסף מטרה
                      </Button>
                    </div>
                    {!hasApprovedGoals && (
                      <div
                        role="alert"
                        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900"
                      >
                        לפני הפקת התל״א יש לאשר או להוסיף לפחות מטרה אחת שאינה ריקה.
                      </div>
                    )}
                    <div className="space-y-2 max-h-[40vh] overflow-y-auto">
                      {approvedGoals.length === 0 ? (
                        <div className="flex flex-col items-center py-8 text-slate-400 gap-2 border-2 border-dashed border-slate-100 rounded-xl">
                          <Target className="w-7 h-7 opacity-30" />
                          <p className="text-xs">עדיין לא אושרו מטרות</p>
                        </div>
                      ) : (
                        approvedGoals.map((goal, index) => (
                          <div key={index} className="flex items-center gap-2 bg-primary/5 p-2 rounded-xl border border-primary/10">
                            <Input
                              value={displayGoalText(goal)}
                              onChange={(e) => updateApproved(index, e.target.value)}
                              placeholder="נסח/י את המטרה..."
                              className="flex-1 bg-white border-none h-9 text-xs"
                            />
                            <Button type="button" variant="ghost" size="icon" onClick={() => removeApproved(index)} className="text-red-400 hover:text-red-600 h-8 w-8">
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {periodSection}

              {advancedSection}

              {(renewal || replaceNeeded) && (
                <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-3">
                  <ListChecks className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-[12px] text-amber-900 leading-relaxed">{REPLACE_IEP_MESSAGE}</p>
                </div>
              )}

              {generating && <GenerationProgress stage={genStage} />}

              <div className="flex flex-col gap-3 pt-2 border-t sticky bottom-0 bg-white pb-1 sm:flex-row sm:items-center sm:justify-between">
                {startStep === 'profile' ? (
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                    <Button variant="outline" onClick={() => setStep('profile')} disabled={generating} className="w-full h-11 rounded-2xl gap-2 text-sm sm:w-auto">
                      <ArrowRight className="w-4 h-4" />חזרה לפרופיל
                    </Button>
                    <Button variant="ghost" onClick={handleSaveAndClose} disabled={generating} className="w-full h-11 rounded-2xl text-sm sm:w-auto">
                      שמירה וסגירה
                    </Button>
                  </div>
                ) : (
                  <Button variant="outline" onClick={handleSaveAndClose} disabled={generating} className="w-full h-11 rounded-2xl text-sm sm:w-auto">
                    שמירה וסגירה
                  </Button>
                )}
                <Button onClick={() => setStep('generate')} disabled={generating || !hasApprovedGoals} className="w-full h-11 rounded-2xl gap-2 text-sm shadow-lg shadow-primary/20 sm:w-auto">
                  <ArrowLeft className="w-4 h-4" />
                  המשך לבניית התל"א
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP: GENERATE ── */}
          {step === 'generate' && (
            <div className="space-y-5">
              {(renewal || replaceNeeded) && (
                <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-3">
                  <ListChecks className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-[12px] text-amber-900 leading-relaxed">
                    {REPLACE_IEP_MESSAGE}
                  </div>
                </div>
              )}

              <Card className="rounded-2xl border border-primary/10 bg-primary/[0.03]">
                <CardContent className="p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-primary" />
                    מה ייכנס לתל"א של {child.name}
                  </h3>
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-primary flex items-center gap-1">
                      <Target className="w-3.5 h-3.5" />
                      {validApprovedGoals.length} מטרות מאושרות
                    </p>
                    <ul className="space-y-1 max-h-[26vh] overflow-y-auto pl-1">
                      {validApprovedGoals.map((goal, i) => (
                        <li key={i} className="text-[11px] text-slate-600 bg-white rounded-xl border border-slate-100 p-2 leading-tight">
                            • {displayGoalText(goal)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {!hasApprovedGoals && (
                    <div
                      role="alert"
                      className="flex flex-col items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span>לפני הפקת התל״א יש לאשר או להוסיף לפחות מטרה אחת שאינה ריקה.</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => { setAutoStartArmed(false); setStep('goals'); }}
                        disabled={generating}
                        className="shrink-0"
                      >
                        חזרה לאישור מטרות
                      </Button>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500">
                    התוכנית תיכתב לפי ההנחיות המקצועיות של המקצוע שלך.
                  </p>
                </CardContent>
              </Card>

              {periodSection}

              {advancedSection}

              {autoCountdown !== null && !generating && (
                <div className="flex items-center justify-between gap-3 bg-primary/5 border border-primary/10 rounded-2xl p-3">
                  <p className="text-xs text-slate-600 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    ההפקה תתחיל אוטומטית בעוד {autoCountdown} שניות...
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={cancelAutoStart}
                    className="text-primary text-xs h-8"
                  >
                    עצירה — אני רוצה לבדוק קודם
                  </Button>
                </div>
              )}

              {generating && <GenerationProgress stage={genStage} />}

              <div className="flex flex-col gap-3 pt-2 border-t sticky bottom-0 bg-white pb-1 sm:flex-row sm:items-center sm:justify-between">
                <Button variant="outline" onClick={handleSaveAndClose} disabled={generating} className="w-full h-11 rounded-2xl text-sm sm:w-auto">
                  שמירה וסגירה
                </Button>
                <Button onClick={() => { cancelAutoStart(); handleGenerate(); }} disabled={generating || !hasApprovedGoals} className="w-full h-11 rounded-2xl gap-2 text-sm shadow-lg shadow-primary/20 sm:w-auto">
                  {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                  {generating
                    ? 'יוצר תל"א...'
                    : replaceNeeded || renewal
                      ? 'אישור והחלפת התל"א'
                      : autoCountdown !== null
                        ? `הפק תל"א עכשיו (${autoCountdown})`
                        : `הפק תל"א לשנת ${schoolYear}`}
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP: REVIEW ── */}
          {step === 'review' && result && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-100 rounded-2xl p-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="text-sm text-emerald-800 font-medium">
                  התל"א לשנת {result.school_year || schoolYear} נוצר ונשמר בהצלחה.
                </div>
              </div>

              <Card className="rounded-2xl border border-slate-100">
                <CardContent className="p-4 space-y-3 max-h-[50vh] overflow-y-auto">
                  <h3 className="font-bold text-slate-900 text-base">{displayClinicalText(result.title || 'תל"א')}</h3>
                  {result.summary && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">רקע ותקציר</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{displayClinicalText(result.summary)}</p>
                    </div>
                  )}
                  {result.present_level && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">תפקוד נוכחי לפי תחומים</p>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">{displayClinicalText(result.present_level)}</p>
                    </div>
                  )}
                  {Array.isArray(result.goals) && result.goals.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">מטרות שנתיות</p>
                      <ul className="space-y-1">
                        {result.goals.map((g: any, i: number) => (
                          <li key={i} className="text-xs text-slate-600">• {displayGoalText(g.description || g)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(result.recommendations) && result.recommendations.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">המלצות מקצועיות</p>
                      <ul className="space-y-1">
                        {result.recommendations.map((r: string, i: number) => (
                          <li key={i} className="text-xs text-slate-600">• {displayClinicalText(r)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(result.parent_recommendations) && result.parent_recommendations.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-pink-700 mb-1">המלצות להורים/בית</p>
                      <ul className="space-y-1">
                        {result.parent_recommendations.map((r: string, i: number) => (
                          <li key={i} className="text-xs text-slate-600">• {displayClinicalText(r)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>

              <div className="flex flex-col gap-3 pt-2 border-t sm:flex-row sm:items-center sm:justify-between">
                <Button variant="outline" onClick={handleSaveAndClose} className="w-full h-11 rounded-2xl text-sm sm:w-auto">
                  שמירה וסגירה
                </Button>
                <Button onClick={handleFinish} className="w-full h-11 rounded-2xl gap-2 text-sm shadow-lg shadow-primary/20 sm:w-auto">
                  <CheckCircle2 className="w-4 h-4" />סיום
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default OnboardingWizard;
