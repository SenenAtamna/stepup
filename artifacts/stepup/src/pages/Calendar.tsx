/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, Users, ChevronRight, ChevronLeft, CalendarDays, Briefcase, MessageSquare, CalendarPlus, Pencil } from 'lucide-react';
import { useChildren } from '@/hooks/use-children';
import { useTherapistSessions } from '@/hooks/use-sessions';
import { useCalendarEvents } from '@/hooks/use-calendar-events';
import { useAuth } from '@/components/AuthProvider';
import { useNavigate } from 'react-router-dom';
import { format, startOfWeek, addDays, isSameDay } from 'date-fns';
import { he } from 'date-fns/locale';
import AddEventDialog from '@/components/AddEventDialog';
import RecurringScheduleDialog from '@/components/RecurringScheduleDialog';

const CalendarPage = () => {
  const [selectedDate, setSelectedDate] = useState(new Date());
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const {
    data: children = [],
    isLoading: childrenLoading,
    isError: childrenError,
    refetch: refetchChildren,
  } = useChildren();
  const { data: sessions = [] } = useTherapistSessions();
  const { data: generalEvents = [], refetch: refetchEvents } = useCalendarEvents();

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [authLoading, user, navigate]);

  const daysOfWeek = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  
  const getEventsForDate = (date: Date) => {
    const dayName = daysOfWeek[date.getDay()];
    const events: any[] = [];

     // 1. Recurring child meetings. These are visual occurrences only and
     // never become rows in the sessions table.
     children.forEach(child => {
       child.schedule?.forEach((s, scheduleIndex) => {
        if (s.day === dayName) {
          events.push({
            type: 'scheduled',
            time: s.startTime,
             endTime: s.endTime,
            title: child.name,
            childId: child.id,
             scheduleIndex,
             child,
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
  const weekDays = Array.from({ length: 7 }).map((_, i) => addDays(weekStart, i));

  return (
      <div className="min-w-0 space-y-6 md:space-y-8">
        <header className="flex min-w-0 flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl lg:text-3xl font-bold text-slate-900">יומן פגישות</h1>
            <p className="text-slate-500 text-xs md:text-sm">ניהול לו"ז טיפולים ופגישות כלליות.</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
            <div className="flex-1 md:flex-none">
              <RecurringScheduleDialog
                children={children}
                onSuccess={() => {
                  void refetchChildren();
                }}
              />
            </div>
            <div className="flex-1 md:flex-none">
              <AddEventDialog onSuccess={() => refetchEvents()} />
            </div>
            <div className="flex shrink-0 items-center gap-1 bg-white p-1 rounded-xl shadow-sm border border-slate-100">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, -7))} aria-label="שבוע קודם">
                <ChevronRight className="w-4 h-4" />
              </Button>
              <span className="text-[10px] md:text-xs font-bold px-2 min-w-[80px] md:min-w-[100px] text-center">
                {format(weekDays[0], 'd MMM', { locale: he })}
              </span>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, 7))} aria-label="שבוע הבא">
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </header>

         {childrenLoading ? (
           <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 md:gap-4" aria-label="טוען מערכת שעות">
             {weekDays.map((day) => (
               <Card key={day.toISOString()} className="border-none shadow-sm">
                 <CardHeader className="h-[72px] animate-pulse bg-slate-100 p-3" />
                 <CardContent className="min-h-[120px] animate-pulse bg-white p-2 md:min-h-[300px]" />
               </Card>
             ))}
           </div>
         ) : childrenError ? (
           <Card className="border border-red-100 bg-red-50 shadow-none">
             <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
               <p className="font-bold text-red-700">לא הצלחנו לטעון את מערכת השעות.</p>
               <p className="text-xs text-red-600">אפשר לנסות שוב בלי לשנות את הנתונים שכבר נשמרו.</p>
               <Button variant="outline" onClick={() => void refetchChildren()}>נסה שוב</Button>
             </CardContent>
           </Card>
         ) : (
           <>
           {children.length === 0 && (
             <Card className="mb-3 border border-dashed border-slate-200 bg-white shadow-none">
               <CardContent className="flex flex-col items-center gap-2 py-6 text-center">
                 <Users className="h-6 w-6 text-slate-300" />
                 <p className="font-bold text-slate-700">אין עדיין מטופלים במערכת השעות</p>
                 <p className="text-xs text-slate-500">אחרי הוספת מטופל/ת אפשר להגדיר כאן טיפול חוזר שבועי.</p>
                 <Button variant="outline" size="sm" onClick={() => navigate('/dashboard')}>הוספת מטופל/ת</Button>
               </CardContent>
             </Card>
           )}
           <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 md:gap-4" dir="rtl">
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
                         className={`min-h-11 break-words p-2 md:p-2.5 rounded-xl border text-[10px] md:text-[11px] transition-all active:scale-95 ${event.childId ? 'cursor-pointer hover:shadow-md' : ''} ${event.color}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1 font-bold">
                            <Clock className="w-2.5 h-2.5 md:w-3 md:h-3" />
                             {event.time}{event.endTime ? `–${event.endTime}` : ""}
                          </div>
                          <event.icon className="w-2.5 h-2.5 md:w-3 md:h-3 opacity-50" />
                        </div>
                        <div className="font-bold leading-tight">{event.title}</div>
                         {event.type === 'scheduled' && event.child && (
                           <div className="mt-2 flex items-center gap-1 border-t border-current/10 pt-1">
                             <RecurringScheduleDialog
                               children={children}
                               child={event.child}
                               scheduleIndex={event.scheduleIndex}
                               onSuccess={() => void refetchChildren()}
                               trigger={
                                 <Button
                                   type="button"
                                   variant="ghost"
                                   size="sm"
                                   className="h-6 min-w-0 flex-1 justify-center gap-1 px-1 text-[9px] text-current hover:bg-white/60"
                                   onClick={(clickEvent) => clickEvent.stopPropagation()}
                                 >
                                   <Pencil className="h-3 w-3" />עריכה
                                 </Button>
                               }
                             />
                             <Button
                               type="button"
                               variant="ghost"
                               size="sm"
                               className="h-6 min-w-0 flex-1 justify-center gap-1 px-1 text-[9px] text-current hover:bg-white/60"
                               onClick={(clickEvent) => {
                                 clickEvent.stopPropagation();
                                 navigate(`/child/${event.childId}`);
                               }}
                             >
                               <Users className="h-3 w-3" />תיק מטופל
                             </Button>
                           </div>
                         )}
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
        </>
        )}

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
                 <Users className="w-3 h-3" /> טיפול חוזר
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
  );
};

export default CalendarPage;