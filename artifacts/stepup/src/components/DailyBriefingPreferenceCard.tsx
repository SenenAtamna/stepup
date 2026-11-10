import React, { useCallback, useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

export function DailyBriefingPreferenceCard() {
  const [enabled, setEnabled] = useState(true);
  const [sendHour, setSendHour] = useState(7);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  const loadPreference = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: apiError } = await invokeApi(
      "daily-briefing-preferences",
      {},
      { method: "GET" },
    );
    if (apiError) {
      setLoaded(false);
      setError(apiError.message || "לא ניתן לטעון את העדפת התקציר.");
    } else if (typeof data?.enabled !== "boolean" || !Number.isInteger(data?.sendHour)) {
      setLoaded(false);
      setError("התקבלה תשובה לא תקינה מהשרת.");
    } else {
      setEnabled(data.enabled);
      setSendHour(data.sendHour);
      setLoaded(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadPreference();
  }, [loadPreference]);

  const savePreference = async () => {
    setSaving(true);
    setError("");
    const { data, error: apiError } = await invokeApi(
      "daily-briefing-preferences",
      { enabled },
      { method: "PUT" },
    );
    setSaving(false);
    if (apiError || data?.enabled !== enabled) {
      const message = apiError?.message || data?.error || "לא ניתן לשמור את העדפת התקציר.";
      setError(message);
      showError(message);
      return;
    }
    setLoaded(true);
    showSuccess(
      enabled
        ? "התקציר היומי הופעל. הוא יישלח מדי בוקר."
        : "התקציר היומי בוטל. לא יישלחו תקצירים נוספים.",
    );
  };

  return (
    <section
      className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-right"
      aria-labelledby="daily-briefing-preference-title"
      data-testid="daily-briefing-preference"
    >
      <div className="flex items-center gap-2">
        <Mail className="h-4 w-4 text-primary" />
        <h2 id="daily-briefing-preference-title" className="text-base font-semibold text-slate-800">
          תקציר יומי במייל
        </h2>
      </div>
      <p className="text-sm leading-6 text-slate-600">
        תקציר אישי בעברית נשלח מדי יום בשעה {String(sendHour).padStart(2, "0")}:00 לפי שעון ישראל, עם מצב הפרופיל,
        היומן והתיעודים הפתוחים. לא נשלחים שמות מטופלים או תוכן קליני.
        ההעדפה נפרדת מעדכונים שיווקיים ומהודעות WhatsApp או SMS.
      </p>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-700">
        <Checkbox
          checked={enabled}
          onCheckedChange={(checked) => setEnabled(checked === true)}
          disabled={loading || !loaded || saving}
          aria-label="קבלת תקציר יומי במייל"
          data-testid="checkbox-daily-briefing-enabled"
        />
        <span>לקבל תקציר יומי במייל</span>
      </label>
      {error ? (
        <p role="alert" className="text-xs text-red-700">{error}</p>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500" aria-live="polite">
          {loading ? "טוען העדפה…" : enabled ? "התקציר פעיל" : "התקציר מבוטל"}
        </span>
        <div className="flex items-center gap-2">
          {error ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void loadPreference()}
              disabled={loading || saving}
            >
              נסה שוב
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void savePreference()}
            disabled={loading || !loaded || saving}
          >
            {saving ? "שומר…" : "שמירת העדפה"}
          </Button>
        </div>
      </div>
    </section>
  );
}
