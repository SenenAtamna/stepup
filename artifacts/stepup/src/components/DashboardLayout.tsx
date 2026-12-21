"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from "@tanstack/react-query";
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
  Home,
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
  FileText,
  Bell,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import { showSuccess, showError } from '@/utils/toast';
import { invokeApi } from '@/lib/apiClient';
import ProfileSettingsDialog from './ProfileSettingsDialog';
import { AdminWhatsAppHelp } from '@/components/AdminWhatsAppHelp';
import { ContactAdminDialog } from '@/components/ContactAdminDialog';
import { BrandMark, StepUpWordmark } from '@/components/BrandMark';
import { SupportInboxDialog } from '@/components/SupportInboxDialog';
import { Therapist } from '@/lib/models';
import { isSubscriptionBlocked, SUBSCRIPTION_INACTIVE_MESSAGE } from '@/lib/subscription';
import { SELF_SIGNUP_PROFESSION_LABELS, getProfessionFormConfig } from '@/utils/profession-form-config';
import { GenerationNotifier } from '@/components/GenerationNotifier';
import { needsProfessionalProfileCompletion } from '@/lib/profile-completion';
import SystemAlerts from '@/components/SystemAlerts';
import { useSupportMessages } from '@/hooks/use-support-messages';
import { useChildren } from '@/hooks/use-children';
import { SystemMessageBell } from '@/components/SystemMessageBell';
import MobileBottomNav, { type MobileBottomNavItem } from '@/components/MobileBottomNav';
import PwaInstallMenuItem from '@/components/PwaInstallMenuItem';
import { prefetchCalendarData } from "@/lib/calendar-prefetch";
import { clearUnusableCalendarPrefetches } from "@/lib/calendar-query-cache";
import { getPwaEnvironment } from "@/lib/pwa-install";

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
  const isOrganizationRoute = location.pathname.startsWith("/organization");
  const pwaEnvironment = getPwaEnvironment();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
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

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const [onboardingData, setOnboardingData] = useState({
    profession: '',
    idNumber: '',
    birthDate: '',
    licenseNumber: '',
    institution: ''
  });
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  // A platform admin can also work as a therapist. Keep the therapist
  // navigation and private-patient workspace available even when the admin
  // has an organization-manager role as well.
  const isManagerRole =
    therapist?.organizationRole === "manager" && !therapist?.isAdmin;
  // Managers who also keep private patients retain the private navigation;
  // manager-only accounts keep the organization-only sidebar.
  const {
    data: privateChildren = [],
    isFetched: privateChildrenFetched,
  } = useChildren(isManagerRole && !isOrganizationRoute);
  const isOrganizationManager =
    isManagerRole && privateChildrenFetched && privateChildren.length === 0;
  const prefetchCalendar = useCallback(() => {
    if (!user?.id || isOrganizationManager || isOrganizationRoute) return;
    void import("@/pages/Calendar");
    void prefetchCalendarData(queryClient, user.id, therapist?.organizationId)
      .catch(() => undefined);
  }, [
    isOrganizationManager,
    isOrganizationRoute,
    queryClient,
    therapist?.organizationId,
    user?.id,
  ]);
  const clearCalendarPrefetchErrors = useCallback(() => {
    if (!user?.id) return;
    clearUnusableCalendarPrefetches(queryClient, user.id);
  }, [queryClient, user?.id]);

  useEffect(() => {
    if (!user?.id || isOrganizationManager || isOrganizationRoute) return;
    let idleCallbackId: number | undefined;
    const timer = window.setTimeout(() => {
      if ("requestIdleCallback" in window) {
        idleCallbackId = window.requestIdleCallback(prefetchCalendar, { timeout: 1500 });
      } else {
        prefetchCalendar();
      }
    }, 900);
    return () => {
      window.clearTimeout(timer);
      if (idleCallbackId !== undefined && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleCallbackId);
      }
    };
  }, [isOrganizationManager, isOrganizationRoute, prefetchCalendar, user?.id]);

  const openOrganizations = () => {
    setIsMobileMenuOpen(false);
    navigate("/organization");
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
    if (!onboardingData.profession) {
      showError("יש לבחור מקצוע כדי להמשיך");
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

  const professions = SELF_SIGNUP_PROFESSION_LABELS;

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
    ? [
        { id: 'sharing', label: 'שיתופים', icon: Share2, path: '/sharing', match: (path: string) => path.startsWith('/sharing') || path.startsWith('/private-shared-plans') },
        { id: 'messages', label: 'הודעות מערכת', icon: Bell, path: '/messages', match: (path: string) => path === '/messages' },
      ]
    : [
        { id: 'dashboard', label: 'מטופלים', icon: Users, path: '/dashboard', match: (path: string) => path === '/dashboard' || path.startsWith('/child/') },
        { id: 'documents', label: 'מסמכים', icon: FileText, path: '/documents', match: (path: string) => path === '/documents' },
        { id: 'calendar', label: 'יומן פגישות', icon: Calendar, path: '/calendar', match: (path: string) => path === '/calendar' },
        { id: 'helpers', label: 'דפי עזר', icon: BookOpen, path: '/helpers', match: (path: string) => path === '/helpers' },
        { id: 'sharing', label: 'שיתופים', icon: Share2, path: '/sharing', match: (path: string) => path.startsWith('/sharing') || path.startsWith('/shared-with-me') || path.startsWith('/private-shared-plans') },
        { id: 'messages', label: 'הודעות מערכת', icon: Bell, path: '/messages', match: (path: string) => path === '/messages' },
      ];
  const sidebarNavItems = navItems.filter(
    (item, index, items) => items.findIndex((candidate) => candidate.path === item.path) === index,
  );
  const mobileNavItems: MobileBottomNavItem[] = isOrganizationManager
    ? [
        {
          id: "home",
          label: "בית",
          icon: Home,
          to: "/dashboard",
          isActive: (pathname) => pathname === "/dashboard",
        },
        {
          id: "organization",
          label: "ארגון",
          icon: Building2,
          to: "/organization",
          isActive: (pathname) => pathname === "/organization" || pathname.startsWith("/organization/"),
        },
        {
          id: "sharing",
          label: "שיתופים",
          icon: Share2,
          to: "/sharing",
          isActive: (pathname) =>
            pathname.startsWith("/sharing")
            || pathname.startsWith("/shared-with-me")
            || pathname.startsWith("/private-shared-plans"),
        },
        {
          id: "messages",
          label: "הודעות",
          icon: Bell,
          to: "/messages",
          isActive: (pathname) => pathname === "/messages",
        },
      ]
    : [
        {
          id: "home",
          label: "בית",
          icon: Home,
          to: "/dashboard",
          isActive: (pathname, hash) => pathname === "/dashboard" && hash !== "#patient-list",
        },
        {
          id: "patients",
          label: "מטופלים",
          icon: Users,
          to: "/dashboard#patient-list",
          isActive: (pathname, hash) =>
            pathname.startsWith("/child/")
            || (pathname === "/dashboard" && hash === "#patient-list"),
        },
        {
          id: "calendar",
          label: "יומן",
          icon: Calendar,
          to: "/calendar",
          isActive: (pathname) => pathname === "/calendar",
          onPrefetch: prefetchCalendar,
          onNavigate: clearCalendarPrefetchErrors,
        },
        {
          id: "tools",
          label: "כלים",
          icon: Sparkles,
          to: "/helpers",
          isActive: (pathname) => pathname === "/helpers",
        },
      ];
  const isMoreActive = !mobileNavItems.some((item) => item.isActive(location.pathname, location.hash));

  const SidebarContent = () => (
    <div className="flex flex-col h-full py-3 md:py-4 px-3 md:px-4 overflow-x-hidden">
      <div className="flex items-center gap-2 text-primary font-bold text-xl mb-4 md:mb-5 cursor-pointer" onClick={() => { navigate('/dashboard'); setIsMobileMenuOpen(false); }}>
        <BrandMark className="h-8 w-8 md:h-9 md:w-9" />
        <StepUpWordmark className="text-xl" />
      </div>

      <nav className="space-y-0.5 flex-1">
        {sidebarNavItems.map((item, index) => (
          <Button
            key={item.id}
            data-testid={`sidebar-nav-${item.id}`}
            onPointerEnter={item.id === "calendar" ? prefetchCalendar : undefined}
            onTouchStart={item.id === "calendar" ? prefetchCalendar : undefined}
            variant="ghost"
            className={`w-full min-w-0 justify-start gap-2 whitespace-nowrap transition-all h-10 text-sm ${
              item.match(location.pathname)
                ? "bg-primary/5 text-primary font-bold"
                : `text-slate-600 ${!isOrganizationManager && index < 4 ? "font-bold" : "font-medium"} hover:text-primary hover:bg-primary/5`
            }`}
            onClick={() => {
              if (item.id === "calendar") clearCalendarPrefetchErrors();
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
        <div className="mt-3 border-t border-slate-100 pt-2 space-y-0.5" data-testid="sidebar-help-actions">
          <ProfileSettingsDialog therapist={therapist} onSuccess={onProfileUpdate} />
          <ContactAdminDialog variant="sidebar" />
          <SupportInboxDialog support={support} />
          {!isOrganizationManager && !isOrganizationRoute && (
            <PwaInstallMenuItem onSelect={() => setIsMobileMenuOpen(false)} />
          )}
          <AdminWhatsAppHelp variant="sidebar" preset="support" />
        </div>

        {deferredPrompt && !pwaEnvironment.isMobileOrTablet && (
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
      <div className="min-h-[100dvh] bg-slate-50 flex flex-col xl:flex-row font-sans overflow-x-hidden max-w-full" dir="rtl">
      {/* Compact header for phones and tablets */}
      <header className="xl:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between sticky top-0 z-40 w-full max-w-full safe-top">
        <div className="flex items-center gap-2 text-primary font-bold text-lg cursor-pointer" onClick={() => navigate('/dashboard')}>
          <BrandMark className="h-7 w-7" />
          <StepUpWordmark className="text-lg" />
        </div>
        <div className="flex items-center gap-1">
          <GenerationNotifier compact />
          <SystemMessageBell compact />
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
      <main className="min-w-0 max-w-full flex-1 p-3 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:p-4 sm:pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:pb-4 xl:p-6 print:pb-0">
        <div className="hidden xl:flex items-center justify-start gap-1 mb-2" dir="rtl">
          <GenerationNotifier compact />
          <SystemMessageBell compact />
          <SystemAlerts compact supportUnreadReplyCount={support.unreadReplyCount} />
        </div>
        <div className="max-w-full overflow-x-hidden space-y-3 md:space-y-5">
          {children}
        </div>
      </main>
      <MobileBottomNav
        items={mobileNavItems}
        onOpenMore={() => setIsMobileMenuOpen(true)}
        isMoreActive={isMoreActive}
        isMoreOpen={isMobileMenuOpen}
      />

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
                כדי להתחיל להשתמש ב-StepUp צריך לבחור מקצוע בלבד. פרטים נוספים הם רשות ואפשר להוסיף אותם בהמשך.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleOnboardingSubmit} className="space-y-4 pt-4">
              <div className="space-y-4">
                {/* מקצוע */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                    <Briefcase className="w-4 h-4 text-slate-400" />
                    מקצוע <span className="font-normal text-red-600">(חובה)</span>
                    {therapist?.profession && <Lock className="w-3 h-3 text-slate-400" />}
                  </Label>
                  <Select
                    value={onboardingData.profession}
                    onValueChange={(val) => setOnboardingData({...onboardingData, profession: val})}
                    disabled={Boolean(therapist?.profession)}
                  >
                    <SelectTrigger
                      aria-required="true"
                      className={`w-full h-11 text-right flex-row-reverse bg-slate-50 border-slate-200 ${therapist?.profession ? 'text-slate-500 cursor-not-allowed font-medium opacity-80' : ''}`}
                    >
                      <SelectValue placeholder="בחר מקצוע" />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {professions.map((p) => (
                        <SelectItem key={p} value={p} className="text-right">{p}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <details
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                  data-testid="onboarding-optional-details"
                >
                  <summary className="cursor-pointer text-sm font-semibold text-slate-700 marker:text-primary">
                    פרטים נוספים <span className="font-normal text-slate-500">(רשות, אפשר גם בהמשך)</span>
                  </summary>
                  <div className="mt-4 grid grid-cols-1 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="onboard-id" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                        <CreditCard className="w-4 h-4 text-slate-400" />
                        מספר זהות <span className="font-normal text-slate-500">(אופציונלי)</span>
                        {therapist?.idNumber && <Lock className="w-3 h-3 text-slate-400" />}
                      </Label>
                      <Input
                        id="onboard-id"
                        placeholder="הזן מספר זהות"
                        value={onboardingData.idNumber}
                        onChange={(e) => setOnboardingData({...onboardingData, idNumber: e.target.value})}
                        className={`h-11 bg-white border-slate-200 pr-3 text-sm ${therapist?.idNumber ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                        disabled={Boolean(therapist?.idNumber)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="onboard-birth" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                        <Calendar className="w-4 h-4 text-slate-400" />
                        תאריך לידה <span className="font-normal text-slate-500">(אופציונלי)</span>
                        {therapist?.birthDate && <Lock className="w-3 h-3 text-slate-400" />}
                      </Label>
                      <Input
                        id="onboard-birth"
                        type="date"
                        value={onboardingData.birthDate}
                        onChange={(e) => setOnboardingData({...onboardingData, birthDate: e.target.value})}
                        className={`h-11 bg-white border-slate-200 pr-3 text-sm ${therapist?.birthDate ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                        disabled={Boolean(therapist?.birthDate)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="onboard-license" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                        <ShieldCheck className="w-4 h-4 text-slate-400" />
                        מספר רישיון <span className="font-normal text-slate-500">(אופציונלי)</span>
                        {therapist?.licenseNumber && <Lock className="w-3 h-3 text-slate-400" />}
                      </Label>
                      <Input
                        id="onboard-license"
                        placeholder="מספר רישיון משרד הבריאות"
                        value={onboardingData.licenseNumber}
                        onChange={(e) => setOnboardingData({...onboardingData, licenseNumber: e.target.value})}
                        className={`h-11 bg-white border-slate-200 pr-3 text-sm ${therapist?.licenseNumber ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                        disabled={Boolean(therapist?.licenseNumber)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="onboard-institution" className="flex items-center gap-1 text-sm font-semibold text-slate-700">
                        <GraduationCap className="w-4 h-4 text-slate-400" />
                        מוסד לימודים / קליניקה <span className="font-normal text-slate-500">(אופציונלי)</span>
                        {therapist?.institution && <Lock className="w-3 h-3 text-slate-400" />}
                      </Label>
                      <Input
                        id="onboard-institution"
                        placeholder="שם המוסד או הקליניקה"
                        value={onboardingData.institution}
                        onChange={(e) => setOnboardingData({...onboardingData, institution: e.target.value})}
                        className={`h-11 bg-white border-slate-200 pr-3 text-sm ${therapist?.institution ? 'text-slate-500 cursor-not-allowed opacity-80' : ''}`}
                        disabled={Boolean(therapist?.institution)}
                      />
                    </div>
                  </div>
                </details>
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