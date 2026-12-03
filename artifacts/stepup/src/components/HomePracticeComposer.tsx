import React, { useState } from "react";
import { Check, Loader2, MessageCircle, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createHomePracticeAssignment,
  getHomePracticeSuggestions,
  type HomePracticeExerciseDraft,
} from "@/lib/home-practice";
import { buildWhatsAppShareUrl } from "@/lib/session-loop";
import { showError, showSuccess } from "@/utils/toast";

type Props = {
  childId: string;
  sessionId: string;
};

export function HomePracticeComposer({ childId, sessionId }: Props) {
  const [exercises, setExercises] = useState<HomePracticeExerciseDraft[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [creating, setCreating] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  const updateExercise = (index: number, patch: Partial<HomePracticeExerciseDraft>) => {
    setExercises((current) => current.map((exercise, itemIndex) =>
      itemIndex === index ? { ...exercise, ...patch } : exercise,
    ));
    setLink(null);
  };

  const loadSuggestions = async () => {
    setLoadingSuggestions(true);
    try {
      const result = await getHomePracticeSuggestions(childId);
      setExercises(result.exercises.slice(0, 3));
      setLink(null);
      showSuccess("ההצעות מוכנות. אפשר לערוך אותן לפני שליחת הקישור.");
    } catch (error) {
      showError(error instanceof Error ? error.message : "לא ניתן להכין הצעות כרגע.");
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const createLink = async () => {
    if (creating || exercises.length < 1 || exercises.length > 3) return;
    if (exercises.some((exercise) => !exercise.title.trim() || !exercise.instructions.trim())) {
      showError("יש להשלים כותרת והנחיה לכל תרגיל.");
      return;
    }
    setCreating(true);
    try {
      const result = await createHomePracticeAssignment({
        childId,
        sessionId,
        exercises: exercises.map(({ title, instructions }) => ({
          title: title.trim(),
          instructions: instructions.trim(),
        })),
      });
      setLink(result.url);
      setExpiresAt(result.expiresAt);
      showSuccess("הקישור נוצר ופעיל למשך שבעה ימים.");
    } catch (error) {
      showError(error instanceof Error ? error.message : "לא ניתן ליצור קישור כרגע.");
    } finally {
      setCreating(false);
    }
  };

  const openWhatsApp = () => {
    if (!link) return;
    const message = `שלום, הכנו עבורכם תרגול קצר לבית. אפשר לפתוח את התרגילים בקישור המאובטח: ${link} הקישור פעיל למשך שבעה ימים.`;
    window.open(buildWhatsAppShareUrl(message), "_blank", "noopener,noreferrer");
  };

  return (
    <section className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/60 p-3" dir="rtl" data-testid="home-practice-composer">
      <div>
        <h3 className="text-sm font-bold text-slate-900">תרגול קצר לבית</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          בחרו עד שלושה תרגילים, ערכו אותם לפי שיקול דעתכם ושלחו להורה קישור זמני.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-10 w-full gap-2 bg-white"
        onClick={() => void loadSuggestions()}
        disabled={loadingSuggestions || creating}
        data-testid="button-home-practice-suggestions"
      >
        {loadingSuggestions ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        הצעת תרגילים לפי מטרות מאושרות
      </Button>
      <div className="space-y-3">
        {exercises.map((exercise, index) => (
          <div key={index} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`home-practice-title-${index}`} className="text-xs font-semibold">
                תרגיל {index + 1}
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`הסרת תרגיל ${index + 1}`}
                onClick={() => {
                  setExercises((current) => current.filter((_, itemIndex) => itemIndex !== index));
                  setLink(null);
                }}
                className="h-9 w-9 text-slate-500"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Textarea
              id={`home-practice-title-${index}`}
              value={exercise.title}
              maxLength={80}
              onChange={(event) => updateExercise(index, { title: event.target.value })}
              aria-label={`כותרת תרגיל ${index + 1}`}
              className="min-h-10 text-right"
              placeholder="כותרת קצרה"
            />
            <Textarea
              value={exercise.instructions}
              maxLength={300}
              onChange={(event) => updateExercise(index, { instructions: event.target.value })}
              aria-label={`הנחיות לתרגיל ${index + 1}`}
              className="min-h-20 text-right"
              placeholder="הנחיה קצרה וברורה להורה"
            />
          </div>
        ))}
      </div>
      {exercises.length < 3 && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-10 w-full gap-2"
          onClick={() => {
            setExercises((current) => [...current, { title: "", instructions: "" }]);
            setLink(null);
          }}
          data-testid="button-add-home-practice-exercise"
        >
          <Plus className="h-4 w-4" />
          הוספת תרגיל
        </Button>
      )}
      <Button
        type="button"
        className="min-h-11 w-full gap-2"
        disabled={creating || loadingSuggestions || exercises.length < 1}
        onClick={() => void createLink()}
        data-testid="button-create-home-practice-link"
      >
        {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        יצירת קישור זמני
      </Button>
      {link && (
        <div className="space-y-2 rounded-lg border border-emerald-200 bg-white p-3" role="status">
          <p className="text-sm font-semibold text-emerald-900">הקישור מוכן לשיתוף.</p>
          {expiresAt && (
            <p className="text-xs text-slate-600">
              תוקף הקישור עד {new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short" }).format(new Date(expiresAt))}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full gap-2"
            onClick={openWhatsApp}
            data-testid="button-send-home-practice-whatsapp"
          >
            <MessageCircle className="h-4 w-4" />
            פתיחת הודעה ב־WhatsApp
          </Button>
          <p className="text-[11px] leading-4 text-slate-500">ההודעה תיפתח ב־WhatsApp ותישלח רק לאחר אישורך.</p>
        </div>
      )}
    </section>
  );
}
