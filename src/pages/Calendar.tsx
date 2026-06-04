"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarIcon, Clock, Users, ChevronRight, ChevronLeft, CalendarDays, Briefcase, MessageSquare, CalendarPlus } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Therapist, Child } from '@/lib/models';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { format, startOfWeek, addDays, isSameDay } from 'date-fns';
import { he } from 'date-fns/locale';
import AddEventDialog from '@/components/AddEventDialog';

const CalendarPage = () => {
  const [therapist, setTherapist] = useState<Therapist | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [generalEvents, setGeneralEvents] = useState<any[]>([]);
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

    const { data: eventsData } = await supabase.from('calendar_events').select('*');
    setGeneralEvents(eventsData || []);
    
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const daysOfWeek = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  
  const getEventsForDate = (date: Date) => {
    const dayName = daysOfWeek[date.getDay()];
    const events: any[] = [];

    // 1. Scheduled child meetings
    children.forEach(child => {
      child.schedule?.forEach(s => {
        if (s.day === dayName) {
          events.push({
            type: 'scheduled',
            time: s.startTime,
            title: child.name,
            childId: child.id,
            color: 'bg-blue-50 text-blue-700 border-blue-100',
            icon: Users
          });
        }
      });
    });

    // 2. Recorded sessions
    sessions.forEach(session => {
      const sessionDate = new Date(session.date);
      if (isSameDay(sessionDate, date)) {
        events.push({
          type: 'recorded',
          time: format(sessionDate, 'HH:mm'),
          title: session.children?.name || 'מפגש תועד',
          childId: session.child_id,
          color: 'bg-green-50 text-green-700 border-green-100',
          icon: Users,
          isDone: true
        });
      }
    });

    // 3. General events (Family, Manager, etc.)
    generalEvents.forEach(event => {
      const eventDate = new Date(event.date);
      if (isSameDay(eventDate, date)) {
        const typeConfig: any = {
          family: { icon: Users, color: 'bg-purple-50 text-purple-700 border-purple-100' },
          manager: { icon: Briefcase, color: 'bg-amber-50 text-amber-700 border-amber-100' },
          staff: { icon: MessageSquare, color: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
          general: { icon: CalendarPlus, color: 'bg-slate-50 text-slate-700 border-slate-100' }
        };
        const config = typeConfig[event.type] || typeConfig.general;
        
        events.push({
          type: 'general',
          time: format(eventDate, 'HH:mm'),
          title: event.title,
          color: config.color,
          icon: config.icon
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
      <div className="space-y-6 md:space-y-8">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
          <div>
            <h1 className="text-xl md:text-2xl lg:text-3xl font-bold text-slate-900">יומן פגישות</h1>
            <p className="text-slate-500 text-xs md:text-sm">ניהול לו"ז טיפולים ופגישות כלליות.</p>
          </div>
          <div className="flex items-center gap-2">
            <AddEventDialog onSuccess={fetchData} />
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-sm border border-slate-100">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, -7))}>
                <ChevronRight className="w-4 h-4" />
              </Button>
              <span className="text-[10px] md:text-xs font-bold px-2 min-w-[80px] md:min-w-[100px] text-center">
                {format(weekDays[0], 'd MMM', { locale: he })}
              </span>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, 7))}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 md:gap-4">
          {weekDays.map((day, idx) => {
            const events = getEventsForDate(day);
            const isToday = isSameDay(day, new Date());
            
            return (
              <Card key={idx} className={`border-none shadow-sm overflow-hidden transition-all ${isToday ? 'ring-2 ring-primary ring-inset' : ''}`}>
                <CardHeader className={`p-2 md:p-3 text-center ${isToday ? 'bg-primary text-white' : 'bg-slate-50'}`}>
                  <p className="text-[9px] md:text-[10px] font-bold opacity-80 uppercase">{daysOfWeek[day.getDay()]}</p>
                  <p className="text-lg md:text-xl font-black">{format(day, 'd')}</p>
                </CardHeader>
                <CardContent className="p-1.5 md:p-2 space-y-1.5 md:space-y-2 min-h-[120px] md:min-h-[300px]">
                  {events.length > 0 ? (
                    events.map((event, eIdx) => (
                      <div
                        key={eIdx}
                        onClick={() => event.childId && navigate(`/child/${event.childId}`)}
                        className={`p-2 md:p-2.5 rounded-xl border text-[10px] md:text-[11px] transition-all active:scale-95 ${event.childId ? 'cursor-pointer hover:shadow-md' : ''} ${event.color}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1 font-bold">
                            <Clock className="w-2.5 h-2.5 md:w-3 md:h-3" />
                            {event.time}
                          </div>
                          <event.icon className="w-2.5 h-2.5 md:w-3 md:h-3 opacity-50" />
                        </div>
                        <div className="font-bold leading-tight">{event.title}</div>
                        {event.isDone && <div className="mt-1 text-[8px] md:text-[9px] font-bold opacity-70 flex items-center gap-1">✓ תועד</div>}
                      </div>
                    ))
                  ) : (
                    <div className="h-full flex items-center justify-center text-[9px] md:text-[10px] text-slate-300 italic text-center px-2 py-6 md:py-8">
                      אין פגישות
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4 lg:gap-6">
          <Card className="border-none shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm md:text-lg flex items-center gap-2">
                <CalendarDays className="text-primary w-4 h-4 md:w-5 md:h-5" />
                מקרא אירועים
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-2 p-2 rounded-lg bg-blue-50 text-blue-700 text-[9px] md:text-[10px] font-bold">
                <Users className="w-3 h-3" /> טיפול מתוזמן
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-purple-50 text-purple-700 text-[9px] md:text-[10px] font-bold">
                <Users className="w-3 h-3" /> שיחת משפחה
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-50 text-amber-700 text-[9px] md:text-[10px] font-bold">
                <Briefcase className="w-3 h-3" /> שיחה עם מנהלת
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-green-50 text-green-700 text-[9px] md:text-[10px] font-bold">
                <Users className="w-3 h-3" /> טיפול שתועד
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-slate-900 text-white overflow-hidden relative">
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/20 rounded-full -mr-16 -mt-16 blur-2xl" />
            <CardContent className="p-4 md:p-6 lg:p-8 flex flex-col items-center justify-center text-center space-y-3 md:space-y-4 h-full relative z-10">
              <h3 className="text-base md:text-lg font-bold">היומן שלך מסונכרן</h3>
              <p className="text-slate-400 text-[10px] md:text-xs">כל שינוי בלו"ז המטופלים או הוספת אירוע כללי יופיעו כאן מיד, גם בנייד.</p>
              <Button variant="secondary" size="sm" onClick={() => navigate('/dashboard')} className="rounded-xl h-9 md:h-10 px-4 md:px-6 text-xs md:text-sm">
                חזרה למטופלים
              </Button>
            </CardContent>
          </Card>
        </section>
      </div>
    </DashboardLayout>
  );
};

export default CalendarPage;