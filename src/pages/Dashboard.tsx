"use client";

import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, Calendar, Search, Database, Copy, Check } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { showError, showSuccess } from '@/utils/toast';
import AddChildDialog from '@/components/AddChildDialog';
import NewSessionDialog from '@/components/NewSessionDialog';
import DashboardLayout from '@/components/DashboardLayout';
import { Child, Therapist } from '@/lib/models';

const TRIAL_CHILD_LIMIT = 2;

const Dashboard = () => {
  const [children, setChildren] = useState<Child[]>([]);
  const [therapist, setTherapist] = useState<Therapist | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [error404, setError404] = useState(false);
  const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();

  const sqlSetup = `-- 1. יצירת טבלת פרופילים למטפלים עם שדות מורחבים
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  id_number TEXT,
  birth_date DATE,
  profession TEXT,
  license_number TEXT,
  institution TEXT,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (id)
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_manage_policy" ON public.profiles;
CREATE POLICY "profiles_manage_policy" ON public.profiles FOR ALL TO authenticated USING (auth.uid() = id);

-- 2. פונקציה וטריגר ליצירת פרופיל אוטומטי בהרשמה
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, id_number)
  VALUES (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'id_number');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. יצירת טבלת מטופלים (ילדים)
CREATE TABLE IF NOT EXISTS public.children (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  therapist_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  age INTEGER,
  diagnosis TEXT,
  background TEXT,
  expenses DECIMAL DEFAULT 0,
  schedule JSONB DEFAULT '[]',
  yearly_goals JSONB DEFAULT '[]',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "children_manage_policy" ON public.children;
CREATE POLICY "children_manage_policy" ON public.children FOR ALL TO authenticated USING (auth.uid() = therapist_id);

-- 4. יצירת טבלת מפגשים עם עמודת דף עבודה
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  observations TEXT,
  worksheet_name TEXT,
  date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sessions_manage_policy" ON public.sessions;
CREATE POLICY "sessions_manage_policy" ON public.sessions FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.children WHERE children.id = sessions.child_id AND children.therapist_id = auth.uid())
);`;

  const fetchUserData = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      navigate('/auth');
      return;
    }

    let { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profileError && (profileError.code === 'PGRST116' || profileError.message.includes('not found'))) {
      const { data: newProfile, error: insertError } = await supabase
        .from('profiles')
        .upsert({ 
          id: user.id, 
          full_name: user.user_metadata.full_name || "מטפל חדש",
          id_number: user.user_metadata.id_number || ""
        })
        .select()
        .single();
      
      if (!insertError) profile = newProfile;
    }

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

    const trialStart = user.user_metadata.trial_start || user.created_at;
    const startDate = new Date(trialStart);
    const today = new Date();
    const diffTime = Math.abs(today.getTime() - startDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    setTrialDaysLeft(Math.max(0, 14 - diffDays));
    
    fetchChildren();
  };

  useEffect(() => {
    fetchUserData();
  }, [navigate]);

  const fetchChildren = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('children')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      const isMissingTable = error.code === 'PGRST116' || 
                            error.message.includes('not found') || 
                            error.code === '42P01' ||
                            error.message.includes('does not exist');
      
      if (isMissingTable) {
        setError404(true);
      } else {
        showError(`שגיאה בטעינת מטופלים: ${error.message}`);
      }
    } else {
      setError404(false);
      const childObjects = (data || []).map(item => new Child(item));
      setChildren(childObjects);
    }
    setLoading(false);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(sqlSetup);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showSuccess("הקוד הועתק! הדבק אותו ב-SQL Editor ב-Supabase");
  };

  if (error404) {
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
                  {sqlSetup}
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

  const isLimitReached = children.length >= TRIAL_CHILD_LIMIT;

  return (
    <DashboardLayout 
      therapist={therapist} 
      childCount={children.length} 
      trialDaysLeft={trialDaysLeft}
      onProfileUpdate={fetchUserData}
    >
      <div className="space-y-8">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">שלום, {therapist?.getFirstName()}</h1>
            <p className="text-slate-500">יש לך {children.length} מטופלים פעילים.</p>
          </div>
          <AddChildDialog onSuccess={fetchChildren} disabled={isLimitReached} />
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="md:col-span-2 border-none shadow-sm">
            <CardContent className="p-4">
              <div className="relative">
                <Search className="absolute right-3 top-3 h-5 w-5 text-slate-400" />
                <input 
                  placeholder="חיפוש מטופל לפי שם..." 
                  className="w-full pr-10 h-11 bg-slate-50 border-none rounded-xl px-4 focus:ring-2 focus:ring-primary/20 outline-none"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>
          <Card className="border-none shadow-sm bg-primary text-white">
            <CardContent className="p-6 flex items-center justify-between">
              <div>
                <p className="text-primary-foreground/80 text-sm">מפגשים השבוע</p>
                <p className="text-3xl font-bold">0</p>
              </div>
              <Calendar className="w-10 h-10 opacity-20" />
            </CardContent>
          </Card>
        </div>

        {loading ? (
          <div className="text-center py-20 text-slate-400">טוען נתונים...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredChildren.length > 0 ? (
              filteredChildren.map((child) => (
                <Card 
                  key={child.id} 
                  className="border-none shadow-md hover:shadow-lg transition-shadow cursor-pointer group"
                >
                  <CardHeader className="pb-2" onClick={() => navigate(`/child/${child.id}`)}>
                    <div className="flex justify-between items-start">
                      <div className="w-12 h-12 bg-slate-100 rounded-3xl flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                        <Users className="text-slate-400 group-hover:text-primary" />
                      </div>
                      <span className="text-xs font-medium bg-slate-100 text-slate-500 px-2 py-1 rounded-full">
                        {child.getAgeDisplay()}
                      </span>
                    </div>
                    <CardTitle className="text-xl mt-4">{child.name}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-slate-500 line-clamp-2 mb-4" onClick={() => navigate(`/child/${child.id}`)}>
                      {child.background || "אין רקע רפואי מעודכן"}
                    </p>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" className="flex-1 text-xs" onClick={() => navigate(`/child/${child.id}`)}>תיק מטופל</Button>
                      <NewSessionDialog 
                        childId={child.id} 
                        childName={child.name} 
                        onSuccess={fetchChildren}
                        trigger={<Button size="sm" className="flex-1 text-xs">מפגש חדש</Button>}
                      />
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <div className="col-span-full text-center py-20 bg-white rounded-3xl border-2 border-dashed border-slate-200">
                <p className="text-slate-400">לא נמצאו מטופלים. הוסף את המטופל הראשון שלך!</p>
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default Dashboard;