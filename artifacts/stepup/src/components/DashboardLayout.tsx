"use client";

import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Users,
  Calendar,
  LogOut,
  Sparkles,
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
  Share2,
  Building2,
  Loader2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import { showSuccess, showError } from '@/utils/toast';
import { invokeApi } from '@/lib/apiClient';
import ProfileSettingsDialog from './ProfileSettingsDialog';
import { AdminWhatsAppHelp } from '@/components/AdminWhatsAppHelp';
import { ContactAdminDialog } from '@/components/ContactAdminDialog';
import { BrandMark } from '@/components/BrandMark';
import { SupportInboxDialog } from '@/components/SupportInboxDialog';
import { Therapist } from '@/lib/models';
import { isSubscriptionBlocked, SUBSCRIPTION_INACTIVE_MESSAGE } from '@/lib/subscription';
import { APP_PROFESSION_LABELS, getProfessionFormConfig } from '@/utils/profession-form-config';
import { GenerationNotifier } from '@/components/GenerationNotifier';
import { needsProfessionalProfileCompletion } from '@/lib/profile-completion';
import SubscriptionStatusCard from '@/components/SubscriptionStatusCard';
import SystemAlerts from '@/components/SystemAlerts';
import { useSupportMessages } from '@/hooks/use-support-messages';

interface DashboardLayoutProps {
  children: React.ReactNode;
  therapist: Therapist | null;
  onProfileUpdate: () => void;
}

