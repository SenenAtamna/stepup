/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  FileText,
  Plus,
  Trash2,
  Upload,
  FolderOpen,
  Loader2,
  BookOpen,
  ClipboardList,
  X,
  CloudUpload,
  CheckCircle2,
  Edit3,
  Save,
  File,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { useTherapist } from '@/hooks/use-therapist';
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog';

type TemplateType = 'iep' | 'summary';

interface Template {
  id: string;
  name: string;
  type: TemplateType;
  content: string;
  child_id?: string | null;
  children?: { name: string } | null;
  created_at: string;
}

// ── Small form to add / edit a template ──────────────────────────────────────
const TemplateForm = ({
  type,
  childrenList,
  onSaved,
  onCancel,
  editing,
}: {
  type: TemplateType;
  childrenList: { id: string; name: string }[];
  onSaved: (t: Template) => void;
  onCancel: () => void;
  editing?: Template;
}) => {
  const [name, setName] = useState(editing?.name || '');
  const [content, setContent] = useState(editing?.content || '');
  const [childId, setChildId] = useState(editing?.child_id || '');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isGoogleDriveConfigured = !!(import.meta.env.VITE_GOOGLE_CLIENT_ID && import.meta.env.VITE_GOOGLE_API_KEY);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!name) setName(file.name.replace(/\.[^/.]+$/, ''));

    if (file.name.endsWith('.txt')) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setContent((ev.target?.result as string) || '');
        showSuccess('קובץ הטקסט נטען בהצלחה');
      };
      reader.readAsText(file, 'utf-8');
    } else if (file.name.endsWith('.pdf')) {
      showSuccess('מפענח קובץ PDF...');
      try {
        const { extractTextFromPdfBlob } = await import('@/utils/google-drive');
        const text = await extractTextFromPdfBlob(file);
        if (text) {
          setContent(text);
          showSuccess('קובץ PDF פוענח בהצלחה');
        } else {
          showError('לא ניתן לחלץ טקסט מקובץ זה');
        }
      } catch {
        showError('שגיאה בפענוח ה-PDF. וודא שהקובץ אינו סרוק כתמונה בלבד.');
      }
    } else if (file.name.endsWith('.docx') || file.name.endsWith('.doc')) {
      showSuccess('מפענח קובץ Word...');
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const arrayBuffer = ev.target?.result as ArrayBuffer;
        try {
          if (file.name.endsWith('.docx')) {
            const mammoth = await import('mammoth');
            const result = await mammoth.extractRawText({ arrayBuffer });
            if (result.value) {
              setContent(result.value);
              showSuccess('קובץ ה-Word פוענח בהצלחה');
            } else {
              showError('לא נמצא טקסט בקובץ ה-Word');
            }
          } else {
            // It's a .doc file, use our custom binary parser
            const { extractTextFromDocBinary } = await import('@/utils/doc-extractor');
            const text = extractTextFromDocBinary(arrayBuffer);
            if (text.trim().length > 10) {
              setContent(text);
              showSuccess('קובץ ה-Word (.doc) פוענח בהצלחה');
            } else {
              showError('לא נמצא טקסט קריא בקובץ ה-Word (.doc)');
            }
          }
        } catch (err: any) {
          console.error("Word parsing error:", err);
          showError(`שגיאה בפענוח קובץ ה-Word: ${err?.message || err}`);
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      showError('פורמט לא נתמך. אנא העלה PDF, TXT או Word.');
    }
    // reset so same file can be re-selected
    e.target.value = '';
  };

  const handleGDrive = async () => {
    setImporting(true);
    try {
      const { authenticateAndSelectFile, downloadGoogleDriveFile } = await import('@/utils/google-drive');
      await authenticateAndSelectFile(
        async (sel, token) => {
          try {
            showSuccess(`מייבא: ${sel.name}`);
            const { textContent } = await downloadGoogleDriveFile(sel.id, sel.mimeType, token);
            if (textContent) {
              setContent(textContent);
              if (!name) setName(sel.name.replace(/\.[^/.]+$/, ''));
              showSuccess('יובא בהצלחה מגוגל דרייב');
            } else {
              showError('לא נמצא טקסט בקובץ זה');
            }
          } catch (err: any) {
            showError(err.message || 'שגיאה בהורדת הקובץ');
          } finally {
            setImporting(false);
          }
        },
        () => setImporting(false)
      );
    } catch (err: any) {
      showError(err.message || 'שגיאה בחיבור לגוגל דרייב');
      setImporting(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { showError('אנא הזן שם לתבנית'); return; }
    if (!content.trim()) { showError('אנא הזן תוכן לתבנית'); return; }
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('לא נמצא משתמש מחובר');

      let result: Template;
      if (editing) {
        const { data, error } = await supabase
          .from('therapist_templates')
          .update({ name: name.trim(), content: content.trim(), child_id: childId || null })
          .eq('id', editing.id)
          .select('*, children:child_id(name)')
          .single();
        if (error) throw error;
        result = data;
        showSuccess('התבנית עודכנה בהצלחה');
      } else {
        const { data, error } = await supabase
          .from('therapist_templates')
          .insert([{ therapist_id: user.id, name: name.trim(), type, content: content.trim(), child_id: childId || null }])
          .select('*, children:child_id(name)')
          .single();
        if (error) throw error;
        result = data;
        showSuccess('התבנית נשמרה בהצלחה');
      }
      onSaved(result);
    } catch (err: any) {
      showError(err.message || 'שגיאה בשמירת התבנית');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border border-dashed border-primary/30 bg-primary/2 rounded-2xl shadow-none">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between mb-1">
          <h4 className="font-bold text-slate-700 text-sm">
            {editing ? 'עריכת תבנית' : 'תבנית חדשה'}
          </h4>
          <Button variant="ghost" size="icon" onClick={onCancel} className="h-7 w-7 text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">שם התבנית</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="למשל: דוח קופת חולים מכבי"
              className="bg-white border-slate-200 rounded-xl h-9 text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-slate-500">שיוך למטופל ספציפי (אופציונלי)</Label>
            <select
              value={childId}
              onChange={(e) => setChildId(e.target.value)}
              className="flex h-9 w-full rounded-xl border border-slate-200 bg-white px-3 py-1 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="">כללי (כל המטופלים)</option>
              {childrenList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-slate-500">תוכן התבנית</Label>
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="הדבק כאן את מבנה הטופס הריק או הדוגמה שתרצה שהבינה המלאכותית תמלא..."
            className="bg-white border-slate-200 min-h-[140px] rounded-xl text-xs"
          />
        </div>

        {/* import buttons */}
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleGDrive}
            disabled={importing || !isGoogleDriveConfigured}
            className={`gap-1.5 h-8 text-[11px] rounded-lg border-green-200 text-green-700 hover:bg-green-50 ${!isGoogleDriveConfigured ? 'opacity-50 cursor-not-allowed' : ''}`}
            title={!isGoogleDriveConfigured ? "חיבור ל-Google Drive לא מוגדר במערכת" : "ייבוא מ-Google Drive"}
          >
            {importing ? <Loader2 className="w-3 h-3 animate-spin" /> : <CloudUpload className="w-3 h-3" />}
            ייבוא מ-Google Drive
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.pdf,.doc,.docx"
            onChange={handleFile}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="gap-1.5 h-8 text-[11px] rounded-lg border-blue-200 text-blue-700 hover:bg-blue-50"
          >
            <Upload className="w-3 h-3" />
            העלה קובץ (PDF / TXT / Word)
          </Button>

          <div className="flex-1" />
          <Button type="button" size="sm" onClick={handleSave} disabled={saving} className="gap-1.5 h-8 text-[11px] rounded-lg">
            {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
            {saving ? 'שומר...' : 'שמור תבנית'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

// ── Single template card ─────────────────────────────────────────────────────
const TemplateCard = ({
  template,
  childrenList,
  onDeleted,
  onUpdated,
}: {
  template: Template;
  childrenList: { id: string; name: string }[];
  onDeleted: (id: string) => void;
  onUpdated: (t: Template) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const { error } = await supabase.from('therapist_templates').delete().eq('id', template.id);
      if (error) throw error;
      showSuccess('התבנית נמחקה');
      onDeleted(template.id);
    } catch (err: any) {
      showError(err.message || 'שגיאה במחיקת התבנית');
    } finally {
      setDeleting(false);
    }
  };

  if (editing) {
    return (
      <TemplateForm
        type={template.type}
        childrenList={childrenList}
        editing={template}
        onSaved={(updated) => { onUpdated(updated); setEditing(false); }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const preview = template.content.slice(0, 160);
  const hasMore = template.content.length > 160;

  return (
    <Card className="rounded-2xl border border-slate-100 bg-white hover:shadow-md transition-shadow">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <File className="w-4 h-4 text-primary shrink-0" />
              <span className="font-semibold text-slate-800 text-sm truncate">{template.name}</span>
            </div>
            {template.children?.name && (
              <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full mt-1 w-fit font-medium">
                עבור {template.children.name}
              </span>
            )}
          </div>
          <div className="flex gap-1 shrink-0">
            <Button variant="ghost" size="icon" onClick={() => setEditing(true)} className="h-7 w-7 text-slate-400 hover:text-primary">
              <Edit3 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteOpen(true)} disabled={deleting} className="h-7 w-7 text-slate-400 hover:text-red-500">
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            </Button>
          </div>
        </div>

        <ConfirmDeleteDialog
          open={confirmDeleteOpen}
          onOpenChange={setConfirmDeleteOpen}
          title="מחיקת תבנית"
          description={`האם אתה בטוח שברצונך למחוק את התבנית "${template.name}"? פעולה זו אינה הפיכה.`}
          onConfirm={handleDelete}
        />

        <p className="text-[11px] text-slate-500 leading-relaxed whitespace-pre-wrap break-words">
          {expanded ? template.content : preview}
          {!expanded && hasMore && '...'}
        </p>
        {hasMore && (
          <button
            onClick={() => setExpanded(v => !v)}
            className="text-[10px] text-primary underline underline-offset-2"
          >
            {expanded ? 'הצג פחות' : 'הצג תוכן מלא'}
          </button>
        )}

        <p className="text-[9px] text-slate-300 pt-1">
          נוצר: {new Date(template.created_at).toLocaleDateString('he-IL')}
        </p>
      </CardContent>
    </Card>
  );
};

// ── Section for one type ─────────────────────────────────────────────────────
const TemplateSection = ({
  type,
  title,
  subtitle,
  icon: Icon,
  accentClass,
  childrenList,
}: {
  type: TemplateType;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  accentClass: string;
  childrenList: { id: string; name: string }[];
}) => {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('therapist_templates')
          .select('*, children:child_id(name)')
          .eq('type', type)
          .order('created_at', { ascending: false });
        if (error) throw error;
        setTemplates(data || []);
      } catch (err: any) {
        showError('שגיאה בטעינת התבניות: ' + err.message);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [type]);

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className={`flex items-center justify-between p-4 rounded-2xl ${accentClass}`}>
        <div className="flex items-center gap-3">
          <div className="bg-white/60 p-2 rounded-xl">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-base">{title}</h2>
            <p className="text-xs opacity-70 mt-0.5">{subtitle}</p>
          </div>
        </div>
        <Button
          size="sm"
          onClick={() => setShowForm(v => !v)}
          className="gap-1.5 h-9 text-xs rounded-xl shadow-none bg-white/70 hover:bg-white text-slate-700 border border-white/40"
        >
          {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showForm ? 'ביטול' : 'תבנית חדשה'}
        </Button>
      </div>

      {/* New template form */}
      {showForm && (
        <TemplateForm
          type={type}
          childrenList={childrenList}
          onSaved={(t) => {
            setTemplates(prev => [t, ...prev]);
            setShowForm(false);
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">טוען תבניות...</span>
        </div>
      ) : templates.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-3 border-2 border-dashed border-slate-200 rounded-2xl bg-white">
          <FolderOpen className="w-10 h-10 opacity-30" />
          <div className="text-center">
            <p className="text-sm font-medium text-slate-500">אין תבניות עדיין</p>
            <p className="text-xs text-slate-400 mt-1">לחץ על "תבנית חדשה" להוספת תבנית ראשונה</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {templates.map(t => (
            <TemplateCard
              key={t.id}
              template={t}
              childrenList={childrenList}
              onDeleted={(id) => setTemplates(prev => prev.filter(x => x.id !== id))}
              onUpdated={(updated) => setTemplates(prev => prev.map(x => x.id === updated.id ? updated : x))}
            />
          ))}
        </div>
      )}

      {templates.length > 0 && (
        <p className="text-[10px] text-slate-400 text-center flex items-center justify-center gap-1">
          <CheckCircle2 className="w-3 h-3 text-green-400" />
          {templates.length} תבניות שמורות — יופיעו בחלון ייצור {type === 'iep' ? 'התל"א' : 'הסיכום'} לבחירה
        </p>
      )}
    </section>
  );
};

// ── Page ─────────────────────────────────────────────────────────────────────
const TemplatesPage = () => {
  const { therapist, refetch } = useTherapist();
  const [childCount, setChildCount] = useState(0);
  const [trialDaysLeft] = useState<number | null>(null);
  const [childrenList, setChildrenList] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { count } = await supabase.from('children').select('*', { count: 'exact', head: true }).eq('therapist_id', user.id);
        setChildCount(count || 0);

        const { data } = await supabase.from('children').select('id, name').eq('therapist_id', user.id).order('name');
        if (data) setChildrenList(data);
      } catch (err: any) {
        console.error("Failed to load metadata for TemplatesPage:", err);
        showError('שגיאה בטעינת נתוני העמוד: ' + (err?.message || err));
      }
    };
    fetchMetadata();
  }, []);

  return (
    <DashboardLayout
      therapist={therapist}
      childCount={childCount}
      trialDaysLeft={trialDaysLeft}
      onProfileUpdate={refetch}
    >
      <div className="max-w-4xl mx-auto space-y-8 pb-10">
        {/* Page title */}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-primary" />
            תבניות דוחות
          </h1>
          <p className="text-sm text-slate-500">
            נהל את תבניות הדוחות המותאמות אישית שלך. התבניות ישמשו כבסיס למילוי אוטומטי על-ידי הבינה המלאכותית.
          </p>
        </div>

        {/* How it works banner */}
        <div className="bg-gradient-to-l from-primary/5 to-violet-50 border border-primary/10 rounded-2xl p-4 flex gap-3 items-start">
          <div className="bg-primary/10 p-2 rounded-xl shrink-0">
            <ClipboardList className="w-5 h-5 text-primary" />
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-slate-700 text-sm">איך זה עובד?</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              העלה טופס ריק, הדבק תבנית טקסט, או ייבא מגוגל דרייב.
              בעת יצירת תל"א או סיכום — בחר תבנית מרשימה, והבינה המלאכותית תמלא אותה עם נתוני המטופל ותיעודי המפגשים,
              תוך שמירה על עיצוב ומבנה הטופס המקורי שלך.
            </p>
          </div>
        </div>

        {/* IEP section */}
        <TemplateSection
          type="iep"
          title='תבניות תל"א (תוכנית לימודים אישית)'
          subtitle="טפסים ותבניות לתוכנית הלימודים האישית השנתית"
          icon={FileText}
          accentClass="bg-gradient-to-l from-blue-50 to-indigo-50 border border-blue-100 text-blue-800"
          childrenList={childrenList}
        />

        {/* Divider */}
        <div className="border-t border-slate-100" />

        {/* Summary section */}
        <TemplateSection
          type="summary"
          title="תבניות סיכום טיפול"
          subtitle="טפסים ותבניות לסיכום תקופתי ודוחות התקדמות"
          icon={ClipboardList}
          accentClass="bg-gradient-to-l from-emerald-50 to-teal-50 border border-emerald-100 text-emerald-800"
          childrenList={childrenList}
        />
      </div>
    </DashboardLayout>
  );
};

export default TemplatesPage;
