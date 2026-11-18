"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { 
  Smile, 
  Meh, 
  Frown, 
  Mic, 
  MicOff, 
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
  type GoalStatus,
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
  const [goalStatuses, setGoalStatuses] = useState<Record<string, GoalStatus>>({});
  const [mood, setMood] = useState<QuickSessionMood>('ok');
  const [notes, setNotes] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('');
  const recognitionRef = React.useRef<any>(null);
  const pendingSessionIdRef = useRef<string | null>(null);

  // Auto-fill date/time to NOW
  useEffect(() => {
    if (open) {
      setSessionDate(defaultDate || localDateInput(new Date()));
      setSessionTime(defaultTime || localTimeInput(new Date()));
      setSelectedGoals([]);
      setGoalStatuses({});
      setMood('ok');
      setNotes('');
      pendingSessionIdRef.current = null;
    }
  }, [open, defaultDate, defaultTime]);

  // Setup speech recognition
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const SpeechRecognition = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    if (!SpeechRecognition) {
      console.log('Speech recognition not supported');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'he-IL'; // Hebrew
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsRecording(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results)
        .map((result: any) => result[0].transcript)
        .join('');
      setNotes(transcript);
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      const messages: Record<string, string> = {
        'no-speech': 'לא זוהה דיבור. אפשר לנסות שוב או להקליד את ההערה.',
        'audio-capture': 'המיקרופון אינו זמין. אפשר להקליד את ההערה.',
        'not-allowed': 'לא ניתנה הרשאה למיקרופון. אפשר להקליד את ההערה במקום.',
        'service-not-allowed': 'זיהוי הדיבור אינו זמין בדפדפן זה. אפשר להקליד את ההערה.',
        'network': 'לא ניתן לתמלל כרגע. בדקו את החיבור או הקלידו את ההערה.',
      };
      if (event.error !== 'aborted') {
        showError(messages[event.error] || 'ההקלטה נכשלה. אפשר להקליד את ההערה במקום.');
      }
      setIsRecording(false);
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    recognitionRef.current = recognition;

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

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

  const toggleRecording = () => {
    if (!recognitionRef.current) {
      showError('הקלטה קולית אינה נתמכת בדפדפן זה. אפשר להקליד את ההערה.');
      return;
    }

    if (isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    } else {
      try {
        recognitionRef.current.start();
      } catch (error) {
        console.error('Could not start speech recognition:', error);
        setIsRecording(false);
        showError('לא ניתן להתחיל הקלטה. אפשר להקליד את ההערה במקום.');
      }
    }
  };

  const saveSession = async () => {
    if (selectedGoals.length === 0) {
      showError('בחר לפחות מטרה אחת שעבדת עליה');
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
              1️⃣ על אילו מטרות עבדתם?
            </h3>
            <p className="mb-2 text-sm text-slate-600">
              בחירת מטרה מתעדת אותה כ״בתהליך״; בחרו רק מטרות שתורגלו במפגש.
            </p>
            <div className="grid gap-2">
              {agreedGoals.length === 0 ? (
                <p className="text-gray-500 text-center py-4">
                  אין מטרות מוגדרות לילד זה
                </p>
              ) : (
                agreedGoals.map(goal => (
                  <Button
                    key={goal.id}
                    variant={selectedGoals.includes(goal.id) ? "default" : "outline"}
                    onClick={() => toggleGoal(goal.id)}
                    className="justify-start text-right h-auto py-4 px-4"
                    aria-pressed={selectedGoals.includes(goal.id)}
                  >
                    <div className="flex items-start gap-3 w-full">
                      <div className={`mt-1 rounded-full p-1 ${
                        selectedGoals.includes(goal.id) 
                          ? 'bg-white text-blue-600' 
                          : 'bg-gray-200'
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
                ))
              )}
            </div>
          </div>

          {/* Step 2: Quick Mood Rating */}
          <div>
            <h3 className="text-lg font-semibold mb-3">
              2️⃣ איך היה המפגש?
            </h3>
            <div className="grid grid-cols-3 gap-4">
              <Button
                variant={mood === 'great' ? "default" : "outline"}
                onClick={() => setMood('great')}
                className="h-24 flex flex-col items-center justify-center gap-2"
              >
                <Smile className="h-8 w-8" />
                <span className="font-bold">מצוין</span>
              </Button>
              <Button
                variant={mood === 'ok' ? "default" : "outline"}
                onClick={() => setMood('ok')}
                className="h-24 flex flex-col items-center justify-center gap-2"
              >
                <Meh className="h-8 w-8" />
                <span className="font-bold">בסדר</span>
              </Button>
              <Button
                variant={mood === 'struggled' ? "default" : "outline"}
                onClick={() => setMood('struggled')}
                className="h-24 flex flex-col items-center justify-center gap-2"
              >
                <Frown className="h-8 w-8" />
                <span className="font-bold">התקשה</span>
              </Button>
            </div>
          </div>

          {/* Step 3: Voice Note (Optional) */}
          <div>
            <h3 className="text-lg font-semibold mb-3">
              3️⃣ הערה קצרה (אופציונלי)
            </h3>
            <div className="space-y-3">
              <Button
                variant={isRecording ? "destructive" : "outline"}
                onClick={toggleRecording}
                className="w-full h-16 text-lg"
                aria-pressed={isRecording}
                aria-label={isRecording ? "מקליט, לחצו לעצירת ההקלטה" : "הקלטה קולית בעברית"}
                data-testid="button-quick-session-voice"
              >
                {isRecording ? (
                  <>
                    <MicOff className="ml-2 h-6 w-6 animate-pulse" />
                    🔴 מקליט... לחצו לעצירה
                  </>
                ) : (
                  <>
                    <Mic className="ml-2 h-6 w-6" />
                    🎤 הקלטה קולית (עברית)
                  </>
                )}
              </Button>
              {isRecording && (
                <p role="status" aria-live="polite" data-testid="status-voice-recording" className="text-center text-sm font-medium text-red-700">
                  המיקרופון פעיל. הדיבור מתומלל לעברית.
                </p>
              )}
              
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="או הקלד הערה כאן..."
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
            disabled={saving || selectedGoals.length === 0}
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
                ✅ שמור מפגש ({selectedGoals.length} מטרות)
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
