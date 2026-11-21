import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BadgeCheck,
  Building2,
  Check,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  CreditCard,
  FileText,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";
import { AdminCancellationRequests } from "@/components/admin/AdminCancellationRequests";

type PlanType = "personal" | "team" | "institutional";
type BillingCycle = "monthly" | "annual";
type LicenseStatus = "active" | "trial" | "expired" | "suspended";
type MemberRole = "org_admin" | "member";

interface Plan {
  id: string;
  name: string;
  plan_type: PlanType;
  price_incl_vat: number;
  billing_cycle: BillingCycle;
  max_seats: number | null;
  max_children: number | null;
  features: string[];
  is_active: boolean;
}

interface Member {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: MemberRole;
  status: "active" | "removed";
}

interface License {
  id: string;
  organization_id: string;
  organization_name: string;
  institution_identifier: string | null;
  plan_id: string;
  plan_name: string;
  seat_limit: number;
  used_seats: number;
  starts_at: string;
  expires_at: string | null;
  status: LicenseStatus;
  dpa_accepted_at: string | null;
  members: Member[];
}

interface ConsoleState {
  public_pricing_visible: boolean;
  plans: Plan[];
  licenses: License[];
  organizations: Array<{ id: string; name: string }>;
  users: Array<{ id: string; full_name: string | null; email: string | null }>;
}

const emptyState: ConsoleState = {
  public_pricing_visible: false,
  plans: [],
  licenses: [],
  organizations: [],
  users: [],
};

const typeLabels: Record<PlanType, string> = {
  personal: "אישי",
  team: "צוות",
  institutional: "מוסדי",
};

const statusLabels: Record<LicenseStatus, string> = {
  active: "פעילה",
  trial: "תקופת ניסיון",
  expired: "פגה",
  suspended: "מושהית",
};

const statusStyles: Record<LicenseStatus, string> = {
  active: "bg-teal-50 text-teal-800 border-teal-200",
  trial: "bg-amber-50 text-amber-800 border-amber-200",
  expired: "bg-stone-100 text-stone-600 border-stone-200",
  suspended: "bg-rose-50 text-rose-800 border-rose-200",
};

const currency = (amount: number) =>
  new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 }).format(amount);

const dateLabel = (value: string | null) =>
  value ? new Date(value).toLocaleDateString("he-IL") : "ללא תאריך סיום";

const toDateInput = (value: string | null) => (value ? value.slice(0, 10) : "");

