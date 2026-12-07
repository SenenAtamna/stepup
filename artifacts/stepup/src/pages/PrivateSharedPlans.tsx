import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, BookOpenCheck, Loader2, ShieldCheck, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { useTherapist } from "@/hooks/use-therapist";
import { PrivateSharedPlansPanel } from "@/components/PrivateSharedPlansPanel";
import { useSearchParams } from "react-router-dom";

type SharedPlanAccess = {
  id: string;
  child: { id: string; name: string };
  permission: "viewer" | "contributor";
  can_review: boolean;
  status: "pending" | "accepted";
  inviter: { full_name?: string; profession?: string } | null;
  schoolYears: string[];
  sharedPlan?: {
    id: string;
    planType: "shared_tahi" | "shared_tala";
    schoolYear: string;
    period: "beginning" | "mid" | "end";
  } | null;
};

export default function PrivateSharedPlans() {
  const { therapist } = useTherapist();
  const [searchParams] = useSearchParams();
  const [shares, setShares] = useState<SharedPlanAccess[]>([]);
  const [selected, setSelected] = useState<SharedPlanAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [handlingInvitationId, setHandlingInvitationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await invokeApi("private-plans/shared", {}, { method: "GET", cache: "no-store" });
    if (result.error) {
      setError(result.error.message || "לא ניתן לטעון תוכניות משותפות.");
      setLoading(false);
      return;
    }
    const rows: SharedPlanAccess[] = result.data?.shares ?? [];
    setShares(rows);
    const requestedAccessId = searchParams.get("accessId");
    setSelected((current) => {
      const requested = requestedAccessId
        ? rows.find((row) => row.id === requestedAccessId && row.status === "accepted")
        : null;
      return requested ?? (current ? rows.find((row) => row.id === current.id && row.status === "accepted") ?? null : null);
    });
    setLoading(false);
  }, [searchParams]);

  useEffect(() => { void load(); }, [load]);

  const accept = async (share: SharedPlanAccess) => {
    setHandlingInvitationId(share.id);
    const result = await invokeApi(`private-plans/invitations/${share.id}/accept`, {});
    if (result.error) {
      showError(result.error.message || "לא ניתן לאשר את השיתוף.");
    } else {
      showSuccess("השיתוף אושר. התוכניות זמינות לצפייה.");
      await load();
    }
    setHandlingInvitationId(null);
  };

  const decline = async (share: SharedPlanAccess) => {
    setHandlingInvitationId(share.id);
    const result = await invokeApi(`private-plans/invitations/${share.id}/decline`, {});
    if (result.error) {
      showError(result.error.message || "לא ניתן לדחות את ההזמנה.");
    } else {
      showSuccess("ההזמנה נדחתה.");
      await load();
    }
    setHandlingInvitationId(null);
  };

  if (selected) {
    const year = selected.schoolYears[0];
    return <div className="space-y-4">
      <Button type="button" variant="ghost" onClick={() => setSelected(null)}>
        <ArrowRight className="ml-2 h-4 w-4" />חזרה לתוכניות ששיתפו איתי
      </Button>
      {year
        ? <PrivateSharedPlansPanel
            key={`${selected.id}:${year}`}
            childId={selected.child.id}
            childName={selected.child.name}
            therapistProfession={therapist?.profession}
            initialSchoolYear={year}
            initialPlanId={selected.sharedPlan?.id}
          />
        : <Card><CardContent className="p-6 text-sm text-slate-600">
            השיתוף אושר, אך עדיין לא הוגדרה מסגרת לימודית לשנה כלשהי. בעל/ת התיק יוכל/תוכל להגדיר אותה.
          </CardContent></Card>}
    </div>;
  }

  const pending = shares.filter((share) => share.status === "pending");
  const accepted = shares.filter((share) => share.status === "accepted");

  return <main className="mx-auto max-w-4xl space-y-6" dir="rtl">
    <header>
      <h1 className="flex items-center gap-2 text-2xl font-bold"><BookOpenCheck className="h-6 w-6 text-primary" />תוכניות ששיתפו איתי</h1>
      <p className="mt-2 text-sm text-slate-500">כאן מופיעות תוכניות ותל״א ששיתפו איתך. ההרשאה עשויה לאפשר צפייה או תרומה ועריכה, והיא נפרדת מגישה לתיק הילד.</p>
    </header>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}<Button type="button" variant="link" onClick={() => void load()}>ניסיון חוזר</Button></div>}
    {loading && <p role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />טוען תוכניות…</p>}

    {!loading && pending.length > 0 && <section className="space-y-3">
      <h2 className="font-bold">הזמנות ממתינות</h2>
      {pending.map((share) => <Card key={share.id}><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
            <strong>{share.child.name}{share.sharedPlan ? ` · ${share.sharedPlan.planType === "shared_tahi" ? "תח״י" : "תל״א"} לשנת ${share.sharedPlan.schoolYear}` : ""}</strong>
          <p className="mt-1 flex items-center gap-1 text-sm text-slate-500">
            <UserRound className="h-4 w-4" />{share.inviter?.full_name || "משתמש/ת StepUp"} · {share.permission === "contributor" ? "תרומה ועריכה" : "צפייה וייצוא"}
            {share.can_review ? " · כולל בדיקה מקצועית" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void accept(share)} disabled={handlingInvitationId === share.id}>
            {handlingInvitationId === share.id ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="ml-2 h-4 w-4" />}
            אישור שיתוף
          </Button>
          <Button type="button" variant="outline" onClick={() => void decline(share)} disabled={handlingInvitationId === share.id}>
            {handlingInvitationId === share.id ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <X className="ml-2 h-4 w-4" />}
            דחיית הזמנה
          </Button>
        </div>
      </CardContent></Card>)}
    </section>}

    <section className="space-y-3">
      <h2 className="font-bold">שיתופים פעילים</h2>
      {accepted.length === 0
        ? <Card className="border-dashed"><CardContent className="py-12 text-center text-sm text-slate-500">אין כרגע תוכניות משותפות פעילות.</CardContent></Card>
        : accepted.map((share) => <Card key={share.id} className="hover:shadow-sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <strong>{share.child.name}</strong>
                <p className="mt-1 text-sm text-slate-500">
                  {share.inviter?.full_name || "שותף/ה"} · {share.permission === "contributor" ? "תרומה ועריכה" : "צפייה וייצוא"}
                  {share.can_review ? " · הרשאת בדיקה" : ""} · {share.schoolYears.join(" · ") || "טרם הוגדרו שנים"}
                </p>
              </div>
              <Button type="button" variant="outline" onClick={() => setSelected(share)} disabled={!share.schoolYears.length}>
                פתיחת תוכניות
              </Button>
            </CardContent>
          </Card>)}
    </section>
  </main>;
}
