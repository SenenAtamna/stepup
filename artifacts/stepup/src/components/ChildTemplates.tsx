"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import {
  Plus,
  Trash2,
  Upload,
  CloudUpload,
  Loader2,
  X,
  Save,
  Edit3,
  File,
  FolderOpen,
  FileText,
  ClipboardList,
  Info,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog';

type TemplateType = 'iep' | 'summary';

interface Template {
  id: string;
  name: string;
  type: TemplateType;
  content: string;
  child_id: string | null;
  created_at: string;
}

// ── Reusable form (add / edit) ───────────────────────────────────────────────
const TemplateForm = ({
  type,
  childId,
  onSaved,
  onCancel,
  editing,
}: {
  type: TemplateType;
  childId: string;
  onSaved: (t: Template) => void;
  onCancel: () => void;
  editing?: Template;
}) => {
  const [name, setName] = useState(editing?.name || '');
  const [content, setContent] = useState(editing?.content || '');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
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
        if (text) { setContent(text); showSuccess('PDF פוענח בהצלחה'); }
        else showError('לא ניתן לחלץ טקסט מקובץ זה');
      } catch { showError('שגיאה בפענוח ה-PDF'); }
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
      showError('פורמט לא נתמך. העלה PDF, TXT או Word.');
    }
    e.target.value = '';
  };

  const handleGDrive = async () => {
    setImporting(true);
    try {
      const { authenticateAndSelectFile, downloadGoogleDriveFile } = await import('@/utils/google-drive');
      await authenticateAndSelectFile(
        async (sel, token) => {
          try {
            const { textContent } = await downloadGoogleDriveFile(sel.id, sel.mimeType, token);
            if (textContent) {
              setContent(textContent);
              if (!name) setName(sel.name.replace(/\.[^/.]+$/, ''));
              showSuccess('יובא בהצלחה מגוגל דרייב');
            } else { showError('לא נמצא טקסט בקובץ'); }
          } catch (err: any) { showError(err.message || 'שגיאה בהורדה'); }
          finally { setImporting(false); }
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
          .update({ name: name.trim(), content: content.trim() })
          .eq('id', editing.id)
          .select().single();
        if (error) throw error;
        result = data;
        showSuccess('התבנית עודכנה');
      } else {
        const { data, error } = await supabase
          .from('therapist_templates')
          .insert([{
            therapist_id: user.id,
            child_id: childId,
            name: name.trim(),
            type,
            content: content.trim(),
          }])
          .select().single();
        if (error) throw error;
        result = data;
        showSuccess('התבנית נשמרה');
      }
      onSaved(result);
    } catch (err: any) {
      showError(err.message || 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border border-dashed border-primary/30 bg-white rounded-2xl shadow-none">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h5 className="font-bold text-slate-700 text-sm">{editing ? 'עריכת תבנית' : 'תבנית חדשה'}</h5>
          <Button variant="ghost" size="icon" onClick={onCancel} className="h-7 w-7 text-slate-400">
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-slate-500">שם התבנית</Label>
          <Input value={name} onChange={e => setName(e.target.value)} placeholder="למשל: טופס קופת חולים כללית" className="h-9 bg-slate-50 rounded-xl text-sm" />
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-slate-500">תוכן התבנית</Label>
          <Textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder="הדבק כאן את מבנה הטופס הריק שהבינה המלאכותית תמלא..."
            className="bg-slate-50 min-h-[130px] rounded-xl text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <Button type="button" variant="outline" size="sm" onClick={handleGDrive}
            disabled={importing || !isGoogleDriveConfigured}
            className={`gap-1.5 h-8 text-[11px] rounded-lg border-green-200 text-green-700 hover:bg-green-50 ${!isGoogleDriveConfigured ? 'opacity-50 cursor-not-allowed' : ''}`}
            title={!isGoogleDriveConfigured ? "חיבור ל-Google Drive לא מוגדר במערכת" : "Google Drive"}
          >
            {importing ? <Loader2 className="w-3 h-3 animate-spin" /> : <CloudUpload className="w-3 h-3" />}
            Google Drive
          </Button>
          <input ref={fileRef} type="file" accept=".txt,.pdf,.doc,.docx" onChange={handleFile} className="hidden" />
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}
            className="gap-1.5 h-8 text-[11px] rounded-lg border-blue-200 text-blue-700 hover:bg-blue-50">
            <Upload className="w-3 h-3" />
            העלה קובץ (PDF/TXT/Word)
          </Button>
          <div className="flex-1" />
          <Button type="button" size="sm" onClick={handleSave} disabled={saving} className="gap-1.5 h-8 text-[11px] rounded-lg">
            {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
            {saving ? 'שומר...' : 'שמור'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

// ── Single template card ─────────────────────────────────────────────────────
const TemplateCard = ({ template, onDeleted, onUpdated }: {
  template: Template;
  onDeleted: (id: string) => void;
  onUpdated: (t: Template) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    const { error } = await supabase.from('therapist_templates').delete().eq('id', template.id);
    if (error) { showError('שגיאה במחיקה'); setDeleting(false); return; }
    showSuccess('התבנית נמחקה');
    onDeleted(template.id);
  };

  if (editing) {
    return (
      <TemplateForm
        type={template.type}
        childId={template.child_id || ''}
        editing={template}
        onSaved={updated => { onUpdated(updated); setEditing(false); }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const preview = template.content.slice(0, 140);
  const hasMore = template.content.length > 140;

  return (
    <Card className="rounded-2xl border border-slate-100 bg-white hover:shadow-md transition-shadow">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <File className="w-4 h-4 text-primary shrink-0" />
            <span className="font-semibold text-slate-800 text-sm truncate">{template.name}</span>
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
          {expanded ? template.content : preview}{!expanded && hasMore && '...'}
        </p>
        {hasMore && (
          <button onClick={() => setExpanded(v => !v)} className="text-[10px] text-primary underline underline-offset-2">
            {expanded ? 'הצג פחות' : 'הצג תוכן מלא'}
          </button>
        )}
        <p className="text-[9px] text-slate-300 pt-1">{new Date(template.created_at).toLocaleDateString('he-IL')}</p>
      </CardContent>
    </Card>
  );
};

// ── Section for one type ─────────────────────────────────────────────────────
const TypeSection = ({ type, childId, label, icon: Icon, accentClass }: {
  type: TemplateType;
  childId: string;
  label: string;
  icon: React.ElementType;
  accentClass: string;
}) => {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('therapist_templates')
        .select('*')
        .eq('type', type)
        .eq('child_id', childId)
        .order('created_at', { ascending: false });
      if (error) {
        showError('שגיאה בטעינת התבניות: ' + error.message);
      } else {
        setTemplates(data || []);
      }
      setLoading(false);
    };
    load();
  }, [type, childId]);

  return (
    <div className="space-y-3">
      {/* Section header */}
      <div className={`flex items-center justify-between p-3 rounded-xl ${accentClass}`}>
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4" />
          <span className="font-bold text-sm">{label}</span>
          {templates.length > 0 && (
            <span className="text-[10px] bg-white/50 px-1.5 py-0.5 rounded-full font-medium">{templates.length}</span>
          )}
        </div>
        <Button size="sm" variant="ghost" onClick={() => setShowForm(v => !v)}
          className="h-7 text-[11px] gap-1 bg-white/50 hover:bg-white rounded-lg px-2">
          {showForm ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          {showForm ? 'ביטול' : 'הוסף'}
        </Button>
      </div>

      {showForm && (
        <TemplateForm
          type={type}
          childId={childId}
          onSaved={t => { setTemplates(prev => [t, ...prev]); setShowForm(false); }}
          onCancel={() => setShowForm(false)}
        />
      )}

      {loading ? (
        <div className="flex items-center justify-center py-6 text-slate-400 gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /><span className="text-xs">טוען...</span>
        </div>
      ) : templates.length === 0 && !showForm ? (
        <div className="flex flex-col items-center py-8 text-slate-400 gap-2 border-2 border-dashed border-slate-100 rounded-xl bg-slate-50/50">
          <FolderOpen className="w-7 h-7 opacity-30" />
          <p className="text-xs text-slate-400">אין תבניות ספציפיות לילד זה</p>
          <p className="text-[10px] text-slate-300">לחץ "הוסף" להוספת תבנית ייחודית</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {templates.map(t => (
            <TemplateCard
              key={t.id}
              template={t}
              onDeleted={id => setTemplates(prev => prev.filter(x => x.id !== id))}
              onUpdated={updated => setTemplates(prev => prev.map(x => x.id === updated.id ? updated : x))}
            />
          ))}
        </div>
      )}
    </div>
  );
};

// ── Main component ───────────────────────────────────────────────────────────
interface ChildTemplatesProps {
  childId: string;
  childName: string;
}

const ChildTemplates = ({ childId, childName }: ChildTemplatesProps) => {
  return (
    <div className="space-y-6">
      {/* Info banner */}
      <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-2xl p-4">
        <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
        <div className="text-xs text-blue-700 leading-relaxed">
          <strong>תבניות ספציפיות ל{childName}:</strong> כאן ניתן להעלות טפסים ייחודיים למסגרת שבה {childName} לומד/ת
          (למשל: טופס ועדת השמה, טופס קופת חולים, דוח לבית ספר).
          בעת יצירת תל"א או סיכום — התבניות כאן יופיעו ראשונות ברשימת הבחירה.
        </div>
      </div>

      {/* IEP templates */}
      <TypeSection
        type="iep"
        childId={childId}
        label='תבניות תל"א (תוכנית לימודים אישית)'
        icon={FileText}
        accentClass="bg-indigo-50 border border-indigo-100 text-indigo-800"
      />

      <div className="border-t border-slate-100" />

      {/* Summary templates */}
      <TypeSection
        type="summary"
        childId={childId}
        label="תבניות סיכום טיפול"
        icon={ClipboardList}
        accentClass="bg-emerald-50 border border-emerald-100 text-emerald-800"
      />
    </div>
  );
};

export default ChildTemplates;
