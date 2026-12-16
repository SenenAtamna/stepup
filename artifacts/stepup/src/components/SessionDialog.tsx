"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Plus, Pencil, ClipboardList, Smile, Target, Zap, TrendingUp, FileSpreadsheet, Calendar, Clock, Tag, Save, Loader2, Sparkles, Undo2, ChevronDown, Lock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { invokeSmartContent } from '@/lib/smartContent';
import { showSuccess, showError } from '@/utils/toast';
import { isEmptyReturningError } from '@/utils/db-error';
import { localDateInput, localTimeInput } from '@/lib/therapist-work';
import { readObservationField } from '@/utils/session-observations';
import {
  getBehaviorAnalysisSessionForm,
  getClassTeacherSessionForm,
  getEmotionalTherapySessionForm,
  getOccupationalTherapySessionForm,
  getPhysicalTherapySessionForm,
  getSpeechLanguageSessionForm,
} from '@/utils/profession-form-config';
import {
  formatWorkedGoalIds,
  formatGoalProgressLines,
  normalizeApprovedGoals,
  parseGoalProgress,
  parseWorkedGoalIds,
  readStoredParentSummary,
  stripWorkedGoalMarker,
  withStoredParentSummary,
  mergeGoalProgressIntoTrackingGoals,
  formatNotAssessedGoalIds,
  parseNotAssessedGoalIds,
  validateGoalProgressUpdates,
  type GoalSessionStatus,
  type GoalStatus,
} from '@/lib/goal-progress';
import { normalizeAgreedGoals, type AgreedGoal } from "@/lib/agreed-goals";
import { AgreedGoalPicker } from "@/components/AgreedGoalPicker";
import { ProfessionSessionForm } from "@/components/ProfessionSessionForm";
import { ParentSessionSummaryCard } from "@/components/ParentSessionSummaryCard";
import { ClinicalQuickTags } from "@/components/ClinicalQuickTags";
import { LastSessionContextHint } from "@/components/LastSessionContextHint";
import {
  appendClinicalTag,
  buildWhatsAppShareUrl,
  buildParentSessionMessage,
  copySessionMessage,
  buildSessionNoteDraftContext,
  type LastSessionGoalContext,
  SESSION_CHART_METRICS,
  SESSION_SETTING_OPTIONS,
} from "@/lib/session-loop";
import {
  getProfessionSessionForm,
  getSessionFormFields,
} from "@/utils/profession-session-form-schema";

interface SessionDialogProps {
  childId: string;
  childName: string;
  session?: any;
  onSuccess: () => void;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultDate?: string;
  defaultTime?: string;
  profession?: string | null;
  calendarOccurrenceId?: string;
  calendarEventId?: string;
  agreedGoals?: readonly AgreedGoal[];
  initialSelectedGoalId?: string | null;
  initialGoalStatus?: GoalStatus;
  lastSessionContext?: LastSessionGoalContext | null;
}

const metrics = [
  { id: 'cooperation', label: 'שיתוף פעולה', icon: Smile, options: [{ label: 'מצוין', value: 'מצוין' }, { label: 'טוב', value: 'טוב' }, { label: 'חלקי', value: 'חלקי' }, { label: 'נמוך', value: 'נמוך' }] },
  { id: 'focus', label: 'מיקוד וריכוז', icon: Target, options: [{ label: 'גבוה', value: 'גבוה' }, { label: 'בינוני', value: 'בינוני' }, { label: 'נמוך', value: 'נמוך' }, { label: 'מוסח', value: 'מוסח' }] },
  { id: 'energy', label: 'רמת אנרגיה', icon: Zap, options: [{ label: 'חיונית', value: 'חיונית' }, { label: 'רגועה', value: 'רגועה' }, { label: 'חסרת שקט', value: 'חסרת שקט' }, { label: 'עייפות', value: 'עייפות' }] },
  { id: 'progress', label: 'התקדמות במפגש', icon: TrendingUp, options: [{ label: 'משמעותית', value: 'משמעותית' }, { label: 'מתונה', value: 'מתונה' }, { label: 'מינימלית', value: 'מינימלית' }, { label: 'ללא שינוי', value: 'ללא שינוי' }] }
];
const chartMetricLabels = new Set(SESSION_CHART_METRICS.map((metric) => metric.label));

function stripGeneratedMetricLines(value: string): string {
  return value
    .split("\n")
    .filter((line) => {
      const match = line.match(/^\*\*([^*]+):\*\*/);
      return !match || !chartMetricLabels.has(match[1] as (typeof SESSION_CHART_METRICS)[number]["label"]);
    })
    .join("\n")
    .trim();
}

function stripSessionSettingLine(value: string): string {
  return value
    .split("\n")
    .filter((line) => !line.startsWith("**מסגרת / סוג מפגש:**"))
    .join("\n")
    .trim();
}

const genericQuickTags = [
  "מוטיבציה גבוהה", "עבודה עצמאית", "שיתוף פעולה מצוין", "סקרנות ויוזמה",
  "שיפור באחיזה", "ויסות עצמי טוב", "התמדה במשימה", "שימוש בתיווך חזותי",
  "תקשורת זורמת", "זקוק להפסקות"
];

const availableWorksheets = [
  "מבוכים לשיפור דיוק",
  "מצא את ההבדלים - קוגניציה",
  "זיהוי תחושות גוף - ויסות",
  "צביעה לפי מספרים",
  "תרגילי כתיבה ראשוניים",
  "משחק זיכרון חזותי"
];

