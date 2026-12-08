import React, { type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

type ChildProfileHeaderProps = {
  name: string;
  subtitle: string;
  backLabel: string;
  onBack: () => void;
  actions: ReactNode;
  testId: string;
};

export function ChildProfileHeader({
  name,
  subtitle,
  backLabel,
  onBack,
  actions,
  testId,
}: ChildProfileHeaderProps) {
  return (
    <header
      className="flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 shadow-sm"
      dir="rtl"
      data-testid={testId}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-10 w-10 shrink-0"
          aria-label={backLabel}
          title={backLabel}
          onClick={onBack}
          data-testid={`${testId}-back`}
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold leading-5 text-slate-900 sm:text-base" data-testid={`${testId}-name`}>
            {name}
          </h1>
          <p className="truncate text-[11px] leading-4 text-slate-600 sm:text-xs">
            {subtitle}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </header>
  );
}
