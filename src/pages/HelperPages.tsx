"use client";

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileText, BookOpen, Lightbulb, Download, Search, Plus } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Therapist } from '@/lib/models';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';

const HelperPages = () => {
  const [therapist, setTherapist] = React.useState<Therapist | null>(null);
  const [childCount, setChildCount] = React.useState(0);
  const navigate = useNavigate();

  React.useEffect(() => {
    const fetchData = async () => {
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
          id_number: profile.id_number
        }));
      }

      const { count } = await supabase
        .from('children')
        .select('*', { count: 'exact', head: true });
      setChildCount(count || 0);
    };
    fetchData();
  }, [navigate]);

  const helpers = [
    { title: "מדריך לבניית תל\"א אפקטיבית", category: "מדריכים", icon: BookOpen },
    { title: "טבלת נורמות התפתחותיות (0-6)", category: "כלי עבודה", icon: FileText },
    { title: "רעיונות לפעילויות ויסות חושי", category: "השראה", icon: Lightbulb },
    { title: "פרוטוקול הערכה ראשונית", category: "טפסים", icon: FileText },
  ];

  return (
    <DashboardLayout 
      therapist={therapist} 
      childCount={childCount} 
      trialDaysLeft={null}
      onProfileUpdate={() => {}}
    >
      <div className="space-y-8">
        <header>
          <h1 className="text-3xl font-bold text-slate-900">דפי עזר למטפל</h1>
          <p className="text-slate-500">כאן תוכל למצוא חומרים מקצועיים, טפסים וכלים שיעזרו לך בעבודה היומיומית.</p>
        </header>

        <div className="relative max-w-md">
          <Search className="absolute right-3 top-3 h-5 w-5 text-slate-400" />
          <input 
            placeholder="חיפוש דפי עזר..." 
            className="w-full pr-10 h-11 bg-white border border-slate-200 rounded-xl px-4 focus:ring-2 focus:ring-primary/20 outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {helpers.map((helper, index) => (
            <Card key={index} className="border-none shadow-sm hover:shadow-md transition-all cursor-pointer group">
              <CardHeader className="pb-2">
                <div className="w-10 h-10 bg-primary/5 rounded-xl flex items-center justify-center mb-2 group-hover:bg-primary/10 transition-colors">
                  <helper.icon className="w-5 h-5 text-primary" />
                </div>
                <CardTitle className="text-lg">{helper.title}</CardTitle>
                <span className="text-xs font-medium text-slate-400">{helper.category}</span>
              </CardHeader>
              <CardContent>
                <Button variant="ghost" className="w-full justify-between text-primary hover:bg-primary/5 p-0 h-auto">
                  <span>צפייה והורדה</span>
                  <Download className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
          
          <Card className="border-2 border-dashed border-slate-200 bg-transparent flex items-center justify-center p-8">
            <div className="text-center space-y-2">
              <Plus className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-slate-400 text-sm">תכנים נוספים יעלו בקרוב...</p>
            </div>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default HelperPages;