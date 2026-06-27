import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Loader2, BrainCircuit, Activity, Database, Sparkles, Plus, Trash2, ShieldCheck, CheckCircle2, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { invokeSmartContent } from "@/lib/smartContent";
import { showSuccess, showError } from "@/utils/toast";
import { authenticateAndSelectFile, downloadGoogleDriveFile } from "@/utils/google-drive";

const GoogleDriveIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" {...props}>
    <path fill="#0066da" d="M15.427 12.986l-6.275 10.835h12.55L24 12.986z"/>
    <path fill="#00ac47" d="M0 12.986l3.137 5.428 6.015-10.414H3.137z"/>
    <path fill="#ffba00" d="M9.152 7.572L3.137 18.414h12.29l6.015-10.842z"/>
  </svg>
);


const AdminAITraining = () => {
  const [loading, setLoading] = useState(true);
  
  // Section 1: System Context
  const [systemContext, setSystemContext] = useState("");
  const [savingContext, setSavingContext] = useState(false);

  // Section 2: Goal Bank
  const [goalBank, setGoalBank] = useState<any[]>([]);
  const [newGoal, setNewGoal] = useState({ profession: 'ריפוי בעיסוק', category: 'כללי', base_goal: '' });
  const [savingGoal, setSavingGoal] = useState(false);

  // Section 3: Health Check
  const [pingStatus, setPingStatus] = useState<'idle'|'loading'|'success'|'error'>('idle');
  const [pingData, setPingData] = useState<any>(null);


  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch system context
      const { data: ctxData } = await supabase
        .from("system_settings")
        .select("value")
        .eq("key", "ai_system_context")
        .maybeSingle();
      if (ctxData) setSystemContext(ctxData.value);

      // Fetch goal bank
      const { data: gbData } = await supabase
        .from("goal_bank")
        .select("*")
        .order("profession")
        .order("category")
        .order("created_at", { ascending: false });
      if (gbData) setGoalBank(gbData);

    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveContext = async () => {
    setSavingContext(true);
    try {
      const { error } = await supabase
        .from("system_settings")
        .upsert({ key: "ai_system_context", value: systemContext, updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) throw error;
      showSuccess("הנחיות נשמרו בהצלחה!");
    } catch (e: any) {
      showError(e.message || "שגיאה בשמירת הגדרות");
    } finally {
      setSavingContext(false);
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showError("קובץ גדול מדי. המגבלה היא 2MB");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (text) {
        const confirmAppend = window.confirm("האם ברצונך להוסיף את תוכן הקובץ להנחיות הקיימות? (לחץ 'ביטול' כדי להחליף את ההנחיות הקיימות)");
        if (confirmAppend) {
          setSystemContext(prev => prev ? `${prev}\n\n${text}` : text);
        } else {
          setSystemContext(text);
        }
        showSuccess("הקובץ נקרא בהצלחה! לחץ על 'שמור הנחיות' כדי לעדכן את ה-AI.");
      }
    };
    reader.onerror = () => {
      showError("שגיאה בקריאת הקובץ");
    };
    reader.readAsText(file);
  };

  const handleGoogleDriveImport = async () => {
    try {
      await authenticateAndSelectFile(async (selection, accessToken) => {
        setSavingContext(true);
        try {
          const { textContent } = await downloadGoogleDriveFile(
            selection.id,
            selection.mimeType,
            accessToken
          );

          if (textContent) {
            const confirmAppend = window.confirm("האם ברצונך להוסיף את תוכן הקובץ מגוגל דרייב להנחיות הקיימות? (לחץ 'ביטול' כדי להחליף את ההנחיות הקיימות)");
            if (confirmAppend) {
              setSystemContext(prev => prev ? `${prev}\n\n${textContent}` : textContent);
            } else {
              setSystemContext(textContent);
            }
            showSuccess("התוכן יובא בהצלחה מגוגל דרייב! לחץ על 'שמור הנחיות' כדי לעדכן את ה-AI.");
          } else {
            showError("לא נמצא תוכן טקסט לייבוא בקובץ זה.");
          }
        } catch (error: any) {
          console.error("[GoogleDrive] Import error:", error);
          showError(`שגיאה בקריאת הקובץ מגוגל דרייב: ${error.message}`);
        } finally {
          setSavingContext(false);
        }
      }, () => {
        setSavingContext(false);
      });
    } catch (error: any) {
      console.error("[GoogleDrive] Authentication error:", error);
      showError(`שגיאה בחיבור לגוגל דרייב: ${error.message}`);
      setSavingContext(false);
    }
  };

  const handleAddGoal = async () => {
    if (!newGoal.base_goal.trim()) return;
    setSavingGoal(true);
    try {
      const { data, error } = await supabase
        .from("goal_bank")
        .insert([newGoal])
        .select()
        .single();
      if (error) throw error;
      setGoalBank([data, ...goalBank]);
      setNewGoal({ ...newGoal, base_goal: '' });
      showSuccess("מטרה נוספה בהצלחה!");
    } catch (e: any) {
      showError(e.message || "שגיאה בהוספת מטרה");
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeleteGoal = async (id: string) => {
    try {
      const { error } = await supabase.from("goal_bank").delete().eq("id", id);
      if (error) throw error;
      setGoalBank(goalBank.filter(g => g.id !== id));
      showSuccess("מטרה נמחקה");
    } catch (e: any) {
      showError(e.message);
    }
  };

  const handleHealthCheck = async () => {
    setPingStatus('loading');
    setPingData(null);
    try {
      const { data, error } = await invokeSmartContent({ type: 'health_check' });
      if (error) throw error;
      if (data?.success) {
        setPingStatus('success');
        setPingData(data);
      } else {
        throw new Error(data?.error || 'Unknown error');
      }
    } catch (e: any) {
      setPingStatus('error');
      setPingData({ error: e.message });
    }
  };

  useEffect(() => {
    fetchData();
    handleHealthCheck();
  }, []);

  return (
    <div className="space-y-6 max-w-5xl mx-auto" dir="rtl">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">אימון והגדרות AI</h1>
          {pingStatus === 'success' && (
            <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full text-xs font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>חיבור AI תקין ✅</span>
            </span>
          )}
          {pingStatus === 'error' && (
            <span className="inline-flex items-center gap-1.5 bg-red-50 text-red-700 border border-red-200 px-2.5 py-0.5 rounded-full text-xs font-semibold animate-pulse">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
              <span>שגיאת חיבור ❌</span>
            </span>
          )}
          {pingStatus === 'loading' && (
            <span className="inline-flex items-center gap-1.5 bg-slate-50 text-slate-500 border border-slate-200 px-2.5 py-0.5 rounded-full text-xs font-semibold">
              <Loader2 className="w-3 h-3 animate-spin text-slate-400" />
              <span>בודק חיבור AI...</span>
            </span>
          )}
        </div>
        <p className="text-slate-500 text-sm mt-1">נהל את התנהגות הבינה המלאכותית, בנק המטרות, ובדוק חיבורים.</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          
          <div className="xl:col-span-2 space-y-6">
            <Card className="border-none shadow-sm">
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <BrainCircuit className="w-5 h-5 text-primary" />
                  הנחיות מערכת (System Context)
                </CardTitle>
                <CardDescription>
                  טקסט זה יתווסף לפקודת המערכת של ה-AI בכל פעם שהוא יוצר דוח או תל"א.
                  השתמש בזה כדי לקבוע חוקים גורפים לארגון (למשל: "תמיד המלץ על פגישה חודשית עם ההורים").
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Textarea
                  value={systemContext}
                  onChange={(e) => setSystemContext(e.target.value)}
                  rows={6}
                  placeholder="הזן הנחיות לבינה המלאכותית כאן..."
                  className="bg-slate-50"
                />

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-slate-50/50 rounded-xl border border-slate-100">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-bold text-slate-700">טען קובץ הנחיות או דוגמאות</Label>
                    <p className="text-[10px] text-slate-400">העלה קובץ מקומי או ייבא ישירות מ-Google Drive כדי לעדכן את תיבת הטקסט.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input 
                      type="file" 
                      accept=".txt,.md,.json" 
                      onChange={handleFileUpload}
                      className="max-w-[180px] text-xs h-9 cursor-pointer bg-white"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-2 rounded-xl text-xs h-9 border-slate-200 hover:bg-slate-50 bg-white"
                      disabled={savingContext}
                      onClick={handleGoogleDriveImport}
                    >
                      {savingContext ? <Loader2 className="w-3 h-3 animate-spin" /> : <GoogleDriveIcon className="w-3.5 h-3.5" />}
                      ייבוא מ-Drive
                    </Button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button onClick={handleSaveContext} disabled={savingContext} className="gap-2">
                    {savingContext && <Loader2 className="w-4 h-4 animate-spin" />}
                    שמור הנחיות
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="border-none shadow-sm">
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Database className="w-5 h-5 text-primary" />
                  ניהול בנק מטרות
                </CardTitle>
                <CardDescription>
                  המטרות שיופיעו כאן יסופקו ל-AI כבסיס כשהוא מתכנן תל"א חדש לפי מקצוע טיפולי.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex flex-col md:flex-row gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
                  <div className="space-y-1 w-full md:w-1/4">
                    <Label className="text-xs">מקצוע</Label>
                    <select 
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
                      value={newGoal.profession}
                      onChange={e => setNewGoal({...newGoal, profession: e.target.value})}
                    >
                       <option value="ריפוי בעיסוק">ריפוי בעיסוק</option>
                      <option value="קלינאית תקשורת">קלינאית תקשורת</option>
                      <option value="חינוך (חינוך מיוחד)">חינוך (חינוך מיוחד)</option>
                      <option value="מנתח/ת התנהגות">מנתח/ת התנהגות</option>
                      {/* מוסתר לעתיד:
                      <option value="פיזיותרפיה">פיזיותרפיה</option>
                      */}
                    </select>
                  </div>
                  <div className="space-y-1 w-full md:w-1/4">
                    <Label className="text-xs">קטגוריה</Label>
                    <Input 
                      placeholder="למשל: תקשורת קולטת" 
                      value={newGoal.category}
                      onChange={e => setNewGoal({...newGoal, category: e.target.value})}
                    />
                  </div>
                  <div className="space-y-1 w-full flex-1">
                    <Label className="text-xs">תיאור המטרה</Label>
                    <div className="flex gap-2">
                      <Input 
                        placeholder="תיאור מטרה לטיוטה..." 
                        value={newGoal.base_goal}
                        onChange={e => setNewGoal({...newGoal, base_goal: e.target.value})}
                        onKeyDown={e => e.key === 'Enter' && handleAddGoal()}
                      />
                      <Button onClick={handleAddGoal} disabled={savingGoal || !newGoal.base_goal.trim()}>
                        {savingGoal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2">
                  {goalBank.length === 0 ? (
                    <p className="text-center text-slate-400 text-sm py-8">לא נמצאו מטרות במאגר. (ברירת המחדל מופעלת בקוד)</p>
                  ) : (
                    (() => {
                      const profGoals = goalBank.filter(g => g.profession === newGoal.profession);
                      if (profGoals.length === 0) {
                        return <p className="text-center text-slate-400 text-sm py-8">אין מטרות שמורות עבור מקצוע: {newGoal.profession}</p>;
                      }
                      return (
                        <div className="space-y-2">
                          <h4 className="font-bold text-sm text-slate-700 bg-slate-100 py-1 px-3 rounded-md">{newGoal.profession}</h4>
                          <div className="space-y-2 pl-2">
                            {profGoals.map(goal => (
                              <div key={goal.id} className="flex items-center justify-between bg-white border border-slate-100 p-2 rounded-lg text-sm group hover:border-slate-300">
                                <div className="flex flex-col">
                                  <span className="font-medium text-slate-800">{goal.base_goal}</span>
                                  <span className="text-[10px] text-slate-400">{goal.category}</span>
                                </div>
                                <Button variant="ghost" size="icon" className="text-red-400 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => handleDeleteGoal(goal.id)}>
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="border-none shadow-sm bg-slate-900 text-slate-50">
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2 text-white">
                  <Activity className="w-5 h-5 text-emerald-400" />
                  בדיקת חיבור
                </CardTitle>
                <CardDescription className="text-slate-400">
                  לחץ כאן כדי לבדוק שהחיבור למודל פועל בצורה תקינה.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button 
                  variant="outline" 
                  className="w-full gap-2 text-slate-900 hover:bg-slate-100" 
                  onClick={handleHealthCheck}
                  disabled={pingStatus === 'loading'}
                >
                  {pingStatus === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  בצע בדיקה עכשיו
                </Button>

                {pingStatus === 'success' && (
                  <div className="bg-slate-800 p-4 rounded-xl space-y-2 border border-emerald-900/30">
                    <div className="flex items-center gap-2 text-emerald-400 font-bold">
                      <CheckCircle2 className="w-5 h-5" />
                      חיבור תקין
                    </div>
                    <div className="text-xs text-slate-400 space-y-1">
                      <p>זמן תגובה: {pingData.data.latencyMs}ms</p>
                      <p>מודל: {pingData.data.model}</p>
                      <p className="mt-2 text-emerald-300 font-mono break-words">{JSON.stringify(pingData.data.status || pingData.data)}</p>
                    </div>
                  </div>
                )}

                {pingStatus === 'error' && (
                  <div className="bg-red-950/40 p-4 rounded-xl space-y-2 border border-red-900/30">
                    <div className="flex items-center gap-2 text-red-400 font-bold">
                      <XCircle className="w-5 h-5" />
                      שגיאת חיבור
                    </div>
                    <div className="text-xs text-red-300 font-mono break-words">
                      {pingData?.error || 'Unknown error occurred'}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-none shadow-sm bg-primary/5 border border-primary/10">
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2 text-primary">
                  <ShieldCheck className="w-5 h-5" />
                  אבטחה ופרטיות מודל
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-600 space-y-2">
                <p>• כל המידע מועבר בתקשורת מוצפנת (TLS 1.3)</p>
                <p>• המודל פועל במצב Zero Data Retention (אינו שומר מידע לאימון)</p>
                <p>• שמות מטופלים מסוננים ברמת השרת לפני שליחה ל-AI</p>
              </CardContent>
            </Card>
          </div>

        </div>
      )}
    </div>
  );
};

export default AdminAITraining;
