"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  UserCog, 
  Save, 
  Star, 
  AlertCircle, 
  Target, 
  Info, 
  FileUp, 
  Activity, 
  Brain, 
  Users2, 
  HandMetal,
  FileText
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { Child } from '@/lib/models';

interface EditChildDialogProps {
  child: Child;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const EditChildDialog = ({ child, onSuccess, trigger }: EditChildDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    diagnosis: '',
    background: '',
    // תחומי תפקוד מפורטים
    sensory: '',
    motorGross: '',
    motorFine: '',
    social: '',
    cognitive: '',
    adl: '', // תפקודי יום יום
    strengths: '',
    difficulties: '',
    goals: ''
  });

  useEffect(() => {
    if (open) {
      setFormData({
        name: child.name,
        age: child.age.toString(),
        diagnosis: child.diagnosis || '',
        background: child.background || '',
        sensory: '',
        motorGross: '',
        motorFine: '',
        social: '',
        cognitive: '',
        adl: '',
        strengths: '',
        difficulties: '',
        goals: ''
      });
    }
  }, [open, child]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    // בניית טקסט רקע מורחב ומובנה עבור הניתוח המקצועי
    const fullBackground = `
${formData.background}

### ניתוח תחומי תפקוד:
- **ויסות חושי:** ${formData.sensory || 'לא צוין'}
- **מוטוריקה גסה:** ${formData.motorGross || 'לא צוין'}
- **מוטוריקה עדינה:** ${formData.motorFine || 'לא צוין'}
- **תפקוד חברתי-רגשי:** ${formData.social || 'לא צוין'}
- **תפקוד קוגניטיבי:** ${formData.cognitive || 'לא צוין'}
- **תפקודי יום-יום (ADL):** ${formData.adl || 'לא צוין'}

**חוזקות ומשאבים:**
${formData.strengths}

**קשיים ואתגרים:**
${formData.difficulties}

**מטרות טיפוליות:**
${formData.goals}
    `.trim();

    const { error } = await supabase
      .from('children')
      .update({ 
        name: formData.name, 
        age: parseInt(formData.age),
        diagnosis: formData.diagnosis,
        background: fullBackground
      })
      .eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון פרטי המטופל");
    } else {
      showSuccess("פרופיל המטופל עודכן בהצלחה! המערכת מוכנה להפקת תל\"א.");
      setOpen(false);
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2 rounded-xl border-primary/20 text-primary hover:bg-primary/5">
            <UserCog className="w-4 h-4" />
            עריכת פרופיל מלא
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-6 space-y-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
              <UserCog className="text-primary" />
              פרופיל מטופל מורחב להפקת תל"א
            </DialogTitle>
            <p className="text-slate-500 text-right text-sm">
              מילוי פרטים אלו יאפשר להפיק תוכנית טיפול (תל"א) מדויקת ומקצועית המותאמת אישית לילד.
            </p>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* פרטים בסיסיים */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-name">שם מלא</Label>
                <Input 
                  id="edit-name" 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="h-11 rounded-xl bg-slate-50"
                  required 
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-age">גיל</Label>
                <Input 
                  id="edit-age" 
                  type="number"
                  value={formData.age}
                  onChange={(e) => setFormData({...formData, age: e.target.value})}
                  className="h-11 rounded-xl bg-slate-50"
                  required 
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="edit-diagnosis" className="flex items-center gap-2">
                <Info className="w-4 h-4 text-blue-500" />
                אבחנה רפואית / פורמלית
              </Label>
              <Input 
                id="edit-diagnosis" 
                placeholder="לדוגמה: ASD, ADHD, עיכוב התפתחותי..."
                value={formData.diagnosis}
                onChange={(e) => setFormData({...formData, diagnosis: e.target.value})}
                className="h-11 rounded-xl bg-slate-50"
              />
            </div>

            {/* תחומי תפקוד - אקורדיון */}
            <div className="space-y-4 border-t pt-4">
              <h3 className="font-bold text-slate-900">תחומי תפקוד מפורטים</h3>
              <Accordion type="single" collapsible className="w-full space-y-2">
                <AccordionItem value="sensory" className="border rounded-xl px-4 bg-slate-50/50">
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Activity className="w-4 h-4 text-orange-500" />
                      <span>ויסות חושי ועיבוד חושי</span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <Textarea 
                      placeholder="תאר רגישויות, חיפוש חושי, ויסות רגשי בהקשר חושי..."
                      value={formData.sensory}
                      onChange={(e) => setFormData({...formData, sensory: e.target.value})}
                      className="min-h-[80px] bg-white"
                    />
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="motor" className="border rounded-xl px-4 bg-slate-50/50">
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex items-center gap-2 text-slate-700">
                      <HandMetal className="w-4 h-4 text-blue-500" />
                      <span>מוטוריקה (גסה ועדינה)</span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-xs">מוטוריקה גסה (שיווי משקל, קואורדינציה, כוח שריר):</Label>
                      <Textarea 
                        placeholder="תאר יכולות תנועה, יציבה, סרבול..."
                        value={formData.motorGross}
                        onChange={(e) => setFormData({...formData, motorGross: e.target.value})}
                        className="min-h-[60px] bg-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs">מוטוריקה עדינה (אחיזה, גרפימוטוריקה, מניפולציה):</Label>
                      <Textarea 
                        placeholder="תאר אחיזת עיפרון, גזירה, שימוש בכלים..."
                        value={formData.motorFine}
                        onChange={(e) => setFormData({...formData, motorFine: e.target.value})}
                        className="min-h-[60px] bg-white"
                      />
                    </div>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="social" className="border rounded-xl px-4 bg-slate-50/50">
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Users2 className="w-4 h-4 text-green-500" />
                      <span>תפקוד חברתי ורגשי</span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <Textarea 
                      placeholder="תאר אינטראקציה עם קבוצת השווים, הבנת סיטואציות חברתיות, ביטחון עצמי..."
                      value={formData.social}
                      onChange={(e) => setFormData({...formData, social: e.target.value})}
                      className="min-h-[80px] bg-white"
                    />
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="cognitive" className="border rounded-xl px-4 bg-slate-50/50">
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Brain className="w-4 h-4 text-purple-500" />
                      <span>תפקוד קוגניטיבי ולמידה</span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <Textarea 
                      placeholder="תאר קשב וריכוז, זיכרון, פתרון בעיות, תפקודים ניהוליים..."
                      value={formData.cognitive}
                      onChange={(e) => setFormData({...formData, cognitive: e.target.value})}
                      className="min-h-[80px] bg-white"
                    />
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>

            {/* חוזקות ומטרות */}
            <div className="space-y-4 border-t pt-4">
              <div className="space-y-2">
                <Label htmlFor="edit-strengths" className="flex items-center gap-2 font-bold text-green-700">
                  <Star className="w-4 h-4" />
                  חוזקות ומשאבים (קריטי לתל"א)
                </Label>
                <Textarea 
                  id="edit-strengths" 
                  placeholder="מה הילד אוהב? במה הוא טוב? מה מניע אותו?"
                  value={formData.strengths}
                  onChange={(e) => setFormData({...formData, strengths: e.target.value})}
                  className="min-h-[80px] rounded-xl bg-green-50/30 border-green-100 focus:bg-white"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-goals" className="flex items-center gap-2 font-bold text-primary">
                  <Target className="w-4 h-4" />
                  מטרות טיפוליות עיקריות
                </Label>
                <Textarea 
                  id="edit-goals" 
                  placeholder="מהן המטרות שתרצה להשיג בתקופה הקרובה?"
                  value={formData.goals}
                  onChange={(e) => setFormData({...formData, goals: e.target.value})}
                  className="min-h-[80px] rounded-xl bg-primary/5 border-primary/10 focus:bg-white"
                />
              </div>
            </div>

            {/* העלאת מסמכים */}
            <div className="space-y-3 border-t pt-4">
              <Label className="flex items-center gap-2 font-bold text-slate-700">
                <FileUp className="w-4 h-4" />
                מסמכים וקבצים (אופציונלי)
              </Label>
              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center hover:bg-slate-50 transition-colors cursor-pointer group">
                <input type="file" className="hidden" id="file-upload" multiple />
                <label htmlFor="file-upload" className="cursor-pointer">
                  <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2 group-hover:text-primary transition-colors" />
                  <p className="text-sm text-slate-500">לחץ להעלאת אבחונים, דוחות קודמים או מסמכים רפואיים</p>
                  <p className="text-xs text-slate-400 mt-1">PDF, JPG, PNG (עד 5MB)</p>
                </label>
              </div>
            </div>

            <div className="flex gap-3 pt-4 sticky bottom-0 bg-white pb-2">
              <Button type="submit" className="flex-1 h-12 text-lg shadow-lg shadow-primary/20 rounded-2xl" disabled={loading}>
                <Save className="w-5 h-5 ml-2" />
                {loading ? "שומר..." : "שמור פרופיל והכן לתל\"א"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-12 rounded-2xl">
                ביטול
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EditChildDialog;