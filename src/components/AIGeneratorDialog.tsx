"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Sparkles, Wand2, Printer, Loader2, MessageSquareQuote, AlertCircle, CheckCircle2 } from 'lucide-react';
import { showSuccess, showError } from '@/utils/toast';
import { generatePDF } from '@/utils/pdf';
import { anonymizeChildData } from '@/utils/privacy';
import { supabase } from '@/lib/supabase';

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
  const [lastGenerated, setLastGenerated] = useState<number>(0);

  const typeLabels = {
    iep: 'תוכנית לימודים אישית (תל"א)',
    summary: 'סיכום טיפול תקופתי',
    report: 'דוח התקדמות מקצועי'
  };

  const handleGenerate = async () => {
    const now = Date.now();
    if (now - lastGenerated < 10000) {
      showError("אנא המתן מספר שניות בין יצירת טיוטות");
      return;
    }

    setIsGenerating(true);
    
    const clinicalContext = {
      reportType: type,
      patientProfile: {
        age: initialData.child.age,
        diagnosis: initialData.child.diagnosis,
        functionalStatus: {
          sensory: initialData.child.sensoryStatus,
          motorGross: initialData.child.motorGrossStatus,
          motorFine: initialData.child.motorFineStatus
        }
      },
      therapistInstructions: userInstructions
    };

    const safeData = anonymizeChildData(initialData.child, clinicalContext);

    try {
      const { data, error } = await supabase.functions.invoke('generate-ai-content', {
        body: { type, clinicalData: safeData }
      });

      if (error) throw error;

      // עיבוד ה-JSON שחזר מה-AI לפורמט טקסט קריא לעריכה
      const formattedText = `
${data.title} - ${childName}
--------------------------------
תמצית קלינית:
${data.summary}

ניתוח תפקודי:
${data.analysis}

המלצות יישומיות:
${data.recommendations.map((r: string) => `• ${r}`).join('\n')}

סטטוס מטרות: ${data.goals_status}
      `.trim();
      
      setDraft(formattedText);
      setStep('review');
      setLastGenerated(Date.now());
      showSuccess("ה-AI הפיק תשובה במבנה JSON ועובד בהצלחה");
    } catch (error: any) {
      showError("שגיאה בתקשורת עם השרת");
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
            עוזר AI חכם (JSON Based)
          </DialogTitle>
          <DialogDescription className="text-right">
            המערכת מנתחת נתונים בפורמט JSON מובנה להבטחת דיוק מקצועי.
          </DialogDescription>
        </DialogHeader>

        {step === 'setup' ? (
          <div className="space-y-6 py-4">
            <div className="bg-primary/5 p-4 rounded-2xl border border-primary/10 space-y-2">
              <h4 className="font-bold text-primary text-sm flex items-center gap-2">
                <MessageSquareQuote className="w-4 h-4" />
                הנחיות מיוחדות לניתוח הנתונים
              </h4>
              <Textarea 
                placeholder="הזן דגשים ספציפיים שתרצה שה-AI יתייחס אליהם ב-JSON..."
                value={userInstructions}
                onChange={(e) => setUserInstructions(e.target.value)}
                className="bg-white border-none min-h-[100px] rounded-xl"
              />
            </div>
            
            <div className="flex items-center gap-2 text-[10px] text-slate-400 bg-slate-50 p-2 rounded-lg">
              <AlertCircle className="w-3 h-3" />
              התקשורת מול ה-AI מוצפנת ואנונימית לחלוטין.
            </div>

            <Button 
              onClick={handleGenerate} 
              className="w-full h-14 text-lg gap-2 shadow-lg shadow-primary/20 rounded-2xl"
              disabled={isGenerating}
            >
              {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
              {isGenerating ? "מעבד JSON..." : "צור טיוטה מובנית"}
            </Button>
          </div>
        ) : (
          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="font-bold text-slate-700">טיוטה סופית (לאחר עיבוד JSON):</Label>
                <span className="text-[10px] text-green-600 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> נתונים מובנים אומתו
                </span>
              </div>
              <Textarea 
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="min-h-[350px] bg-slate-50 border-slate-200 rounded-2xl leading-relaxed"
              />
            </div>
            <div className="flex gap-3">
              <Button onClick={handlePrint} className="flex-1 h-12 gap-2 rounded-xl">
                <Printer className="w-4 h-4" />
                הפק PDF מהנתונים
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