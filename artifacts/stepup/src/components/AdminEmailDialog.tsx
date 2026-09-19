import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Loader2,
  Mail,
  Pencil,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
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

type EmailRecipient = {
  id: string;
  full_name: string | null;
  email: string;
  profession: string | null;
};

type SendResult = {
  sent: number;
  failed: number;
  results: Array<{
    id: string;
    full_name: string | null;
    email: string;
    sent: boolean;
  }>;
};

type EmailDraft = {
  subject: string;
  body: string;
};

type EmailTemplate = {
  id: string;
  name: string;
  subject: string;
  content: string;
  created_at?: string;
  updated_at?: string;
};

const DEFAULT_AI_LANGUAGE = "hebrew";
const DEFAULT_AI_TONE = "professional";

function recipientLabel(recipient: EmailRecipient): string {
  return recipient.full_name?.trim() || recipient.email;
}

export function AdminEmailDialog() {
  const [open, setOpen] = useState(false);
  const [recipients, setRecipients] = useState<EmailRecipient[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLanguage, setAiLanguage] = useState(DEFAULT_AI_LANGUAGE);
  const [aiTone, setAiTone] = useState(DEFAULT_AI_TONE);
  const [aiDraft, setAiDraft] = useState<EmailDraft | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<SendResult | null>(null);
  const draftRequestRef = useRef(0);

  const resetForm = () => {
    draftRequestRef.current += 1;
    setSelectedIds(new Set());
    setSearch("");
    setSelectedTemplateId("");
    setTemplateName("");
    setTemplateEditorOpen(false);
    setTemplateError(null);
    setSubject("");
    setContent("");
    setAiPrompt("");
    setAiLanguage(DEFAULT_AI_LANGUAGE);
    setAiTone(DEFAULT_AI_TONE);
    setAiDraft(null);
    setDrafting(false);
    setAiError(null);
    setError(null);
    setSendResult(null);
  };

  const loadTemplates = async () => {
    setLoadingTemplates(true);
    setTemplateError(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: "list_templates",
    });
    if (apiError) {
      setTemplateError(apiError.message || "לא ניתן לטעון את התבניות השמורות.");
    } else {
      setTemplates(Array.isArray(data?.templates) ? (data.templates as EmailTemplate[]) : []);
    }
    setLoadingTemplates(false);
  };

  const loadRecipients = async () => {
    setLoadingRecipients(true);
    setError(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: "recipients",
    });
    if (apiError) {
      setError(apiError.message || "לא ניתן לטעון את רשימת המטפלים.");
    } else {
      setRecipients(
        Array.isArray(data?.recipients) ? (data.recipients as EmailRecipient[]) : [],
      );
    }
    setLoadingRecipients(false);
  };

  useEffect(() => {
    if (open) {
      void loadRecipients();
      void loadTemplates();
    }
  }, [open]);

  const selectTemplate = (id: string) => {
    setSelectedTemplateId(id);
    setTemplateError(null);
    if (!id) {
      setTemplateName("");
      setTemplateEditorOpen(false);
      return;
    }
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    setTemplateName(template.name);
    setSubject(template.subject);
    setContent(template.content);
    setTemplateEditorOpen(false);
    setSendResult(null);
  };

  const openNewTemplate = () => {
    setSelectedTemplateId("");
    setTemplateName("");
    setTemplateEditorOpen(true);
    setTemplateError(null);
  };

  const saveTemplate = async () => {
    const name = templateName.trim();
    const trimmedSubject = subject.trim();
    const trimmedContent = content.trim();
    if (!name || !trimmedSubject || !trimmedContent) {
      setTemplateError("יש למלא שם, נושא ותוכן לפני שמירת התבנית.");
      return;
    }

    setTemplateBusy(true);
    setTemplateError(null);
    const isEditing = Boolean(selectedTemplateId);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: isEditing ? "update_template" : "create_template",
      ...(isEditing ? { id: selectedTemplateId } : {}),
      name,
      subject: trimmedSubject,
      content: trimmedContent,
    });
    setTemplateBusy(false);
    if (apiError) {
      setTemplateError(apiError.message || "שמירת התבנית נכשלה.");
      return;
    }
    const saved = data?.template as EmailTemplate | undefined;
    if (!saved?.id) {
      setTemplateError("התבנית נשמרה אך לא ניתן היה לטעון אותה.");
      return;
    }
    setTemplates((current) =>
      isEditing
        ? current.map((template) => (template.id === saved.id ? saved : template))
        : [saved, ...current],
    );
    setSelectedTemplateId(saved.id);
    setTemplateName(saved.name);
    setTemplateEditorOpen(false);
    showSuccess(isEditing ? "התבנית עודכנה." : "התבנית נשמרה.");
  };

  const deleteTemplate = async () => {
    if (!selectedTemplateId || !window.confirm("למחוק את התבנית השמורה?")) return;
    setTemplateBusy(true);
    setTemplateError(null);
    const { error: apiError } = await invokeApi("admin/email-messages", {
      action: "delete_template",
      id: selectedTemplateId,
    });
    setTemplateBusy(false);
    if (apiError) {
      setTemplateError(apiError.message || "מחיקת התבנית נכשלה.");
      return;
    }
    setTemplates((current) => current.filter((template) => template.id !== selectedTemplateId));
    setSelectedTemplateId("");
    setTemplateName("");
    setTemplateEditorOpen(false);
    showSuccess("התבנית נמחקה.");
  };

  const filteredRecipients = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return recipients;
    return recipients.filter((recipient) =>
      [recipient.full_name, recipient.email, recipient.profession]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query)),
    );
  }, [recipients, search]);

  const toggleRecipient = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSendResult(null);
  };

  const toggleFilteredRecipients = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allSelected =
        filteredRecipients.length > 0 &&
        filteredRecipients.every((recipient) => next.has(recipient.id));
      filteredRecipients.forEach((recipient) => {
        if (allSelected) next.delete(recipient.id);
        else next.add(recipient.id);
      });
      return next;
    });
    setSendResult(null);
  };

  const generateDraft = async () => {
    const trimmedPrompt = aiPrompt.trim();
    if (!trimmedPrompt) {
      setAiError("יש לתאר איזו הודעה תרצו לנסח.");
      return;
    }

    const requestId = ++draftRequestRef.current;
    setDrafting(true);
    setAiDraft(null);
    setAiError(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: "draft",
      prompt: trimmedPrompt,
      language: aiLanguage,
      tone: aiTone,
    });

    if (requestId !== draftRequestRef.current) return;
    setDrafting(false);
    if (apiError) {
      setAiError(apiError.message || "יצירת הטיוטה נכשלה. נסו שוב.");
      return;
    }

    const draft = data?.draft;
    if (
      !draft ||
      typeof draft.subject !== "string" ||
      typeof draft.body !== "string" ||
      !draft.subject.trim() ||
      !draft.body.trim()
    ) {
      setAiError("ה-AI החזיר טיוטה שאינה תקינה. נסו שוב.");
      return;
    }
    setAiDraft({ subject: draft.subject, body: draft.body });
  };

  const applyDraft = () => {
    if (!aiDraft) return;
    setSubject(aiDraft.subject);
    setContent(aiDraft.body);
    setAiDraft(null);
    setAiError(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSubject = subject.trim();
    const trimmedContent = content.trim();
    if (selectedIds.size === 0) {
      setError("יש לבחור לפחות מטפל אחד.");
      return;
    }
    if (!trimmedSubject || !trimmedContent) {
      setError("יש למלא נושא ותוכן לפני השליחה.");
      return;
    }

    setSending(true);
    setError(null);
    setSendResult(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: "send",
      recipient_ids: [...selectedIds],
      subject: trimmedSubject,
      content: trimmedContent,
    });
    setSending(false);

    if (apiError) {
      setError(apiError.message || "שליחת האימייל נכשלה.");
      return;
    }

    const result = data as SendResult;
    if (result.failed > 0) {
      setSendResult(result);
      return;
    }

    showSuccess(`האימייל נשלח בהצלחה ל־${result.sent} מטפלים.`);
    setOpen(false);
    resetForm();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen && !sending) resetForm();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2 h-10 text-sm">
          <Mail className="w-4 h-4" />
          שליחת אימייל
        </Button>
      </DialogTrigger>
      <DialogContent
        className="w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain p-3 sm:w-full sm:max-w-2xl sm:max-h-[90vh] sm:p-6"
        dir="rtl"
      >
        <DialogHeader className="pr-8 sm:pr-0">
          <DialogTitle className="text-right">שליחת אימייל למטפלים</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-1 space-y-4 sm:mt-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="admin-email-recipients">נמענים</Label>
              <span className="text-xs text-slate-500" aria-live="polite">
                נבחרו {selectedIds.size}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="absolute right-3 top-2.5 w-4 h-4 text-slate-400" />
                  <Input
                    id="admin-email-recipients"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="חיפוש לפי שם, אימייל או מקצוע"
                    className="bg-white pr-9 text-base sm:text-sm"
                    disabled={loadingRecipients || sending}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={toggleFilteredRecipients}
                  disabled={loadingRecipients || sending || filteredRecipients.length === 0}
                >
                  {filteredRecipients.length > 0 &&
                  filteredRecipients.every((recipient) => selectedIds.has(recipient.id))
                    ? "הסר בחירה"
                    : "בחר תוצאות"}
                </Button>
              </div>

              <div className="max-h-44 overflow-y-auto rounded-md border border-slate-200 bg-white sm:max-h-56">
                {loadingRecipients ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    טוען את רשימת המטפלים...
                  </div>
                ) : filteredRecipients.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500">
                    <Users className="w-5 h-5 text-slate-300" />
                    {recipients.length === 0
                      ? "אין מטפלים עם כתובת אימייל זמינה."
                      : "לא נמצאו מטפלים התואמים לחיפוש."}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredRecipients.map((recipient) => {
                      const checked = selectedIds.has(recipient.id);
                      return (
                        <label
                          key={recipient.id}
                          className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRecipient(recipient.id)}
                            disabled={sending}
                            className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-slate-800">
                              {recipientLabel(recipient)}
                            </span>
                            <span className="block truncate text-xs text-slate-500" dir="ltr">
                              {recipient.email}
                              {recipient.profession ? ` · ${recipient.profession}` : ""}
                            </span>
                          </span>
                          {checked && <Check className="w-4 h-4 text-primary shrink-0" />}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Label htmlFor="admin-email-template">תבניות שמורות</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={openNewTemplate}
                disabled={sending || templateBusy}
                className="w-full gap-1.5 sm:w-auto"
              >
                <Save className="h-4 w-4" />
                שמירת תבנית חדשה
              </Button>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="admin-email-template"
                aria-label="תבניות שמורות"
                value={selectedTemplateId}
                onChange={(event) => selectTemplate(event.target.value)}
                disabled={loadingTemplates || sending || templateBusy}
                className="h-10 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              >
                <option value="">
                  {loadingTemplates
                    ? "טוען תבניות..."
                    : templates.length
                      ? "בחירת תבנית למילוי"
                      : "אין עדיין תבניות שמורות"}
                </option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
              {selectedTemplateId && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setTemplateEditorOpen(true)}
                    disabled={sending || templateBusy}
                    className="w-full gap-1.5 sm:w-auto"
                  >
                    <Pencil className="h-4 w-4" />
                    עריכת תבנית
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void deleteTemplate()}
                    disabled={sending || templateBusy}
                    className="w-full gap-1.5 text-red-700 hover:text-red-800 sm:w-auto"
                  >
                    <Trash2 className="h-4 w-4" />
                    מחיקה
                  </Button>
                </>
              )}
            </div>
            {templateEditorOpen && (
              <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
                <Label htmlFor="admin-email-template-name">שם התבנית</Label>
                <Input
                  id="admin-email-template-name"
                  value={templateName}
                  onChange={(event) => {
                    setTemplateName(event.target.value);
                    setTemplateError(null);
                  }}
                  maxLength={100}
                  disabled={sending || templateBusy}
                  className="text-base sm:text-sm"
                  placeholder="לדוגמה: עדכון ישיבה שבועית"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setTemplateEditorOpen(false)}
                    disabled={templateBusy}
                    className="w-full sm:w-auto"
                  >
                    ביטול
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void saveTemplate()}
                    disabled={sending || templateBusy}
                    className="w-full gap-1.5 sm:w-auto"
                  >
                    {templateBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {selectedTemplateId ? "שמירת שינויים" : "שמירת תבנית"}
                  </Button>
                </div>
              </div>
            )}
            {templateError && (
              <div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                {templateError}
              </div>
            )}
            <p className="text-xs text-slate-500">
              בחירת תבנית ממלאת את השדות לעריכה בלבד ואינה שולחת אימייל.
            </p>
          </div>

          <div className="space-y-3 rounded-lg border border-violet-200 bg-violet-50/60 p-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-600" />
              <Label htmlFor="admin-email-ai-prompt">עזרה בניסוח עם AI</Label>
            </div>
            <Textarea
              id="admin-email-ai-prompt"
              value={aiPrompt}
              onChange={(event) => {
                setAiPrompt(event.target.value);
                setAiError(null);
              }}
              maxLength={4_000}
              rows={3}
              disabled={sending || drafting}
              placeholder="לדוגמה: כתבו הודעה קצרה ומכבדת על שינוי בשעת הישיבה השבועית"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="admin-email-ai-language">שפה</Label>
                <select
                  id="admin-email-ai-language"
                  value={aiLanguage}
                  onChange={(event) => setAiLanguage(event.target.value)}
                  disabled={sending || drafting}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
                >
                  <option value="hebrew">עברית</option>
                  <option value="english">אנגלית</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-email-ai-tone">סגנון כתיבה</Label>
                <select
                  id="admin-email-ai-tone"
                  value={aiTone}
                  onChange={(event) => setAiTone(event.target.value)}
                  disabled={sending || drafting}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
                >
                  <option value="professional">מקצועי</option>
                  <option value="friendly">ידידותי</option>
                  <option value="concise">תמציתי</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-violet-800">
                ה-AI ייצור טיוטה בלבד. אפשר לערוך אותה לפני השליחה.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void generateDraft()}
                disabled={sending || drafting || !aiPrompt.trim()}
                className="w-full shrink-0 gap-2 border-violet-300 bg-white text-violet-700 hover:bg-violet-100 sm:w-auto"
              >
                {drafting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    מנסח טיוטה...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    יצירת טיוטה
                  </>
                )}
              </Button>
            </div>
            {aiError && (
              <div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                {aiError}
              </div>
            )}
            {aiDraft && (
              <div className="rounded-md border border-violet-200 bg-white p-3">
                <p className="text-xs font-semibold text-violet-700">טיוטה שנוצרה</p>
                <p className="mt-2 text-sm font-medium text-slate-800">{aiDraft.subject}</p>
                <p className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-sm text-slate-600">
                  {aiDraft.body}
                </p>
                <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setAiDraft(null)}
                    disabled={drafting || sending}
                  >
                    התעלמות
                  </Button>
                  <Button
                    type="button"
                    onClick={applyDraft}
                    disabled={drafting || sending}
                  >
                    שימוש בטיוטה
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="admin-email-subject">נושא</Label>
            <Input
              id="admin-email-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              maxLength={120}
              required
              disabled={sending}
              className="text-base sm:text-sm"
              placeholder="נושא האימייל"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="admin-email-content">תוכן האימייל</Label>
            <Textarea
              id="admin-email-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={10_000}
              rows={7}
              required
              disabled={sending}
              className="text-base sm:text-sm"
              placeholder="כתבו כאן את תוכן האימייל"
            />
            <p className="text-xs text-slate-500">
              האימייל יישלח כטקסט פשוט לכתובות שנבחרו.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {sendResult && sendResult.failed > 0 && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">
                נשלחו {sendResult.sent} מתוך {sendResult.sent + sendResult.failed} אימיילים.
              </p>
              <p className="mt-1">השליחה נכשלה עבור:</p>
              <ul className="mt-1 list-disc pr-5">
                {sendResult.results
                  .filter((recipient) => !recipient.sent)
                  .map((recipient) => (
                    <li key={recipient.id}>
                      {recipient.full_name?.trim() || recipient.email}
                    </li>
                  ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={sending}
              className="w-full sm:w-auto"
            >
              ביטול
            </Button>
            <Button
              type="submit"
              disabled={sending || loadingRecipients || selectedIds.size === 0}
              className="w-full sm:w-auto"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin ml-2" />
                  שולח...
                </>
              ) : (
                <>
                  <Mail className="w-4 h-4 ml-2" />
                  שליחה ל־{selectedIds.size || "מטפלים"}
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}