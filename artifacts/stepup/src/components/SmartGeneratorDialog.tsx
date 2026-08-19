"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { 
  Sparkles, 
  Wand2, 
  Printer, 
  Loader2, 
  MessageSquareQuote, 
  CheckCircle2,
  FileSearch,
  ShieldCheck,
  History
} from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { generatePDF } from '@/utils/pdf';
import { supabase } from '@/lib/supabase';
import { invokeSmartContentAsync, resumePendingJob, getPendingJob, type GenerationStage } from '@/lib/smartContent';
import GenerationProgress from '@/components/GenerationProgress';
import { GOAL_BANK } from '@/utils/goal-bank';
// Per-child smart defaults (last used template + instructions), kept locally.
// Shared with the one-click תל"א flow in OnboardingWizard.
import { loadGenPrefs as loadPrefs, saveGenPrefs as savePrefs } from '@/utils/gen-prefs';
import { IEP_PERIOD_LABELS, IEP_PERIOD_ORDER, inferIepPeriod, type IepPeriod } from '@/utils/iep-period';

interface SmartGeneratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  childName: string;
  childId?: string;
  type: 'iep' | 'summary' | 'report' | 'parent_snapshot';
  initialData: {
    child: any;
    sessions: any[];
  };
  profession?: string;
}

const typeLabels = {
  iep: 'תוכנית לימודים אישית (תל"א)',
  summary: 'סיכום טיפול תקופתי',
  report: 'דוח התקדמות מקצועי',
  parent_snapshot: 'דוח (עדכון להורים)'
};

const typeToEdge: Record<string, string> = {
  iep: 'initial_iep',
  summary: 'progress_check',
  report: 'progress_check',
  parent_snapshot: 'progress_check',
};

