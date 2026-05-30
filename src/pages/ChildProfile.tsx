"use client";

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { 
  ArrowRight, 
  ClipboardList, 
  BrainCircuit, 
  Sparkles,
  Target,
  FileDown,
  TrendingUp,
  Activity,
  Trash2,
  CheckCircle2,
  Circle,
  Lock,
  Unlock,
  ShieldCheck
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';
import NewSessionDialog from '@/components/NewSessionDialog';
import EditSessionDialog from '@/components/EditSessionDialog';
import EditChildDialog from '@/components/EditChildDialog';
import SmartGeneratorDialog from '@/components/SmartGeneratorDialog';
import DashboardLayout from '@/components/DashboardLayout';
import SessionProgressChart from '@/components/SessionProgressChart';
import SmartChatSidebar from '@/components/SmartChatSidebar';
import { Child, Therapist } from '@/lib/models';

const ChildProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [child, setChild] = useState<Child | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [therapist, setTherapist] = useState<Therapist | null>(null);
  const [childCount, setChildCount] = useState(0);
  const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Dialog States
  const [smartDialogOpen, setSmartDialogOpen] = useState(false);
  const [reportType, setReportType] = useState<'iep' | 'summary' | 'report'>('summary');
  
  // Confirmation Dialog States
  const [lockChildDialogOpen, setLockChildDialogOpen] = useState(false);
  const [lockSessionDialogOpen, setLockSessionDialogOpen] = useState(false);
  const [deleteSessionDialogOpen, setDeleteSessionDialogOpen] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { navigate('/auth'); return; }

    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();
    if (profile) {
      setTherapist(new Therapist({
        id: profile.id, name: profile.full_name, email: user.email, id_number: profile.id_number,
        birth_date: profile.birth_date, profession: profile.profession, license_number: profile.license_number, institution: profile.institution
      }));
    }

    const trialStart = user.user_metadata.trial_start || user.created_at;
    const startDate = new Date(trialStart);
    const today = new Date();
    const diffTime = Math.abs(today.getTime() - startDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    setTrialDaysLeft(Math.max(0, 14 - diffDays));

    const { count } = await supabase.from('children').select('*', { count: 'exact', head: true });
    setChildCount(count || 0);

    const { data: childData, error: childError } = await supabase.from('children').select('*').eq('id', id).single();
    if (childError) { showError("שגיאה בטעינת נתוני מטופל"); navigate('/dashboard'); return; }
    setChild(new Child(childData));

    const { data: sessionsData } = await supabase.from('sessions').select('*').eq('child_id', id).order('date', { ascending: false });
    setSessions(sessionsData || []);

    setLoading(false);
  };

  useEffect(() => { fetchData(); }, [id, navigate]);

  const handleToggleChildLock = async () => {
    if (!child) return;
    const newLockState = !child.isLocked;
    
    const { error } = await supabase
      .from('children')
      .update({ is_locked: newLockState })
      .eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון נעילת התיק");
    } else {
      setChild(new Child({ ...child, is_locked: newLockState }));
      showSuccess(newLockState ? "התיק ננעל לעריכה" : "התיק נפתח לעריכה");
    }
    setLockChildDialogOpen(false);
  };

  const handleToggleSessionLock = async () => {
    if (!selectedSessionId) return;
    const session = sessions.find(s => s.id === selectedSessionId);
    if (!session) return;

    const newLockState = !session.is_locked;

    const { error } = await supabase
      .from('sessions')
      .update({ is_locked: newLockState })
      .eq('id', selectedSessionId);

    if (error) {
      showError("שגיאה בעדכון נעילת המפגש");
    } else {
      setSessions(sessions.map(s => s.id === selectedSessionId ? { ...s, is_locked: newLockState } : s));
      showSuccess(newLockState ? "המפגש ננעל" : "המפגש נפתח");
    }
    setLockSessionDialogOpen(false);
    setSelectedSessionId(null);
  };

  const handleDeleteSession = async () => {
    if (!selectedSessionId) return;
    
    const { error } = await supabase
      .from('sessions')
      .delete()
      .eq('id', selectedSessionId);

    if (error) {
      showError("שגיאה במחיקת המפגש");
    } else {
      setSessions(sessions.filter(s => s.id !== selectedSessionId));
      showSuccess("המפגש נמחק בהצלחה");
    }
    setDeleteSessionDialogOpen(false);
    setSelectedSessionId(null);
  };

  const updateGoalStatus = async (goalId: string, newStatus: 'not_started' | 'in_progress' | 'achieved') => {
    if (!child || child.isLocked) return;
    
    const updatedGoals = child.yearlyGoals.map(g => 
      g.id === goalId ? { ...g, status: newStatus } : g
    );

    const { error } = await supabase
      .from('children')
      .update({ yearly_goals: updatedGoals })
      .eq('id', child.id);

    if (error) {
      showError("שגיאה בעדכון סטטוס המטרה");
    } else {
      setChild(new Child({ ...child, yearly_goals: updatedGoals }));
      showSuccess("סטטוס המטרה עודכן");
    }
  };

  const openSmartGenerator = (type: 'iep' | 'summary' | 'report') => {
    if (!child?.isLocked) {
      showError("יש לנעול את תיק המטופל לפני הפקת דוחות");
      return;
    }
    setReportType(type);
    setSmartDialogOpen(true);
  };

  if (loading) {
    return (
      <DashboardLayout therapist={therapist} childCount={childCount} trialDaysLeft={trialDaysLeft} onProfileUpdate={fetchData}>
        <div className="space-y-8">
          <div className="flex justify-between">
            <Skeleton className="h-10 w-32" />
            <div className="flex gap-2">
              <Skeleton className="h-10 w-32" />
              <Skeleton className="h-10 w-32" />
            </div>
          </div>
          <Skeleton className="h-48 w-full rounded-3xl" />
        </div>
      </DashboardLayout>
    );
  }

  if (!child) return null;

  const isProfileComplete = child.isProfileComplete();
  const achievedGoals = child.yearlyGoals.filter(g => g.status === 'achieved').length;
  const progressPercentage = child.yearlyGoals.length > 0 ? (achievedGoals / child.yearlyGoals.length) * 100 : 0;

  return (
    <DashboardLayout therapist={therapist} childCount={childCount} trialDaysLeft={trialDaysLeft} onProfileUpdate={fetchData}>
      <div className="space-y-8 pb-20">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 -mr-2">
            <ArrowRight className="w-4 h-4" />
            חזרה לרשימת המטופלים
          </Button>
          <div className="flex gap-2">
            <Button 
              variant="outline" 
              className={`gap-2 ${child.isLocked ? 'border-primary text-primary' : 'opacity-50'}`} 
              onClick={() => openSmartGenerator('summary')}
            >
              <FileDown className="w-4 h-4" />
              סיכום טיפול
            </Button>
            <Button 
              variant={isProfileComplete && child.isLocked ? "default" : "secondary"} 
              className="gap-2" 
              disabled={!isProfileComplete || !child.isLocked} 
              onClick={() => openSmartGenerator('iep')}
            >
              {isProfileComplete && child.isLocked ? <BrainCircuit className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              הפקת תל"א חכמה
            </Button>
          </div>
        </div>

        {!child.isLocked && (
          <Alert className="bg-blue-50 border-blue-200 text-blue-900 rounded-2xl">
            <ShieldCheck className="h-5 w-5 text-blue-600" />
            <AlertTitle className="font-bold">תיק פתוח לעריכה</AlertTitle>
            <AlertDescription className="text-sm">
              כדי להפיק דוחות או תל"א, עליך לנעול את התיק לאחר סיום הזנת הנתונים.
            </AlertDescription>
          </Alert>
        )}

        {/* Patient Info & Yearly Progress */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-none shadow-sm overflow-hidden">
            <div className={`h-2 ${child.isLocked ? 'bg-primary' : isProfileComplete ? 'bg-green-500' : 'bg-amber-500'}`} />
            <CardContent className="p-6 md:p-8">
              <div className="flex flex-col md:flex-row gap-6 items-start">
                <div className="w-20 h-20 bg-slate-100 rounded-3xl flex items-center justify-center text-2xl font-bold text-primary shrink-0">
                  {child.getInitial()}
                </div>
                <div className="flex-1 space-y-4 w-full">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-2">
                        <h1 className="text-2xl font-bold text-slate-900">{child.name}</h1>
                        {child.isLocked && <Lock className="w-4 h-4 text-primary" />}
                      </div>
                      <p className="text-slate-500 text-sm">{child.getAgeDisplay()} | {child.diagnosis || "ללא אבחנה פורמלית"}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => {
                          if (child.isLocked) handleToggleChildLock();
                          else setLockChildDialogOpen(true);
                        }}
                        className={`gap-2 rounded-xl ${child.isLocked ? 'text-primary hover:bg-primary/5' : 'text-slate-400 hover:text-primary'}`}
                      >
                        {child.isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                        {child.isLocked ? "נעול" : "נעל תיק"}
                      </Button>
                      {!child.isLocked && <EditChildDialog child={child} onSuccess={fetchData} />}
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap gap-2">
                    {child.sensoryStatus && <span className="text-[10px] bg-blue-50 text-blue-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.sensoryStatus}</span>}
                    {child.motorGrossStatus && <span className="text-[10px] bg-purple-50 text-purple-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.motorGrossStatus}</span>}
                    {child.motorFineStatus && <span className="text-[10px] bg-green-50 text-green-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.motorFineStatus}</span>}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-primary text-white">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Target className="w-4 h-4" />
                התקדמות שנתית
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span>ביצוע מטרות תל"א</span>
                  <span>{Math.round(progressPercentage)}%</span>
                </div>
                <Progress value={progressPercentage} className="h-2 bg-white/20" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Progress Chart Section */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <TrendingUp className="text-primary" />
            מגמות התקדמות
          </h2>
          <Card className="border-none shadow-sm bg-white">
            <CardContent className="p-6">
              <SessionProgressChart sessions={sessions} />
            </CardContent>
          </Card>
        </section>

        {/* Goals Quick Management */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Target className="text-primary" />
            מעקב מטרות תל"א
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {child.yearlyGoals.length > 0 ? (
              child.yearlyGoals.map((goal) => (
                <Card key={goal.id} className="border-none shadow-sm hover:shadow-md transition-all">
                  <CardContent className="p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <button 
                        onClick={() => updateGoalStatus(goal.id, goal.status === 'achieved' ? 'in_progress' : 'achieved')}
                        disabled={child.isLocked}
                        className={`shrink-0 transition-colors ${child.isLocked ? 'cursor-not-allowed opacity-50' : ''} ${goal.status === 'achieved' ? 'text-green-500' : 'text-slate-300 hover:text-primary'}`}
                      >
                        {goal.status === 'achieved' ? <CheckCircle2 className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                      </button>
                      <p className={`text-sm font-medium ${goal.status === 'achieved' ? 'text-slate-400 line-through' : 'text-slate-700'}`}>
                        {goal.description}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <div className="col-span-full text-center py-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-sm">
                טרם הוגדרו מטרות שנתיות.
              </div>
            )}
          </div>
        </section>

        {/* Sessions Timeline */}
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <ClipboardList className="text-primary" />
              תיעוד מפגשים שבועי
            </h2>
            <NewSessionDialog childId={child.id} childName={child.name} onSuccess={fetchData} />
          </div>
          {sessions.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sessions.map((s) => (
                <Card key={s.id} className="border-none shadow-sm group">
                  <CardContent className="p-4">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold text-primary">{formatAppDate(s.date)}</p>
                        {s.is_locked && <Lock className="w-3 h-3 text-primary" />}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className={`h-6 w-6 transition-opacity ${s.is_locked ? 'text-primary' : 'text-slate-300 hover:text-primary opacity-0 group-hover:opacity-100'}`}
                          onClick={() => {
                            if (s.is_locked) {
                              setSelectedSessionId(s.id);
                              handleToggleSessionLock();
                            } else {
                              setSelectedSessionId(s.id);
                              setLockSessionDialogOpen(true);
                            }
                          }}
                        >
                          {s.is_locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        </Button>
                        {!s.is_locked && (
                          <>
                            <EditSessionDialog session={s} childName={child.name} onSuccess={fetchData} />
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              className="h-6 w-6 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                              onClick={() => {
                                setSelectedSessionId(s.id);
                                setDeleteSessionDialogOpen(true);
                              }}
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">{s.observations}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 text-slate-400 text-sm">
              טרם תועדו מפגשים.
            </div>
          )}
        </div>

        {/* Confirmation Dialogs */}
        <AlertDialog open={lockChildDialogOpen} onOpenChange={setLockChildDialogOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-right">נעילת תיק מטופל</AlertDialogTitle>
              <AlertDialogDescription className="text-right">
                האם אתה בטוח שברצונך לנעול את תיק המטופל? לאחר הנעילה לא ניתן יהיה לערוך את הפרופיל (אלא אם תפתח את הנעילה מחדש).
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse gap-2">
              <AlertDialogAction onClick={handleToggleChildLock} className="bg-primary">נעל תיק</AlertDialogAction>
              <AlertDialogCancel>ביטול</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={lockSessionDialogOpen} onOpenChange={setLockSessionDialogOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-right">נעילת תיעוד מפגש</AlertDialogTitle>
              <AlertDialogDescription className="text-right">
                האם אתה בטוח שברצונך לנעול תיעוד מפגש זה? לאחר הנעילה לא ניתן יהיה לערוך או למחוק אותו.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse gap-2">
              <AlertDialogAction onClick={handleToggleSessionLock} className="bg-primary">נעל מפגש</AlertDialogAction>
              <AlertDialogCancel onClick={() => setSelectedSessionId(null)}>ביטול</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={deleteSessionDialogOpen} onOpenChange={setDeleteSessionDialogOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-right">מחיקת תיעוד מפגש</AlertDialogTitle>
              <AlertDialogDescription className="text-right">
                האם אתה בטוח שברצונך למחוק את תיעוד המפגש? פעולה זו אינה ניתנת לביטול.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse gap-2">
              <AlertDialogAction onClick={handleDeleteSession} className="bg-red-600 hover:bg-red-700">מחק לצמיתות</AlertDialogAction>
              <AlertDialogCancel onClick={() => setSelectedSessionId(null)}>ביטול</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Smart Chat Sidebar */}
        <SmartChatSidebar child={child} sessions={sessions} />

        {/* Smart Generator Dialog */}
        <SmartGeneratorDialog 
          open={smartDialogOpen} 
          onOpenChange={setSmartDialogOpen} 
          childName={child.name} 
          type={reportType} 
          initialData={{
            child: child,
            sessions: sessions
          }}
        />
      </div>
    </DashboardLayout>
  );
};

export default ChildProfile;