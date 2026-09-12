import React from "react";
import { MessageCircle } from "lucide-react";
import { ADMIN_WHATSAPP_DISPLAY, ADMIN_WHATSAPP_PRESETS, adminWhatsAppUrl } from "@/lib/admin-help";

interface AdminWhatsAppHelpProps {
  variant?: "button" | "sidebar" | "link" | "nav";
  preset?: keyof typeof ADMIN_WHATSAPP_PRESETS;
  label?: string;
}

export function AdminWhatsAppHelp({
  variant = "button",
  preset = "help",
  label,
}: AdminWhatsAppHelpProps) {
  const href = adminWhatsAppUrl(ADMIN_WHATSAPP_PRESETS[preset]);
  const isSupportRequest = preset === "issue" || preset === "support";
  const testId =
    preset === "support"
      ? "link-whatsapp-support"
      : preset === "issue"
        ? "link-report-issue-whatsapp"
        : "link-whatsapp-help";
  const text = label || (preset === "support"
    ? "עזרה או דיווח על תקלה בוואטסאפ"
    : preset === "issue"
      ? "דיווח על תקלה בוואטסאפ"
      : `עזרה בוואטסאפ · ${ADMIN_WHATSAPP_DISPLAY}`);

  if (variant === "sidebar") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={testId}
        className="flex items-center gap-3 w-full h-11 md:h-12 px-4 rounded-md text-sm md:text-base text-emerald-700 hover:bg-emerald-50 transition-colors"
      >
        <MessageCircle className="w-5 h-5 shrink-0" />
        <span className="text-right leading-tight">
          <span className="block font-medium">
            {preset === "support" ? "עזרה או דיווח על תקלה" : preset === "issue" ? "דיווח על תקלה" : "עזרה בוואטסאפ"}
          </span>
          <span className="block text-[11px] text-emerald-600/80" dir="ltr">
            {ADMIN_WHATSAPP_DISPLAY}
          </span>
        </span>
      </a>
    );
  }

  if (variant === "nav") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={testId}
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs md:text-sm font-bold text-emerald-700 hover:bg-emerald-100"
      >
        <MessageCircle className="w-4 h-4" />
        וואטסאפ
      </a>
    );
  }

  if (variant === "link") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={testId}
        className="inline-flex items-center gap-1.5 text-emerald-700 font-bold hover:underline"
      >
        <MessageCircle className="w-4 h-4" />
        {text}
      </a>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
        data-testid={testId}
      className="inline-flex items-center justify-center gap-2 w-full h-11 rounded-xl bg-[#25D366] text-white font-bold text-sm hover:bg-[#1ebe5a] transition-colors"
    >
      <MessageCircle className="w-4 h-4" />
      {text}
    </a>
  );
}
