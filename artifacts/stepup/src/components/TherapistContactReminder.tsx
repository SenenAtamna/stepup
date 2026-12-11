"use client";

import React, { useEffect, useState } from "react";
import { Phone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { invokeApi } from "@/lib/apiClient";
import { Therapist } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";

interface TherapistContactReminderProps {
  therapist: Therapist | null;
  userId?: string;
  onProfileUpdate: () => void;
}

const isValidPhone = (value: string) => {
  const normalized = value.trim().replace(/[\s\-().]/g, "");
  return /^\+972[1-9]\d{7,8}$/.test(normalized) || /^0[1-9]\d{7,8}$/.test(normalized);
};

const TherapistContactReminder = ({
  therapist,
  userId,
  onProfileUpdate,
}: TherapistContactReminderProps) => {
  const [dismissed, setDismissed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [phoneError, setPhoneError] = useState("");

  useEffect(() => {
    setDismissed(false);
    setEditing(false);
    setPhone("");
    setConsent(false);
    if (!therapist?.id) return;
    try {
      setDismissed(window.localStorage.getItem(`stepup-phone-reminder-dismissed:${therapist.id}`) === "true");
    } catch {
      setDismissed(false);
    }
  }, [therapist?.id]);

  if (!therapist || userId !== therapist.id || therapist.phone || dismissed) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(`stepup-phone-reminder-dismissed:${therapist.id}`, "true");
    } catch {
      // Dismissal still applies for the current view if storage is unavailable.
    }
    setDismissed(true);
  };

  const saveContact = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidPhone(phone)) {
      setPhoneError("יש להזין מספר טלפון תקין, למשל 050-1234567");
      return;
    }

    setPhoneError("");
    setSaving(true);
    try {
      const { data, error } = await invokeApi("profile", {
        full_name: therapist.name,
        id_number: therapist.idNumber || "",
        birth_date: therapist.birthDate || "",
        profession: therapist.profession || "",
        license_number: therapist.licenseNumber || "",
        institution: therapist.institution || "",
        phone,
        service_updates_consent: consent,
      });
      if (error || data?.error) {
        showError(data?.error || error?.message || "לא ניתן לשמור את מספר הטלפון כרגע.");
        return;
      }

      setDismissed(true);
      showSuccess("פרטי הקשר עודכנו בהצלחה.");
      await onProfileUpdate();
    } catch (error) {
      showError(error instanceof Error ? error.message : "לא ניתן לשמור את מספר הטלפון כרגע.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="relative rounded-xl border border-sky-200 bg-sky-50 p-4 text-right"
      dir="rtl"
      aria-labelledby="therapist-contact-reminder-title"
      data-testid="therapist-contact-reminder"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={dismiss}
        aria-label="סגירת תזכורת להוספת טלפון"
        data-testid="button-dismiss-phone-reminder"
        className="absolute end-2 top-2 h-11 w-11 min-h-[44px] min-w-[44px] text-slate-500"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
      <div className="flex items-start gap-3 pe-12">
        <Phone className="mt-1 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
        <div className="space-y-1">
          <h2 id="therapist-contact-reminder-title" className="font-semibold text-slate-900">
            רוצים לקבל עדכוני שירות על StepUp?
          </h2>
          <p className="text-sm leading-6 text-slate-700">
            אפשר להוסיף מספר טלפון ולבחור בנפרד אם להסכים לקבל הודעות שירות בוואטסאפ או ב-SMS. הבחירה אינה חובה.
          </p>
        </div>
      </div>

      {editing ? (
        <form onSubmit={saveContact} className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="reminder-phone">מספר טלפון</Label>
            <Input
              id="reminder-phone"
              data-testid="input-reminder-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                setPhoneError("");
              }}
              placeholder="050-1234567"
              aria-invalid={Boolean(phoneError)}
              aria-describedby={phoneError ? "reminder-phone-error" : undefined}
            />
            {phoneError ? (
              <p id="reminder-phone-error" className="text-sm text-red-700" role="alert">{phoneError}</p>
            ) : null}
          </div>
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-700">
            <Checkbox
              checked={consent}
              onCheckedChange={(checked) => setConsent(checked === true)}
              data-testid="checkbox-reminder-service-updates-consent"
              aria-label="אני מסכים/ה לקבל הודעות שירות ועדכונים על StepUp בוואטסאפ או ב-SMS"
              className="mt-1"
            />
            <span>אני מסכים/ה לקבל הודעות שירות ועדכונים על StepUp בוואטסאפ או ב-SMS. אפשר לבטל את ההסכמה בהגדרות הפרופיל.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={saving} data-testid="button-save-reminder-contact">
              {saving ? "שומר..." : "שמירת פרטי קשר"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>
              ביטול
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-3 mr-8 border-sky-300 bg-white"
          onClick={() => setEditing(true)}
          data-testid="button-add-phone-from-reminder"
        >
          הוספת מספר טלפון
        </Button>
      )}
    </section>
  );
};

export default TherapistContactReminder;
