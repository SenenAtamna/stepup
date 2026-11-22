import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

export function EmailMarketingPreferencesCard() {
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [error, setError] = useState("");

  const loadPreference = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: apiError } = await invokeApi(
      "email-marketing-preferences",
      {},
      { method: "GET", cache: "no-store" },
    );
    if (apiError) {
      const needsLogin =
        apiError.status === 401 || apiError.message === "חיבור פג תוקף, אנא התחבר מחדש";
      setRequiresAuth(needsLogin);
      setLoaded(false);
      setError(needsLogin ? "" : apiError.message || "לא ניתן לטעון את העדפת הדיוור.");
    } else if (typeof data?.subscribed !== "boolean") {
      setLoaded(false);
      setError("התקבלה תשובה לא תקינה מהשרת.");
    } else {
      setRequiresAuth(false);
      setSubscribed(data.subscribed);
      setLoaded(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadPreference();
  }, [loadPreference]);

  const savePreference = async () => {
    const requestedPreference = subscribed;
    setSaving(true);
    setError("");
    const { data, error: apiError } = await invokeApi(
      "email-marketing-preferences",
      { subscribed: requestedPreference },
      { method: "PUT" },
    );
    if (apiError || data?.subscribed !== requestedPreference) {
      setSaving(false);
      const message = apiError?.message || data?.error || "לא ניתן לשמור את העדפת הדיוור.";
      setError(message);
      if (apiError?.status === 401) setRequiresAuth(true);
      showError(message);
      return;
    }

    // Reflect the server's successful write immediately, then re-read the
    // authoritative row so stale PWA/client state cannot leave the switch off.
    setSubscribed(data.subscribed);
    setLoaded(true);
    const { data: refreshed, error: refreshError } = await invokeApi(
      "email-marketing-preferences",
      {},
      { method: "GET", cache: "no-store" },
    );
    if (!refreshError && typeof refreshed?.subscribed === "boolean") {
      setSubscribed(refreshed.subscribed);
    }
    setSaving(false);
    showSuccess(
      data.subscribed
        ? "נרשמת לקבלת עדכונים במייל. אפשר לבטל זאת בכל עת."
        : "ההעדפה עודכנה; לא יישלחו אליך עדכונים שיווקיים.",
    );
  };

  return (
    <section
      className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-right"
      aria-labelledby="marketing-email-title"
      data-testid="marketing-email-preference"
    >
      <div className="flex items-center gap-2">
        <Mail className="h-4 w-4 text-primary" />
        <h2 id="marketing-email-title" className="text-base font-semibold text-slate-800">
          עדכונים במייל
        </h2>
      </div>
      <p className="text-sm leading-6 text-slate-600">
        ההרשמה לבחירתך ונפרדת מהודעות שירות ב-WhatsApp או ב-SMS ומהודעות חשבון
        חיוניות. אם תבחר/י, נשלח מדי פעם עדכונים על חידושים ויכולות ב-STEPUP.
        אפשר לבטל בכל עת.
      </p>

      {requiresAuth ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-3">
          <p className="text-sm text-slate-600">יש להתחבר כדי לנהל את העדפת הדיוור.</p>
          <Button asChild variant="outline" size="sm">
            <Link to="/auth">התחברות</Link>
          </Button>
        </div>
      ) : (
        <>
          <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-700">
            <Checkbox
              checked={subscribed}
              onCheckedChange={(checked) => setSubscribed(checked === true)}
              disabled={loading || !loaded || saving}
              aria-label="אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP"
            />
            <span>אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP.</span>
          </label>
          {error ? (
            <p role="alert" className="text-xs text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500" aria-live="polite">
              {loading ? "טוען העדפה…" : subscribed ? "הרשמה פעילה" : "לא נרשמת לעדכונים"}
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
        </>
      )}
    </section>
  );
}