const SmartGeneratorDialog = ({ open, onOpenChange, childName, childId, type, initialData, profession }: SmartGeneratorDialogProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStage, setGenStage] = useState<GenerationStage>('starting');
  const [draft, setDraft] = useState('');
  const [generatedContent, setGeneratedContent] = useState<any>(null);
  const [userInstructions, setUserInstructions] = useState('');
  const [step, setStep] = useState<'setup' | 'review'>('setup');
  const [lastGenerated, setLastGenerated] = useState<number>(0);

  const [templates, setTemplates] = useState<any[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('default');
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const isGoogleDriveConfigured = !!(import.meta.env.VITE_GOOGLE_CLIENT_ID && import.meta.env.VITE_GOOGLE_API_KEY);
  const [showNewTemplateForm, setShowNewTemplateForm] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateContent, setNewTemplateContent] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [isImportingGDrive, setIsImportingGDrive] = useState(false);
  const [saveForChildOnly, setSaveForChildOnly] = useState(true);

  // תל"א period (מועד): max 3 plans per school year — one per period.
  const [period, setPeriod] = useState<IepPeriod>(inferIepPeriod());

  useEffect(() => {
    if (!open) return;
    const resolvedChildId = childId || initialData?.child?.id;

    setDraft('');
    setGeneratedContent(null);
    setStep('setup');
    setShowNewTemplateForm(false);
    setNewTemplateName('');
    setNewTemplateContent('');
    setSaveForChildOnly(true);
    setPeriod(inferIepPeriod());

    // Smart defaults: restore the last template + instructions used for this child+type.
    const prefs = resolvedChildId ? loadPrefs(resolvedChildId, type) : {};
    setUserInstructions(prefs.instructions || '');
    setSelectedTemplateId('default');
    fetchTemplates().then((list) => {
      if (prefs.templateId && (list || []).some((t: any) => t.id === prefs.templateId)) {
        setSelectedTemplateId(prefs.templateId);
      }
    });

    // Resume an in-flight generation (dialog reopened / page refreshed mid-run).
    const edgeType = typeToEdge[type] || type;
    if (resolvedChildId && getPendingJob(resolvedChildId, edgeType)) {
      setIsGenerating(true);
      setGenStage('collecting');
      resumePendingJob(resolvedChildId, edgeType, setGenStage)
        .then((res) => {
          if (!res) return;
          if (res.error) throw res.error;
          handleGenerationResult(res.data);
        })
        .catch((error: any) => {
          console.error('Smart generation resume error:', error);
          showError(error?.message || 'שגיאה ביצירת הדוח');
        })
        .finally(() => setIsGenerating(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, type]);

  const fetchTemplates = async () => {
    setIsLoadingTemplates(true);
    try {
      const resolvedChildId = childId || initialData?.child?.id;
      const templateType = type === 'iep' ? 'iep' : 'summary';

      // Load child-specific templates
      let childSpecific: any[] = [];
      if (resolvedChildId) {
        const { data: childData, error: childError } = await supabase
          .from('therapist_templates')
          .select('*')
          .eq('type', templateType)
          .eq('child_id', resolvedChildId)
          .order('created_at', { ascending: false });
        if (childError) throw childError;
        childSpecific = (childData || []).map(t => ({ ...t, _scope: 'child' }));
      }

      // Load therapist-wide templates (child_id IS NULL)
      const { data: globalData, error: globalError } = await supabase
        .from('therapist_templates')
        .select('*')
        .eq('type', templateType)
        .is('child_id', null)
        .order('created_at', { ascending: false });
      if (globalError) throw globalError;
      const global = (globalData || []).map(t => ({ ...t, _scope: 'global' }));

      // Merge: child-specific first, then global
      const merged = [...childSpecific, ...global];
      setTemplates(merged);
      return merged;
    } catch (e: any) {
      console.error("Failed to fetch templates:", e);
      showError(e.message || "שגיאה בטעינת התבניות");
      return [];
    } finally {
      setIsLoadingTemplates(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!newTemplateName.trim()) {
      showError("אנא הזן שם לתבנית");
      return;
    }
    if (!newTemplateContent.trim()) {
      showError("אנא הזן את תוכן התבנית");
      return;
    }

    setIsSavingTemplate(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("לא נמצא משתמש מחובר");

      const resolvedChildId = childId || initialData?.child?.id;

      const { data, error } = await supabase
        .from('therapist_templates')
        .insert([{
          therapist_id: user.id,
          child_id: (saveForChildOnly && resolvedChildId) ? resolvedChildId : null,
          name: newTemplateName.trim(),
          type: type === 'iep' ? 'iep' : 'summary',
          content: newTemplateContent.trim()
        }])
        .select()
        .single();

      if (error) throw error;

      showSuccess("התבנית נשמרה בהצלחה");
      setTemplates([data, ...templates]);
      setSelectedTemplateId(data.id);
      setShowNewTemplateForm(false);
      setNewTemplateName('');
      setNewTemplateContent('');
    } catch (err: any) {
      console.error("Failed to save template:", err);
      showError(err.message || "שגיאה בשמירת התבנית");
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleGoogleDriveImport = async () => {
    setIsImportingGDrive(true);
    try {
      const { authenticateAndSelectFile, downloadGoogleDriveFile } = await import('@/utils/google-drive');
      await authenticateAndSelectFile(async (selection, accessToken) => {
        try {
          showSuccess(`מייבא את: ${selection.name}`);
          const { textContent } = await downloadGoogleDriveFile(selection.id, selection.mimeType, accessToken);
          if (textContent) {
            setNewTemplateContent(textContent);
            if (!newTemplateName) {
              setNewTemplateName(selection.name.replace(/\.[^/.]+$/, ""));
            }
            showSuccess("התוכן יובא בהצלחה מגוגל דרייב");
          } else {
            showError("לא נמצא טקסט לייבוא בקובץ זה");
          }
        } catch (err: any) {
          console.error("Failed to download file from Google Drive:", err);
          showError(err.message || "שגיאה בהורדת הקובץ מגוגל דרייב");
        } finally {
          setIsImportingGDrive(false);
        }
      }, () => {
        setIsImportingGDrive(false);
      });
    } catch (err: any) {
      console.error("Google Drive auth error:", err);
      showError(err.message || "שגיאה בחיבור לגוגל דרייב");
      setIsImportingGDrive(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!newTemplateName) {
      setNewTemplateName(file.name.replace(/\.[^/.]+$/, ""));
    }

    if (file.name.endsWith('.txt')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        setNewTemplateContent(text || '');
        showSuccess("קובץ הטקסט נטען בהצלחה");
      };
      reader.readAsText(file);
    } else if (file.name.endsWith('.pdf')) {
      showSuccess("מפענח את קובץ ה-PDF...");
      try {
        const { extractTextFromPdfBlob } = await import('@/utils/google-drive');
        const text = await extractTextFromPdfBlob(file);
        if (text) {
          setNewTemplateContent(text);
          showSuccess("קובץ ה-PDF פוענח בהצלחה");
        } else {
          showError("לא ניתן היה לחלץ טקסט מקובץ ה-PDF");
        }
      } catch (err: any) {
        console.error("PDF parsing error:", err);
        showError("שגיאה בפענוח ה-PDF. וודא שהקובץ אינו סרוק כתמונה בלבד.");
      }
    } else if (file.name.endsWith('.docx') || file.name.endsWith('.doc')) {
      showSuccess("מפענח את קובץ ה-Word...");
      const reader = new FileReader();
      reader.onload = async (event) => {
        const arrayBuffer = event.target?.result as ArrayBuffer;
        try {
          if (file.name.endsWith('.docx')) {
            const mammoth = await import('mammoth');
            const result = await mammoth.extractRawText({ arrayBuffer });
            const text = result.value;
            if (text) {
              setNewTemplateContent(text);
              showSuccess("קובץ ה-Word פוענח בהצלחה");
            } else {
              showError("לא נמצא טקסט לפענוח בקובץ ה-Word");
            }
          } else {
            // It's a .doc file, use our custom binary parser
            const { extractTextFromDocBinary } = await import('@/utils/doc-extractor');
            const text = extractTextFromDocBinary(arrayBuffer);
            if (text.trim().length > 10) {
              setNewTemplateContent(text);
              showSuccess("קובץ ה-Word (.doc) פוענח בהצלחה");
            } else {
              showError("לא נמצא טקסט קריא בקובץ ה-Word (.doc)");
            }
          }
        } catch (err: any) {
          console.error("Word parsing error:", err);
          showError(`שגיאה בפענוח קובץ ה-Word: ${err?.message || err}`);
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      showError("פורמט קובץ לא נתמך. אנא העלה קובץ PDF, TXT או Word בלבד.");
    }
  };

  // Shared between a fresh generation and a resumed job: formats the server
  // payload into an editable draft and moves the dialog to the review step.
  const handleGenerationResult = (data: any) => {
    if (data?.alreadyExists) {
      throw new Error(data.message || "דוח זה כבר הופק בעבר");
    }

    const result = data?.data;

    if (!result) {
      throw new Error(data?.error || "לא התקבלו נתונים מהשרת (מבנה לא תקין)");
    }

    let formattedText = '';
    const strengthsText = Array.isArray(result.strengths_and_successes) &&
      result.strengths_and_successes.length > 0
      ? `\nחוזקות והצלחות:\n${result.strengths_and_successes
          .map((s: string) => `• ${s}`)
          .join('\n')}\n`
      : '';

    if (type === 'iep' && result.goals) {
        formattedText = `
${result.title || typeLabels[type]} - ${childName}${result.school_year ? ` (שנת לימודים ${result.school_year})` : ''}
--------------------------------
רקע ותקציר:
${result.summary || ''}
${strengthsText}
${result.present_level ? `תפקוד נוכחי לפי תחומים:\n${result.present_level}\n` : ''}
מטרות שנתיות:
${result.goals.map((g: any, i: number) => `${i + 1}. ${g.description || g}
   אינדיקטורים: ${(g.indicators || []).join(', ')}
   אסטרטגיות: ${(g.strategies || []).join(', ')}
`).join('\n')}

המלצות מקצועיות:
${(result.recommendations || []).map((r: string) => `• ${r}`).join('\n')}
${(result.parent_recommendations && result.parent_recommendations.length > 0)
  ? `\nהמלצות להורים/בית:\n${result.parent_recommendations.map((r: string) => `• ${r}`).join('\n')}`
  : ''}
        `.trim();
      } else if ((type === 'summary' || type === 'report' || type === 'parent_snapshot') && result.goal_analysis) {
        let sectionsText = '';
        if (result.sections && typeof result.sections === 'object') {
          sectionsText = '\n\n' + Object.entries(result.sections)
            .map(([sectionName, paragraph]) => `${sectionName}:\n${paragraph}`)
            .join('\n\n');
        }

        formattedText = `
${result.title || typeLabels[type]} - ${childName}
--------------------------------
סטטוס כללי: ${result.overall_status || 'במגמת שיפור'}
${strengthsText}
ניתוח מטרות:
${result.goal_analysis.map((ga: any) => `• ${ga.goal_description || ''}
   סטטוס: ${ga.status || ''}
   ראיות: ${ga.evidence || ''}
   המלצה: ${ga.recommendation || ''}
`).join('\n')}

מגמות:
${(result.trends || []).map((t: string) => `• ${t}`).join('\n')}

המלצות להמשך:
${(result.recommendations || []).map((r: string) => `• ${r}`).join('\n')}${sectionsText}
        `.trim();
      } else {
        formattedText = result.summary || result.answer || JSON.stringify(result, null, 2);
      }

    setDraft(formattedText);
    setGeneratedContent(result);
    setStep('review');
    setLastGenerated(Date.now());
    showSuccess("הטיוטה נוצרה בהצלחה");
  };

  const handleGenerate = async () => {
    if (isGenerating) return; // double-click guard (server also dedupes per child+type)

    const now = Date.now();
    if (now - lastGenerated < 10000) {
      showError("אנא המתן 10 שניות בין בקשות");
      return;
    }

    if (!initialData.child?.id) {
      showError("חסר מזהה מטופל");
      return;
    }

    setIsGenerating(true);
    setGenStage('starting');

    try {
      let activeGoalBank = GOAL_BANK;
      if (profession) {
        const { fetchGoalBankFromDB } = await import('@/utils/goal-bank');
        activeGoalBank = await fetchGoalBankFromDB(supabase, profession);
      }

      let customTemplateContent: string | undefined = undefined;
      if (selectedTemplateId !== 'default') {
        const selected = templates.find(t => t.id === selectedTemplateId);
        if (selected) {
          customTemplateContent = selected.content;
        }
      }

      // Remember this child's defaults for next time.
      savePrefs(initialData.child.id, type, {
        templateId: selectedTemplateId !== 'default' ? selectedTemplateId : undefined,
        instructions: userInstructions || undefined,
      });

      // Runs as a background job on the server with stage polling — survives
      // proxy timeouts, page refreshes and double-clicks on long AI calls.
      const { data, error } = await invokeSmartContentAsync(
        {
          type: typeToEdge[type] || type,
          childId: initialData.child.id,
          profession: profession || undefined,
          therapistNotes: userInstructions || undefined,
          goalBank: activeGoalBank,
          force: true, // Frontend generates on button click, so we force past the server soft block
          customTemplateContent,
          // Period only applies to תל"א generation (3-per-year limit).
          ...(type === 'iep' ? { period } : {}),
        },
        { onStage: setGenStage },
      );

      if (error) throw error;
      handleGenerationResult(data);
    } catch (error: any) {
      console.error("Smart generation error:", error);
      showError(error.message || "שגיאה בתקשורת עם שרת המערכת");
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrint = async () => {
    const filename = `${typeLabels[type]}_${childName}.pdf`;
    if (type === 'iep' && generatedContent) {
      const child = initialData?.child;
      await generatePDF(
        'iep',
        {
          childName,
          age: child?.age,
          diagnosis: child?.diagnosis,
          school_year: generatedContent.school_year,
          summary: generatedContent.summary,
          strengths_and_successes: generatedContent.strengths_and_successes,
          present_level: generatedContent.present_level,
          goals: generatedContent.goals,
          recommendations: generatedContent.recommendations,
          parent_recommendations: generatedContent.parent_recommendations,
        },
        filename,
        childName,
      );
    } else {
      await generatePDF(
        type as any,
        {
          ...initialData,
          summaryText: draft,
          strengths_and_successes: generatedContent?.strengths_and_successes,
        },
        filename,
        childName,
      );
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[750px] w-[95vw] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
          <DialogHeader>
            <DialogTitle className="text-xl md:text-2xl font-bold flex items-center gap-2">
              <Sparkles className="text-primary w-5 h-5 md:w-6 md:h-6" />
              עוזר מקצועי: {typeLabels[type]}
            </DialogTitle>
            <DialogDescription className="text-right text-xs md:text-sm">
              המערכת מנתחת {initialData.sessions.length} מפגשים מתועדים ואת הפרופיל התפקודי של {childName}
              {profession ? ` בהתאם לתחום ${profession}` : ''}.
            </DialogDescription>
          </DialogHeader>

          {step === 'setup' ? (
            <div className="space-y-4 md:space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
                <div className="bg-slate-50 p-3 md:p-4 rounded-2xl border border-slate-100 space-y-2">
                  <h4 className="font-bold text-slate-700 text-[10px] md:text-xs flex items-center gap-2">
                    <FileSearch className="w-3 h-3 text-primary" />
                    נתונים שנכנסים לניתוח:
                  </h4>
                  <ul className="text-[9px] md:text-[10px] text-slate-500 space-y-1">
                    <li>• {initialData.sessions.length} תיעודי מפגשים אחרונים</li>
                    <li>• {initialData.child.yearlyGoals?.length || 0} מטרות שנתיות</li>
                    <li>• ניתוח תחומי תפקוד (Baseline)</li>
                    <li>• חוזקות והתאמות סביבתיות</li>
                  </ul>
                </div>
                <div className="bg-green-50 p-3 md:p-4 rounded-2xl border border-green-100 space-y-2">
                  <h4 className="font-bold text-green-700 text-[10px] md:text-xs flex items-center gap-2">
                    <ShieldCheck className="w-3 h-3" />
                    פרטיות ואבטחה:
                  </h4>
                  <p className="text-[9px] md:text-[10px] text-green-600 leading-relaxed">
                    השם "{childName}" מוחלף בטוקן אנונימי לפני העיבוד. המידע מעובד בשרת מאובטח ואינו משמש לאימון מודלים ציבוריים.
                  </p>
                </div>
              </div>

              {type === 'iep' && (
                <div className="space-y-2 md:space-y-3">
                  <Label className="font-bold text-slate-700 flex items-center gap-2 text-sm md:text-base">
                    תקופת התל"א
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {IEP_PERIOD_ORDER.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPeriod(p)}
                        disabled={isGenerating}
                        className={`px-4 h-9 rounded-xl text-xs md:text-sm font-medium border transition-colors ${
                          period === p
                            ? 'bg-primary text-white border-primary shadow-sm'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-primary/40'
                        }`}
                      >
                        {IEP_PERIOD_LABELS[p]}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] md:text-xs text-slate-400">
                    ניתן להפיק עד 3 תוכניות בשנת לימודים — אחת לכל תקופה (תחילת שנה, אמצע שנה, סוף שנה).
                  </p>
                </div>
              )}

              <div className="space-y-2 md:space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="font-bold text-slate-700 flex items-center gap-2 text-sm md:text-base">
                    בחר תבנית/פורמט דוח
                  </Label>
                  {isLoadingTemplates && (
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> טוען תבניות...
                    </span>
                  )}
                </div>
                <select 
                  value={selectedTemplateId} 
                  disabled={isLoadingTemplates}
                  onChange={(e) => {
                    setSelectedTemplateId(e.target.value);
                    if (e.target.value === 'new') {
                      setShowNewTemplateForm(true);
                    } else {
                      setShowNewTemplateForm(false);
                    }
                  }}
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="default">תבנית המערכת (ברירת מחדל)</option>
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t._scope === 'child' ? `★ ${t.name}` : t.name}
                    </option>
                  ))}
                  <option value="new" className="text-primary font-bold">+ תבנית מותאמת אישית חדשה...</option>
                </select>

                {showNewTemplateForm && (
                  <Card className="p-4 border border-dashed border-primary/20 bg-slate-50/50 rounded-2xl space-y-4 shadow-none">
                    <h5 className="font-bold text-slate-700 text-xs md:text-sm">יצירת תבנית מותאמת אישית חדשה:</h5>
                    
                    <div className="space-y-1">
                      <Label className="text-xs text-slate-500">שם התבנית (למשל: דוח קופת חולים מכבי)</Label>
                      <Input 
                        value={newTemplateName} 
                        onChange={(e) => setNewTemplateName(e.target.value)} 
                        placeholder="הזן שם תבנית..." 
                        className="bg-white border-slate-200 rounded-xl"
                      />
                    </div>

                    {(childId || initialData?.child?.id) && (
                      <div className="flex items-center gap-2 bg-white/50 p-2 rounded-xl border border-slate-100">
                        <input 
                          type="checkbox" 
                          id="save-for-child-only" 
                          checked={saveForChildOnly} 
                          onChange={(e) => setSaveForChildOnly(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
                        />
                        <Label htmlFor="save-for-child-only" className="text-xs text-slate-600 cursor-pointer select-none">
                          שמור תבנית זו עבור {childName} בלבד
                        </Label>
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label className="text-xs text-slate-500">תוכן התבנית (הזן טקסט עם כותרות, או העלה קובץ, או ייבא מגוגל דרייב):</Label>
                      <Textarea 
                        value={newTemplateContent} 
                        onChange={(e) => setNewTemplateContent(e.target.value)} 
                        placeholder="הדבק כאן את מבנה הטופס הריק או הדוגמה..."
                        className="bg-white border-slate-200 min-h-[120px] rounded-xl text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <div className="flex gap-2">
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm" 
                          onClick={handleGoogleDriveImport}
                          className={`gap-1.5 h-8 text-[11px] rounded-lg border-green-200 text-green-700 hover:bg-green-50 ${!isGoogleDriveConfigured ? 'opacity-50 cursor-not-allowed' : ''}`}
                          disabled={isImportingGDrive || !isGoogleDriveConfigured}
                          title={!isGoogleDriveConfigured ? "חיבור ל-Google Drive לא מוגדר במערכת" : "ייבוא מ-Google Drive"}
                        >
                          ייבוא מ-Google Drive
                        </Button>

                        <div className="relative">
                          <input 
                            type="file" 
                            id="template-file-upload" 
                            accept=".txt,.pdf,.doc,.docx" 
                            onChange={handleFileUpload} 
                            className="hidden" 
                          />
                          <Button 
                            type="button" 
                            variant="outline" 
                            size="sm" 
                            onClick={() => document.getElementById('template-file-upload')?.click()}
                            className="gap-1.5 h-8 text-[11px] rounded-lg border-blue-200 text-blue-700 hover:bg-blue-50"
                          >
                            העלה קובץ (PDF/TXT)
                          </Button>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <Button 
                          type="button" 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => {
                            setShowNewTemplateForm(false);
                            setSelectedTemplateId('default');
                          }}
                          className="h-8 text-[11px] rounded-lg"
                        >
                          ביטול
                        </Button>
                        <Button 
                          type="button" 
                          size="sm" 
                          onClick={handleSaveTemplate}
                          className="h-8 text-[11px] rounded-lg"
                          disabled={isSavingTemplate}
                        >
                          {isSavingTemplate ? "שומר..." : "שמור תבנית"}
                        </Button>
                      </div>
                    </div>
                  </Card>
                )}
              </div>

              <div className="space-y-2 md:space-y-3">
                <Label className="font-bold text-slate-700 flex items-center gap-2 text-sm md:text-base">
                  <MessageSquareQuote className="w-4 h-4 text-primary" />
                  הנחיות ספציפיות למערכת (אופציונלי)
                </Label>
                <Textarea
                  placeholder="למשל: 'שים דגש על השיפור במוטוריקה עדינה' או 'ציין שהילד זקוק ליותר הפסקות תנועה'..."
                  value={userInstructions}
                  onChange={(e) => setUserInstructions(e.target.value)}
                  className="bg-slate-50 border-slate-200 min-h-[100px] md:min-h-[120px] rounded-2xl text-sm"
                />
              </div>
              
              {isGenerating && <GenerationProgress stage={genStage} />}

              <Button
                onClick={handleGenerate}
                className="w-full h-12 md:h-14 text-base md:text-lg gap-2 shadow-lg shadow-primary/20 rounded-2xl"
                disabled={isGenerating}
              >
                {isGenerating ? <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin" /> : <Wand2 className="w-4 h-4 md:w-5 md:h-5" />}
                {isGenerating ? "יוצר טיוטה חכמה..." : "צור טיוטה חכמה"}
              </Button>
            </div>
          ) : (
            <div className="space-y-4 md:space-y-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="font-bold text-slate-700 text-sm md:text-base">טיוטה לעריכה ואישור:</Label>
                  <div className="flex items-center gap-2 md:gap-3">
                    <span className="text-[9px] md:text-[10px] text-green-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> ניתוח נתונים הושלם
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => setStep('setup')} className="h-6 md:h-7 text-[9px] md:text-[10px] gap-1">
                      <History className="w-3 h-3" /> ערוך הנחיות מחדש
                    </Button>
                  </div>
                </div>
                <Textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="min-h-[300px] md:min-h-[400px] bg-slate-50 border-slate-200 rounded-2xl leading-relaxed text-xs md:text-sm font-sans"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button onClick={handlePrint} className="flex-1 h-11 md:h-12 gap-2 rounded-xl shadow-lg shadow-primary/10 text-sm md:text-base">
                  <Printer className="w-4 h-4" />
                  הפק PDF רשמי
                </Button>
                <Button variant="outline" onClick={() => onOpenChange(false)} className="h-11 md:h-12 rounded-xl text-sm md:text-base">
                  סגור ללא שמירה
                </Button>
              </div>
              <p className="text-[9px] md:text-[10px] text-slate-400 text-center">
                שים לב: הטיוטה נוצרה על ידי מערכת חכמה. יש לעבור עליה ולוודא דיוק מקצועי לפני ההדפסה.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SmartGeneratorDialog;