import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  listPrivateEcologicalAccess,
  getPrivateEcologicalWorkspace,
  revokePrivateEcologicalAccess,
  updatePrivateEcologicalWorkspace,
  type PrivateEcologicalAccessEntry,
  type PrivateEcologicalMutationInput,
  type GetPrivateEcologicalWorkspacePeriod,
  type PrivateEcologicalWorkspace as ApiPrivateEcologicalWorkspace,
} from "@workspace/api-client-react";
import type {
  EcoContribution,
  EcoContributionContent,
  EcoInput,
  EcoPlan,
  EcoPlanContent,
  EcoWorkspace,
} from "@workspace/stepup-catalog/ecological-types";
import {
  ECO_QUESTIONNAIRES,
  KINDERGARTEN_ENVIRONMENTS,
} from "@workspace/stepup-catalog/ecological-questionnaires";
import { PrivateEcologicalPanel } from "@workspace/stepup-catalog/private-ecological-panel";
import { useAuth } from "@/components/AuthProvider";
import { InstantShareCodeManager } from "@/components/InstantShareCodeManager";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, Loader2, ShieldCheck, UserRound, X } from "lucide-react";
import { showError, showSuccess } from "@/utils/toast";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function privateEcologicalPeriod(value: string): GetPrivateEcologicalWorkspacePeriod {
  if (value === "beginning" || value === "mid" || value === "end") return value;
  throw new Error("יש לבחור תקופה תקינה.");
}

function planContent(value: Record<string, unknown>): EcoPlanContent {
  const sources = Array.isArray(value.sources)
    ? value.sources.flatMap((item) => {
      const source = record(item);
      return source && typeof source.id === "string"
        ? [{ ...source, organization_id: "" }]
        : [];
    })
    : [];
  return { ...value, sources } as unknown as EcoPlanContent;
}

function toWorkspace(response: ApiPrivateEcologicalWorkspace): EcoWorkspace {
  const profession = response.profession;
  const contributions: EcoContribution[] = response.contributions.map((item) => ({
    ...item,
    organization_id: "",
    content: item.content as EcoContributionContent,
  }));
  const plans: EcoPlan[] = response.plans.map((item) => ({
    ...item,
    content: planContent(item.content),
  }));
  return {
    manager: response.isOwner,
    canContribute: response.canContribute,
    profession,
    currentUserId: response.currentUserId,
    organizationId: "",
    child: { name: response.child.name, age: response.child.age },
    questionnaire: profession ? ECO_QUESTIONNAIRES[profession] ?? null : null,
    domains: response.domains,
    contributions,
    plans,
    overarchingGoals: [],
    environments: [...KINDERGARTEN_ENVIRONMENTS],
    configVersion: response.configVersion,
    team: [],
  };
}

function toPlanContent(value: unknown): EcoPlanContent {
  const content = record(value);
  if (!content) throw new Error("השרת לא החזיר טיוטה תקינה.");
  return planContent(content);
}

