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
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog';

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
  const [pendingConflict, setPendingConflict] = useState<{
    conflictName: string;
    therapistId: string;
    title: string;
    date: string;
    type: string;
  } | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().slice(0, 5),
    type: 'general'
  });

  const resetForm = () => {
    setFormData({
      title: '',
      date: new Date().toISOString().split('T')[0],
      time: new Date().toTimeString().slice(0, 5),
      type: 'general'
    });
  };

  const insertEvent = async (event: {
    therapistId: string;
    title: string;
    date: string;
    type: string;
  }) => {
    setLoading(true);
    const { error } = await supabase
      .from('calendar_events')
      .insert([{
        therapist_id: event.therapistId,
        title: event.title,
        date: event.date,
        type: event.type
      }]);

    if (error) {
      showError("שגיאה בהוספת האירוע");
    } else {
      showSuccess("האירוע נוסף ליומן");
      setPendingConflict(null);
      setOpen(false);
      resetForm();
      onSuccess();
    }
    setLoading(false);
  };

  const handleConfirmConflict = async () => {
    if (!pendingConflict) return;
    await insertEvent(pendingConflict);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      showError("יש להתחבר מחדש כדי להוסיף אירוע");
      return;
    }

    const combinedDateTime = new Date(`${formData.date}T${formData.time}`).toISOString();
    const proposedStart = new Date(`${formData.date}T${formData.time}`);
    const proposedEnd = new Date(proposedStart.getTime() + 45 * 60000);

    // 1. Check existing calendar events for overlap
    const startOfDay = `${formData.date}T00:00:00.000Z`;
    const endOfDay = `${formData.date}T23:59:59.999Z`;

    let hasConflict = false;
    let conflictName = "";

    try {
      const { data: existingEvents } = await supabase
        .from('calendar_events')
        .select('title, date')
        .eq('therapist_id', user.id)
        .gte('date', startOfDay)
        .lte('date', endOfDay);

      if (existingEvents) {
        for (const ev of existingEvents) {
          const evStart = new Date(ev.date);
          const evEnd = new Date(evStart.getTime() + 45 * 60000);
          if (proposedStart < evEnd && proposedEnd > evStart) {
            hasConflict = true;
            conflictName = ev.title;
            break;
          }
        }
      }

      // 2. Check patient recurring schedules for overlap
      if (!hasConflict) {
        const daysOfWeek = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
        const dayOfWeek = daysOfWeek[proposedStart.getDay()];
        const { data: childrenWithSchedules } = await supabase
          .from('children')
          .select('name, schedule')
          .eq('therapist_id', user.id);

        if (childrenWithSchedules) {
          for (const child of childrenWithSchedules) {
            const schedule = child.schedule || [];
            for (const s of schedule) {
              if (s.day === dayOfWeek && s.startTime) {
                const [sHour, sMin] = s.startTime.split(':').map(Number);
                const schedStart = new Date(proposedStart);
                schedStart.setHours(sHour, sMin, 0, 0);
                const schedEnd = new Date(schedStart.getTime() + 45 * 60000);

                if (proposedStart < schedEnd && proposedEnd > schedStart) {
                  hasConflict = true;
                  conflictName = `טיפול מתוזמן של ${child.name}`;
                  break;
                }
              }
            }
            if (hasConflict) break;
          }
        }
      }
    } catch (e) {
      console.warn("Conflict detection error:", e);
    }

    if (hasConflict) {
      setPendingConflict({
        conflictName,
        therapistId: user.id,
        title: formData.title,
        date: combinedDateTime,
        type: formData.type,
      });
      setLoading(false);
      return;
    }

    await insertEvent({
      therapistId: user.id,
      title: formData.title,
      date: combinedDateTime,
      type: formData.type,
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full gap-2 rounded-xl shadow-lg shadow-primary/10 text-xs md:w-auto md:text-sm">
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
      <ConfirmDeleteDialog
        open={Boolean(pendingConflict)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingConflict(null);
        }}
        title="אירוע חופף"
        description={`שים לב: קיים כבר אירוע/טיפול בשעה זו: "${pendingConflict?.conflictName || ""}". האם ברצונך לקבוע את האירוע בכל זאת?`}
        confirmLabel="קבע בכל זאת"
        busyLabel="שומר..."
        onConfirm={handleConfirmConflict}
      />
    </Dialog>
  );
};

export default AddEventDialog;