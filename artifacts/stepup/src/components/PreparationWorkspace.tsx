import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Calendar, Edit3, Eye, FileDown, FileText, Loader2, Mail, Printer, Save, Search, Sparkles, Wand2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSessionPreparations } from "@/hooks/use-session-preparations";
import {
  generateSessionPreparation,
  downloadSessionPreparationDocx,
  emailSessionPreparationDocx,
  sessionPreparationSourceLabel,
  type SessionPreparation,
} from "@/lib/session-preparations";
import type { SessionPreparationTemplateFallbackInput } from "@workspace/api-client-react";
import { nextScheduledSession, localDateInput } from "@/lib/therapist-work";
import type { Child } from "@/lib/models";
import type { Session } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";
import {
  getWorksheetProfessionModule,
  isWorksheetTemplateCompatibleForProfession,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";
import {
  ACTIVITY_TYPE_LABELS,
  DIFFICULTY_LABELS,
  isVisualWorksheetData,
  VISUAL_WORKSHEET_TEMPLATES,
  WORKSHEET_INTEREST_LABELS,
  worksheetFromTemplate,
  type VisualActivityType,
  type VisualWorksheetData,
  type WorksheetDifficulty,
} from "@/lib/visual-worksheets";
import { VisualWorksheetCanvas } from "@/components/VisualWorksheetCanvas";
import { VisualWorksheetDocxDialog } from "@/components/VisualWorksheetDocxDialog";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import { isWorksheetProfileComplete, type WorksheetGoalContext } from "@/lib/worksheet-recommendation";

const EMPTY_SESSIONS: readonly Session[] = [];

interface PreparationWorkspaceProps {
  child: Child;
  profession?: string;
  approvedGoals?: readonly WorksheetGoalContext[];
  sessions?: readonly Session[];
  onCompleteProfile?: () => void;
}

const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("he-IL", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

function listText(items: unknown) {
  return Array.isArray(items) ? items.filter((item) => typeof item === "string").join("\n") : "";
}

const QUICK_THEME_OPTIONS = [
  { id: "vehicles", label: "כלי רכב" },
  { id: "dinosaurs", label: "דינוזאורים" },
  { id: "animals", label: "בעלי חיים" },
  { id: "nature", label: "טבע" },
  { id: "music", label: "מוזיקה" },
  { id: "building", label: "בנייה" },
] as const;

const SCAFFOLDING_OPTIONS = [
  { id: "full_support", label: "תיווך מלא" },
  { id: "partial_support", label: "תיווך חלקי" },
  { id: "mostly_independent", label: "עצמאות עם עזרה זמינה" },
] as const;

const PROFESSION_ALIASES: Array<{ key: string; label: string; aliases: string[] }> = [
  { key: "ot", label: "ריפוי בעיסוק", aliases: ["occupational_therapist", "occupational_therapy", "occupational therapy", "ריפוי בעיסוק", "מרפאה בעיסוק"] },
  { key: "slp", label: "קלינאות תקשורת", aliases: ["speech_language_pathologist", "speech_language_pathology", "speech_language_therapy", "speech_language_therapist", "קלינאות תקשורת", "קלינאית תקשורת"] },
  { key: "pt", label: "פיזיותרפיה", aliases: ["physical_therapist", "physical_therapy", "physiotherapy", "פיזיותרפיה", "פיזיותרפיסט"] },
  { key: "psychology", label: "פסיכולוגיה / טיפול רגשי", aliases: ["psychologist", "psychology", "פסיכולוג", "פסיכולוגיה", "טיפול רגשי", "emotional_therapist", "emotional_therapy"] },
  { key: "social_work", label: "עבודה סוציאלית", aliases: ["social_worker", "social_work", "social work", "עבודה סוציאלית", "עובד סוציאלי"] },
  { key: "education", label: "חינוך מיוחד / הוראה מותאמת", aliases: ["class_teacher", "special_education", "special_education_teacher", "adapted_education", "חינוך מיוחד", "הוראה מותאמת", "מחנכת", "מורה"] },
  { key: "kindergarten", label: "גננת", aliases: ["kindergarten_teacher", "kindergarten", "גננת", "גנן"] },
  { key: "behavior", label: "ניתוח התנהגות", aliases: ["behavior_analyst", "behavioral_analyst", "behavior_analysis", "behavioral_analysis", "aba", "ניתוח התנהגות", "מנתח התנהגות"] },
];

function professionKey(value?: string) {
  const catalogProfession = resolveWorksheetProfession(value);
  if (catalogProfession) {
    const alias = PROFESSION_ALIASES.find(({ aliases }) =>
      aliases.some((item) => resolveWorksheetProfession(item) === catalogProfession),
    );
    if (alias) return alias.key;
  }
  const normalized = (value || "").trim().toLocaleLowerCase().replace(/[\s-]+/g, "_");
  if (!normalized) return "";
  return PROFESSION_ALIASES.find(({ key, aliases }) =>
    normalized === key || aliases.some((alias) =>
      normalized === alias.toLocaleLowerCase().replace(/[\s-]+/g, "_"),
    ),
  )?.key || normalized;
}

function professionLabel(value?: string) {
  const key = professionKey(value);
  return PROFESSION_ALIASES.find((profession) => profession.key === key)?.label || value || "";
}

const PREPARATION_ACTIVITY_OPTIONS = Object.entries(ACTIVITY_TYPE_LABELS)
  .filter(([value]) =>
    value !== "visual-sequence" &&
    value !== "choice-board" &&
    value !== "turn-taking",
  );

function templateFitsAge(age: number, ageRange: string) {
  const range = ageRange.match(/^(\d+)[–-](\d+)$/);
  if (!Number.isFinite(age)) return true;
  return Boolean(range && age >= Number(range[1]) && age <= Number(range[2]));
}

function resolveChildWorksheetAge(child: Child): number | null {
  if (typeof child.age === "number" && Number.isFinite(child.age) && child.age >= 0 && child.age <= 120) {
    return child.age;
  }
  const rawAge: unknown = (child as unknown as { age?: unknown }).age;
  if (typeof rawAge === "string") {
    const parsedAge = Number(rawAge.trim().replace(",", "."));
    if (Number.isFinite(parsedAge) && parsedAge >= 0 && parsedAge <= 120) return parsedAge;
  }
  const birthDateValue = (child as Child & { birthDate?: string }).birthDate;
  if (typeof birthDateValue !== "string") return null;
  const match = birthDateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const birthDate = new Date(Date.UTC(year, month - 1, day));
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() < month - 1 ||
    (today.getUTCMonth() === month - 1 && today.getUTCDate() < day)
  ) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export default function PreparationWorkspace({
  child,
  profession,
  approvedGoals,
  sessions = EMPTY_SESSIONS,
  onCompleteProfile,
}: PreparationWorkspaceProps) {
  const navigate = useNavigate();
  const {
    preparations,
    isLoading,
    error,
    refetch,
    update,
    createTemplateFallback: saveTemplateFallback,
  } = useSessionPreparations(child.id);
  const next = useMemo(() => nextScheduledSession(child.schedule), [child.schedule]);
  const goalGroups = useMemo(() => {
    const activeGoals = (approvedGoals || child.yearlyGoals || [])
      .filter((goal) => goal.id && goal.description && goal.status !== "achieved");
    const selectedProfession = professionKey(profession);
    const matching: typeof activeGoals = [];
    const unscoped: typeof activeGoals = [];
    const other: typeof activeGoals = [];
    for (const goal of activeGoals) {
      const goalProfession = professionKey(goal.profession);
      if (!goalProfession) unscoped.push(goal);
      else if (!selectedProfession || goalProfession === selectedProfession) matching.push(goal);
      else other.push(goal);
    }
    return { matching, unscoped, other, all: [...matching, ...unscoped] };
  }, [approvedGoals, child.yearlyGoals, profession]);
  const eligibleGoals = goalGroups.all;
  const worksheetAge = resolveChildWorksheetAge(child);
  const profileComplete = isWorksheetProfileComplete(child);
  const preparationTemplates = useMemo(() => {
    const professionModule = getWorksheetProfessionModule(profession);
    const allowedTemplates = new Set(professionModule?.templateIds || []);
    return VISUAL_WORKSHEET_TEMPLATES.filter((template) =>
      allowedTemplates.has(template.templateId),
    );
  }, [profession]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [targetGoalChildId, setTargetGoalChildId] = useState(child.id);
  const [targetGoalId, setTargetGoalId] = useState("");
  const activeTargetGoalId =
    targetGoalChildId === child.id &&
    (targetGoalId === "" || eligibleGoals.some((goal) => goal.id === targetGoalId))
      ? targetGoalId
      : "";
  const activeTargetGoal = eligibleGoals.find((goal) => goal.id === activeTargetGoalId);
  const [quickThemeInterest, setQuickThemeInterest] = useState<
    SessionPreparationTemplateFallbackInput["themeInterest"] | ""
  >("");
  const [difficultyScaffoldingLevel, setDifficultyScaffoldingLevel] =
    useState<SessionPreparationTemplateFallbackInput["scaffoldingLevel"]>("partial_support");
  const [instruction, setInstruction] = useState("");
  const [manualDate, setManualDate] = useState(next?.date || localDateInput());
  const [generating, setGenerating] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [fallbackSaving, setFallbackSaving] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [recoveryErrorCode, setRecoveryErrorCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [docxDownloading, setDocxDownloading] = useState(false);
  const [docxEmailSending, setDocxEmailSending] = useState(false);
  const [docxStatus, setDocxStatus] = useState("");
  const attemptedAuto = useRef<string | null>(null);
  const [focus, setFocus] = useState("");
  const [structure, setStructure] = useState("");
  const [activities, setActivities] = useState("");
  const [materials, setMaterials] = useState("");
  const [therapistNotes, setTherapistNotes] = useState("");
  const [worksheetTitle, setWorksheetTitle] = useState("");
  const [worksheetChildMessage, setWorksheetChildMessage] = useState("");
  const [worksheetInstructions, setWorksheetInstructions] = useState("");
  const [worksheetPrompts, setWorksheetPrompts] = useState("");
  const [worksheetVisual, setWorksheetVisual] = useState<VisualWorksheetData | null>(null);
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateActivity, setTemplateActivity] = useState<VisualActivityType | "all">("all");
  const [templateDifficulty, setTemplateDifficulty] = useState<WorksheetDifficulty | "all">("all");
  const [templateAge, setTemplateAge] = useState("child");
  const [builderActivity, setBuilderActivity] = useState<VisualActivityType>("coloring");
  const [builderSkill, setBuilderSkill] = useState("מיומנות לתרגול");
  const [builderDifficulty, setBuilderDifficulty] = useState<WorksheetDifficulty>("easy");
  const [builderAge, setBuilderAge] = useState("5–8");
  const worksheetLibraryRef = useRef<HTMLDetailsElement>(null);
  const compatibleFallbackTemplates = useMemo(() => {
    if (worksheetAge === null) return [];
    return preparationTemplates.filter((template) => {
      const match = template.ageRange.match(/^(\d+)[–-](\d+)$/);
      return Boolean(
        match &&
          worksheetAge >= Number(match[1]) &&
          worksheetAge <= Number(match[2]) &&
          (!activeTargetGoal ||
            isWorksheetTemplateCompatibleForProfession(
              profession,
              template.templateId,
              activeTargetGoal,
            )),
      );
    });
  }, [activeTargetGoal, preparationTemplates, profession, worksheetAge]);
  const ageMatchedFallbackTemplateCount = useMemo(
    () =>
      preparationTemplates.filter((template) => {
        const match = template.ageRange.match(/^(\d+)[–-](\d+)$/);
        return Boolean(match && worksheetAge !== null && worksheetAge >= Number(match[1]) && worksheetAge <= Number(match[2]));
      }).length,
    [preparationTemplates, worksheetAge],
  );

  useEffect(() => {
    if (targetGoalChildId !== child.id) {
      setTargetGoalChildId(child.id);
      setTargetGoalId("");
      return;
    }
    if (!eligibleGoals.some((goal) => goal.id === targetGoalId)) {
      setTargetGoalId("");
    }
  }, [child.id, eligibleGoals, targetGoalChildId, targetGoalId]);

  const sorted = useMemo(
    () => [...preparations].sort((a, b) => {
      const dateOrder = b.session_date.localeCompare(a.session_date);
      if (dateOrder !== 0) return dateOrder;
      const createdOrder = Date.parse(b.created_at) - Date.parse(a.created_at);
      if (Number.isFinite(createdOrder) && createdOrder !== 0) return createdOrder;
      const updatedOrder = Date.parse(b.updated_at) - Date.parse(a.updated_at);
      if (Number.isFinite(updatedOrder) && updatedOrder !== 0) return updatedOrder;
      return b.id.localeCompare(a.id);
    }),
    [preparations],
  );
  const historyLabels = useMemo(() => {
    const sameDatePositions = new Map<string, number>();
    const sameDateTotals = new Map<string, number>();
    for (const item of sorted) {
      sameDateTotals.set(item.session_date, (sameDateTotals.get(item.session_date) || 0) + 1);
    }
    return new Map(sorted.map((item) => {
      const position = sameDatePositions.get(item.session_date) || 0;
      sameDatePositions.set(item.session_date, position + 1);
      const total = sameDateTotals.get(item.session_date) || 1;
      const revision = total > 1 ? ` · גרסה ${total - position}` : "";
      const automatic = item.generation_metadata?.automatic ? " · אוטומטית" : "";
      const source = ` · ${sessionPreparationSourceLabel(item)}`;
      return [item.id, `${dateLabel(item.session_date)}${revision}${automatic}${source}`];
    }));
  }, [sorted]);
  const current = sorted.find((item) => item.id === selectedId) ||
    (next && sorted.find((item) => item.session_date === next.date)) ||
    sorted[0] ||
    null;
  const currentPrimaryActivity = current?.activities?.[0];
  const currentLinkedGoal = current?.goal_links?.[0];
  const currentSingleGoalFocus =
    current?.generation_metadata?.single_goal_focus &&
    typeof current.generation_metadata.single_goal_focus === "object"
      ? current.generation_metadata.single_goal_focus as { description?: unknown; origin?: unknown }
      : null;
  const currentProvisionalFocus =
    currentSingleGoalFocus?.origin === "profession_library" &&
    typeof currentSingleGoalFocus.description === "string"
      ? currentSingleGoalFocus.description
      : "";
  const selectedWorksheetGoalId =
    activeTargetGoalId || currentLinkedGoal?.id || eligibleGoals[0]?.id || "";
  const selectedWorksheetGoal = eligibleGoals.find((goal) => goal.id === selectedWorksheetGoalId);
  const selectedWorksheetGoalForDialog = approvedGoals
    ? approvedGoals.find((goal) => goal.id === selectedWorksheetGoalId)
    : selectedWorksheetGoal;
  const initialWorksheetGoalId = selectedWorksheetGoalForDialog?.id;
  const currentVisualValue = current?.worksheet?.visual;
  const currentVisual = isVisualWorksheetData(currentVisualValue)
    ? currentVisualValue
    : null;
  const currentVisualTemplate = currentVisual
    ? preparationTemplates.find((template) => template.templateId === currentVisual.templateId)
    : undefined;

  useEffect(() => {
    if (current?.id && current.id !== selectedId) setSelectedId(current.id);
  }, [current?.id, selectedId]);

  useEffect(() => {
    if (!current) return;
    setFocus(current.therapist_plan?.focus || "");
    setStructure(
      (current.therapist_plan?.session_structure || [])
        .map((item) => [item.duration, item.activity, item.purpose].filter(Boolean).join(" | "))
        .join("\n"),
    );
    setActivities((current.activities || []).map((item) => item.name).join("\n"));
    setMaterials(listText(current.materials));
    setTherapistNotes(current.therapist_plan?.therapist_notes || "");
    setWorksheetTitle(current.worksheet?.title || "");
    setWorksheetChildMessage(current.worksheet?.child_message || "");
    setWorksheetInstructions(current.worksheet?.instructions || "");
    setWorksheetPrompts(listText(current.worksheet?.prompts));
    setWorksheetVisual(isVisualWorksheetData(current.worksheet?.visual) ? current.worksheet.visual : null);
  }, [current?.id]);

  const filteredTemplates = useMemo(() => {
    const query = templateSearch.trim().toLocaleLowerCase();
    return preparationTemplates.filter((template) =>
      (templateActivity === "all" || template.activityType === templateActivity) &&
      (templateDifficulty === "all" || template.difficulty === templateDifficulty) &&
      (templateAge === "child" ? templateFitsAge(worksheetAge ?? Number.NaN, template.ageRange) : templateAge === "all" || template.ageRange === templateAge) &&
      (!query || `${template.title} ${template.skill}`.toLocaleLowerCase().includes(query)),
    );
  }, [preparationTemplates, templateActivity, templateAge, templateDifficulty, templateSearch, worksheetAge]);

  useEffect(() => {
    const attemptKey = next ? `${child.id}:${next.date}` : "";
    if (isLoading || error || !next || !profileComplete || attemptedAuto.current === attemptKey) return;
    const hasPreparation = preparations.some(
      (item) => item.session_date === next.date && ["ready", "generating"].includes(item.status),
    );
    if (hasPreparation) {
      attemptedAuto.current = attemptKey;
      return;
    }
    attemptedAuto.current = attemptKey;
    setAutoGenerating(true);
    generateSessionPreparation({
      childId: child.id,
      sessionDate: next.date,
      profession: professionLabel(profession),
      ...(activeTargetGoalId ? { targetGoalId: activeTargetGoalId } : {}),
      quickThemeInterest: quickThemeInterest || undefined,
      difficultyScaffoldingLevel,
      automatic: true,
    })
      .then(({ data, error: generationError }) => {
        if (generationError) {
          setRecoveryError(generationError?.message || "לא ניתן ליצור את ההכנה באופן בטוח.");
          setRecoveryErrorCode(generationError?.code || "");
        } else {
          if (typeof data?.preparationId === "string") setSelectedId(data.preparationId);
          setRecoveryError("");
          setRecoveryErrorCode("");
          refetch();
        }
      })
      .finally(() => setAutoGenerating(false));
  }, [
    child.id,
    difficultyScaffoldingLevel,
    error,
    isLoading,
    next,
    preparations,
    profession,
    quickThemeInterest,
    refetch,
    activeTargetGoalId,
    profileComplete,
  ]);

  const generate = async () => {
    if (!manualDate || generating) return;
    if (!profileComplete) {
      showError("כדי ליצור הכנה יש להשלים פרופיל ילד/ה: גיל ולפחות 3 מתוך 6 תחומי התפקוד.");
      onCompleteProfile?.();
      return;
    }
    setRecoveryError("");
    setRecoveryErrorCode("");
    setGenerating(true);
    try {
      const { data, error: generationError } = await generateSessionPreparation({
        childId: child.id,
        sessionDate: manualDate,
        profession: professionLabel(profession),
        therapistInstruction: instruction,
        targetGoalId: activeTargetGoalId || undefined,
        quickThemeInterest: quickThemeInterest || undefined,
        difficultyScaffoldingLevel,
        automatic: false,
        force: true,
      });
      if (generationError) throw generationError;
      if (typeof data?.preparationId === "string") setSelectedId(data.preparationId);
      setInstruction("");
      await refetch();
      showSuccess("הצעת ההכנה נוצרה ונשמרה בהיסטוריה");
    } catch (generationError: any) {
      setRecoveryError(
        generationError?.message || "לא ניתן ליצור כרגע הכנה שעומדת בבדיקות הבטיחות.",
      );
      setRecoveryErrorCode(generationError?.code || "");
    } finally {
      setGenerating(false);
    }
  };

  const useTemplateFallback = async (
    templateId: SessionPreparationTemplateFallbackInput["templateId"],
  ) => {
    if (!manualDate || !profileComplete || fallbackSaving) return;
    setFallbackSaving(true);
    try {
      const created = await saveTemplateFallback({
        childId: child.id,
        sessionDate: manualDate,
        templateId,
        ...(activeTargetGoalId ? { targetGoalId: activeTargetGoalId } : {}),
        ...(quickThemeInterest ? { themeInterest: quickThemeInterest } : {}),
        scaffoldingLevel: difficultyScaffoldingLevel,
        therapistInstruction: instruction,
      });
      setSelectedId(created.id);
      setRecoveryError("");
      setRecoveryErrorCode("");
      showSuccess("ההכנה נשמרה מתבנית ספריית StepUp");
    } catch (fallbackError: any) {
      setRecoveryError(fallbackError?.message || "לא ניתן לשמור את התבנית כרגע.");
      setRecoveryErrorCode(fallbackError?.code || "");
    } finally {
      setFallbackSaving(false);
    }
  };

  const save = async (): Promise<boolean> => {
    if (!current || saving) return false;
    if (worksheetVisual && (!worksheetVisual.skill.trim() || !worksheetVisual.ageRange.trim())) {
      showError("צריך למלא מיומנות וטווח גיל בדף העבודה");
      return false;
    }
    setSaving(true);
    try {
      const parsedStructure = structure
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [duration, activity, purpose] = line.split("|").map((item) => item.trim());
          return { duration, activity: activity || duration, purpose: purpose || "" };
        });
      const existingActivities = current.activities || [];
      await update(current.id, {
        therapist_plan: { focus, session_structure: parsedStructure, therapist_notes: therapistNotes },
        activities: activities.split("\n").map((name) => name.trim()).filter(Boolean).map((name, index) => ({
          name,
          rationale: existingActivities.find((item) => item.name === name)?.rationale || existingActivities[index]?.rationale || "",
          evidence: existingActivities.find((item) => item.name === name)?.evidence || existingActivities[index]?.evidence || [],
          steps: existingActivities[index]?.steps || [],
          materials: existingActivities[index]?.materials || [],
          age_adaptation: existingActivities[index]?.age_adaptation || "",
          environmental_adaptations: existingActivities[index]?.environmental_adaptations || [],
          scaffolding: existingActivities[index]?.scaffolding || {},
          goal_links: existingActivities[index]?.goal_links || [],
        })),
        materials: materials.split("\n").map((item) => item.trim()).filter(Boolean),
        worksheet: {
          ...current.worksheet,
          title: worksheetTitle,
          child_message: worksheetChildMessage,
          instructions: worksheetInstructions,
          prompts: worksheetPrompts.split("\n").map((item) => item.trim()).filter(Boolean),
          ...(worksheetVisual ? { visual: worksheetVisual } : { visual: null }),
        },
      });
      showSuccess("ההכנה נשמרה");
      return true;
    } catch (saveError: any) {
      showError(saveError?.message || "לא ניתן לשמור את ההכנה כרגע");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const selectTemplate = (template: (typeof VISUAL_WORKSHEET_TEMPLATES)[number]) => {
    const worksheet = worksheetFromTemplate(template);
    setWorksheetTitle(worksheet.title);
    setWorksheetChildMessage(worksheet.child_message);
    setWorksheetInstructions(worksheet.instructions);
    setWorksheetPrompts("");
    setWorksheetVisual(worksheet.visual);
  };

  const createFromSelection = () => {
    const template = preparationTemplates.find(
      (item) => item.activityType === builderActivity && item.difficulty === builderDifficulty,
    ) || preparationTemplates.find((item) => item.activityType === builderActivity);
    if (!template) return;
    const worksheet = worksheetFromTemplate(template);
    const skill = builderSkill.trim() || template.skill;
    setWorksheetTitle(`תרגול ${skill}`);
    setWorksheetChildMessage("");
    setWorksheetInstructions(worksheet.instructions);
    setWorksheetPrompts("");
    setWorksheetVisual({
      ...worksheet.visual,
      skill,
      difficulty: builderDifficulty,
      ageRange: builderAge.trim() || template.ageRange,
    });
  };

  const openWorksheet = async () => {
    if (await save()) {
      navigate(`/child/${child.id}/preparation/${current!.id}/worksheet`);
    }
  };
  const downloadPreparationDocx = async () => {
    if (!current || docxDownloading || docxEmailSending) return;
    if (!profileComplete) {
      showError("כדי להפיק את המסמך יש להשלים את פרופיל הילד/ה.");
      onCompleteProfile?.();
      return;
    }
    setDocxDownloading(true);
    setDocxStatus("");
    try {
      if (!(await save())) return;
      await downloadSessionPreparationDocx(current.id);
      setDocxStatus("קובץ ההכנה המשולב מוכן להורדה.");
    } catch (error: any) {
      setDocxStatus(error?.message || "לא ניתן להפיק את קובץ ההכנה כרגע.");
    } finally {
      setDocxDownloading(false);
    }
  };
  const emailPreparationDocx = async () => {
    if (!current || docxDownloading || docxEmailSending) return;
    if (!profileComplete) {
      showError("כדי לשלוח את המסמך יש להשלים את פרופיל הילד/ה.");
      onCompleteProfile?.();
      return;
    }
    setDocxEmailSending(true);
    setDocxStatus("");
    try {
      if (!(await save())) return;
      await emailSessionPreparationDocx(current.id);
      setDocxStatus("קישור מאובטח להורדת קובץ ההכנה נשלח לכתובת המייל המאומתת בחשבון.");
      showSuccess("קישור מאובטח נשלח למייל שלך");
    } catch (error: any) {
      setDocxStatus(error?.message || "שליחת הקישור נכשלה. אפשר לנסות שוב או להוריד את הקובץ.");
    } finally {
      setDocxEmailSending(false);
    }
  };
  const selectedGoalInvalid = recoveryErrorCode === "session_preparation_goal_invalid";
  const recoveryTitle =
    recoveryErrorCode === "session_preparation_provider_failure"
      ? "שירות יצירת ההצעות אינו זמין"
      : recoveryErrorCode === "save_failed"
        ? "ההכנה לא נשמרה"
        : recoveryErrorCode === "session_preparation_contract_no_supported_activities"
          ? "לא נמצאה פעילות מאושרת למקצוע ולגיל שבתיק"
        : selectedGoalInvalid
          ? "המטרה שנבחרה אינה זמינה"
          : "יצירת ההכנה לא הצליחה";

  return (
    <>
    <Card className="min-w-0 border-none shadow-sm" dir="rtl">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Sparkles className="w-5 h-5 text-primary" />
          הכנה למפגש הבא
          {autoGenerating && <span className="text-xs font-normal text-slate-400">נוצרת ברקע...</span>}
        </CardTitle>
        <p className="text-xs text-slate-500">
          הצעה מקצועית לעריכה. היא אינה מחליפה שיקול דעת ואינה יוצרת תיעוד של מפגש.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4 space-y-3">
          <div className="min-w-0 flex items-start gap-2 break-words text-sm font-bold text-primary">
            <Wand2 className="w-4 h-4" />
            {next ? `המפגש הבא: ${dateLabel(next.date)}${next.time ? ` בשעה ${next.time}` : ""}` : "אין מפגש מתוזמן"}
          </div>
          <p className="text-[11px] text-slate-500">
            {next ? "הכנה תיווצר אוטומטית פעם אחת לכל תאריך. אפשר לבקש מיקוד אחר וליצור גרסה חדשה." : "אפשר ליצור הכנה גם לילד ללא לוח שבועי, בלי ליצור מפגש ביומן."}
          </p>
          {!profileComplete && (
            <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between" role="status" data-testid="preparation-profile-required">
              <span>נדרש פרופיל מלא: גיל ולפחות 3 מתוך 6 תחומי תפקוד.</span>
              {onCompleteProfile && (
                <Button type="button" size="sm" variant="outline" onClick={onCompleteProfile}>
                  השלמת פרופיל
                </Button>
              )}
            </div>
          )}
          <div className="space-y-3 rounded-xl border border-white/80 bg-white/80 p-3">
            <label className="block space-y-1 text-xs font-semibold text-slate-700">
              מטרה מאושרת למפגש
              <select
                data-testid="select-preparation-target-goal"
                value={activeTargetGoalId}
                onChange={(event) => {
                  setTargetGoalChildId(child.id);
                  setTargetGoalId(event.target.value);
                }}
                disabled={generating || autoGenerating}
                className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal disabled:bg-slate-50"
              >
                <option value="">בחירה אוטומטית לפי התקדמות</option>
                {goalGroups.matching.length > 0 && (
                      <optgroup label={profession ? `מטרות מאושרות למקצוע ${professionLabel(profession)}` : "מטרות מאושרות עם שיוך מקצוע"}>
                        {goalGroups.matching.map((goal) => (
                          <option key={goal.id} value={goal.id}>{goal.description}{goal.category ? ` · ${goal.category}` : ""}</option>
                        ))}
                      </optgroup>
                )}
                {goalGroups.unscoped.length > 0 && (
                      <optgroup label="מטרות פעילות ללא שיוך מקצוע">
                        {goalGroups.unscoped.map((goal) => (
                          <option key={goal.id} value={goal.id}>{goal.description}{goal.category ? ` · ${goal.category}` : ""}</option>
                        ))}
                      </optgroup>
                )}
                {goalGroups.other.length > 0 && (
                      <optgroup label="מטרות ממקצוע אחר — אינן זמינות להכנה זו">
                        {goalGroups.other.map((goal) => (
                          <option key={goal.id} value={goal.id} disabled>
                            {goal.description}{goal.category ? ` · ${goal.category}` : ""}{goal.profession ? ` · ${goal.profession}` : ""}
                          </option>
                        ))}
                      </optgroup>
                )}
              </select>
            </label>
            {goalGroups.other.length > 0 && (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600" role="status">
                מטרות ממקצוע אחר מוצגות לעיון בלבד, ולא ישולבו בהכנה של {professionLabel(profession) || "המקצוע הנוכחי"}.
              </p>
            )}
            {!activeTargetGoalId && (
              <p className="text-xs text-slate-600">
                אם לא תיבחר מטרה, המערכת תבחר מטרה פעילה אחת לפי ההתקדמות האחרונה; אם אין תל״א פעילה, יוצע מיקוד מקצועי אחד לבדיקה.
              </p>
            )}
            <details
              className="rounded-lg border border-slate-200 bg-slate-50 px-3"
              data-testid="preparation-adjustments-disclosure"
            >
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                התאמות נוספות
                <span className="text-[11px] font-normal text-slate-500">עניין, תיווך והערה למפגש</span>
              </summary>
              <div className="space-y-4 pb-3">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-700">תחום עניין שאפשר לשלב (רשות)</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={quickThemeInterest === "" ? "default" : "outline"}
                      aria-pressed={quickThemeInterest === ""}
                      data-testid="chip-preparation-theme-none"
                      className="h-9 rounded-full px-3 text-xs"
                      onClick={() => setQuickThemeInterest("")}
                    >
                      ללא בחירה
                    </Button>
                    {QUICK_THEME_OPTIONS.map((theme) => (
                      <Button
                        key={theme.id}
                        type="button"
                        size="sm"
                        variant={quickThemeInterest === theme.id ? "default" : "outline"}
                        aria-pressed={quickThemeInterest === theme.id}
                        data-testid={`chip-preparation-theme-${theme.id}`}
                        className="h-9 rounded-full px-3 text-xs"
                        onClick={() => setQuickThemeInterest(theme.id)}
                      >
                        {theme.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-700">רמת התיווך המבוקשת</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {SCAFFOLDING_OPTIONS.map((level) => (
                      <Button
                        key={level.id}
                        type="button"
                        variant={difficultyScaffoldingLevel === level.id ? "default" : "outline"}
                        aria-pressed={difficultyScaffoldingLevel === level.id}
                        data-testid={`chip-preparation-support-${level.id}`}
                        className={`h-auto min-h-11 w-full whitespace-normal px-3 py-2 text-xs font-semibold leading-5 ${
                          difficultyScaffoldingLevel === level.id
                            ? "ring-2 ring-primary/20 shadow-sm"
                            : "hover:border-primary/50"
                        }`}
                        onClick={() => setDifficultyScaffoldingLevel(level.id)}
                      >
                        {level.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  הערה למפגש (רשות)
                  <Input
                    value={instruction}
                    onChange={(event) => setInstruction(event.target.value)}
                    placeholder="מה השתנה או במה תרצו להתמקד במפגש?"
                    className="bg-white font-normal"
                  />
                </label>
              </div>
            </details>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <label className="block space-y-1 text-xs font-semibold text-slate-700">
              תאריך להכנה
              <Input type="date" value={manualDate} onChange={(event) => setManualDate(event.target.value)} className="bg-white" />
            </label>
            <Button onClick={generate} disabled={generating || !manualDate || !profileComplete} className="min-h-11 w-full gap-2 self-end sm:w-auto">
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {generating ? "יוצר..." : "צור / רענן הכנה"}
            </Button>
          </div>
        </div>

        {recoveryError && (
          <section
            className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"
            aria-live="polite"
            data-testid="preparation-recovery-panel"
          >
            <div className="flex items-start gap-2 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">{recoveryTitle}</p>
                <p className="mt-1 text-xs leading-5">{recoveryError}</p>
                {selectedGoalInvalid ? (
                  <p className="mt-1 text-xs leading-5">
                    רעננו את פרטי הילד ובחרו מטרה פעילה ומאושרת לפני ניסיון נוסף.
                  </p>
                ) : (
                  <p className="mt-1 text-xs leading-5">
                    אפשר לבחור תבנית מוכנה, לקשר אותה למטרה המאושרת שנבחרה ולבדוק את ההתאמה לפני השימוש.
                  </p>
                )}
              </div>
            </div>
            {!selectedGoalInvalid && (
              <Button
                type="button"
                variant="outline"
                disabled={generating || fallbackSaving || !manualDate}
                data-testid="button-retry-preparation-with-wizard"
                className="w-full bg-white sm:w-auto"
                onClick={generate}
              >
                {generating ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Wand2 className="ml-2 h-4 w-4" />}
                נסה שוב עם הבחירות
              </Button>
            )}
            {selectedGoalInvalid ? null : !eligibleGoals.length ? (
              <p className="rounded-lg bg-white/80 p-3 text-xs text-slate-700">
                אפשר לנסות שוב יצירה גם בלי לבחור מטרה; המערכת תבחר מיקוד מקצועי אחד. אפשר גם להשתמש בתבנית מתאימה לגיל ולמקצוע.
              </p>
            ) : compatibleFallbackTemplates.length ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-amber-950">
                  תבניות שמתאימות למטרה ולגיל {worksheetAge ?? "לא ידוע"}
                </p>
                {activeTargetGoal && (
                  <p className="text-[11px] leading-5 text-amber-900">
                    התאמה לפי המטרה: {activeTargetGoal.description}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {compatibleFallbackTemplates.map((template) => (
                    <Button
                      key={template.templateId}
                      type="button"
                      variant="outline"
                      disabled={fallbackSaving || generating || autoGenerating || !profileComplete}
                      data-testid={`button-use-fallback-template-${template.templateId}`}
                      className="h-auto min-h-11 justify-between whitespace-normal bg-white px-3 py-2 text-right"
                      onClick={() =>
                        useTemplateFallback(
                          template.templateId as SessionPreparationTemplateFallbackInput["templateId"],
                        )
                      }
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{template.title}</span>
                        <span className="block text-xs font-normal text-slate-500">{template.skill}</span>
                      </span>
                      {fallbackSaving ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <FileText className="h-4 w-4 shrink-0" />}
                    </Button>
                  ))}
                </div>
                <p className="text-[11px] leading-5 text-amber-900">
                  התבניות הן חומרי פעילות של StepUp, לא אישור קליני חיצוני. יש להפעיל שיקול דעת מקצועי.
                </p>
              </div>
            ) : (
              <p className="rounded-lg bg-white/80 p-3 text-xs text-slate-700">
                {ageMatchedFallbackTemplateCount === 0
                  ? "לא נמצאה כרגע תבנית מוכנה לגיל הרשום בתיק. אין בכך כדי לחסום יצירת הכנה חדשה."
                  : !activeTargetGoal
                    ? "לא נמצאה תבנית תואמת לגיל ולמקצוע. עדיין אפשר ליצור הכנה עם מיקוד מקצועי וללא דף עבודה."
                    : "לא נמצאה תבנית מוכנה שמותאמת אוטומטית למטרה. אפשר לנסות שוב את יצירת ההכנה או לבחור תבנית ולבדוק אותה ידנית."}
              </p>
            )}
            {eligibleGoals.length > 0 && compatibleFallbackTemplates.length > 0 && (
              <ClinicalWorkDisclaimer className="border-amber-100 bg-white/80" />
            )}
          </section>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> טוען הכנות...</div>
        ) : error ? (
          <div data-testid="text-preparations-load-error" className="rounded-2xl border border-dashed border-red-200 bg-red-50 p-5 text-center text-sm text-red-700">
            לא ניתן לטעון את היסטוריית ההכנות.
            <Button variant="outline" size="sm" className="mr-2" onClick={() => refetch()}>נסה שוב</Button>
          </div>
        ) : !current ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
            עדיין אין הכנה למפגש. אפשר ליצור אחת מהטופס למעלה.
          </div>
        ) : (
          <>
            <div className="flex flex-col items-stretch justify-between gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0 flex items-center gap-2 break-words text-sm font-bold text-slate-800">
                <Calendar className="w-4 h-4 text-primary" />
                {dateLabel(current.session_date)}
                <span className="text-[10px] rounded-full bg-amber-50 text-amber-700 px-2 py-1">
                  {current.generation_metadata?.fallback_source === "stepup_visual_worksheet_library"
                    ? "תבנית ספרייה · לעריכה"
                    : "הצעה לעריכה"}
                </span>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <Button
                  type="button"
                  size="sm"
                  className="min-w-0 flex-1 gap-1 sm:flex-none"
                  onClick={downloadPreparationDocx}
                  disabled={docxDownloading || docxEmailSending || saving || !profileComplete}
                  data-testid="button-download-preparation-docx"
                >
                  {docxDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                  הכנה ודף עבודה (Word)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="min-w-0 flex-1 gap-1 sm:flex-none"
                  onClick={emailPreparationDocx}
                  disabled={docxDownloading || docxEmailSending || saving || !profileComplete}
                  data-testid="button-email-preparation-docx"
                >
                  {docxEmailSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                  שליחה למייל שלי
                </Button>
                <Button size="sm" className="min-w-0 flex-1 gap-1 sm:flex-none" onClick={save} disabled={saving}>
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} שמור עריכה
                </Button>
              </div>
            </div>
            <details className="rounded-lg border border-slate-200 bg-white px-3" data-testid="preparation-result-actions">
              <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-slate-700">
                פעולות נוספות להכנה
              </summary>
              <div className="flex flex-wrap gap-2 pb-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-10"
                  onClick={() => navigate(`/child/${child.id}/preparation/${current.id}/worksheet`)}
                >
                  <FileText className="h-3.5 w-3.5" /> תצוגת דף לילד/ה
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-10"
                  onClick={() => {
                    if (worksheetLibraryRef.current) worksheetLibraryRef.current.open = true;
                  }}
                  data-testid="button-open-worksheet-library"
                >
                  בחירת דף אחר
                </Button>
              </div>
            </details>
            <p
              className={`rounded-lg px-3 py-2 text-xs ${docxStatus.includes("נכשלה") || docxStatus.includes("לא ניתן") ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-600"}`}
              role="status"
              aria-live="polite"
              data-testid="preparation-docx-status"
            >
              {docxStatus || "אפשר להפיק מסמך Word ממוקד הכולל הנחיות ודף פעילות תואם, או הנחיות בלבד כשאין תבנית מתאימה."}
            </p>
            <section
              className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3"
              aria-label="הצעות מותאמות לילד ולמפגש"
              data-testid="preparation-tailoring-summary"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="text-sm font-bold text-slate-900">ההתאמה בהכנה</h3>
                <p className="text-xs text-slate-600">
                  {[professionLabel(profession), worksheetAge !== null ? `גיל ${worksheetAge}` : "", dateLabel(current.session_date)]
                    .filter(Boolean)
                    .join(" · ") || "פרטי גיל ומקצוע אינם זמינים"}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="min-w-0 space-y-1.5" data-testid="child-tailoring-summary">
                  <p className="break-words text-xs leading-5 text-slate-700">
                    <strong>מטרה / מיקוד: </strong>
                    {currentLinkedGoal?.description ||
                      (currentProvisionalFocus
                        ? `מיקוד מוצע — לא מטרה מאושרת בתל״א: ${currentProvisionalFocus}`
                        : "לא קושרה מטרה מאושרת להצעה זו")}
                  </p>
                  <p className="break-words text-xs leading-5 text-slate-700">
                    <strong>פעילות / דף: </strong>
                    {current.generation_metadata?.instructions_only
                      ? "לא נמצאה פעילות או תבנית שמתאימה ישירות למטרה; המסמך יכלול הנחיות ממוקדות בלבד."
                      : currentVisual?.skill || currentPrimaryActivity?.goal || currentPrimaryActivity?.name || "טרם נבחרה פעילות"}
                    {currentVisual && (
                      <span className="text-slate-500">
                        {" "}· {DIFFICULTY_LABELS[currentVisual.difficulty]} · טווח גיל {currentVisual.ageRange}
                      </span>
                    )}
                  </p>
                </div>
                <div className="min-w-0 space-y-1.5" data-testid="session-tailoring-summary">
                  <p className="break-words text-xs leading-5 text-slate-700">
                    <strong>מיקוד למפגש: </strong>
                    {current.therapist_plan?.focus || "אפשר להוסיף מיקוד לפני המפגש"}
                  </p>
                  <p className="break-words text-xs leading-5 text-slate-700">
                    <strong>פעילות ראשית: </strong>
                    {currentPrimaryActivity?.name || current.therapist_plan?.session_structure?.[0]?.activity || "אפשר לבחור פעילות מההצעות"}
                    {current.therapist_plan?.session_structure?.[0] && (
                      <span className="text-slate-500">
                        {" "}· {[current.therapist_plan.session_structure[0].duration, current.therapist_plan.session_structure[0].purpose]
                          .filter(Boolean)
                          .join(" · ") || "שלב אחד בכל פעם"}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <details className="rounded-lg border border-white bg-white/80 px-3 py-2 text-xs text-slate-700" data-testid="preparation-adaptation-details">
                <summary className="cursor-pointer font-semibold text-slate-800">התאמות, תיווך והערת המטפלת</summary>
                <div className="mt-2 space-y-1 leading-5">
                  {currentPrimaryActivity?.age_adaptation && <p>התאמת גיל: {currentPrimaryActivity.age_adaptation}</p>}
                  {currentPrimaryActivity?.environmental_adaptations?.map((adaptation, index) => (
                    <p key={`environment-${index}`}>סביבה: {adaptation}</p>
                  ))}
                  {currentPrimaryActivity?.scaffolding?.if_too_hard && (
                    <p>אם קשה: {currentPrimaryActivity.scaffolding.if_too_hard}</p>
                  )}
                  {currentPrimaryActivity?.scaffolding?.if_too_easy && (
                    <p>אם קל: {currentPrimaryActivity.scaffolding.if_too_easy}</p>
                  )}
                  {!currentPrimaryActivity?.age_adaptation &&
                    !currentPrimaryActivity?.environmental_adaptations?.length &&
                    !currentPrimaryActivity?.scaffolding?.if_too_hard &&
                    !currentPrimaryActivity?.scaffolding?.if_too_easy && (
                      <p>לא נשמר פירוט תיווך בהצעה זו.</p>
                    )}
                  {currentVisualTemplate && <p>תבנית: {currentVisualTemplate.title}</p>}
                  {current.therapist_instruction?.trim() && (
                    <p className="whitespace-pre-wrap border-t border-slate-200 pt-2">
                      <strong>הערת המטפלת: </strong>{current.therapist_instruction}
                    </p>
                  )}
                </div>
              </details>
            </section>
            <details
              ref={worksheetLibraryRef}
              className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4"
              data-testid="worksheet-library-disclosure"
            >
              <summary id="worksheet-library-heading" className="flex min-h-[44px] cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-lg text-sm font-bold text-indigo-950" data-testid="summary-worksheet-library">
                ספריית דפי עבודה מקוריים
                <span className="text-xs font-normal text-slate-600">
                  {preparationTemplates.length} תבניות · פתחו לבחירה ולהתאמה
                </span>
              </summary>
              <p className="mt-2 text-xs text-slate-600">בחירת דוגמה יוצרת עותק לעריכה בהכנה הזו; פריט הספרייה נשאר ללא שינוי.</p>
              <section className="mt-3 space-y-3" aria-labelledby="worksheet-library-heading">
              <div className="space-y-2 rounded-xl border border-indigo-100 bg-white p-3">
                <p className="text-xs font-bold text-slate-700">יצירת דף לפי בחירה</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-xs font-semibold text-slate-600">סוג פעילות
                    <select data-testid="select-worksheet-builder-activity" value={builderActivity} onChange={(event) => setBuilderActivity(event.target.value as VisualActivityType)} className="mt-1 h-10 w-full rounded-md border bg-white px-3 text-sm">
                      {PREPARATION_ACTIVITY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">מיומנות
                    <Input data-testid="input-worksheet-builder-skill" value={builderSkill} onChange={(event) => setBuilderSkill(event.target.value)} maxLength={120} className="mt-1 bg-white" />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">רמת קושי
                    <select data-testid="select-worksheet-builder-level" value={builderDifficulty} onChange={(event) => setBuilderDifficulty(event.target.value as WorksheetDifficulty)} className="mt-1 h-10 w-full rounded-md border bg-white px-3 text-sm">
                      {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">טווח גיל
                    <Input data-testid="input-worksheet-builder-age" value={builderAge} onChange={(event) => setBuilderAge(event.target.value)} maxLength={30} className="mt-1 bg-white" />
                  </label>
                </div>
                <Button data-testid="button-create-visual-worksheet" size="sm" onClick={createFromSelection}>
                  יצירת דף ותצוגה מקדימה
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <label className="relative">
                  <span className="sr-only">חיפוש דפי עבודה</span>
                  <Search className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                  <Input data-testid="input-worksheet-search" value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} placeholder="חיפוש לפי מיומנות או שם" className="bg-white pr-9" />
                </label>
                <label>
                  <span className="sr-only">סינון לפי פעילות</span>
                  <select data-testid="select-worksheet-activity" value={templateActivity} onChange={(event) => setTemplateActivity(event.target.value as VisualActivityType | "all")} className="h-10 w-full rounded-md border bg-white px-3 text-sm">
                    <option value="all">כל סוגי הפעילות</option>
                    {PREPARATION_ACTIVITY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">סינון לפי רמה</span>
                  <select data-testid="select-worksheet-difficulty" value={templateDifficulty} onChange={(event) => setTemplateDifficulty(event.target.value as WorksheetDifficulty | "all")} className="h-10 w-full rounded-md border bg-white px-3 text-sm">
                    <option value="all">כל הרמות</option>
                    {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  <span className="sr-only">סינון לפי גיל</span>
                  <select data-testid="select-worksheet-age-filter" value={templateAge} onChange={(event) => setTemplateAge(event.target.value)} className="h-10 w-full rounded-md border bg-white px-3 text-sm">
                    <option value="child">{worksheetAge !== null ? `מתאים לגיל הילד/ה (${worksheetAge})` : "הגיל לא ידוע · כל הטווחים"}</option>
                    <option value="all">כל טווחי הגיל</option>
                    {[...new Set(preparationTemplates.map((template) => template.ageRange))].map((age) => <option key={age} value={age}>{age}</option>)}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {filteredTemplates.map((template) => (
                  <article key={template.templateId} className="rounded-xl border bg-white p-3">
                    <p className="font-bold text-sm">{template.title}</p>
                    <p className="mt-1 text-xs text-slate-600">{ACTIVITY_TYPE_LABELS[template.activityType]} · {template.skill}</p>
                    <p className="mt-1 text-[11px] text-slate-500">רמה {DIFFICULTY_LABELS[template.difficulty]} · גיל {template.ageRange}</p>
                    <p className="mt-1 text-[10px] text-slate-400">{template.source} · {template.license}</p>
                    <Button data-testid={`button-worksheet-template-${template.templateId}`} size="sm" variant="outline" className="mt-2 w-full" onClick={() => selectTemplate(template)}>
                      התאמה להכנה זו
                    </Button>
                  </article>
                ))}
                {!filteredTemplates.length && <p className="col-span-full py-3 text-center text-sm text-slate-500">לא נמצאו דוגמאות מתאימות לחיפוש.</p>}
              </div>
              </section>
            </details>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2"><Edit3 className="w-4 h-4 text-primary" /> תכנית למטפל/ת</h3>
                <label className="block text-xs font-semibold text-slate-600">מיקוד מוצע</label>
                <Textarea value={focus} onChange={(event) => setFocus(event.target.value)} className="bg-slate-50" />
                <label className="block text-xs font-semibold text-slate-600">מבנה המפגש (שורה: שלב | פעילות | מטרה)</label>
                <Textarea value={structure} onChange={(event) => setStructure(event.target.value)} className="bg-slate-50 min-h-[110px]" />
                 <label className="block text-xs font-semibold text-slate-600">פעילויות מוצעות (פעילות בכל שורה)</label>
                <Textarea value={activities} onChange={(event) => setActivities(event.target.value)} className="bg-slate-50" />
                  {current.activities?.some((item) => item.rationale || item.steps?.length) && (
                    <details className="rounded-2xl border border-violet-100 bg-violet-50/60 p-3" data-testid="activity-rationale-disclosure">
                      <summary className="cursor-pointer text-xs font-bold text-violet-900">למה הפעילות מתאימה · שלבים והתאמות</summary>
                      <div className="mt-2 space-y-2">
                     {current.activities.map((activity, index) => (
                       <div key={`${activity.name}-${index}`} className="rounded-xl bg-white/80 p-2.5 text-xs text-slate-700">
                         <p className="font-bold text-slate-900">{activity.name}</p>
                         {activity.rationale && <p className="mt-1 text-slate-600">{activity.rationale}</p>}
                          {activity.goal && <p className="mt-1 text-slate-500">מטרה מקצועית: {activity.goal}</p>}
                          {activity.evidence?.length ? (
                            <p className="mt-1 text-slate-500">מבוסס על: {activity.evidence.join(" · ")}</p>
                          ) : null}
                         {activity.steps?.length ? (
                           <p className="mt-1 text-slate-500">שלבים: {activity.steps.join(" · ")}</p>
                         ) : null}
                          {activity.materials?.length ? (
                            <p className="mt-1 text-slate-500">חומרים אפשריים: {activity.materials.join(" · ")}</p>
                          ) : null}
                          {activity.age_adaptation && (
                            <p className="mt-1 text-slate-500">התאמת גיל: {activity.age_adaptation}</p>
                          )}
                          {activity.environmental_adaptations?.length ? (
                            <p className="mt-1 text-slate-500">התאמות סביבה: {activity.environmental_adaptations.join(" · ")}</p>
                          ) : null}
                          {(activity.scaffolding?.if_too_hard || activity.scaffolding?.if_too_easy) && (
                            <p className="mt-1 text-slate-500">
                              הדרגתיות: {[
                                activity.scaffolding.if_too_hard && `הקלה — ${activity.scaffolding.if_too_hard}`,
                                activity.scaffolding.if_too_easy && `העמקה — ${activity.scaffolding.if_too_easy}`,
                              ].filter(Boolean).join(" · ")}
                            </p>
                          )}
                       </div>
                     ))}
                      </div>
                    </details>
                 )}
                <label className="block text-xs font-semibold text-slate-600">חומרים (חומר בכל שורה)</label>
                <Textarea value={materials} onChange={(event) => setMaterials(event.target.value)} className="bg-slate-50" />
                <label className="block text-xs font-semibold text-slate-600">הערות למטפל/ת בלבד</label>
                <Textarea value={therapistNotes} onChange={(event) => setTherapistNotes(event.target.value)} className="bg-amber-50 border-amber-100" />
              </div>
              <div className="space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2"><FileText className="w-4 h-4 text-primary" /> דף עבודה לילד/ה</h3>
                <p className="text-[11px] text-slate-500">התוכן כאן יוצג בדף נפרד בלי ההערות למטפל/ת.</p>
                <label className="block text-xs font-semibold text-slate-600">כותרת</label>
                <Input data-testid="input-worksheet-title" value={worksheetTitle} onChange={(event) => setWorksheetTitle(event.target.value)} />
                 <label className="block text-xs font-semibold text-slate-600">הודעה לילד/ה</label>
                 <Input
                    data-testid="input-worksheet-child-message"
                    value={worksheetChildMessage}
                   onChange={(event) => setWorksheetChildMessage(event.target.value)}
                   placeholder="לדוגמה: היום נתרגל יחד צעד קטן וחשוב"
                 />
                <label className="block text-xs font-semibold text-slate-600">הנחיות</label>
                <Textarea data-testid="input-worksheet-instructions" value={worksheetInstructions} onChange={(event) => setWorksheetInstructions(event.target.value)} className="min-h-[120px]" />
                <label className="block text-xs font-semibold text-slate-600">משימות / שאלות (שורה בכל פריט)</label>
                <Textarea data-testid="input-worksheet-prompts" value={worksheetPrompts} onChange={(event) => setWorksheetPrompts(event.target.value)} className="min-h-[140px]" />
                {worksheetVisual && (
                  <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-600">מיומנות / תחום
                      <Input data-testid="input-worksheet-skill" value={worksheetVisual.skill} onChange={(event) => setWorksheetVisual({ ...worksheetVisual, skill: event.target.value })} maxLength={120} className="mt-1 bg-white" />
                    </label>
                    <label className="text-xs font-semibold text-slate-600">רמת קושי
                      <select data-testid="select-worksheet-level" value={worksheetVisual.difficulty} onChange={(event) => setWorksheetVisual({ ...worksheetVisual, difficulty: event.target.value as WorksheetDifficulty })} className="mt-1 h-10 w-full rounded-md border bg-white px-3 text-sm">
                        {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-600">טווח גיל
                      <Input data-testid="input-worksheet-age" value={worksheetVisual.ageRange} onChange={(event) => setWorksheetVisual({ ...worksheetVisual, ageRange: event.target.value })} maxLength={30} className="mt-1 bg-white" />
                    </label>
                    <label className="text-xs font-semibold text-slate-600">מטרה מאושרת (רשות)
                      <select
                        data-testid="select-worksheet-goal"
                        value={worksheetVisual.approvedGoalId || ""}
                        onChange={(event) => setWorksheetVisual({
                          ...worksheetVisual,
                          approvedGoalId: event.target.value || undefined,
                        })}
                        className="mt-1 h-10 w-full rounded-md border bg-white px-3 text-sm"
                      >
                        <option value="">ללא קישור למטרה</option>
                        {(current.goal_links || []).filter((goal) => goal.id).map((goal) => <option key={goal.id} value={goal.id}>{goal.description}</option>)}
                      </select>
                    </label>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setWorksheetVisual(null)} data-testid="button-remove-visual-worksheet">
                    הסרת הפעילות החזותית
                  </Button>
                  </div>
                )}
                <div className="rounded-2xl border border-sky-100 bg-sky-50/60 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold text-sky-900">
                    <Eye className="h-3.5 w-3.5" /> תצוגה מקדימה להדפסה
                  </div>
                  {worksheetChildMessage && <p className="mb-3 rounded-lg bg-white p-3 text-sm text-slate-700">{worksheetChildMessage}</p>}
                  {worksheetVisual ? (
                    <VisualWorksheetCanvas visual={worksheetVisual} title={worksheetTitle} />
                  ) : (
                    <div className="rounded-xl bg-white p-4 text-sm text-slate-500">
                      <p className="font-bold text-primary">{worksheetTitle || "דף פעילות למפגש"}</p>
                      {worksheetInstructions && <p className="mt-2 whitespace-pre-wrap">{worksheetInstructions}</p>}
                      {worksheetPrompts.split("\n").filter((item) => item.trim()).map((prompt, index) => <p key={`${prompt}-${index}`} className="mt-3 border-b border-dashed py-3">{index + 1}. {prompt}</p>)}
                    </div>
                  )}
                  {!worksheetVisual &&
                    !recoveryError &&
                    Boolean(worksheetTitle.trim() || worksheetChildMessage.trim() || worksheetInstructions.trim() || worksheetPrompts.trim()) && (
                      <ClinicalWorkDisclaimer className="mt-3 border-sky-100 bg-white" />
                    )}
                </div>
                 <Button variant="outline" className="w-full gap-2" onClick={openWorksheet}>
                  <Printer className="w-4 h-4" /> צפייה והדפסה של דף העבודה
                </Button>
              </div>
            </div>
            <div className="border-t pt-4">
              <h3 className="font-bold text-sm mb-2">מטרות מקושרות</h3>
              <div className="flex flex-wrap gap-2">
                {(current.goal_links || []).length ? current.goal_links.slice(0, 1).map((goal) => (
                  <span key={goal.id || goal.description} className="text-xs rounded-full bg-emerald-50 text-emerald-700 px-3 py-1">{goal.description}</span>
                )) : <span className="text-xs text-slate-400">לא קושרו מטרות מאושרות להכנה זו.</span>}
              </div>
            </div>
          </>
        )}

        {sorted.length > 0 && (
          <div className="border-t pt-4">
            <h3 className="font-bold text-sm mb-2">היסטוריית הכנות</h3>
            <div className="flex flex-wrap gap-2">
              {sorted.map((item: SessionPreparation) => (
                <Button
                  key={item.id}
                  variant={item.id === current?.id ? "default" : "outline"}
                  size="sm"
                  className="rounded-xl text-xs"
                  onClick={() => setSelectedId(item.id)}
                  data-testid={`preparation-history-${item.id}`}
                  aria-label={`פתיחת הכנה ${historyLabels.get(item.id) || dateLabel(item.session_date)}`}
                >
                  {historyLabels.get(item.id) || dateLabel(item.session_date)}
                </Button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
    <Card
      className="min-w-0 border border-indigo-200 bg-gradient-to-br from-white to-indigo-50/60 shadow-sm"
      dir="rtl"
      data-testid="standalone-worksheet-section"
    >
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg text-indigo-950">
          <Printer className="h-5 w-5 text-indigo-700" />
          דף עבודה להדפסה
        </CardTitle>
        <p className="text-sm leading-6 text-slate-600">
          אזור עצמאי: אפשר לבחור תבנית, לקשר מטרה ותחום עניין, להוריד DOCX או לשלוח עותק כללי למייל המאומת — גם אם הכנת המפגש לא נוצרה.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2 text-xs">
          {selectedWorksheetGoalForDialog && (
            <span className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-sky-900" data-testid="worksheet-selected-goal">
              מטרה: {selectedWorksheetGoalForDialog.description}
            </span>
          )}
          {quickThemeInterest && (
            <span className="rounded-full border border-indigo-200 bg-white px-3 py-1.5 text-indigo-900" data-testid="worksheet-selected-interest">
              עניין: {WORKSHEET_INTEREST_LABELS[quickThemeInterest]}
            </span>
          )}
          {!selectedWorksheetGoalForDialog && !quickThemeInterest && (
            <span className="text-slate-500">לא נבחרו כרגע מטרה או תחום עניין — אפשר לבחור אותם בחלון דף העבודה.</span>
          )}
        </div>
        <VisualWorksheetDocxDialog
          child={child}
          profession={profession}
          approvedGoals={approvedGoals}
          initialGoalId={initialWorksheetGoalId}
          interestTopic={quickThemeInterest || undefined}
          sessions={sessions}
          onCompleteProfile={onCompleteProfile}
        />
      </CardContent>
    </Card>
    </>
  );
}
