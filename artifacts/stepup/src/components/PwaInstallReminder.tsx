import React from "react";
import { ChevronLeft, Smartphone } from "lucide-react";
import { isStandalonePwa } from "@/lib/pwa";

type PwaInstallReminderProps = {
  placement: "system-message-bell" | "system-messages-page" | "morning-briefing";
  className?: string;
};

export function PwaInstallReminder({
  placement,
  className = "",
}: PwaInstallReminderProps) {
  if (isStandalonePwa()) return null;

  return (
    <aside
      dir="rtl"
      className={`flex items-center gap-2 rounded-xl border border-teal-100 bg-teal-50/80 px-3 py-2 text-right ${className}`}
      data-testid={`pwa-reminder-${placement}`}
      aria-label="התקנת StepUp במסך הבית"
    >
      <Smartphone className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-xs leading-5 text-slate-700">
        <span className="font-semibold text-teal-900">גישה מהירה:</span>{" "}
        הוסיפו את StepUp למסך הבית.
      </p>
      <a
        href="/install"
        className="inline-flex min-h-8 shrink-0 items-center gap-0.5 rounded-md px-1 text-xs font-semibold text-teal-800 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        data-testid={`link-pwa-install-${placement}`}
      >
        איך מתקינים?
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </a>
    </aside>
  );
}
