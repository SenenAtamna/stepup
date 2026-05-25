"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, ClipboardList, Smile, Target, Zap, TrendingUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

interface NewSessionDialogProps {
  childId: string;
  childName: string;
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

const metrics = [
  { 
    id: 'cooperation', 
    label: 'שיתוף פעולה', 
    icon: Smile,
    options: [
      { label: 'מצוין', value: 'מצוין' },
      { label: 'טוב', value: 'טוב' },
      { label: 'חלקי', value: 'חלקי' },
      { label: 'נמוך', value: 'נמוך' }
    ]
  },
  { 
    id: 'focus', 
    label: 'מיקוד וריכוז', 
    icon: Target,
    options: [
      { label: 'גבוה', value: 'גבוה' },
      { label: 'בינוני', value: 'בינוני' },
      { label: 'נמוך', value: 'נמוך' },
      { label: 'מוסח', value: 'מוסח' }
    ]
  },
  { 
    id: 'energy', 
    label: 'רמת אנרגיה', 
    icon: Zap,
    options: [
      { label: 'חיונית', value: 'חיונית' },
      { label: 'רגועה', value: 'רגועה' },
      { label: 'חסרת שקט', value: 'חסרת שקט' },
      { label: 'עייפות', value: 'עייפות' }
    ]
  },
  { 
    id: 'progress', 
    label: 'התקדמות במפגש', 
    icon: TrendingUp,
    options: [
      { label: 'משמעותית', value: 'משמעותית' },
      { label: 'מתונה', value: 'מתונה' },
      { label: 'מינימלית', value: 'מינימלית' },
      { label: 'ללא שינוי', value: 'ללא שינוי' }
    ]
  }
];

const NewSessionDialog = ({ childId, childName, onSuccess, trigger }: NewSessionDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');

  const handleSelect = (id: string, value: string) => {
    setSelections(prev => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (Object.keys(selections).length === 0 && !notes.trim()) {
      showError("אנא בחר לפחות מדד אחד או הוסף הערות");
      return;
    }
    
    setLoading(true);

    let formattedObservations = metrics
      .map(m => `**${m.label}:** ${selections[m.id] || 'לא צוין'}`)
      .join('\n');
    
    if (notes.trim()) {
      formattedObservations += `\n\n**מהלך המפגש והערות נוספות:**\n${notes}`;
    }

    const { error } = await supabase
      .from('sessions')
      .insert([
        { 
          child_id: childId, 
          observations: formattedObservations,
          date: new Date().toISOString()
        }
      ]);

    if (error) {
      showError("שגיאה בשמירת המפגש");
    } else {
      showSuccess("המפגש תועד בהצלחה");
      setOpen(false);
      setSelections({});
      setNotes('');
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="gap-2">
            <Plus className="w-4 h-4" />
            מפגש חדש
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-6 space-y-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold text-right flex items-center gap-2">
              <ClipboardList className="text-primary" />
              תיעוד מפגש: {childName}
            </DialogTitle>
            <DialogDescription className="text-slate-500 text-right text-sm">
              בחר את המדדים המתאימים מהתפריט והוסף הערות בסוף לתיעוד המפגש הטיפולי.
            </DialogDescription>
          </DialogHeader>
          
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {metrics.map((m) => (
                <div key={m.id} className="space-y-2">
                  <Label className="flex items-center gap-2 text-slate-700 font-bold text-sm">
                    <m.icon className="w-4 h-4 text-primary" />
                    {m.label}
                  </Label>
                  <Select 
                    value={selections[m.id]} 
                    onValueChange={(val) => handleSelect(m.id, val)}
                  >
                    <SelectTrigger className="w-full h-11 rounded-xl border-slate-200 bg-slate-50 text-right flex-row-reverse">
                      <SelectValue placeholder="בחר..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {m.options.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-right">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <Label htmlFor="notes" className="font-bold text-slate-700">מהלך המפגש והערות נוספות</Label>
              <Textarea 
                id="notes" 
                placeholder="תאר בקצרה מה היה במפגש, דגשים מיוחדים או תוכנית להמשך..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="min-h-[150px] text-right bg-slate-50 border-slate-200 focus:bg-white transition-colors rounded-2xl"
              />
            </div>
            
            <div className="flex gap-3 pt-4 sticky bottom-0 bg-white pb-2">
              <Button type="submit" className="flex-1 h-12 text-lg shadow-lg shadow-primary/20 rounded-2xl" disabled={loading}>
                {loading ? "שומר..." : "שמור תיעוד מפגש"}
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

export default NewSessionDialog;