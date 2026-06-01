"use client";

import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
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
  CreditCard,
  ShieldCheck,
  ChevronLeft
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import ProfileSettingsDialog from './ProfileSettingsDialog';
import { Therapist, SubscriptionTier } from '@/lib/models';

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
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isUpgrading, setIsUpgrading] = useState(false);

  useEffect(() => {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    });
  }, []);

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

  const handleUpgrade = async (tier: SubscriptionTier) => {
    if (!therapist) return;
    setIsUpgrading(true);
    
    const { error } = await supabase
      .from('profiles')
      .update({ subscription_status: tier })
      .eq('id', therapist.id);

    if (error) {
      showError("שגיאה בשדרוג המנוי");
    } else {
      showSuccess(`המנוי שודרג לחבילת ${tier === 'small' ? 'Small' : 'Pro'}!`);
      onProfileUpdate();
    }
    setIsUpgrading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  const limit = therapist?.getLimit() || 1;
  const isLimitReached = childCount >= limit;

  const navItems = [
    { id: 'dashboard', label: 'מטופלים', icon: Users, path: '/dashboard' },
    { id: 'calendar', label: 'יומן פגישות', icon: Calendar, path: '/calendar' },
    { id: 'helpers', label: 'דפי עזר', icon: BookOpen, path: '/helpers' },
  ];

  const SidebarContent = () => (
    <div className="flex flex-col h-full py-6 px-4 md:px-6 overflow-x-hidden">
      <div className="flex items-center gap-2 text-primary font-bold text-2xl mb-8 cursor-pointer" onClick={() => { navigate('/dashboard'); setIsMobileMenuOpen(false); }}>
        <div className="bg-primary p-1.5 rounded-lg">
          <HeartPulse className="w-5 h-5 text-white" />
        </div>
        <span>StepUp</span>
      </div>

      <nav className="space-y-2 flex-1">
        {navItems.map((item) => (
          <Button 
            key={item.id}
            variant="ghost" 
            className={`w-full justify-start gap-3 transition-all h-11 ${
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
        <ProfileSettingsDialog therapist={therapist} onSuccess={onProfileUpdate} />
        
        {deferredPrompt && (
          <Button 
            variant="outline" 
            className="w-full justify-start gap-3 text-primary border-primary/20 bg-primary/5 h-11 mt-4"
            onClick={handleInstall}
          >
            <Download className="w-5 h-5" />
            התקן אפליקציה
          </Button>
        )}
      </nav>

      <div className="pt-6 space-y-4">
        <div className={`rounded-2xl p-4 border ${therapist?.isPaid() ? 'bg-green-50 border-green-100' : 'bg-slate-50 border-slate-100'}`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              {therapist?.isPaid() ? <ShieldCheck className="w-3 h-3 text-green-600" /> : <Sparkles className="w-3 h-3 text-slate-400" />}
              <p className="text-[10px] font-bold text-slate-700">חבילת {therapist?.getTierName()}</p>
            </div>
            <p className="text-[10px] font-bold">{childCount}/{limit}</p>
          </div>
          <Progress value={(childCount / limit) * 100} className={`h-1.5 mb-2 ${therapist?.isPaid() ? 'bg-green-200' : 'bg-slate-200'}`} />
          {isLimitReached && !therapist?.isPaid() && (
            <p className="text-[9px] text-red-500 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" />
              הגעת למכסת המטופלים
            </p>
          )}
        </div>

        {therapist?.subscriptionStatus === 'free' && (
          <div className="space-y-2">
            <div className="text-[9px] text-center text-primary font-bold bg-primary/5 py-1 rounded-lg">🎁 חודשיים מתנה בשנתי</div>
            <Button 
              onClick={() => handleUpgrade('small')} 
              disabled={isUpgrading}
              variant="outline"
              className="w-full h-10 text-xs border-primary/20 text-primary hover:bg-primary/5 rounded-xl gap-2"
            >
              שדרג ל-Small (₪59)
            </Button>
            <Button 
              onClick={() => handleUpgrade('pro')} 
              disabled={isUpgrading}
              className="w-full h-10 text-xs bg-primary text-white rounded-xl shadow-lg shadow-primary/10 gap-2"
            >
              שדרג ל-Pro (₪99)
            </Button>
          </div>
        )}

        {therapist?.subscriptionStatus === 'small' && (
          <Button 
            onClick={() => handleUpgrade('pro')} 
            disabled={isUpgrading}
            className="w-full h-10 text-xs bg-primary text-white rounded-xl shadow-lg shadow-primary/10 gap-2"
          >
            שדרג ל-Pro (₪99)
          </Button>
        )}

        <Button variant="ghost" onClick={handleLogout} className="w-full justify-start gap-3 text-red-500 hover:bg-red-50 h-11">
          <LogOut className="w-5 h-5" />
          התנתקות
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans overflow-x-hidden max-w-full" dir="rtl">
      {/* Mobile Header */}
      <header className="md:hidden bg-white border-b border-slate-200 p-4 flex items-center justify-between sticky top-0 z-40 w-full max-w-full">
        <div className="flex items-center gap-2 text-primary font-bold text-xl" onClick={() => navigate('/dashboard')}>
          <div className="bg-primary p-1 rounded-lg">
            <HeartPulse className="w-4 h-4 text-white" />
          </div>
          <span>StepUp</span>
        </div>
        <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon">
              <Menu className="w-6 h-6" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="p-0 w-72 max-w-[80vw]">
            <SidebarContent />
          </SheetContent>
        </Sheet>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 bg-white border-l border-slate-200 sticky top-0 h-screen overflow-y-auto shrink-0">
        <SidebarContent />
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-8 overflow-y-auto min-w-0 max-w-full">
        <div className="max-w-full overflow-x-hidden">
          {children}
        </div>
      </main>
    </div>
  );
};

export default DashboardLayout;