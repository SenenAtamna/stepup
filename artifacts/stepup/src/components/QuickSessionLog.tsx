"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  Smile, 
  Meh, 
  Frown, 
  CircleHelp,
  Check, 
  Loader2,
  Clock,
  Calendar
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';
import { localDateInput, localTimeInput } from '@/lib/therapist-work';
import {
  mergeGoalProgressIntoTrackingGoals,
  validateGoalProgressUpdates,
  type ApprovedGoal,
  type GoalSessionStatus,
} from '@/lib/goal-progress';
import type { AgreedGoal } from "@/lib/agreed-goals";
import {
  buildQuickSessionInsert,
  buildQuickSessionObservations,
  type QuickSessionMood,
} from "@/lib/quick-session";

interface QuickSessionLogProps {
  childId: string;
  childName: string;
  agreedGoals: readonly AgreedGoal[];
  onSuccess: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultDate?: string;
  defaultTime?: string;
}

export function QuickSessionLog({
  childId,
  childName,
  agreedGoals,
  onSuccess,
  open,
  onOpenChange,
  defaultDate,
  defaultTime,
}: QuickSessionLogProps) {
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [goalStatuses, setGoalStatuses] = useState<Record<string, GoalSessionStatus>>({});
  const [mood, setMood] = useState<QuickSessionMood>('not_assessed');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('');
  const pendingSessionIdRef = useRef<string | null>(null);

  // Auto-fill date/time to NOW
  useEffect(() => {
    if (open) {
      setSessionDate(defaultDate || localDateInput(new Date()));
      setSessionTime(defaultTime || localTimeInput(new Date()));
      setSelectedGoals([]);
      setGoalStatuses({});
      setMood('not_assessed');
      setNotes('');
      pendingSessionIdRef.current = null;
    }
  }, [open, defaultDate, defaultTime]);

  const toggleGoal = (goalId: string) => {
    const isSelected = selectedGoals.includes(goalId);
    setSelectedGoals((current) => isSelected
      ? current.filter((id) => id !== goalId)
      : [...current, goalId]);
    setGoalStatuses((current) => {
      const next = { ...current };
      if (isSelected) {
        delete next[goalId];
      } else {
        next[goalId] = current[goalId] || "in_progress";
      }
      return next;
    });
  };

  const saveSession = async () => {
    if (selectedGoals.length === 0 && !notes.trim() && mood === "not_assessed") {
      showError("אפשר להוסיף הערה קצרה או לבחור התרשמות כללית לפני השמירה");
      return;
    }

    setSaving(true);
    try {
      const [{ data: { user }, error: userError }, { data: child, error: childError }] = await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from('children')
          .select('yearly_goals')
          .eq('id', childId)
          .maybeSingle(),
      ]);
      if (userError) throw userError;
      if (childError) throw childError;
      if (!user) {
        throw new Error('לא מחובר');
      }
      if (!child) {
        throw new Error('לא ניתן לטעון את תיק הילד');
      }

      const sessionDateTime = new Date(`${sessionDate}T${sessionTime}:00`);
      if (!Number.isFinite(sessionDateTime.getTime())) {
        throw new Error('יש לבחור תאריך ושעה תקינים');
      }

      const approvedGoals: ApprovedGoal[] = agreedGoals.map((goal, sourceIndex) => ({
        id: goal.id,
        description: goal.description,
        status: "not_started",
        sourceIndex,
      }));
      const goalValidation = validateGoalProgressUpdates(
        approvedGoals,
        selectedGoals,
        goalStatuses,
      );
      if (!goalValidation.ok) {
        throw new Error(goalValidation.error);
      }

      const observations = buildQuickSessionObservations(
        notes,
        mood,
        goalValidation.updates,
        selectedGoals,
        selectedGoals.filter((goalId) => goalStatuses[goalId] === "not_assessed"),
      );
      const sessionId = pendingSessionIdRef.current || crypto.randomUUID();
      pendingSessionIdRef.current = sessionId;
      const sessionData = buildQuickSessionInsert({
        id: sessionId,
        childId,
        date: sessionDateTime.toISOString(),
        observations,
      });

      const { error } = await supabase
        .from('sessions')
        .insert(sessionData);

      if (error) {
        const { data: existingSession, error: lookupError } = await supabase
          .from('sessions')
          .select('id')
          .eq('id', sessionId)
          .eq('child_id', childId)
          .maybeSingle();
        if (lookupError || !existingSession) throw error;
      }

      pendingSessionIdRef.current = null;

      if (goalValidation.updates.length > 0) {
        const updatedGoals = mergeGoalProgressIntoTrackingGoals(
          child.yearly_goals,
          approvedGoals,
          goalValidation.updates,
        );
        const { data: updatedChild, error: goalsError } = await supabase
          .from('children')
          .update({ yearly_goals: updatedGoals })
          .eq('id', childId)
          .select('id')
          .maybeSingle();
        if (goalsError || !updatedChild) {
          showError('המפגש נשמר, אך עדכון סטטוס המטרות נכשל');
        }
      }

      showSuccess('✅ מפגש נשמר בהצלחה!');
      
      // Close dialog and refresh
      onOpenChange?.(false);
      onSuccess();
    } catch (error: any) {
      console.error('Error saving session:', error);
      showError(error.message || 'שגיאה בשמירת המפגש');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle className="text-2xl flex items-center gap-2">
            ⚡ רישום מפגש מהיר - {childName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Date and Time - Pre-filled */}
          <div className="grid grid-cols-1 gap-3 rounded-lg bg-blue-50 p-4 sm:grid-cols-2">
            <div className="flex min-w-0 items-center gap-2">
              <Calendar className="h-5 w-5 text-blue-600" />
              <input
                type="date"
                aria-label="תאריך המפגש"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="min-w-0 w-full rounded border px-3 py-2 text-base md:text-sm"
              />
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <Clock className="h-5 w-5 text-blue-600" />
              <input
                type="time"
                aria-label="שעת המפגש"
                value={sessionTime}
                onChange={(e) => setSessionTime(e.target.value)}
                className="min-w-0 w-full rounded border px-3 py-2 text-base md:text-sm"
              />
            </div>
          </div>

          {/* Step 1: Select Goals */}
          <div>
            <h3 className="text-lg font-semibold mb-3">
              1️⃣ מטרות שנכללו במפגש (אפשר לדלג)
            </h3>
            <p className="mb-2 text-sm text-slate-600">
              סמנו רק מטרות שנכללו במפגש, ובחרו אם הוערכו.
            </p>
            <div className="grid gap-2">
              {agreedGoals.length === 0 ? (
                <p className="text-gray-500 text-center py-4">
                  אין מטרות מוגדרות לילד זה
                </p>
              ) : (
                agreedGoals.map((goal) => {
                  const selected = selectedGoals.includes(goal.id);
                  return (
                    <div key={goal.id} className="space-y-2">
                      <Button
                        type="button"
                        variant={selected ? "default" : "outline"}
                        onClick={() => toggleGoal(goal.id)}
                        className="justify-start text-right h-auto py-4 px-4"
                        aria-pressed={selected}
                      >
                        <div className="flex items-start gap-3 w-full">
                          <div className={`mt-1 rounded-full p-1 ${
                            selected ? 'bg-white text-blue-600' : 'bg-gray-200'
                          }`}>
                            <Check className="h-4 w-4" />
                          </div>
                          <div className="flex-1 text-right">
                            <div className="font-medium">{goal.description}</div>
                            {goal.environment && (
                              <Badge variant="secondary" className="mt-1">
                                {goal.environment}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </Button>
                      {selected && (
                        <Select
                          value={goalStatuses[goal.id] || "in_progress"}
                          onValueChange={(value) => setGoalStatuses((current) => ({
                            ...current,
                            [goal.id]: value as GoalSessionStatus,
                          }))}
                        >
                          <SelectTrigger aria-label={`סטטוס מטרה: ${goal.description}`} className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent dir="rtl">
                            <SelectItem value="not_started">טרם התחיל</SelectItem>
                            <SelectItem value="in_progress">בתהליך</SelectItem>
                            <SelectItem value="achieved">הושג</SelectItem>
                            <SelectItem value="not_assessed">לא הוערך במפגש</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Step 2: Quick Mood Rating */}
          <div>
            <h3 className="text-lg font-semibold mb-3">
              2️⃣ איך היה המפגש?
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Button
                type="button"
                variant={mood === 'great' ? "default" : "outline"}
                onClick={() => setMood('great')}
                className="h-24 flex flex-col items-center justify-center gap-2"
              >
                <Smile className="h-8 w-8" />
                <span className="font-bold">מצוין</span>
              </Button>
              <Button
                type="button"
                variant={mood === 'ok' ? "default" : "outline"}
                onClick={() => setMood('ok')}
                className="h-24 flex flex-col items-center justify-center gap-2"
              >
                <Meh className="h-8 w-8" />
                <span className="font-bold">בסדר</span>
              </Button>
              <Button
                type="button"
                variant={mood === 'struggled' ? "default" : "outline"}
                onClick={() => setMood('struggled')}
                className="h-24 flex flex-col items-center justify-center gap-2"
              >
                <Frown className="h-8 w-8" />
                <span className="font-bold">התקשה</span>
              </Button>
              <Button
                type="button"
                variant={mood === 'not_assessed' ? "default" : "outline"}
                onClick={() => setMood('not_assessed')}
                className="h-24 flex flex-col items-center justify-center gap-2"
                aria-label="לא הוערך"
              >
                <CircleHelp className="h-8 w-8" />
                <span className="font-bold">לא הוערך</span>
              </Button>
            </div>
          </div>

          {/* Step 3: Optional typed note */}
          <div>
            <h3 className="text-lg font-semibold mb-3">
              3️⃣ הערה קצרה (אפשר להשאיר ריק)
            </h3>
            <div className="space-y-3">
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="אפשר להקליד כאן הערה קצרה..."
                className="min-h-[100px] text-right text-base md:text-sm"
                dir="rtl"
                data-testid="textarea-quick-session-note"
              />
              
              {notes && (
                <p className="text-sm text-gray-500">
                  {notes.length} תווים
                </p>
              )}
            </div>
          </div>

          {/* Save Button */}
          <Button
            onClick={saveSession}
            disabled={saving}
            className="w-full h-14 text-lg font-bold"
            size="lg"
          >
            {saving ? (
              <>
                <Loader2 className="ml-2 h-5 w-5 animate-spin" />
                שומר...
              </>
            ) : (
              <>
                <Check className="ml-2 h-5 w-5" />
                ✅ שמור מפגש
              </>
            )}
          </Button>

          {/* Info */}
          <p className="text-sm text-center text-gray-500">
            ⚡ רישום מהיר - פחות מ-3 דקות!
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default QuickSessionLog;
