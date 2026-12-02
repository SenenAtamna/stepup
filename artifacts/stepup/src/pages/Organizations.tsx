import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Building2, FolderOpen, Loader2, LogOut, ShieldAlert } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { invokeApi } from "@/lib/apiClient";
import { organizationChildPath, organizationPath } from "@/lib/organization-paths";
import {
  classifyOrganizationLeaveResult,
  type OrganizationLeaveOutcome,
} from "@/lib/organizationLeave";
import { showError, showSuccess } from "@/utils/toast";
import { useTherapist } from "@/hooks/use-therapist";
import ManagerOrganizationDashboard, { type ManagerDashboardClass, type ManagerSummary } from "@/components/organization/ManagerOrganizationDashboard";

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

function getRememberedOrganizationId(userId?: string | null) {
  if (!userId || typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(`stepup:selected-organization:${userId}`);
  } catch {
    return null;
  }
}

function rememberOrganizationId(userId: string | undefined, organizationId: string) {
  if (!userId || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`stepup:selected-organization:${userId}`, organizationId);
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
}

export default function Organizations() {
  const { therapist, refetch } = useTherapist();
  const navigate = useNavigate();
  const { organizationId: routeOrganizationId } = useParams();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [patients, setPatients] = useState<OrganizationPatient[]>([]);
  const [managedClasses, setManagedClasses] = useState<ManagerDashboardClass[]>([]);
  const [managerSummary, setManagerSummary] = useState<ManagerSummary | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [openedOrganizationId, setOpenedOrganizationId] = useState<string | null>(null);
  const [organizationToLeave, setOrganizationToLeave] = useState<Organization | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaveOutcome, setLeaveOutcome] = useState<OrganizationLeaveOutcome | null>(null);
  const skipNextRouteLoad = useRef<string | null>(null);
  const openedOrganization = organizations.find((item) => item.id === openedOrganizationId) || null;

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    if (routeOrganizationId) {
      setOpenedOrganizationId(null);
      setPatients([]);
      setManagerSummary(null);
    }
    const result = await invokeApi(
      "organization-context",
      routeOrganizationId ? { organization_id: routeOrganizationId } : {},
    );
    if (result.error || result.data?.error) {
      setError(result.data?.error || result.error?.message || "לא ניתן לטעון את הארגונים");
      setLoading(false);
      setSwitchingId(null);
      return;
    }

    const availableOrganizations = Array.isArray(result.data?.organizations)
      ? result.data.organizations
      : [];
    setOrganizations(
      availableOrganizations.filter(
        (organization: Organization) =>
          organization.organization_role === "therapist"
          || organization.organization_role === "manager"
          || therapist?.isAdmin === true,
      ),
    );
    const activeOrganizationId = typeof result.data?.active_organization_id === "string"
      ? result.data.active_organization_id
      : null;
    const availableOrganizationIds = new Set(
      availableOrganizations.map((organization: Organization) => organization.id),
    );
    const requestedOrganizationIsActive = Boolean(
      routeOrganizationId
      && activeOrganizationId === routeOrganizationId
      && availableOrganizationIds.has(routeOrganizationId),
    );
    if (requestedOrganizationIsActive) {
      rememberOrganizationId(therapist?.id, routeOrganizationId!);
    }
    const rememberedOrganizationIsActive = Boolean(
      activeOrganizationId
      && activeOrganizationId === getRememberedOrganizationId(therapist?.id)
      && availableOrganizationIds.has(activeOrganizationId),
    );
    const selectedOrganizationId = requestedOrganizationIsActive
      ? routeOrganizationId!
      : rememberedOrganizationIsActive
        ? activeOrganizationId
        : null;
    setOpenedOrganizationId(selectedOrganizationId);
    setPatients(
      selectedOrganizationId && Array.isArray(result.data?.organization_patients)
        ? result.data.organization_patients
        : [],
    );
    setManagerSummary(selectedOrganizationId && result.data?.manager_summary ? result.data.manager_summary : null);
    setError(null);
    setLoading(false);
    setSwitchingId(null);
  }, [routeOrganizationId, therapist?.id, therapist?.organizationId, therapist?.isAdmin]);

  useEffect(() => {
    if (routeOrganizationId && skipNextRouteLoad.current === routeOrganizationId) {
      skipNextRouteLoad.current = null;
      return;
    }
    void loadOrganizations();
  }, [loadOrganizations]);

  const enterOrganization = async (organizationId: string) => {
    if (!organizationId || switchingId) return;
    setSwitchingId(organizationId);
    const result = await invokeApi("organization-context", { organization_id: organizationId });
    if (result.error || result.data?.error) {
      showError(result.data?.error || result.error?.message || "לא ניתן להיכנס לארגון");
      setSwitchingId(null);
      return;
    }

    setPatients(
      Array.isArray(result.data?.organization_patients)
        ? result.data.organization_patients
        : [],
    );
    setManagerSummary(result.data?.manager_summary ?? null);
    const activeOrganizationId = typeof result.data?.active_organization_id === "string"
      ? result.data.active_organization_id
      : organizationId;
    rememberOrganizationId(therapist?.id, activeOrganizationId);
    setOpenedOrganizationId(activeOrganizationId);
    skipNextRouteLoad.current = activeOrganizationId;
    navigate(organizationPath(activeOrganizationId));
    await refetch();
    setSwitchingId(null);
    showSuccess(`נכנסת ל${organizations.find((item) => item.id === organizationId)?.name || "ארגון"}`);
  };

  const returnToOrganizationList = () => {
    setOpenedOrganizationId(null);
    setPatients([]);
    setManagerSummary(null);
    if (therapist?.id) {
      try {
        window.sessionStorage.removeItem(`stepup:selected-organization:${therapist.id}`);
      } catch {
        // Storage can be unavailable in privacy-restricted browser contexts.
      }
    }
    navigate("/organization");
  };

  const requestLeaveOrganization = (organization: Organization) => {
    if (
      organization.organization_role === "manager"
      || switchingId
    ) {
      return;
    }
    setLeaveOutcome(null);
    setOrganizationToLeave(organization);
  };

  const leaveOrganization = async () => {
    const organization = organizationToLeave;
    if (!organization) {
      return;
    }
    setOrganizationToLeave(null);
    setLeaveOutcome(null);

    setSwitchingId(organization.id);
    const result = await invokeApi("organization-leave", { organization_id: organization.id });
    const outcome = classifyOrganizationLeaveResult(result);
    if (outcome.kind !== "success") {
      if (outcome.kind === "already-left") {
        setOrganizations((current) => current.filter((item) => item.id !== organization.id));
        if (openedOrganizationId === organization.id) {
          returnToOrganizationList();
        }
        await refetch();
        setSwitchingId(null);
        showSuccess("החברות בארגון כבר לא קיימת והגישה עודכנה");
        return;
      }
      setLeaveOutcome(outcome);
      setOrganizationToLeave(organization);
      setSwitchingId(null);
      return;
    }

    setOrganizations((current) => current.filter((item) => item.id !== organization.id));
    if (openedOrganizationId === organization.id) {
      returnToOrganizationList();
    }
    await refetch();
    setSwitchingId(null);
    showSuccess(`התנתקת מ${organization.name}`);
  };

  const currentLeaveOutcome = leaveOutcome;
  const isManagerView = Boolean(
    openedOrganization
    && (
      openedOrganization.organization_role === "manager"
      || (therapist?.isAdmin === true && !openedOrganization.organization_role)
    ),
  );

  useEffect(() => {
    if (!openedOrganizationId || !isManagerView) {
      setManagedClasses([]);
      return;
    }
    let active = true;
    setManagedClasses([]);
    void invokeApi("school-clinic/classes", {}, {
      method: "GET",
      query: { organization_id: openedOrganizationId },
    }).then((result) => {
      if (!active) return;
      const rows = Array.isArray(result.data?.classes) ? result.data.classes : [];
      setManagedClasses(rows.map((item: any) => ({
        id: String(item.id),
        name: String(item.name ?? ""),
        normalizedName: typeof item.normalizedName === "string" ? item.normalizedName : undefined,
        isActive: item.isActive !== false,
        childCount: Number.isFinite(Number(item.childCount)) ? Number(item.childCount) : undefined,
      })));
    }).catch(() => {
      if (active) setManagedClasses([]);
    });
    return () => { active = false; };
  }, [openedOrganizationId, isManagerView]);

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
          <p className="text-sm font-semibold text-primary">{isManagerView ? "ניהול ארגון" : "מרחב המטפל"}</p>
          <h1 className="text-2xl font-bold text-slate-900">{openedOrganization?.name || "הארגונים שלי"}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isManagerView
              ? "תמונת מצב של הארגון, גישה מהירה לכלי הניהול וחיפוש בכל ילדי הארגון."
              : openedOrganization
              ? "זהו מרחב הארגון שלך. כאן אפשר לראות את המטופלים שהוקצו לך."
              : "כאן מופיעים הארגונים שאליהם את/ה מחובר/ת. אפשר להיכנס לכל ארגון ולבדוק את המטופלים שהוקצו לך, בנפרד מהמסלול הפרטי שלך."}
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
            <div className="flex shrink-0 gap-2">
              {routeOrganizationId ? (
                <Button type="button" variant="outline" onClick={returnToOrganizationList}>
                  חזרה לארגונים
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={() => void loadOrganizations()}>
                נסה שוב
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {isManagerView && openedOrganization ? (
        <ManagerOrganizationDashboard
          key={openedOrganization.id}
          organization={openedOrganization}
          isSystemAdmin={therapist?.isAdmin === true}
          childrenList={patients}
          managedClasses={managedClasses}
          summary={managerSummary}
          onBack={returnToOrganizationList}
        />
      ) : openedOrganization ? (
        <Card className="border-none bg-white shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 className="h-5 w-5 text-primary" />
              תיקיית הארגון
            </CardTitle>
            <div className="flex items-center gap-2">
              {openedOrganization.organization_role === "therapist" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  disabled={switchingId !== null}
                  onClick={() => requestLeaveOrganization(openedOrganization)}
                  data-testid={`button-leave-opened-organization-${openedOrganization.id}`}
                >
                  {switchingId === openedOrganization.id ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <LogOut className="ml-2 h-4 w-4" />}
                  התנתקות מהארגון
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={returnToOrganizationList}
                data-testid="button-back-to-organizations"
              >
                <ArrowLeft className="ml-2 h-4 w-4" />
                חזרה לארגונים
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-slate-500">
              {openedOrganization.organization_role === "manager"
                ? "מנהל/ת ארגון"
                : "מטפל/ת"}{" "}
              · המטופלים שמוצגים למטה הם המטופלים שהוקצו אליך בארגון הזה.
            </p>
          </CardContent>
        </Card>
      ) : (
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
              עדיין אין לך חברות מאושרת בארגון. אפשר לשלוח בקשת הצטרפות באמצעות קוד החיבור למטה.
            </p>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {organizations.map((organization) => {
                return (
                  <div
                    key={organization.id}
                    className="rounded-lg border border-slate-100 bg-white p-3 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">{organization.name}</p>
                        <p className="text-xs text-slate-500">
                          {organization.organization_role === "manager"
                            ? "מנהל/ת ארגון"
                            : organization.organization_role === "therapist"
                              ? "מטפל/ת"
                              : "גישה מערכתית"}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="min-w-0 flex-1"
                        disabled={switchingId !== null}
                        onClick={() => void enterOrganization(organization.id)}
                        data-testid={`button-enter-organization-${organization.id}`}
                      >
                        {switchingId === organization.id ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
                        כניסה לארגון
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {!isManagerView ? <Card id="organization-patients" className="border-none bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">מטופלים שהוקצו לי בארגון</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              טוען מטופלים...
            </div>
          ) : patients.length === 0 ? (
            <p className="py-3 text-sm text-slate-500">
              אין כרגע מטופלים ששויכו אליך בארגון. כדי לבדוק ארגון אחר, לחצו על „כניסה לארגון” בכרטיס שלו.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {patients.map((patient) => (
                <div key={patient.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold text-slate-900">{patient.name}</p>
                    {openedOrganization ? (
                      <Link
                        to={organizationChildPath(openedOrganization.id, patient.id)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                        data-testid={`link-open-organization-patient-${patient.id}`}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        פתיחת תיק
                      </Link>
                    ) : null}
                  </div>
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
      </Card> : null}

      {!openedOrganization ? <Card className="border-none bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">התחברות לארגון נוסף</CardTitle>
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
      </Card> : null}

      <AlertDialog
        open={organizationToLeave !== null}
        onOpenChange={(open) => {
          if (!open && !switchingId) {
            setOrganizationToLeave(null);
            setLeaveOutcome(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="text-right">
          <AlertDialogHeader className="text-right">
            <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <AlertDialogTitle className="text-right text-xl">התנתקות מהארגון</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-right">
                <p>
                  האם להתנתק מ־{" "}
                  <span className="font-semibold text-slate-900">
                    {organizationToLeave?.name || "הארגון"}
                  </span>
                  ?
                </p>
                {currentLeaveOutcome ? (
                  <div
                    className={`rounded-xl border p-3 text-sm leading-6 ${
                      currentLeaveOutcome.kind === "denied"
                        ? "border-rose-200 bg-rose-50 text-rose-900"
                        : "border-amber-200 bg-amber-50 text-amber-900"
                    }`}
                    role="alert"
                  >
                    <p className="font-semibold">
                      {currentLeaveOutcome.kind === "denied"
                        ? "לא ניתן להתנתק מהארגון"
                        : "ההתנתקות לא הושלמה"}
                    </p>
                    <p className="mt-1">
                      {currentLeaveOutcome.kind === "denied"
                        ? currentLeaveOutcome.message
                        : "אירעה תקלה זמנית. אפשר לנסות שוב בלי לרענן את העמוד."}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
                    השיוכים הפעילים שלך לארגון יוסרו. החשבון והמטופלים הפרטיים שלך יישארו ללא שינוי.
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            {currentLeaveOutcome?.kind !== "denied" ? (
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => void leaveOrganization()}
                data-testid="confirm-leave-organization"
              >
                {currentLeaveOutcome?.kind === "temporary" ? "נסה שוב" : "התנתקות מהארגון"}
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}