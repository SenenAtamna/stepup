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
  Circle,
  Lock,
  Paperclip,
  ExternalLink
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';
import NewSessionDialog from '@/components/NewSessionDialog';
import EditSessionDialog from '@/components/EditSessionDialog';
import EditChildDialog from '@/components/EditChildDialog';
import AIGeneratorDialog from '@/components/AIGeneratorDialog';
import DashboardLayout from '@/components/DashboardLayout';
import SessionProgressChart from '@/components/SessionProgressChart';
import AIChatSidebar from '@/components/AIChatSidebar';
import { Child, Therapist } from '@/lib/models';

const ChildProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [child, setChild] = useState<Child | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [files, setFiles] = useState<any[]>([]);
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

    const { data: filesData } = await supabase.from('child_files').select('*').eq('child_id', id);
    setFiles(filesData || []);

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
              כדי שהמערכת תוכל לבנות תוכנית טיפול הוגנת ומקצועית, עליך להשלים לפחות 3 תחומי תפקוד בעריכת הפרופיל.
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
            </CardContent>
          </Card>
        </div>

        {/* Files Section */}
        {files.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Paperclip className="text-primary" />
              מסמכים מצורפים
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {files.map(file => (
                <Card key={file.id} className="border-none shadow-sm hover:shadow-md transition-all">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="bg-slate-100 p-2 rounded-lg">
                        <FileText className="w-4 h-4 text-slate-500" />
                      </div>
                      <span className="text-xs font-bold truncate">{file.file_name}</span>
                    </div>
                    <Button variant="ghost" size="icon" asChild className="h-8 w-8">
                      <a href={file.file_url} target="_blank" rel="noreferrer">
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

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
                      <div className="flex items-center gap-1">
                        <EditSessionDialog session={s} childName={child.name} onSuccess={fetchData} />
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={() => deleteSession(s.id)}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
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

        {/* AI Chat Sidebar */}
        <AIChatSidebar child={child} sessions={sessions} />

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