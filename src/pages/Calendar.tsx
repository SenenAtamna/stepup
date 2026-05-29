"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarIcon, Clock, Users, ChevronRight, ChevronLeft, CalendarDays } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Therapist, Child } from '@/lib/models';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { format, startOfWeek, addDays, isSameDay } from 'date-fns';
import { he } from 'date-fns/locale';

const CalendarPage = () => {
  const [therapist, setTherapist] = useState<Therapist | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const fetchData = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate('/auth'); return; }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();
    if (profile) {
      setTherapist(new Therapist({
        id: profile.id, name: profile.full_name, email: user.email, id_number: profile.id_number
      }));
    }

    const { data: childrenData } = await supabase.from('children').select('*');
    const childObjects = (childrenData || []).map(c => new Child(c));
    setChildren(childObjects);

    const { data: sessionsData } = await supabase.from('sessions').select('*, children(name)');
    setSessions(sessionsData || []);
    
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const daysOfWeek = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  
  const getEventsForDate = (date: Date) => {
    const dayName = daysOfWeek[date.getDay()];
    const events: any[] = [];

    // Add recurring scheduled meetings
    children.forEach(child => {
      child.schedule?.forEach(s => {
        if (s.day === dayName) {
          events.push({
            type: 'scheduled',
            time: s.startTime,
            endTime: s.endTime,
            title: child.name,
            childId: child.id,
            color: 'bg-blue-50 text-blue-700 border-blue-100'
          });
        }
      });
    });

    // Add actual recorded sessions
    sessions.forEach(session => {
      const sessionDate = new Date(session.date);
      if (isSameDay(sessionDate, date)) {
        events.push({
          type: 'recorded',
          time: format(sessionDate, 'HH:mm'),
          title: session.children?.name || 'מפגש תועד',
          childId: session.child_id,
          color: 'bg-green-50 text-green-700 border-green-100'
        });
      }
    });

    return events.sort((a, b) => a.time.localeCompare(b.time));
  };

  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 0 });
  const weekDays = Array.from({ length: 6 }).map((_, i) => addDays(weekStart, i));

  return (
    <DashboardLayout 
      therapist={therapist} 
      childCount={children.length} 
      trialDaysLeft={null}
      onProfileUpdate={fetchData}
    >
      <div className="space-y-8">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">יומן פגישות</h1>
            <p className="text-slate-500">ניהול ומעקב אחר לו"ז הטיפולים השבועי שלך.</p>
          </div>
          <div className="flex items-center gap-2 bg-white p-1 rounded-2xl shadow-sm border border-slate-100">
            <Button variant="ghost" size="icon" onClick={() => setSelectedDate(addDays(selectedDate, -7))}>
              <ChevronRight className="w-5 h-5" />
            </Button>
            <span className="font-bold px-4 min-w-[140px] text-center">
              {format(weekDays[0], 'd MMM', { locale: he })} - {format(weekDays[5], 'd MMM', { locale: he })}
            </span>
            <Button variant="ghost" size="icon" onClick={() => setSelectedDate(addDays(selectedDate, 7))}>
              <ChevronLeft className="w-5 h-5" />
            </Button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-6 gap-4">
          {weekDays.map((day, idx) => {
            const events = getEventsForDate(day);
            const isToday = isSameDay(day, new Date());
            
            return (
              <Card key={idx} className={`border-none shadow-sm overflow-hidden ${isToday ? 'ring-2 ring-primary ring-inset' : ''}`}>
                <CardHeader className={`p-3 text-center ${isToday ? 'bg-primary text-white' : 'bg-slate-50'}`}>
                  <p className="text-xs font-bold opacity-80">{daysOfWeek[day.getDay()]}</p>
                  <p className="text-lg font-black">{format(day, 'd')}</p>
                </CardHeader>
                <CardContent className="p-2 space-y-2 min-h-[300px]">
                  {events.length > 0 ? (
                    events.map((event, eIdx) => (
                      <div 
                        key={eIdx} 
                        onClick={() => navigate(`/child/${event.childId}`)}
                        className={`p-2 rounded-xl border text-[10px] cursor-pointer hover:shadow-md transition-all ${event.color}`}
                      >
                        <div className="flex items-center gap-1 font-bold mb-1">
                          <Clock className="w-3 h-3" />
                          {event.time}
                        </div>
                        <div className="font-bold truncate">{event.title}</div>
                        {event.type === 'recorded' && <div className="mt-1 opacity-70">✓ תועד</div>}
                      </div>
                    ))
                  ) : (
                    <div className="h-full flex items-center justify-center text-[10px] text-slate-300 italic text-center px-2">
                      אין פגישות
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="border-none shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <CalendarDays className="text-primary w-5 h-5" />
                סיכום שבועי
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl">
                <span className="text-slate-600">סה"כ פגישות מתוכננות</span>
                <span className="text-2xl font-bold text-primary">
                  {weekDays.reduce((acc, day) => acc + getEventsForDate(day).filter(e => e.type === 'scheduled').length, 0)}
                </span>
              </div>
              <div className="flex justify-between items-center p-4 bg-green-50 rounded-2xl">
                <span className="text-green-700">פגישות שתועדו השבוע</span>
                <span className="text-2xl font-bold text-green-700">
                  {weekDays.reduce((acc, day) => acc + getEventsForDate(day).filter(e => e.type === 'recorded').length, 0)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-slate-900 text-white">
            <CardContent className="p-8 flex flex-col items-center justify-center text-center space-y-4 h-full">
              <div className="bg-white/10 p-4 rounded-full">
                <Users className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold">צריך להוסיף מטופל?</h3>
              <p className="text-slate-400 text-sm">הוסף מטופל חדש והגדר לו לו"ז קבוע כדי שהוא יופיע כאן ביומן באופן אוטומטי.</p>
              <Button variant="secondary" onClick={() => navigate('/dashboard')} className="rounded-xl">
                חזרה למסך מטופלים
              </Button>
            </CardContent>
          </Card>
        </section>
      </div>
    </DashboardLayout>
  );
};

export default CalendarPage;