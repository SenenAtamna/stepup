import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type InlineLoaderProps = {
  label: string;
  className?: string;
};

export function InlineLoader({ label, className }: InlineLoaderProps) {
  return (
    <div
      dir="rtl"
      role="status"
      aria-label={label}
      className={cn("flex items-center justify-center gap-2 text-sm text-slate-600", className)}
    >
      <Loader2
        aria-hidden="true"
        className="h-4 w-4 shrink-0 animate-spin text-[#146C64]"
      />
      <span>{label}</span>
    </div>
  );
}
