import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Building2, Check, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { useTherapist } from "@/hooks/use-therapist";
import { getActiveOrganizationId } from "@/hooks/use-organizations";

type Organization = {
  id: string;
  name: string;
  type?: string | null;
  organization_role?: string;
};

type OrganizationPatient = {
  id: string;
  name: string;
  age?: number;
  class_name?: string;
  status?: string;
};

export default function Organizations() {
  const { therapist, refetch } = useTherapist();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [patients, setPatients] = useState<OrganizationPatient[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    const result = await invokeApi("organization-context", {});
    if (result.error || result.data?.error) {
      setError(result.data?.error || result.error?.message || "לא ניתן לטעון את הארגונים");
      setLoading(false);
      return;
    }

    const availableOrganizations = Array.isArray(result.data?.organizations)
      ? result.data.organizations
      : [];
    setOrganizations(availableOrganizations);
    setPatients(Array.isArray(result.data?.organization_patients) ? result.data.organization_patients : []);
    setActiveOrganizationId(
      getActiveOrganizationId(
        availableOrganizations,
        result.data?.active_organization_id || result.data?.organization?.id,
        therapist?.organizationId,
      ),
    );
    setError(null);
    setLoading(false);
  }, [therapist?.organizationId]);

  useEffect(() => {
    void loadOrganizations();
  }, [loadOrganizations]);

  const selectOrganization = async (organizationId: string) => {
    if (!organizationId || organizationId === activeOrganizationId || switchingId) return;
    setSwitchingId(organizationId);
    const result = await invokeApi("organization-context", { organization_id: organizationId });
    if (result.error || result.data?.error) {
      showError(result.data?.error || result.error?.message || "לא ניתן לבחור את הארגון");
      setSwitchingId(null);
      return;
    }

    setActiveOrganizationId(result.data?.active_organization_id || organizationId);
    setPatients(
      Array.isArray(result.data?.organization_patients)
        ? result.data.organization_patients
        : [],
    );
    await refetch();
    setSwitchingId(null);
    showSuccess("הארגון הפעיל עודכן");
  };

  const submitJoinRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!joinCode.trim() || joining) return;
    setJoining(true);
    const result = await invokeApi("organization-join-requests", {
      join_code: joinCode.trim().toUpperCase(),
    });
    if (result.error || result.data?.error) {
      showError(result.data?.error || result.error?.message || "לא ניתן לשלוח את בקשת ההצטרפות");
      setJoining(false);
      return;
    }
    setJoinCode("");
    setJoining(false);
    showSuccess("בקשת ההצטרפות נשלחה למנהל/ת הארגון");
  };

  return (
    <div className="min-w-0 space-y-6" dir="rtl">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">מרחב המטפל</p>
          <h1 className="text-2xl font-bold text-slate-900">הארגונים שלי</h1>
          <p className="mt-1 text-sm text-slate-500">
            כאן נכנסים למרחב הארגון ובוחרים את הארגון הפעיל. המטופלים שמופיעים כאן הם מטופלי הארגון בלבד, בנפרד מהמסלול הפרטי שלך.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => window.history.back()}>
          <ArrowLeft className="ml-2 h-4 w-4" />
          חזרה לדשבורד
        </Button>
      </header>

      {error ? (
        <Card className="border-none bg-white shadow-sm">
          <CardContent className="flex items-center justify-between gap-3 p-5">
            <p className="text-sm text-slate-600">{error}</p>
            <Button type="button" variant="outline" onClick={() => void loadOrganizations()}>
              נסה שוב
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-none bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Building2 className="h-5 w-5 text-primary" />
            הארגונים שאליהם אני מחובר/ת
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              טוען ארגונים...
            </div>
          ) : organizations.length === 0 ? (
            <p className="py-3 text-sm text-slate-500">
              עדיין אין לארגון הזה חברות מאושרת. אפשר לשלוח בקשת הצטרפות באמצעות קוד החיבור למטה.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {organizations.map((organization) => {
                const isActive = organization.id === activeOrganizationId;
                return (
                  <div
                    key={organization.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isActive ? "border-primary/30 bg-primary/5" : "border-slate-100 bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isActive ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-500"
                      }`}>
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">{organization.name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {organization.organization_role === "manager" ? "מנהל/ת ארגון" : "מטפל/ת"}
                        </p>
                      </div>
                      {isActive ? <Check className="h-5 w-5 shrink-0 text-emerald-600" aria-label="הארגון הפעיל" /> : null}
                    </div>
                    <Button
                      type="button"
                      variant={isActive ? "secondary" : "outline"}
                      className="mt-4 w-full"
                      disabled={isActive || switchingId !== null}
                      onClick={() => void selectOrganization(organization.id)}
                    >
                      {switchingId === organization.id ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
                      {isActive ? "הארגון הפעיל" : "בחירה כארגון פעיל"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-none bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">מטופלי הארגון שהוקצו אליי</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              טוען מטופלים...
            </div>
          ) : patients.length === 0 ? (
            <p className="py-3 text-sm text-slate-500">
              אין כרגע מטופלים ששויכו אליך בארגון הפעיל. מטופל/ת יופיעו כאן רק לאחר שמנהל/ת הארגון יוסיפו אותם וישייכו אותם אליך.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {patients.map((patient) => (
                <div key={patient.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <p className="font-semibold text-slate-900">{patient.name}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {patient.age ? `${patient.age} שנים` : ""}
                    {patient.age && patient.class_name ? " · " : ""}
                    {patient.class_name ? `כיתה ${patient.class_name}` : ""}
                  </p>
                  {patient.status ? <p className="mt-2 text-xs text-slate-500">{patient.status}</p> : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-none bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">התחברות לארגון</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitJoinRequest} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="organization-join-code">קוד חיבור שקיבלת מהארגון</Label>
              <Input
                id="organization-join-code"
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                placeholder="לדוגמה: A1B2C3D4"
                maxLength={16}
                required
                disabled={joining}
                className="font-mono tracking-wider"
              />
            </div>
            <Button type="submit" disabled={joining || !joinCode.trim()}>
              {joining ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
              התחברות לארגון
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}