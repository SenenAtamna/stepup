"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MessageSquare, Send, X, Sparkles, Loader2, Bot, User } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { anonymizeChildData, restoreRealName } from '@/utils/privacy';

interface Message {
  role: 'assistant' | 'user';
  content: string;
}

interface SmartChatSidebarProps {
  child: any;
  sessions: any[];
}

const SmartChatSidebar = ({ child, sessions }: SmartChatSidebarProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: `שלום! אני העוזר החכם שלך. אני מכיר את כל התיק של המטופל. איך אוכל לעזור לך היום?` }
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setIsLoading(true);

    try {
      // Build clinical context for the AI
      const clinicalContext = {
        patientName: child.name,
        diagnosis: child.diagnosis,
        gender: child.gender,
        age: child.age,
        background: child.background,
        strengths: child.strengths,
        adaptations: child.adaptations,
        sessions: sessions.slice(0, 15).map(s => ({ date: s.date, obs: s.observations })),
        query: userMessage
      };

      const safeData = anonymizeChildData(child, clinicalContext);

      const { data: response, error } = await supabase.functions.invoke('generate-smart-content', {
        body: {
          type: 'chat',
          question: userMessage,
          clinicalData: safeData,
          childId: child?.id,
        }
      });

      if (error) {
        console.error("[SmartChatSidebar] Invoke error:", error);
        throw new Error(error.message || "שגיאה בתקשורת עם השרת");
      }

      if (!response) {
        throw new Error("לא התקבלה תשובה מהשרת");
      }

      // Edge function returns { success: true, data: parsedResult, ... }
      const resultData = response?.data ?? response;
      
      let answerText = '';
      
      if (typeof resultData === 'string') {
        answerText = resultData;
      } else if (resultData?.answer) {
        answerText = resultData.answer;
      } else if (resultData?.summary) {
        answerText = resultData.summary;
      } else if (resultData?.content) {
        answerText = resultData.content;
      } else if (resultData?.title && resultData?.recommendations) {
        answerText = [
          resultData.title,
          resultData.summary || '',
          ...(resultData.recommendations || []).map((r: string) => `• ${r}`)
        ].filter(Boolean).join('\n\n');
      } else {
        // Fallback: stringify whatever we got (limit length)
        answerText = JSON.stringify(resultData, null, 2).slice(0, 1000);
      }

      // Restore real name in the response
      const finalText = restoreRealName(answerText, child.name);

      setMessages(prev => [...prev, { role: 'assistant', content: finalText || "מצטער, לא הצלחתי לעבד את הבקשה." }]);
    } catch (err: any) {
      console.error("[SmartChatSidebar] Chat error:", err);
      setMessages(prev => [...prev, { role: 'assistant', content: `שגיאה: ${err.message || "חלה שגיאה בתקשורת. אנא נסה שוב."}` }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <Button
        onClick={() => setIsOpen(true)}
        className={`fixed bottom-4 md:bottom-6 left-4 md:left-6 w-12 h-12 md:w-14 md:h-14 rounded-full shadow-2xl z-50 transition-all hover:scale-110 ${isOpen ? 'scale-0' : 'scale-100'}`}
      >
        <MessageSquare className="w-5 h-5 md:w-6 md:h-6" />
      </Button>

      <div className={`fixed inset-y-0 left-0 w-full sm:w-96 bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out border-r border-slate-200 flex flex-col ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="border-b p-3 md:p-4 flex flex-row items-center justify-between bg-primary text-white">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 md:w-5 md:h-5" />
            <span className="text-base md:text-lg font-semibold">התייעצות עם התיק</span>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setIsOpen(false)} className="text-white hover:bg-white/10 h-8 w-8 md:h-10 md:w-10">
            <X className="w-4 h-4 md:w-5 md:h-5" />
          </Button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 md:p-4 space-y-3 md:space-y-4 bg-slate-50">
          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] p-2.5 md:p-3 rounded-2xl text-xs md:text-sm shadow-sm ${
                msg.role === 'user'
                ? 'bg-primary text-white rounded-tl-none'
                : 'bg-white text-slate-700 border border-slate-100 rounded-tr-none'
              }`}>
                <div className="flex items-center gap-2 mb-1 opacity-70 text-[9px] md:text-[10px]">
                  {msg.role === 'user' ? <User className="w-3 h-3" /> : <Bot className="w-3 h-3" />}
                  {msg.role === 'user' ? 'אני' : 'עוזר StepUp'}
                </div>
                <div className="whitespace-pre-wrap">{msg.content}</div>
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-white p-2.5 md:p-3 rounded-2xl border border-slate-100 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span className="text-xs text-slate-400">חושב...</span>
              </div>
            </div>
          )}
        </div>

        <div className="p-3 md:p-4 border-t bg-white">
          <div className="flex gap-2">
            <Input
              placeholder="שאל משהו על המטופל..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              className="rounded-xl h-10 md:h-11 text-sm"
            />
            <Button onClick={handleSend} disabled={isLoading || !input.trim()} className="h-10 w-10 md:h-11 md:w-11 p-0 rounded-xl">
              <Send className="w-4 h-4 md:w-5 md:h-5" />
            </Button>
          </div>
          <p className="text-[8px] md:text-[9px] text-slate-400 text-center mt-2">המערכת עשויה לטעות, יש להפעיל שיקול דעת מקצועי.</p>
        </div>
      </div>
    </>
  );
};

export default SmartChatSidebar;