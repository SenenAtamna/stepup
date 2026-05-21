"use client";

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, Calendar, ClipboardList, BrainCircuit, FileText, Plus, Stethoscope } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import NewSessionDialog from '@/components/NewSessionDialog';
import { Child } from '@/lib/models';

const ChildProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [child, setChild] = useState<Child | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    
    // Fetch child details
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

    // Fetch sessions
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

  const handleGenerateAI = () => {
    showSuccess("מנתח נתונים... דוח AI יופק תוך מספר שניות");
  };

  if (loading || !child) return <div className="min-h-screen flex items-center justify-center">טוען...</div>;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8 font-sans" dir="rtl">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" onClick={() => navigate('/dashboard')} className="gap-2">
            <ArrowRight className="w-4 h-4" />
            חזרה ללוח הבקרה
          </Button>
          <div className="flex gap-3">
            <Button variant="outline" className="gap-2" onClick={handleGenerateAI}>
              <BrainCircuit className="w-4 h-4" />
              הפקת תל"א (AI)
            </Button>
            <NewSessionDialog 
              childId={child.id} 
              childName={child.name} 
              onSuccess={fetchData} 
            />
          </div>
        </div>

        {/* Patient Info Card */}
        <Card className="border-none shadow-sm overflow-hidden">
          <div className="h-2 bg-primary" />
          <CardContent className="p-8">
            <div className="flex flex-col md:flex-row gap-8 items-start">
              <div className="w-24 h-24 bg-slate-100 rounded-3xl flex items-center justify-center text-3xl font-bold text-primary">
                {child.getInitial()}
              </div>
              <div className="flex-1 space-y-2">
                <div className="flex justify-between items-start">
                  <h1 className="text-3xl font-bold text-slate-900">{child.name}</h1>
                  <Button variant="outline" size="sm" onClick={() => showSuccess("עריכת פרטי מטופל תהיה זמינה בקרוב")}>עריכה</Button>
                </div>
                <div className="flex gap-4 text-slate-500">
                  <span className="bg-slate-100 px-3 py-1 rounded-full text-sm">{child.getAgeDisplay()}</span>
                  <span className="flex items-center gap-1 text-sm">
                    <Calendar className="w-4 h-4" />
                    נוסף ב-{child.getFormattedDate()}
                  </span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                  <div className="space-y-1">
                    <span className="font-bold text-slate-900 flex items-center gap-2">
                      <Stethoscope className="w-4 h-4 text-primary" />
                      אבחנה:
                    </span>
                    <p className="text-slate-600">{child.diagnosis || "לא הוזנה אבחנה"}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="font-bold text-slate-900 block">רקע וסיבת הפנייה:</span>
                    <p className="text-slate-600 leading-relaxed">{child.background || "לא הוזן רקע"}</p>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sessions and Reports Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Sessions List */}
          <div className="md:col-span-2 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <ClipboardList className="text-primary" />
                תיעוד מפגשים ({sessions.length})
              </h2>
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
                        <Button variant="ghost" size="sm" onClick={() => showSuccess("עריכת מפגש תהיה זמינה בקרוב")}>עריכה</Button>
                      </div>
                      <p className="text-slate-600 text-sm whitespace-pre-wrap">{session.observations}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="border-2 border-dashed border-slate-200 bg-transparent">
                <CardContent className="p-12 text-center text-slate-400">
                  טרם תועדו מפגשים עבור מטופל זה.
                </CardContent>
              </Card>
            )}
          </div>

          {/* Sidebar Reports */}
          <div className="space-y-6">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <FileText className="text-primary" />
              דוחות וסיכומים
            </h2>
            <Card className="border-none shadow-sm">
              <CardContent className="p-6 space-y-4">
                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100">
                  <p className="text-sm font-bold text-blue-900 mb-1">תוכנית לימודים אישית (תל"א)</p>
                  <p className="text-xs text-blue-700">נוצר אוטומטית על ידי AI</p>
                  <Button variant="link" className="p-0 h-auto text-blue-600 text-xs mt-2" onClick={() => showSuccess("הדוח בבנייה")}>צפייה בדוח</Button>
                </div>
                <Button variant="outline" className="w-full justify-start gap-2" onClick={() => showSuccess("הוספת סיכום תהיה זמינה בקרוב")}>
                  <Plus className="w-4 h-4" />
                  הוספת סיכום תקופתי
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChildProfile;