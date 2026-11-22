"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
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

interface ProfileSettingsDialogProps {
  therapist: Therapist | null;
  onSuccess: () => void;
}

const ProfileSettingsDialog = ({ therapist, onSuccess }: ProfileSettingsDialogProps) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    idNumber: '',
    birthDate: '',
    profession: '',
    licenseNumber: '',
    institution: '',
    phone: '',
    serviceUpdatesConsent: false,
  });

  useEffect(() => {
    if (therapist) {
      const config = getProfessionFormConfig(therapist.profession);
      const mappedProfession =
        config.professionKey === "generic"
          ? therapist.profession || ''
          : config.professionLabel;

      setFormData({
        name: therapist.name || '',
        idNumber: therapist.idNumber || '',
        birthDate: therapist.birthDate || '',
        profession: mappedProfession,
        licenseNumber: therapist.licenseNumber || '',
        institution: therapist.institution || '',
        phone: therapist.phone || '',
        serviceUpdatesConsent: therapist.serviceUpdatesConsent,
      });
    }
  }, [therapist, open]);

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
      setOpen(false);
      await onSuccess();
    } catch (err) {
      showError(err instanceof Error ? err.message : "שגיאה בלתי צפויה בעדכון הפרופיל");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="w-full justify-start gap-2 text-sm text-slate-600 hover:text-primary hover:bg-primary/5 h-10">
          <Settings className="w-4 h-4" />
          הגדרות פרופיל
        </Button>
      </DialogTrigger>
      <DialogContent
        className="fixed inset-0 left-0 top-0 z-50 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 shadow-none [&>button:last-child]:hidden sm:left-[50%] sm:top-[50%] sm:h-auto sm:max-h-[90dvh] sm:w-[95vw] sm:max-w-[550px] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:gap-4 sm:overflow-hidden sm:rounded-lg sm:border sm:p-4 sm:shadow-lg md:p-6"
        dir="rtl"
        data-testid="profile-settings-dialog"
      >
        <div className="shrink-0 border-b border-slate-200 bg-background px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:border-0 sm:p-0">
          <div className="mb-3 flex items-center justify-start">
            <DialogClose asChild>
              <Button type="button" variant="ghost" className="min-h-11 gap-2 px-2" aria-label="חזרה וסגירת ההגדרות">
                <ArrowRight className="h-4 w-4" />
                חזרה
              </Button>
            </DialogClose>
          </div>
          <DialogHeader className="text-right">
            <DialogTitle className="flex items-center gap-2 text-right text-lg font-bold md:text-xl lg:text-2xl">
              <Settings className="h-4 w-4 text-primary md:h-5 md:w-5 lg:h-6 lg:w-6" />
              הגדרות פרופיל מטפל
            </DialogTitle>
            <DialogDescription className="text-right text-xs md:text-sm">
              עדכן את הפרטים המקצועיים והאישיים שלך המופיעים בדוחות ובמערכת.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-0 sm:pb-2">
          <Button type="button" variant="outline" className="w-full justify-start gap-2" onClick={() => { setOpen(false); navigate("/privacy"); }}>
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
            <Button type="button" variant="outline" onClick={() => setOpen(false)} className="flex-1 h-11 md:h-12 order-2 sm:order-1 text-sm md:text-base">
              ביטול
            </Button>
          </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ProfileSettingsDialog;