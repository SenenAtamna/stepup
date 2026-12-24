import React, { useEffect, useMemo, useState } from "react";
import { Download, FileDown, Loader2, Mail } from "lucide-react";
import type { Child, Session } from "@/lib/models";
import {
  ACTIVITY_TYPE_LABELS,
  DIFFICULTY_LABELS,
  filterWorksheetTemplatesByAge,
  VISUAL_WORKSHEET_TEMPLATES,
  type WorksheetInterestId,
  type WorksheetDifficulty,
} from "@/lib/visual-worksheets";
import {
  buildWorksheetImageSpec,
  getWorksheetDifficultyForAge,
  getWorksheetInterestFallbackTemplateId,
  getWorksheetProfessionModule,
  getWorksheetGoalTemplateIds,
  isWorksheetTemplateCompatibleForProfession,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";
import { VisualWorksheetCanvas } from "@/components/VisualWorksheetCanvas";
import { Button } from "@/components/ui/button";
import {
  downloadVisualWorksheetDocx,
  emailVisualWorksheetDocx,
} from "@/utils/visual-worksheet-docx";
import { showSuccess } from "@/utils/toast";
import type {
  StandaloneVisualWorksheetDocxInput,
  StandaloneVisualWorksheetEmailInput,
} from "@workspace/api-client-react";
import {
  isWorksheetProfileComplete,
  recommendWorksheetFromProfile,
  type WorksheetGoalContext,
} from "@/lib/worksheet-recommendation";

const EMPTY_SESSIONS: readonly Session[] = [];

interface VisualWorksheetDocxPanelProps {
  child: Child;
  profession?: string;
  approvedGoals?: readonly WorksheetGoalContext[];
  initialGoalId?: string;
  interestTopic?: WorksheetInterestId;
  sessions?: readonly Session[];
  onCompleteProfile?: () => void;
}

export function VisualWorksheetDocxPanel({
  child,
  profession,
  approvedGoals,
  initialGoalId,
  interestTopic,
  sessions = EMPTY_SESSIONS,
  onCompleteProfile,
}: VisualWorksheetDocxPanelProps) {
  const professionModule = getWorksheetProfessionModule(profession);
  const profileComplete = isWorksheetProfileComplete(child, profession);
  const getTemplateTitle = (template: (typeof VISUAL_WORKSHEET_TEMPLATES)[number] | undefined) =>
    template
      ? professionModule?.templateTitles?.[template.templateId] || template.title
      : "";
  const getTemplateSkill = (template: (typeof VISUAL_WORKSHEET_TEMPLATES)[number] | undefined) =>
    template
      ? professionModule?.templateSkills?.[template.templateId] || template.skill
      : "";
  const getTemplateInstructions = (template: (typeof VISUAL_WORKSHEET_TEMPLATES)[number] | undefined) =>
    template
      ? professionModule?.templateInstructions?.[template.templateId] || template.instructions
      : "";
  const [ageFilter, setAgeFilter] = useState<"child" | "all">("child");
  const templates = useMemo(
    () => professionModule?.implementation === "implemented"
      ? filterWorksheetTemplatesByAge(
        VISUAL_WORKSHEET_TEMPLATES.filter((template) =>
          professionModule.templateIds.includes(template.templateId),
        ),
        child.age,
        ageFilter,
      )
      : [],
    [ageFilter, child.age, professionModule],
  );
  const recommendation = useMemo(
    () => recommendWorksheetFromProfile({
      child,
      profession,
      approvedGoals,
      sessions,
      explicitGoalId: initialGoalId,
      explicitInterestId: interestTopic,
    }),
    [approvedGoals, child, initialGoalId, interestTopic, profession, sessions],
  );
  const activeGoals = useMemo(
    () => {
      const goals: readonly WorksheetGoalContext[] = approvedGoals ?? child.yearlyGoals ?? [];
      const professionKey = resolveWorksheetProfession(profession);
      return goals.flatMap((goal, index) => {
        if (!goal.description?.trim() || goal.status === "achieved") return [];
        if (
          goal.profession &&
          professionKey &&
          resolveWorksheetProfession(goal.profession) !== professionKey
        ) return [];
        return [{
          ...goal,
          id: goal.id?.trim() || `legacy-goal-${index}`,
          description: goal.description.trim(),
        }];
      });
    },
    [approvedGoals, child.yearlyGoals, profession],
  );
  const [goalId, setGoalId] = useState(initialGoalId || "");
  const selectedGoal = activeGoals.find((goal) => goal.id === goalId);
  const initiallySelectedGoal = activeGoals.find((goal) => goal.id === initialGoalId);
  const goalContextLabel = activeGoals.some((goal) => goal.sourceLabel === "תל״א אישית")
    ? "מטרות פעילות בתל״א"
    : "מטרות פעילות שנשמרו בתיק";
  const preferredTemplateId = useMemo(() => {
    const goalTemplateId = initiallySelectedGoal
      ? getWorksheetGoalTemplateIds(profession, initiallySelectedGoal)
        .find((id) => templates.some((template) => template.templateId === id))
      : undefined;
    const interestTemplateId = interestTopic
      ? getWorksheetInterestFallbackTemplateId(profession, interestTopic)
      : null;
    return goalTemplateId ||
      (interestTemplateId && templates.some((template) => template.templateId === interestTemplateId)
        ? interestTemplateId
        : professionModule?.defaultFallbackTemplateId || "");
  }, [initialGoalId, initiallySelectedGoal, interestTopic, profession, professionModule, templates]);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [interestId, setInterestId] = useState<WorksheetInterestId | "">(interestTopic || "");
  const [difficulty, setDifficulty] = useState<WorksheetDifficulty>(getWorksheetDifficultyForAge(child.age));
  const [isDownloading, setIsDownloading] = useState(false);
  const [isEmailing, setIsEmailing] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailSent, setEmailSent] = useState(false);

  useEffect(() => {
    const initialTemplate =
      templates.find((template) => template.templateId === recommendation?.templateId) ||
      templates.find((template) => template.templateId === preferredTemplateId) ||
      templates[0];
    setTemplateId(initialTemplate?.templateId || "");
    setInterestId(recommendation?.interestId || interestTopic || "");
    setDifficulty(recommendation?.difficulty || (initialTemplate ? getWorksheetDifficultyForAge(child.age) : "easy"));
  }, [child.age, interestTopic, preferredTemplateId, recommendation, templates, professionModule]);

  useEffect(() => {
    setGoalId(initialGoalId && activeGoals.some((goal) => goal.id === initialGoalId)
      ? initialGoalId
      : "");
  }, [activeGoals, initialGoalId]);

  const selectedTemplate = templates.find((template) => template.templateId === templateId);
  const selectedGoalFitsTemplate = !selectedGoal ||
    isWorksheetTemplateCompatibleForProfession(profession, templateId, selectedGoal);
  const canGenerate = Boolean(profileComplete && selectedTemplate);
  const imageSpec = selectedTemplate
    ? buildWorksheetImageSpec({
      profession,
      templateId: selectedTemplate.templateId,
      difficulty,
      ...(interestId ? { interestId } : {}),
    })
    : null;
  const selectedInterestLabel = interestId
    ? professionModule?.interestThemes[interestId]?.label
    : undefined;
  const selectedInstructions = getTemplateInstructions(selectedTemplate);
  const preview = selectedTemplate ? {
    templateId: selectedTemplate.templateId,
    activityType: selectedTemplate.activityType,
    skill: getTemplateSkill(selectedTemplate),
    difficulty,
    ageRange: selectedTemplate.ageRange,
    ...(goalId && selectedGoalFitsTemplate ? { approvedGoalId: goalId } : {}),
  } : null;

  const download = async () => {
    if (!profileComplete || !selectedTemplate || isDownloading) return;
    setIsDownloading(true);
    setDownloadError("");
    try {
      await downloadVisualWorksheetDocx({
        childId: child.id,
        templateId: selectedTemplate.templateId as StandaloneVisualWorksheetDocxInput["templateId"],
        difficulty,
        ...(interestId ? { themeInterest: interestId } : {}),
      }, child.name);
      showSuccess("קובץ Word מוכן לפתיחה או לשמירה");
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "לא ניתן להוריד את הקובץ כרגע.");
    } finally {
      setIsDownloading(false);
    }
  };

  const sendToMyEmail = async () => {
    if (!profileComplete || !selectedTemplate || isEmailing) return;
    setIsEmailing(true);
    setEmailError("");
    setEmailSent(false);
    try {
      await emailVisualWorksheetDocx({
        childId: child.id,
        templateId: selectedTemplate.templateId as StandaloneVisualWorksheetDocxInput["templateId"],
        difficulty,
        ...(interestId ? { themeInterest: interestId } : {}),
      } satisfies StandaloneVisualWorksheetEmailInput);
      setEmailSent(true);
      showSuccess("דף העבודה נשלח למייל המאומת של החשבון");
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : "לא ניתן לשלוח את הקובץ למייל כרגע.");
    } finally {
      setIsEmailing(false);
    }
  };

  return (
    <section
      id="visual-worksheet-panel"
      dir="rtl"
      className="space-y-4"
      data-testid="visual-worksheet-panel"
    >
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 text-base font-bold text-indigo-950">
          <FileDown className="h-4 w-4 text-indigo-700" />
          דף עבודה להדפסה
        </h3>
        <p className="text-xs leading-5 text-slate-600">
          ההמלצה מתאימה את הדף לפרופיל ולמטרה שנבחרה, אם קיימת. הקובץ נוצר כאן ללא שם הילד/ה או פרטי התיק.
        </p>
      </div>

      {professionModule?.implementation !== "implemented" && (
        <p
          className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950"
          data-testid="text-worksheet-profession-unavailable"
          role="status"
        >
          {professionModule
            ? `דפי עבודה מותאמים למקצוע ${professionModule.label} יפותחו בנפרד. לא נשתמש בתבניות או בהתאמות של מקצוע אחר.`
            : "יש להגדיר בחשבון מקצוע מוכר כדי לבחור דף עבודה מותאם. לא נשתמש בתבניות של מקצוע אחר."}
        </p>
      )}

      {!profileComplete && (
        <section
          className="space-y-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950"
          data-testid="worksheet-incomplete-profile"
          role="alert"
        >
          <p>כדי ליצור דף עבודה יש להשלים גיל ולפחות 3 מתוך 6 תחומי התפקוד בפרופיל הילד/ה. תל״א, מטרה, מפגש והערות אינם נדרשים.</p>
          {onCompleteProfile && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 bg-white"
              onClick={onCompleteProfile}
              data-testid="button-complete-worksheet-profile"
            >
              להשלמת הפרופיל
            </Button>
          )}
        </section>
      )}

      {profileComplete && (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600" data-testid="text-worksheet-daily-limit">
          אפשר ליצור עד 5 דפי עבודה לכל תיק ביום. המכסה משותפת להורדה ולשליחה למייל.
        </p>
      )}

      {selectedTemplate && (
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-sm leading-6 text-indigo-950" data-testid="worksheet-recommendation-summary">
          <p className="font-semibold">{getTemplateTitle(selectedTemplate)}</p>
          <p className="text-xs text-indigo-900">{getTemplateSkill(selectedTemplate)} · {DIFFICULTY_LABELS[difficulty]}</p>
          {selectedGoal && <p className="mt-1 text-xs" data-testid="worksheet-selected-goal">מטרה אחת שנבחרה: {selectedGoal.description}</p>}
          {selectedInterestLabel && <p className="text-xs" data-testid="worksheet-selected-interest">תחום עניין: {selectedInterestLabel}</p>}
          <p className="mt-1 text-[11px] leading-5 text-slate-600">
            {recommendation?.goalAligned
              ? `ההמלצה הותאמה למטרה הפעילה ול${goalContextLabel}.`
              : "ההמלצה מבוססת על המקצוע והפרופיל; אפשר לקשר מטרה או לשנות התאמות."}
          </p>
        </div>
      )}

      <Button
        type="button"
        variant="outline"
        className="min-h-10 w-full justify-between"
        aria-expanded={optionsOpen}
        aria-controls="visual-worksheet-options"
        data-testid="button-open-visual-worksheet-docx"
        onClick={() => setOptionsOpen((openOptions) => !openOptions)}
      >
        <span>{optionsOpen ? "הסתרת התאמות נוספות" : "התאמת דף (רשות)"}</span>
        <span aria-hidden="true">{optionsOpen ? "−" : "+"}</span>
      </Button>

      {optionsOpen && (
        <div
          id="visual-worksheet-options"
          className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2"
          data-testid="visual-worksheet-options"
        >
          <label className="text-sm font-medium text-slate-700">
            התאמה לגיל
            <select
              value={ageFilter}
              onChange={(event) => {
                setAgeFilter(event.target.value as "child" | "all");
                setEmailError("");
                setEmailSent(false);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-white px-3 text-sm"
              data-testid="select-visual-worksheet-age-filter"
              disabled={!profileComplete}
            >
              <option value="child">תבניות המתאימות לגיל הילד/ה ({child.age})</option>
              <option value="all">כל הגילים · בחירה לפי התאמה תפקודית</option>
            </select>
          </label>

          <label className="text-sm font-medium text-slate-700">
            סוג פעילות
            <select
              value={templateId}
              onChange={(event) => {
                const next = templates.find((template) => template.templateId === event.target.value);
                setTemplateId(next?.templateId || "");
                setDifficulty(next?.difficulty || "easy");
                setEmailError("");
                setEmailSent(false);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-white px-3 text-sm"
              data-testid="select-visual-worksheet-template"
              disabled={!profileComplete || !templates.length}
            >
              {templates.map((template) => (
                <option key={template.templateId} value={template.templateId}>
                  {ACTIVITY_TYPE_LABELS[template.activityType]} · {getTemplateTitle(template)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-slate-700">
            רמת קושי
            <select
              value={difficulty}
              onChange={(event) => {
                setDifficulty(event.target.value as WorksheetDifficulty);
                setEmailError("");
                setEmailSent(false);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-white px-3 text-sm"
              data-testid="select-visual-worksheet-difficulty"
              disabled={!profileComplete || !selectedTemplate}
            >
              {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            תחום עניין לשילוב (רשות)
            <select
              value={interestId}
              onChange={(event) => {
                setInterestId(event.target.value as WorksheetInterestId | "");
                setEmailError("");
                setEmailSent(false);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-white px-3 text-sm"
              data-testid="select-visual-worksheet-interest"
              disabled={!profileComplete || !selectedTemplate}
            >
              <option value="">ללא תחום עניין</option>
              {Object.entries(professionModule?.interestThemes || {}).map(([id, theme]) => (
                <option key={id} value={id}>{theme.label}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            קישור למטרה מאושרת (רשות)
            <select
              value={goalId}
              onChange={(event) => {
                const nextGoalId = event.target.value;
                setGoalId(nextGoalId);
                const nextGoal = activeGoals.find((goal) => goal.id === nextGoalId);
                const goalTemplateId = nextGoal
                  ? getWorksheetGoalTemplateIds(profession, nextGoal)
                    .find((id) => templates.some((template) => template.templateId === id))
                  : undefined;
                if (goalTemplateId) setTemplateId(goalTemplateId);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-white px-3 text-sm"
              data-testid="select-visual-worksheet-goal"
              disabled={!profileComplete}
            >
              <option value="">ללא קישור למטרה</option>
              {activeGoals.map((goal) => (
                <option key={goal.id} value={goal.id}>{goal.description}</option>
              ))}
            </select>
          </label>

          {selectedTemplate && (
            <div className="rounded-md border bg-white px-3 py-2 text-sm leading-6 text-slate-700 sm:col-span-2" data-testid="text-worksheet-curated-instructions">
              <strong>הנחיות הפעילות:</strong> {selectedInstructions}
            </div>
          )}
          {profileComplete && profession && (
            <p className="rounded-md bg-white px-3 py-2 text-sm text-slate-600 sm:col-span-2" data-testid="text-worksheet-profession">
              מקצוע המטפל/ת: {profession}
            </p>
          )}
          {(selectedGoal || interestId) && (
            <div className="rounded-md border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-950 sm:col-span-2" data-testid="worksheet-tailoring-context">
              {selectedGoal && <p><strong>המטרה שנבחרה:</strong> {selectedGoal.description}</p>}
              {selectedInterestLabel && <p className={selectedGoal ? "mt-1" : ""}><strong>תחום עניין לשילוב:</strong> {selectedInterestLabel}</p>}
              <p className="mt-1 text-xs text-slate-600">המטרה מסייעת לבחירה בלבד; שם הילד/ה, מטרות והערות מהתיק אינם נכללים בקובץ או במייל.</p>
            </div>
          )}
          {activeGoals.length > 0 && (
            <p
              className="rounded-md border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-900 sm:col-span-2"
              data-testid="text-worksheet-ila-context"
            >
              {recommendation?.goalAligned
                ? `התבנית המומלצת נבחרה מתוך ${goalContextLabel} ובהתאם להתקדמות המתועדת.`
                : `${goalContextLabel} נבדקו; לא נמצאה להן התאמה ישירה לתבנית זמינה, ולכן ההמלצה נשענת על הפרופיל.`}
              {" "}אפשר להפיק גם בלי לקשר מטרה. פרטי התל״א וההתקדמות נשארים מחוץ לקובץ ולמייל.
            </p>
          )}
        </div>
      )}

      {imageSpec && (
        <p className="sr-only" data-testid="worksheet-image-spec">
          {imageSpec.prompt}
        </p>
      )}

      {selectedTemplate && preview ? (
        <section className="space-y-2" aria-label="תצוגה מקדימה של דף העבודה">
          <p className="text-sm font-semibold text-slate-700">{getTemplateSkill(selectedTemplate)} · גיל {selectedTemplate.ageRange}</p>
          <div className="max-h-[35dvh] overflow-auto rounded-lg border bg-white p-3">
            <VisualWorksheetCanvas
              visual={preview}
              title={getTemplateTitle(selectedTemplate)}
              instructions={selectedInstructions}
              professionKey={professionModule?.key}
            />
          </div>
        </section>
      ) : (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="text-no-age-matched-worksheet">
          לא נמצאה כרגע תבנית המתאימה לגיל שבתיק. לא נוצר קובץ.
        </p>
      )}

      {downloadError && (
        <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" data-testid="error-visual-worksheet-docx">
          {downloadError}
        </p>
      )}
      {emailError && (
        <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" data-testid="error-email-visual-worksheet">
          {emailError}
        </p>
      )}
      {emailSent && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="success-email-visual-worksheet">
          דף העבודה נשלח לכתובת המייל המאומתת של החשבון.
        </p>
      )}

      <p className="rounded-md bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
        המייל כולל את דף העבודה בלבד; שם הילד/ה, מטרות והערות מהתיק אינם מצורפים. ניתן לכלול נושא עניין כללי שנבחר.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-start">
        <Button
          type="button"
          onClick={() => void download()}
          disabled={!canGenerate || isDownloading || isEmailing}
          className="min-h-11"
          data-testid="button-download-visual-worksheet-docx"
        >
          {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          הורדת קובץ Word
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void sendToMyEmail()}
          disabled={!canGenerate || isEmailing || isDownloading}
          className="min-h-11"
          data-testid="button-email-visual-worksheet-docx"
        >
          {isEmailing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
          {isEmailing ? "שולח למייל..." : "שליחה למייל שלי"}
        </Button>
      </div>
    </section>
  );
}

export const VisualWorksheetDocxDialog = VisualWorksheetDocxPanel;
