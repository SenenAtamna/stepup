"use client";

import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PlusCircle, Users, Calendar, FileText, Search, UserPlus } from 'lucide-react';
import { Input } from "@/components/ui/input";
import { Child } from '@/lib/models';

const Dashboard = () => {
  // Mock data for now - will be replaced with Supabase later
  const [children, setChildren] = useState<Child[]>([
    new Child("1", "איתי לוי", 6, "therapist-1", "קשיים במוטוריקה עדינה"),
    new Child("2", "נועה כהן", 4, "therapist-1", "עיכוב התפתחותי כללי"),
    new Child("3", "יונתן רפאלי", 8, "therapist-1", "ויסות חושי"),
  ]);

  const [searchTerm, setSearchTerm] = useState("");

  const filteredChildren = children.filter(child => 
    child.name.includes(searchTerm)
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans" dir="rtl">
      {/* Sidebar - Mobile Responsive */}
      <aside className="w-full md:w-64 bg-white border-l border-slate-200 p-6 space-y-8">
        <div className="flex items-center gap-2 text-primary font-bold text-2xl">
          <div className="bg-primary p-1.5 rounded-lg">
            <PlusCircle className="w-5 h-5 text-white" />
          </div>
          <span>StepUp</span>
        </div>

        <nav className="space-y-2">
          <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5">
            <Users className="w-5 h-5" />
            מטופלים
          </Button>
          <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5">
            <Calendar className="w-5 h-5" />
            יומן פגישות
          </Button>
          <Button variant="ghost" className="w-full justify-start gap-3 text-slate-600 hover:text-primary hover:bg-primary/5">
            <FileText className="w-5 h-5" />
            דוחות וסיכומים
          </Button>
        </nav>

        <div className="pt-10">
          <div className="bg-slate-100 rounded-2xl p-4 text-center space-y-2">
            <p className="text-xs text-slate-500">מנוי פעיל</p>
            <p className="font-bold text-slate-900">70 ש״ח / חודש</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-8 space-y-8 overflow-y-auto">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">שלום, ד״ר כהן</h1>
            <p className="text-slate-500">יש לך {children.length} מטופלים פעילים היום.</p>
          </div>
          <Button className="gap-2 h-12 px-6 rounded-xl shadow-lg shadow-primary/20">
            <UserPlus className="w-5 h-5" />
            הוספת מטופל חדש
          </Button>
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
                <p className="text-3xl font-bold">12</p>
              </div>
              <Calendar className="w-10 h-10 opacity-20" />
            </CardContent>
          </Card>
        </div>

        {/* Children List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredChildren.map((child) => (
            <Card key={child.id} className="border-none shadow-md hover:shadow-lg transition-shadow cursor-pointer group">
              <CardHeader className="pb-2">
                <div className="flex justify-between items-start">
                  <div className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                    <Users className="text-slate-400 group-hover:text-primary" />
                  </div>
                  <span className="text-xs font-medium bg-slate-100 text-slate-500 px-2 py-1 rounded-full">
                    גיל {child.age}
                  </span>
                </div>
                <CardTitle className="text-xl mt-4">{child.name}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-slate-500 line-clamp-2 mb-4">
                  {child.background || "אין רקע רפואי מעודכן"}
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1 text-xs">תיק מטופל</Button>
                  <Button size="sm" className="flex-1 text-xs">מפגש חדש</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
};

export default Dashboard;