const DashboardLayout = ({ 
  children, 
  therapist, 
  onProfileUpdate 
}: DashboardLayoutProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [sidebarOrganizations, setSidebarOrganizations] = useState<
    Array<{ id: string; name: string; organization_role?: string }>
  >([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState(therapist?.organizationId || "");
  const [organizationsLoading, setOrganizationsLoading] = useState(false);
  const support = useSupportMessages(Boolean(therapist && user));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const [onboardingData, setOnboardingData] = useState({
    profession: '',
    idNumber: '',
    birthDate: '',
    licenseNumber: '',
    institution: ''
  });
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const isOrganizationManager = therapist?.organizationRole === "manager";

  useEffect(() => {
    if (!therapist) {
      setSidebarOrganizations([]);
      return;
    }

    let active = true;
    setOrganizationsLoading(true);
    void invokeApi("organization-context", {}).then(({ data, error }) => {
      if (!active) return;
      if (!error && Array.isArray(data?.organizations)) {
        setSidebarOrganizations(
          data.organizations.filter(
            (organization: { id?: string; name?: string }) => organization.id && organization.name,
          ),
        );
        setActiveOrganizationId(data.active_organization_id || data.organization?.id || therapist.organizationId || "");
      } else if (error) {
        setSidebarOrganizations([]);
      }
      setOrganizationsLoading(false);
    });

    return () => {
      active = false;
    };
  }, [therapist?.id, therapist?.organizationId]);

  const enterSidebarOrganization = async (organization: {
    id: string;
    name: string;
  }) => {
    if (organization.id !== activeOrganizationId) {
      setOrganizationsLoading(true);
      const result = await invokeApi("organization-context", {
        action: "select",
        organization_id: organization.id,
      });
      setOrganizationsLoading(false);
      if (result.error || result.data?.error) {
        showError(result.data?.error || result.error?.message || "לא ניתן לבחור את הארגון");
        return;
      }
      setActiveOrganizationId(organization.id);
    }
    setIsMobileMenuOpen(false);
    window.location.href = "/stepup-school-clinic/";
  };

  const openOrganizations = async () => {
    const activeOrganization =
      sidebarOrganizations.find((organization) => organization.id === activeOrganizationId) ||
      sidebarOrganizations[0];

    if (activeOrganization) {
      await enterSidebarOrganization(activeOrganization);
      return;
    }

    navigate("/dashboard");
    setIsMobileMenuOpen(false);
    window.setTimeout(() => {
      document.getElementById("organization-connection")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 0);
  };

  useEffect(() => {
    if (therapist) {
      const config = getProfessionFormConfig(therapist.profession);
      const mappedProfession =
        config.professionKey === "generic"
          ? therapist.profession || ""
          : config.professionLabel;

      setOnboardingData({
        profession: mappedProfession,
        idNumber: therapist.idNumber || '',
        birthDate: therapist.birthDate || '',
        licenseNumber: therapist.licenseNumber || '',
        institution: therapist.institution || ''
      });
    }
  }, [therapist]);

  const needsOnboarding = needsProfessionalProfileCompletion(therapist);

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
      const { data, error } = await invokeApi("profile", {
        full_name: therapist?.name.trim() || "",
        profession: onboardingData.profession,
        id_number: onboardingData.idNumber.trim(),
        birth_date: onboardingData.birthDate,
        license_number: onboardingData.licenseNumber.trim(),
        institution: onboardingData.institution.trim(),
      });
      if (error || data?.error) {
        showError(data?.error || error?.message || "שגיאה בעדכון הפרופיל");
        return;
      }

      showSuccess("הפרופיל עודכן בהצלחה! ברוך הבא ל-StepUp.");
      await onProfileUpdate();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      showError("שגיאה בלתי צפויה: " + errorMessage);
    } finally {
      setOnboardingLoading(false);
    }
  };

  const professions = APP_PROFESSION_LABELS;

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
          <AdminWhatsAppHelp preset="renew" />
          <Button onClick={handleLogout} variant="outline" className="w-full">
            התנתקות
          </Button>
        </div>
      </div>
    );
  }

  const navItems = isOrganizationManager
    ? []
    : [
        { id: 'dashboard', label: 'מטופלים', icon: Users, path: '/dashboard', match: (path: string) => path === '/dashboard' || path.startsWith('/child/') },
        { id: 'calendar', label: 'יומן פגישות', icon: Calendar, path: '/calendar', match: (path: string) => path === '/calendar' },
        { id: 'helpers', label: 'דפי עזר', icon: BookOpen, path: '/helpers', match: (path: string) => path === '/helpers' },
        { id: 'shared-with-me', label: 'שיתפו איתי', icon: Share2, path: '/shared-with-me', match: (path: string) => path.startsWith('/shared-with-me') },
      ];

  const SidebarContent = () => (
    <div className="flex flex-col h-full py-3 md:py-4 px-3 md:px-4 overflow-x-hidden">
      <div className="flex items-center gap-2 text-primary font-bold text-xl mb-4 md:mb-5 cursor-pointer" onClick={() => { navigate('/dashboard'); setIsMobileMenuOpen(false); }}>
        <BrandMark className="h-8 w-8 md:h-9 md:w-9" />
        <span>StepUp</span>
      </div>

      <nav className="space-y-0.5 flex-1">
        {navItems.map((item) => (
          <Button
            key={item.id}
            variant="ghost"
            className={`w-full justify-start gap-2 transition-all h-10 text-sm ${
              item.match(location.pathname)
              ? "bg-primary/5 text-primary font-bold"
              : "text-slate-600 hover:text-primary hover:bg-primary/5"
            }`}
            onClick={() => {
              if (item.path) navigate(item.path);
              setIsMobileMenuOpen(false);
            }}
          >
            <item.icon className="w-4 h-4" />
            {item.label}
          </Button>
        ))}
        <Button
          type="button"
          variant="ghost"
          className="w-full justify-start gap-2 transition-all h-10 text-sm text-primary hover:bg-primary/5"
          onClick={openOrganizations}
          data-testid="button-sidebar-organizations"
        >
          <Building2 className="w-4 h-4" />
          ארגונים
        </Button>
        {therapist?.isAdmin && (
          <Button
            variant="ghost"
            className={`w-full justify-start gap-2 transition-all h-10 text-sm text-amber-600 hover:text-amber-700 hover:bg-amber-50`}
            onClick={() => {
              navigate('/admin');
              setIsMobileMenuOpen(false);
            }}
          >
            <Shield className="w-4 h-4" />
            פאנל ניהול
          </Button>
        )}
        {therapist && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center gap-2 px-2 text-xs font-bold text-slate-500">
              <Building2 className="h-4 w-4 text-primary" />
              הארגונים שלי
            </div>
            {organizationsLoading && sidebarOrganizations.length === 0 ? (
              <div className="flex items-center gap-2 px-2 py-2 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                טוען ארגונים...
              </div>
            ) : sidebarOrganizations.length > 0 ? (
              <div className="space-y-1">
                {sidebarOrganizations.map((organization) => (
                  <Button
                    key={organization.id}
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-9 w-full justify-start gap-2 px-2 py-2 text-right text-xs text-slate-600 hover:bg-primary/5 hover:text-primary"
                    disabled={organizationsLoading}
                    onClick={() => void enterSidebarOrganization(organization)}
                    title={`כניסה ל${organization.name}`}
                  >
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{organization.name}</span>
                    {organization.id === activeOrganizationId ? (
                      <span className="shrink-0 text-[10px] font-semibold text-emerald-600">פעיל</span>
                    ) : null}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="px-2 py-2 text-xs leading-5 text-slate-400">
                אין עדיין ארגונים מחוברים
              </p>
            )}
          </div>
        )}
        <div className="mt-3 border-t border-slate-100 pt-2 space-y-0.5">
          <ProfileSettingsDialog therapist={therapist} onSuccess={onProfileUpdate} />
          <ContactAdminDialog variant="sidebar" />
          <SupportInboxDialog support={support} />
          <AdminWhatsAppHelp variant="sidebar" preset="support" />
        </div>

        {deferredPrompt && (
          <Button
            variant="outline"
            className="w-full justify-start gap-2 text-primary border-primary/20 bg-primary/5 h-10 mt-2 text-sm"
            onClick={handleInstall}
          >
            <Download className="w-4 h-4" />
            התקן אפליקציה
          </Button>
        )}
      </nav>

      <div className="pt-3 space-y-2">
        <Button variant="ghost" onClick={handleLogout} className="w-full justify-start gap-2 text-red-500 hover:bg-red-50 h-10 text-sm">
          <LogOut className="w-4 h-4" />
          התנתקות
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col xl:flex-row font-sans overflow-x-hidden max-w-full" dir="rtl">
      {/* Compact header for phones and tablets */}
      <header className="xl:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between sticky top-0 z-40 w-full max-w-full safe-top">
        <div className="flex items-center gap-2 text-primary font-bold text-lg cursor-pointer" onClick={() => navigate('/dashboard')}>
          <BrandMark className="h-7 w-7" />
          <span>StepUp</span>
        </div>
        <div className="flex items-center gap-1">
          <GenerationNotifier compact />
          <SystemAlerts compact supportUnreadReplyCount={support.unreadReplyCount} />
        <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="תפריט">
              <Menu className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="p-0 w-64 max-w-[85vw]">
            <SidebarContent />
          </SheetContent>
        </Sheet>
        </div>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden xl:flex w-64 bg-white border-l border-slate-200 sticky top-0 h-screen overflow-y-auto shrink-0">
        <SidebarContent />
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 max-w-full overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 xl:p-6">
        <div className="hidden xl:flex items-center justify-start gap-1 mb-2" dir="rtl">
          <GenerationNotifier compact />
          <SystemAlerts compact supportUnreadReplyCount={support.unreadReplyCount} />
        </div>
        <div className="max-w-full overflow-x-hidden space-y-4 md:space-y-5">
          {therapist && !isOrganizationManager && <SubscriptionStatusCard therapist={therapist} />}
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

              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <Button 
                  type="submit" 
                  className="flex-1 h-12 gap-2 text-base font-semibold shadow-lg shadow-primary/20 hover:shadow-xl hover:shadow-primary/30 transition-all sm:order-2 order-1"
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
                  className="flex-1 sm:flex-none h-12 text-sm text-red-500 hover:bg-red-50 hover:text-red-600 border-slate-200 sm:order-1 order-2"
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