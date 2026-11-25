import React, { useEffect, useMemo, useState } from "react";
import { Download, FileDown, Loader2, Mail } from "lucide-react";
import type { Child } from "@/lib/models";
import {
  ACTIVITY_TYPE_LABELS,
  DIFFICULTY_LABELS,
  VISUAL_WORKSHEET_TEMPLATES,
  type VisualActivityType,
  type WorksheetInterestId,
  type WorksheetDifficulty,
  WORKSHEET_INTEREST_LABELS,
} from "@/lib/visual-worksheets";
import { VisualWorksheetCanvas } from "@/components/VisualWorksheetCanvas";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  downloadVisualWorksheetDocx,
  emailVisualWorksheetDocx,
} from "@/utils/visual-worksheet-docx";
import { showSuccess } from "@/utils/toast";
import type { StandaloneVisualWorksheetDocxInput } from "@workspace/api-client-react";

const MAX_WORKSHEET_INSTRUCTIONS_LENGTH = 500;

function templateFitsAge(age: number, ageRange: string): boolean {
  const match = ageRange.match(/^(\d+)[–-](\d+)$/);
  return Boolean(match && age >= Number(match[1]) && age <= Number(match[2]));
}

interface VisualWorksheetDocxDialogProps {
  child: Child;
  profession?: string;
  initialGoalId?: string;
  interestTopic?: WorksheetInterestId;
}

