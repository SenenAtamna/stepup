import React, { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Copy, Save, Check, Calculator } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "@/utils/toast";
import { useSystemSettings } from "@/hooks/use-system-settings";
import { useAuth } from "@/components/AuthProvider";

type ClientType = "private" | "clinic" | "school";

const AdminPricingCalculator = () => {
  const { user } = useAuth();
  const { getNumeric } = useSystemSettings();
  const [clientType, setClientType] = useState<ClientType>("private");
  const [therapistCount, setTherapistCount] = useState([1]);
  const [childCount, setChildCount] = useState([10]);
  const [tier, setTier] = useState("free");
  const [orgName, setOrgName] = useState("");
  const [notes, setNotes] = useState("");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const pricePerTherapist = useMemo(() => {
    const count = therapistCount[0];
    if (clientType === "private") {
      if (tier === "free") return getNumeric("price_private_free", 0);
      if (tier === "small") return getNumeric("price_private_small", 199);
      if (tier === "pro") return getNumeric("price_private_pro", 399);
      return getNumeric("price_private_pro", 399);
    }
    if (clientType === "clinic") {
      if (count === 1) return getNumeric("price_org_clinic_1", 199);
      if (count <= 5) return getNumeric("price_org_clinic_2_5", 149);
      if (count <= 10) return getNumeric("price_org_clinic_6_10", 129);
      return getNumeric("price_org_clinic_11plus", 99);
    }
    if (clientType === "school") {
      if (count === 1) return getNumeric("price_org_school_1", 199);
      if (count <= 10) return getNumeric("price_org_school_2_10", 119);
      if (count <= 30) return getNumeric("price_org_school_11_30", 99);
      return getNumeric("price_org_school_31plus", 79);
    }
    return 0;
  }, [clientType, therapistCount, tier, getNumeric]);

  const totalMonthly = pricePerTherapist * therapistCount[0];
  const totalYearly = totalMonthly * 12;
  const privateEquivalent = therapistCount[0] * getNumeric("price_private_pro", 399);
  const savings = privateEquivalent - totalMonthly;

  const quoteText = useMemo(() => {
    return `הצעת מחיר - ${orgName || "לקוח חדש"}
סוג: ${clientType === "private" ? "פרטי" : clientType === "clinic" ? "קליניקה" : "בית ספר"}
מספר מטפלים: ${therapistCount[0]}
מספר ילדים משוער: ${childCount[0]}
חבילה: ${tier}
מחיר למטפל: ₪${pricePerTherapist}
סה"כ חודשי: ₪${totalMonthly.toLocaleString()}
סה"כ שנתי: ₪${totalYearly.toLocaleString()}
${savings > 0 ? `חיסכון לעומת מחיר פרטי: ₪${savings.toLocaleString()}/חודש` : ""}
`;
  }, [clientType, therapistCount, childCount, tier, pricePerTherapist, totalMonthly, totalYearly, savings, orgName]);

  const handleCopy = () => {
    navigator.clipboard.writeText(quoteText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("price_quotes").insert({
        admin_id: user.id,
        organization_name: orgName || null,
        type: clientType,
        therapist_count: therapistCount[0],
        child_count: childCount[0],
        tier,
        price_per_therapist: pricePerTherapist,
        total_monthly: totalMonthly,
        total_yearly: totalYearly,
        notes: notes || null,
      });
      if (error) {
        showError(error.message);
      } else {
        showSuccess("ההצעה נשמרה בהצלחה!");
      }
    } catch (e: any) {
      showError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">מחשבון מחירים</h1>
        <p className="text-slate-500 text-sm mt-1">חישוב הצעת מחיר חכמה לקליניקה או בית ספר</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-none">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Calculator className="w-4 h-4 text-primary" />
              פרמטרים
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="pricing-organization-name">שם ארגון / לקוח</Label>
              <Input
                id="pricing-organization-name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="לדוג' קליניקת שמש"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="pricing-client-type">סוג לקוח</Label>
              <Select value={clientType} onValueChange={(v) => setClientType(v as ClientType)}>
                <SelectTrigger id="pricing-client-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">פרטי</SelectItem>
                  <SelectItem value="clinic">קליניקה</SelectItem>
                  <SelectItem value="school">בית ספר</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {clientType === "private" && (
              <div className="space-y-2">
                <Label htmlFor="pricing-tier">חבילה</Label>
                <Select value={tier} onValueChange={setTier}>
                  <SelectTrigger id="pricing-tier">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="free">חינם</SelectItem>
                    <SelectItem value="small">Small</SelectItem>
                    <SelectItem value="pro">Pro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label id="pricing-therapist-count-label" htmlFor="pricing-therapist-count">
                  מספר מטפלים
                </Label>
                <span className="text-sm font-bold text-primary">{therapistCount[0]}</span>
              </div>
              <Slider
                id="pricing-therapist-count"
                aria-labelledby="pricing-therapist-count-label"
                value={therapistCount}
                onValueChange={setTherapistCount}
                min={1}
                max={100}
                step={1}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label id="pricing-child-count-label" htmlFor="pricing-child-count">
                  מספר ילדים משוער
                </Label>
                <span className="text-sm font-bold text-primary">{childCount[0]}</span>
              </div>
              <Slider
                id="pricing-child-count"
                aria-labelledby="pricing-child-count-label"
                value={childCount}
                onValueChange={setChildCount}
                min={1}
                max={500}
                step={5}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="pricing-notes">הערות</Label>
              <Input
                id="pricing-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="הערות פנימיות"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="border-none bg-slate-900 text-white">
          <CardHeader>
            <CardTitle className="text-base font-bold text-white">הצעת מחיר</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <span className="text-white/70">מחיר למטפל</span>
              <span className="text-xl font-bold">₪{pricePerTherapist.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <span className="text-white/70">סה"כ חודשי</span>
              <span className="text-3xl font-bold text-emerald-400">₪{totalMonthly.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <span className="text-white/70">סה"כ שנתי</span>
              <span className="text-xl font-bold">₪{totalYearly.toLocaleString()}</span>
            </div>
            {savings > 0 && (
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <span className="text-white/70">חיסכון לעומת מחיר פרטי</span>
                <span className="text-lg font-bold text-amber-400">₪{savings.toLocaleString()}/חודש</span>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                className="flex-1 gap-2 border-white/20 text-white hover:bg-white/10"
                onClick={handleCopy}
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? "הועתק!" : "העתק הצעה"}
              </Button>
              <Button
                className="flex-1 gap-2 bg-white text-slate-900 hover:bg-white/90"
                onClick={handleSave}
                disabled={saving}
              >
                <Save className="w-4 h-4" />
                {saving ? "שומר..." : "שמור הצעה"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-none">
        <CardHeader>
          <CardTitle className="text-base font-bold">דוגמאות חישוב</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50">
              <p className="font-bold text-slate-900 mb-1">פרטי — 1 מטפל</p>
              <p className="text-sm text-slate-600">1 × ₪199 = ₪199/חודש</p>
            </div>
            <div className="p-4 rounded-xl bg-blue-50">
              <p className="font-bold text-slate-900 mb-1">קליניקה — 5 מטפלים</p>
              <p className="text-sm text-slate-600">5 × ₪149 = ₪745/חודש</p>
              <p className="text-xs text-emerald-600 font-medium">במקום ₪995 — חיסכון של ₪250</p>
            </div>
            <div className="p-4 rounded-xl bg-amber-50">
              <p className="font-bold text-slate-900 mb-1">בית ספר — 20 מטפלים</p>
              <p className="text-sm text-slate-600">20 × ₪99 = ₪1,980/חודש</p>
              <p className="text-xs text-emerald-600 font-medium">במקום ₪3,980 — חיסכון של ₪2,000</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminPricingCalculator;
