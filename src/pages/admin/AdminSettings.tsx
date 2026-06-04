import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Settings } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { useSystemSettings } from "@/hooks/use-system-settings";

const AdminSettings = () => {
  const { settings, loading, refetch } = useSystemSettings();
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    settings.forEach((s) => {
      map[s.key] = s.value;
    });
    return map;
  });

  React.useEffect(() => {
    const map: Record<string, string> = {};
    settings.forEach((s) => {
      map[s.key] = s.value;
    });
    setForm(map);
  }, [settings]);

  const updateValue = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const entries = Object.entries(form).map(([key, value]) => ({
        key,
        value,
        updated_at: new Date().toISOString(),
      }));

      for (const entry of entries) {
        const { error } = await supabase
          .from("system_settings")
          .upsert(entry, { onConflict: "key" });
        if (error) throw error;
      }

      showSuccess("ההגדרות נשמרו בהצלחה!");
      refetch();
    } catch (e: any) {
      showError(e.message || "שגיאה בשמירת הגדרות");
    } finally {
      setSaving(false);
    }
  };

  const priceFields = [
    { key: "price_private_free", label: "פרטי — חינם" },
    { key: "price_private_small", label: "פרטי — Small" },
    { key: "price_private_pro", label: "פרטי — Pro" },
    { key: "price_org_clinic_1", label: "קליניקה — 1 מטפל" },
    { key: "price_org_clinic_2_5", label: "קליניקה — 2–5 מטפלים" },
    { key: "price_org_clinic_6_10", label: "קליניקה — 6–10 מטפלים" },
    { key: "price_org_clinic_11plus", label: "קליניקה — 11+ מטפלים" },
    { key: "price_org_school_1", label: "בית ספר — 1 מטפל" },
    { key: "price_org_school_2_10", label: "בית ספר — 2–10 מטפלים" },
    { key: "price_org_school_11_30", label: "בית ספר — 11–30 מטפלים" },
    { key: "price_org_school_31plus", label: "בית ספר — 31+ מטפלים" },
  ];

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">הגדרות מערכת</h1>
        <p className="text-slate-500 text-sm mt-1">מחירים, תנאי שימוש והגדרות גלובליות</p>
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
                <Settings className="w-4 h-4 text-primary" />
                מחירי חבילות
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {priceFields.map((f) => (
                  <div key={f.key} className="space-y-2">
                    <Label className="text-sm">{f.label}</Label>
                    <div className="relative">
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">₪</span>
                      <Input
                        type="number"
                        value={form[f.key] || "0"}
                        onChange={(e) => updateValue(f.key, e.target.value)}
                        className="pr-8"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="border-none">
            <CardHeader>
              <CardTitle className="text-base font-bold">תנאי שימוש</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label>טקסט תנאי שימוש</Label>
                <Textarea
                  value={form["terms_text"] || ""}
                  onChange={(e) => updateValue("terms_text", e.target.value)}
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