const AdminPricingLicenses = () => {
  const [consoleData, setConsoleData] = useState<ConsoleState>(emptyState);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | LicenseStatus>("all");
  const [activeLicenseId, setActiveLicenseId] = useState<string | null>(null);
  const [planEditor, setPlanEditor] = useState<Plan | "new" | null>(null);
  const [licenseEditor, setLicenseEditor] = useState<License | "new" | null>(null);
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState<MemberRole>("member");

  const loadState = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { data, error } = await invokeApi(
        "admin/pricing-license-console",
        {},
        { method: "GET" },
      );
      if (error) throw error;
      const payload = data?.state || data;
      if (!payload || !Array.isArray(payload.plans) || !Array.isArray(payload.licenses)) {
        throw new Error("תשובת השרת אינה תקינה");
      }
      setConsoleData({
        ...emptyState,
        ...payload,
        organizations: Array.isArray(payload.organizations) ? payload.organizations : [],
        users: Array.isArray(payload.users) ? payload.users : [],
      });
    } catch (error: any) {
      setLoadError(error?.message || "לא ניתן לטעון את נתוני התמחור והרישיונות");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const applyMutation = async (action: string, payload: Record<string, unknown>, successMessage: string) => {
    setBusyAction(action);
    try {
      const { data, error } = await invokeApi("admin/pricing-license-console", { action, ...payload });
      if (error) throw error;
      const updated = data?.state || data;
      if (updated && Array.isArray(updated.plans) && Array.isArray(updated.licenses)) {
        setConsoleData({
          ...emptyState,
          ...updated,
          organizations: Array.isArray(updated.organizations) ? updated.organizations : consoleData.organizations,
          users: Array.isArray(updated.users) ? updated.users : consoleData.users,
        });
      } else {
        await loadState();
      }
      showSuccess(successMessage);
      return true;
    } catch (error: any) {
      showError(error?.message || "שמירת השינויים נכשלה");
      await loadState();
      return false;
    } finally {
      setBusyAction("");
    }
  };

  const activeLicense = consoleData.licenses.find((license) => license.id === activeLicenseId) || null;
  const filteredLicenses = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("he");
    return consoleData.licenses.filter((license) => {
      const matchesText =
        !normalizedQuery ||
        license.organization_name.toLocaleLowerCase("he").includes(normalizedQuery) ||
        license.plan_name.toLocaleLowerCase("he").includes(normalizedQuery);
      return matchesText && (statusFilter === "all" || license.status === statusFilter);
    });
  }, [consoleData.licenses, query, statusFilter]);
  const activePlans = consoleData.plans.filter((plan) => plan.is_active).length;
  const totalSeats = consoleData.licenses.reduce((sum, license) => sum + license.seat_limit, 0);
  const usedSeats = consoleData.licenses.reduce((sum, license) => sum + license.used_seats, 0);

  const savePlan = async (formData: FormData) => {
    const original = planEditor && planEditor !== "new" ? planEditor : null;
    const name = String(formData.get("name") || "").trim();
    const price = Number(formData.get("price_incl_vat"));
    const seatInput = String(formData.get("max_seats") || "");
    const childrenInput = String(formData.get("max_children") || "");
    if (!name || !Number.isFinite(price) || price < 0) {
      showError("יש להזין שם ותמחור תקינים");
      return;
    }
    const features = String(formData.get("features") || "")
      .split("\n")
      .map((feature) => feature.trim())
      .filter(Boolean);
    const saved = await applyMutation(
      "save_plan",
      {
        plan: {
          ...(original ? { id: original.id } : {}),
          name,
          plan_type: String(formData.get("plan_type")) as PlanType,
          price_incl_vat: price,
          billing_cycle: String(formData.get("billing_cycle")) as BillingCycle,
          max_seats: seatInput ? Number(seatInput) : null,
          max_children: childrenInput ? Number(childrenInput) : null,
          features,
          is_active: formData.get("is_active") === "on",
        },
      },
      original ? "המסלול עודכן" : "המסלול נוצר",
    );
    if (saved) setPlanEditor(null);
  };

  const saveLicense = async (formData: FormData) => {
    const original = licenseEditor && licenseEditor !== "new" ? licenseEditor : null;
    const organizationId = String(formData.get("organization_id") || "");
    const planId = String(formData.get("plan_id") || "");
    const seatLimit = Number(formData.get("seat_limit"));
    const startsAt = String(formData.get("starts_at") || "");
    const expiresAt = String(formData.get("expires_at") || "");
    if (!organizationId || !planId || !startsAt || !Number.isFinite(seatLimit) || seatLimit < 1) {
      showError("יש להשלים מוסד, מסלול, תאריך התחלה ומכסת רישיונות תקינה");
      return;
    }
    const saved = await applyMutation(
      "save_license",
      {
        license: {
          ...(original ? { id: original.id } : {}),
          organization_id: organizationId,
          institution_identifier: String(formData.get("institution_identifier") || "").trim() || null,
          plan_id: planId,
          seat_limit: seatLimit,
          starts_at: startsAt,
          expires_at: expiresAt || null,
          status: String(formData.get("status")) as LicenseStatus,
          dpa_accepted: formData.get("dpa_accepted") === "on",
        },
      },
      original ? "הרישיון עודכן" : "הרישיון נפתח",
    );
    if (saved) {
      setLicenseEditor(null);
      if (!original) setActiveLicenseId(null);
    }
  };

  const toggleVisibility = async () => {
    await applyMutation(
      "set_visibility",
      { visible: !consoleData.public_pricing_visible },
      consoleData.public_pricing_visible ? "המחירים הוסתרו" : "המחירים פורסמו",
    );
  };

  const addMember = async () => {
    if (!activeLicense || !memberUserId) return;
    const success = await applyMutation(
      "add_member",
      { license_id: activeLicense.id, user_id: memberUserId, role: memberRole },
      "המשתמש נוסף לרישיון",
    );
    if (success) setMemberUserId("");
  };

  const removeMember = async (userId: string, name: string) => {
    if (!activeLicense || !window.confirm(`להסיר את ${name} מהרישיון?`)) return;
    await applyMutation(
      "remove_member",
      { license_id: activeLicense.id, user_id: userId },
      "המשתמש הוסר מהרישיון",
    );
  };

  return (
    <div dir="rtl" className="mx-auto max-w-[1440px] space-y-7 pb-10 text-slate-800">
      <header className="flex flex-col gap-5 border-b border-[#d8e5e2] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-[#47776f]">
            <span className="h-px w-7 bg-[#7fa79e]" />
            קונסולת מערכת · מסחר והרשאות
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[#163e3a] sm:text-[2.15rem]">תמחור ורישיונות</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            קטלוג המסלולים והרישיונות המוסדיים של StepUp, במקום אחד ברור לתפעול.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setPlanEditor("new")} className="h-11 gap-2 border-[#b9d1ca] bg-white text-[#205c53] hover:bg-[#f1f7f4]">
            <Plus className="h-4 w-4" /> מסלול חדש
          </Button>
          <Button onClick={() => setLicenseEditor("new")} className="h-11 gap-2 bg-[#1f655a] text-white shadow-sm hover:bg-[#185249]">
            <Plus className="h-4 w-4" /> פתיחת רישיון
          </Button>
        </div>
      </header>

      {loadError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 text-rose-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div><p className="font-bold">לא ניתן לטעון את הקונסולה</p><p className="mt-1 text-sm">{loadError}</p></div>
          </div>
          <Button variant="outline" onClick={() => void loadState()} className="border-rose-300 bg-white">ניסיון חוזר</Button>
        </div>
      ) : null}

      <section aria-label="סיכום מצב" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryTile icon={ClipboardList} label="מסלולים פעילים" value={loading ? "—" : String(activePlans)} detail={`מתוך ${consoleData.plans.length} בקטלוג`} />
        <SummaryTile icon={Building2} label="רישיונות מוסדיים" value={loading ? "—" : String(consoleData.licenses.length)} detail={`${consoleData.licenses.filter((license) => license.status === "active").length} פעילים כרגע`} />
        <SummaryTile icon={Users} label="מקומות מאוישים" value={loading ? "—" : `${usedSeats} / ${totalSeats}`} detail="בכל הרישיונות" />
        <div className="rounded-2xl border border-[#d8e5e2] bg-[#eaf3ef] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#55766e]">מחירים באתר הציבורי</p>
              <p className="mt-1 text-base font-bold text-[#1e5148]">{consoleData.public_pricing_visible ? "מוצגים לציבור" : "מוסתרים"}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={consoleData.public_pricing_visible}
              aria-label="הצגה או הסתרה של המחירים באתר"
              onClick={() => void toggleVisibility()}
              disabled={!!busyAction || loading || !!loadError}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#397c70] focus-visible:ring-offset-2 disabled:opacity-50 ${consoleData.public_pricing_visible ? "bg-[#2c776a]" : "bg-[#a8bcb6]"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${consoleData.public_pricing_visible ? "right-1" : "right-6"}`} />
            </button>
          </div>
          <p className="mt-3 text-xs leading-5 text-[#59746e]">הגדרת נראות בלבד; אינה מפעילה חיוב.</p>
        </div>
      </section>

      <section className="space-y-4">
        <SectionHeading icon={CircleDollarSign} eyebrow="קטלוג" title="תוכניות ומסלולים" description="הגדרות המחיר והזכאות שמופיעות במערכת." />
        {loading ? <LoadingRows /> : consoleData.plans.length === 0 ? (
          <EmptyPanel title="עדיין אין מסלולים בקטלוג" detail="אפשר להוסיף מסלול ראשון ולהגדיר מחיר, מחזור חיוב וזכאות." action={<Button onClick={() => setPlanEditor("new")} className="gap-2 bg-[#1f655a]"><Plus className="h-4 w-4" /> הוספת מסלול</Button>} />
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {consoleData.plans.map((plan) => (
              <article key={plan.id} className={`group rounded-2xl border bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${plan.is_active ? "border-[#d7e4df]" : "border-dashed border-slate-300 bg-[#f7f8f7]"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="border-[#c5dad3] bg-[#f1f7f4] text-[#35695f]">{typeLabels[plan.plan_type]}</Badge>
                      {!plan.is_active ? <Badge variant="secondary" className="bg-slate-200 text-slate-600">לא פעיל</Badge> : null}
                    </div>
                    <h3 className="truncate text-lg font-bold text-[#193f3a]">{plan.name}</h3>
                  </div>
                  <button type="button" onClick={() => setPlanEditor(plan)} className="rounded-lg border border-transparent px-3 py-2 text-sm font-semibold text-[#317065] transition-colors hover:border-[#c9ddd7] hover:bg-[#f3f8f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#397c70]">עריכה</button>
                </div>
                <div className="mt-5 flex items-end gap-2 border-b border-[#edf1ef] pb-4">
                  <span className="text-3xl font-bold tracking-tight text-[#1d5148]">{currency(plan.price_incl_vat)}</span>
                  <span className="pb-1 text-sm text-slate-500">/{plan.billing_cycle === "annual" ? "שנה" : "חודש"} · כולל מע״מ</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <Quota label="מקומות לצוות" value={plan.max_seats == null ? "ללא הגבלה" : String(plan.max_seats)} />
                  <Quota label="ילדים" value={plan.max_children == null ? "ללא הגבלה" : String(plan.max_children)} />
                </div>
                {plan.features.length ? <ul className="mt-4 space-y-2 border-t border-[#edf1ef] pt-4">{plan.features.map((feature, index) => <li key={`${plan.id}-${index}`} className="flex items-start gap-2 text-sm text-slate-600"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#3f8174]" />{feature}</li>)}</ul> : <p className="mt-4 border-t border-[#edf1ef] pt-4 text-sm text-slate-400">לא הוגדרו יכולות למסלול.</p>}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading icon={Building2} eyebrow="ניהול מוסדות" title="רישיונות" description="רשומות רישוי, מכסות משתמשים ותוקף." />
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 sm:w-64">
              <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input aria-label="חיפוש רישיונות" placeholder="חיפוש מוסד או מסלול" value={query} onChange={(event) => setQuery(event.target.value)} className="h-10 border-[#d6e2de] bg-white pr-9" />
            </div>
            <div className="relative">
              <select aria-label="סינון לפי סטטוס" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "all" | LicenseStatus)} className="h-10 w-full appearance-none rounded-md border border-[#d6e2de] bg-white py-2 pr-3 pl-9 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-[#397c70] sm:w-40">
                <option value="all">כל הסטטוסים</option>
                <option value="active">פעילה</option><option value="trial">תקופת ניסיון</option><option value="expired">פגה</option><option value="suspended">מושהית</option>
              </select>
              <ChevronDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            </div>
          </div>
        </div>

        {loading ? <LoadingRows /> : filteredLicenses.length === 0 ? (
          <EmptyPanel title={query || statusFilter !== "all" ? "לא נמצאו רישיונות מתאימים" : "אין עדיין רישיונות מוסדיים"} detail={query || statusFilter !== "all" ? "אפשר לשנות את מונח החיפוש או את הסינון." : "פתיחת רישיון מתעדת זכאות ומכסה, ללא הפעלת תשלום."} action={!query && statusFilter === "all" ? <Button onClick={() => setLicenseEditor("new")} className="gap-2 bg-[#1f655a]"><Plus className="h-4 w-4" /> פתיחת רישיון</Button> : undefined} />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#d6e2de] bg-white">
            <div className="hidden grid-cols-[minmax(180px,1.4fr)_minmax(125px,1fr)_minmax(110px,.8fr)_minmax(120px,.9fr)_minmax(110px,.8fr)_auto] items-center gap-4 border-b border-[#e6eeeb] bg-[#f4f8f6] px-5 py-3 text-[11px] font-bold tracking-wide text-[#678078] lg:grid">
              <span>מוסד ומסלול</span><span>סטטוס</span><span>מקומות</span><span>תקופה</span><span>מסמכים</span><span />
            </div>
            <div className="divide-y divide-[#edf1ef]">
              {filteredLicenses.map((license) => (
                <div key={license.id} className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-[#fbfcfb] sm:px-5 lg:grid lg:grid-cols-[minmax(180px,1.4fr)_minmax(125px,1fr)_minmax(110px,.8fr)_minmax(120px,.9fr)_minmax(110px,.8fr)_auto] lg:items-center lg:gap-4">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#1e4842]">{license.organization_name}</p>
                    <p className="mt-1 truncate text-xs text-slate-500">{license.plan_name}</p>
                  </div>
                  <div className="flex items-center justify-between gap-3 lg:block"><span className="text-xs text-slate-400 lg:hidden">סטטוס</span><Badge variant="outline" className={statusStyles[license.status]}>{statusLabels[license.status]}</Badge></div>
                  <div className="flex items-center justify-between gap-3 lg:block"><span className="text-xs text-slate-400 lg:hidden">מקומות</span><div className="min-w-24"><p className="text-sm font-semibold text-slate-700">{license.used_seats} <span className="text-slate-400">/ {license.seat_limit}</span></p><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#e8efec]"><div className="h-full rounded-full bg-[#5c9a8c] transition-all" style={{ width: `${Math.min(100, license.seat_limit ? (license.used_seats / license.seat_limit) * 100 : 0)}%` }} /></div></div></div>
                  <div className="flex items-center justify-between gap-3 lg:block"><span className="text-xs text-slate-400 lg:hidden">תקופה</span><p className="text-sm text-slate-600">{dateLabel(license.starts_at)}<span className="text-slate-400"> — </span>{dateLabel(license.expires_at)}</p></div>
                  <div className="flex items-center justify-between gap-3 lg:block"><span className="text-xs text-slate-400 lg:hidden">הסכם עיבוד מידע</span><p className={`flex items-center gap-1.5 text-sm ${license.dpa_accepted_at ? "text-[#397568]" : "text-slate-400"}`}>{license.dpa_accepted_at ? <><BadgeCheck className="h-4 w-4" /> התקבל</> : <><FileText className="h-4 w-4" /> לא סומן</>}</p></div>
                  <Button variant="outline" onClick={() => setActiveLicenseId(license.id)} className="h-10 border-[#cbdcd6] text-[#28685d] hover:bg-[#f0f7f4] lg:h-9">ניהול רישיון</Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {activeLicense ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#173632]/35 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveLicenseId(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="license-detail-title" className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-[24px] bg-[#fbfcfb] shadow-2xl sm:rounded-[24px]">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#e2ebe7] bg-[#fbfcfb]/95 px-5 py-5 backdrop-blur sm:px-7">
                <div className="min-w-0"><p className="text-xs font-bold tracking-wide text-[#588077]">רישיון מוסדי</p><h2 id="license-detail-title" className="mt-1 truncate text-xl font-bold text-[#1b4640]">{activeLicense.organization_name}</h2><p className="mt-1 text-sm text-slate-500">{activeLicense.plan_name}{activeLicense.institution_identifier ? ` · ${activeLicense.institution_identifier}` : ""}</p></div>
              <button type="button" aria-label="סגירה" onClick={() => setActiveLicenseId(null)} className="rounded-lg p-2 text-slate-500 hover:bg-[#edf3f0]"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-6 px-5 py-5 sm:px-7">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#edf5f1] p-4"><p className="text-xs text-[#617d75]">שימוש ברישיונות</p><p className="mt-1 text-xl font-bold text-[#1c5148]">{activeLicense.used_seats} <span className="text-sm font-medium text-[#739088]">/ {activeLicense.seat_limit}</span></p></div>
                <div className="rounded-xl bg-[#edf5f1] p-4"><p className="text-xs text-[#617d75]">תוקף</p><p className="mt-1 text-sm font-semibold text-[#1c5148]">{dateLabel(activeLicense.expires_at)}</p></div>
              </div>
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#dce8e3] bg-white p-4 sm:flex-row sm:items-center">
                <div><p className="font-semibold text-[#244c44]">פרטי הרישיון</p><p className="mt-1 text-xs leading-5 text-slate-500">עריכת המסלול, תקופת הרישוי, המכסה וסטטוס הסכם עיבוד המידע.</p></div>
                <Button variant="outline" onClick={() => setLicenseEditor(activeLicense)} className="border-[#cbdcd6] text-[#28685d]">עריכת רישיון</Button>
              </div>
              <div>
                <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="font-bold text-[#244c44]">חברים מורשים</h3><p className="mt-1 text-xs text-slate-500">אפשר להוסיף משתמשים קיימים ולהסיר גישה לרישיון.</p></div><Badge variant="outline" className="border-[#d7e5df] bg-white">{activeLicense.members.filter((member) => member.status === "active").length} פעילים</Badge></div>
                <div className="overflow-hidden rounded-xl border border-[#dce8e3] bg-white">
                  {activeLicense.members.filter((member) => member.status === "active").length === 0 ? <p className="px-4 py-6 text-center text-sm text-slate-500">עדיין לא שויכו משתמשים לרישיון.</p> : activeLicense.members.filter((member) => member.status === "active").map((member) => {
                    const memberName = member.full_name || member.email || "משתמש ללא פרטים";
                    return <div key={member.user_id} className="flex items-center justify-between gap-3 border-b border-[#edf1ef] px-4 py-3 last:border-0"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-700">{memberName}</p><p className="mt-0.5 truncate text-xs text-slate-500">{member.email || "כתובת דוא״ל לא זמינה"} · {member.role === "org_admin" ? "אחראי/ת רישיון" : "חבר/ה"}</p></div><Button variant="ghost" size="sm" disabled={!!busyAction} onClick={() => void removeMember(member.user_id, memberName)} className="shrink-0 text-rose-700 hover:bg-rose-50 hover:text-rose-800">הסרה</Button></div>;
                  })}
                </div>
              </div>
              <div className="rounded-2xl border border-[#eadbb7] bg-[#faf5e9] p-4">
                <div className="flex items-start gap-3"><CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[#9b793b]" /><p className="text-xs leading-5 text-[#725f39]"><strong>לתשומת לב:</strong> הרישיון מתעד מכסת שימוש בלבד ואינו יוזם חיוב או מעניק גישה למרחב הארגוני/למידע קליני. הרשאות הארגון מנוהלות בנפרד.</p></div>
              </div>
              <div className="rounded-xl border border-[#dce8e3] bg-white p-4">
                <div className="mb-3"><p className="font-semibold text-[#244c44]">הוספת משתמש</p><p className="mt-1 text-xs text-slate-500">יש לבחור חשבון קיים שאינו כבר משויך.</p></div>
                <div className="grid gap-2 sm:grid-cols-[1fr_160px_auto]">
                  <select aria-label="בחירת משתמש" value={memberUserId} onChange={(event) => setMemberUserId(event.target.value)} className="h-10 min-w-0 rounded-md border border-[#d6e2de] bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-[#397c70]">
                    <option value="">בחירת משתמש</option>
                    {consoleData.users.filter((user) => !activeLicense.members.some((member) => member.user_id === user.id && member.status === "active")).map((user) => <option key={user.id} value={user.id}>{user.full_name || user.email || user.id}</option>)}
                  </select>
                  <select aria-label="תפקיד ברישיון" value={memberRole} onChange={(event) => setMemberRole(event.target.value as MemberRole)} className="h-10 rounded-md border border-[#d6e2de] bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-[#397c70]"><option value="member">חבר/ה</option><option value="org_admin">אחראי/ת רישיון</option></select>
                  <Button disabled={!memberUserId || !!busyAction} onClick={() => void addMember()} className="h-10 gap-2 bg-[#1f655a]"><Plus className="h-4 w-4" /> הוספה</Button>
                </div>
                {activeLicense.used_seats >= activeLicense.seat_limit ? <p className="mt-2 text-xs text-amber-800">כל המקומות ברישיון בשימוש. השרת יחסום הוספה מעבר למכסה.</p> : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      <AdminCancellationRequests />

      {planEditor ? <PlanModal plan={planEditor === "new" ? null : planEditor} busy={busyAction === "save_plan"} onClose={() => setPlanEditor(null)} onSubmit={savePlan} /> : null}
      {licenseEditor ? <LicenseModal license={licenseEditor === "new" ? null : licenseEditor} plans={consoleData.plans} organizations={consoleData.organizations} busy={busyAction === "save_license"} onClose={() => setLicenseEditor(null)} onSubmit={saveLicense} /> : null}
    </div>
  );
};

function SummaryTile({ icon: Icon, label, value, detail }: { icon: typeof Users; label: string; value: string; detail: string }) {
  return <div className="rounded-2xl border border-[#d8e5e2] bg-white p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tracking-tight text-[#1d4d45]">{value}</p></div><span className="rounded-xl bg-[#edf5f1] p-2.5 text-[#4c8277]"><Icon className="h-4 w-4" /></span></div><p className="mt-3 text-xs text-slate-400">{detail}</p></div>;
}

function SectionHeading({ icon: Icon, eyebrow, title, description }: { icon: typeof Users; eyebrow: string; title: string; description: string }) {
  return <div className="flex items-start gap-3"><span className="mt-1 rounded-xl bg-[#e7f1ed] p-2.5 text-[#39766b]"><Icon className="h-[18px] w-[18px]" /></span><div><p className="text-[10px] font-bold tracking-[0.13em] text-[#64877e]">{eyebrow}</p><h2 className="mt-1 text-xl font-bold text-[#1c4841]">{title}</h2><p className="mt-1 text-sm text-slate-500">{description}</p></div></div>;
}

function Quota({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-slate-400">{label}</p><p className="mt-1 font-semibold text-slate-700">{value}</p></div>;
}

function LoadingRows() {
  return <div aria-label="טוען" className="grid gap-3 lg:grid-cols-2"><div className="h-36 animate-pulse rounded-2xl border border-[#e1ebe7] bg-[#f1f6f3]" /><div className="h-36 animate-pulse rounded-2xl border border-[#e1ebe7] bg-[#f1f6f3]" /></div>;
}

function EmptyPanel({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-[#c9dbd5] bg-[#f5f9f7] px-5 py-10 text-center"><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#58877d] shadow-sm"><ShieldCheck className="h-5 w-5" /></span><h3 className="mt-3 font-bold text-[#244d45]">{title}</h3><p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">{detail}</p>{action ? <div className="mt-4">{action}</div> : null}</div>;
}

function ModalShell({ title, description, children, onClose }: { title: string; description: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#173632]/40 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="editor-title" className="max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-[24px] bg-[#fbfcfb] shadow-2xl sm:rounded-[24px]"><div className="flex items-start justify-between border-b border-[#e2ebe7] px-5 py-5 sm:px-7"><div><h2 id="editor-title" className="text-xl font-bold text-[#1b4640]">{title}</h2><p className="mt-1 text-sm leading-5 text-slate-500">{description}</p></div><button type="button" aria-label="סגירה" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-[#edf3f0]"><X className="h-5 w-5" /></button></div>{children}</section></div>;
}

function PlanModal({ plan, busy, onClose, onSubmit }: { plan: Plan | null; busy: boolean; onClose: () => void; onSubmit: (formData: FormData) => Promise<void> }) {
  return <ModalShell title={plan ? "עריכת מסלול" : "מסלול חדש"} description="הגדרות הקטלוג נשמרות בשרת ואינן מפעילות חיוב." onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); void onSubmit(new FormData(event.currentTarget)); }} className="space-y-4 px-5 py-5 sm:px-7">
    <div className="space-y-1.5"><Label htmlFor="plan-name">שם המסלול</Label><Input id="plan-name" name="name" defaultValue={plan?.name || ""} required autoFocus placeholder="לדוגמה: צוות טיפולי" /></div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="space-y-1.5"><Label htmlFor="plan-type">סוג המסלול</Label><select id="plan-type" name="plan_type" defaultValue={plan?.plan_type || "institutional"} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"><option value="personal">אישי</option><option value="team">צוות</option><option value="institutional">מוסדי</option></select></div>
      <div className="space-y-1.5"><Label htmlFor="plan-cycle">מחזור חיוב</Label><select id="plan-cycle" name="billing_cycle" defaultValue={plan?.billing_cycle || "annual"} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"><option value="monthly">חודשי</option><option value="annual">שנתי</option></select></div>
      <div className="space-y-1.5"><Label htmlFor="plan-price">מחיר כולל מע״מ (₪)</Label><Input id="plan-price" name="price_incl_vat" type="number" min="0" step="1" defaultValue={plan?.price_incl_vat ?? 0} required /></div>
      <div className="space-y-1.5"><Label htmlFor="plan-seats">מקומות לצוות</Label><Input id="plan-seats" name="max_seats" type="number" min="1" placeholder="ללא הגבלה" defaultValue={plan?.max_seats ?? ""} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="plan-children">מכסת ילדים</Label><Input id="plan-children" name="max_children" type="number" min="1" placeholder="ללא הגבלה" defaultValue={plan?.max_children ?? ""} /></div>
    </div>
    <div className="space-y-1.5"><Label htmlFor="plan-features">יכולות כלולות</Label><Textarea id="plan-features" name="features" rows={4} defaultValue={plan?.features.join("\n") || ""} placeholder={"שורה אחת לכל יכולת"} /><p className="text-xs text-slate-400">הזינו כל יכולת בשורה נפרדת.</p></div>
    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#e0eae6] bg-white px-3 py-3 text-sm text-slate-700"><input name="is_active" type="checkbox" defaultChecked={plan?.is_active ?? true} className="h-4 w-4 accent-[#287064]" />המסלול פעיל וניתן לבחירה</label>
    <div className="flex flex-col-reverse gap-2 border-t border-[#e7eeeb] pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={onClose}>ביטול</Button><Button type="submit" disabled={busy} className="gap-2 bg-[#1f655a]">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{plan ? "שמירת מסלול" : "יצירת מסלול"}</Button></div>
  </form></ModalShell>;
}

function LicenseModal({ license, plans, organizations, busy, onClose, onSubmit }: { license: License | null; plans: Plan[]; organizations: ConsoleState["organizations"]; busy: boolean; onClose: () => void; onSubmit: (formData: FormData) => Promise<void> }) {
  const selectablePlans = plans.filter((plan) => plan.is_active || plan.id === license?.plan_id);
  return <ModalShell title={license ? "עריכת רישיון" : "פתיחת רישיון מוסדי"} description="הרישיון מתעד זכאות ומכסה בלבד ואינו יוזם תשלום." onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); void onSubmit(new FormData(event.currentTarget)); }} className="space-y-4 px-5 py-5 sm:px-7">
    <div className="space-y-1.5"><Label htmlFor="license-org">מוסד</Label><select id="license-org" name="organization_id" defaultValue={license?.organization_id || ""} required disabled={!!license} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm disabled:bg-slate-100"><option value="" disabled>בחירת מוסד</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select>{license ? <p className="text-xs text-slate-400">שיוך המוסד אינו ניתן לשינוי לאחר יצירת הרישיון.</p> : null}</div>
    <div className="space-y-1.5"><Label htmlFor="license-identifier">ח.פ. / סמל מוסד (אופציונלי)</Label><Input id="license-identifier" name="institution_identifier" maxLength={120} defaultValue={license?.institution_identifier || ""} placeholder="מספר מזהה מוסדי" /></div>
    <div className="space-y-1.5"><Label htmlFor="license-plan">מסלול</Label><select id="license-plan" name="plan_id" defaultValue={license?.plan_id || ""} required className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"><option value="" disabled>בחירת מסלול</option>{selectablePlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}{!plan.is_active ? " · לא פעיל" : ""}</option>)}</select></div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="space-y-1.5"><Label htmlFor="license-seats">מכסת משתמשים</Label><Input id="license-seats" name="seat_limit" type="number" min="1" required defaultValue={license?.seat_limit ?? 1} /></div>
      <div className="space-y-1.5"><Label htmlFor="license-status">סטטוס</Label><select id="license-status" name="status" defaultValue={license?.status || "active"} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"><option value="active">פעילה</option><option value="trial">תקופת ניסיון</option><option value="expired">פגה</option><option value="suspended">מושהית</option></select></div>
      <div className="space-y-1.5"><Label htmlFor="license-start">תאריך התחלה</Label><Input id="license-start" name="starts_at" type="date" required defaultValue={toDateInput(license?.starts_at || new Date().toISOString())} /></div>
      <div className="space-y-1.5"><Label htmlFor="license-expires">תאריך סיום</Label><Input id="license-expires" name="expires_at" type="date" defaultValue={toDateInput(license?.expires_at || null)} /><p className="text-xs text-slate-400">השאירו ריק לרישיון ללא תאריך סיום.</p></div>
    </div>
    <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#e0eae6] bg-white px-3 py-3 text-sm text-slate-700"><input name="dpa_accepted" type="checkbox" defaultChecked={!!license?.dpa_accepted_at} className="mt-0.5 h-4 w-4 accent-[#287064]" /><span>התקבל אישור להסכם עיבוד מידע (DPA)</span></label>
    <div className="flex flex-col-reverse gap-2 border-t border-[#e7eeeb] pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={onClose}>ביטול</Button><Button type="submit" disabled={busy} className="gap-2 bg-[#1f655a]">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{license ? "שמירת שינויים" : "פתיחת רישיון"}</Button></div>
  </form></ModalShell>;
}

export default AdminPricingLicenses;
