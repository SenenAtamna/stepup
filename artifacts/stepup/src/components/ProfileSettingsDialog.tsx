"use client";

import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Settings, User, CreditCard, Save, Calendar, Briefcase, GraduationCap, ShieldCheck, Lock, Shield, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { showSuccess, showError } from '@/utils/toast';
import { Therapist } from '@/lib/models';
import { invokeApi } from '@/lib/apiClient';
import { SELF_SIGNUP_PROFESSION_LABELS, getProfessionFormConfig } from '@/utils/profession-form-config';
import SubscriptionStatusCard from '@/components/SubscriptionStatusCard';
import { EmailMarketingPreferencesCard } from '@/components/EmailMarketingPreferencesCard';
import { DailyBriefingPreferenceCard } from '@/components/DailyBriefingPreferenceCard';
import { LicenseAndCancellationCard } from '@/components/LicenseAndCancellationCard';

interface ProfileSettingsProps {
  therapist: Therapist | null;
  onSuccess: () => void;
}

type ProfileFormData = {
  name: string;
  idNumber: string;
  birthDate: string;
  profession: string;
  licenseNumber: string;
  institution: string;
  phone: string;
  serviceUpdatesConsent: boolean;
};

function buildProfileFormData(therapist: Therapist | null): ProfileFormData {
  const config = getProfessionFormConfig(therapist?.profession);
  return {
    name: therapist?.name || "",
    idNumber: therapist?.idNumber || "",
    birthDate: therapist?.birthDate || "",
    profession: !therapist?.profession
      ? ""
      : config.professionKey === "generic"
        ? therapist.profession
        : config.professionLabel,
    licenseNumber: therapist?.licenseNumber || "",
    institution: therapist?.institution || "",
    phone: therapist?.phone || "",
    serviceUpdatesConsent: therapist?.serviceUpdatesConsent === true,
  };
}

