"use client";

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  ArrowRight, 
  ClipboardList, 
  BrainCircuit, 
  Plus,
  Lock,
  AlertTriangle,
  Lightbulb,
  Sparkles,
  Target,
  Download,
  LayoutList,
  FileSpreadsheet,
  FileDown,
  FileText,
  Calendar,
  TrendingUp,
  Activity,
  Trash2,
  CheckCircle2,
  Circle
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';
import NewSessionDialog from '@/components/NewSessionDialog';
import EditChildDialog from '@/components/EditChildDialog';
import AIGeneratorDialog from '@/components/AIGeneratorDialog';
import DashboardLayout from '@/components/DashboardLayout';
import SessionProgressChart from '@/components/SessionProgressChart';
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

  // AI Dialog State
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [aiType, setAiType] = useState<'iep' | 'summary' | 'report'>('summary');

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

  const updateGoalStatus = async (goalId: string, newStatus: 'not_started' | 'in_progress' | 'achieved') => {
    if (!child) return;
    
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

  const deleteSession = async (sessionId: string) => {
    if (!confirm("האם אתה בטוח שברצונך למחוק את תיעוד המפגש? פעולה זו אינה ניתנת לביטול.")) return;

    const { error } = await supabase
      .from('sessions')
      .delete()
      .eq('id', sessionId);

    if (error) {
      showError("שגיאה במחיקת המפגש");
    } else {
      setSessions(sessions.filter(s => s.id !== sessionId));
      showSuccess("המפגש נמחק בהצלחה");
    }
  };

  const openAIGenerator = (type: 'iep' | 'summary' | 'report') => {
    setAiType(type);
    setAiDialogOpen(true);
  };

  const getWorksheets = () => {
    if (!child) return [];
    const worksheets = [];
    if (child.motorFineStatus?.includes('קושי')) worksheets.push({ title: "מבוכים לשיפור דיוק", category: "מוטוריקה עדינה" });
    if (child.cognitiveStatus?.includes('קושי')) worksheets.push({ title: "מצא את ההבדלים", category: "קוגניציה" });
    if (child.sensoryStatus?.includes('קושי')) worksheets.push({ title: "זיהוי תחושות גוף", category: "ויסות חושי" });
    if (worksheets.length === 0) worksheets.push({ title: "צביעה לפי מספרים", category: "כללי" });
    return worksheets;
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
          <div className="grid grid-cols-3 gap-6">
            <Skeleton className="h-64 col-span-2 rounded-3xl" />
            <Skeleton className="h-64 rounded-3xl" />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (!child) return null;

  const isProfileComplete = child.isProfileComplete();
  const worksheets = getWorksheets();
  const achievedGoals = child.yearlyGoals.filter(g => g.status === 'achieved').length;
  const progressPercentage = child.yearlyGoals.length > 0 ? (achievedGoals / child.yearlyGoals.length) * 100 : 0;

  return (
    <DashboardLayout therapist={therapist} childCount={childCount} trialDaysLeft={trialDaysLeft} onProfileUpdate={fetchData}>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 -mr-2">
            <ArrowRight className="w-4 h-4" />
            חזרה לרשימת המטופלים
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" className="gap-2" onClick={() => openAIGenerator('summary')}>
              <FileDown className="w-4 h-4" />
              סיכום טיפול
            </Button>
            <Button variant={isProfileComplete ? "default" : "secondary"} className="gap-2" disabled={!isProfileComplete} onClick={() => openAIGenerator('iep')}>
              {isProfileComplete ? <BrainCircuit className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              הפקת תל"א חכמה
            </Button>
          </div>
        </div>

        {!isProfileComplete && (
          <Alert variant="destructive" className="bg-amber-50 border-amber-200 text-amber-900 rounded-2xl">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <AlertTitle className="font-bold">פרופיל חסר לניתוח מערכת</AlertTitle>
            <AlertDescription className="text-sm">
              כדי שהמערכת תוכל לבנות תוכנית טיפול הוגנת ומקצועית, עליך להשלים את ניתוח תחומי התפקוד בעריכת הפרופיל.
            </AlertDescription>
          </Alert>
        )}

        {/* Patient Info & Yearly Progress */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-none shadow-sm overflow-hidden">
            <div className={`h-2 ${isProfileComplete ? 'bg-green-500' : 'bg-amber-500'}`} />
            <CardContent className="p-6 md:p-8">
              <div className="flex flex-col md:flex-row gap-6 items-start">
                <div className="w-20 h-20 bg-slate-100 rounded-3xl flex items-center justify-center text-2xl font-bold text-primary shrink-0">
                  {child.getInitial()}
                </div>
                <div className="flex-1 space-y-4 w-full">
                  <div className="flex justify-between items-start">
                    <div>
                      <h1 className="text-2xl font-bold text-slate-900">{child.name}</h1>
                      <p className="text-slate-500 text-sm">{child.getAgeDisplay()} | {child.diagnosis || "ללא אבחנה פורמלית"}</p>
                    </div>
                    <EditChildDialog child={child} onSuccess={fetchData} />
                  </div>
                  
                  {/* Functional Status Badges */}
                  <div className="flex flex-wrap gap-2">
                    {child.sensoryStatus && <span className="text-[10px] bg-blue-50 text-blue-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.sensoryStatus}</span>}
                    {child.motorGrossStatus && <span className="text-[10px] bg-purple-50 text-purple-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.motorGrossStatus}</span>}
                    {child.motorFineStatus && <span className="text-[10px] bg-green-50 text-green-600 px-2 py-1 rounded-full flex items-center gap-1"><Activity className="w-3 h-3" /> {child.motorFineStatus}</span>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                        <Target className="w-3 h-3" /> מטרות שנתיות
                      </span>
                      <p className="text-xs text-slate-600">{child.yearlyGoals.length} מטרות הוגדרו בתל"א</p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> לוח מפגשים שבועי
                      </span>
                      {child.schedule && child.schedule.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {child.schedule.map((s, i) => (
                            <span key={i} className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">
                              יום {s.day} {s.startTime}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[10px] text-slate-400">לא נקבע לוח זמנים</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm bg-primary text-white">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <LayoutList className="w-4 h-4" />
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
              <p className="text-[10px] opacity-80">המערכת מנתחת את המפגשים השבועיים כדי לעדכן את התקדמות המטרות באופן אוטומטי.</p>
            </CardContent>
          </Card>
        </div>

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
                        className={`shrink-0 transition-colors ${goal.status === 'achieved' ? 'text-green-500' : 'text-slate-300 hover:text-primary'}`}
                      >
                        {goal.status === 'achieved' ? <CheckCircle2 className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                      </button>
                      <p className={`text-sm font-medium ${goal.status === 'achieved' ? 'text-slate-400 line-through' : 'text-slate-700'}`}>
                        {goal.description}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {goal.status !== 'achieved' && (
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className={`text-[10px] h-7 px-2 rounded-full ${goal.status === 'in_progress' ? 'bg-blue-50 text-blue-600' : 'text-slate-400'}`}
                          onClick={() => updateGoalStatus(goal.id, 'in_progress')}
                        >
                          בתהליך
                        </Button>
                      )}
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

        {/* Progress Chart Section */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <TrendingUp className="text-primary" />
            ניתוח מגמות התקדמות
          </h2>
          <Card className="border-none shadow-sm">
            <CardContent className="p-6">
              <SessionProgressChart sessions={sessions} />
            </CardContent>
          </Card>
        </section>

        {/* Worksheets & Resources */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <section className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <FileSpreadsheet className="text-primary" />
                דפי עבודה למפגשים
              </h2>
              <Button variant="ghost" size="sm" className="text-primary text-xs">הוסף דף עבודה משלך</Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {worksheets.map((ws, idx) => (
                <Card key={idx} className="border-none shadow-sm hover:shadow-md transition-all cursor-pointer group" onClick={() => openAIGenerator('report')}>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center group-hover:bg-primary/5 transition-colors">
                        <FileText className="w-5 h-5 text-slate-400 group-hover:text-primary" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-700">{ws.title}</p>
                        <p className="text-[10px] text-slate-400">{ws.category}</p>
                      </div>
                    </div>
                    <Download className="w-4 h-4 text-slate-300 group-hover:text-primary" />
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Sparkles className="text-primary" />
              המלצות למפגש
            </h2>
            <Card className="border-none shadow-sm bg-amber-50/50 border-amber-100">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2 text-amber-700 font-bold text-xs">
                  <Lightbulb className="w-4 h-4" />
                  טיפ למפגש הקרוב
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {child.motorFineStatus?.includes('קושי') 
                    ? "על סמך המפגש האחרון והקושי המוטורי העדין, מומלץ להתחיל את המפגש בחימום של כפות הידיים עם פלסטלינה."
                    : "הילד מראה מוטיבציה גבוהה. מומלץ לשלב משחק חופשי בסוף המפגש כחיזוק חיובי."}
                </p>
              </CardContent>
            </Card>
          </section>
        </div>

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
                      <p className="text-xs font-bold text-primary">{formatAppDate(s.date)}</p>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-6 w-6 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => deleteSession(s.id)}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">{s.observations}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 text-slate-400 text-sm">
              טרם תועדו מפגשים. התחל לתעד כדי שהמערכת תוכל לעקוב אחר ההתקדמות.
            </div>
          )}
        </div>

        {/* AI Generator Dialog */}
        <AIGeneratorDialog 
          open={aiDialogOpen} 
          onOpenChange={setAiDialogOpen} 
          childName={child.name} 
          type={aiType} 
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