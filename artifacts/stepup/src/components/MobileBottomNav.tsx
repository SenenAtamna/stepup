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
    <nav
      aria-label="ניווט מהיר"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 flex items-stretch border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-6px_24px_rgba(15,23,42,0.08)] backdrop-blur md:hidden print:hidden"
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
            className={`flex min-h-[56px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] font-medium leading-tight transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
              active
                ? "bg-primary/5 text-primary font-bold"
                : "text-slate-500 hover:bg-slate-50 hover:text-primary"
            }`}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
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
        className={`flex min-h-[56px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] font-medium leading-tight transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
          isMoreActive || isMoreOpen
            ? "bg-primary/5 text-primary font-bold"
            : "text-slate-500 hover:bg-slate-50 hover:text-primary"
        }`}
      >
        <MoreHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>עוד</span>
      </button>
    </nav>
  );
}
