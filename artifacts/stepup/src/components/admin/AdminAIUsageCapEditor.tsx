import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import type { AdminAIUsageCapStatus } from "@/hooks/use-admin-ai-usage";

const MAX_TOKEN_CAP = 100_000_000;

function UsageWindow({
  title,
  window,
}: {
  title: string;
  window: AdminAIUsageCapStatus["daily"];
}) {
  const badge = window.exceeded
    ? { label: "המכסה נוצלה", className: "bg-rose-100 text-rose-800" }
    : window.nearLimit
      ? { label: "קרוב למכסה", className: "bg-amber-100 text-amber-800" }
      : { label: "בתוך המכסה", className: "bg-emerald-100 text-emerald-800" };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
      <div>
        <p className="text-xs font-semibold text-slate-700">{title}</p>
        <p className="text-xs text-slate-500" dir="ltr">
          {window.usedTokens.toLocaleString("he-IL")} / {window.limitTokens.toLocaleString("he-IL")} ({window.utilizationPercent}%)
        </p>
      </div>
      <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${badge.className}`}>
        {badge.label}
      </span>
    </div>
  );
}

export function AdminAIUsageCapEditor({
  therapistId,
  therapistName,
  capStatus,
  overrideStorageAvailable,
  onSave,
}: {
  therapistId: string;
  therapistName: string;
  capStatus: AdminAIUsageCapStatus;
  overrideStorageAvailable: boolean;
  onSave: (values: {
    therapistId: string;
    dailyTokenCap: number | null;
    monthlyTokenCap: number | null;
  }) => Promise<void>;
}) {
  const [dailyValue, setDailyValue] = useState(
    capStatus.daily.overrideTokenCap == null
      ? ""
      : String(capStatus.daily.overrideTokenCap),
  );
  const [monthlyValue, setMonthlyValue] = useState(
    capStatus.monthly.overrideTokenCap == null
      ? ""
      : String(capStatus.monthly.overrideTokenCap),
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const parseValue = (value: string): number | null => {
    if (value.trim() === "") return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= MAX_TOKEN_CAP
      ? parsed
      : Number.NaN;
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const dailyTokenCap = parseValue(dailyValue);
    const monthlyTokenCap = parseValue(monthlyValue);
    if (Number.isNaN(dailyTokenCap) || Number.isNaN(monthlyTokenCap)) {
      setMessage("יש להזין מספר שלם בין אפס למאה מיליון, או להשאיר ריק.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      await onSave({ therapistId, dailyTokenCap, monthlyTokenCap });
      setMessage("המכסה עודכנה.");
    } catch (error: any) {
      setMessage(error?.message || "לא ניתן לעדכן את המכסה כרגע.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-3 space-y-3 rounded-xl border border-violet-100 bg-violet-50/50 p-3">
      <div>
        <p className="text-sm font-bold text-violet-950">
          מכסת שימוש בבינה מלאכותית — {therapistName}
        </p>
      </div>
      {capStatus.adminExempt ? (
        <p className="rounded-lg bg-white px-3 py-2 text-xs text-violet-700">
          למנהלים אין תקרה כברירת מחדל. הגדרת מכסה אישית תפעיל אותה.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <UsageWindow title="ניצול יומי" window={capStatus.daily} />
          <UsageWindow title="ניצול חודשי" window={capStatus.monthly} />
        </div>
      )}
      {!overrideStorageAvailable ? (
        <p className="text-xs text-amber-800">
          הגדרות מכסה אישית עדיין אינן פעילות. המכסות הכלליות ממשיכות לחול.
        </p>
      ) : null}
      <form onSubmit={(event) => void submit(event)} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="space-y-1 text-xs font-semibold text-slate-700">
          מכסה יומית אישית
          <input
            aria-label="מכסה יומית אישית"
            className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
            type="number"
            min={0}
            max={MAX_TOKEN_CAP}
            step={1}
            value={dailyValue}
            onChange={(event) => setDailyValue(event.target.value)}
            placeholder="ברירת מחדל"
            disabled={!overrideStorageAvailable || saving}
          />
        </label>
        <label className="space-y-1 text-xs font-semibold text-slate-700">
          מכסה חודשית אישית
          <input
            aria-label="מכסה חודשית אישית"
            className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
            type="number"
            min={0}
            max={MAX_TOKEN_CAP}
            step={1}
            value={monthlyValue}
            onChange={(event) => setMonthlyValue(event.target.value)}
            placeholder="ברירת מחדל"
            disabled={!overrideStorageAvailable || saving}
          />
        </label>
        <Button
          type="submit"
          size="sm"
          disabled={!overrideStorageAvailable || saving}
          className="h-9"
        >
          {saving ? "שומר/ת…" : "שמירת מכסה"}
        </Button>
      </form>
      <p className="text-[11px] text-slate-500">
        השארת שדה ריק מחזירה אותו למכסה הכללית. ערך אפס חוסם שימוש חדש.
      </p>
      {message ? <p role="status" className="text-xs text-slate-700">{message}</p> : null}
    </section>
  );
}
