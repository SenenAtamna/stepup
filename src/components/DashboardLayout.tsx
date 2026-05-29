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
  Download
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess } from '@/utils/toast';
import ProfileSettingsDialog from './ProfileSettingsDialog';
import { Therapist } from '@/lib/models';

interface DashboardLayoutProps {
  children: React.ReactNode;
  therapist: Therapist | null;
  childCount: number;
  trialDaysLeft: number | null;
  onProfileUpdate: () => void;
}

const TRIAL_CHILD_LIMIT = 2;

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

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  const isLimitReached = childCount >= TRIAL_CHILD_LIMIT;

  const navItems = [
    { id: 'dashboard', label: 'מטופלים', icon: Users, path: '/dashboard' },
    { id: 'calendar', label: 'יומן פגישות', icon: Calendar, path: '/calendar' },
    { id: 'helpers', label: 'דפי עזר', icon: BookOpen, path: '/helpers' },
    { id: 'reports', label: 'דוחות וסיכומים', icon: FileText, action: () => showSuccess("דוחות וסיכומים יהיו זמינים בקרוב") },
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
              else if (item.action) item.action();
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
        {trialDaysLeft !== null && trialDaysLeft > 0 && (
          <div className="bg-amber-50 rounded-2xl p-4 border border-amber-100">
            <div className="flex items-center gap-2 text-amber-700 font-bold text-xs mb-1">
              <Sparkles className="w-3 h-3" />
              תקופת ניסיון
            </div>
            <p className="text-[10px] text-amber-600 mb-2">נותרו לך {trialDaysLeft} ימים לשימוש חופשי</p>
            <Progress value={(trialDaysLeft / 14) * 100} className="h-1 bg-amber-200" />
          </div>
        )}

        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
          <div className="flex justify-between items-center mb-2">
            <p className="text-xs text-slate-500">ניצול מכסה (ניסיון)</p>
            <p className="text-xs font-bold">{childCount}/{TRIAL_CHILD_LIMIT}</p>
          </div>
          <Progress value={(childCount / TRIAL_CHILD_LIMIT) * 100} className="h-1.5 mb-2" />
          {isLimitReached && (
            <p className="text-[10px] text-red-500 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" />
              הגעת למכסת הניסיון
            </p>
          )}
        </div>
        
        <div className="bg-slate-100 rounded-2xl p-3 text-center">
          <p className="text-[10px] text-slate-500">מנוי עתידי</p>
          <p className="font-bold text-slate-900 text-sm">70 ש״ח / חודש</p>
        </div>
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