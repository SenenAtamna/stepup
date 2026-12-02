import React from "react";
import { UserRound } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

type ChildIdentityBarProps = {
  name: string;
  details: string;
  tags: readonly string[];
  testId: string;
  action?: React.ReactNode;
  note?: string;
};

export function ChildIdentityBar({ name, details, tags, testId, action, note }: ChildIdentityBarProps) {
  return (
    <Card
      className="border-slate-200 bg-white shadow-sm"
      dir="rtl"
      role="group"
      data-testid={testId}
      aria-label={`זיהוי תיק הילד/ה: ${name}`}
    >
      <CardContent className="flex min-w-0 flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <UserRound className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-base font-bold text-slate-900 sm:text-lg" data-testid={`${testId}-name`}>
            {name}
          </h1>
          <p className="mt-0.5 break-words text-xs text-slate-600 sm:text-sm">{details}</p>
          {note && <p className="mt-1 text-xs leading-5 text-slate-500" data-testid={`${testId}-note`}>{note}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="שיוך והרשאות">
            {tags.filter(Boolean).map((tag, index) => (
              <span
                key={`${tag}-${index}`}
                className="inline-flex min-h-6 items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
        {action && <div className="w-full shrink-0 sm:w-auto">{action}</div>}
      </CardContent>
    </Card>
  );
}
