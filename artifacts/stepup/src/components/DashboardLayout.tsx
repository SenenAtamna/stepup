"use client";

import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  HeartPulse,
  Users,
  Calendar,
  FileText,
  LogOut,
  Sparkles,
  AlertCircle,
  Menu,
  BookOpen,
  Download,
  Shield,
  Briefcase,
  CreditCard,
  ShieldCheck,
  GraduationCap,
  Save,
  Lock,
  User
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import ProfileSettingsDialog from './ProfileSettingsDialog';
import TherapistDefaultTemplates from './TherapistDefaultTemplates';
import { Therapist } from '@/lib/models';
import { isSubscriptionBlocked, SUBSCRIPTION_INACTIVE_MESSAGE } from '@/lib/subscription';

interface DashboardLayoutProps {
  children: React.ReactNode;
  therapist: Therapist | null;
  childCount: number;
  trialDaysLeft: number | null;
  onProfileUpdate: () => void;
}

const DashboardLayout = ({ 
  children, 
  therapist, 
  childCount, 
  trialDaysLeft,
  onProfileUpdate 
}: DashboardLayoutProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    });
  }, []);

  const [onboardingData, setOnboardingData] = useState({
    profession: '',
    idNumber: '',
    birthDate: '',
    licenseNumber: '',
    institution: ''
  });
  const [onboardingLoading, setOnboardingLoading] = useState(false);

  useEffect(() => {
    if (therapist) {
      let mappedProfession = therapist.profession || '';
      // מיפוי ערכים קודמים לשלושת המקצועות הפעילים
      if (mappedProfession.includes("ריפוי") || mappedProfession.includes("עיסוק") || mappedProfession.includes("OT") || mappedProfession === "מרפא/ה בעיסוק" || mappedProfession === "מרפא בעיסוק") {
        mappedProfession = "ריפוי בעיסוק";
      } else if (mappedProfession.includes("קלינאי") || mappedProfession.includes("תקשורת") || mappedProfession.includes("SLP")) {
        mappedProfession = "קלינאית תקשורת";
      } else if (mappedProfession.includes("חינוך") || mappedProfession === "מחנכת" || mappedProfession === "מחנך" || mappedProfession === "מורה חינוך מיוחד") {
        mappedProfession = "חינוך (חינוך מיוחד)";
      } else if (mappedProfession.includes("מנתח") || mappedProfession.includes("התנהגות") || mappedProfession.includes("ABA")) {
        mappedProfession = "מנתח/ת התנהגות";
      }

      setOnboardingData({
        profession: mappedProfession,
        idNumber: therapist.idNumber || '',
        birthDate: therapist.birthDate || '',
        licenseNumber: therapist.licenseNumber || '',
        institution: therapist.institution || ''
      });
    }
  }, [therapist]);

  const needsOnboarding = Boolean(
    therapist &&
    (!therapist.profession ||
     !therapist.idNumber ||
     !therapist.birthDate ||
     !therapist.licenseNumber ||
     !therapist.institution)
  );

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardingData.profession ||
        !onboardingData.idNumber.trim() ||
        !onboardingData.birthDate ||
        !onboardingData.licenseNumber.trim() ||
        !onboardingData.institution.trim()) {
      showError("אנא מלא את כל שדות החובה");
      return;
    }

    setOnboardingLoading(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          profession: onboardingData.profession,
          id_number: onboardingData.idNumber.trim(),
          birth_date: onboardingData.birthDate,
          license_number: onboardingData.licenseNumber.trim(),
          institution: onboardingData.institution.trim(),
          updated_at: new Date().toISOString()
        })
        .eq('id', therapist?.id);

      if (error) {
        showError("שגיאה בעדכון הפרופיל: " + error.message);
      } else {
        showSuccess("הפרופיל עודכן בהצלחה! ברוך הבא ל-StepUp.");
        onProfileUpdate();
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      showError("שגיאה בלתי צפויה: " + errorMessage);
    } finally {
      setOnboardingLoading(false);
    }
  };

  const professions = [
    "ריפוי בעיסוק",
    "קלינאית תקשורת",
    "חינוך (חינוך מיוחד)",
    "מנתח/ת התנהגות",
  ];

  const handleInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
        showSuccess("האפליקציה הותקנה בהצלחה!");
      }
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  const limit = therapist?.getLimit() || 1;
  const isLimitReached = childCount >= limit;

  // Blocked subscription (פג תוקף / מבוטל, and not payment-exempt): show a
  // full-screen "subscription inactive" screen instead of the app.
  if (
    therapist &&
    !therapist.isAdmin &&
    isSubscriptionBlocked(therapist.subscriptionStatus, therapist.paymentExempt)
  ) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans" dir="rtl">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-full bg-red-50 flex items-center justify-center">
            <Lock className="w-7 h-7 text-red-500" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800">המנוי אינו פעיל</h2>
          <p className="text-slate-600">{SUBSCRIPTION_INACTIVE_MESSAGE}</p>
          <Button onClick={handleLogout} variant="outline" className="w-full">
            התנתקות
          </Button>
        </div>
      </div>
    );
  }

  const navItems = [
    { id: 'dashboard', label: 'מטופלים', icon: Users, path: '/dashboard' },
    { id: 'calendar', label: 'יומן פגישות', icon: Calendar, path: '/calendar' },
    { id: 'templates', label: 'תבניות דוחות', icon: FileText, path: '/templates' },
    { id: 'helpers', label: 'דפי עזר', icon: BookOpen, path: '/helpers' },
  ];

  const SidebarContent = () => (
    <div className="flex flex-col h-full py-4 md:py-6 px-4 md:px-6 overflow-x-hidden">
      <div className="flex items-center gap-2 text-primary font-bold text-xl md:text-2xl mb-6 md:mb-8 cursor-pointer" onClick={() => { navigate('/dashboard'); setIsMobileMenuOpen(false); }}>
        <div className="bg-primary p-1.5 rounded-lg">
          <HeartPulse className="w-4 h-4 md:w-5 md:h-5 text-white" />
        </div>
        <span>StepUp</span>
      </div>

      <nav className="space-y-1 md:space-y-2 flex-1">
        {navItems.map((item) => (
          <Button
            key={item.id}
            variant="ghost"
            className={`w-full justify-start gap-3 transition-all h-11 md:h-12 text-sm md:text-base ${
              location.pathname === item.path
              ? "bg-primary/5 text-primary font-bold"
              : "text-slate-600 hover:text-primary hover:bg-primary/5"
            }`}
            onClick={() => {
              if (item.path) navigate(item.path);
              setIsMobileMenuOpen(false);
            }}
          >
            <item.icon className="w-5 h-5" />
            {item.label}
          </Button>
        ))}
        {therapist?.isAdmin && (
          <Button
            variant="ghost"
            className={`w-full justify-start gap-3 transition-all h-11 md:h-12 text-sm md:text-base text-amber-600 hover:text-amber-700 hover:bg-amber-50`}
            onClick={() => {
              navigate('/admin');
              setIsMobileMenuOpen(false);
            }}
          >
            <Shield className="w-5 h-5" />
            פאנל ניהול
          </Button>
        )}
        <ProfileSettingsDialog therapist={therapist} onSuccess={onProfileUpdate} />
        <TherapistDefaultTemplates />

        {deferredPrompt && (
          <Button
            variant="outline"
            className="w-full justify-start gap-3 text-primary border-primary/20 bg-primary/5 h-11 md:h-12 mt-3 md:mt-4 text-sm md:text-base"
            onClick={handleInstall}
          >
            <Download className="w-5 h-5" />
            התקן אפליקציה
          </Button>
        )}
      </nav>

      <div className="pt-4 md:pt-6 space-y-3 md:space-y-4">
        <div className="rounded-2xl p-3 md:p-4 border bg-primary/5 border-primary/10">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 md:gap-2">
              <Sparkles className="w-3 h-3 text-primary" />
              <p className="text-[9px] md:text-[10px] font-bold text-slate-700">תקופת ניסיון</p>
            </div>
            <p className="text-[9px] md:text-[10px] font-bold">{childCount}/{limit}</p>
          </div>
          <Progress value={(childCount / limit) * 100} className="h-1.5 mb-2 bg-primary/10" />
          <p className="text-[8px] md:text-[9px] text-slate-500">
            עד 3 מטופלים פעילים ללא תשלום.
          </p>
          {isLimitReached && (
            <p className="text-[8px] md:text-[9px] text-red-500 flex items-center gap-1 mt-1">
              <AlertCircle className="w-3 h-3" />
              הגעת למכסת תקופת הניסיון
            </p>
          )}
        </div>

        <Button variant="ghost" onClick={handleLogout} className="w-full justify-start gap-3 text-red-500 hover:bg-red-50 h-10 md:h-11 text-sm md:text-base">
          <LogOut className="w-5 h-5" />
          התנתקות
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans overflow-x-hidden max-w-full" dir="rtl">
      {/* Mobile Header */}
      <header className="md:hidden bg-white border-b border-slate-200 p-3 flex items-center justify-between sticky top-0 z-40 w-full max-w-full safe-top">
        <div className="flex items-center gap-2 text-primary font-bold text-lg cursor-pointer" onClick={() => navigate('/dashboard')}>
          <div className="bg-primary p-1 rounded-lg">
            <HeartPulse className="w-4 h-4 text-white" />
          </div>
          <span>StepUp</span>
        </div>
        <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-10 w-10">
              <Menu className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="p-0 w-72 max-w-[85vw]">
            <SidebarContent />
          </SheetContent>
        </Sheet>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 lg:w-72 bg-white border-l border-slate-200 sticky top-0 h-screen overflow-y-auto shrink-0">
        <SidebarContent />
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-3 md:p-6 lg:p-8 overflow-y-auto min-w-0 max-w-full">
        <div className="max-w-full overflow-x-hidden">
          {children}
        </div>
      </main>

      {/* Onboarding Dialog */}
      {needsOnboarding && (
        <Dialog open={true} onOpenChange={() => {}}>
          <DialogContent 
            className="sm:max-w-[500px] w-[95vw] p-6 [&>button]:hidden bg-white/95 backdrop-blur-md border-slate-200 shadow-2xl rounded-3xl" 
            onPointerDownOutside={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => e.preventDefault()}
            dir="rtl"
          >
            <DialogHeader className="space-y-2">
              <DialogTitle className="text-xl md:text-2xl font-bold text-right flex items-center gap-2 text-primary">
                <Sparkles className="w-5 h-5 md:w-6 md:h-6 text-primary animate-pulse" />
                השלמת פרטי מטפל
              </DialogTitle>
              <DialogDescription className="text-right text-sm text-slate-500">
                ברוך הבא ל-StepUp! על מנת להתחיל להשתמש במערכת, יש להשלים את פרטי הפרופיל המקצועיים שלך. פרטים אלו יופיעו בדוחות ובתוכניות הטיפול שתפיק.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleOnboardingSubmit} className="space-y-4 pt-4">
              <div className="space-y-4">
                {/* מקצוע */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <Briefcase className="w-4 h-4 text-slate-400" />
                    מקצוע
                    {therapist?.profession && <Lock className="w-3 h-3 text-slate-400" />}
                  </Label>
                  <Select
                    value={onboardingData.profession}
                    onValueChange={(val) => setOnboardingData({...onboardingData, profession: val})}
                    disabled={Boolean(therapist?.profession)}
                  >
                    <SelectTrigger className={`w-full h-11 text-right flex-row-reverse bg-slate-50 border-slate-200 ${therapist?.profession ? 'text-slate-500 cursor-not-allowed font-medium opacity-80' : ''}`}>
                      <SelectValue placeholder="בחר מקצוע" />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {professions.map((p) => (
                        <SelectItem key={p} value={p} className="text-right">{p}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* מספר זהות */}
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-id" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <CreditCard className="w-4 h-4 text-slate-400" />
                    מספר זהות
                    {therapist?.idNumber && <Lock className="w-3 h-3 text-slate-400" />}
                  </Label>
                  <Input
                    id="onboard-id"
                    placeholder="הזן מספר זהות"
                    value={onboardingData.idNumber}
                    onChange={(e) => setOnboardingData({...onboardingData, idNumber: e.target.value})}
                    className={`h-11 bg-slate-50 border-slate-200 pr-3 text-sm ${therapist?.idNumber ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                    disabled={Boolean(therapist?.idNumber)}
                    required
                  />
                </div>

                {/* תאריך לידה */}
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-birth" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <Calendar className="w-4 h-4 text-slate-400" />
                    תאריך לידה
                    {therapist?.birthDate && <Lock className="w-3 h-3 text-slate-400" />}
                  </Label>
                  <Input
                    id="onboard-birth"
                    type="date"
                    value={onboardingData.birthDate}
                    onChange={(e) => setOnboardingData({...onboardingData, birthDate: e.target.value})}
                    className={`h-11 bg-slate-50 border-slate-200 pr-3 text-sm ${therapist?.birthDate ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                    disabled={Boolean(therapist?.birthDate)}
                    required
                  />
                </div>

                {/* מספר רישיון */}
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-license" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <ShieldCheck className="w-4 h-4 text-slate-400" />
                    מספר רישיון
                    {therapist?.licenseNumber && <Lock className="w-3 h-3 text-slate-400" />}
                  </Label>
                  <Input
                    id="onboard-license"
                    placeholder="מספר רישיון משרד הבריאות"
                    value={onboardingData.licenseNumber}
                    onChange={(e) => setOnboardingData({...onboardingData, licenseNumber: e.target.value})}
                    className={`h-11 bg-slate-50 border-slate-200 pr-3 text-sm ${therapist?.licenseNumber ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                    disabled={Boolean(therapist?.licenseNumber)}
                    required
                  />
                </div>

                {/* מוסד לימודים */}
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-institution" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <GraduationCap className="w-4 h-4 text-slate-400" />
                    מוסד לימודים / קליניקה
                    {therapist?.institution && <Lock className="w-3 h-3 text-slate-400" />}
                  </Label>
                  <Input
                    id="onboard-institution"
                    placeholder="שם המוסד או הקליניקה"
                    value={onboardingData.institution}
                    onChange={(e) => setOnboardingData({...onboardingData, institution: e.target.value})}
                    className={`h-11 bg-slate-50 border-slate-200 pr-3 text-sm ${therapist?.institution ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                    disabled={Boolean(therapist?.institution)}
                    required
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <Button 
                  type="submit" 
                  className="flex-1 h-12 gap-2 text-base font-semibold shadow-lg shadow-primary/20 hover:shadow-xl hover:shadow-primary/30 transition-all"
                  disabled={onboardingLoading}
                >
                  {onboardingLoading ? (
                    <span className="flex items-center gap-2">
                      <span className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                      מעדכן...
                    </span>
                  ) : (
                    <>
                      <Save className="w-5 h-5" />
                      שמור והמשך ללוח הבקרה
                    </>
                  )}
                </Button>
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={handleLogout}
                  className="h-12 text-sm text-red-500 hover:bg-red-50 hover:text-red-600 border-slate-200"
                >
                  ביטול והתנתקות
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

export default DashboardLayout;