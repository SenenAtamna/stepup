import React from "react";
import { Copy, MessageCircle, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { HomePracticeComposer } from "@/components/HomePracticeComposer";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onCopy: () => void;
  onWhatsApp: () => void;
  onSave?: () => void;
  saving?: boolean;
  canSave?: boolean;
  childId?: string;
  sessionId?: string | null;
};

export function ParentSessionSummaryCard({
  value,
  onChange,
  onCopy,
  onWhatsApp,
  onSave,
  saving = false,
  canSave = true,
  childId,
  sessionId,
}: Props) {
  return (
    <div className="space-y-2 rounded-xl border border-emerald-100 bg-white p-3" data-testid="parent-session-summary">
      <Label htmlFor="parent-session-summary-text" className="text-xs font-semibold text-slate-800">
        הודעה להורים · אפשר לערוך לפני העתקה
      </Label>
      <Textarea
        id="parent-session-summary-text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-28 text-right text-base leading-6 md:text-sm"
        data-testid="textarea-parent-session-summary"
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {onSave && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-2"
            onClick={onSave}
            disabled={saving || !canSave}
            data-testid="button-save-parent-session-summary"
          >
            <Save className="h-4 w-4" />
            {saving ? "שומר סיכום..." : "שמור סיכום"}
          </Button>
        )}
        <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={onCopy} data-testid="button-copy-parent-session-summary">
          <Copy className="h-4 w-4" />
          העתק הודעה להורים
        </Button>
        <Button type="button" className="min-h-11 gap-2" onClick={onWhatsApp} data-testid="button-open-parent-session-whatsapp">
          <MessageCircle className="h-4 w-4" />
          פתח לשליחה ב־WhatsApp
        </Button>
      </div>
      {childId && sessionId && <HomePracticeComposer childId={childId} sessionId={sessionId} />}
    </div>
  );
}
