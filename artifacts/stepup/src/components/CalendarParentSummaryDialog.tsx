import type { ReactNode } from "react";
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
import { showError, showSuccess } from "@/utils/toast";

type Props = {
  childName: string;
  summary: string;
  trigger: ReactNode;
};

export function CalendarParentSummaryDialog({ childName, summary, trigger }: Props) {
  const copy = async () => {
    try {
      await copySessionMessage(summary);
      showSuccess("סיכום ההורים הועתק");
    } catch {
      showError("לא ניתן להעתיק כרגע. אפשר לסמן ולהעתיק את הטקסט ידנית.");
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">סיכום להורי/ות {childName}</DialogTitle>
        </DialogHeader>
        <p
          className="whitespace-pre-wrap rounded-xl border bg-slate-50 p-4 text-base leading-7 text-slate-800"
          data-testid="text-calendar-parent-summary"
        >
          {summary}
        </p>
        <Button type="button" className="min-h-11 gap-2" onClick={() => void copy()} data-testid="button-copy-calendar-parent-summary">
          <Copy className="h-4 w-4" /> העתק סיכום
        </Button>
      </DialogContent>
    </Dialog>
  );
}
