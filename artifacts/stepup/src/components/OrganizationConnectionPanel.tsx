import React, { useCallback, useEffect, useState } from "react";
import { Building2, Check, Copy, Loader2, LogOut, UserCheck, X } from "lucide-react";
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
import {
  classifyOrganizationLeaveResult,
  type OrganizationLeaveOutcome,
} from "@/lib/organizationLeave";
import { showError, showSuccess } from "@/utils/toast";
import type { Therapist } from "@/lib/models";

type JoinRequest = {
  id: string;
  full_name: string;
  email: string;
  profession?: string;
  created_at: string;
};

export type OrganizationConnectionStatus =
  | "loading"
  | "error"
  | "unconnected"
  | "pending"
  | "connected"
  | "manager";

const ORGANIZATION_CONTEXT_POLL_MS = 30_000;

export default function OrganizationConnectionPanel({
  therapist,
  onStatusChange,
  onOrganizationChange,
}: {
  therapist: Therapist | null;
  onStatusChange?: (status: OrganizationConnectionStatus) => void;
  onOrganizationChange?: (organizationId: string) => void;
}) {
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [organization, setOrganization] = useState<{
    id: string;
    name: string;
    join_code?: string;
  } | null>(null);
  const [pendingRequest, setPendingRequest] = useState<{ institution?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveOutcome, setLeaveOutcome] = useState<OrganizationLeaveOutcome | null>(null);
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string }>>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string>("");
  const [organizationRole, setOrganizationRole] = useState<string | null>(therapist?.organizationRole || null);

  const loadContext = useCallback(async (options: { notify?: boolean } = {}) => {
    const { notify = true } = options;
    setContextLoading(true);
    try {
      const result = await invokeApi("organization-context", {});
      if (result.error || result.data?.error) {
        const message = result.data?.error || result.error?.message || "לא ניתן לטעון את פרטי הארגון";
        setContextError(message);
        onStatusChange?.("error");
        if (notify) showError(message);
        return false;
      }

      setOrganization(result.data?.organization || null);
      setOrganizations(result.data?.organizations || []);
      setActiveOrganizationId(result.data?.active_organization_id || result.data?.organization?.id || "");
      setOrganizationRole(result.data?.organization_role || null);
      setPendingRequest(result.data?.pending_request || null);
      setContextError(null);
      onStatusChange?.(
        result.data?.organization_role === "manager"
          ? "manager"
          : result.data?.pending_request
            ? "pending"
            : result.data?.organization || therapist?.organizationId
              ? "connected"
              : "unconnected",
      );

      if (result.data?.organization_role === "manager") {
        const pending = await invokeApi("organization-manager/join-requests", { action: "list" });
        if (pending.error || pending.data?.error) {
          const message = pending.data?.error || pending.error?.message || "לא ניתן לטעון בקשות הצטרפות";
          setContextError(message);
          onStatusChange?.("error");
          if (notify) showError(message);
          return false;
        }
        setRequests(pending.data?.requests || []);
      } else {
        setRequests([]);
      }
      return true;
    } finally {
      setContextLoading(false);
    }
  }, [onStatusChange, therapist?.organizationId]);

  const switchOrganization = async (organizationId: string) => {
    if (!organizationId || organizationId === activeOrganizationId) return;
    setContextLoading(true);
    try {
      const result = await invokeApi("organization-context", { organization_id: organizationId });
      if (result.error || result.data?.error) {
        showError(result.data?.error || result.error?.message || "לא ניתן להחליף ארגון");
        return;
      }
      setActiveOrganizationId(result.data?.active_organization_id || organizationId);
      setOrganization(result.data?.organization || null);
      onOrganizationChange?.(organizationId);
      await loadContext({ notify: false });
      showSuccess("הארגון הפעיל עודכן");
    } finally {
      setContextLoading(false);
    }
  };

  const leaveOrganization = async () => {
    const organizationId = activeOrganizationId || organization?.id;
    if (!organizationId) return;
    setLeaving(true);
    try {
      const result = await invokeApi("organization-leave", { organization_id: organizationId });
      const outcome = classifyOrganizationLeaveResult(result);
      if (outcome.kind !== "success") {
        if (outcome.kind === "already-left") {
          setLeaveDialogOpen(false);
          setLeaveOutcome(null);
          showSuccess("החברות בארגון כבר לא קיימת והגישה עודכנה");
          await loadContext({ notify: false });
          return;
        }
        setLeaveOutcome(outcome);
        return;
      }
      setLeaveDialogOpen(false);
      setLeaveOutcome(null);
      showSuccess("התנתקת מהארגון");
      await loadContext({ notify: false });
    } finally {
      setLeaving(false);
    }
  };

  useEffect(() => {
    if (!therapist) return;
    onStatusChange?.(therapist.organizationId ? "connected" : "loading");
    void loadContext();

    const refreshWhenActive = () => {
      if (document.visibilityState === "hidden") return;
      void loadContext({ notify: false });
    };
    const poll = window.setInterval(refreshWhenActive, ORGANIZATION_CONTEXT_POLL_MS);
    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);

    return () => {
      window.clearInterval(poll);
      window.removeEventListener("focus", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
    };
  }, [therapist, loadContext, onStatusChange]);

  const submitJoinRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    const normalizedJoinCode = joinCode.trim();
    if (!normalizedJoinCode) {
      showError("יש להזין קוד חיבור מהארגון");
      return;
    }
    setLoading(true);
    try {
      const result = await invokeApi("organization-join-requests", { join_code: normalizedJoinCode });
      if (result.error || result.data?.error) {
        showError(result.data?.error || result.error?.message || "לא ניתן לשלוח את הבקשה");
        return;
      }
      setJoinCode("");
      showSuccess("בקשת ההצטרפות נשלחה למנהל/ת הארגון");
      await loadContext();
    } finally {
      setLoading(false);
    }
  };

  const decide = async (id: string, action: "approve" | "reject") => {
    setLoading(true);
    try {
      const result = await invokeApi("organization-manager/join-requests", { action, id });
      if (result.error || result.data?.error) {
        showError(result.data?.error || result.error?.message || "לא ניתן לעדכן את הבקשה");
        return;
      }
      showSuccess(action === "approve" ? "המטפל/ת אושר/ה לארגון" : "הבקשה נדחתה");
      await loadContext();
    } finally {
      setLoading(false);
    }
  };

  const copyCode = async () => {
    if (!organization?.join_code) return;
    await navigator.clipboard.writeText(organization.join_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (!therapist) return null;

  if (contextError) {
    return (
      <Card className="border-none shadow-sm bg-white" dir="rtl" role="status">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-slate-800">לא ניתן לאמת את מצב הארגון</p>
              <p className="text-sm text-slate-500">לא יוצג כעת כפתור הצטרפות כדי למנוע פעולה על מידע לא מעודכן.</p>
            </div>
          </div>
          <Button type="button" variant="outline" onClick={() => void loadContext()} disabled={contextLoading}>
            {contextLoading ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
            נסה שוב
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (organizationRole === "manager") {
    return (
      <div className="space-y-3">
        <Card className="border-none shadow-sm bg-white" dir="rtl">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 className="h-5 w-5 text-primary" />
              ניהול צוות הארגון
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
          {organizations.length > 1 ? (
            <div className="space-y-2">
              <Label htmlFor="active-organization">הארגון הפעיל</Label>
              <select
                id="active-organization"
                value={activeOrganizationId}
                onChange={(event) => void switchOrganization(event.target.value)}
                disabled={contextLoading}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                data-testid="select-active-organization"
              >
                {organizations.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="rounded-xl border border-primary/10 bg-primary/5 p-3 text-sm">
            <p className="font-semibold">{organization?.name || "הארגון שלך"}</p>
            <p className="mt-1 text-slate-600">קוד חיבור למטפלים:</p>
            <div className="mt-2 flex gap-2">
              <Input readOnly value={organization?.join_code || "טוען..."} className="font-mono" />
              <Button type="button" variant="outline" size="icon" onClick={copyCode} disabled={!organization?.join_code}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
          </div>
          {requests.length === 0 ? (
            <p className="text-sm text-slate-500">אין בקשות הצטרפות ממתינות.</p>
          ) : (
            <div className="space-y-2">
              {requests.map((request) => (
                <div key={request.id} className="flex flex-col gap-3 rounded-xl border border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-slate-800">{request.full_name}</p>
                    <p className="text-xs text-slate-500">{request.email} · {request.profession || "מטפל/ת"}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => decide(request.id, "approve")} disabled={loading}>
                      <UserCheck className="ml-1 h-4 w-4" /> אישור
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => decide(request.id, "reject")} disabled={loading}>
                      <X className="ml-1 h-4 w-4" /> דחייה
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          </CardContent>
        </Card>
        <JoinRequestForm
          joinCode={joinCode}
          setJoinCode={setJoinCode}
          loading={loading}
          onSubmit={submitJoinRequest}
          compact
        />
      </div>
    );
  }

  if (organization || therapist.organizationId) {
    return (
      <div className="space-y-3">
        <Card className="border-none shadow-sm bg-white" dir="rtl">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Check className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-800">מחובר/ת לבית ספר או קליניקה</p>
              <p className="text-sm text-slate-500">{organization?.name || "הארגון המחובר"} · אפשר להמשיך גם בעבודה פרטית</p>
              {organizations.length > 1 ? (
                <select
                  aria-label="בחירת ארגון פעיל"
                  value={activeOrganizationId}
                  onChange={(event) => void switchOrganization(event.target.value)}
                  disabled={contextLoading}
                  className="mt-2 h-9 w-full max-w-sm rounded-md border border-input bg-background px-2 text-sm"
                  data-testid="select-active-organization"
                >
                  {organizations.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              ) : null}
            </div>
          </CardContent>
        </Card>
        <Card className="border-none shadow-sm bg-white" dir="rtl">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-slate-800">רוצה להפסיק לעבוד בארגון?</p>
              <p className="text-sm text-slate-500">החשבון והמטופלים הפרטיים שלך יישארו. השיוכים הפעילים לארגון יוסרו.</p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="text-destructive hover:text-destructive"
               onClick={() => {
                 setLeaveOutcome(null);
                 setLeaveDialogOpen(true);
               }}
              disabled={contextLoading || leaving}
              data-testid="button-leave-organization"
            >
              <LogOut className="ml-2 h-4 w-4" />
              התנתקות מהארגון
            </Button>
          </CardContent>
        </Card>
        <JoinRequestForm
          joinCode={joinCode}
          setJoinCode={setJoinCode}
          loading={loading}
          onSubmit={submitJoinRequest}
          compact
        />
        <AlertDialog
          open={leaveDialogOpen}
          onOpenChange={(open) => {
            setLeaveDialogOpen(open);
            if (!open && !leaving) setLeaveOutcome(null);
          }}
        >
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle>להתנתק מהארגון?</AlertDialogTitle>
              <AlertDialogDescription>
                {leaveOutcome ? (
                  <span
                    className={`block rounded-xl border p-3 ${
                      leaveOutcome.kind === "denied"
                        ? "border-rose-200 bg-rose-50 text-rose-900"
                        : "border-amber-200 bg-amber-50 text-amber-900"
                    }`}
                    role="alert"
                  >
                    <span className="font-semibold">
                      {leaveOutcome.kind === "denied"
                        ? "לא ניתן להתנתק מהארגון"
                        : "ההתנתקות לא הושלמה"}
                    </span>
                    <span className="mt-1 block">
                      {leaveOutcome.kind === "denied"
                        ? leaveOutcome.message
                        : "אירעה תקלה זמנית. אפשר לנסות שוב בלי לרענן את העמוד."}
                    </span>
                  </span>
                ) : (
                  "השיוכים הפעילים שלך לארגון יוסרו. החשבון, המטופלים הפרטיים וההיסטוריה שלך לא יימחקו."
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row-reverse gap-2">
              {leaveOutcome?.kind !== "denied" ? (
                <AlertDialogAction
                  onClick={(event) => {
                    event.preventDefault();
                    void leaveOrganization();
                  }}
                  disabled={leaving}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  data-testid="confirm-leave-organization"
                >
                  {leaving ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
                  {leaveOutcome?.kind === "temporary" ? "נסה שוב" : "התנתק/י מהארגון"}
                </AlertDialogAction>
              ) : null}
              <AlertDialogCancel disabled={leaving}>ביטול</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  if (pendingRequest) {
    return (
      <Card className="border-none shadow-sm bg-white" dir="rtl">
        <CardContent className="flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <div>
            <p className="font-semibold text-slate-800">בקשת ההצטרפות ממתינה לאישור</p>
            <p className="text-sm text-slate-500">
              {pendingRequest.institution || "הארגון"} · לאחר האישור אפשר יהיה לשייך מטופלים לארגון.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className="border-none shadow-sm bg-white"
      dir="rtl"
      data-testid="card-organization-connection"
    >
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg" id="organization-connection-title">
          <Building2 className="h-5 w-5 text-primary" />
          חיבור לבית ספר או קליניקה
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={submitJoinRequest}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          aria-labelledby="organization-connection-title"
        >
          <div className="flex-1 space-y-2">
            <Label htmlFor="organization-join-code">קוד חיבור שקיבלת מהארגון</Label>
            <Input
              id="organization-join-code"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              placeholder="לדוגמה: A1B2C3D4"
              maxLength={16}
              required
              disabled={loading}
              className="font-mono tracking-wider"
              aria-describedby="organization-join-code-help"
            />
          </div>
          <Button
            type="submit"
            disabled={loading || !joinCode.trim()}
            aria-label="שלח בקשת הצטרפות עם קוד הארגון"
          >
            {loading ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
            שלח בקשת הצטרפות
          </Button>
        </form>
        <p className="mt-2 text-xs text-slate-500" id="organization-join-code-help">
          הבקשה תופיע למנהל/ת הארגון לאישור. עד האישור המטופלים נשארים בעבודה הפרטית שלך.
        </p>
      </CardContent>
    </Card>
  );
}

function JoinRequestForm({
  joinCode,
  setJoinCode,
  loading,
  onSubmit,
  compact = false,
}: {
  joinCode: string;
  setJoinCode: React.Dispatch<React.SetStateAction<string>>;
  loading: boolean;
  onSubmit: (event: React.FormEvent) => void;
  compact?: boolean;
}) {
  return (
    <Card className="border-none shadow-sm bg-white" dir="rtl" data-testid="card-organization-connection">
      <CardHeader className={compact ? "pb-2" : "pb-3"}>
        <CardTitle className="flex items-center gap-2 text-lg" id={compact ? undefined : "organization-connection-title"}>
          <Building2 className="h-5 w-5 text-primary" />
          {compact ? "הצטרפות לארגון נוסף" : "חיבור לבית ספר או קליניקה"}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          aria-labelledby={compact ? undefined : "organization-connection-title"}
        >
          <div className="flex-1 space-y-2">
            <Label htmlFor={compact ? "organization-join-code-secondary" : "organization-join-code"}>
              קוד חיבור שקיבלת מהארגון
            </Label>
            <Input
              id={compact ? "organization-join-code-secondary" : "organization-join-code"}
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              placeholder="לדוגמה: A1B2C3D4"
              maxLength={16}
              required
              disabled={loading}
              className="font-mono tracking-wider"
            />
          </div>
          <Button type="submit" disabled={loading || !joinCode.trim()}>
            {loading ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}
            שלח בקשת הצטרפות
          </Button>
        </form>
        <p className="mt-2 text-xs text-slate-500">
          הבקשה תופיע למנהל/ת הארגון לאישור. עד האישור המטופלים נשארים בעבודה הפרטית שלך.
        </p>
      </CardContent>
    </Card>
  );
}