export function VisualWorksheetDocxDialog({
  child,
  profession,
  initialGoalId,
  interestTopic,
}: VisualWorksheetDocxDialogProps) {
  const templates = useMemo(
    () => VISUAL_WORKSHEET_TEMPLATES.filter((template) => templateFitsAge(child.age, template.ageRange)),
    [child.age],
  );
  const activeGoals = useMemo(
    () => (child.yearlyGoals || []).flatMap((goal, index) => {
      if (!goal.description?.trim() || goal.status === "achieved") return [];
      return [{
        id: goal.id?.trim() || `legacy-goal-${index}`,
        description: goal.description.trim(),
      }];
    }),
    [child.yearlyGoals],
  );
  const [goalId, setGoalId] = useState(initialGoalId || "");
  const selectedGoal = activeGoals.find((goal) => goal.id === goalId);
  const initiallySelectedGoal = activeGoals.find((goal) => goal.id === initialGoalId);
  const preferredTemplateId = useMemo(() => {
    const goalText = `${initiallySelectedGoal?.description || ""} ${profession || ""}`.toLocaleLowerCase();
    if (/(אחיזת|עיפרון|כתיב|גרפו|עקיבה|קו)/.test(goalText)) return "tracing-curves";
    if (/(גזיר|מספריים|מוטוריקה עדינה|תכנון מוטורי|אצבעות)/.test(goalText)) return "cut-paste-shapes";
    if (/(מיון|התאמ|קטגור|סריקה חזותית)/.test(goalText)) return "matching-shapes";
    if (interestTopic === "animals" || interestTopic === "nature" || interestTopic === "dinosaurs") return "maze-garden";
    if (interestTopic === "building") return "cut-paste-pattern";
    if (interestTopic === "vehicles") return "matching-objects";
    return "";
  }, [initialGoalId, initiallySelectedGoal?.description, interestTopic, profession]);
  const [open, setOpen] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [instructions, setInstructions] = useState(templates[0]?.instructions || "");
  const [difficulty, setDifficulty] = useState<WorksheetDifficulty>("easy");
  const [isDownloading, setIsDownloading] = useState(false);
  const [isEmailing, setIsEmailing] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailSent, setEmailSent] = useState(false);

  useEffect(() => {
    const initialTemplate =
      templates.find((template) => template.templateId === preferredTemplateId) ||
      templates[0];
    setTemplateId(initialTemplate?.templateId || "");
    setInstructions(initialTemplate?.instructions || "");
    setDifficulty(initialTemplate?.difficulty || "easy");
  }, [preferredTemplateId, templates]);

  useEffect(() => {
    setGoalId(initialGoalId && activeGoals.some((goal) => goal.id === initialGoalId)
      ? initialGoalId
      : "");
  }, [activeGoals, initialGoalId]);

  const selectedTemplate = templates.find((template) => template.templateId === templateId);
  const preview = selectedTemplate ? {
    templateId: selectedTemplate.templateId,
    activityType: selectedTemplate.activityType,
    skill: selectedTemplate.skill,
    difficulty,
    ageRange: selectedTemplate.ageRange,
    ...(goalId ? { approvedGoalId: goalId } : {}),
  } : null;

  const download = async () => {
    if (!selectedTemplate || isDownloading) return;
    setIsDownloading(true);
    setDownloadError("");
    try {
      await downloadVisualWorksheetDocx({
        childId: child.id,
        templateId: selectedTemplate.templateId as StandaloneVisualWorksheetDocxInput["templateId"],
        difficulty,
        goalId: goalId || null,
        instructions,
        ...(interestTopic ? { themeInterest: interestTopic } : {}),
      });
      showSuccess("קובץ ה-Word ירד למכשיר");
      setOpen(false);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "לא ניתן להוריד את הקובץ כרגע.");
    } finally {
      setIsDownloading(false);
    }
  };

  const sendToMyEmail = async () => {
    if (!selectedTemplate || isEmailing) return;
    setIsEmailing(true);
    setEmailError("");
    setEmailSent(false);
    try {
      await emailVisualWorksheetDocx({
        templateId: selectedTemplate.templateId as StandaloneVisualWorksheetDocxInput["templateId"],
        difficulty,
      });
      setEmailSent(true);
      showSuccess("דף העבודה נשלח למייל המאומת של החשבון");
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : "לא ניתן לשלוח את הקובץ למייל כרגע.");
    } finally {
      setIsEmailing(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          setDownloadError("");
          setEmailError("");
          setEmailSent(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 w-full whitespace-normal px-2 text-center"
          data-testid="button-open-visual-worksheet-docx"
        >
          <FileDown className="h-4 w-4 shrink-0" />
          דף עבודה להדפסה
        </Button>
      </DialogTrigger>
      <DialogContent
        dir="rtl"
        className="max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-w-3xl"
        data-testid="dialog-visual-worksheet-docx"
      >
        <DialogHeader className="text-right">
          <DialogTitle>יצירת דף עבודה להדפסה</DialogTitle>
          <DialogDescription>
            בוחרים פעילות ורמת קושי ומורידים קובץ Word. אפשר לקשר מטרה פעילה ולשלב תחום עניין, בלי להכין או לשמור מפגש.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            סוג פעילות
            <select
              value={templateId}
              onChange={(event) => {
                const next = templates.find((template) => template.templateId === event.target.value);
                setTemplateId(next?.templateId || "");
                setInstructions(next?.instructions || "");
                setDifficulty(next?.difficulty || "easy");
                setEmailError("");
                setEmailSent(false);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-white px-3 text-sm"
              data-testid="select-visual-worksheet-template"
              disabled={!templates.length}
            >
              {templates.map((template) => (
                <option key={template.templateId} value={template.templateId}>
                  {ACTIVITY_TYPE_LABELS[template.activityType]} · {template.title}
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
              disabled={!selectedTemplate}
            >
              {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            קישור למטרה מאושרת (רשות)
            <select
              value={goalId}
              onChange={(event) => setGoalId(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-md border bg-white px-3 text-sm"
              data-testid="select-visual-worksheet-goal"
            >
              <option value="">ללא קישור למטרה</option>
              {activeGoals.map((goal) => (
                <option key={goal.id} value={goal.id}>{goal.description}</option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            הנחיות בדף העבודה
            <Textarea
              value={instructions}
              onChange={(event) => setInstructions(event.target.value.slice(0, MAX_WORKSHEET_INSTRUCTIONS_LENGTH))}
              maxLength={MAX_WORKSHEET_INSTRUCTIONS_LENGTH}
              rows={3}
              className="mt-1 min-h-20 w-full"
              data-testid="input-visual-worksheet-instructions"
              disabled={!selectedTemplate}
              aria-describedby="visual-worksheet-instructions-count"
            />
            <span
              id="visual-worksheet-instructions-count"
              className="mt-1 block text-xs font-normal text-slate-500"
            >
              עד {MAX_WORKSHEET_INSTRUCTIONS_LENGTH} תווים · {instructions.length}/{MAX_WORKSHEET_INSTRUCTIONS_LENGTH}
            </span>
          </label>
        </div>

        {profession && (
          <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600" data-testid="text-worksheet-profession">
            מקצוע המטפל/ת: {profession}
          </p>
        )}
        {(selectedGoal || interestTopic) && (
          <div className="rounded-md border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-950" data-testid="worksheet-tailoring-context">
            {selectedGoal && <p><strong>המטרה שנבחרה:</strong> {selectedGoal.description}</p>}
            {interestTopic && <p className={selectedGoal ? "mt-1" : ""}><strong>תחום עניין לשילוב:</strong> {WORKSHEET_INTEREST_LABELS[interestTopic]}</p>}
            <p className="mt-1 text-xs text-slate-600">המטרה מסייעת בבחירת תבנית; תחום העניין יופיע כהצעה בקובץ להורדה ואינו משנה את האיור. המייל נשאר כללי ואינו כולל מידע מהתיק.</p>
          </div>
        )}

        {selectedTemplate && preview ? (
          <section className="space-y-2" aria-label="תצוגה מקדימה של דף העבודה">
            <p className="text-sm font-semibold text-slate-700">{selectedTemplate.skill} · גיל {selectedTemplate.ageRange}</p>
            <div className="max-h-[35dvh] overflow-auto rounded-lg border bg-white p-3">
              <VisualWorksheetCanvas
                visual={preview}
                title={selectedTemplate.title}
                instructions={instructions}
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

        <p className="rounded-md bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
          שליחה למייל כוללת את דף העבודה הכללי בלבד — ללא שם הילד/ה, מטרה מהתיק או תחום עניין.
        </p>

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

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-start">
          <Button
            type="button"
            onClick={() => void download()}
            disabled={!selectedTemplate || isDownloading || isEmailing}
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
            disabled={!selectedTemplate || isEmailing || isDownloading}
            className="min-h-11"
            data-testid="button-email-visual-worksheet-docx"
          >
            {isEmailing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            {isEmailing ? "שולח למייל..." : "שליחה למייל שלי"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => setOpen(false)}
            data-testid="button-close-visual-worksheet-docx"
          >
            סגירה
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
