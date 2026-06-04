"use client";

import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarPlus, Users, Briefcase, MessageSquare, Clock, Calendar } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

interface AddEventDialogProps {
  onSuccess: () => void;
}

const eventTypes = [
  { value: 'family', label: 'שיחת משפחה', icon: Users },
  { value: 'manager', label: 'שיחה עם מנהלת', icon: Briefcase },
  { value: 'staff', label: 'ישיבת צוות', icon: MessageSquare },
  { value: 'general', label: 'אחר', icon: CalendarPlus },
];

const AddEventDialog = ({ onSuccess }: AddEventDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().slice(0, 5),
    type: 'general'
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const combinedDateTime = new Date(`${formData.date}T${formData.time}`).toISOString();

    const { error } = await supabase
      .from('calendar_events')
      .insert([
        { 
          therapist_id: user.id,
          title: formData.title,
          date: combinedDateTime,
          type: formData.type
        }
      ]);

    if (error) {
      showError("שגיאה בהוספת האירוע");
    } else {
      showSuccess("האירוע נוסף ליומן");
      setOpen(false);
      setFormData({
        title: '',
        date: new Date().toISOString().split('T')[0],
        time: new Date().toTimeString().slice(0, 5),
        type: 'general'
      });
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2 rounded-xl shadow-lg shadow-primary/10 text-xs md:text-sm">
          <CalendarPlus className="w-4 h-4" />
          אירוע חדש
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px] w-[95vw]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-xl md:text-2xl font-bold text-right">הוספת אירוע ליומן</DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6 pt-4">
          <div className="space-y-3 md:space-y-4">
            <div className="space-y-2">
              <Label className="text-xs md:text-sm">סוג האירוע</Label>
              <Select value={formData.type} onValueChange={(v) => setFormData({...formData, type: v})}>
                <SelectTrigger className="h-10 md:h-11 text-right flex-row-reverse text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {eventTypes.map(t => (
                    <SelectItem key={t.value} value={t.value} className="text-right text-xs md:text-sm">
                      <div className="flex items-center gap-2">
                        <t.icon className="w-3 h-3 md:w-4 md:h-4" />
                        {t.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs md:text-sm">כותרת האירוע</Label>
              <Input
                placeholder="למשל: שיחת עדכון עם אמא של דני"
                value={formData.title}
                onChange={(e) => setFormData({...formData, title: e.target.value})}
                required
                className="h-10 md:h-11 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-xs md:text-sm">
                  <Calendar className="w-3 h-3" />
                  תאריך
                </Label>
                <Input
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({...formData, date: e.target.value})}
                  required
                  className="h-10 md:h-11 text-sm"
                />
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-xs md:text-sm">
                  <Clock className="w-3 h-3" />
                  שעה
                </Label>
                <Input
                  type="time"
                  value={formData.time}
                  onChange={(e) => setFormData({...formData, time: e.target.value})}
                  required
                  className="h-10 md:h-11 text-sm"
                />
              </div>
            </div>
          </div>
          
          <Button type="submit" className="w-full h-11 md:h-12 text-base md:text-lg rounded-xl" disabled={loading}>
            {loading ? "שומר..." : "שמור אירוע"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddEventDialog;