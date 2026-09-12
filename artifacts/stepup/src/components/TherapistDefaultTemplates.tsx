"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FileText, ClipboardList, Save, Loader2, FileCog, Info } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

type DefaultType = 'iep_default' | 'summary_default';

interface DefaultRow {
  id: string;
  type: DefaultType;
  template: string;
  instructions: string;
}

const DEFAULT_TITLE: Record<DefaultType, string> = {
  iep_default: 'ברירת מחדל - תל"א',
  summary_default: 'ברירת מחדל - סיכום',
};

// Parses the JSON stored in therapist_templates.content for a default row.
const parseDefaultContent = (raw: unknown): { template: string; instructions: string } => {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return {
        template: parsed?.template || '',
        instructions: parsed?.instructions || '',
      };
    } catch {
      return { template: raw, instructions: '' };
    }
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    return {
      template: (obj.template as string) || '',
      instructions: (obj.instructions as string) || '',
    };
  }
  return { template: '', instructions: '' };
};

const DefaultSection = ({
  type,
  label,
  icon: Icon,
  accentClass,
  state,
  setState,
}: {
  type: DefaultType;
  label: string;
  icon: React.ElementType;
  accentClass: string;
  state: { template: string; instructions: string };
  setState: (s: { template: string; instructions: string }) => void;
}) => {
  return (
    <div className="space-y-3">
      <div className={`flex items-center gap-2 p-3 rounded-xl ${accentClass}`}>
        <Icon className="w-4 h-4" />
        <span className="font-bold text-sm">{label}</span>
      </div>
      <div className="space-y-1">
        <Label className="text-xs text-slate-500">מבנה התבנית (השלד שהמערכת החכמה תמלא)</Label>
        <Textarea
          value={state.template}
          onChange={(e) => setState({ ...state, template: e.target.value })}
          placeholder="הדבק כאן את מבנה הטופס הריק. אם תושאר ריקה, תשמש ברירת מחדל מובנית."
          className="bg-slate-50 min-h-[120px] rounded-xl text-xs"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs text-slate-500">הנחיות קבועות למערכת החכמה (סגנון, דגשים, מבנה)</Label>
        <Textarea
          value={state.instructions}
          onChange={(e) => setState({ ...state, instructions: e.target.value })}
          placeholder="למשל: כתוב בלשון מקצועית, התמקד בתפקוד יומיומי, השתמש במונחים מקובלים..."
          className="bg-slate-50 min-h-[80px] rounded-xl text-xs"
        />
      </div>
    </div>
  );
};

const TherapistDefaultTemplates = () => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<Record<DefaultType, DefaultRow | null>>({
    iep_default: null,
    summary_default: null,
  });
  const [iep, setIep] = useState({ template: '', instructions: '' });
  const [summary, setSummary] = useState({ template: '', instructions: '' });

  useEffect(() => {
    if (!open) return;
    const load = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('therapist_templates')
          .select('*')
          .in('type', ['iep_default', 'summary_default'])
          .is('child_id', null);
        if (error) throw error;

        const next: Record<DefaultType, DefaultRow | null> = {
          iep_default: null,
          summary_default: null,
        };
        for (const r of data || []) {
          const parsed = parseDefaultContent(r.content);
          next[r.type as DefaultType] = {
            id: r.id,
            type: r.type,
            template: parsed.template,
            instructions: parsed.instructions,
          };
        }
        setRows(next);
        setIep({
          template: next.iep_default?.template || '',
          instructions: next.iep_default?.instructions || '',
        });
        setSummary({
          template: next.summary_default?.template || '',
          instructions: next.summary_default?.instructions || '',
        });
      } catch (err: any) {
        showError('שגיאה בטעינת ברירות המחדל: ' + (err.message || ''));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [open]);

  const saveOne = async (
    type: DefaultType,
    existing: DefaultRow | null,
    value: { template: string; instructions: string },
    userId: string,
  ) => {
    const content = JSON.stringify({
      template: value.template.trim(),
      instructions: value.instructions.trim(),
    });
    if (existing) {
      const { error } = await supabase
        .from('therapist_templates')
        .update({ content })
        .eq('id', existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('therapist_templates')
        .insert([{
          therapist_id: userId,
          child_id: null,
          name: DEFAULT_TITLE[type],
          type,
          content,
        }]);
      if (error) throw error;
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('לא נמצא משתמש מחובר');
      await saveOne('iep_default', rows.iep_default, iep, user.id);
      await saveOne('summary_default', rows.summary_default, summary, user.id);
      showSuccess('ברירות המחדל נשמרו');
      setOpen(false);
    } catch (err: any) {
      showError(err.message || 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5 h-11">
          <FileCog className="w-5 h-5" />
          תבניות ברירת מחדל
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px] w-[95vw] max-h-[90vh] overflow-y-auto p-4 md:p-6" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-lg md:text-xl lg:text-2xl font-bold text-right flex items-center gap-2">
            <FileCog className="text-primary w-4 h-4 md:w-5 md:h-5 lg:w-6 lg:h-6" />
            תבניות והנחיות ברירת מחדל
          </DialogTitle>
          <DialogDescription className="text-right text-xs md:text-sm">
            תבניות אלו ישמשו אוטומטית בכל יצירת תל"א או סיכום, אלא אם נבחרה תבנית ספציפית לילד.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-slate-400 gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /><span className="text-sm">טוען...</span>
          </div>
        ) : (
          <div className="space-y-5 pt-4">
            <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-2xl p-3">
              <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
              <div className="text-[11px] text-blue-700 leading-relaxed">
                סדר העדיפות בעת יצירה: תבנית ספציפית לילד ← תבנית ברירת מחדל זו ← ברירת המחדל המובנית של המערכת.
              </div>
            </div>

            <DefaultSection
              type="iep_default"
              label='תל"א (תוכנית לימודים אישית)'
              icon={FileText}
              accentClass="bg-indigo-50 border border-indigo-100 text-indigo-800"
              state={iep}
              setState={setIep}
            />

            <div className="border-t border-slate-100" />

            <DefaultSection
              type="summary_default"
              label="סיכום טיפול"
              icon={ClipboardList}
              accentClass="bg-emerald-50 border border-emerald-100 text-emerald-800"
              state={summary}
              setState={setSummary}
            />

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button onClick={handleSave} className="flex-1 h-11 md:h-12 gap-2 order-1 sm:order-2 text-sm md:text-base" disabled={saving}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {saving ? "שומר..." : "שמור ברירות מחדל"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="flex-1 h-11 md:h-12 order-2 sm:order-1 text-sm md:text-base">
                ביטול
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default TherapistDefaultTemplates;
