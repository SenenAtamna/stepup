import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, Lock } from "lucide-react";

type Props = {
  hasOrganization: boolean;
  userName?: string;
};

export default function PrivateWorkspaceHeader({ hasOrganization, userName }: Props) {
  const navigate = useNavigate();
  return (
    <section
      className="rounded-2xl border border-[#14324a]/10 bg-[#14324a] px-3 py-2 text-[#f4efe6] shadow-sm sm:px-4"
      data-testid="private-workspace-header"
      aria-labelledby="private-workspace-title"
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#5fb4a8] px-2 py-1 text-[10px] font-bold text-[#14324a] sm:text-xs" data-testid="text-workspace-context">
              <Lock className="h-3 w-3" aria-hidden="true" />
              מרחב פרטי
            </span>
            <h1 id="private-workspace-title" className="truncate text-sm font-bold sm:text-lg">
              לוח העבודה הפרטי
            </h1>
          </div>
          <p className="mt-0.5 truncate text-[11px] leading-4 text-white/80 sm:text-xs" data-testid="text-private-welcome">
            {userName ? `ברוכים הבאים, ${userName}` : "ברוכים הבאים"}
          </p>
        </div>
        {hasOrganization ? (
          <button
            type="button"
            onClick={() => navigate("/organization")}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/25 px-2.5 text-[11px] font-semibold text-white/90 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a65a] sm:px-3 sm:text-xs"
            data-testid="button-switch-to-organizations"
          >
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">למרחב הארגונים</span>
            <span className="sm:hidden">ארגונים</span>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </section>
  );
}
