"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Sparkles, FileText, Wand2, Save, Printer, Loader2, MessageSquareQuote } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { generatePDF } from '@/utils/pdf';
import { anonymizeChildData } from '@/utils/privacy';

interface AIGeneratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  childName: string;
  type: 'iep' | 'summary' | 'report';
  initialData: {
    child: any;
    sessions: any[];
  };
}

const AIGeneratorDialog = ({ open, onOpenChange, childName, type, initialData }: AIGeneratorDialogProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [draft, setDraft] = useState('');
  const [userInstructions, setUserInstructions] = useState('');
  const [step, setStep] = useState<'setup' | 'review'>('setup');

  const typeLabels = {
    iep: 'תוכנית לימודים אישית (תל"א)',
    summary: 'סיכום טיפול תקופתי',
    report: 'דוח התקדמות מקצועי'
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    
    // הכנת ה-JSON המלא לשליחה ל-AI
    const clinicalContext = {
      reportType: type,
      patientProfile: {
        age: initialData.child.age,
        diagnosis: initialData.child.diagnosis,
        functionalStatus: {
          sensory: initialData.child.sensoryStatus,
          motorGross: initialData.child.motorGrossStatus,
          motorFine: initialData.child.motorFineStatus,
          social: initialData.child.socialStatus,
          cognitive: initialData.child.cognitiveStatus,
          adl: initialData.child.adlStatus
        }
      },
      yearlyGoals: initialData.child.yearlyGoals,
      sessionHistory: initialData.child.sessions?.map((s: any) => ({
        date: s.date,
        observations: s.observations
      })),
      therapistInstructions: userInstructions
    };

    // אנונימיזציה של ה-JSON לפני שליחה
    const safeJson = anonymizeChildData(initialData.child, clinicalContext);

    console.log("[AI-JSON-Payload]", safeJson);

    try {
      // כאן תתבצע הקריאה ל-Edge Function שתתקשר עם ה-AI
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const mockDraft = `
        דוח עבור: ${childName}
        סוג דוח: ${typeLabels[type]}
        
        ניתוח תפקודי מבוסס נתונים:
        על סמך ${initialData.sessions?.length || 0} מפגשים שתועדו, נראה כי המטופל מראה שיפור משמעותי במיקוד וריכוז. 
        שיתוף הפעולה נותר יציב וגבוה.
        
        המלצות להמשך:
        1. המשך עבודה על מוטוריקה עדינה דרך משחקי הרכבה.
        2. חיזוק הוויסות החושי בתחילת כל מפגש.
        
        הערות מטפל: ${userInstructions || 'אין'}
      `;
      
      setDraft(mockDraft);
      setStep('review');
      showSuccess("הטיוטה נוצרה בהצלחה");
    } catch (error) {
      showError("שגיאה ביצירת הטיוטה");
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
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold flex items-center gap-2">
            <Sparkles className="text-primary w-6 h-6" />
            עוזר AI: {typeLabels[type]}
          </DialogTitle>
          <DialogDescription className="text-right">
            המערכת תנתח את כל המפגשים והנתונים של {childName} כדי ליצור טיוטה מקצועית.
          </DialogDescription>
        </DialogHeader>

        {step === 'setup' ? (
          <div className="space-y-6 py-4">
            <div className="bg-primary/5 p-4 rounded-2xl border border-primary/10 space-y-2">
              <h4 className="font-bold text-primary text-sm flex items-center gap-2">
                <MessageSquareQuote className="w-4 h-4" />
                הנחיות מיוחדות ל-AI (אופציונלי)
              </h4>
              <Textarea 
                placeholder="למשל: 'תתמקד בשיפור המוטוריקה העדינה' או 'תציין את הקושי במעברים'..."
                value={userInstructions}
                onChange={(e) => setUserInstructions(e.target.value)}
                className="bg-white border-none min-h-[100px] rounded-xl"
              />
            </div>
            <Button 
              onClick={handleGenerate} 
              className="w-full h-14 text-lg gap-2 shadow-lg shadow-primary/20 rounded-2xl"
              disabled={isGenerating}
            >
              {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
              {isGenerating ? "מנתח נתונים ומנסח..." : "צור טיוטה חכמה"}
            </Button>
          </div>
        ) : (
          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <Label className="font-bold text-slate-700">ערוך את הטיוטה שנוצרה:</Label>
              <Textarea 
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="min-h-[350px] bg-slate-50 border-slate-200 rounded-2xl leading-relaxed"
              />
            </div>
            <div className="flex gap-3">
              <Button onClick={handlePrint} className="flex-1 h-12 gap-2 rounded-xl">
                <Printer className="w-4 h-4" />
                הפק PDF סופי
              </Button>
              <Button variant="outline" onClick={() => setStep('setup')} className="h-12 rounded-xl">
                חזור להנחיות
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AIGeneratorDialog;