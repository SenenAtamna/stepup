import React, { Suspense, useState } from "react";
import { useNavigate, useLocation, Outlet } from "react-router-dom";
import { ContentLoader } from "@/components/PageLoader";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  LayoutDashboard,
  Users,
  Building2,
  CircleDollarSign,
  MessageSquare,
  ClipboardList,
  Bell,
  Settings,
  LogOut,
  Menu,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { BrandMark, StepUpWordmark } from "@/components/BrandMark";
import { supabase } from "@/lib/supabase";
import { useJoinRequests } from "@/hooks/use-join-requests";
import { useSystemAlerts } from "@/hooks/use-system-alerts";
import MobileBottomNav, { type MobileBottomNavItem } from "@/components/MobileBottomNav";

interface AdminLayoutProps {
  children?: React.ReactNode;
}

const AdminLayout = ({ children }: AdminLayoutProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { pending } = useJoinRequests();
  const { alerts } = useSystemAlerts({ refreshIntervalMs: 60_000 });
  const queueCount = pending.length + alerts.filter((alert) => !alert.is_read).length;

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/auth");
  };

  const navGroups = [
    {
      id: "core",
      items: [
        { id: "overview", label: "סקירה כללית", icon: LayoutDashboard, path: "/admin" },
        { id: "users", label: "משתמשים", icon: Users, path: "/admin/users" },
        { id: "organizations", label: "מוסדות", icon: Building2, path: "/admin/organizations" },
        { id: "pricing-licenses", label: "תמחור ורישיונות", icon: CircleDollarSign, path: "/admin/pricing-licenses" },
        { id: "settings", label: "הגדרות", icon: Settings, path: "/admin/settings" },
        { id: "legacy-trial-cleanup", label: "ניקוי חשבונות ניסיון", icon: ShieldCheck, path: "/admin/legacy-trial-cleanup" },
      ],
    },
    {
      id: "ops",
      label: "מעקב",
      items: [
        { id: "messages", label: "הודעות", icon: MessageSquare, path: "/admin/messages" },
        { id: "audit", label: "יומן פעולות", icon: ClipboardList, path: "/admin/audit" },
        { id: "alerts", label: "התראות", icon: Bell, path: "/admin/alerts" },
      ],
    },
  ];
  const mobileNavItems: MobileBottomNavItem[] = [
    {
      id: "overview",
      label: "סקירה",
      icon: LayoutDashboard,
      to: "/admin",
      isActive: (pathname) => pathname === "/admin",
    },
    {
      id: "users",
      label: "משתמשים",
      icon: Users,
      to: "/admin/users",
      isActive: (pathname) => pathname === "/admin/users" || pathname.startsWith("/admin/therapist/"),
    },
    {
      id: "organizations",
      label: "מוסדות",
      icon: Building2,
      to: "/admin/organizations",
      isActive: (pathname) => pathname === "/admin/organizations",
    },
    {
      id: "alerts",
      label: "התראות",
      icon: Bell,
      to: "/admin/alerts",
      isActive: (pathname) => pathname === "/admin/alerts",
    },
  ];
  const isMoreActive = !mobileNavItems.some((item) => item.isActive(location.pathname, location.hash));

  const SidebarContent = () => (
    <div className="flex flex-col h-full py-4 md:py-6 px-4 md:px-6 overflow-x-hidden">
      <div
        className="flex items-center gap-2 text-primary font-bold text-xl md:text-2xl mb-6 md:mb-8 cursor-pointer"
        onClick={() => {
          navigate("/admin");
          setIsMobileMenuOpen(false);
        }}
      >
        <BrandMark className="h-8 w-8 md:h-9 md:w-9" />
        <StepUpWordmark className="text-xl" />
        <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-md font-bold mr-1">
          מנהל מערכת
        </span>
      </div>

      <nav className="space-y-5 flex-1">
        {navGroups.map((group) => (
          <div key={group.id} className="space-y-1">
            {group.label ? (
              <p className="px-3 pb-1 text-[10px] font-bold tracking-wide text-slate-400">
                {group.label}
              </p>
            ) : null}
            {group.items.map((item) => (
              <Button
                key={item.id}
                variant="ghost"
                className={`w-full justify-start gap-3 transition-all h-11 text-sm ${
                  location.pathname === item.path
                    ? "bg-primary/10 text-primary font-bold"
                    : "text-slate-600 hover:text-primary hover:bg-primary/5"
                }`}
                onClick={() => {
                  navigate(item.path);
                  setIsMobileMenuOpen(false);
                }}
              >
                <item.icon className="w-5 h-5" />
                {item.label}
                {item.id === "overview" && pending.length > 0 ? (
                  <span className="ms-auto min-w-[1.25rem] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {pending.length}
                  </span>
                ) : null}
                {item.id === "alerts" && queueCount > 0 ? (
                  <span className="ms-auto min-w-[1.25rem] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {queueCount}
                  </span>
                ) : null}
              </Button>
            ))}
          </div>
        ))}
      </nav>

      <div className="pt-4 space-y-2">
        <Button
          variant="ghost"
          onClick={() => {
            navigate("/dashboard");
            setIsMobileMenuOpen(false);
          }}
          className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5 h-11 text-sm"
        >
          <Shield className="w-5 h-5" />
          חזרה למערכת
        </Button>
        <Button
          variant="ghost"
          onClick={handleLogout}
          className="w-full justify-start gap-3 text-red-500 hover:bg-red-50 h-11 text-sm"
        >
          <LogOut className="w-5 h-5" />
          התנתקות
        </Button>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen bg-slate-50 flex flex-col xl:flex-row font-sans overflow-x-hidden max-w-full"
      dir="rtl"
    >
      <header className="xl:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between sticky top-0 z-40 w-full max-w-full safe-top">
        <div className="flex items-center gap-2 text-primary font-bold text-lg">
          <BrandMark className="h-7 w-7" />
          <StepUpWordmark className="text-lg" />
          <span className="text-[9px] bg-amber-100 text-amber-700 px-1 py-0.5 rounded font-bold">
            מנהל
          </span>
        </div>
        <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="תפריט מנהל">
              <Menu className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="p-0 w-72 max-w-[85vw]">
            <SidebarContent />
          </SheetContent>
        </Sheet>
      </header>

      <aside className="hidden xl:flex w-72 bg-white border-l border-slate-200 sticky top-0 h-screen overflow-y-auto shrink-0">
        <SidebarContent />
      </aside>

      <main className="flex-1 min-w-0 max-w-full overflow-y-auto p-3 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:p-4 sm:pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:pb-4 xl:p-8 print:pb-0">
        <div className="max-w-full overflow-x-hidden">
          <RouteErrorBoundary>
            <Suspense fallback={<ContentLoader />}>
              {children ?? <Outlet />}
            </Suspense>
          </RouteErrorBoundary>
        </div>
      </main>
      <MobileBottomNav
        items={mobileNavItems}
        onOpenMore={() => setIsMobileMenuOpen(true)}
        isMoreActive={isMoreActive}
        isMoreOpen={isMobileMenuOpen}
      />
    </div>
  );
};

export default AdminLayout;
