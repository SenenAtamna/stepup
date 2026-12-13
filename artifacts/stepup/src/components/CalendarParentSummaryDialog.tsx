import React, { useEffect, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { copySessionMessage } from "@/lib/session-loop";
import { readStoredParentSummary } from "@/lib/goal-progress";
import { supabase } from "@/lib/supabase";
import { showError, showSuccess } from "@/utils/toast";

type Props = {
  childName: string;
  summary?: string;
  sessionId?: string;
  trigger: ReactNode;
};

export function CalendarParentSummaryDialog({ childName, summary: initialSummary, sessionId, trigger }: Props) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState(initialSummary || "");
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(Boolean(initialSummary));

  useEffect(() => {
    if (!open || loaded || !sessionId) return;
    let active = true;
    setLoading(true);
    void supabase
      .from("sessions")
      .select("observations")
      .eq("id", sessionId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSummary("");
          showError("לא ניתן לטעון את סיכום ההורים כרגע.");
        } else {
          setSummary(readStoredParentSummary(data?.observations));
        }
        setLoaded(true);
        setLoading(false);
      }, () => {
        if (!active) return;
        setSummary("");
        setLoaded(true);
        setLoading(false);
        showError("לא ניתן לטעון את סיכום ההורים כרגע.");
      });
    return () => {
      active = false;
    };
  }, [loaded, open, sessionId]);

  const copy = async () => {
    try {
      await copySessionMessage(summary);
      showSuccess("סיכום ההורים הועתק");
    } catch {
      showError("לא ניתן להעתיק כרגע. אפשר לסמן ולהעתיק את הטקסט ידנית.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">סיכום להורי/ות {childName}</DialogTitle>
        </DialogHeader>
        {loading ? (
          <p role="status" className="py-8 text-center text-sm text-slate-500">טוען את הסיכום…</p>
        ) : summary ? (
          <>
            <p
              className="whitespace-pre-wrap rounded-xl border bg-slate-50 p-4 text-base leading-7 text-slate-800"
              data-testid="text-calendar-parent-summary"
            >
              {summary}
            </p>
            <Button type="button" className="min-h-11 gap-2" onClick={() => void copy()} data-testid="button-copy-calendar-parent-summary">
              <Copy className="h-4 w-4" /> העתק סיכום
            </Button>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-slate-500">לא נשמר סיכום הורים למפגש הזה.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
