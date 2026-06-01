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
import { anonymizeChildData } from '@/utils/privacy';
import { supabase } from '@/lib/supabase';

interface SmartGeneratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  childName: string;
  type: 'iep' | 'summary' | 'report' | 'parent_snapshot';
  initialData: {
    child: any;
    sessions: any[];
  };
}

const SmartGeneratorDialog = ({ open, onOpenChange, childName, type, initialData }: SmartGeneratorDialogProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [draft, setDraft] = useState('');
  const [userInstructions, setUserInstructions] = useState('');
  const [step, setStep] = useState<'setup' | 'review'>('setup');
  const [lastGenerated, setLastGenerated] = useState<number>(0);

  const typeLabels = {
    iep: 'תוכנית לימודים אישית (תל"א)',
    summary: 'סיכום טיפול תקופתי',
    report: 'דוח התקדמות מקצועי',
    parent_snapshot: 'עדכון להורים'
  };

  const handleGenerate = async () => {
    const now = Date.now();
    if (now - lastGenerated < 10000) {
      showError("אנא המתן 10 שניות בין בקשות");
      return;
    }

    setIsGenerating(true);
    
    const clinicalContext = {
      reportType: type,
      patientProfile: {
        age: initialData.child.age,
        diagnosis: initialData.child.diagnosis,
        functionalBaseline: {
          sensory: initialData.child.sensoryStatus,
          motorGross: initialData.child.motorGrossStatus,
          motorFine: initialData.child.motorFineStatus,
          social: initialData.child.socialStatus,
          cognitive: initialData.child.cognitiveStatus,
          adl: initialData.child.adlStatus
        }
      },
      yearlyGoals: initialData.child.yearlyGoals,
      recentSessions: initialData.sessions?.slice(0, 15).map((s: any) => ({
        date: s.date,
        observations: s.observations
      })),
      therapistNotes: userInstructions
    };

    const safeData = anonymizeChildData(initialData.child, clinicalContext);

    try {
      const { data, error } = await supabase.functions.invoke('generate-smart-content', {
        body: { type, clinicalData: safeData }
      });

      if (error) throw error;

      const formattedText = `
${data.title || typeLabels[type]} - ${childName}
--------------------------------
תמצית קלינית ומגמות:
${data.summary}

ניתוח תחומי תפקוד:
${data.analysis}

המלצות יישומיות להמשך טיפול:
${data.recommendations?.map((r: string) => `• ${r}`).join('\n') || ''}

סטטוס התקדמות מול מטרות תל"א: ${data.goals_status || 'במגמת שיפור'}
      `.trim();
      
      setDraft(formattedText);
      setStep('review');
      setLastGenerated(Date.now());
      showSuccess("הטיוטה נוצרה בהצלחה");
    } catch (error: any) {
      showError("שגיאה בתקשורת עם שרת המערכת");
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
      <DialogContent className="sm:max-w-[750px] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-6 md:p-8 space-y-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold flex items-center gap-2">
              <Sparkles className="text-primary w-6 h-6" />
              עוזר מקצועי חכם: {typeLabels[type]}
            </DialogTitle>
            <DialogDescription className="text-right">
              המערכת מנתחת {initialData.sessions.length} מפגשים מתועדים ואת הפרופיל התפקודי של {childName}.
            </DialogDescription>
          </DialogHeader>

          {step === 'setup' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2">
                  <h4 className="font-bold text-slate-700 text-xs flex items-center gap-2">
                    <FileSearch className="w-3 h-3 text-primary" />
                    נתונים שנכנסים לניתוח:
                  </h4>
                  <ul className="text-[10px] text-slate-500 space-y-1">
                    <li>• {initialData.sessions.length} תיעודי מפגשים אחרונים</li>
                    <li>• {initialData.child.yearlyGoals.length} מטרות שנתיות</li>
                    <li>• ניתוח תחומי תפקוד (Baseline)</li>
                    <li>• חוזקות והתאמות סביבתיות</li>
                  </ul>
                </div>
                <div className="bg-green-50 p-4 rounded-2xl border border-green-100 space-y-2">
                  <h4 className="font-bold text-green-700 text-xs flex items-center gap-2">
                    <ShieldCheck className="w-3 h-3" />
                    פרטיות ואבטחה:
                  </h4>
                  <p className="text-[10px] text-green-600 leading-relaxed">
                    השם "{childName}" מוחלף בטוקן אנונימי לפני השליחה. המידע מעובד בשרת מאובטח ואינו משמש לאימון מודלים ציבוריים.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <Label className="font-bold text-slate-700 flex items-center gap-2">
                  <MessageSquareQuote className="w-4 h-4 text-primary" />
                  הנחיות ספציפיות למערכת (אופציונלי)
                </Label>
                <Textarea 
                  placeholder="למשל: 'שים דגש על השיפור במוטוריקה עדינה' או 'ציין שהילד זקוק ליותר הפסקות תנועה'..."
                  value={userInstructions}
                  onChange={(e) => setUserInstructions(e.target.value)}
                  className="bg-slate-50 border-slate-200 min-h-[120px] rounded-2xl text-sm"
                />
              </div>
              
              <Button 
                onClick={handleGenerate} 
                className="w-full h-14 text-lg gap-2 shadow-lg shadow-primary/20 rounded-2xl"
                disabled={isGenerating}
              >
                {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
                {isGenerating ? "מנתח נתונים ומנסח טיוטה..." : "צור טיוטה חכמה"}
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="font-bold text-slate-700">טיוטה לעריכה ואישור:</Label>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] text-green-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> ניתוח נתונים הושלם
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => setStep('setup')} className="h-7 text-[10px] gap-1">
                      <History className="w-3 h-3" /> ערוך הנחיות מחדש
                    </Button>
                  </div>
                </div>
                <Textarea 
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="min-h-[400px] bg-slate-50 border-slate-200 rounded-2xl leading-relaxed text-sm font-sans"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button onClick={handlePrint} className="flex-1 h-12 gap-2 rounded-xl shadow-lg shadow-primary/10">
                  <Printer className="w-4 h-4" />
                  הפק PDF רשמי
                </Button>
                <Button variant="outline" onClick={() => onOpenChange(false)} className="h-12 rounded-xl">
                  סגור ללא שמירה
                </Button>
              </div>
              <p className="text-[10px] text-slate-400 text-center">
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