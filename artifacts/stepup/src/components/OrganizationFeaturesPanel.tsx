import React, { useEffect, useRef, useState } from "react";
import { baselineCapabilities, optionalCapabilities, type CapabilityPolicy } from "@workspace/stepup-catalog/organization-capabilities";
import { invokeApi } from "@/lib/apiClient";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { showSuccess } from "@/utils/toast";

export function OrganizationFeaturesPanel({ organization, onClose }: {
  organization: { id: string; name: string }; onClose: () => void;
}) {
  const [policy, setPolicy] = useState<CapabilityPolicy | null>(null);
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const route = `admin/organizations/${encodeURIComponent(organization.id)}/capabilities`;
  const load = async () => {
    const request = ++generation.current;
    setPolicy(null); setError("");
    const result = await invokeApi(route, {}, { method: "GET" });
    if (request !== generation.current) return;
    if (result.error || result.data?.organizationId !== organization.id) {
      setError(result.error?.message || "לא ניתן לטעון את הגדרות הארגון"); return;
    }
    setPolicy(result.data); setDraft(result.data.optional);
  };
  useEffect(() => { void load(); return () => { ++generation.current; }; }, [route]);
  const save = async () => {
    const request = ++generation.current;
    setBusy(true); setError("");
    const result = await invokeApi(route, { overrides: draft }, { method: "PUT" });
    if (request !== generation.current) return;
    setBusy(false);
    if (result.error || result.data?.organizationId !== organization.id) {
      setError(result.error?.message || "שמירת ההגדרות נכשלה"); return;
    }
    setPolicy(result.data); setDraft(result.data.optional);
    showSuccess("הגדרות התוספות נשמרו");
  };
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent dir="rtl">
      <DialogHeader><DialogTitle>יכולות הארגון · {organization.name}</DialogTitle>
        <DialogDescription>בסיס משותף לכל הארגונים. רק מנהל/ת המערכת יכול/ה להפעיל תוספות. הרשאות הצוות והשיוכים נשארים בתוקף.</DialogDescription>
      </DialogHeader>
      <p className="text-xs text-slate-500 break-all">מזהה ארגון: {organization.id}</p>
      <h3 className="font-semibold">יכולות בסיס — תמיד כלולות</h3>
      <ul className="space-y-2 text-sm">{baselineCapabilities.map((item) => <li key={item.key}>{item.label}</li>)}</ul>
      <h3 className="font-semibold">תוספות לפי ארגון</h3>
      {!optionalCapabilities.length && <p className="text-sm text-slate-600">אין כרגע תוספות רשומות. כל היכולות הקיימות כלולות בבסיס ואינן דורשות הפעלה.</p>}
      {error ? <div role="alert">{error}<Button variant="outline" onClick={() => void load()} disabled={busy}>ניסיון נוסף</Button></div>
        : !policy ? <p role="status">טוען הגדרות...</p>
        : optionalCapabilities.map((item) => <label key={item.key} className="flex items-center gap-3">
          <input type="checkbox" role="switch" checked={draft[item.key] === true} disabled={busy}
            onChange={(event) => setDraft((current) => ({ ...current, [item.key]: event.target.checked }))} />
          {item.label}
        </label>)}
      {!!optionalCapabilities.length && <><p className="text-sm">כיבוי תוספת אינו מוחק נתונים שנשמרו.</p>
        <Button onClick={() => void save()} disabled={busy || !policy || JSON.stringify(draft) === JSON.stringify(policy.optional)}>{busy ? "שומר..." : "שמירת תוספות"}</Button></>}
    </DialogContent>
  </Dialog>;
}
