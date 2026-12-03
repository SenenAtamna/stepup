import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  completeParentHomePracticeExercise,
  getParentHomePractice,
  type HomePracticeParentExercise,
} from "@/lib/home-practice";

const parentEmojis = ["🙂", "💪", "❤️", "👏", "🌟", "😃", "😕"];

export default function HomePracticeParent() {
  const { token = "" } = useParams();
  const [exercises, setExercises] = useState<HomePracticeParentExercise[]>([]);
  const [childFirstName, setChildFirstName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [savingPosition, setSavingPosition] = useState<number | null>(null);
  const [emojiByPosition, setEmojiByPosition] = useState<Record<number, string>>({});
  const [noteByPosition, setNoteByPosition] = useState<Record<number, string>>({});

  useEffect(() => {
    document.title = "תרגול קצר לבית | StepUp";
    let active = true;
    void getParentHomePractice(token)
      .then((result) => {
        if (!active) return;
        setChildFirstName(result.childFirstName);
        setExercises(result.exercises);
        setEmojiByPosition(Object.fromEntries(
          result.exercises.filter((item) => item.parentEmoji)
            .map((item) => [item.position, item.parentEmoji!]),
        ));
        setNoteByPosition(Object.fromEntries(
          result.exercises.filter((item) => item.parentNote)
            .map((item) => [item.position, item.parentNote!]),
        ));
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "הקישור אינו זמין. ייתכן שפג תוקפו או שבוטל.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const markComplete = async (position: number) => {
    if (savingPosition !== null) return;
    setSavingPosition(position);
    try {
      const { exercise } = await completeParentHomePracticeExercise(token, position, {
        emoji: emojiByPosition[position] || null,
        note: noteByPosition[position] || "",
      });
      setExercises((current) => current.map((item) =>
        item.position === position ? exercise : item,
      ));
      setSaveError("");
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : "לא ניתן לשמור את הסימון כרגע. אפשר לנסות שוב.");
    } finally {
      setSavingPosition(null);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center p-6" dir="rtl">
        <div className="flex items-center gap-3 text-slate-600" role="status">
          <Loader2 className="h-5 w-5 animate-spin" />
          טוענים את התרגול…
        </div>
      </main>
    );
  }

  if (error || !exercises.length) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center p-5" dir="rtl">
        <section className="w-full rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">הקישור אינו זמין</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {error || "ייתכן שפג תוקפו או שהקישור בוטל. אפשר לפנות למטפל/ת לקבלת קישור חדש."}
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-xl bg-slate-50 px-4 py-8 sm:px-6" dir="rtl">
      <div className="space-y-5">
        <header className="rounded-2xl bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-teal-700">StepUp · תרגול לבית</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            {childFirstName ? `תרגול קצר עבור ${childFirstName}` : "תרגול קצר לבית"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            בחרו זמן נוח ותרגלו בקצב שמתאים לכם. אפשר לסמן כל פעילות לאחר שביצעתם אותה.
          </p>
        </header>

        {exercises.map((exercise) => (
          <article key={exercise.position} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{exercise.title}</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{exercise.instructions}</p>
            </div>
            {exercise.isCompleted ? (
              <div className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800" role="status">
                סומן שבוצע {exercise.parentEmoji || "✓"}
                {exercise.parentNote && <p className="mt-2 font-normal">{exercise.parentNote}</p>}
              </div>
            ) : (
              <div className="space-y-3">
                {saveError && <p className="text-sm text-rose-700" role="alert">{saveError}</p>}
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-slate-700">איך היה התרגול?</legend>
                  <div className="flex flex-wrap gap-2">
                    {parentEmojis.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        aria-label={`בחירת תגובה ${emoji}`}
                        aria-pressed={emojiByPosition[exercise.position] === emoji}
                        onClick={() => setEmojiByPosition((current) => ({ ...current, [exercise.position]: emoji }))}
                        className={`min-h-11 min-w-11 rounded-full border text-xl ${
                          emojiByPosition[exercise.position] === emoji
                            ? "border-teal-600 bg-teal-50"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <Textarea
                  value={noteByPosition[exercise.position] || ""}
                  onChange={(event) => setNoteByPosition((current) => ({
                    ...current,
                    [exercise.position]: event.target.value.slice(0, 200),
                  }))}
                  maxLength={200}
                  aria-label="הערה קצרה למטפל/ת"
                  placeholder="אפשר להוסיף הערה קצרה (לא חובה)"
                  className="min-h-20 text-right"
                />
                <Button
                  type="button"
                  className="min-h-11 w-full gap-2"
                  onClick={() => void markComplete(exercise.position)}
                  disabled={savingPosition !== null}
                  data-testid={`button-mark-home-practice-${exercise.position}`}
                >
                  {savingPosition === exercise.position
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Check className="h-4 w-4" />}
                  סומן שבוצע
                </Button>
              </div>
            )}
          </article>
        ))}
        <p className="text-center text-xs leading-5 text-slate-500">
          המידע נשמר ומוצג למטפל/ת בלבד. הקישור זמני ויפוג בתוך שבעה ימים.
        </p>
      </div>
    </main>
  );
}