const SessionDialog = ({
  childId,
  childName,
  session,
  onSuccess,
  trigger,
  open: controlledOpen,
  onOpenChange,
  defaultDate,
  defaultTime,
  profession,
  calendarOccurrenceId,
  calendarEventId,
  agreedGoals: suppliedAgreedGoals,
  initialSelectedGoalId,
  initialGoalStatus,
  lastSessionContext,
}: SessionDialogProps) => {
  // Goal data may arrive after opening; reading the latest value here avoids
  // rerunning the effect that initializes and resets the editable form.
  const suppliedAgreedGoalsRef = useRef(suppliedAgreedGoals);
  suppliedAgreedGoalsRef.current = suppliedAgreedGoals;
  const isEdit = !!session;
  const occupationalTherapyForm = getOccupationalTherapySessionForm(profession);
  const speechLanguageForm = getSpeechLanguageSessionForm(profession);
  const physicalTherapyForm = getPhysicalTherapySessionForm(profession);
  const emotionalTherapyForm = getEmotionalTherapySessionForm(profession);
  const behaviorAnalysisForm = getBehaviorAnalysisSessionForm(profession);
  const classTeacherForm = getClassTeacherSessionForm(profession);
  const professionSessionForm = getProfessionSessionForm(profession);
  const isOccupationalTherapy = Boolean(occupationalTherapyForm);
  const isSpeechLanguagePathology = Boolean(speechLanguageForm);
  const isPhysicalTherapy = Boolean(physicalTherapyForm);
  const isEmotionalTherapy = Boolean(emotionalTherapyForm);
  const isBehaviorAnalysis = Boolean(behaviorAnalysisForm);
  const isClassTeacher = Boolean(classTeacherForm);
  const [isFreeTextSessionMode, setIsFreeTextSessionMode] = useState(true);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const [loading, setLoading] = useState(false);
  const [locking, setLocking] = useState(false);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [professionAnswers, setProfessionAnswers] = useState<
    Record<string, string | string[]>
  >({});
  const [worksheet, setWorksheet] = useState('');
  const [notes, setNotes] = useState('');
  const [success, setSuccess] = useState('');
  const [initiative, setInitiative] = useState('');
  const [helpfulSupport, setHelpfulSupport] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('');
  const [sessionSetting, setSessionSetting] = useState('');
  const [sessionType, setSessionType] = useState('');
  const [observationLocation, setObservationLocation] = useState('');
  const [focusDomains, setFocusDomains] = useState<string[]>([]);
  const [sensoryRegulation, setSensoryRegulation] = useState('');
  const [motorQuality, setMotorQuality] = useState('');
  const [assistanceLevel, setAssistanceLevel] = useState('');
  const [legacyOccupationalSession, setLegacyOccupationalSession] = useState(false);
  const [communicationMode, setCommunicationMode] = useState('');
  const [languageDomains, setLanguageDomains] = useState<string[]>([]);
  const [speechClarity, setSpeechClarity] = useState('');
  const [cueType, setCueType] = useState('');
  const [legacySpeechLanguageSession, setLegacySpeechLanguageSession] = useState(false);
  const [activitySpace, setActivitySpace] = useState('');
  const [motorDomains, setMotorDomains] = useState<string[]>([]);
  const [postureBalance, setPostureBalance] = useState('');
  const [endurance, setEndurance] = useState('');
  const [supportSafety, setSupportSafety] = useState('');
  const [legacyPhysicalTherapySession, setLegacyPhysicalTherapySession] = useState(false);
  const [expressionMediums, setExpressionMediums] = useState<string[]>([]);
  const [frustrationTolerance, setFrustrationTolerance] = useState('');
  const [therapeuticAlliance, setTherapeuticAlliance] = useState('');
  const [sessionTheme, setSessionTheme] = useState('');
  const [legacyEmotionalTherapySession, setLegacyEmotionalTherapySession] = useState(false);
  const [behaviorSetting, setBehaviorSetting] = useState('');
  const [targetBehaviorFrequency, setTargetBehaviorFrequency] = useState('');
  const [instructionCompliance, setInstructionCompliance] = useState('');
  const [replacementBehavior, setReplacementBehavior] = useState('');
  const [promptLevel, setPromptLevel] = useState('');
  const [legacyBehaviorAnalysisSession, setLegacyBehaviorAnalysisSession] = useState(false);
  const [learningSetting, setLearningSetting] = useState('');
  const [executiveFunctioning, setExecutiveFunctioning] = useState('');
  const [appliedAccommodations, setAppliedAccommodations] = useState<string[]>([]);
  const [comprehensionLevel, setComprehensionLevel] = useState('');
  const [socialParticipation, setSocialParticipation] = useState('');
  const [legacyClassTeacherSession, setLegacyClassTeacherSession] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [savedSessionId, setSavedSessionId] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [parentSummary, setParentSummary] = useState("");
  const [persistedObservations, setPersistedObservations] = useState("");
  const [savingParentSummary, setSavingParentSummary] = useState(false);
  const [goalTrackingRecords, setGoalTrackingRecords] = useState<unknown[]>([]);
  const [goalTrackingRecordsLoaded, setGoalTrackingRecordsLoaded] = useState(false);
  const [goalTrackingLoadError, setGoalTrackingLoadError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [engagement, setEngagement] = useState<number>(3);
  const [childGoals, setChildGoals] = useState<AgreedGoal[]>([]);
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [goalStatuses, setGoalStatuses] = useState<Record<string, GoalSessionStatus>>({});

  const [aiLoading, setAiLoading] = useState(false);
  const [originalNotes, setOriginalNotes] = useState<string | null>(null);
  const [aiPrepared, setAiPrepared] = useState(false);

  const readObservationField = (observations: string, label: string): string => {
    const marker = `**${label}:**`;
    const markerStart = observations.indexOf(marker);
    if (markerStart < 0) return "";
    const valueStart = markerStart + marker.length;
    const remaining = observations.slice(valueStart).replace(/^\s*/, "");
    const nextMarker = remaining.search(/\n\*\*[^*\n]+:\*\*/);
    return (nextMarker >= 0 ? remaining.slice(0, nextMarker) : remaining).trim();
  };

  useEffect(() => {
    if (open) {
      setGoalTrackingRecordsLoaded(false);
      setGoalTrackingLoadError(false);
      setOriginalNotes(null);
      setAiPrepared(false);
      setAiLoading(false);
      setSavedSessionId(session?.id || null);
      setJustSaved(false);
      setParentSummary("");
      setSaveError(null);
      setSuccess('');
      setInitiative('');
      setHelpfulSupport('');
      setNextStep('');
      setSessionSetting('');
       setSessionType('');
      setObservationLocation('');
      setFocusDomains([]);
      setSensoryRegulation('');
      setMotorQuality('');
      setAssistanceLevel('');
      setLegacyOccupationalSession(false);
       setCommunicationMode('');
       setLanguageDomains([]);
       setSpeechClarity('');
       setCueType('');
       setLegacySpeechLanguageSession(false);
       setActivitySpace('');
       setMotorDomains([]);
       setPostureBalance('');
       setEndurance('');
       setSupportSafety('');
       setLegacyPhysicalTherapySession(false);
       setExpressionMediums([]);
       setFrustrationTolerance('');
       setTherapeuticAlliance('');
       setSessionTheme('');
       setLegacyEmotionalTherapySession(false);
       setBehaviorSetting('');
       setTargetBehaviorFrequency('');
       setInstructionCompliance('');
       setReplacementBehavior('');
       setPromptLevel('');
       setLegacyBehaviorAnalysisSession(false);
       setLearningSetting('');
       setExecutiveFunctioning('');
       setAppliedAccommodations([]);
       setComprehensionLevel('');
       setSocialParticipation('');
       setLegacyClassTeacherSession(false);
       setProfessionAnswers({});
      const dateObj = session ? new Date(session.date) : new Date();
      setSessionDate(defaultDate || (session ? localDateInput(dateObj) : localDateInput(new Date())));
      setSessionTime(
        session
          ? localTimeInput(dateObj)
          : (defaultTime || localTimeInput(new Date())),
      );
      setWorksheet(session?.worksheet_name || '');

      const obs = session?.observations || "";
       setSessionType(readObservationField(obs, "מסגרת / סוג מפגש"));
      setPersistedObservations(obs);
      setParentSummary(readStoredParentSummary(obs));
      setObservationLocation(readObservationField(obs, "מיקום התצפית"));
        let hydratedProfessionAnswers: Record<string, string | string[]> = {};
        let hasStoredProfessionFields = false;
        if (professionSessionForm) {
          const formFields = getSessionFormFields(professionSessionForm).filter(
            (field) => field.id !== "session_date" && field.id !== "session_time",
          );
          hasStoredProfessionFields = Boolean(
            session &&
              (formFields.some(
                (field) =>
                  field.id !== "notes" && Boolean(readObservationField(obs, field.label)),
              ) ||
                parseWorkedGoalIds(obs).length > 0),
          );
          hydratedProfessionAnswers = Object.fromEntries(
            formFields.map((field) => {
              const storedValue = readObservationField(obs, field.label);
              if (field.id === "notes" && !storedValue && obs && !hasStoredProfessionFields) {
                return [field.id, obs];
              }
              if (field.type === "multi_select") {
                return [
                  field.id,
                  storedValue
                    .split(";")
                    .map((value) => value.trim())
                    .filter(Boolean),
                ];
              }
              return [field.id, storedValue];
            }),
          );
          setProfessionAnswers(hydratedProfessionAnswers);
        }
        setIsFreeTextSessionMode(!hasStoredProfessionFields);
      const storedGoalProgress = parseGoalProgress(obs);

      if (isOccupationalTherapy && session) {
        const storedSessionSetting = readObservationField(obs, "פורמט המפגש");
        const storedFocusDomains = readObservationField(obs, "מוקד העיסוק במפגש");
        const storedSensoryRegulation = readObservationField(obs, "רמת עוררות וויסות חושי");
        const storedMotorQuality = readObservationField(obs, "איכות מוטורית וויסות כוח");
        const storedAssistanceLevel = readObservationField(obs, "רמת תיווך נדרשת");
        const storedSummary = readObservationField(obs, "תיאור המפגש וההתערבות");
        const storedContinuity = readObservationField(obs, "הנחיות ליישום בכיתה / בבית");
        const hasOccupationalTherapyFields = Boolean(
          storedSessionSetting ||
          storedFocusDomains ||
          storedSensoryRegulation ||
          storedMotorQuality ||
          storedAssistanceLevel ||
          storedSummary ||
          storedContinuity,
        );
        if (hasOccupationalTherapyFields) {
          setSessionSetting(storedSessionSetting);
          setFocusDomains(storedFocusDomains.split(";").map((value) => value.trim()).filter(Boolean));
          setSensoryRegulation(storedSensoryRegulation);
          setMotorQuality(storedMotorQuality);
          setAssistanceLevel(storedAssistanceLevel);
          setNotes(storedSummary);
          setNextStep(storedContinuity);
        } else {
          // Older sessions used the generic observation format. Keep the full
          // original text editable in the summary so an OT edit cannot discard it.
          setLegacyOccupationalSession(true);
          setNotes(obs);
        }
      }
       if (isSpeechLanguagePathology && session) {
         const storedSessionSetting = readObservationField(obs, "פורמט המפגש");
         const storedCommunicationMode = readObservationField(obs, "ערוץ תקשורת עיקרי במפגש");
         const storedLanguageDomains = readObservationField(obs, "מוקד שפתי-תקשורתי");
         const storedSpeechClarity = readObservationField(obs, "מובנות הדיבור / דיוק ההפקה");
         const storedCueType = readObservationField(obs, "רמת וסוג הרמז שסייעו");
         const storedSummary = readObservationField(obs, "תיאור המפגש וההתערבות");
         const storedContinuity = readObservationField(obs, "הנחיות להכללה בכיתה / בבית");
         const hasSpeechLanguageFields = Boolean(
           storedSessionSetting ||
           storedCommunicationMode ||
           storedLanguageDomains ||
           storedSpeechClarity ||
           storedCueType ||
           storedSummary ||
           storedContinuity,
         );
         if (hasSpeechLanguageFields) {
           setSessionSetting(storedSessionSetting);
           setCommunicationMode(storedCommunicationMode);
           setLanguageDomains(storedLanguageDomains.split(";").map((value) => value.trim()).filter(Boolean));
           setSpeechClarity(storedSpeechClarity);
           setCueType(storedCueType);
           setNotes(storedSummary);
           setNextStep(storedContinuity);
         } else {
           setLegacySpeechLanguageSession(true);
           setNotes(obs);
         }
       }
       if (isPhysicalTherapy && session) {
         const storedActivitySpace = readObservationField(obs, "מרחב הפעילות");
         const storedMotorDomains = readObservationField(obs, "מוקד מוטורי במפגש");
         const storedPostureBalance = readObservationField(obs, "שליטה תנועתית ויציבות");
         const storedEndurance = readObservationField(obs, "סיבולת ועמידות במאמץ");
         const storedSupportSafety = readObservationField(obs, "רמת תמיכה ובטיחות");
         const storedSummary = readObservationField(obs, "מהלך המפגש והתרגול");
         const storedContinuity = readObservationField(obs, "הנחיות בטיחות והתנהלות לצוות");
         const hasPhysicalTherapyFields = Boolean(
           storedActivitySpace ||
           storedMotorDomains ||
           storedPostureBalance ||
           storedEndurance ||
           storedSupportSafety ||
           storedSummary ||
           storedContinuity,
         );
         if (hasPhysicalTherapyFields) {
           setActivitySpace(storedActivitySpace);
           setMotorDomains(storedMotorDomains.split(";").map((value) => value.trim()).filter(Boolean));
           setPostureBalance(storedPostureBalance);
           setEndurance(storedEndurance);
           setSupportSafety(storedSupportSafety);
           setNotes(storedSummary);
           setNextStep(storedContinuity);
         } else {
           setLegacyPhysicalTherapySession(true);
           setNotes(obs);
         }
       }
       if (isEmotionalTherapy && session) {
         const storedSessionSetting = readObservationField(obs, "פורמט המפגש");
         const storedExpressionMediums = readObservationField(obs, "ערוץ הבעה ומשחק מרכזי");
         const storedFrustrationTolerance = readObservationField(obs, "ויסות רגשי והתמודדות עם גבולות/תסכול");
         const storedTherapeuticAlliance = readObservationField(obs, "איכות הקשר והברית הטיפולית");
         const storedSessionTheme = readObservationField(obs, "תמה מרכזית שעלתה במפגש");
         const storedSummary = readObservationField(obs, "מהלך המפגש ותהליכי עיבוד");
         const storedContinuity = readObservationField(obs, "תובנות ודגשים לתיווך מול הצוות/הורים");
         const hasEmotionalTherapyFields = Boolean(
           storedSessionSetting ||
           storedExpressionMediums ||
           storedFrustrationTolerance ||
           storedTherapeuticAlliance ||
           storedSessionTheme ||
           storedSummary ||
           storedContinuity,
         );
         if (hasEmotionalTherapyFields) {
           setSessionSetting(storedSessionSetting);
           setExpressionMediums(storedExpressionMediums.split(";").map((value) => value.trim()).filter(Boolean));
           setFrustrationTolerance(storedFrustrationTolerance);
           setTherapeuticAlliance(storedTherapeuticAlliance);
           setSessionTheme(storedSessionTheme);
           setNotes(storedSummary);
           setNextStep(storedContinuity);
         } else {
           setLegacyEmotionalTherapySession(true);
           setNotes(obs);
         }
       }
       if (isBehaviorAnalysis && session) {
         const storedBehaviorSetting = readObservationField(obs, "סביבת ההתערבות");
         const storedTargetBehaviorFrequency = readObservationField(obs, "תדירות הופעת התנהגות מאתגרת");
         const storedInstructionCompliance = readObservationField(obs, "היענות להוראות הצוות");
         const storedReplacementBehavior = readObservationField(obs, "שימוש בהתנהגות חילופית");
         const storedPromptLevel = readObservationField(obs, "רמת תיווך נוכחית (Prompt Level)");
         const storedSummary = readObservationField(obs, "תיאור המפגש, אירועים ותגובות");
         const storedContinuity = readObservationField(obs, "הנחיות הפעלה למשלבת / צוות");
         const hasBehaviorAnalysisFields = Boolean(
           storedBehaviorSetting ||
           storedTargetBehaviorFrequency ||
           storedInstructionCompliance ||
           storedReplacementBehavior ||
           storedPromptLevel ||
           storedSummary ||
           storedContinuity,
         );
         if (hasBehaviorAnalysisFields) {
           setBehaviorSetting(storedBehaviorSetting);
           setTargetBehaviorFrequency(storedTargetBehaviorFrequency);
           setInstructionCompliance(storedInstructionCompliance);
           setReplacementBehavior(storedReplacementBehavior);
           setPromptLevel(storedPromptLevel);
           setNotes(storedSummary);
           setNextStep(storedContinuity);
         } else {
           setLegacyBehaviorAnalysisSession(true);
           setNotes(obs);
         }
       }
       if (isClassTeacher && session) {
         const storedLearningSetting = readObservationField(obs, "מסגרת הלמידה");
         const storedExecutiveFunctioning = readObservationField(obs, "התארגנות וניהול למידה");
         const storedAppliedAccommodations = readObservationField(obs, "התאמות והנגשות שיושמו בשיעור");
         const storedComprehensionLevel = readObservationField(obs, "הבנת החומר והתקדמות");
         const storedSocialParticipation = readObservationField(obs, "השתתפות והתנהלות קבוצתית");
         const storedSummary = readObservationField(obs, "מהלך השיעור והתקדמות");
         const storedContinuity = readObservationField(obs, "משימה להמשך / דגש לשיעור הבא");
         const hasClassTeacherFields = Boolean(
           storedLearningSetting ||
           storedExecutiveFunctioning ||
           storedAppliedAccommodations ||
           storedComprehensionLevel ||
           storedSocialParticipation ||
           storedSummary ||
           storedContinuity,
         );
         if (hasClassTeacherFields) {
           setLearningSetting(storedLearningSetting);
           setExecutiveFunctioning(storedExecutiveFunctioning);
           setAppliedAccommodations(storedAppliedAccommodations.split(";").map((value) => value.trim()).filter(Boolean));
           setComprehensionLevel(storedComprehensionLevel);
           setSocialParticipation(storedSocialParticipation);
           setNotes(storedSummary);
           setNextStep(storedContinuity);
         } else {
           setLegacyClassTeacherSession(true);
           setNotes(obs);
         }
       }

      const successMatch = obs.match(/\*\*(?:הצלחה מרכזית במפגש|מה הצליח היום):\*\*\s*([^\n]+)/);
      if (successMatch) setSuccess(successMatch[1].trim());

      const initiativeMatch = obs.match(/\*\*(?:יוזמה או עצמאות שנצפתה|יוזמה ועצמאות):\*\*\s*([^\n]+)/);
      if (initiativeMatch) setInitiative(initiativeMatch[1].trim());

      const supportMatch = obs.match(/\*\*(?:מה עזר להצלחה|תמיכה שעזרה):\*\*\s*([^\n]+)/);
      if (supportMatch) setHelpfulSupport(supportMatch[1].trim());

      const nextStepMatch = obs.match(/\*\*הצעד הקטן הבא:\*\*\s*([^\n]+)/);
      if (nextStepMatch) setNextStep(nextStepMatch[1].trim());

      const engMatch = obs.match(/\*\*רמת מעורבות:\*\*\s*(\d)/);
      setEngagement(engMatch ? parseInt(engMatch[1], 10) : (session?.engagement_level ?? 3));
      const goalsMatch = obs.match(/\*\*מטרות שנעבדו:\*\*\s*([^\n]+)/);
      setSelectedGoals(
        goalsMatch
          ? parseWorkedGoalIds(obs)
          : Array.isArray(session?.goal_areas)
            ? session.goal_areas.filter((id: unknown): id is string => typeof id === 'string')
            : [],
      );
       setGoalStatuses({
         ...storedGoalProgress,
         ...Object.fromEntries(
           parseNotAssessedGoalIds(obs).map((goalId) => [goalId, "not_assessed" as const]),
         ),
       });
      const newSelections: Record<string, string> = {};
      metrics.forEach(m => {
        const match = obs.match(new RegExp(`\\*\\*${m.label}:\\*\\*\\s*([^\\n]+)`));
        if (match) newSelections[m.id] = match[1].trim();
      });
      setSelections(newSelections);
      setExtrasOpen(
        Boolean(
          session && (
            Object.keys(newSelections).length > 0 ||
            session.worksheet_name ||
            successMatch ||
            initiativeMatch ||
            supportMatch
          ),
        ),
      );

        if (!isOccupationalTherapy && !isSpeechLanguagePathology && !isPhysicalTherapy && !isEmotionalTherapy && !isBehaviorAnalysis && !isClassTeacher) {
        const editableObservations = stripSessionSettingLine(obs);
        const notesMatch = editableObservations.split('**מהלך המפגש והערות נוספות:**');
        if (notesMatch.length > 1) {
          setNotes(notesMatch[1].trim());
        } else {
          const lastMetric = metrics[metrics.length - 1].label;
          const parts = editableObservations.split(`**${lastMetric}:**`);
          if (parts.length > 1) {
            setNotes(
              parts[1]
                .split('\n')
                .slice(1)
                .filter((l: string) =>
                  !l.startsWith('**רמת מעורבות:**') &&
                  !l.startsWith('**מטרות שנעבדו:**') &&
                  !l.startsWith('**הצלחה מרכזית במפגש:**') &&
                  !l.startsWith('**מה הצליח היום:**') &&
                  !l.startsWith('**יוזמה או עצמאות שנצפתה:**') &&
                  !l.startsWith('**יוזמה ועצמאות:**') &&
                  !l.startsWith('**מה עזר להצלחה:**') &&
                  !l.startsWith('**תמיכה שעזרה:**') &&
                  !l.startsWith('**הצעד הקטן הבא:**'),
                )
                .join('\n')
                .trim(),
            );
          } else {
            setNotes(editableObservations && !editableObservations.includes('**') ? editableObservations : '');
          }
        }
      }
      // Keep older structured notes intact when they are opened in the new
      // free-text editor. The therapist can then edit the complete original.
      setNotes(
        professionSessionForm
          ? String(hydratedProfessionAnswers.notes || "")
          : stripSessionSettingLine(stripGeneratedMetricLines(stripWorkedGoalMarker(obs))),
      );

      const fetchGoals = async () => {
        try {
          const childQuery = supabase.from('children').select('yearly_goals').eq('id', childId).single();
          const reportQuery = suppliedAgreedGoalsRef.current
            ? Promise.resolve({ data: null, error: null })
            : supabase.from('ai_reports')
                .select('id, content')
                .eq('child_id', childId)
                .eq('type', 'iep')
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
          const [childResult, reportResult] = await Promise.all([childQuery, reportQuery]);
          if (childResult.error || !childResult.data) throw childResult.error || new Error("Child tracking data unavailable");
          const storedGoals = Array.isArray(childResult.data?.yearly_goals)
            ? childResult.data.yearly_goals
            : [];
          setGoalTrackingRecords(storedGoals);
          setGoalTrackingRecordsLoaded(true);
          const latestSuppliedAgreedGoals = suppliedAgreedGoalsRef.current;
          if (latestSuppliedAgreedGoals) {
            setChildGoals([...latestSuppliedAgreedGoals]);
            if (
              !session &&
              initialSelectedGoalId &&
              latestSuppliedAgreedGoals.some((goal) => goal.id === initialSelectedGoalId)
            ) {
              setSelectedGoals([initialSelectedGoalId]);
              setGoalStatuses({
                [initialSelectedGoalId]: initialGoalStatus || "in_progress",
              });
            }
            return;
          }
          const reportContent = reportResult.data?.content as Record<string, unknown> | null;
          const reportGoals = normalizeAgreedGoals(reportContent?.goals, {
            idPrefix: `iep-${reportResult.data?.id || childId}`,
            defaultProfession: profession || undefined,
            sourceLabel: "תל״א אישית",
          });
          const childGoalsFallback = normalizeAgreedGoals(childResult.data?.yearly_goals, {
            idPrefix: `child-${childId}`,
            defaultProfession: profession || undefined,
            sourceLabel: "מטרות בתיק",
          });
          const availableGoals = reportGoals.length ? reportGoals : childGoalsFallback;
          setChildGoals(availableGoals);
          if (
            !session &&
            initialSelectedGoalId &&
            availableGoals.some((goal) => goal.id === initialSelectedGoalId)
          ) {
            setSelectedGoals([initialSelectedGoalId]);
            setGoalStatuses({
              [initialSelectedGoalId]: initialGoalStatus || "in_progress",
            });
          }
        } catch (e) {
          setGoalTrackingLoadError(true);
          console.error("[SessionDialog] Error loading child goals:", e);
        }
      };
      void fetchGoals();
    }
  }, [open, session, childId, defaultDate, defaultTime, profession, initialSelectedGoalId, initialGoalStatus, isOccupationalTherapy, isSpeechLanguagePathology, isPhysicalTherapy, isEmotionalTherapy, isBehaviorAnalysis, isClassTeacher]);

  useEffect(() => {
    if (!open || !suppliedAgreedGoals) return;
    setChildGoals([...suppliedAgreedGoals]);
    if (
      !session &&
      initialSelectedGoalId &&
      suppliedAgreedGoals.some((goal) => goal.id === initialSelectedGoalId)
    ) {
      setSelectedGoals((current) =>
        current.includes(initialSelectedGoalId) ? current : [initialSelectedGoalId],
      );
      setGoalStatuses((current) =>
        current[initialSelectedGoalId]
          ? current
          : { ...current, [initialSelectedGoalId]: initialGoalStatus || "in_progress" },
      );
    }
  }, [open, session, suppliedAgreedGoals, initialSelectedGoalId, initialGoalStatus]);

  const handleSelect = (id: string, value: string) => {
    setSelections(prev => ({ ...prev, [id]: value }));
  };

  const handleProfessionAnswerChange = (
    fieldId: string,
    value: string | string[],
  ) => {
    setProfessionAnswers((current) => ({ ...current, [fieldId]: value }));
    if (fieldId === "notes") {
      setNotes(Array.isArray(value) ? value.join("; ") : value);
    }
  };

  const handleDocumentationModeChange = (nextIsFreeText: boolean) => {
    if (nextIsFreeText === isFreeTextSessionMode) return;
    if (nextIsFreeText) {
      setNotes(String(professionAnswers.notes || notes));
    } else {
      setProfessionAnswers((current) => ({ ...current, notes }));
    }
    setOriginalNotes(null);
    setAiPrepared(false);
    setIsFreeTextSessionMode(nextIsFreeText);
  };

  const toggleProfessionGoal = (goalId: string) => {
    if (selectedGoals.includes(goalId)) {
      setSelectedGoals(selectedGoals.filter((id) => id !== goalId));
      setGoalStatuses((current) => {
        const next = { ...current };
        delete next[goalId];
        return next;
      });
      return;
    }
    setSelectedGoals([...selectedGoals, goalId]);
    setGoalStatuses((current) => ({
      ...current,
      [goalId]: current[goalId] || "in_progress",
    }));
  };

  const addTag = (tag: string) => {
    setNotes(prev => prev ? `${prev}, ${tag}` : tag);
  };
  const addClinicalTag = (tag: string) => {
    setNotes((current) => appendClinicalTag(current, tag));
  };

  const toggleFocusDomain = (domain: string) => {
    setFocusDomains((current) =>
      current.includes(domain)
        ? current.filter((value) => value !== domain)
        : [...current, domain],
    );
  };

  const toggleLanguageDomain = (domain: string) => {
    setLanguageDomains((current) =>
      current.includes(domain)
        ? current.filter((value) => value !== domain)
        : [...current, domain],
    );
  };

  const toggleMotorDomain = (domain: string) => {
    setMotorDomains((current) =>
      current.includes(domain)
        ? current.filter((value) => value !== domain)
        : [...current, domain],
    );
  };

  const toggleExpressionMedium = (medium: string) => {
    setExpressionMediums((current) =>
      current.includes(medium)
        ? current.filter((value) => value !== medium)
        : [...current, medium],
    );
  };

  const toggleAppliedAccommodation = (accommodation: string) => {
    setAppliedAccommodations((current) =>
      current.includes(accommodation)
        ? current.filter((value) => value !== accommodation)
        : [...current, accommodation],
    );
  };

  const hasAnyInput = notes.trim().length > 0;

  const hasOccupationalTherapyInput = Boolean(
    sessionSetting ||
    focusDomains.length > 0 ||
    sensoryRegulation ||
    motorQuality ||
    assistanceLevel ||
    notes.trim() ||
    nextStep.trim(),
  );
  const hasSpeechLanguageInput = Boolean(
    sessionSetting ||
    communicationMode ||
    languageDomains.length > 0 ||
    speechClarity ||
    cueType ||
    notes.trim() ||
    nextStep.trim(),
  );
  const hasPhysicalTherapyInput = Boolean(
    activitySpace ||
    motorDomains.length > 0 ||
    postureBalance ||
    endurance ||
    supportSafety ||
    notes.trim() ||
    nextStep.trim(),
  );
  const hasEmotionalTherapyInput = Boolean(
    sessionSetting ||
    expressionMediums.length > 0 ||
    frustrationTolerance ||
    therapeuticAlliance ||
    sessionTheme.trim() ||
    notes.trim() ||
    nextStep.trim(),
  );
  const hasBehaviorAnalysisInput = Boolean(
    behaviorSetting ||
    targetBehaviorFrequency ||
    instructionCompliance ||
    replacementBehavior ||
    promptLevel ||
    notes.trim() ||
    nextStep.trim(),
  );
  const hasClassTeacherInput = Boolean(
    learningSetting ||
    executiveFunctioning ||
    appliedAccommodations.length > 0 ||
    comprehensionLevel ||
    socialParticipation ||
    notes.trim() ||
    nextStep.trim(),
  );
  const hasProfessionSessionInput = Boolean(
    Object.values(professionAnswers).some((value) =>
      Array.isArray(value)
        ? value.length > 0
        : typeof value === "string" && value.trim().length > 0,
    ) || selectedGoals.length > 0,
  );
  const hasInput = isFreeTextSessionMode
    ? hasAnyInput
    : professionSessionForm
    ? hasProfessionSessionInput
    : isOccupationalTherapy
    ? hasOccupationalTherapyInput
    : isSpeechLanguagePathology
      ? hasSpeechLanguageInput
      : isPhysicalTherapy
        ? hasPhysicalTherapyInput
        : isEmotionalTherapy
          ? hasEmotionalTherapyInput
          : isBehaviorAnalysis
            ? hasBehaviorAnalysisInput
            : isClassTeacher
              ? hasClassTeacherInput
              : hasAnyInput;
  const quickMetricValues = {
    ...selections,
  };
  const getProfessionSessionFields = (
    form: NonNullable<typeof professionSessionForm>,
  ): Record<string, string | string[]> => {
    const goalDescriptions = childGoals
      .filter((goal) => selectedGoals.includes(goal.id))
      .map((goal) => goal.description)
      .filter(Boolean);

    const entries: Array<[string, string | string[]]> = [];
    for (const field of getSessionFormFields(form)) {
      if (field.id === "session_date" || field.id === "session_time") continue;
      if (field.id === "worked_goals") {
        if (goalDescriptions.length > 0) {
          entries.push([field.label, goalDescriptions]);
        }
        continue;
      }
      const value = professionAnswers[field.id];
      if (Array.isArray(value)) {
        if (value.length > 0) entries.push([field.label, value]);
      } else if (typeof value === "string" && value.trim()) {
        entries.push([field.label, value.trim()]);
      }
    }
    return Object.fromEntries(entries);
  };

  const getStructuredSessionDraftFields = (): Record<string, string | string[]> => {
    if (professionSessionForm && !isFreeTextSessionMode) {
      return getProfessionSessionFields(professionSessionForm);
    }

    const fields: Record<string, string | string[]> = {};
    const add = (label: string, value: string | string[] | undefined) => {
      if (Array.isArray(value)) {
        const clean = value.map((item) => item.trim()).filter(Boolean);
        if (clean.length) fields[label] = clean;
      } else if (typeof value === "string" && value.trim()) {
        fields[label] = value.trim();
      }
    };

    if (isOccupationalTherapy) {
      add("פורמט המפגש", sessionSetting);
      add("מוקד העיסוק במפגש", focusDomains);
      add("רמת עוררות וויסות חושי", sensoryRegulation);
      add("איכות מוטורית וויסות כוח", motorQuality);
      add("רמת תיווך נדרשת", assistanceLevel);
    } else if (isSpeechLanguagePathology) {
      add("פורמט המפגש", sessionSetting);
      add("ערוץ תקשורת עיקרי במפגש", communicationMode);
      add("מוקד שפתי-תקשורתי", languageDomains);
      add("מובנות הדיבור / דיוק ההפקה", speechClarity);
      add("רמת וסוג הרמז שסייעו", cueType);
    } else if (isPhysicalTherapy) {
      add("מרחב הפעילות", activitySpace);
      add("מוקד מוטורי במפגש", motorDomains);
      add("שליטה תנועתית ויציבות", postureBalance);
      add("סיבולת ועמידות במאמץ", endurance);
      add("רמת תמיכה ובטיחות", supportSafety);
    } else if (isEmotionalTherapy) {
      add("פורמט המפגש", sessionSetting);
      add("ערוץ הבעה ומשחק מרכזי", expressionMediums);
      add("ויסות רגשי והתמודדות עם גבולות/תסכול", frustrationTolerance);
      add("איכות הקשר והברית הטיפולית", therapeuticAlliance);
      add("תמה מרכזית שעלתה במפגש", sessionTheme);
    } else if (isBehaviorAnalysis) {
      add("סביבת ההתערבות", behaviorSetting);
      add("תדירות הופעת התנהגות מאתגרת", targetBehaviorFrequency);
      add("היענות להוראות הצוות", instructionCompliance);
      add("שימוש בהתנהגות חילופית", replacementBehavior);
      add("רמת תיווך נוכחית", promptLevel);
    } else if (isClassTeacher) {
      add("מסגרת הלמידה", learningSetting);
      add("התארגנות וניהול למידה", executiveFunctioning);
      add("התאמות והנגשות שיושמו בשיעור", appliedAccommodations);
      add("הבנת החומר והתקדמות", comprehensionLevel);
      add("השתתפות והתנהלות קבוצתית", socialParticipation);
    } else {
      for (const metric of metrics) add(metric.label, selections[metric.id]);
    }

    return fields;
  };

  const handleComposeReport = async () => {
    const sourceNotes = (
      professionSessionForm && !isFreeTextSessionMode
        ? String(professionAnswers.notes || "")
        : notes
    ).trim();
    if (!hasInput) {
      showError("הזינו נקודות או שדות מפגש כדי לסדר ב-AI");
      return;
    }
    setAiLoading(true);
    try {
      const sessionFields = getStructuredSessionDraftFields();
      const sessionDraft = {
        ...buildSessionNoteDraftContext(
          sourceNotes,
          childGoals
            .filter((goal) => selectedGoals.includes(goal.id))
            .map((goal) => goal.description),
          sessionSetting || sessionType,
        ),
        ...(Object.keys(sessionFields).length ? { sessionFields } : {}),
        ...(worksheet.trim() ? { worksheet: worksheet.trim() } : {}),
        ...(success.trim() ? { success: success.trim() } : {}),
        ...(initiative.trim() ? { initiative: initiative.trim() } : {}),
        ...(helpfulSupport.trim() ? { helpfulSupport: helpfulSupport.trim() } : {}),
        ...(nextStep.trim() ? { nextStep: nextStep.trim() } : {}),
        ...(observationLocation.trim()
          ? { observationLocation: observationLocation.trim() }
          : {}),
      };
      const { data, error } = await invokeSmartContent({
        type: "session_note_improvement",
        childId,
        sessionDraft,
      });

      if (error || !data?.data?.note) {
        showError(error?.message || "ניסוח הדיווח נכשל, אנא נסה שוב");
      } else {
        if (originalNotes === null) setOriginalNotes(sourceNotes);
        if (professionSessionForm && !isFreeTextSessionMode) {
          setProfessionAnswers((current) => ({ ...current, notes: data.data.note }));
        }
        setNotes(data.data.note);
        if (professionSessionForm && isFreeTextSessionMode) {
          setProfessionAnswers((current) => ({ ...current, notes: data.data.note }));
        }
        setAiPrepared(true);
        showSuccess("ה-AI סידר את התיעוד. עברו על הנוסח ובחרו אם לשמור או לערוך עוד.");
      }
    } catch (e: any) {
      showError(e?.message || "ניסוח הדיווח נכשל");
    } finally {
      setAiLoading(false);
    }
  };

  const handleRevertNotes = () => {
    if (originalNotes !== null) {
      if (professionSessionForm && !isFreeTextSessionMode) {
        setProfessionAnswers((current) => ({ ...current, notes: originalNotes }));
      }
      setNotes(originalNotes);
      if (professionSessionForm && isFreeTextSessionMode) {
        setProfessionAnswers((current) => ({ ...current, notes: originalNotes }));
      }
      setOriginalNotes(null);
      setAiPrepared(false);
    }
  };

  const handleCopyParentSummary = async () => {
    try {
      await copySessionMessage(parentSummary);
      showSuccess("ההודעה הועתקה");
    } catch {
      showError("לא ניתן להעתיק את ההודעה. אפשר לסמן ולהעתיק אותה ידנית.");
    }
  };

  const handleOpenWhatsApp = () => {
    if (!parentSummary.trim()) return;
    window.open(buildWhatsAppShareUrl(parentSummary), "_blank", "noopener,noreferrer");
  };

  const handleSaveParentSummary = async () => {
    if (!savedSessionId || !parentSummary.trim() || session?.is_locked || savingParentSummary) return;
    setSavingParentSummary(true);
    const nextObservations = withStoredParentSummary(persistedObservations, parentSummary);
    try {
      const { data, error } = await supabase
        .from("sessions")
        .update({ observations: nextObservations })
        .eq("id", savedSessionId)
        .eq("child_id", childId)
        .eq("is_locked", false)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Session is locked or unavailable");
      setPersistedObservations(nextObservations);
      showSuccess("סיכום ההורים נשמר בתיעוד המפגש");
      onSuccess();
    } catch (error) {
      console.error("[SessionDialog] parent summary save failed", error);
      showError("לא הצלחנו לשמור את סיכום ההורים. אפשר לנסות שוב.");
    } finally {
      setSavingParentSummary(false);
    }
  };

  const buildObservations = () => {
    if (isFreeTextSessionMode) {
      const retainedProfessionFields = professionSessionForm
        ? Object.entries(getProfessionSessionFields(professionSessionForm))
            .filter(([label]) =>
              label !==
              getSessionFormFields(professionSessionForm).find((field) => field.id === "notes")
                ?.label,
            )
            .map(([label, value]) =>
              `**${label}:** ${Array.isArray(value) ? value.join("; ") : value}`,
            )
        : [];
      return [
        sessionType ? `**מסגרת / סוג מפגש:** ${sessionType}` : "",
        notes.trim(),
        ...retainedProfessionFields,
      ].filter(Boolean).join("\n");
    }
    if (professionSessionForm) {
      const lines = Object.entries(getProfessionSessionFields(professionSessionForm)).map(
        ([label, value]) =>
          `**${label}:**${
            Array.isArray(value)
              ? ` ${value.join("; ")}`
              : label.includes("תיאור") || label.includes("מהלך")
                ? `\n${value}`
                : ` ${value}`
          }`,
      );
      return lines.join("\n");
    }
    if (isOccupationalTherapy) {
      let formattedObservations = [
        `**פורמט המפגש:** ${sessionSetting || 'לא צוין'}`,
        `**מוקד העיסוק במפגש:** ${focusDomains.length > 0 ? focusDomains.join('; ') : 'לא צוין'}`,
        `**רמת עוררות וויסות חושי:** ${sensoryRegulation || 'לא צוין'}`,
        `**איכות מוטורית וויסות כוח:** ${motorQuality || 'לא צוין'}`,
        `**רמת תיווך נדרשת:** ${assistanceLevel || 'לא צוין'}`,
        `**תיאור המפגש וההתערבות:**${notes.trim() ? `\n${notes.trim()}` : ' לא צוין'}`,
      ].join('\n');
      if (nextStep.trim()) {
        formattedObservations += `\n**הנחיות ליישום בכיתה / בבית:** ${nextStep.trim()}`;
      }
      return formattedObservations;
    }
    if (isSpeechLanguagePathology) {
      let formattedObservations = [
        `**פורמט המפגש:** ${sessionSetting || 'לא צוין'}`,
        `**ערוץ תקשורת עיקרי במפגש:** ${communicationMode || 'לא צוין'}`,
        `**מוקד שפתי-תקשורתי:** ${languageDomains.length > 0 ? languageDomains.join('; ') : 'לא צוין'}`,
        `**מובנות הדיבור / דיוק ההפקה:** ${speechClarity || 'לא צוין'}`,
        `**רמת וסוג הרמז שסייעו:** ${cueType || 'לא צוין'}`,
        `**תיאור המפגש וההתערבות:**${notes.trim() ? `\n${notes.trim()}` : ' לא צוין'}`,
      ].join('\n');
      if (nextStep.trim()) {
        formattedObservations += `\n**הנחיות להכללה בכיתה / בבית:** ${nextStep.trim()}`;
      }
      return formattedObservations;
    }
    if (isPhysicalTherapy) {
      let formattedObservations = [
        `**מרחב הפעילות:** ${activitySpace || 'לא צוין'}`,
        `**מוקד מוטורי במפגש:** ${motorDomains.length > 0 ? motorDomains.join('; ') : 'לא צוין'}`,
        `**שליטה תנועתית ויציבות:** ${postureBalance || 'לא צוין'}`,
        `**סיבולת ועמידות במאמץ:** ${endurance || 'לא צוין'}`,
        `**רמת תמיכה ובטיחות:** ${supportSafety || 'לא צוין'}`,
        `**מהלך המפגש והתרגול:**${notes.trim() ? `\n${notes.trim()}` : ' לא צוין'}`,
      ].join('\n');
      if (nextStep.trim()) {
        formattedObservations += `\n**הנחיות בטיחות והתנהלות לצוות:** ${nextStep.trim()}`;
      }
      return formattedObservations;
    }
    if (isEmotionalTherapy) {
      let formattedObservations = [
        `**פורמט המפגש:** ${sessionSetting || 'לא צוין'}`,
        `**ערוץ הבעה ומשחק מרכזי:** ${expressionMediums.length > 0 ? expressionMediums.join('; ') : 'לא צוין'}`,
        `**ויסות רגשי והתמודדות עם גבולות/תסכול:** ${frustrationTolerance || 'לא צוין'}`,
        `**איכות הקשר והברית הטיפולית:** ${therapeuticAlliance || 'לא צוין'}`,
        `**תמה מרכזית שעלתה במפגש:** ${sessionTheme.trim() || 'לא צוין'}`,
        `**מהלך המפגש ותהליכי עיבוד:**${notes.trim() ? `\n${notes.trim()}` : ' לא צוין'}`,
      ].join('\n');
      if (nextStep.trim()) {
        formattedObservations += `\n**תובנות ודגשים לתיווך מול הצוות/הורים:** ${nextStep.trim()}`;
      }
      return formattedObservations;
    }
    if (isBehaviorAnalysis) {
      let formattedObservations = [
        `**סביבת ההתערבות:** ${behaviorSetting || 'לא צוין'}`,
        `**תדירות הופעת התנהגות מאתגרת:** ${targetBehaviorFrequency || 'לא צוין'}`,
        `**היענות להוראות הצוות:** ${instructionCompliance || 'לא צוין'}`,
        `**שימוש בהתנהגות חילופית:** ${replacementBehavior || 'לא צוין'}`,
        `**רמת תיווך נוכחית (Prompt Level):** ${promptLevel || 'לא צוין'}`,
        `**תיאור המפגש, אירועים ותגובות:**${notes.trim() ? `\n${notes.trim()}` : ' לא צוין'}`,
      ].join('\n');
      if (nextStep.trim()) {
        formattedObservations += `\n**הנחיות הפעלה למשלבת / צוות:** ${nextStep.trim()}`;
      }
      return formattedObservations;
    }
    if (isClassTeacher) {
      let formattedObservations = [
        `**מסגרת הלמידה:** ${learningSetting || 'לא צוין'}`,
        `**התארגנות וניהול למידה:** ${executiveFunctioning || 'לא צוין'}`,
        `**התאמות והנגשות שיושמו בשיעור:** ${appliedAccommodations.length > 0 ? appliedAccommodations.join('; ') : 'לא צוין'}`,
        `**הבנת החומר והתקדמות:** ${comprehensionLevel || 'לא צוין'}`,
        `**השתתפות והתנהלות קבוצתית:** ${socialParticipation || 'לא צוין'}`,
        `**מהלך השיעור והתקדמות:**${notes.trim() ? `\n${notes.trim()}` : ' לא צוין'}`,
      ].join('\n');
      if (nextStep.trim()) {
        formattedObservations += `\n**משימה להמשך / דגש לשיעור הבא:** ${nextStep.trim()}`;
      }
      return formattedObservations;
    }

    let formattedObservations = metrics
      .map(m => `**${m.label}:** ${selections[m.id] || 'לא צוין'}`)
      .join('\n');

    if (observationLocation.trim()) {
      formattedObservations += `\n**מיקום התצפית:** ${observationLocation.trim()}`;
    }
    formattedObservations += `\n**רמת מעורבות:** ${engagement}/5`;
    if (success.trim()) formattedObservations += `\n**הצלחה מרכזית במפגש:** ${success.trim()}`;
    if (initiative.trim()) formattedObservations += `\n**יוזמה או עצמאות שנצפתה:** ${initiative.trim()}`;
    if (helpfulSupport.trim()) formattedObservations += `\n**מה עזר להצלחה:** ${helpfulSupport.trim()}`;
    if (nextStep.trim()) formattedObservations += `\n**הצעד הקטן הבא:** ${nextStep.trim()}`;

    if (notes.trim()) {
      formattedObservations += `\n\n**מהלך המפגש והערות נוספות:**\n${notes}`;
    }
    return formattedObservations;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    if (isFreeTextSessionMode && !notes.trim()) {
      showError("כתוב/י בקצרה מה היה במפגש");
      return;
    }
    if (!sessionDate || !sessionTime) {
      showError("אנא הזן תאריך ושעה תקינים");
      return;
    }
    const parsedDateTime = new Date(`${sessionDate}T${sessionTime}`);
    if (isNaN(parsedDateTime.getTime())) {
      showError("התאריך או השעה שהוזנו אינם תקינים");
      return;
    }
    if (session?.is_locked) {
      showError("המפגש נעול ולא ניתן לערוך אותו");
      return;
    }
    if (!isFreeTextSessionMode && professionSessionForm) {
      const missingRequiredField = getSessionFormFields(professionSessionForm).find(
        (field) => {
          if (!field.required || field.id === "session_date" || field.id === "session_time") {
            return false;
          }
          if (field.id === "worked_goals") {
            return childGoals.length > 0 && selectedGoals.length === 0;
          }
          const value = professionAnswers[field.id];
          return Array.isArray(value)
            ? value.length === 0
            : typeof value !== "string" || !value.trim();
        },
      );
      if (missingRequiredField) {
        showError(`יש למלא את שדה החובה: ${missingRequiredField.label}`);
        return;
      }
    }
    if (!isFreeTextSessionMode && !professionSessionForm && isOccupationalTherapy && !legacyOccupationalSession && (
      !sessionSetting ||
      focusDomains.length === 0 ||
      !sensoryRegulation ||
      !motorQuality ||
      !assistanceLevel ||
      !notes.trim()
    )) {
      showError("יש למלא את כל שדות החובה של תיעוד ריפוי בעיסוק");
      return;
    }
    if (!isFreeTextSessionMode && !professionSessionForm && isSpeechLanguagePathology && !legacySpeechLanguageSession && (
      !sessionSetting ||
      !communicationMode ||
      languageDomains.length === 0 ||
      !speechClarity ||
      !cueType ||
      !notes.trim()
    )) {
      showError("יש למלא את כל שדות החובה של תיעוד קלינאות תקשורת");
      return;
    }
    if (!isFreeTextSessionMode && !professionSessionForm && isPhysicalTherapy && !legacyPhysicalTherapySession && (
      !activitySpace ||
      motorDomains.length === 0 ||
      !postureBalance ||
      !endurance ||
      !supportSafety ||
      !notes.trim()
    )) {
      showError("יש למלא את כל שדות החובה של תיעוד פיזיותרפיה");
      return;
    }
    if (!isFreeTextSessionMode && !professionSessionForm && isEmotionalTherapy && !legacyEmotionalTherapySession && (
      !sessionSetting ||
      expressionMediums.length === 0 ||
      !frustrationTolerance ||
      !therapeuticAlliance ||
      !notes.trim()
    )) {
      showError("יש למלא את כל שדות החובה של תיעוד טיפול רגשי");
      return;
    }
    if (!isFreeTextSessionMode && !professionSessionForm && isBehaviorAnalysis && !legacyBehaviorAnalysisSession && (
      !behaviorSetting ||
      !targetBehaviorFrequency ||
      !instructionCompliance ||
      !replacementBehavior ||
      !promptLevel ||
      !notes.trim()
    )) {
      showError("יש למלא את כל שדות החובה של תיעוד ניתוח התנהגות");
      return;
    }
    if (!isFreeTextSessionMode && !professionSessionForm && isClassTeacher && !legacyClassTeacherSession && (
      !learningSetting ||
      !executiveFunctioning ||
      appliedAccommodations.length === 0 ||
      !comprehensionLevel ||
      !socialParticipation ||
      !notes.trim()
    )) {
      showError("יש למלא את כל שדות החובה של תיעוד חינוך מיוחד");
      return;
    }

    const approvedGoals = normalizeApprovedGoals(childGoals);
    const goalValidation = validateGoalProgressUpdates(approvedGoals, selectedGoals, goalStatuses);
    if (!goalValidation.ok) {
      showError(goalValidation.error);
      return;
    }
    if (goalValidation.updates.length > 0 && !goalTrackingRecordsLoaded) {
      showError("לא ניתן לטעון את מעקב המטרות כרגע. המפגש לא נשמר כדי למנוע דריסת נתונים.");
      return;
    }

    setLoading(true);
    const goalUpdates = goalValidation.updates;
    const progressStatusLines = formatGoalProgressLines(goalUpdates)
      .split("\n")
      .filter((line) => line && !line.startsWith("**מטרות שנעבדו:**"));
    const selectedGoalDescriptions = childGoals
      .filter((goal) => selectedGoals.includes(goal.id))
      .map((goal) => goal.description);
    const metricLines = isFreeTextSessionMode
      ? SESSION_CHART_METRICS.flatMap((metric) => {
          const value = quickMetricValues[metric.id];
          return value ? [`**${metric.label}:** ${value}`] : [];
        })
      : [];
    const nextParentSummary = buildParentSessionMessage({
      childName,
      goals: childGoals
        .filter((goal) => selectedGoals.includes(goal.id) && goalStatuses[goal.id] !== "not_assessed")
        .map((goal) => ({
          description: goal.description,
          status: goalUpdates.find((update) => update.goalId === goal.id)?.status || "in_progress",
        })),
      metrics: quickMetricValues,
      nextStep,
      sessionDescription: notes,
    });
    const formattedObservations = withStoredParentSummary([
      buildObservations(),
      ...metricLines,
      formatWorkedGoalIds(selectedGoals),
      formatNotAssessedGoalIds(
        selectedGoals.filter((goalId) => goalStatuses[goalId] === "not_assessed"),
      ),
      isFreeTextSessionMode && selectedGoalDescriptions.length
        ? `**מטרות מוסכמות:** ${selectedGoalDescriptions.join(" · ")}`
        : "",
      ...progressStatusLines,
    ].filter(Boolean).join('\n'), nextParentSummary);
    const combinedDateTime = parsedDateTime.toISOString();
    const existingId = session?.id || savedSessionId;
    try {
      let sessionId = existingId;
      if (sessionId) {
        const { data: updatedSession, error } = await supabase
          .from('sessions')
          .update({
            observations: formattedObservations,
            worksheet_name: worksheet,
            date: combinedDateTime,
          })
          .eq('id', sessionId)
          .eq('child_id', childId)
          .eq('is_locked', false)
          .select('id')
          .maybeSingle();
        if (error) throw error;
        if (!updatedSession) throw new Error("Session was locked or no longer belongs to this child");
      } else {
        // The occurrence ID provides an idempotency key for this calendar
        // action. Concurrent tabs/retries cannot create a second clinical note.
        sessionId = calendarOccurrenceId || crypto.randomUUID();
        const { error } = await supabase
          .from('sessions')
          .insert([{
            id: sessionId,
            child_id: childId,
            observations: formattedObservations,
            worksheet_name: worksheet,
            date: combinedDateTime,
            ...(calendarOccurrenceId ? { calendar_occurrence_id: calendarOccurrenceId } : {}),
            ...(calendarEventId ? { calendar_event_id: calendarEventId } : {}),
          }]);
        // A successful insert may legitimately return no row data, but an
        // error is never a successful save (including PostgREST's empty
        // RETURNING errors). Keep all follow-up writes and callbacks behind
        // this check so the form remains editable when persistence fails.
        if (error) throw error;
      }

      if (goalUpdates.length > 0) {
        const updatedGoals = mergeGoalProgressIntoTrackingGoals(goalTrackingRecords, approvedGoals, goalUpdates);
        const { error: goalsError } = await supabase
          .from('children')
          .update({ yearly_goals: updatedGoals })
          .eq('id', childId);
        if (goalsError) {
          showError("המפגש נשמר, אך עדכון סטטוס המטרות נכשל");
        } else {
          setGoalTrackingRecords(updatedGoals);
        }
      }

      setPersistedObservations(formattedObservations);
      setParentSummary(nextParentSummary);
      setSavedSessionId(sessionId);
      setJustSaved(true);
      showSuccess(existingId ? "המפגש עודכן בהצלחה" : "המפגש תועד בהצלחה");
      onSuccess();

      if (!existingId) {
        void supabase
          .from('sessions')
          .select('*', { count: 'exact', head: true })
          .eq('child_id', childId)
          .then(({ count }) => {
            if ((count || 0) >= 3) {
              invokeSmartContent({
                type: "progress_check",
                childId,
              }).catch((err) => console.log("Background AI call:", err));
            }
          });
      }
    } catch (error: any) {
      console.error("[SessionDialog] save failed", error);
      const errorMessage = error?.message || error?.code || "";
      const message = isEmptyReturningError(errorMessage)
        ? "לא ניתן לאשר שהמפגש נשמר. נסה שוב."
        : "שגיאה בשמירת המפגש. בדוק את החיבור ונסה שוב.";
      setSaveError(message);
      showError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleLockSaved = async () => {
    if (!savedSessionId) return;
    setLocking(true);
    const { error } = await supabase
      .from('sessions')
      .update({ is_locked: true })
      .eq('id', savedSessionId)
      .eq('child_id', childId)
      .eq('is_locked', false);
    if (error) {
      showError("שגיאה בנעילת המפגש");
    } else {
      showSuccess('המפגש ננעל — סיימת את היום עם הילד');
      onSuccess();
      setOpen(false);
    }
    setLocking(false);
  };

  const closeDialog = (next: boolean) => {
    setOpen(next);
    if (!next) setSavedSessionId(session?.id || null);
  };

  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      {controlledOpen === undefined ? (
        <DialogTrigger asChild>
          {trigger || (
            isEdit
              ? <Button data-testid={`button-edit-session-${session?.id}`} variant="ghost" size="icon" className="h-6 w-6 text-slate-300 hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity"><Pencil className="w-3 h-3" /></Button>
              : <Button className="gap-2 text-xs md:text-sm"><Plus className="w-4 h-4" />מפגש חדש</Button>
          )}
        </DialogTrigger>
      ) : null}
      <DialogContent className="session-dialog-content w-[95vw] sm:max-w-[550px] max-h-[90dvh] overflow-y-auto overscroll-contain p-0" dir="rtl">
        <div className="p-4 md:p-6 space-y-4 md:space-y-6">
          <DialogHeader>
               <DialogTitle className="min-w-0 break-words pe-12 text-xl md:text-2xl font-bold text-right flex items-start gap-2">
               <ClipboardList className="shrink-0 text-primary" />
               <span className="min-w-0 break-words">
                 {isOccupationalTherapy
                   ? `${occupationalTherapyForm?.title}: ${childName}`
                   : isSpeechLanguagePathology
                     ? `${speechLanguageForm?.title}: ${childName}`
                     : isPhysicalTherapy
                       ? `${physicalTherapyForm?.title}: ${childName}`
                       : isEmotionalTherapy
                         ? `${emotionalTherapyForm?.title}: ${childName}`
                         : isBehaviorAnalysis
                           ? `${behaviorAnalysisForm?.title}: ${childName}`
                           : isClassTeacher
                             ? `${classTeacherForm?.title}: ${childName}`
                             : (isEdit ? `עריכת תיעוד: ${childName}` : `תיעוד מפגש: ${childName}`)}
               </span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6">
             {!isEdit && <LastSessionContextHint context={lastSessionContext} />}
            <div className="grid min-w-0 grid-cols-1 gap-3 bg-slate-50 p-3 md:grid-cols-2 md:gap-4 md:p-4 rounded-2xl border border-slate-100">
              <div className="min-w-0 space-y-2">
                <Label className="flex items-center gap-2 text-slate-700 font-bold text-[10px] md:text-xs"><Calendar className="w-3 h-3 text-primary" />תאריך המפגש</Label>
                <Input id="session-date" type="date" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} className="h-10 w-full min-w-0 max-w-full bg-white border-slate-200 rounded-xl text-xs md:text-sm" />
              </div>
              <div className="min-w-0 space-y-2">
                <Label className="flex items-center gap-2 text-slate-700 font-bold text-[10px] md:text-xs"><Clock className="w-3 h-3 text-primary" />שעת המפגש</Label>
                <Input id="session-time" type="time" value={sessionTime} onChange={(e) => setSessionTime(e.target.value)} className="h-10 w-full min-w-0 max-w-full bg-white border-slate-200 rounded-xl text-xs md:text-sm" />
              </div>
            </div>

            {professionSessionForm && (
              <div
                className="flex w-full gap-2 rounded-xl bg-slate-100 p-1"
                role="group"
                aria-label="מצב תיעוד"
                data-testid="session-documentation-mode"
              >
                <Button
                  type="button"
                  variant={isFreeTextSessionMode ? "default" : "ghost"}
                  aria-pressed={isFreeTextSessionMode}
                  onClick={() => handleDocumentationModeChange(true)}
                  disabled={loading || aiLoading}
                  data-testid="button-session-mode-free-text"
                  className="min-h-10 flex-1 rounded-lg text-xs md:text-sm"
                >
                  תיעוד חופשי
                </Button>
                <Button
                  type="button"
                  variant={!isFreeTextSessionMode ? "default" : "ghost"}
                  aria-pressed={!isFreeTextSessionMode}
                  onClick={() => handleDocumentationModeChange(false)}
                  disabled={loading || aiLoading}
                  data-testid="button-session-mode-structured"
                  className="min-h-10 flex-1 rounded-lg text-xs md:text-sm"
                >
                  טופס מקצועי מובנה
                </Button>
              </div>
            )}

             {isFreeTextSessionMode ? (
               <section className="space-y-3">
                 <div className="space-y-1">
                   <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">
                     תיאור חופשי של המפגש
                   </Label>
                   <p className="text-xs leading-relaxed text-slate-500">
                      כתבו במילים שלכם מה היה. אין צורך למלא שאלון; אפשר לבחור מטרות ומדדים, וכולם נשארים לבחירתכם.
                   </p>
                 </div>
                  <ClinicalQuickTags onSelect={addClinicalTag} disabled={loading || aiLoading} />
                 <Textarea
                   id="notes"
                   placeholder="ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד..."
                   value={notes}
                   onChange={(event) => setNotes(event.target.value)}
                   className="min-h-[180px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm"
                 />
                  <details className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                    <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                      פרטי מפגש נוספים (אופציונלי)
                    </summary>
                    <div className="mt-3 space-y-2">
                      <Label htmlFor="session-setting" className="text-xs text-slate-600">
                        מסגרת או סוג מפגש
                      </Label>
                      <Select
                        value={sessionType || "unspecified"}
                        onValueChange={(value) => setSessionType(value === "unspecified" ? "" : value)}
                      >
                        <SelectTrigger id="session-setting" className="h-10 rounded-xl text-sm" data-testid="select-session-setting">
                          <SelectValue placeholder="אפשר להשאיר ללא בחירה" />
                        </SelectTrigger>
                        <SelectContent dir="rtl">
                          <SelectItem value="unspecified">לא צוין</SelectItem>
                          {SESSION_SETTING_OPTIONS.map((option) => (
                            <SelectItem key={option} value={option}>{option}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </details>
                 <AgreedGoalPicker
                   goals={childGoals}
                   selectedIds={selectedGoals}
                   onToggle={toggleProfessionGoal}
                   disabled={loading || aiLoading}
                   showStatusControl
                    allowNotAssessed
                    goalStatuses={goalStatuses}
                   onGoalStatusChange={(goalId, status) =>
                     setGoalStatuses((current) => ({ ...current, [goalId]: status }))
                   }
                 />
                 {goalTrackingLoadError && (
                   <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900" role="alert">
                     לא ניתן לטעון את מעקב המטרות. אפשר לשמור תיעוד בלי עדכון סטטוס, או לנסות שוב לאחר טעינה מחדש.
                   </p>
                 )}
                 <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 md:p-4" dir="rtl" data-testid="session-chart-metrics">
                   <div>
                     <h3 className="text-sm font-semibold text-slate-800">מדדי המפגש לגרף ההתקדמות</h3>
                     <p className="mt-1 text-xs leading-5 text-slate-500">
                        כל מדד הוא רשות. אפשר להשאיר ריק או לסמן שלא נצפה / לא רלוונטי.
                     </p>
                   </div>
                   {SESSION_CHART_METRICS.map((metric) => (
                     <div key={metric.id} className="space-y-2">
                       <p className="text-xs font-semibold text-slate-700">{metric.label}</p>
                       {quickMetricValues[metric.id] &&
                         !metric.options.some((option) => option.label === quickMetricValues[metric.id]) && (
                           <p
                             role="status"
                             className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"
                             data-testid={`unknown-session-metric-${metric.id}`}
                           >
                             הערך השמור „{quickMetricValues[metric.id]}” אינו ערך מוכר למדד. בחרו ערך מהרשימה כדי לתקן אותו, או סמנו שלא נצפה / לא רלוונטי.
                           </p>
                         )}
                        <div role="group" aria-label={metric.label} className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                         {metric.options.map((option) => {
                           const selected = quickMetricValues[metric.id] === option.label;
                           return (
                             <button
                               key={option.score}
                               type="button"
                               aria-pressed={selected}
                               onClick={() => setSelections((current) => ({ ...current, [metric.id]: option.label }))}
                               disabled={loading || aiLoading}
                               data-testid={`button-session-metric-${metric.id}-${option.score}`}
                               className={`min-h-12 rounded-xl border px-1.5 py-1 text-center transition-colors disabled:opacity-60 ${
                                 selected
                                   ? "border-blue-600 bg-blue-600 text-white"
                                   : "border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50"
                               }`}
                             >
                               <span className="block text-sm font-bold">{option.score}</span>
                               <span className="block text-[10px] leading-4">{option.label}</span>
                             </button>
                           );
                         })}
                       </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-pressed={!quickMetricValues[metric.id]}
                          onClick={() => setSelections((current) => {
                            return Object.fromEntries(
                              Object.entries(current).filter(([key]) => key !== metric.id),
                            );
                          })}
                          disabled={loading || aiLoading}
                          data-testid={`button-session-metric-${metric.id}-not-assessed`}
                          className="h-8 text-[11px] text-slate-500"
                        >
                          לא נצפה / לא רלוונטי
                        </Button>
                     </div>
                   ))}
                 </section>
                 <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleComposeReport}
                      disabled={aiLoading || loading || !hasInput}
                      data-testid="button-session-compose-free-text"
                      className="gap-1.5 rounded-xl border-primary/30 text-xs text-primary hover:bg-primary/5 md:text-sm"
                    >
                      {aiLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                    </Button>
                   {aiPrepared && (
                     <span className="text-[10px] text-primary/70 bg-primary/5 border border-primary/10 rounded-full px-2 py-1">
                       הניסוח נערך בעזרת AI — אפשר לערוך אותו ואז לשמור
                     </span>
                   )}
                   {originalNotes !== null && !aiLoading && (
                     <>
                       <Button
                         type="button"
                         variant="ghost"
                         size="sm"
                         onClick={handleRevertNotes}
                         className="gap-1.5 rounded-xl text-xs text-slate-500"
                       >
                         <Undo2 className="w-3.5 h-3.5" />
                         שחזר את הטקסט המקורי
                       </Button>
                       <span className="text-[10px] text-primary/70 bg-primary/5 border border-primary/10 rounded-full px-2 py-0.5">
                         מומלץ לעבור על הניסוח לפני השמירה
                       </span>
                     </>
                   )}
                 </div>
               </section>
             ) : professionSessionForm ? (
               <>
                 <ProfessionSessionForm
                   form={professionSessionForm}
                   answers={professionAnswers}
                   onChange={handleProfessionAnswerChange}
                   childGoals={childGoals}
                   selectedGoals={selectedGoals}
                    goalStatuses={goalStatuses}
                   onToggleGoal={toggleProfessionGoal}
                   onGoalStatusChange={(goalId, status) =>
                     setGoalStatuses((current) => ({
                       ...current,
                       [goalId]: status,
                     }))
                   }
                 />
                 <div className="flex flex-wrap items-center gap-2">
                   <Button
                     type="button"
                     variant="outline"
                     size="sm"
                     onClick={handleComposeReport}
                     disabled={aiLoading || loading || !hasInput}
                     className="gap-1.5 rounded-xl border-primary/30 text-xs text-primary hover:bg-primary/5 md:text-sm"
                   >
                     {aiLoading ? (
                       <Loader2 className="h-3.5 w-3.5 animate-spin" />
                     ) : (
                       <Sparkles className="h-3.5 w-3.5" />
                     )}
                     {aiLoading
                       ? "מסדר..."
                       : originalNotes !== null
                         ? "סדר שוב"
                         : "סדר דיווח מקצועי"}
                   </Button>
                   {originalNotes !== null && !aiLoading && (
                     <>
                       <Button
                         type="button"
                         variant="ghost"
                         size="sm"
                         onClick={handleRevertNotes}
                         className="gap-1.5 rounded-xl text-xs text-slate-500"
                       >
                         <Undo2 className="h-3.5 w-3.5" />
                         שחזר נוסח מקורי
                       </Button>
                       <span className="rounded-full border border-primary/10 bg-primary/5 px-2 py-0.5 text-[10px] text-primary/70">
                          נוסח בעזרת המערכת החכמה — מומלץ לעבור ולערוך לפני שמירה
                       </span>
                     </>
                   )}
                 </div>
               </>
             ) : isOccupationalTherapy ? (
               <>
                 <div className="space-y-2">
                   <Label className="font-bold text-slate-700 text-sm md:text-base">פורמט המפגש</Label>
                   <Select value={sessionSetting} onValueChange={setSessionSetting}>
                     <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר פורמט מפגש..." /></SelectTrigger>
                     <SelectContent dir="rtl">
                       {occupationalTherapyForm?.sessionSettingOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}
                     </SelectContent>
                   </Select>
                 </div>

                 {childGoals.length > 0 && (
                   <div className="space-y-2">
                     <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />מטרות תל"א / תח"י שנעבדו</Label>
                     <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                       {normalizeApprovedGoals(childGoals).map((goal) => {
                         const isChecked = selectedGoals.includes(goal.id);
                         return (
                           <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                             <input
                               type="checkbox"
                               checked={isChecked}
                               onChange={() => {
                                 if (isChecked) {
                                   setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                                   setGoalStatuses((current) => {
                                     const next = { ...current };
                                     delete next[goal.id];
                                     return next;
                                   });
                                 } else {
                                   setSelectedGoals([...selectedGoals, goal.id]);
                                   setGoalStatuses((current) => ({ ...current, [goal.id]: current[goal.id] || 'in_progress' }));
                                 }
                               }}
                               className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                             />
                             <span className="text-xs text-slate-600 font-medium leading-tight flex-1">{goal.description}</span>
                             {isChecked && (
                               <Select value={goalStatuses[goal.id] || 'in_progress'} onValueChange={(value) => setGoalStatuses((current) => ({ ...current, [goal.id]: value as GoalStatus }))}>
                                 <SelectTrigger className="w-[116px] h-8 rounded-lg bg-white text-[10px]"><SelectValue /></SelectTrigger>
                                 <SelectContent dir="rtl">
                                   <SelectItem value="not_started" className="text-xs">טרם התחיל</SelectItem>
                                   <SelectItem value="in_progress" className="text-xs">בתהליך</SelectItem>
                                   <SelectItem value="achieved" className="text-xs">הושג</SelectItem>
                                 </SelectContent>
                               </Select>
                             )}
                           </label>
                         );
                       })}
                     </div>
                   </div>
                 )}

                 <div className="space-y-3">
                   <div className="flex items-center justify-between">
                     <Label className="font-bold text-slate-700 text-sm md:text-base">מוקד העיסוק במפגש</Label>
                     <span className="text-[9px] md:text-[10px] text-slate-400">ניתן לבחור יותר מאפשרות אחת</span>
                   </div>
                   <div className="grid gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                     {occupationalTherapyForm?.focusDomainOptions.map((option) => (
                       <label key={option} className="flex items-center gap-3 cursor-pointer text-xs md:text-sm text-slate-700">
                         <input type="checkbox" checked={focusDomains.includes(option)} onChange={() => toggleFocusDomain(option)} className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary" />
                         <span>{option}</span>
                       </label>
                     ))}
                   </div>
                 </div>

                 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                   {[
                     { label: "רמת עוררות וויסות חושי", value: sensoryRegulation, setValue: setSensoryRegulation, options: occupationalTherapyForm?.sensoryRegulationOptions || [] },
                     { label: "איכות מוטורית וויסות כוח", value: motorQuality, setValue: setMotorQuality, options: occupationalTherapyForm?.motorQualityOptions || [] },
                     { label: "רמת תיווך נדרשת", value: assistanceLevel, setValue: setAssistanceLevel, options: occupationalTherapyForm?.assistanceLevelOptions || [] },
                   ].map((field) => (
                     <div key={field.label} className="space-y-2">
                       <Label className="font-bold text-slate-700 text-xs md:text-sm">{field.label}</Label>
                       <Select value={field.value} onValueChange={field.setValue}>
                         <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                         <SelectContent dir="rtl">{field.options.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                       </Select>
                     </div>
                   ))}
                 </div>

                 <div className="space-y-2">
                   <div className="flex items-center justify-between">
                     <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">תיאור המפגש וההתערבות</Label>
                     <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" />תגיות מהירות</span>
                   </div>
                   <div className="flex flex-wrap gap-1.5 mb-2">
                     {occupationalTherapyForm?.quickTags.map(tag => <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>)}
                   </div>
                   <Textarea id="notes" placeholder="תיאור הפעילויות, התרגילים ותגובת הילד/ה..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
                 </div>
                 <div className="space-y-2">
                   <Label className="font-bold text-slate-700 text-xs md:text-sm">הנחיות ליישום בכיתה / בבית</Label>
                   <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="התאמת ציוד, שימוש בעזרים, תרגיל להמשך..." className="h-10 text-xs md:text-sm bg-slate-50" />
                 </div>
                 <div className="flex items-center gap-2 flex-wrap">
                   <Button type="button" variant="outline" size="sm" onClick={handleComposeReport} disabled={aiLoading || loading || !hasOccupationalTherapyInput} className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5">
                     {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                     {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                   </Button>
                   {originalNotes !== null && !aiLoading && <Button type="button" variant="ghost" size="sm" onClick={handleRevertNotes} className="gap-1.5 rounded-xl text-xs text-slate-500"><Undo2 className="w-3.5 h-3.5" />שחזר נוסח מקורי</Button>}
                 </div>
               </>
              ) : isSpeechLanguagePathology ? (
                <>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-sm md:text-base">פורמט המפגש</Label>
                    <Select value={sessionSetting} onValueChange={setSessionSetting}>
                      <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר פורמט מפגש..." /></SelectTrigger>
                      <SelectContent dir="rtl">
                        {speechLanguageForm?.sessionSettingOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  {childGoals.length > 0 && (
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />מטרות תל"א / תח"י שנעבדו</Label>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                        {normalizeApprovedGoals(childGoals).map((goal) => {
                          const isChecked = selectedGoals.includes(goal.id);
                          return (
                            <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                                    setGoalStatuses((current) => {
                                      const next = { ...current };
                                      delete next[goal.id];
                                      return next;
                                    });
                                  } else {
                                    setSelectedGoals([...selectedGoals, goal.id]);
                                    setGoalStatuses((current) => ({ ...current, [goal.id]: current[goal.id] || 'in_progress' }));
                                  }
                                }}
                                className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                              />
                              <span className="text-xs text-slate-600 font-medium leading-tight flex-1">{goal.description}</span>
                              {isChecked && (
                                <Select value={goalStatuses[goal.id] || 'in_progress'} onValueChange={(value) => setGoalStatuses((current) => ({ ...current, [goal.id]: value as GoalStatus }))}>
                                  <SelectTrigger className="w-[116px] h-8 rounded-lg bg-white text-[10px]"><SelectValue /></SelectTrigger>
                                  <SelectContent dir="rtl">
                                    <SelectItem value="not_started" className="text-xs">טרם התחיל</SelectItem>
                                    <SelectItem value="in_progress" className="text-xs">בתהליך</SelectItem>
                                    <SelectItem value="achieved" className="text-xs">הושג</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                    <div className="space-y-2">
                      <Label className="font-bold text-slate-700 text-xs md:text-sm">ערוץ תקשורת עיקרי במפגש</Label>
                      <Select value={communicationMode} onValueChange={setCommunicationMode}>
                        <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                        <SelectContent dir="rtl">{speechLanguageForm?.communicationModeOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="font-bold text-slate-700 text-xs md:text-sm">מובנות הדיבור / דיוק ההפקה</Label>
                      <Select value={speechClarity} onValueChange={setSpeechClarity}>
                        <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                        <SelectContent dir="rtl">{speechLanguageForm?.speechClarityOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="font-bold text-slate-700 text-sm md:text-base">מוקד שפתי-תקשורתי</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400">ניתן לבחור יותר מאפשרות אחת</span>
                    </div>
                    <div className="grid gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {speechLanguageForm?.languageDomainOptions.map((option) => (
                        <label key={option} className="flex items-center gap-3 cursor-pointer text-xs md:text-sm text-slate-700">
                          <input type="checkbox" checked={languageDomains.includes(option)} onChange={() => toggleLanguageDomain(option)} className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary" />
                          <span>{option}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-xs md:text-sm">רמת וסוג הרמז שסייעו</Label>
                    <Select value={cueType} onValueChange={setCueType}>
                      <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                      <SelectContent dir="rtl">{speechLanguageForm?.cueTypeOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">תיאור המפגש וההתערבות</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" />תגיות מהירות</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {speechLanguageForm?.quickTags.map(tag => <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>)}
                    </div>
                    <Textarea id="notes" placeholder="פירוט התרגול השפתי, תגובות, יוזמות תקשורתיות..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-xs md:text-sm">הנחיות להכללה בכיתה / בבית</Label>
                    <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="מילים לתרגול, שימוש בלוח תקשורת בכיתה..." className="h-10 text-xs md:text-sm bg-slate-50" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button type="button" variant="outline" size="sm" onClick={handleComposeReport} disabled={aiLoading || loading || !hasSpeechLanguageInput} className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5">
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                    </Button>
                    {originalNotes !== null && !aiLoading && <Button type="button" variant="ghost" size="sm" onClick={handleRevertNotes} className="gap-1.5 rounded-xl text-xs text-slate-500"><Undo2 className="w-3.5 h-3.5" />שחזר נוסח מקורי</Button>}
                  </div>
                </>
              ) : isPhysicalTherapy ? (
                <>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-sm md:text-base">מרחב הפעילות</Label>
                    <Select value={activitySpace} onValueChange={setActivitySpace}>
                      <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר מרחב פעילות..." /></SelectTrigger>
                      <SelectContent dir="rtl">
                        {physicalTherapyForm?.activitySpaceOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  {childGoals.length > 0 && (
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />מטרות תל"א / תח"י שנעבדו</Label>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                        {normalizeApprovedGoals(childGoals).map((goal) => {
                          const isChecked = selectedGoals.includes(goal.id);
                          return (
                            <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                                    setGoalStatuses((current) => {
                                      const next = { ...current };
                                      delete next[goal.id];
                                      return next;
                                    });
                                  } else {
                                    setSelectedGoals([...selectedGoals, goal.id]);
                                    setGoalStatuses((current) => ({ ...current, [goal.id]: current[goal.id] || 'in_progress' }));
                                  }
                                }}
                                className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                              />
                              <span className="text-xs text-slate-600 font-medium leading-tight flex-1">{goal.description}</span>
                              {isChecked && (
                                <Select value={goalStatuses[goal.id] || 'in_progress'} onValueChange={(value) => setGoalStatuses((current) => ({ ...current, [goal.id]: value as GoalStatus }))}>
                                  <SelectTrigger className="w-[116px] h-8 rounded-lg bg-white text-[10px]"><SelectValue /></SelectTrigger>
                                  <SelectContent dir="rtl">
                                    <SelectItem value="not_started" className="text-xs">טרם התחיל</SelectItem>
                                    <SelectItem value="in_progress" className="text-xs">בתהליך</SelectItem>
                                    <SelectItem value="achieved" className="text-xs">הושג</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="font-bold text-slate-700 text-sm md:text-base">מוקד מוטורי במפגש</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400">ניתן לבחור יותר מאפשרות אחת</span>
                    </div>
                    <div className="grid gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {physicalTherapyForm?.motorDomainOptions.map((option) => (
                        <label key={option} className="flex items-center gap-3 cursor-pointer text-xs md:text-sm text-slate-700">
                          <input type="checkbox" checked={motorDomains.includes(option)} onChange={() => toggleMotorDomain(option)} className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary" />
                          <span>{option}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                    {[
                      { label: "שליטה תנועתית ויציבות", value: postureBalance, setValue: setPostureBalance, options: physicalTherapyForm?.postureBalanceOptions || [] },
                      { label: "סיבולת ועמידות במאמץ", value: endurance, setValue: setEndurance, options: physicalTherapyForm?.enduranceOptions || [] },
                      { label: "רמת תמיכה ובטיחות", value: supportSafety, setValue: setSupportSafety, options: physicalTherapyForm?.supportSafetyOptions || [] },
                    ].map((field) => (
                      <div key={field.label} className="space-y-2">
                        <Label className="font-bold text-slate-700 text-xs md:text-sm">{field.label}</Label>
                        <Select value={field.value} onValueChange={field.setValue}>
                          <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                          <SelectContent dir="rtl">{field.options.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">מהלך המפגש והתרגול</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" />תגיות מהירות</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {physicalTherapyForm?.quickTags.map(tag => <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>)}
                    </div>
                    <Textarea id="notes" placeholder="תיאור התרגילים, מכשולים, חזרות ותגובות..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-xs md:text-sm">הנחיות בטיחות והתנהלות לצוות</Label>
                    <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="דגשי ישיבה בכיתה, זמני נעילת סדים, ליווי במדרגות..." className="h-10 text-xs md:text-sm bg-slate-50" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button type="button" variant="outline" size="sm" onClick={handleComposeReport} disabled={aiLoading || loading || !hasPhysicalTherapyInput} className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5">
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                    </Button>
                    {originalNotes !== null && !aiLoading && <Button type="button" variant="ghost" size="sm" onClick={handleRevertNotes} className="gap-1.5 rounded-xl text-xs text-slate-500"><Undo2 className="w-3.5 h-3.5" />שחזר נוסח מקורי</Button>}
                  </div>
                </>
              ) : isEmotionalTherapy ? (
                <>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-sm md:text-base">פורמט המפגש</Label>
                    <Select value={sessionSetting} onValueChange={setSessionSetting}>
                      <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר פורמט מפגש..." /></SelectTrigger>
                      <SelectContent dir="rtl">
                        {emotionalTherapyForm?.sessionSettingOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  {childGoals.length > 0 && (
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />מטרות תל"א / תח"י שנעבדו</Label>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                        {normalizeApprovedGoals(childGoals).map((goal) => {
                          const isChecked = selectedGoals.includes(goal.id);
                          return (
                            <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                                    setGoalStatuses((current) => {
                                      const next = { ...current };
                                      delete next[goal.id];
                                      return next;
                                    });
                                  } else {
                                    setSelectedGoals([...selectedGoals, goal.id]);
                                    setGoalStatuses((current) => ({ ...current, [goal.id]: current[goal.id] || 'in_progress' }));
                                  }
                                }}
                                className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                              />
                              <span className="text-xs text-slate-600 font-medium leading-tight flex-1">{goal.description}</span>
                              {isChecked && (
                                <Select value={goalStatuses[goal.id] || 'in_progress'} onValueChange={(value) => setGoalStatuses((current) => ({ ...current, [goal.id]: value as GoalStatus }))}>
                                  <SelectTrigger className="w-[116px] h-8 rounded-lg bg-white text-[10px]"><SelectValue /></SelectTrigger>
                                  <SelectContent dir="rtl">
                                    <SelectItem value="not_started" className="text-xs">טרם התחיל</SelectItem>
                                    <SelectItem value="in_progress" className="text-xs">בתהליך</SelectItem>
                                    <SelectItem value="achieved" className="text-xs">הושג</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="font-bold text-slate-700 text-sm md:text-base">ערוץ הבעה ומשחק מרכזי</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400">ניתן לבחור יותר מאפשרות אחת</span>
                    </div>
                    <div className="grid gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {emotionalTherapyForm?.expressionMediumOptions.map((option) => (
                        <label key={option} className="flex items-center gap-3 cursor-pointer text-xs md:text-sm text-slate-700">
                          <input type="checkbox" checked={expressionMediums.includes(option)} onChange={() => toggleExpressionMedium(option)} className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary" />
                          <span>{option}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                    {[
                      { label: "ויסות רגשי והתמודדות עם גבולות/תסכול", value: frustrationTolerance, setValue: setFrustrationTolerance, options: emotionalTherapyForm?.frustrationToleranceOptions || [] },
                      { label: "איכות הקשר והברית הטיפולית", value: therapeuticAlliance, setValue: setTherapeuticAlliance, options: emotionalTherapyForm?.therapeuticAllianceOptions || [] },
                    ].map((field) => (
                      <div key={field.label} className="space-y-2">
                        <Label className="font-bold text-slate-700 text-xs md:text-sm">{field.label}</Label>
                        <Select value={field.value} onValueChange={field.setValue}>
                          <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                          <SelectContent dir="rtl">{field.options.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-xs md:text-sm">תמה מרכזית שעלתה במפגש</Label>
                    <Input value={sessionTheme} onChange={(e) => setSessionTheme(e.target.value)} placeholder="לדוגמה: שליטה, יחסים עם עמיתים בכיתה, פחד מכישלון, דימוי עצמי..." className="h-10 text-xs md:text-sm bg-slate-50" />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">מהלך המפגש ותהליכי עיבוד</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" />תגיות מהירות</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {emotionalTherapyForm?.quickTags.map(tag => <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>)}
                    </div>
                    <Textarea id="notes" placeholder="תיאור מהלך המשחק/שיח, מוטיבים מרכזיים והתערבות המטפל/ת..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-xs md:text-sm">תובנות ודגשים לתיווך מול הצוות/הורים</Label>
                    <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="דגש לתגובה בעת תסכול בכיתה, ליווי בפרידה..." className="h-10 text-xs md:text-sm bg-slate-50" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button type="button" variant="outline" size="sm" onClick={handleComposeReport} disabled={aiLoading || loading || !hasEmotionalTherapyInput} className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5">
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                    </Button>
                    {originalNotes !== null && !aiLoading && <Button type="button" variant="ghost" size="sm" onClick={handleRevertNotes} className="gap-1.5 rounded-xl text-xs text-slate-500"><Undo2 className="w-3.5 h-3.5" />שחזר נוסח מקורי</Button>}
                  </div>
                </>
              ) : isBehaviorAnalysis ? (
                <>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-sm md:text-base">סביבת ההתערבות</Label>
                    <Select value={behaviorSetting} onValueChange={setBehaviorSetting}>
                      <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר סביבת התערבות..." /></SelectTrigger>
                      <SelectContent dir="rtl">
                        {behaviorAnalysisForm?.interventionSettingOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  {childGoals.length > 0 && (
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />מטרות תל"א / תוכנית התנהגות שנעבדו</Label>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                        {normalizeApprovedGoals(childGoals).map((goal) => {
                          const isChecked = selectedGoals.includes(goal.id);
                          return (
                            <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                                    setGoalStatuses((current) => {
                                      const next = { ...current };
                                      delete next[goal.id];
                                      return next;
                                    });
                                  } else {
                                    setSelectedGoals([...selectedGoals, goal.id]);
                                    setGoalStatuses((current) => ({ ...current, [goal.id]: current[goal.id] || 'in_progress' }));
                                  }
                                }}
                                className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                              />
                              <span className="text-xs text-slate-600 font-medium leading-tight flex-1">{goal.description}</span>
                              {isChecked && (
                                <Select value={goalStatuses[goal.id] || 'in_progress'} onValueChange={(value) => setGoalStatuses((current) => ({ ...current, [goal.id]: value as GoalStatus }))}>
                                  <SelectTrigger className="w-[116px] h-8 rounded-lg bg-white text-[10px]"><SelectValue /></SelectTrigger>
                                  <SelectContent dir="rtl">
                                    <SelectItem value="not_started" className="text-xs">טרם התחיל</SelectItem>
                                    <SelectItem value="in_progress" className="text-xs">בתהליך</SelectItem>
                                    <SelectItem value="achieved" className="text-xs">הושג</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                    {[
                      { label: "תדירות הופעת התנהגות מאתגרת", value: targetBehaviorFrequency, setValue: setTargetBehaviorFrequency, options: behaviorAnalysisForm?.targetBehaviorFrequencyOptions || [] },
                      { label: "היענות להוראות הצוות", value: instructionCompliance, setValue: setInstructionCompliance, options: behaviorAnalysisForm?.instructionComplianceOptions || [] },
                      { label: "שימוש בהתנהגות חילופית", value: replacementBehavior, setValue: setReplacementBehavior, options: behaviorAnalysisForm?.replacementBehaviorOptions || [] },
                      { label: "רמת תיווך נוכחית (Prompt Level)", value: promptLevel, setValue: setPromptLevel, options: behaviorAnalysisForm?.promptLevelOptions || [] },
                    ].map((field) => (
                      <div key={field.label} className="space-y-2">
                        <Label className="font-bold text-slate-700 text-xs md:text-sm">{field.label}</Label>
                        <Select value={field.value} onValueChange={field.setValue}>
                          <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                          <SelectContent dir="rtl">{field.options.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">תיאור המפגש, אירועים ותגובות</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" />תגיות מהירות</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {behaviorAnalysisForm?.quickTags.map(tag => <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>)}
                    </div>
                    <Textarea id="notes" placeholder="תיאור קצר של הטריגרים (A), ההתנהגות (B) והתוצאה/חיזוק (C)..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-xs md:text-sm">הנחיות הפעלה למשלבת / צוות</Label>
                    <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="קצב חיזוקים נוכחי, תגובה מותאמת לסרבנות..." className="h-10 text-xs md:text-sm bg-slate-50" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button type="button" variant="outline" size="sm" onClick={handleComposeReport} disabled={aiLoading || loading || !hasBehaviorAnalysisInput} className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5">
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                    </Button>
                    {originalNotes !== null && !aiLoading && <Button type="button" variant="ghost" size="sm" onClick={handleRevertNotes} className="gap-1.5 rounded-xl text-xs text-slate-500"><Undo2 className="w-3.5 h-3.5" />שחזר נוסח מקורי</Button>}
                  </div>
                </>
              ) : isClassTeacher ? (
                <>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-sm md:text-base">מסגרת הלמידה</Label>
                    <Select value={learningSetting} onValueChange={setLearningSetting}>
                      <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר מסגרת למידה..." /></SelectTrigger>
                      <SelectContent dir="rtl">
                        {classTeacherForm?.learningSettingOptions.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  {childGoals.length > 0 && (
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />יעדים אקדמיים/תפקודיים מתל"א</Label>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                        {normalizeApprovedGoals(childGoals).map((goal) => {
                          const isChecked = selectedGoals.includes(goal.id);
                          return (
                            <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                                    setGoalStatuses((current) => {
                                      const next = { ...current };
                                      delete next[goal.id];
                                      return next;
                                    });
                                  } else {
                                    setSelectedGoals([...selectedGoals, goal.id]);
                                    setGoalStatuses((current) => ({ ...current, [goal.id]: current[goal.id] || 'in_progress' }));
                                  }
                                }}
                                className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                              />
                              <span className="text-xs text-slate-600 font-medium leading-tight flex-1">{goal.description}</span>
                              {isChecked && (
                                <Select value={goalStatuses[goal.id] || 'in_progress'} onValueChange={(value) => setGoalStatuses((current) => ({ ...current, [goal.id]: value as GoalStatus }))}>
                                  <SelectTrigger className="w-[116px] h-8 rounded-lg bg-white text-[10px]"><SelectValue /></SelectTrigger>
                                  <SelectContent dir="rtl">
                                    <SelectItem value="not_started" className="text-xs">טרם התחיל</SelectItem>
                                    <SelectItem value="in_progress" className="text-xs">בתהליך</SelectItem>
                                    <SelectItem value="achieved" className="text-xs">הושג</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                    {[
                      { label: "התארגנות וניהול למידה", value: executiveFunctioning, setValue: setExecutiveFunctioning, options: classTeacherForm?.executiveFunctioningOptions || [] },
                      { label: "הבנת החומר והתקדמות", value: comprehensionLevel, setValue: setComprehensionLevel, options: classTeacherForm?.comprehensionLevelOptions || [] },
                      { label: "השתתפות והתנהלות קבוצתית", value: socialParticipation, setValue: setSocialParticipation, options: classTeacherForm?.socialParticipationOptions || [] },
                    ].map((field) => (
                      <div key={field.label} className="space-y-2">
                        <Label className="font-bold text-slate-700 text-xs md:text-sm">{field.label}</Label>
                        <Select value={field.value} onValueChange={field.setValue}>
                          <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                          <SelectContent dir="rtl">{field.options.map((option) => <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">{option}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="font-bold text-slate-700 text-sm md:text-base">התאמות והנגשות שיושמו בשיעור</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400">ניתן לבחור יותר מאפשרות אחת</span>
                    </div>
                    <div className="grid gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {classTeacherForm?.appliedAccommodationsOptions.map((option) => (
                        <label key={option} className="flex items-center gap-3 cursor-pointer text-xs md:text-sm text-slate-700">
                          <input type="checkbox" checked={appliedAccommodations.includes(option)} onChange={() => toggleAppliedAccommodation(option)} className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary" />
                          <span>{option}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">מהלך השיעור והתקדמות</Label>
                      <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" />תגיות מהירות</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {classTeacherForm?.quickTags.map(tag => <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>)}
                    </div>
                    <Textarea id="notes" placeholder="פירוט הנושא הנלמד, משימות שבוצעו, רמת עצמאות..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label className="font-bold text-slate-700 text-xs md:text-sm">משימה להמשך / דגש לשיעור הבא</Label>
                    <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="חזרה על מושג, דף עבודה לבית, חיזוק בכיתה..." className="h-10 text-xs md:text-sm bg-slate-50" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button type="button" variant="outline" size="sm" onClick={handleComposeReport} disabled={aiLoading || loading || !hasClassTeacherInput} className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5">
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                    </Button>
                    {originalNotes !== null && !aiLoading && <Button type="button" variant="ghost" size="sm" onClick={handleRevertNotes} className="gap-1.5 rounded-xl text-xs text-slate-500"><Undo2 className="w-3.5 h-3.5" />שחזר נוסח מקורי</Button>}
                  </div>
                </>
             ) : (
             <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label htmlFor="notes" className="font-bold text-slate-700 text-sm md:text-base">מה קרה במפגש</Label>
                <span className="text-[9px] md:text-[10px] text-slate-400 flex items-center gap-1"><Tag className="w-3 h-3" /> תגיות מהירות</span>
              </div>
               <div className="space-y-2">
                 <Label htmlFor="observation-location" className="font-bold text-slate-700 text-xs md:text-sm">מיקום התצפית</Label>
                 <Input
                   id="observation-location"
                   value={observationLocation}
                   onChange={(e) => setObservationLocation(e.target.value)}
                   placeholder="לדוגמה: קליניקה, בית, גן, כיתה או חצר"
                   className="h-10 text-xs md:text-sm bg-slate-50"
                 />
               </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                 {genericQuickTags.map(tag => (
                  <button key={tag} type="button" onClick={() => addTag(tag)} className="text-[9px] md:text-[10px] bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600 px-2 py-1 rounded-full transition-colors border border-slate-200">+ {tag}</button>
                ))}
              </div>
              <Textarea id="notes" placeholder="תאר בקצרה מה היה במפגש..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[100px] md:min-h-[120px] text-right bg-slate-50 border-slate-200 rounded-2xl text-sm" />
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleComposeReport}
                  disabled={aiLoading || loading || !hasAnyInput}
                  className="gap-1.5 rounded-xl text-xs md:text-sm border-primary/30 text-primary hover:bg-primary/5"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {aiLoading ? "מסדר..." : originalNotes !== null ? "סדר שוב" : "סדר דיווח מקצועי"}
                </Button>
                {!hasAnyInput ? (
                  <p className="text-xs text-muted-foreground">
                    הזינו נקודות או שדות מפגש כדי לסדר ב-AI
                  </p>
                ) : null}
                {originalNotes !== null && !aiLoading && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRevertNotes}
                      className="gap-1.5 rounded-xl text-xs text-slate-500"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      שחזר נוסח מקורי
                    </Button>
                    <span className="text-[10px] text-primary/70 bg-primary/5 border border-primary/10 rounded-full px-2 py-0.5">
                       נוסח בעזרת המערכת החכמה — מומלץ לעבור ולערוך לפני שמירה
                    </span>
                  </>
                )}
              </div>
             </div>
             )}

              {!isFreeTextSessionMode && !isOccupationalTherapy && !isSpeechLanguagePathology && !isPhysicalTherapy && !isEmotionalTherapy && !isBehaviorAnalysis && !isClassTeacher && childGoals.length > 0 && (
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm">
                  <Target className="w-3 h-3 md:w-4 md:h-4 text-primary" />
                  מטרות שנעבדו במפגש
                </Label>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2 max-h-[150px] overflow-y-auto">
                  {normalizeApprovedGoals(childGoals).map((goal) => {
                    const isChecked = selectedGoals.includes(goal.id);
                    return (
                      <label key={goal.id} className="flex items-center gap-3 cursor-pointer p-1.5 rounded hover:bg-slate-100 transition-colors">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              setSelectedGoals(selectedGoals.filter(id => id !== goal.id));
                              setGoalStatuses((current) => {
                                const next = { ...current };
                                delete next[goal.id];
                                return next;
                              });
                            } else {
                              setSelectedGoals([...selectedGoals, goal.id]);
                              setGoalStatuses((current) => ({
                                ...current,
                                [goal.id]: current[goal.id] || 'in_progress',
                              }));
                            }
                          }}
                          className="rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                        />
                        <span className="text-xs text-slate-600 font-medium leading-tight flex-1">
                          {goal.description}
                        </span>
                        {isChecked && (
                          <Select
                            value={goalStatuses[goal.id] || 'in_progress'}
                            onValueChange={(value) =>
                              setGoalStatuses((current) => ({
                                ...current,
                                [goal.id]: value as GoalStatus,
                              }))
                            }
                          >
                            <SelectTrigger className="w-[116px] h-8 rounded-lg bg-white text-[10px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent dir="rtl">
                              <SelectItem value="not_started" className="text-xs">טרם התחיל</SelectItem>
                              <SelectItem value="in_progress" className="text-xs">בתהליך</SelectItem>
                              <SelectItem value="achieved" className="text-xs">הושג</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

              {!isFreeTextSessionMode && !isOccupationalTherapy && !isSpeechLanguagePathology && !isPhysicalTherapy && !isEmotionalTherapy && !isBehaviorAnalysis && !isClassTeacher && <div className="space-y-1.5">
              <Label className="text-xs md:text-sm font-semibold text-slate-700">הצעד הקטן הבא</Label>
              <Input value={nextStep} onChange={(e) => setNextStep(e.target.value)} placeholder="מיקוד למפגש הבא..." className="h-10 text-xs md:text-sm bg-slate-50" />
             </div>}

              {!isFreeTextSessionMode && !isOccupationalTherapy && !isSpeechLanguagePathology && !isPhysicalTherapy && !isEmotionalTherapy && !isBehaviorAnalysis && !isClassTeacher && <Collapsible open={extrasOpen} onOpenChange={setExtrasOpen}>
              <CollapsibleTrigger asChild>
                <Button type="button" variant="ghost" className="w-full justify-between rounded-xl text-slate-600 h-10">
                  פרטים נוספים
                  <ChevronDown className={`w-4 h-4 transition-transform ${extrasOpen ? 'rotate-180' : ''}`} />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-4 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                  {metrics.map((m) => (
                    <div key={m.id} className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><m.icon className="w-3 h-3 md:w-4 md:h-4 text-primary" />{m.label}</Label>
                      <Select value={selections[m.id]} onValueChange={(val) => handleSelect(m.id, val)}>
                        <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר..." /></SelectTrigger>
                        <SelectContent dir="rtl">{m.options.map((opt) => <SelectItem key={opt.value} value={opt.value} className="text-right text-xs md:text-sm">{opt.label}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center justify-between text-slate-700 font-bold text-xs md:text-sm">
                    <span className="flex items-center gap-2">
                      <Smile className="w-3 h-3 md:w-4 md:h-4 text-primary" />
                      רמת מעורבות המטופל (1-5)
                    </span>
                    <span className="text-xs text-primary font-black">{engagement} מתוך 5</span>
                  </Label>
                  <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <input
                      type="range"
                      min="1"
                      max="5"
                      value={engagement}
                      onChange={(e) => setEngagement(Number(e.target.value))}
                      className="flex-1 accent-primary h-2 bg-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-slate-700 font-bold text-xs md:text-sm"><FileSpreadsheet className="w-3 h-3 md:w-4 md:h-4 text-primary" />דף עבודה למפגש</Label>
                  <Select value={worksheet} onValueChange={setWorksheet}>
                    <SelectTrigger className="w-full h-10 md:h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse text-xs md:text-sm"><SelectValue placeholder="בחר דף עבודה..." /></SelectTrigger>
                    <SelectContent dir="rtl">{availableWorksheets.map((ws) => <SelectItem key={ws} value={ws} className="text-right text-xs md:text-sm">{ws}</SelectItem>)}</SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4 bg-slate-50 p-3 md:p-4 rounded-xl border border-slate-100">
                  <div className="space-y-1.5">
                    <Label className="text-[10px] md:text-xs font-semibold text-slate-600">מה הצליח היום?</Label>
                    <Input value={success} onChange={(e) => setSuccess(e.target.value)} placeholder="פעילות או רגע של הצלחה..." className="h-9 text-xs md:text-sm bg-white" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[10px] md:text-xs font-semibold text-slate-600">יוזמה ועצמאות</Label>
                    <Input value={initiative} onChange={(e) => setInitiative(e.target.value)} placeholder="משהו שהילד יזם..." className="h-9 text-xs md:text-sm bg-white" />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-[10px] md:text-xs font-semibold text-slate-600">איזו תמיכה עזרה?</Label>
                    <Input value={helpfulSupport} onChange={(e) => setHelpfulSupport(e.target.value)} placeholder="תיווך, התאמה, משחק..." className="h-9 text-xs md:text-sm bg-white" />
                  </div>
                </div>
              </CollapsibleContent>
             </Collapsible>}

            {savedSessionId && parentSummary && (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-emerald-900">סיכום ההורים נשמר בתיעוד המפגש.</p>
                  <p className="text-xs leading-relaxed text-emerald-800">אפשר לפתוח את המפגש שוב מהיומן או מתיק הילד כדי לצפות, להעתיק או לעדכן את הסיכום.</p>
                </div>
                <ParentSessionSummaryCard
                  value={parentSummary}
                  onChange={setParentSummary}
                  onCopy={handleCopyParentSummary}
                  onWhatsApp={handleOpenWhatsApp}
                  onSave={() => void handleSaveParentSummary()}
                  saving={savingParentSummary}
                  canSave={!session?.is_locked && parentSummary.trim() !== readStoredParentSummary(persistedObservations)}
                  childId={childId}
                  sessionId={savedSessionId}
                />
                <p className="text-xs leading-relaxed text-emerald-800">פתיחת WhatsApp מציגה את ההודעה בלבד; היא לא נשלחת בלי פעולה שלך.</p>
              </div>
            )}
            {justSaved && savedSessionId && !session?.is_locked && (
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-sm font-semibold text-emerald-900">התיעוד נשמר.</p>
                <Button
                  type="button"
                  className="w-full h-11 rounded-xl gap-2"
                  onClick={handleLockSaved}
                  disabled={locking}
                >
                  {locking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  נעילה — סיימתי את היום עם הילד
                </Button>
              </div>
            )}

             {saveError && (
               <div
                 role="alert"
                 data-testid="dashboard-documentation-save-error"
                 className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
               >
                 {saveError}
               </div>
             )}

            <div className="flex flex-col-reverse gap-3 pt-2 sticky bottom-0 bg-white pb-2 sm:flex-row">
              <Button type="submit" className="flex-1 h-11 md:h-12 text-base md:text-lg shadow-lg shadow-primary/20 rounded-2xl" disabled={loading || aiLoading}>
                {loading ? <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin ml-2" /> : <Save className="w-4 h-4 md:w-5 md:h-5 ml-2" />}
                {loading
                  ? "שומר..."
                  : savedSessionId
                    ? "שמור עדכון"
                    : "שמור תיעוד מפגש"}
              </Button>
              <Button type="button" variant="outline" onClick={() => closeDialog(false)} className="h-11 md:h-12 rounded-2xl text-sm md:text-base">
                {savedSessionId ? "סגור" : "ביטול"}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SessionDialog;
