"use client";

import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PlusCircle, Users, Calendar, FileText, Search, LogOut, AlertCircle, Sparkles } from 'lucide-react';
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { showError, showSuccess } from '@/utils/toast';
import AddChildDialog from '@/components/AddChildDialog';
import NewSessionDialog from '@/components/NewSessionDialog';
import { Child, Therapist } from '@/lib/models';

// Trial limit is 2 children
const TRIAL_CHILD_LIMIT = 2;

const Dashboard = () => {
  const [children, setChildren] = useState<Child[]>([]);
  const [therapist, setTherapist] = useState<Therapist | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const checkUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate('/auth');
        return;
      }
      
      setTherapist(new Therapist({
        id: user.id,
        name: user.user_metadata.full_name || user.email,
        email: user.email,
        phone: user.phone
      }));

      const trialStart = user.user_metadata.trial_start || user.created_at;
      const startDate = new Date(trialStart);
      const today = new Date();
      const diffTime = Math.abs(today.getTime() - startDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      setTrialDaysLeft(Math.max(0, 14 - diffDays));
      
      fetchChildren();
    };

    checkUser();
  }, [navigate]);

  const fetchChildren = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('children')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      showError("שגיאה בטעינת נתונים");
    } else {
      const childObjects = (data || []).map(item => new Child(item));
      setChildren(childObjects);
    }
    setLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  const filteredChildren = children.filter(child => 
    child.name.includes(searchTerm)
  );

  const isLimitReached = children.length >= TRIAL_CHILD_LIMIT;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans" dir="rtl">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-white border-l border-slate-200 p-6 flex flex-col">
        <div className="flex items-center gap-2 text-primary font-bold text-2xl mb-8 cursor-pointer" onClick={() => navigate('/dashboard')}>
          <div className="bg-primary p-1.5 rounded-lg">
            <PlusCircle className="w-5 h-5 text-white" />
          </div>
          <span>StepUp</span>
        </div>

        <nav className="space-y-2 flex-1">
          <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5 bg-primary/5 text-primary">
            <Users className="w-5 h-5" />
            מטופלים
          </Button>
          <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5" onClick={() => showSuccess("יומן פגישות יהיה זמין בקרוב")}>
            <Calendar className="w-5 h-5" />
            יומן פגישות
          </Button>
          <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5" onClick={() => showSuccess("דוחות וסיכומים יהיו זמינים בקרוב")}>
            <FileText className="w-5 h-5" />
            דוחות וסיכומים
          </Button>
        </nav>

        <div className="pt-10 space-y-4">
          {trialDaysLeft !== null && trialDaysLeft > 0 && (
            <div className="bg-amber-50 rounded-2xl p-4 border border-amber-100">
              <div className="flex items-center gap-2 text-amber-700 font-bold text-xs mb-1">
                <Sparkles className="w-3 h-3" />
                תקופת ניסיון
              </div>
              <p className="text-[10px] text-amber-600 mb-2">נותרו לך {trialDaysLeft} ימים לשימוש חופשי</p>
              <Progress value={(trialDaysLeft / 14) * 100} className="h-1 bg-amber-200" />
            </div>
          )}

          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
            <div className="flex justify-between items-center mb-2">
              <p className="text-xs text-slate-500">ניצול מכסה (ניסיון)</p>
              <p className="text-xs font-bold">{children.length}/{TRIAL_CHILD_LIMIT}</p>
            </div>
            <Progress value={(children.length / TRIAL_CHILD_LIMIT) * 100} className="h-1.5 mb-2" />
            {isLimitReached && (
              <p className="text-[10px] text-red-500 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                הגעת למכסת הניסיון
              </p>
            )}
          </div>
          
          <div className="bg-slate-100 rounded-2xl p-4 text-center">
            <p className="text-xs text-slate-500">מנוי עתידי</p>
            <p className="font-bold text-slate-900">70 ש״ח / חודש</p>
          </div>
          <Button variant="ghost" onClick={handleLogout} className="w-full justify-start gap-3 text-red-500 hover:bg-red-50">
            <LogOut className="w-5 h-5" />
            התנתקות
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-8 space-y-8 overflow-y-auto">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">שלום, {therapist?.getFirstName()}</h1>
            <p className="text-slate-500">יש לך {children.length} מטופלים פעילים.</p>
          </div>
          <AddChildDialog onSuccess={fetchChildren} disabled={isLimitReached} />
        </header>

        {/* Search and Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="md:col-span-2 border-none shadow-sm">
            <CardContent className="p-4">
              <div className="relative">
                <Search className="absolute right-3 top-3 h-5 w-5 text-slate-400" />
                <Input 
                  placeholder="חיפוש מטופל לפי שם..." 
                  className="pr-10 h-11 bg-slate-50 border-none"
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

        {/* Children List */}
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
      </main>
    </div>
  );
};

export default Dashboard;