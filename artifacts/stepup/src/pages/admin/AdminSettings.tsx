import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, Settings, Sparkles } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { useSystemSettings } from "@/hooks/use-system-settings";

const AdminSettings = () => {
  const { settings, loading, refetch } = useSystemSettings();
  const [saving, setSaving] = useState(false);
  const [termsText, setTermsText] = useState("");

  React.useEffect(() => {
    setTermsText(settings.find((s) => s.key === "terms_text")?.value || "");
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("system_settings")
        .upsert(
          { key: "terms_text", value: termsText, updated_at: new Date().toISOString() },
          { onConflict: "key" },
        );
      if (error) throw error;

      showSuccess("ההגדרות נשמרו בהצלחה!");
      refetch();
    } catch (e: any) {
      showError(e.message || "שגיאה בשמירת הגדרות");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">הגדרות מערכת</h1>
        <p className="text-slate-500 text-sm mt-1">תקופת ניסיון ותנאי שימוש</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <Card className="border-none">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                מסלול פעיל
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-2xl bg-primary/5 border border-primary/10 p-5">
                <p className="font-bold text-slate-900">תקופת ניסיון</p>
                <p className="text-sm text-slate-500 mt-1">
                  כל המשתמשים מוגדרים כרגע במסלול ניסיון בלבד, עם מגבלה של עד 3 מטופלים פעילים בחינם.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none">
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Settings className="w-4 h-4 text-primary" />
                תנאי שימוש
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label>טקסט תנאי שימוש</Label>
                <Textarea
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  rows={6}
                  placeholder="הזן את תנאי השימוש כאן..."
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving} className="gap-2 h-11 text-base px-6">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              שמור הגדרות
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminSettings;
