/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Users,
  Calendar,
  Search,
  Database,
  Copy,
  Check,
  Clock,
  ArrowLeft,
  TrendingUp,
  Activity,
  FileText,
  ChevronLeft,
  Sparkles,
  Loader2
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { showError, showSuccess } from '@/utils/toast';
import AddChildDialog from '@/components/AddChildDialog';
import SessionDialog from '@/components/SessionDialog';
import DashboardLayout from '@/components/DashboardLayout';
import MorningBriefing from '@/components/MorningBriefing';
import { Child } from '@/lib/models';
import { useTherapist } from '@/hooks/use-therapist';
import { SQL_SETUP_SCRIPT } from '@/utils/sql-templates';
import { formatAppDate } from '@/lib/utils';

const Dashboard = () => {
  const [children, setChildren] = useState<Child[]>([]);
  const [recentSessions, setRecentSessions] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isDatabaseMissing, setIsDatabaseMissing] = useState(false);
  const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();
  const { therapist, refetch: refetchTherapist } = useTherapist();

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate('/auth');
        return;
      }

      const isAdmin = therapist?.isAdmin === true || user.user_metadata?.is_admin === true;
      if (isAdmin) {
        navigate('/admin');
        return;
      }

      const trialStart = user.user_metadata.trial_start || user.created_at;
      const startDate = new Date(trialStart);
      const today = new Date();
      const diffTime = today.getTime() - startDate.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      setTrialDaysLeft(Math.max(0, 14 - diffDays));
      fetchChildren();
      fetchRecentSessions();
    };
    checkAuth();
  }, [navigate, therapist]);

  const fetchChildren = async (p = 0) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    if (p === 0) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    const from = p * 20;
    const to = from + 20 - 1;

    const { data, error } = await supabase
      .from('children')
      .select('*')
      .eq('therapist_id', user.id)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      const msg = (error.message || '').toLowerCase();
      const isMissingTable =
        msg.includes('does not exist') ||
        msg.includes('relation') ||
        msg.includes('table') ||
        error.code === '42P01' ||
        error.code === 'PGRST204';
      
      if (isMissingTable) {
        setIsDatabaseMissing(true);
      } else {
        showError(`שגיאה בטעינת מטופלים: ${error.message}`);
      }
    } else {
      setIsDatabaseMissing(false);
      const childObjects = (data || []).map(item => new Child(item));
      if (p === 0) {
        setChildren(childObjects);
      } else {
        setChildren(prev => [...prev, ...childObjects]);
      }
      setHasMore((data || []).length === 20);
      setPage(p);
    }
    setLoading(false);
    setLoadingMore(false);
  };

  const fetchRecentSessions = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data } = await supabase
      .from('sessions')
      .select('*, children!inner(name, therapist_id)')
      .eq('children.therapist_id', user.id)
      .order('date', { ascending: false })
      .limit(5);
    setRecentSessions(data || []);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SQL_SETUP_SCRIPT);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showSuccess("הקוד הועתק! הדבק אותו ב-SQL Editor ב-Supabase");
  };

  const getTodaySessions = () => {
    const daysMap: Record<number, string> = {
      0: "ראשון", 1: "שני", 2: "שלישי", 3: "רביעי", 4: "חמישי", 5: "שישי", 6: "שבת"
    };
    const todayName = daysMap[new Date().getDay()];
    
    return children.filter(child => 
      child.schedule?.some(s => s.day === todayName)
    ).map(child => ({
      child,
      time: child.schedule.find(s => s.day === todayName)?.startTime
    })).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  };

  if (isDatabaseMissing) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans" dir="rtl">
        <Card className="max-w-2xl w-full border-none shadow-2xl overflow-hidden">
          <div className="bg-primary p-6 text-white flex items-center gap-4">
            <Database className="w-10 h-10" />
            <div>
              <h2 className="text-2xl font-bold">נדרשת הגדרת מסד נתונים</h2>
              <p className="opacity-80">הטבלאות הדרושות לא נמצאו ב-Supabase שלך.</p>
            </div>
          </div>
          <CardContent className="p-8 space-y-6">
            <div className="space-y-4">
              <p className="text-slate-600">כדי שהאפליקציה תעבוד, עליך להריץ את קוד ה-SQL הבא בלוח הבקרה של Supabase (תחת <b>SQL Editor</b>):</p>
              
              <div className="relative group">
                <pre className="bg-slate-900 text-slate-300 p-6 rounded-2xl text-xs overflow-x-auto max-h-[300px] font-mono leading-relaxed">
                  {SQL_SETUP_SCRIPT}
                </pre>
                <Button 
                  size="sm" 
                  className="absolute top-4 left-4 gap-2" 
                  onClick={handleCopySql}
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? "הועתק" : "העתק קוד"}
                </Button>
              </div>
            </div>
            <Button className="w-full h-12 text-lg" onClick={() => window.location.reload()}>
              סיימתי, רענן את הדף
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const filteredChildren = children.filter(child => 
    child.name.includes(searchTerm)
  );

  const todaySessions = getTodaySessions();
  const limit = therapist?.getLimit() || 1;
  const isLimitReached = children.length >= limit;
  const weeklySessionsCount = children.reduce((acc, c) => acc + (c.schedule?.length || 0), 0);

  return (
    <DashboardLayout
      therapist={therapist}
      childCount={children.length}
      trialDaysLeft={trialDaysLeft}
      onProfileUpdate={refetchTherapist}
    >
      <div className="space-y-8">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900">שלום, {therapist?.getFirstName()}</h1>
            <p className="text-sm md:text-base text-slate-500">יש לך {children.length} מטופלים פעילים במערכת.</p>
          </div>
          <AddChildDialog onSuccess={() => fetchChildren(0)} disabled={isLimitReached} />
        </header>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          <Card className="border-none shadow-sm bg-white">
            <CardContent className="p-4 md:p-6 flex items-center gap-3 md:gap-4">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-600 shrink-0">
                <Users className="w-5 h-5 md:w-6 md:h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs text-slate-500 truncate">סה"כ מטופלים</p>
                <p className="text-xl md:text-2xl font-bold text-slate-900">{children.length}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-none shadow-sm bg-white">
            <CardContent className="p-4 md:p-6 flex items-center gap-3 md:gap-4">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-purple-50 rounded-2xl flex items-center justify-center text-purple-600 shrink-0">
                <Calendar className="w-5 h-5 md:w-6 md:h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs text-slate-500 truncate">מפגשים השבוע</p>
                <p className="text-xl md:text-2xl font-bold text-slate-900">{weeklySessionsCount}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-none shadow-sm bg-white">
            <CardContent className="p-4 md:p-6 flex items-center gap-3 md:gap-4">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-green-50 rounded-2xl flex items-center justify-center text-green-600 shrink-0">
                <TrendingUp className="w-5 h-5 md:w-6 md:h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs text-slate-500 truncate">מפגשים היום</p>
                <p className="text-xl md:text-2xl font-bold text-slate-900">{todaySessions.length}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-none shadow-sm bg-primary text-white">
            <CardContent className="p-4 md:p-6 flex items-center gap-3 md:gap-4">
              <div className="w-10 h-10 md:w-12 md:h-12 bg-white/10 rounded-2xl flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5 md:w-6 md:h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs text-primary-foreground/70 truncate">תקופת ניסיון</p>
                <p className="text-base md:text-lg font-bold truncate">עד 3 מטופלים בחינם</p>
              </div>
            </CardContent>
          </Card>
        </div>

        <MorningBriefing therapistName={therapist?.name} />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <section className="space-y-3 md:space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <Clock className="text-primary w-4 h-4 md:w-5 md:h-5" />
                  <span className="text-base md:text-xl">הלו"ז שלי להיום</span>
                </h2>
                <Button variant="ghost" size="sm" onClick={() => navigate('/calendar')} className="text-primary text-[10px] md:text-xs gap-1 h-8 md:h-9 px-2 md:px-3">
                  ללוח המלא <ChevronLeft className="w-3 h-3" />
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {todaySessions.length > 0 ? (
                  todaySessions.map(({ child, time }) => (
                    <Card key={child.id} className="border-none shadow-sm bg-white hover:shadow-md transition-all cursor-pointer group" onClick={() => navigate(`/child/${child.id}`)}>
                      <CardContent className="p-4 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-primary/5 rounded-xl flex items-center justify-center text-primary font-bold">
                            {time}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-800">{child.name}</p>
                            <p className="text-[10px] text-slate-400">{child.getAgeDisplay()}</p>
                          </div>
                        </div>
                        <ArrowLeft className="w-4 h-4 text-slate-300 group-hover:text-primary transition-colors" />
                      </CardContent>
                    </Card>
                  ))
                ) : (
                  <Card className="col-span-full border-none shadow-sm bg-slate-50/50 border border-dashed border-slate-200">
                    <CardContent className="p-6 text-center text-slate-400 text-sm">
                      אין מפגשים מתוזמנים להיום.
                    </CardContent>
                  </Card>
                )}
              </div>
            </section>

            <section className="space-y-3 md:space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
                  <Users className="text-primary w-4 h-4 md:w-5 md:h-5" />
                  <span className="text-base md:text-xl">רשימת מטופלים</span>
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    placeholder="חיפוש לפי שם..."
                    className="w-full pr-9 h-9 bg-white border border-slate-200 rounded-xl px-4 text-xs focus:ring-2 focus:ring-primary/20 outline-none"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>

              {loading ? (
                <div className="text-center py-12 md:py-20 text-slate-400 text-sm md:text-base">טוען נתונים...</div>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6">
                    {filteredChildren.length > 0 ? (
                      filteredChildren.map((child) => (
                        <Card
                          key={child.id}
                          className="border-none shadow-md hover:shadow-lg transition-shadow cursor-pointer group"
                        >
                          <CardHeader className="pb-2 p-4 md:p-6" onClick={() => navigate(`/child/${child.id}`)}>
                            <div className="flex justify-between items-start">
                              <div className="w-10 h-10 md:w-12 md:h-12 bg-slate-100 rounded-3xl flex items-center justify-center group-hover:bg-primary/10 transition-colors shrink-0">
                                <Users className="text-slate-400 group-hover:text-primary w-5 h-5 md:w-6 md:h-6" />
                              </div>
                              <span className="text-[10px] md:text-xs font-medium bg-slate-100 text-slate-500 px-2 py-1 rounded-full">
                                {child.getAgeDisplay()}
                              </span>
                            </div>
                            <CardTitle className="text-lg md:text-xl mt-3 md:mt-4">{child.name}</CardTitle>
                          </CardHeader>
                          <CardContent className="p-4 md:p-6 pt-0">
                            <p className="text-xs md:text-sm text-slate-500 line-clamp-2 mb-3 md:mb-4" onClick={() => navigate(`/child/${child.id}`)}>
                              {child.background || "אין רקע רפואי מעודכן"}
                            </p>
                            <div className="flex gap-2">
                              <Button variant="outline" size="sm" className="flex-1 text-[10px] md:text-xs h-9 md:h-10" onClick={() => navigate(`/child/${child.id}`)}>תיק מטופל</Button>
                              <SessionDialog
                                childId={child.id}
                                childName={child.name}
                                onSuccess={() => fetchChildren(0)}
                                trigger={<Button size="sm" className="flex-1 text-[10px] md:text-xs h-9 md:h-10">מפגש חדש</Button>}
                              />
                            </div>
                          </CardContent>
                        </Card>
                      ))
                    ) : (
                      <div className="col-span-full text-center py-12 md:py-20 bg-white rounded-3xl border-2 border-dashed border-slate-200">
                        <p className="text-sm md:text-base text-slate-400 px-4">לא נמצאו מטופלים. הוסף את המטופל הראשון שלך!</p>
                      </div>
                    )}
                  </div>

                  {hasMore && filteredChildren.length > 0 && (
                    <div className="flex justify-center pt-2">
                      <Button
                        variant="outline"
                        onClick={() => fetchChildren(page + 1)}
                        className="rounded-xl px-8 gap-2"
                        disabled={loadingMore}
                      >
                        {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                        טען עוד מטופלים
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <div className="space-y-8">
            <Card className="border-none shadow-sm bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Activity className="text-primary w-5 h-5" />
                  פעילות אחרונה
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-slate-100">
                  {recentSessions.length > 0 ? (
                    recentSessions.map((session) => (
                      <div 
                        key={session.id} 
                        className="p-4 hover:bg-slate-50 transition-colors cursor-pointer"
                        onClick={() => navigate(`/child/${session.child_id}`)}
                      >
                        <div className="flex justify-between items-start mb-1">
                          <p className="text-sm font-bold text-slate-800">{session.children?.name}</p>
                          <span className="text-[10px] text-slate-400">{formatAppDate(session.date)}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                          {session.observations?.replace(/\*\*/g, '').split('\n')[0]}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="p-8 text-center text-slate-400 text-xs italic">
                      אין פעילות אחרונה לתצוגה
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border-none shadow-sm bg-slate-900 text-white overflow-hidden relative">
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/20 rounded-full -mr-16 -mt-16 blur-2xl" />
              <CardContent className="p-6 space-y-4 relative z-10">
                <div className="flex items-center gap-2 text-primary font-bold text-sm">
                  <FileText className="w-4 h-4" />
                  משאבים מהירים
                </div>
                <h3 className="text-lg font-bold leading-tight">צריך עזרה בבניית תל"א?</h3>
                <p className="text-slate-400 text-xs">הכנו עבורך מדריכים מקצועיים וטפסים מוכנים להורדה.</p>
                <Button variant="secondary" className="w-full rounded-xl h-10 text-xs" onClick={() => navigate('/helpers')}>
                  למרכז המשאבים
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default Dashboard;