export const ProfileSettingsPage = ({ therapist, onSuccess }: ProfileSettingsProps) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<ProfileFormData>(() => buildProfileFormData(therapist));

  useEffect(() => {
    setFormData(buildProfileFormData(therapist));
  }, [therapist]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const updatePayload = {
        full_name: formData.name,
        id_number: formData.idNumber,
        profession: formData.profession,
        license_number: formData.licenseNumber,
        birth_date: formData.birthDate,
        institution: formData.institution,
        phone: formData.phone,
        service_updates_consent: formData.serviceUpdatesConsent,
      };

      const { data, error } = await invokeApi("profile", updatePayload);

      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה בעדכון הפרופיל");
        return;
      }

      showSuccess("הפרופיל עודכן בהצלחה");
      await onSuccess();
    } catch (err) {
      showError(err instanceof Error ? err.message : "שגיאה בלתי צפויה בעדכון הפרופיל");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      className="min-h-[calc(100dvh-5rem)] w-full pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      dir="rtl"
      data-testid="profile-settings-page"
    >
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <header className="sticky top-0 z-30 -mx-3 border-b border-slate-200 bg-background/95 px-3 py-3 shadow-sm backdrop-blur sm:-mx-4 sm:px-4 xl:-mx-6 xl:px-6">
          <Button type="button" variant="ghost" className="mb-2 min-h-11 gap-2 px-2" onClick={() => navigate("/dashboard")}>
            <ArrowRight className="h-4 w-4" />
            חזרה ללוח הבקרה
          </Button>
          <div className="flex items-center gap-2 text-right">
            <Settings className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold md:text-2xl">הגדרות פרופיל מטפל</h1>
          </div>
          <p className="mt-1 text-right text-sm text-slate-600">
            עדכן את הפרטים המקצועיים והאישיים שלך המופיעים בדוחות ובמערכת.
          </p>
        </header>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
          <Button type="button" variant="outline" className="w-full justify-start gap-2" onClick={() => navigate("/privacy")}>
            <Shield className="h-4 w-4 text-primary" />
             מרכז הפרטיות — גישה, שיתוף וכלים חכמים
          </Button>

          {therapist ? (
            <div className="pt-2" data-testid="settings-subscription-status">
              <SubscriptionStatusCard therapist={therapist} />
            </div>
          ) : null}

          <LicenseAndCancellationCard />
          <EmailMarketingPreferencesCard />
          <DailyBriefingPreferenceCard />

          <form onSubmit={handleSubmit} className="space-y-3 pt-4 md:space-y-4 lg:space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
            <div className="space-y-2">
              <Label htmlFor="profile-name" className="flex items-center gap-1 text-xs md:text-sm">
                שם מלא
                {therapist?.name && <Lock className="w-3 h-3 text-slate-400" />}
              </Label>
              <div className="relative">
                <User className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="profile-name"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className={`pr-10 h-10 md:h-11 text-base md:text-sm ${therapist?.name ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''}`}
                  disabled={Boolean(therapist?.name)}
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="profile-id" className="flex items-center gap-1 text-xs md:text-sm">
                מספר זהות <span className="font-normal text-slate-500">(אופציונלי)</span>
                {therapist?.idNumber && <Lock className="w-3 h-3 text-slate-400" />}
              </Label>
              <div className="relative">
                <CreditCard className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="profile-id"
                  value={formData.idNumber}
                  onChange={(e) => setFormData({...formData, idNumber: e.target.value})}
                  className={`pr-10 h-10 md:h-11 text-base md:text-sm ${therapist?.idNumber ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''}`}
                  disabled={Boolean(therapist?.idNumber)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-birth" className="flex items-center gap-1 text-xs md:text-sm">
                תאריך לידה <span className="font-normal text-slate-500">(אופציונלי)</span>
                {therapist?.birthDate && <Lock className="w-3 h-3 text-slate-400" />}
              </Label>
              <div className="relative">
                <Calendar className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="profile-birth"
                  type="date"
                  value={formData.birthDate}
                  onChange={(e) => setFormData({...formData, birthDate: e.target.value})}
                  className={`pr-10 h-10 md:h-11 text-base md:text-sm ${therapist?.birthDate ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''}`}
                  disabled={Boolean(therapist?.birthDate)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-1 text-xs md:text-sm">
                מקצוע <span className="font-normal text-red-600">(חובה)</span>
                {therapist?.profession && <Lock className="w-3 h-3 text-slate-400" />}
              </Label>
              {therapist?.profession ? (
                <p className="text-xs leading-5 text-slate-500">
                  המקצוע נשמר בפרופיל ונקבע בהרשמה; שינויו אינו משנה שיוך או הרשאות בארגון.
                </p>
              ) : null}
              <Select
                value={formData.profession}
                onValueChange={(val) => setFormData({...formData, profession: val})}
                disabled={Boolean(therapist?.profession)}
              >
                <SelectTrigger className={`w-full h-10 md:h-11 text-base md:text-sm ${therapist?.profession ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''}`}>
                  <div className="flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-slate-400" />
                    <SelectValue placeholder="בחר מקצוע" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {SELF_SIGNUP_PROFESSION_LABELS.map((p) => (
                    <SelectItem key={p} value={p} className="text-sm">{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-license" className="flex items-center gap-1 text-xs md:text-sm">
                מספר רישיון <span className="font-normal text-slate-500">(אופציונלי)</span>
                {therapist?.licenseNumber && <Lock className="w-3 h-3 text-slate-400" />}
              </Label>
              <div className="relative">
                <ShieldCheck className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="profile-license"
                  value={formData.licenseNumber}
                  onChange={(e) => setFormData({...formData, licenseNumber: e.target.value})}
                  className={`pr-10 h-10 md:h-11 text-base md:text-sm ${therapist?.licenseNumber ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''}`}
                  placeholder="מספר רישיון משרד הבריאות"
                  disabled={Boolean(therapist?.licenseNumber)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-institution" className="flex items-center gap-1 text-xs md:text-sm">
                מוסד / קליניקה בפרופיל <span className="font-normal text-slate-500">(אופציונלי)</span>
                {therapist?.institution && <Lock className="w-3 h-3 text-slate-400" />}
              </Label>
              <p className="text-xs leading-5 text-slate-500">
                שיוך לארגון, תפקיד צוות והרשאות מנוהלים בנפרד על ידי מנהל/ת הארגון.
              </p>
              <div className="relative">
                <GraduationCap className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  id="profile-institution"
                  value={formData.institution}
                  onChange={(e) => setFormData({...formData, institution: e.target.value})}
                  className={`pr-10 h-10 md:h-11 text-base md:text-sm ${therapist?.institution ? 'bg-slate-50 text-slate-500 cursor-not-allowed' : ''}`}
                  placeholder="שם המוסד"
                  disabled={Boolean(therapist?.institution)}
                />
              </div>
            </div>
          </div>

          <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-labelledby="profile-service-updates-title">
            <div>
              <h2 id="profile-service-updates-title" className="text-sm font-semibold text-slate-800">טלפון ועדכוני שירות</h2>
              <p className="mt-1 text-xs leading-5 text-slate-600">
                מספר הטלפון וההסכמה נשמרים בנפרד מהעדכונים השיווקיים במייל. ההסכמה אינה חובה ואפשר לבטל אותה בכל עת.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-phone">מספר טלפון (רשות)</Label>
              <Input
                id="profile-phone"
                data-testid="input-profile-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                value={formData.phone}
                onChange={(event) => setFormData({ ...formData, phone: event.target.value })}
                className="text-base md:text-sm"
                placeholder="050-1234567"
              />
            </div>
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-700">
              <Checkbox
                checked={formData.serviceUpdatesConsent}
                onCheckedChange={(checked) => setFormData({ ...formData, serviceUpdatesConsent: checked === true })}
                data-testid="checkbox-profile-service-updates-consent"
                aria-label="הסכמה לקבלת עדכוני שירות בוואטסאפ או ב-SMS"
                className="mt-1 min-h-5 min-w-5"
              />
              <span>אני מסכים/ה לקבל הודעות שירות ועדכונים על StepUp בוואטסאפ או ב-SMS.</span>
            </label>
          </section>

          <div className="flex flex-col sm:flex-row gap-3 pt-4">
            <Button type="submit" className="flex-1 h-11 md:h-12 gap-2 order-1 sm:order-2 text-sm md:text-base" disabled={loading}>
              <Save className="w-4 h-4" />
              {loading ? "שומר..." : "שמור שינויים"}
            </Button>
            <Button type="button" variant="outline" onClick={() => navigate("/dashboard")} className="flex-1 h-11 md:h-12 order-2 sm:order-1 text-sm md:text-base">
              חזרה ללוח הבקרה
            </Button>
          </div>
          </form>
        </div>
      </div>
    </section>
  );
};

interface ProfileSettingsDialogProps {
  therapist: Therapist | null;
  onSuccess: () => void;
}

const ProfileSettingsDialog = (_props: ProfileSettingsDialogProps) => {
  const navigate = useNavigate();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-10 w-full justify-start gap-2 text-sm text-slate-600 transition-all hover:bg-primary/5 hover:text-primary"
      onClick={() => navigate("/settings/profile")}
      data-testid="button-profile-settings"
    >
      <Settings className="h-4 w-4" />
      הגדרות פרופיל
    </Button>
  );
};

export default ProfileSettingsDialog;