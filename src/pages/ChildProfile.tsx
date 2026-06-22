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
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import {
  ArrowRight,
  ClipboardList,
  BrainCircuit,
  Target,
  FileDown,
  TrendingUp,
  Activity,
  Trash2,
  CheckCircle2,
  Circle,
  Lock,
  Unlock,
  ShieldCheck,
  Heart,
  Sparkles
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';
import SessionDialog from '@/components/SessionDialog';
import EditChildDialog from '@/components/EditChildDialog';
import SmartGeneratorDialog from '@/components/SmartGeneratorDialog';
import DashboardLayout from '@/components/DashboardLayout';
import SessionProgressChart from '@/components/SessionProgressChart';
import SmartChatSidebar from '@/components/SmartChatSidebar';
import ClinicalInsights from '@/components/ClinicalInsights';
import CollaboratorsDialog from '@/components/CollaboratorsDialog';
import ChildFiles from '@/components/ChildFiles';
import AIAgentPanel from '@/components/AIAgentPanel';
import { Child, Session } from '@/lib/models';
import { useTherapist } from '@/hooks/use-therapist';
import { useAIReports } from '@/hooks/use-ai-reports';
import { Search, Copy, Check, Eye } from 'lucide-react';
import { Input } from "@/components/ui/input";

const ChildProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [child, setChild] = useState<Child | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedSessionId, setCopiedSessionId] = useState<string | null>(null);
  const { therapist, refetch: refetchTherapist } = useTherapist();
  const { reports } = useAIReports(id);

  const [childCount, setChildCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [smartDialogOpen, setSmartDialogOpen] = useState(false);
  const [reportType, setReportType] = useState<'iep' | 'summary' | 'parent_snapshot'>('summary');
  const [forceIepDialogOpen, setForceIepDialogOpen] = useState(false);
  
  const [lockChildDialogOpen, setLockChildDialogOpen] = useState(false);
  const [lockSessionDialogOpen, setLockSessionDialogOpen] = useState(false);
  const [deleteSessionDialogOpen, setDeleteSessionDialogOpen] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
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

    const { count } = await supabase.from('children').select('*', { count: 'exact', head: true });
    setChildCount(count || 0);

    const { data: childData, error: childError } = await supabase.from('children').select('*').eq('id', id).single();
    if (childError) {
      showError("שגיאה בטעינת נתוני מטופל");
      navigate('/dashboard');
      return;
    }
    
    // Load relational goals with JSONB fallback
    let relationalGoals: any[] = [];
    try {
      const { data: relGoalsData } = await supabase
        .from('yearly_goals')
        .select('*')
        .eq('child_id', id);
      if (relGoalsData && relGoalsData.length > 0) {
        relationalGoals = relGoalsData;
      }
    } catch (e) {
      console.log("Could not load relational goals, falling back to JSONB:", e);
    }

    const childObj = new Child(childData);
    if (relationalGoals.length > 0) {
      childObj.yearlyGoals = relationalGoals;
    }
    setChild(childObj);

    const { data: sessionsData } = await supabase.from('sessions').select('*').eq('child_id', id).order('date', { ascending: false });
    setSessions(sessionsData || []);

    setLoading(false);
  };

  useEffect(() => { fetchData(); }, [id, navigate, therapist]);

  const handleToggleChildLock = async () => {
    if (!child) return;
    const newLockState = !child.isLocked;
    const { error } = await supabase.from('children').update({ is_locked: newLockState }).eq('id', child.id);
    if (error) showError("שגיאה בעדכון נעילת התיק");
    else {
      const updated = child.toDb();
      updated.is_locked = newLockState;
      setChild(new Child(updated));
      showSuccess(newLockState ? "התיק ננעל לעריכה" : "התיק נפתח לעריכה");

      if (newLockState) {
        showSuccess("התיק ננעל. הניתוח החכם מתבצע ברקע...");
        try {
          supabase.functions.invoke('generate-smart-content', {
            body: {
              type: "initial_iep",
              childId: child.id,
            },
          }).catch((e) => console.log("Background smart call:", e));
        } catch {
        }
      }
    }
    setLockChildDialogOpen(false);
  };

  const handleToggleSessionLock = async () => {
    if (!selectedSessionId) return;
    const session = sessions.find(s => s.id === selectedSessionId);
    if (!session) return;
    const newLockState = !session.is_locked;
    const { error } = await supabase.from('sessions').update({ is_locked: newLockState }).eq('id', selectedSessionId);
    if (error) showError("שגיאה בעדכון נעילת המפגש");
    else {
      setSessions(sessions.map(s => s.id === selectedSessionId ? { ...s, is_locked: newLockState } : s));
      showSuccess(newLockState ? "המפגש ננעל" : "המפגש נפתח");
    }
    setLockSessionDialogOpen(false);
    setSelectedSessionId(null);
  };

  const handleDeleteSession = async () => {
    if (!selectedSessionId) return;
    const { error } = await supabase.from('sessions').delete().eq('id', selectedSessionId);
    if (error) showError("שגיאה במחיקת המפגש");
    else {
      setSessions(sessions.filter(s => s.id !== selectedSessionId));
      showSuccess("המפגש נמחק בהצלחה");
    }
    setDeleteSessionDialogOpen(false);
    setSelectedSessionId(null);
  };

  const updateGoalStatus = async (goalId: string, newStatus: 'not_started' | 'in_progress' | 'achieved') => {
    if (!child || child.isLocked) return;

    let relationalSuccess = false;
    try {
      const { error: relError } = await supabase
        .from('yearly_goals')
        .update({ status: newStatus })
        .eq('id', goalId)
        .eq('child_id', child.id);
      if (!relError) relationalSuccess = true;
    } catch (e) {
      console.log("Could not update relational goal status:", e);
    }

    const updatedGoals = child.yearlyGoals.map(g => g.id === goalId ? { ...g, status: newStatus } : g);
    const { error } = await supabase.from('children').update({ yearly_goals: updatedGoals }).eq('id', child.id);
    
    if (error && !relationalSuccess) {
      showError("שגיאה בעדכון סטטוס המטרה");
    } else {
      const updated = {
        ...child.toDb(),
        yearly_goals: updatedGoals
      };
      setChild(new Child(updated));
      showSuccess("סטטוס המטרה עודכן");
    }
  };

  const openSmartGenerator = (type: 'iep' | 'summary' | 'parent_snapshot') => {
    if (!child?.isLocked) {
      showError("יש לנעול את תיק המטופל לפני הפקת דוחות");
      return;
    }
    setReportType(type);
    setSmartDialogOpen(true);
  };

  const handleCopySession = (session: Session) => {
    navigator.clipboard.writeText(session.observations);
    setCopiedSessionId(session.id);
    showSuccess("התיעוד הועתק ללוח");
    setTimeout(() => setCopiedSessionId(null), 2000);
  };

  if (loading) {
    return (
      <DashboardLayout therapist={therapist} childCount={childCount} trialDaysLeft={null} onProfileUpdate={refetchTherapist}>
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

  const filteredSessions = sessions.filter(s =>
    s.observations.toLowerCase().includes(searchTerm.toLowerCase()) ||
    formatAppDate(s.date).includes(searchTerm)
  );

  const isProfileComplete = child.isProfileComplete();
  const achievedGoals = child.yearlyGoals.filter(g => g.status === 'achieved').length;
  const progressPercentage = child.yearlyGoals.length > 0 ? (achievedGoals / child.yearlyGoals.length) * 100 : 0;
  
  const existingIep = reports.find(r => r.type === 'iep');

  return (
    <DashboardLayout therapist={therapist} childCount={childCount} trialDaysLeft={null} onProfileUpdate={refetchTherapist}>
      <div className="space-y-8 pb-20">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 md:gap-4">
          <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 -mr-2 text-xs md:text-sm">
            <ArrowRight className="w-4 h-4" />
            חזרה לרשימת המטופלים
          </Button>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <Button variant="outline" className={`gap-2 text-[10px] md:text-xs h-9 md:h-10 ${child.isLocked ? 'border-pink-200 text-pink-600 bg-pink-50/30' : 'opacity-50'}`} onClick={() => openSmartGenerator('parent_snapshot')}>
              <Heart className="w-3 h-3 md:w-4 md:h-4" />
              עדכון להורים
            </Button>
            <Button variant="outline" className={`gap-2 text-[10px] md:text-xs h-9 md:h-10 ${child.isLocked ? 'border-primary text-primary' : 'opacity-50'}`} onClick={() => openSmartGenerator('summary')}>
              <FileDown className="w-3 h-3 md:w-4 md:h-4" />
              סיכום טיפול
            </Button>
            {existingIep ? (
              <div className="flex items-center gap-2">
                <Button variant="secondary" className="gap-2 text-[10px] md:text-xs h-9 md:h-10" onClick={() => {
                  // Wait for reports tab implementation or just open generator modal with warning
                  setForceIepDialogOpen(true);
                }}>
                  <Target className="w-3 h-3 md:w-4 md:h-4" />
                  חדש תל"א
                </Button>
                <Button variant="default" className="gap-2 text-[10px] md:text-xs h-9 md:h-10" onClick={() => {
                  // In MVP, we can open the SmartGeneratorDialog but it won't show the existing one properly yet without modifying it, 
                  // or we can scroll down to the AI Agent Panel where reports are.
                  // For now we will rely on AIAgentPanel below to show it.
                  document.getElementById('ai-agent-panel')?.scrollIntoView({ behavior: 'smooth' });
                  showSuccess("ראה תל\"א קיים בחלונית הניתוח החכם למטה");
                }}>
                  <Eye className="w-3 h-3 md:w-4 md:h-4" />
                  צפה בתל"א קיים
                </Button>
              </div>
            ) : (
              <Button variant={isProfileComplete && child.isLocked ? "default" : "secondary"} className="gap-2 text-[10px] md:text-xs h-9 md:h-10" disabled={!isProfileComplete || !child.isLocked} onClick={() => openSmartGenerator('iep')}>
                {isProfileComplete && child.isLocked ? <BrainCircuit className="w-3 h-3 md:w-4 md:h-4" /> : <Lock className="w-3 h-3 md:w-4 md:h-4" />}
                הפקת תל"א
              </Button>
            )}
          </div>
        </div>

        {!child.isLocked && (
          <Alert className="bg-blue-50 border-blue-200 text-blue-900 rounded-2xl">
            <ShieldCheck className="h-5 w-5 text-blue-600" />
            <AlertTitle className="font-bold">תיק פתוח לעריכה</AlertTitle>
            <AlertDescription className="text-sm">כדי להפיק דוחות או תל"א, עליך לנעול את התיק לאחר סיום הזנת הנתונים.</AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-none shadow-sm overflow-hidden">
            <div className={`h-2 ${child.isLocked ? 'bg-primary' : isProfileComplete ? 'bg-green-500' : 'bg-amber-500'}`} />
            <CardContent className="p-4 md:p-6 lg:p-8">
              <div className="flex flex-col md:flex-row gap-4 md:gap-6 items-start">
                <div className="w-16 h-16 md:w-20 md:h-20 bg-slate-100 rounded-3xl flex items-center justify-center text-xl md:text-2xl font-bold text-primary shrink-0">
                  {child.getInitial()}
                </div>
                <div className="flex-1 space-y-3 md:space-y-4 w-full">
                  <div className="flex flex-col sm:flex-row justify-between items-start gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900">{child.name}</h1>
                        {child.isLocked && <Lock className="w-4 h-4 text-primary" />}
                      </div>
                      <p className="text-slate-500 text-xs md:text-sm">{child.getAgeDisplay()} | {child.diagnosis || "ללא אבחנה פורמלית"}</p>
                    </div>
                    <div className="flex gap-2">
                      <CollaboratorsDialog childId={child.id} childName={child.name} />
                      <Button variant="ghost" size="sm" onClick={() => { if (child.isLocked) handleToggleChildLock(); else setLockChildDialogOpen(true); }} className={`gap-2 rounded-xl text-[10px] md:text-xs h-8 md:h-9 ${child.isLocked ? 'text-primary hover:bg-primary/5' : 'text-slate-400 hover:text-primary'}`}>
                        {child.isLocked ? <Lock className="w-3 h-3 md:w-4 md:h-4" /> : <Unlock className="w-3 h-3 md:w-4 md:h-4" />}
                        {child.isLocked ? "נעול" : "נעל תיק"}
                      </Button>
                      {!child.isLocked && <EditChildDialog child={child} onSuccess={fetchData} therapistProfession={therapist?.profession} />}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 md:gap-2">
                    {child.sensoryStatus && <span className="text-[9px] md:text-[10px] bg-blue-50 text-blue-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.sensoryStatus}</span>}
                    {child.motorGrossStatus && <span className="text-[9px] md:text-[10px] bg-purple-50 text-purple-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.motorGrossStatus}</span>}
                    {child.motorFineStatus && <span className="text-[9px] md:text-[10px] bg-green-50 text-green-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.motorFineStatus}</span>}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3 md:space-y-4">
            <Card className="border-none shadow-sm bg-primary text-white">
              <CardHeader className="pb-2 p-4 md:p-6">
                <CardTitle className="text-xs md:text-sm font-bold flex items-center gap-2">
                  <Target className="w-4 h-4" />
                  התקדמות שנתית
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 md:space-y-4 p-4 md:p-6 pt-0">
                <div className="space-y-2">
                  <div className="flex justify-between text-[10px] md:text-xs"><span>ביצוע מטרות תל"א</span><span>{Math.round(progressPercentage)}%</span></div>
                  <Progress value={progressPercentage} className="h-2 bg-white/20" />
                </div>
              </CardContent>
            </Card>
            <ClinicalInsights sessions={sessions} />
          </div>
        </div>

        <section className="space-y-3 md:space-y-4">
          <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
            <TrendingUp className="text-primary" />
            מגמות התקדמות
          </h2>
          <Card className="border-none shadow-sm bg-white">
            <CardContent className="p-4 md:p-6">
              <SessionProgressChart sessions={sessions} />
            </CardContent>
          </Card>
        </section>

        <ChildFiles childId={child.id} />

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
                      <button onClick={() => updateGoalStatus(goal.id, goal.status === 'achieved' ? 'in_progress' : 'achieved')} disabled={child.isLocked} className={`shrink-0 transition-colors ${child.isLocked ? 'cursor-not-allowed opacity-50' : ''} ${goal.status === 'achieved' ? 'text-green-500' : 'text-slate-300 hover:text-primary'}`}>
                        {goal.status === 'achieved' ? <CheckCircle2 className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                      </button>
                      <p className={`text-sm font-medium ${goal.status === 'achieved' ? 'text-slate-400 line-through' : 'text-slate-700'}`}>{goal.description}</p>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <div className="col-span-full text-center py-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-sm">טרם הוגדרו מטרות שנתיות.</div>
            )}
          </div>
        </section>

        <section className="space-y-3 md:space-y-4">
          <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
            <Sparkles className="text-primary" />
            עוזר מקצועי חכם
            {therapist?.profession && (
              <span className="text-xs md:text-sm font-normal text-slate-400">
                | {therapist.profession}
              </span>
            )}
          </h2>
          <AIAgentPanel
            childId={child.id}
            childName={child.name}
            profession={therapist?.profession}
            gender={child.gender}
          />
        </section>

        <div className="space-y-4 md:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 md:gap-4">
            <h2 className="text-lg md:text-xl font-bold flex items-center gap-2">
              <ClipboardList className="text-primary" />
              תיעוד מפגשים שבועי
            </h2>
            <div className="flex items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="חיפוש בתיעוד..."
                  className="pr-9 h-10 bg-white border-slate-200 rounded-xl text-xs"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <SessionDialog childId={child.id} childName={child.name} onSuccess={fetchData} />
            </div>
          </div>
          {filteredSessions.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
              {filteredSessions.map((s) => (
                <Card key={s.id} className="border-none shadow-sm group hover:shadow-md transition-all">
                  <CardContent className="p-3 md:p-4">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <p className="text-[10px] md:text-xs font-bold text-primary">{formatAppDate(s.date)}</p>
                        {s.is_locked && <Lock className="w-3 h-3 text-primary" />}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-slate-300 hover:text-primary opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={() => handleCopySession(s)}
                          title="העתק תיעוד"
                        >
                          {copiedSessionId === s.id ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                        </Button>
                        <Button variant="ghost" size="icon" className={`h-6 w-6 transition-opacity ${s.is_locked ? 'text-primary' : 'text-slate-300 hover:text-primary opacity-0 group-hover:opacity-100'}`} onClick={() => { if (s.is_locked) { setSelectedSessionId(s.id); handleToggleSessionLock(); } else { setSelectedSessionId(s.id); setLockSessionDialogOpen(true); } }}>
                          {s.is_locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        </Button>
                        {!s.is_locked && (
                          <>
                            <SessionDialog session={s} childId={child.id} childName={child.name} onSuccess={fetchData} />
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => { setSelectedSessionId(s.id); setDeleteSessionDialogOpen(true); }}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="text-[10px] md:text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">{s.observations}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 md:py-12 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 text-slate-400 text-xs md:text-sm">
              {searchTerm ? "לא נמצאו מפגשים התואמים לחיפוש." : "טרם תועדו מפגשים."}
            </div>
          )}
        </div>

        <AlertDialog open={lockChildDialogOpen} onOpenChange={setLockChildDialogOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-right">נעילת תיק מטופל</AlertDialogTitle>
              <AlertDialogDescription className="text-right">האם אתה בטוח שברצונך לנעול את תיק המטופל? לאחר הנעילה לא ניתן יהיה לערוך את הפרופיל.</AlertDialogDescription>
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
              <AlertDialogDescription className="text-right">האם אתה בטוח שברצונך לנעול תיעוד מפגש זה?</AlertDialogDescription>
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
              <AlertDialogTitle>מחיקת מפגש</AlertDialogTitle>
              <AlertDialogDescription>
                האם אתה בטוח שברצונך למחוק מפגש זה? פעולה זו אינה הפיכה.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse sm:space-x-reverse space-x-2">
              <AlertDialogCancel>ביטול</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteSession} className="bg-red-500 hover:bg-red-600">מחק</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={forceIepDialogOpen} onOpenChange={setForceIepDialogOpen}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle>יצירת תל"א מחדש</AlertDialogTitle>
              <AlertDialogDescription>
                שים לב! למטופל זה כבר קיים תל"א במערכת. יצירת תל"א חדש תדרוש עיבוד מחדש על ידי המערכת. האם להמשיך?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse sm:space-x-reverse space-x-2">
              <AlertDialogCancel>ביטול</AlertDialogCancel>
              <AlertDialogAction onClick={() => {
                setForceIepDialogOpen(false);
                openSmartGenerator('iep');
              }} className="bg-primary hover:bg-primary/90">המשך והפק מחדש</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <SmartChatSidebar child={child} sessions={sessions} />
        <SmartGeneratorDialog 
          open={smartDialogOpen} 
          onOpenChange={setSmartDialogOpen} 
          childName={child.name} 
          type={reportType} 
          initialData={{ child: child, sessions: sessions }}
          profession={therapist?.profession}
        />
      </div>
    </DashboardLayout>
  );
};

export default ChildProfile;