"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { 
  Send, 
  Sparkles, 
  Bot, 
  User, 
  Loader2, 
  FileEdit, 
  CheckCircle,
  Database,
  ArrowRight,
  BrainCircuit
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import { Child } from '@/lib/models';

interface Message {
  id: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  created_at: string;
}

interface IntakeChatProps {
  child: Child;
  profession?: string | null;
  onProfileUpdated: () => void;
}

const IntakeChat = ({ child, profession, onProfileUpdated }: IntakeChatProps) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const isSeedingRef = useRef(false);

  const fetchMessages = async () => {
    try {
      const { data, error } = await supabase
        .from('intake_chat_messages')
        .select('*')
        .eq('child_id', child.id)
        .order('created_at', { ascending: true });

      if (error) throw error;

      if (data && data.length > 0) {
        setMessages(data);
      } else if (!isSeedingRef.current) {
        // Seed initial message if log is empty
        await seedInitialMessages();
      }
    } catch (err: any) {
      console.error("Error fetching chat:", err);
      showError("שגיאה בטעינת היסטוריית השיחה");
    } finally {
      setInitialLoading(false);
    }
  };

  const seedInitialMessages = async () => {
    if (isSeedingRef.current) return;
    isSeedingRef.current = true;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        isSeedingRef.current = false;
        return;
      }

      // Idempotency: re-check before seeding to avoid duplicate welcome messages
      const { data: existing, error: existingErr } = await supabase
        .from('intake_chat_messages')
        .select('*')
        .eq('child_id', child.id)
        .order('created_at', { ascending: true });

      if (existingErr) throw existingErr;
      if (existing && existing.length > 0) {
        setMessages(existing);
        isSeedingRef.current = false;
        return;
      }

      const pronouns = child.gender === 'נקבה' ? 'שלה' : 'שלו';
      const profName = profession || 'ריפוי בעיסוק';

      const initialAssistantMessage = `שלום! אני עוזר הטיפול החכם שלך בתחום ${profName}. 
אני כאן כדי לעזור לך לבנות את הפרופיל התפקודי והקליני של ${child.name} לצורך כתיבת תוכנית הטיפול והתל"א.
תוכל/י לעדכן את השדות השונים בטופס הקיים (שיופיעו כאן בצורה מרוכזת), או פשוט לתאר לי את ${child.name} במילים שלך - מהן החוזקות, הקשיים והמאפיינים הייחודיים ${pronouns}? 
כשיהיו עדכונים, לחץ/י על כפתור השליחה ואני אסנכרן את המידע ישירות לפרופיל המטופל.`;

      // 1. Insert System message
      const { data: sysData, error: sysErr } = await supabase
        .from('intake_chat_messages')
        .insert({
          child_id: child.id,
          therapist_id: user.id,
          role: 'system',
          content: 'מערכת: התחלת תהליך אינטייק קליני רציף.'
        })
        .select()
        .single();

      if (sysErr) throw sysErr;

      // 2. Insert Assistant welcome message
      const { data: astData, error: astErr } = await supabase
        .from('intake_chat_messages')
        .insert({
          child_id: child.id,
          therapist_id: user.id,
          role: 'assistant',
          content: initialAssistantMessage
        })
        .select()
        .single();

      if (astErr) throw astErr;

      setMessages([sysData, astData]);
    } catch (err: any) {
      console.error("Error seeding initial chat:", err);
    } finally {
      isSeedingRef.current = false;
    }
  };

  useEffect(() => {
    if (child.id) {
      fetchMessages();
    }
  }, [child.id]);

  useEffect(() => {
    // Auto-scroll to bottom of chat
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    
    const textToSend = inputValue.trim();
    // Allow sending empty string if they edited the profile form and just want to trigger the AI sync once
    if (!textToSend && messages.length > 0) {
      // Check if there are unsynced form edits (user messages at the end with no assistant response)
      const lastMsg = messages[messages.length - 1];
      if (lastMsg.role !== 'user') {
        showError("נא להזין הודעה או לעדכן פרטים בטופס לפני שליחה לעיבוד.");
        return;
      }
    }

    setLoading(true);
    setInputValue('');

    // Pre-insert user message in local UI state for responsiveness if they typed something
    let tempUserMsg: Message | null = null;
    if (textToSend) {
      tempUserMsg = {
        id: 'temp-id',
        role: 'user',
        content: textToSend,
        created_at: new Date().toISOString()
      };
      setMessages(prev => [...prev, tempUserMsg!]);
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        showError("חיבור פג תוקף, אנא התחבר מחדש");
        if (tempUserMsg) {
          setMessages(prev => prev.filter(m => m.id !== 'temp-id'));
        }
        setInputValue(textToSend);
        setLoading(false);
        return;
      }

      const { data: resData, error: invokeError } = await supabase.functions.invoke('generate-smart-content', {
        body: {
          type: 'intake_chat',
          childId: child.id,
          message: textToSend || undefined,
          profession: profession || undefined,
        },
      });

      if (invokeError) {
        throw new Error(invokeError.message || "שגיאה בתקשורת עם שרת ה-AI");
      }

      if (resData?.success) {
        if (resData.data?.profileUpdated) {
          showSuccess("הפרופיל סונכרן והתעדכן בהצלחה מבסיס הנתונים!");
          onProfileUpdated();
        } else {
          showSuccess("ההודעה התקבלה בהצלחה");
        }
        
        // Refresh full message log from DB to get correct IDs and correct chronological order
        const { data: updatedData } = await supabase
          .from('intake_chat_messages')
          .select('*')
          .eq('child_id', child.id)
          .order('created_at', { ascending: true });
        
        if (updatedData) {
          setMessages(updatedData);
        }
      } else {
        throw new Error(resData.error || "שגיאה בלתי צפויה בעיבוד");
      }
    } catch (err: any) {
      console.error("Error sending message to AI:", err);
      showError(err.message || "שגיאה בעיבוד ההודעה");
      // Rollback temporary user message if failed
      if (textToSend) {
        setMessages(prev => prev.filter(m => m.id !== 'temp-id'));
      }
    } finally {
      setLoading(false);
    }
  };

  const isFormLog = (content: string) => {
    return content.startsWith("עדכון פרטי פרופיל בטופס:");
  };

  const formatFormLog = (content: string) => {
    // Remove header and display nicely
    const lines = content.split('\n').slice(1);
    return (
      <div className="space-y-1 text-slate-600 text-xs">
        <div className="font-bold flex items-center gap-1.5 text-primary text-[11px] mb-1">
          <FileEdit className="w-3.5 h-3.5" />
          עדכון שדות פרופיל מהטופס
        </div>
        {lines.map((l, i) => (
          <div key={i} className="pr-2 border-r-2 border-primary/30 py-0.5 leading-relaxed">
            {l.replace(/^-\s*/, '')}
          </div>
        ))}
      </div>
    );
  };

  if (initialLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm">טוען את היסטוריית השיחה...</p>
      </div>
    );
  }

  return (
    <Card className="border-none shadow-sm rounded-3xl overflow-hidden bg-slate-50/50">
      <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-primary/15 flex items-center justify-center text-primary">
            <BrainCircuit className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-sm">שיחת אינטייק וסנכרון פרופיל חכם</h3>
            <p className="text-[10px] text-slate-400">תיעוד רציף ומסונכרן בזמן אמת מול ה-AI</p>
          </div>
        </div>
        {profession && (
          <span className="text-[10px] bg-primary/10 text-primary px-2.5 py-1 rounded-full font-bold border border-primary/10">
            עוזר: {profession}
          </span>
        )}
      </div>

      <CardContent className="p-0">
        {/* Messages Container */}
        <div className="h-[420px] overflow-y-auto p-4 md:p-6 space-y-4 bg-white/40">
          {messages.map((msg) => {
            if (msg.role === 'system') {
              return (
                <div key={msg.id} className="flex justify-center my-2">
                  <span className="text-[10px] bg-slate-100 border border-slate-200/60 text-slate-500 px-3 py-1 rounded-full font-medium">
                    {msg.content}
                  </span>
                </div>
              );
            }

            const isUser = msg.role === 'user';
            const isLog = isUser && isFormLog(msg.content);

            return (
              <div
                key={msg.id}
                className={`flex gap-3 max-w-[85%] md:max-w-[75%] ${isUser ? 'mr-auto flex-row-reverse text-right' : 'ml-auto text-left'}`}
              >
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${isUser ? 'bg-primary/5 border-primary/10 text-primary' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
                  {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4 text-primary" />}
                </div>

                <div className={`p-3.5 rounded-2xl shadow-sm leading-relaxed text-xs md:text-sm ${
                  isLog 
                    ? 'bg-slate-50 border border-slate-200/80 rounded-tr-none' 
                    : isUser 
                      ? 'bg-primary text-white rounded-tr-none' 
                      : 'bg-white border border-slate-100 rounded-tl-none text-slate-800'
                }`}>
                  {isLog ? (
                    formatFormLog(msg.content)
                  ) : (
                    <span className="whitespace-pre-wrap">{msg.content}</span>
                  )}
                  <div className={`text-[9px] mt-1.5 ${isUser && !isLog ? 'text-white/60' : 'text-slate-400'}`}>
                    {new Date(msg.created_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex gap-3 max-w-[75%] ml-auto text-left">
              <div className="w-8 h-8 rounded-full bg-slate-50 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0 animate-pulse">
                <Bot className="w-4 h-4 text-primary" />
              </div>
              <div className="p-4 rounded-2xl bg-white border border-slate-100 rounded-tl-none shadow-sm flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-xs text-slate-400 font-medium">עוזר ה-AI מעבד את הנתונים ומעדכן את פרופיל המטופל...</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Input Form */}
        <form onSubmit={handleSend} className="p-4 bg-white border-t border-slate-100 space-y-3">
          <div className="relative flex items-end gap-2 bg-slate-50 rounded-2xl border border-slate-200/80 p-2 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10 transition-all">
            <Textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="תאר/י את ההתקדמות, קשיים או מידע חדש על המטופל (למשל: 'הפגין קשיים מוטוריים בלמידה ורגישות לרעש...')"
              disabled={loading || child.isLocked}
              rows={2}
              className="flex-1 bg-transparent border-none resize-none focus-visible:ring-0 focus-visible:ring-offset-0 text-xs md:text-sm h-12 leading-relaxed"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend(e);
                }
              }}
            />
            <Button
              type="submit"
              size="icon"
              disabled={loading || child.isLocked}
              className="h-10 w-10 rounded-xl bg-primary hover:bg-primary/90 text-white shrink-0 shadow-md shadow-primary/15 transition-transform active:scale-95"
            >
              <Send className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-center gap-2 text-[10px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-primary" />
              <span>המידע שתקליד או שתשנה בטופס יסונכרן ישירות לשדות הפרופיל בבסיס הנתונים בלחיצה על כפתור השליחה.</span>
            </div>
            {child.isLocked && (
              <span className="text-red-500 font-bold">התיק נעול לעריכה - לא ניתן להוסיף הודעות.</span>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
};

export default IntakeChat;
