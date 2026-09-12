import React, { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

interface ContactAdminDialogProps {
  variant?: "button" | "sidebar";
}

export function ContactAdminDialog({
  variant = "button",
}: ContactAdminDialogProps) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(false);

  const reset = () => {
    setSubject("");
    setContent("");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    const { error } = await invokeApi("support-messages", {
      subject,
      content,
    });
    if (error) {
      showError(error.message || "שליחת ההודעה נכשלה.");
    } else {
      showSuccess("ההודעה נשלחה למנהל המערכת.");
      setOpen(false);
      reset();
    }
    setLoading(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen && !loading) reset();
      }}
    >
      <DialogTrigger asChild>
        {variant === "sidebar" ? (
          <Button
            variant="ghost"
            className="w-full justify-start gap-3 text-sm md:text-base text-sky-700 hover:bg-sky-50 h-11 md:h-12"
            data-testid="button-contact-admin"
          >
            <Mail className="w-5 h-5 shrink-0" />
            שליחת הודעה למנהל
          </Button>
        ) : (
          <Button
            variant="outline"
            className="w-full h-11 rounded-xl border-sky-200 text-sky-700 hover:bg-sky-50"
            data-testid="button-contact-admin"
          >
            <Mail className="w-4 h-4 ml-2" />
            שליחת הודעה למנהל המערכת
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">
            שליחת הודעה למנהל המערכת
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label htmlFor="admin-message-subject">נושא</Label>
            <Input
              id="admin-message-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              maxLength={120}
              required
              placeholder="לדוגמה: שאלה לגבי החשבון"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-message-content">תוכן ההודעה</Label>
            <Textarea
              id="admin-message-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={4000}
              rows={6}
              required
              placeholder="כתבו כאן את ההודעה למנהל המערכת"
            />
            <p className="text-xs text-slate-500">
              ניתן לשלוח גם דרך WhatsApp אם נדרשת תשובה מהירה.
            </p>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Mail className="w-4 h-4 ml-2" />
                שליחת הודעה
              </>
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}