export default function PrivateEcologicalWorkspacePage() {
  const { childId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromChildProfile = searchParams.get("from") === "child";
  const [backBusy, setBackBusy] = useState(false);

  const transport = useMemo(() => ({
    load: async (schoolYear: string, period: string) => {
      const response = await getPrivateEcologicalWorkspace(childId, { schoolYear, period: privateEcologicalPeriod(period) });
      return toWorkspace(response);
    },
    mutate: async (schoolYear: string, period: string, input: EcoInput) => {
      if (input.action !== "contribution" && input.action !== "draft" && input.action !== "plan") {
        throw new Error("הפעולה אינה זמינה בתל״א האקולוגית הפרטית.");
      }
      const body: PrivateEcologicalMutationInput = input;
      const response = await updatePrivateEcologicalWorkspace(childId, body, { schoolYear, period: privateEcologicalPeriod(period) });
      if (input.action === "draft") {
        if (response.content === undefined) throw new Error("השרת לא החזיר טיוטה.");
        return {
          content: toPlanContent(response.content),
          expectedVersion: response.expectedVersion ?? 0,
        };
      }
      return { ok: true as const };
    },
  }), [childId]);

  const goBack = useCallback(() => {
    setBackBusy(true);
    navigate(fromChildProfile ? `/child/${encodeURIComponent(childId)}` : "/sharing");
  }, [childId, fromChildProfile, navigate]);

  if (!childId) return <main className="mx-auto max-w-5xl p-4" dir="rtl">
    <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
      חסר מזהה לתל״א האקולוגית.
    </p>
  </main>;

  return <main className="mx-auto max-w-5xl space-y-4 p-3 sm:p-5" dir="rtl" data-testid="private-ecological-workspace-page">
    <Button type="button" variant="ghost" onClick={goBack} disabled={backBusy} data-testid="button-back-private-eco">
      {backBusy ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <ArrowRight className="ml-2 h-4 w-4" />}
      {fromChildProfile ? "חזרה לתיק הילד/ה" : "חזרה לשיתופים"}
    </Button>
    <PrivateEcologicalPanel
      childId={childId}
      userId={user?.id}
      transport={transport}
      ownerTools={<>
        <InstantShareCodeManager
          scopeType="private_ecological_tala"
          resourceId={childId}
          childId={childId}
        />
        <PrivateEcologicalAccessManager childId={childId} />
      </>}
    />
  </main>;
}

function PrivateEcologicalAccessManager({ childId }: { childId: string }) {
  const [access, setAccess] = useState<PrivateEcologicalAccessEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listPrivateEcologicalAccess(childId);
      setAccess(result.access);
    } catch {
      setError("לא ניתן לטעון את רשימת המשתתפים.");
    } finally {
      setLoading(false);
    }
  }, [childId]);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("private-ecological-access-changed", refresh);
    return () => window.removeEventListener("private-ecological-access-changed", refresh);
  }, [load]);

  const remove = async (member: PrivateEcologicalAccessEntry) => {
    if (member.status !== "accepted" || busyId) return;
    if (!window.confirm(`להסיר את הגישה של ${member.fullName} לתל״א האקולוגית?`)) return;
    setBusyId(member.id);
    try {
      await revokePrivateEcologicalAccess(childId, member.id);
      showSuccess("הגישה הוסרה. לא ניתן עוד לצפות או לשמור תרומות.");
      await load();
    } catch {
      showError("לא ניתן להסיר את הגישה כרגע.");
    } finally {
      setBusyId(null);
    }
  };

  return <Card data-testid="private-eco-access-manager">
    <CardContent className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">גישה לתל״א האקולוגית</h3>
          <p className="mt-1 text-xs text-slate-600">ההרשאה מוגבלת לתצפיות ולגרסאות התוכנית, ולא פותחת את תיק הילד/ה.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading} aria-label="רענון רשימת המשתתפים">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "רענון"}
        </Button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading && <p role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />טוען משתתפים…</p>}
      {!loading && !error && access.length === 0 && <p className="text-sm text-slate-500">עדיין לא צורפו משתתפים.</p>}
      {!loading && access.map((member) => <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3" data-testid={`private-eco-access-${member.id}`}>
        <div className="flex min-w-0 items-center gap-2">
          <UserRound className="h-4 w-4 shrink-0 text-slate-500" />
          <div className="min-w-0">
            <strong className="block truncate text-sm">{member.fullName}</strong>
            <span className="text-xs text-slate-500">
              {member.profession || "מקצוע לא ידוע"} · {member.role === "contributor" ? "תצפית מקצועית" : "צפייה בלבד"}
              {member.status === "revoked" ? " · הגישה הוסרה" : ""}
            </span>
          </div>
        </div>
        {member.status === "accepted"
          ? <Button type="button" variant="outline" size="sm" disabled={busyId !== null} onClick={() => void remove(member)} data-testid={`button-revoke-private-eco-${member.id}`}>
              {busyId === member.id ? <Loader2 className="ml-1 h-4 w-4 animate-spin" /> : <X className="ml-1 h-4 w-4" />}
              הסרת גישה
            </Button>
          : <span className="flex items-center gap-1 text-xs text-slate-500"><ShieldCheck className="h-3.5 w-3.5" />הגישה אינה פעילה</span>}
      </div>)}
    </CardContent>
  </Card>;
}
