import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MoreHorizontal, type LucideIcon } from "lucide-react";

export interface MobileBottomNavItem {
  id: string;
  label: string;
  to: string;
  icon: LucideIcon;
  isActive: (pathname: string, hash: string) => boolean;
  onPrefetch?: () => void;
  onNavigate?: () => void;
}

interface MobileBottomNavProps {
  items: readonly MobileBottomNavItem[];
  onOpenMore: () => void;
  isMoreActive?: boolean;
  isMoreOpen?: boolean;
}

const EXACT_PROTECTED_PATHS = new Set([
  "/dashboard",
  "/settings/profile",
  "/messages",
  "/documents",
  "/helpers",
  "/calendar",
  "/organization",
  "/organizations",
  "/sharing",
  "/shared-with-me",
  "/private-shared-plans",
  "/admin",
]);

const PROTECTED_PATH_PREFIXES = [
  "/child/",
  "/organization/",
  "/shared-with-me/",
  "/private-ecological/",
  "/admin/",
];

export function isProtectedMobileRoute(pathname: string): boolean {
  return EXACT_PROTECTED_PATHS.has(pathname)
    || PROTECTED_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export default function MobileBottomNav({
  items,
  onOpenMore,
  isMoreActive = false,
  isMoreOpen = false,
}: MobileBottomNavProps) {
  const { pathname, hash } = useLocation();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) {
      setKeyboardOpen(false);
      return;
    }

    let baselineHeight = Math.max(window.innerHeight, viewport.height);
    const updateKeyboardState = () => {
      const threshold = Math.max(140, baselineHeight * 0.18);
      const isOpen = baselineHeight - viewport.height > threshold;
      if (!isOpen) {
        baselineHeight = Math.max(window.innerHeight, viewport.height);
      }
      setKeyboardOpen(isOpen);
    };

    viewport.addEventListener("resize", updateKeyboardState);
    window.addEventListener("resize", updateKeyboardState);
    window.addEventListener("orientationchange", updateKeyboardState);
    updateKeyboardState();

    return () => {
      viewport.removeEventListener("resize", updateKeyboardState);
      window.removeEventListener("resize", updateKeyboardState);
      window.removeEventListener("orientationchange", updateKeyboardState);
    };
  }, []);

  if (!isProtectedMobileRoute(pathname) || keyboardOpen) return null;

  return (
    <div
      data-testid="mobile-nav-dock"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 md:hidden print:hidden"
    >
      <nav
        aria-label="ניווט מהיר"
        data-testid="mobile-bottom-nav"
        className="mobile-bottom-nav pointer-events-auto mx-auto flex w-full max-w-md items-stretch rounded-[24px] border border-slate-200/80 bg-white/88 p-1.5 shadow-[0_10px_30px_-8px_rgba(15,41,66,0.16),0_2px_8px_-2px_rgba(15,41,66,0.06)] backdrop-blur-xl"
      >
        {items.map(({ id, label, to, icon: Icon, isActive, onPrefetch, onNavigate }) => {
          const active = isActive(pathname, hash);
          return (
            <Link
              key={id}
              to={to}
              aria-current={active ? "page" : undefined}
              data-testid={`mobile-nav-${id}`}
              onPointerEnter={onPrefetch}
              onTouchStart={onPrefetch}
              onFocus={onPrefetch}
              onClick={onNavigate}
              className={`flex min-h-[50px] min-w-[44px] flex-1 select-none flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1.5 text-[11px] leading-tight transition-all duration-200 ease-out active:scale-[0.96] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
                active
                  ? "bg-[#E6F4F1] font-semibold text-[#146C64] ring-1 ring-[#146C64]/12 shadow-[0_1px_2px_rgba(20,108,100,0.08)]"
                  : "bg-transparent font-medium text-slate-500 hover:bg-slate-100/60 hover:text-slate-700"
              }`}
            >
              <Icon
                className="h-5 w-5 shrink-0"
                strokeWidth={active ? 2.25 : 1.8}
                aria-hidden="true"
              />
              <span className="max-w-full truncate">{label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-label="עוד"
          aria-expanded={isMoreOpen}
          data-testid="mobile-nav-more"
          onClick={onOpenMore}
          className={`flex min-h-[50px] min-w-[44px] flex-1 select-none flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1.5 text-[11px] leading-tight transition-all duration-200 ease-out active:scale-[0.96] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
            isMoreActive || isMoreOpen
              ? "bg-[#E6F4F1] font-semibold text-[#146C64] ring-1 ring-[#146C64]/12 shadow-[0_1px_2px_rgba(20,108,100,0.08)]"
              : "bg-transparent font-medium text-slate-500 hover:bg-slate-100/60 hover:text-slate-700"
          }`}
        >
          <MoreHorizontal
            className="h-5 w-5 shrink-0"
            strokeWidth={isMoreActive || isMoreOpen ? 2.25 : 1.8}
            aria-hidden="true"
          />
          <span>עוד</span>
        </button>
      </nav>
    </div>
  );
}
