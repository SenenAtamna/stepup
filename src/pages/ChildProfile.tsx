"use client";

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { 
  ArrowRight, 
  Calendar, 
  ClipboardList, 
  BrainCircuit, 
  FileText, 
  Stethoscope, 
  Plus,
  Lock,
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Lightbulb,
  Sparkles,
  Target
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import NewSessionDialog from '@/components/NewSessionDialog';
import EditChildDialog from '@/components/EditChildDialog';
import DashboardLayout from '@/components/DashboardLayout';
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

  const fetchData = async () => {
    setLoading(true);
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      navigate('/auth');
      return;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profile) {
      setTherapist(new Therapist({
        id: profile.id,
        name: profile.full_name,
        email: user.email,
        id_number: profile.id_number,
        birth_date: profile.birth_date,
        profession: profile.profession,
        license_number: profile.license_number,
        institution: profile.institution
      }));
    }

    const { count } = await supabase
      .from('children')
      .select('*', { count: 'exact', head: true });
    setChildCount(count || 0);

    const trialStart = user.user_metadata.trial_start || user.created_at;
    const startDate = new Date(trialStart);
    const today = new Date();
    const diffTime = Math.abs(today.getTime() - startDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    setTrialDaysLeft(Math.max(0, 14 - diffDays));

    const { data: childData, error: childError } = await supabase
      .from('children')
      .select('*')
      .eq('id', id)
      .single();

    if (childError) {
      showError("שגיאה בטעינת נתוני מטופל");
      navigate('/dashboard');
      return;
    }
    setChild(new Child(childData));

    const { data: sessionsData, error: sessionsError } = await supabase
      .from('sessions')
      .select('*')
      .eq('child_id', id)
      .order('date', { ascending: false });

    if (!sessionsError) {
      setSessions(sessionsData || []);
    }
    
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, [id, navigate]);

  const handleGenerateReport = () => {
    showSuccess("מנתח נתונים... דוח חכם יופק תוך מספר שניות");
  };

  const isProfileComplete = child && 
    child.diagnosis && 
    child.background && 
    child.background.includes('ניתוח תחומי תפקוד');

  if (loading || !child) return <div className="min-h-screen flex items-center justify-center">טוען...</div>;

  return (
    <DashboardLayout 
      therapist={therapist} 
      childCount={childCount} 
      trialDaysLeft={trialDaysLeft}
      onProfileUpdate={fetchData}
    >
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2 -mr-2">
            <ArrowRight className="w-4 h-4" />
            חזרה לרשימת המטופלים
          </Button>
          <div className="flex gap-3 w-full sm:w-auto">
            <Button 
              variant={isProfileComplete ? "default" : "secondary"} 
              className="gap-2 flex-1 sm:flex-none" 
              onClick={handleGenerateReport}
              disabled={!isProfileComplete}
            >
              {isProfileComplete ? <BrainCircuit className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              הפקת תל"א
            </Button>
          </div>
        </div>

        {!isProfileComplete && (
          <Alert variant="destructive" className="bg-amber-50 border-amber-200 text-amber-900 rounded-2xl">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <AlertTitle className="font-bold">פרופיל חסר לניתוח</AlertTitle>
            <AlertDescription className="text-sm">
              כדי לקבל המלצות למפגשים ולהפיק תוכנית טיפול (תל"א), עליך להשלים את פרטי המטופל בלחיצה על "עריכת פרופיל מלא".
            </AlertDescription>
          </Alert>
        )}

        {/* Patient Info Card */}
        <Card className="border-none shadow-sm overflow-hidden">
          <div className={`h-2 ${isProfileComplete ? 'bg-green-500' : 'bg-amber-500'}`} />
          <CardContent className="p-6 md:p-8">
            <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-start">
              <div className="w-20 h-20 md:w-24 md:h-24 bg-slate-100 rounded-3xl flex items-center justify-center text-2xl md:text-3xl font-bold text-primary shrink-0">
                {child.getInitial()}
              </div>
              <div className="flex-1 space-y-2 w-full">
                <div className="flex justify-between items-start gap-2">
                  <h1 className="text-2xl md:text-3xl font-bold text-slate-900 break-words">{child.name}</h1>
                  <EditChildDialog child={child} onSuccess={fetchData} />
                </div>
                <div className="flex flex-wrap gap-3 text-slate-500">
                  <span className="bg-slate-100 px-3 py-1 rounded-full text-xs md:text-sm">{child.getAgeDisplay()}</span>
                  <span className="flex items-center gap-1 text-xs md:text-sm">
                    <Calendar className="w-4 h-4" />
                    נוסף ב-{child.getFormattedDate()}
                  </span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                  <div className="space-y-1">
                    <span className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base">
                      <Stethoscope className="w-4 h-4 text-primary" />
                      אבחנה:
                    </span>
                    <p className="text-slate-600 text-sm md:text-base">{child.diagnosis || "לא הוזנה"}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="font-bold text-slate-900 block text-sm md:text-base">רקע ומידע נוסף:</span>
                    <p className="text-slate-600 text-xs md:text-sm line-clamp-3">{child.background || "לא הוזן"}</p>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Recommendations Section (Only if profile is complete) */}
        {isProfileComplete && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="text-primary w-5 h-5" />
              <h2 className="text-xl font-bold">המלצות ורעיונות למפגשים</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <Card className="border-none shadow-sm bg-blue-50/50 border-blue-100">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold flex items-center gap-2 text-blue-700">
                    <Lightbulb className="w-4 h-4" />
                    פעילות ויסות מוצעת
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-slate-600">בהתבסס על הפרופיל החושי, מומלץ להתחיל את המפגש עם פעילות "עבודה עמוקה" (כמו דחיפת קיר או זחילה במנהרה) לשיפור המודעות הגופנית.</p>
                </CardContent>
              </Card>
              
              <Card className="border-none shadow-sm bg-purple-50/50 border-purple-100">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold flex items-center gap-2 text-purple-700">
                    <Target className="w-4 h-4" />
                    דגש למפגש הקרוב
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-slate-600">עבודה על תפקודי ניהול: שימוש בלוח ויזואלי לתיאור שלבי המשימה ועידוד הילד לבדוק בעצמו אם סיים כל שלב.</p>
                </CardContent>
              </Card>

              <Card className="border-none shadow-sm bg-green-50/50 border-green-100">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold flex items-center gap-2 text-green-700">
                    <CheckCircle2 className="w-4 h-4" />
                    טיפ להכללה בבית
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-slate-600">המלצה להורים: שילוב הילד בהכנת ארוחת הערב (ערבוב, מריחה) לחיזוק מוטוריקה עדינה ותחושת מסוגלות.</p>
                </CardContent>
              </Card>
            </div>
          </section>
        )}

        {/* Sessions and Reports Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <ClipboardList className="text-primary" />
                תיעוד מפגשים ({sessions.length})
              </h2>
              <NewSessionDialog 
                childId={child.id} 
                childName={child.name} 
                onSuccess={fetchData}
                trigger={
                  <Button size="sm" className="gap-2" disabled={!isProfileComplete}>
                    {isProfileComplete ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    מפגש חדש
                  </Button>
                }
              />
            </div>

            {sessions.length > 0 ? (
              <div className="space-y-4">
                {sessions.map((session) => (
                  <Card key={session.id} className="border-none shadow-sm hover:shadow-md transition-shadow">
                    <CardContent className="p-6">
                      <div className="flex justify-between items-start mb-4">
                        <span className="font-bold text-slate-900">
                          {new Date(session.date).toLocaleDateString('he-IL')}
                        </span>
                      </div>
                      <p className="text-slate-600 text-sm whitespace-pre-wrap">{session.observations}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="border-2 border-dashed border-slate-200 bg-transparent">
                <CardContent className="p-12 text-center text-slate-400">
                  {isProfileComplete 
                    ? 'טרם תועדו מפגשים. לחץ על "מפגש חדש" כדי להתחיל.' 
                    : 'השלם את פרופיל המטופל כדי להתחיל לתעד מפגשים.'}
                </CardContent>
              </Card>
            )}
          </div>

          <div className="space-y-6">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <FileText className="text-primary" />
              דוחות וסיכומים
            </h2>
            <Card className="border-none shadow-sm">
              <CardContent className="p-6 space-y-4">
                <div className={`p-4 rounded-2xl border ${isProfileComplete ? 'bg-blue-50 border-blue-100' : 'bg-slate-50 border-slate-100 opacity-60'}`}>
                  <p className={`text-sm font-bold mb-1 ${isProfileComplete ? 'text-blue-900' : 'text-slate-500'}`}>תוכנית לימודים אישית (תל"א)</p>
                  <p className={`text-xs ${isProfileComplete ? 'text-blue-700' : 'text-slate-400'}`}>הפקה אוטומטית על סמך התיעודים</p>
                  <Button 
                    variant="link" 
                    className="p-0 h-auto text-blue-600 text-xs mt-2" 
                    onClick={() => showSuccess("הדוח בבנייה")}
                    disabled={!isProfileComplete}
                  >
                    צפייה בדוח
                  </Button>
                </div>

                <div className="pt-4 border-t">
                  <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
                    <FileUp className="w-4 h-4 text-slate-400" />
                    מסמכים שהועלו
                  </h3>
                  <div className="space-y-2">
                    <p className="text-xs text-slate-400 text-center py-4">טרם הועלו מסמכים</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default ChildProfile;