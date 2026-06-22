"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
import { GOAL_BANK } from '@/utils/goal-bank';

interface SmartGeneratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  childName: string;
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
  parent_snapshot: 'שווח (עדכון להורים)'
};

const typeToEdge: Record<string, string> = {
  iep: 'initial_iep',
  summary: 'progress_check',
  report: 'progress_check',
  parent_snapshot: 'progress_check',
};

const SmartGeneratorDialog = ({ open, onOpenChange, childName, type, initialData, profession }: SmartGeneratorDialogProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [draft, setDraft] = useState('');
  const [userInstructions, setUserInstructions] = useState('');
  const [step, setStep] = useState<'setup' | 'review'>('setup');
  const [lastGenerated, setLastGenerated] = useState<number>(0);

  const handleGenerate = async () => {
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
    
    try {
      let activeGoalBank = GOAL_BANK;
      if (profession) {
        const { fetchGoalBankFromDB } = await import('@/utils/goal-bank');
        activeGoalBank = await fetchGoalBankFromDB(supabase, profession);
      }

      const { data, error } = await supabase.functions.invoke('generate-smart-content', {
        body: { 
          type: typeToEdge[type] || type, 
          childId: initialData.child.id,
          profession: profession || undefined,
          therapistNotes: userInstructions || undefined,
          goalBank: activeGoalBank,
          force: true, // Frontend generates on button click, so we force past the edge function soft block
        }
      });

      if (error) throw error;

      if (data?.alreadyExists) {
        throw new Error(data.message || "דוח זה כבר הופק בעבר");
      }

      const result = data?.data;

      if (!result) {
        throw new Error(data?.error || "לא התקבלו נתונים מהשרת (מבנה לא תקין)");
      }

      let formattedText = '';
      
      if (type === 'iep' && result.goals) {
        formattedText = `
${result.title || typeLabels[type]} - ${childName}
--------------------------------
תמצית קלינית:
${result.summary || ''}

מטרות שנתיות:
${result.goals.map((g: any, i: number) => `${i + 1}. ${g.description || g}
   אינדיקטורים: ${(g.indicators || []).join(', ')}
   אסטרטגיות: ${(g.strategies || []).join(', ')}
`).join('\n')}

המלצות:
${(result.recommendations || []).map((r: string) => `• ${r}`).join('\n')}
        `.trim();
      } else if ((type === 'summary' || type === 'report' || type === 'parent_snapshot') && result.goal_analysis) {
        formattedText = `
${result.title || typeLabels[type]} - ${childName}
--------------------------------
סטטוס כללי: ${result.overall_status || 'במגמת שיפור'}

ניתוח מטרות:
${result.goal_analysis.map((ga: any) => `• ${ga.goal_description || ''}
   סטטוס: ${ga.status || ''}
   ראיות: ${ga.evidence || ''}
   המלצה: ${ga.recommendation || ''}
`).join('\n')}

מגמות:
${(result.trends || []).map((t: string) => `• ${t}`).join('\n')}

המלצות להמשך:
${(result.recommendations || []).map((r: string) => `• ${r}`).join('\n')}
        `.trim();
      } else {
        formattedText = result.summary || result.answer || JSON.stringify(result, null, 2);
      }
      
      setDraft(formattedText);
      setStep('review');
      setLastGenerated(Date.now());
      showSuccess("הטיוטה נוצרה בהצלחה");
    } catch (error: any) {
      console.error("Smart generation error:", error);
      showError(error.message || "שגיאה בתקשורת עם שרת המערכת");
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrint = async () => {
    const filename = `${typeLabels[type]}_${childName}.pdf`;
    await generatePDF(type as any, { ...initialData, summaryText: draft }, filename, childName);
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
              
              <Button
                onClick={handleGenerate}
                className="w-full h-12 md:h-14 text-base md:text-lg gap-2 shadow-lg shadow-primary/20 rounded-2xl"
                disabled={isGenerating}
              >
                {isGenerating ? <Loader2 className="w-4 h-4 md:w-5 md:h-5 animate-spin" /> : <Wand2 className="w-4 h-4 md:w-5 md:h-5" />}
                {isGenerating ? "מנתח נתונים ומנסח טיוטה..." : "צור טיוטה חכמה"}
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