import React, { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Copy, Loader2, UserCheck, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import type { Therapist } from "@/lib/models";

type JoinRequest = {
  id: string;
  full_name: string;
  email: string;
  profession?: string;
  created_at: string;
};

type OrganizationOption = {
  id: string;
  name: string;
  type?: string;
  organization_role?: string;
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
}: {
  therapist: Therapist | null;
  onStatusChange?: (status: OrganizationConnectionStatus) => void;
}) {
  const queryClient = useQueryClient();
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [organization, setOrganization] = useState<{
    id: string;
    name: string;
    join_code?: string;
  } | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [pendingRequest, setPendingRequest] = useState<{ institution?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [contextLoading, setContextLoading] = useState(false);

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

  const selectOrganization = async (organizationId: string) => {
    setLoading(true);
    try {
      const result = await invokeApi("organization-context", {
        action: "select",
        organization_id: organizationId,
      });
      if (result.error || result.data?.error) {
        showError(result.data?.error || result.error?.message || "לא ניתן לבחור את הארגון");
        return false;
      }
      setOrganization(result.data.organization);
      await queryClient.invalidateQueries({ queryKey: ["therapist", therapist?.id] });
      return true;
    } finally {
      setLoading(false);
    }
  };

  const enterOrganization = async (item: OrganizationOption) => {
    if (item.id !== organization?.id) {
      const selected = await selectOrganization(item.id);
      if (!selected) return;
    }
    window.location.href = "/stepup-school-clinic/";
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

  if (therapist.organizationRole === "manager") {
    return (
      <Card className="border-none shadow-sm bg-white" dir="rtl">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Building2 className="h-5 w-5 text-primary" />
            ניהול צוות הארגון
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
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
          <div className="border-t border-slate-100 pt-4">
            <form onSubmit={submitJoinRequest} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-2">
                <Label htmlFor="organization-join-code">קוד חיבור לארגון נוסף</Label>
                <Input
                  id="organization-join-code"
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
                הוסף ארגון
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (organization || therapist.organizationId) {
    return (
      <Card className="border-none shadow-sm bg-white" dir="rtl">
        <CardContent className="space-y-4 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Check className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-slate-800">תיק הארגונים שלך</p>
              <p className="text-sm text-slate-500">אפשר לבחור ארגון פעיל ולצרף ארגון נוסף.</p>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {organizations.map((item) => {
              const isActive = item.id === organization?.id;
              return (
                <div key={item.id} className="flex min-w-0 gap-2">
                  <Button
                    type="button"
                    variant={isActive ? "default" : "outline"}
                    className="min-w-0 flex-1 justify-start truncate"
                    disabled={isActive || loading}
                    onClick={async () => {
                      const selected = await selectOrganization(item.id);
                      if (selected) {
                        showSuccess(`הארגון הפעיל הוחלף ל${item.name}`);
                        onStatusChange?.("connected");
                      }
                    }}
                  >
                    <Building2 className="ml-2 h-4 w-4 shrink-0" />
                    <span className="truncate">{item.name}</span>
                    {isActive ? <span className="mr-auto text-xs opacity-80">פעיל</span> : null}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="shrink-0"
                    disabled={loading}
                    onClick={() => void enterOrganization(item)}
                  >
                    כניסה
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="border-t border-slate-100 pt-4">
            <form onSubmit={submitJoinRequest} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-2">
                <Label htmlFor="organization-join-code">קוד חיבור לארגון נוסף</Label>
                <Input
                  id="organization-join-code"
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
                הוסף ארגון
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>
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