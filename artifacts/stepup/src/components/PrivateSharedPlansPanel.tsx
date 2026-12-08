import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpenCheck, Check, Download, FileText, Loader2, Plus, RefreshCw, Send, Shield, Trash2, Undo2, UserRound, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { invokeApi, downloadApiBlob } from "@/lib/apiClient";
import { buildExportFilename } from "@/lib/export-filename";
import { deliverDocxDocument } from "@/lib/docx-delivery";
import { formatAppDate } from "@/lib/utils";
import { showError, showSuccess } from "@/utils/toast";
import { InstantShareCodeManager } from "@/components/InstantShareCodeManager";
import {
  isNestedSection,
  isRepeatSection,
  organizationPlanSchemas,
  type OrganizationPlanDocumentType,
  type PlanDocumentContent,
  type PlanFieldSchema,
  type PlanNestedRow,
} from "@workspace/stepup-catalog/plan-documents";
import {
  EDUCATIONAL_SETTINGS,
  getEducationalSetting,
  type EducationalSettingType,
} from "@workspace/stepup-catalog/educational-settings";

type PlanType = "shared_tahi" | "shared_tala";
type Period = "beginning" | "mid" | "end";
type SettingRow = { school_year: string; setting_type: EducationalSettingType; updated_at: string };
type PlanReview = {
  id: string;
  decision: "approve" | "return";
  reviewer_id: string;
  reviewer_name: string;
  reviewer_profession: string;
  note: string | null;
  reviewed_at: string;
};
type PlanRow = {
  id: string;
  school_year: string;
  setting_type: EducationalSettingType;
  period: Period;
  plan_type: PlanType;
  status: "draft" | "submitted" | "returned" | "approved" | "locked" | "archived";
  content: PlanDocumentContent;
  version: number;
  reviewed_at?: string | null;
  review_note?: string | null;
  reviewStatus?: "approved" | "returned" | null;
  reviewer?: { full_name?: string | null; profession?: string | null } | null;
  reviewHistory?: PlanReview[];
  canReview?: boolean;
  canEdit: boolean;
  canManage: boolean;
  contributors: Array<{ contributor_id: string; profile: { full_name?: string; profession?: string } | null }>;
};
type AccessRow = {
  id: string;
  permission: "viewer" | "contributor";
  can_review: boolean;
  status: "pending" | "accepted" | "declined" | "revoked";
  plan_id?: string | null;
  grant_source?: "invitation" | "instant_code";
  accepted_at?: string | null;
  collaborator: { full_name?: string; profession?: string } | null;
  plan?: { plan_type: PlanType; school_year: string; period: Period } | null;
};
type TeamMember = { id: string; profile: { full_name?: string; profession?: string } | null };
type PlanContentRow = NonNullable<PlanDocumentContent["repeatSections"]>[string][number];

const PLAN_SCHEMA: Record<PlanType, OrganizationPlanDocumentType> = {
  shared_tahi: "tachi_inclusion_plan",
  shared_tala: "shared_ecological_tala",
};
const TAHI_DOMAINS = [
  "לימודי",
  "שפתי / תקשורתי",
  "רגשי / התנהגותי",
  "חברתי",
  "מוטורי / חושי",
  "כישורי חיים והתארגנות",
];
const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "beginning", label: "תחילת שנה" },
  { value: "mid", label: "אמצע שנה" },
  { value: "end", label: "סוף שנה" },
];
const DEFAULT_SETTING = "unspecified";

function ReviewHistory({ planId, history = [] }: { planId: string; history?: PlanReview[] }) {
  if (history.length === 0) return null;
  return <details className="mt-2 rounded-lg border bg-white p-2 text-xs" data-testid={`private-plan-review-history-${planId}`}>
    <summary className="cursor-pointer font-semibold">היסטוריית בדיקות ({history.length})</summary>
    <ol className="mt-2 space-y-2">
      {history.map((review) => <li key={review.id} className="border-t pt-2 first:border-0 first:pt-0">
        <strong>{review.decision === "approve" ? "אושרה" : "הוחזרה לתיקון"}</strong>
        <p className="mt-1 text-slate-600">
          {review.reviewer_name} · {review.reviewer_profession} ·{" "}
          <time dateTime={review.reviewed_at}>{new Date(review.reviewed_at).toLocaleString("he-IL")}</time>
        </p>
        {review.note && <p className="mt-1 text-slate-700">הערה: {review.note}</p>}
      </li>)}
    </ol>
  </details>;
}

function defaultSchoolYear() {
  const now = new Date();
  const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

function isTeacher(profession: string | null | undefined) {
  return /גננת|מחנכ|kindergarten_teacher|class_teacher/i.test(profession ?? "");
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function emptyRow(fields: readonly PlanFieldSchema[] = []): PlanNestedRow {
  return {
    id: crypto.randomUUID(),
    values: Object.fromEntries(fields.map((field) => [field.id, field.type === "multi_select" ? [] : ""])),
  };
}

function initialContent(planType: PlanType): PlanDocumentContent {
  if (planType !== "shared_tahi") return { values: {} };
  const repeatSections: NonNullable<PlanDocumentContent["repeatSections"]> = {
    functional_profile: TAHI_DOMAINS.map((domain) => ({
      id: crypto.randomUUID(),
      values: { functional_domain: domain },
    })),
  };
  return { values: {}, repeatSections };
}

function updateRepeat(
  content: PlanDocumentContent,
  sectionId: string,
  rowId: string,
  update: (row: PlanContentRow) => PlanContentRow,
): PlanDocumentContent {
  const rows = content.repeatSections?.[sectionId] ?? [];
  return {
    ...content,
    repeatSections: {
      ...(content.repeatSections ?? {}),
      [sectionId]: rows.map((row) => row.id === rowId ? update(row) : row),
    },
  };
}

function PlanField({
  field,
  value,
  disabled,
  teamMembers,
  onChange,
}: {
  field: PlanFieldSchema;
  value: string | number | string[] | undefined;
  disabled: boolean;
  teamMembers: TeamMember[];
  onChange: (value: string | number | string[]) => void;
}) {
  const normalized = value ?? (field.type === "multi_select" ? [] : "");
  let control: React.ReactNode;
  if (field.type === "single_select") {
    control = <Select value={String(normalized)} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="min-h-11 flex-row-reverse text-right"><SelectValue placeholder="בחירה" /></SelectTrigger>
      <SelectContent dir="rtl">{(field.options ?? []).map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
    </Select>;
  } else if (field.type === "team_member_select") {
    control = <Select value={String(normalized)} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className="min-h-11 flex-row-reverse text-right"><SelectValue placeholder="בחירת איש/אשת צוות" /></SelectTrigger>
      <SelectContent dir="rtl">
        {teamMembers.map((member) => <SelectItem key={member.id} value={member.id}>
          {member.profile?.full_name || member.profile?.profession || "איש/אשת צוות"}
        </SelectItem>)}
      </SelectContent>
    </Select>;
  } else if (field.type === "multi_select") {
    const selected = Array.isArray(normalized) ? normalized : [];
    control = <div className="grid gap-2 sm:grid-cols-2">
      {(field.options ?? []).map((option) => <label key={option} className={`flex min-h-11 items-start gap-2 rounded-lg border p-3 text-sm ${disabled ? "opacity-70" : "cursor-pointer"}`}>
        <input type="checkbox" checked={selected.includes(option)} disabled={disabled}
          onChange={(event) => onChange(event.target.checked ? [...selected, option] : selected.filter((item) => item !== option))} />
        <span>{option}</span>
      </label>)}
    </div>;
  } else if (field.type === "long_text") {
    control = <Textarea rows={3} value={String(normalized)} disabled={disabled} placeholder={field.placeholder}
      onChange={(event) => onChange(event.target.value)} />;
  } else {
    control = <Input type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      value={String(normalized)} disabled={disabled} placeholder={field.placeholder}
      onChange={(event) => onChange(field.type === "number" && event.target.value ? Number(event.target.value) : event.target.value)} />;
  }
  return <div className="space-y-2">
    <Label className="leading-5">{field.label}{field.required ? " *" : ""}</Label>
    {control}
  </div>;
}

function DocumentEditor({
  planType,
  value,
  disabled,
  teamMembers,
  onChange,
}: {
  planType: PlanType;
  value: PlanDocumentContent;
  disabled: boolean;
  teamMembers: TeamMember[];
  onChange: (content: PlanDocumentContent) => void;
}) {
  const schema = organizationPlanSchemas[PLAN_SCHEMA[planType]];
  return <div className="space-y-4">
    {schema.sections.filter((section) => !isNestedSection(section)).map((section) => {
      if (!isRepeatSection(section)) {
        return <section key={section.section_id} className="space-y-4 rounded-xl border bg-white p-4">
          <h4 className="font-bold">{section.section_title}</h4>
          {section.fields.filter((field) => !field.legacy || Boolean(value.values[field.id])).map((field) => (
            <PlanField key={field.id} field={field} value={value.values[field.id]} disabled={disabled} teamMembers={teamMembers}
              onChange={(next) => onChange({ ...value, values: { ...value.values, [field.id]: next } })} />
          ))}
        </section>;
      }
      const rows = value.repeatSections?.[section.section_id] ?? [];
      const nested = schema.sections.find((item) => item.nested_under === section.section_id);
      const fixedDomains = section.section_id === "functional_profile";
      const addRow = () => onChange({
        ...value,
        repeatSections: {
          ...(value.repeatSections ?? {}),
          [section.section_id]: [
            ...rows,
            {
              ...emptyRow(section.fields),
              ...(nested ? {
                objectives: Array.from({ length: nested.repeat_count ?? 3 }, () => emptyRow(nested.fields)),
              } : {}),
            },
          ],
        },
      });
      const removeRow = (rowId: string) => onChange({
        ...value,
        repeatSections: {
          ...(value.repeatSections ?? {}),
          [section.section_id]: rows.filter((row) => row.id !== rowId),
        },
      });
      return <section key={section.section_id} className="space-y-4 rounded-xl border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold">{section.section_title}</h4>
          {!disabled && !fixedDomains && <Button type="button" variant="outline" size="sm" onClick={addRow} disabled={rows.length >= 20}>
            <Plus className="ml-1 h-4 w-4" />הוספת מטרה
          </Button>}
        </div>
        {fixedDomains && <p className="text-xs text-slate-500">בתח״י נדרש כל אחד מששת התחומים בדיוק פעם אחת.</p>}
        {!rows.length && <p className="text-sm text-slate-500">עדיין לא נוספו פריטים.</p>}
        {rows.map((row, index) => <div key={row.id} className="space-y-3 rounded-lg bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm">{String(row.values.functional_domain || `מטרה ${index + 1}`)}</strong>
            {!disabled && !fixedDomains && <Button type="button" variant="ghost" size="sm" onClick={() => removeRow(row.id)}>
              <Trash2 className="ml-1 h-4 w-4" />הסרה
            </Button>}
          </div>
          {section.fields.map((field) => <PlanField key={field.id} field={field} value={row.values[field.id]} disabled={disabled} teamMembers={teamMembers}
            onChange={(next) => onChange(updateRepeat(value, section.section_id, row.id, (current) => ({
              ...current,
              values: { ...current.values, [field.id]: next },
            })))} />)}
          {nested && <div className="space-y-3 border-t pt-3">
            <h5 className="font-semibold">{nested.section_title}</h5>
            {Array.from({ length: nested.repeat_count ?? 3 }, (_, objectiveIndex) => {
              const objective = row.objectives?.[objectiveIndex] ?? emptyRow(nested.fields);
              return <div key={objective.id} className="space-y-3 rounded-lg border bg-white p-3">
                <strong className="text-sm">יעד קצר {objectiveIndex + 1}</strong>
                {nested.fields.map((field) => <PlanField key={field.id} field={field} value={objective.values[field.id]} disabled={disabled} teamMembers={teamMembers}
                  onChange={(next) => onChange(updateRepeat(value, section.section_id, row.id, (current) => {
                    const objectives = Array.from({ length: nested.repeat_count ?? 3 }, (_, itemIndex) =>
                      current.objectives?.[itemIndex] ?? emptyRow(nested.fields));
                    objectives[objectiveIndex] = {
                      ...objectives[objectiveIndex],
                      values: { ...objectives[objectiveIndex].values, [field.id]: next },
                    };
                    return { ...current, objectives };
                  }))} />)}
              </div>;
            })}
          </div>}
        </div>)}
      </section>;
    })}
  </div>;
}

export function PrivateSharedPlansPanel({
  childId,
  childName,
  therapistProfession,
  initialSchoolYear,
  initialPlanId,
  onContextChange,
}: {
  childId: string;
  childName: string;
  therapistProfession?: string | null;
  initialSchoolYear?: string;
  initialPlanId?: string | null;
  onContextChange?: (context: { schoolYear: string; settingLabel: string; periodLabel: string }) => void;
}) {
  const [schoolYear, setSchoolYear] = useState(initialSchoolYear || defaultSchoolYear);
  const [period, setPeriod] = useState<Period>("beginning");
  const [settings, setSettings] = useState<SettingRow[]>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [accessRows, setAccessRows] = useState<AccessRow[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [permission, setPermission] = useState<string | null>(null);
  const [canCreate, setCanCreate] = useState(false);
  const [planType, setPlanType] = useState<PlanType | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [content, setContent] = useState<PlanDocumentContent>({ values: {} });
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [conflictDraft, setConflictDraft] = useState<PlanDocumentContent | null>(null);
  const [settingChoice, setSettingChoice] = useState("");
  const [settingBusy, setSettingBusy] = useState(false);
  const [shareEmail, setShareEmail] = useState("");
  const [sharePermission, setSharePermission] = useState<"viewer" | "contributor">("viewer");
  const [shareCanReview, setShareCanReview] = useState(false);
  const [reviewNote, setReviewNote] = useState("");

  const selectedSetting = settings.find((setting) => setting.school_year === schoolYear);
  const selectedPlan = plans.find((plan) => plan.id === selectedId) ?? null;
  const professionCanLead = isTeacher(therapistProfession);
  const supportedPlanType: PlanType | null = selectedSetting?.setting_type.startsWith("mainstream_")
    ? "shared_tahi"
    : selectedSetting?.setting_type === "special_ed_kindergarten" ? "shared_tala" : null;
  const currentPlans = plans.filter((plan) => plan.period === period);
  const activePlan = currentPlans.find((plan) => plan.plan_type === planType
    && plan.setting_type === selectedSetting?.setting_type) ?? null;
  const historicalPlans = plans.filter((plan) =>
    !selectedSetting
    || plan.setting_type !== selectedSetting.setting_type
    || plan.plan_type !== supportedPlanType,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setConflict(false);
    try {
      const settingsResult = await invokeApi("private-plans/settings", {}, {
        method: "GET", query: { childId }, cache: "no-store",
      });
      if (!settingsResult.error) setSettings(settingsResult.data?.settings ?? []);
      const planResult = await invokeApi("private-plans", {}, {
        method: "GET", query: { childId, schoolYear, planId: initialPlanId ?? undefined }, cache: "no-store",
      });
      if (planResult.error) throw planResult.error;
      const nextPlans: PlanRow[] = planResult.data?.plans ?? [];
      setPlans(nextPlans);
      setIsOwner(planResult.data?.owner === true);
      setPermission(planResult.data?.permission ?? null);
      setCanCreate(planResult.data?.canCreate === true);
      setTeamMembers(planResult.data?.teamMembers ?? []);
      if (planResult.data?.setting) {
        setSettings((current) => [
          ...current.filter((setting) => setting.school_year !== planResult.data.setting.school_year),
          planResult.data.setting,
        ]);
      } else if (!planResult.data?.owner) {
        setSettings((current) => current.filter((setting) => setting.school_year !== schoolYear));
      }
      const nextSetting = planResult.data?.setting?.setting_type ?? "";
      setSettingChoice(nextSetting);
      const chosenType: PlanType | null = nextSetting.startsWith("mainstream_")
        ? "shared_tahi"
        : nextSetting === "special_ed_kindergarten" ? "shared_tala" : null;
      setPlanType((current) => chosenType ?? current);
       if (initialPlanId && nextPlans.some((plan) => plan.id === initialPlanId)) {
         const scopedPlan = nextPlans.find((plan) => plan.id === initialPlanId);
         if (scopedPlan) setPeriod(scopedPlan.period);
         setSelectedId(initialPlanId);
       } else {
         setSelectedId((current) => nextPlans.some((plan) => plan.id === current) ? current : null);
       }
      if (planResult.data?.owner) {
        const accessResult = await invokeApi("private-plans/access", {}, {
          method: "GET", query: { childId }, cache: "no-store",
        });
        if (accessResult.error) throw accessResult.error;
        setAccessRows(accessResult.data?.access ?? []);
      } else {
        setAccessRows([]);
      }
    } catch (failure) {
      setError(errorMessage(failure, "לא ניתן לטעון את התוכניות כרגע."));
    } finally {
      setLoading(false);
    }
  }, [childId, initialPlanId, schoolYear]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (selectedPlan) {
      setPlanType(selectedPlan.plan_type);
      setContent(selectedPlan.content);
      setCreating(false);
      setConflict(false);
    } else if (!creating) {
      setContent({ values: {} });
      setConflictDraft(null);
    }
  }, [selectedPlan, creating]);

  useEffect(() => {
    if (!initialPlanId) {
      setSelectedId(null);
      setCreating(false);
    }
  }, [initialPlanId, schoolYear, period]);

  const saveSetting = async () => {
    if (!isOwner || !schoolYear.trim()) return;
    setSettingBusy(true);
    try {
      const result = await invokeApi("private-plans/settings", {
        childId,
        schoolYear: schoolYear.trim(),
        settingType: settingChoice || null,
      }, { method: "PUT" });
      if (result.error) throw result.error;
      showSuccess("המסגרת לשנת הלימודים נשמרה");
      await load();
    } catch (failure) {
      showError(errorMessage(failure, "לא ניתן לשמור את המסגרת לשנה הזו."));
    } finally {
      setSettingBusy(false);
    }
  };

  const startDraft = (type: PlanType) => {
    setPlanType(type);
    setSelectedId(null);
    setContent(initialContent(type));
    setCreating(true);
    setConflict(false);
    setConflictDraft(null);
  };

  const persist = async (status: "draft" | "submitted") => {
    if (!planType || !selectedSetting || busy) return;
    setBusy(true);
    try {
      const result = await invokeApi("private-plans", {
        childId,
        planId: selectedPlan?.id ?? null,
        schoolYear,
        settingType: selectedSetting.setting_type,
        period,
        planType,
        content,
        status,
        expectedVersion: selectedPlan?.version ?? 0,
      });
      if (result.error) {
        if (result.error.code === "private_plan_version_conflict") {
          setConflict(true);
          setConflictDraft(content);
        }
        throw result.error;
      }
      showSuccess(status === "submitted" ? "התוכנית נשלחה לבדיקה" : "טיוטת התוכנית נשמרה");
      setCreating(false);
      setConflictDraft(null);
      setSelectedId(result.data?.plan?.id ?? selectedPlan?.id ?? null);
      await load();
    } catch (failure) {
      setError(errorMessage(failure, "לא ניתן לשמור את התוכנית."));
    } finally {
      setBusy(false);
    }
  };

  const review = async (decision: "approve" | "return") => {
    if (!selectedPlan || busy) return;
    setBusy(true);
    try {
      const result = await invokeApi(`private-plans/${selectedPlan.id}/review`, {
        decision,
        note: decision === "return" ? reviewNote.trim() : "",
      });
      if (result.error) throw result.error;
      showSuccess(decision === "approve" ? "התוכנית אושרה" : "התוכנית הוחזרה לתיקון");
      setReviewNote("");
      await load();
    } catch (failure) {
      setError(errorMessage(failure, "לא ניתן להשלים את בדיקת התוכנית."));
    } finally {
      setBusy(false);
    }
  };

  const download = async (plan: PlanRow) => {
    const { blob, error: downloadError } = await downloadApiBlob(`private-plans/${plan.id}/docx`);
    if (downloadError || !blob) {
      setError(errorMessage(downloadError, "לא ניתן להפיק קובץ Word."));
      return;
    }
    const title = plan.plan_type === "shared_tahi" ? "תח״י" : "תל״א משותפת";
    deliverDocxDocument({
      blob,
      fileName: buildExportFilename(title, childName, "docx"),
      title,
    });
  };

  const createShare = async () => {
    if (!shareEmail.trim() || busy) return;
    setBusy(true);
    try {
      const result = await invokeApi("private-plans/access", {
        childId, email: shareEmail.trim(), permission: sharePermission, canReview: shareCanReview,
      });
      if (result.error) throw result.error;
      setShareEmail("");
      setShareCanReview(false);
      showSuccess("ההזמנה נוצרה. לא נשלח דוא״ל; המשתתף/ת יאשר/תאשר אותה מתוך StepUp.");
      await load();
    } catch (failure) {
      setError(errorMessage(failure, "לא ניתן ליצור את השיתוף."));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (accessId: string) => {
    setBusy(true);
    try {
      const result = await invokeApi(`private-plans/access/${accessId}`, {}, { method: "DELETE" });
      if (result.error) throw result.error;
      showSuccess("הגישה הוסרה");
      await load();
    } catch (failure) {
      setError(errorMessage(failure, "לא ניתן להסיר את הגישה."));
    } finally {
      setBusy(false);
    }
  };

  const lockPlan = async (plan: PlanRow) => {
    if (!window.confirm("לנעול את התוכנית? לאחר הנעילה לא ניתן יהיה לערוך אותה.")) return;
    const result = await invokeApi(`private-plans/${plan.id}/lock`, {});
    if (result.error) setError(result.error.message);
    else {
      showSuccess("התוכנית ננעלה");
      await load();
    }
  };

  const deletePlan = async (plan: PlanRow) => {
    if (!window.confirm("למחוק לצמיתות את התוכנית ואת היסטוריית הגרסאות שלה?")) return;
    const result = await invokeApi(`private-plans/${plan.id}`, {}, { method: "DELETE" });
    if (result.error) setError(result.error.message);
    else {
      showSuccess("התוכנית נמחקה");
      setSelectedId(null);
      await load();
    }
  };

  const settingLabel = useMemo(
    () => getEducationalSetting(selectedSetting?.setting_type)?.label ?? "לא הוגדרה מסגרת",
    [selectedSetting],
  );
  const selectedSchema = planType ? organizationPlanSchemas[PLAN_SCHEMA[planType]] : null;

  useEffect(() => {
    onContextChange?.({
      schoolYear,
      settingLabel,
      periodLabel: PERIODS.find((item) => item.value === period)?.label ?? PERIODS[0].label,
    });
  }, [onContextChange, schoolYear, settingLabel, period]);

  return <section className="space-y-4 rounded-2xl border border-blue-100 bg-blue-50/40 p-4 md:p-6" dir="rtl" data-testid="private-shared-plans">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <BookOpenCheck className="h-5 w-5 text-primary" />תוכניות חינוכיות משותפות
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          תוכניות פרטיות, נפרדות מתיק הילד ומכל ארגון. {childName} · {permission === "viewer" ? "צפייה וייצוא בלבד" : permission === "contributor" ? "גישה כתורם/ת" : "בעל/ת התיק"}
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
        <RefreshCw className={`ml-1 h-4 w-4 ${loading ? "animate-spin" : ""}`} />רענון
      </Button>
    </div>

    {isOwner && <div className="grid gap-3 rounded-xl border bg-white p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div className="space-y-2">
        <Label htmlFor="private-plan-school-year">שנת לימודים</Label>
        <Input id="private-plan-school-year" value={schoolYear} maxLength={30} onChange={(event) => setSchoolYear(event.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="private-plan-setting">המסגרת לשנה הזו</Label>
        <Select value={settingChoice || DEFAULT_SETTING} onValueChange={(value) => setSettingChoice(value === DEFAULT_SETTING ? "" : value)}>
          <SelectTrigger id="private-plan-setting" className="min-h-11 flex-row-reverse text-right"><SelectValue /></SelectTrigger>
          <SelectContent dir="rtl">
            <SelectItem value={DEFAULT_SETTING}>אחר / לא צוין</SelectItem>
            {EDUCATIONAL_SETTINGS.map((setting) => <SelectItem key={setting.id} value={setting.id}>{setting.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Button type="button" onClick={() => void saveSetting()} disabled={settingBusy || !schoolYear.trim()}>
        {settingBusy ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}שמירת מסגרת
      </Button>
      <p className="text-xs text-slate-500 sm:col-span-3">
        לא הוגדרה מסגרת או שנבחר אחר / לא צוין? לא תופעל תוכנית. שנת הלימודים והמסגרת נפרדות לכל שנה.
      </p>
    </div>}

    {!initialPlanId && <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="private-plan-year">צפייה לפי שנת לימודים</Label>
        <Input id="private-plan-year" value={schoolYear} maxLength={30} onChange={(event) => setSchoolYear(event.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="private-plan-period">תקופה</Label>
        <Select value={period} onValueChange={(value) => setPeriod(value as Period)}>
          <SelectTrigger id="private-plan-period" className="min-h-11 flex-row-reverse text-right"><SelectValue /></SelectTrigger>
          <SelectContent dir="rtl">{PERIODS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </div>}
    {initialPlanId && <p className="rounded-lg border bg-white p-3 text-sm text-slate-600">
      השיתוף מוגבל לתוכנית אחת: {schoolYear} · {PERIODS.find((item) => item.value === period)?.label}
    </p>}
    <div className="rounded-lg border bg-white p-3 text-sm">
      <strong>מסגרת שנשמרה:</strong> {settingLabel}
    </div>

    {!selectedSetting && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
      לא הוגדרה מסגרת לשנה הזו. יש לשמור מסגרת מפורשת לפני יצירת תח״י או תל״א משותפת.
    </div>}
    {selectedSetting && !supportedPlanType && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
      המסגרת שנבחרה אינה נתמכת כרגע בתבנית מאושרת לתוכנית משותפת. לא נבחרה תוכנית באופן אוטומטי.
    </div>}

    {historicalPlans.length > 0 && <section className="space-y-3 rounded-xl border bg-white p-4">
      <h3 className="font-bold">תוכניות קיימות ממסגרת או הגדרה קודמת</h3>
      <p className="text-xs text-slate-500">שינוי המסגרת לא משנה מסמכים קיימים. מסמכים אלה זמינים לקריאה ולייצוא, אך לא לעריכה תחת מסגרת אחרת.</p>
      {historicalPlans.map((plan) => <div key={plan.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
        <div className="min-w-0 flex-1">
          <span>{plan.plan_type === "shared_tahi" ? "תח״י משותפת" : "תל״א משותפת"} · {getEducationalSetting(plan.setting_type)?.label ?? "מסגרת קודמת"} · {plan.school_year} · גרסה {plan.version}</span>
          <ReviewHistory planId={plan.id} history={plan.reviewHistory} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => { setSelectedId(plan.id); setCreating(false); setConflictDraft(null); setPlanType(plan.plan_type); }}>פתיחה לקריאה</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void download(plan)}><Download className="ml-1 h-4 w-4" />הורדת Word</Button>
        </div>
        {isOwner && <div className="w-full">
          <InstantShareCodeManager scopeType="private_shared_plan" resourceId={plan.id} childId={childId} allowPlanPermissions />
        </div>}
      </div>)}
    </section>}

    {supportedPlanType && selectedSetting && <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="סוג תוכנית משותפת">
        <Button type="button" variant={supportedPlanType === "shared_tahi" ? "default" : "outline"} disabled={supportedPlanType !== "shared_tahi"}
          onClick={() => { setSelectedId(null); setCreating(false); setPlanType("shared_tahi"); }} data-testid="private-plan-tab-tahi">תח״י משותפת</Button>
        <Button type="button" variant={supportedPlanType === "shared_tala" ? "default" : "outline"} disabled={supportedPlanType !== "shared_tala"}
          onClick={() => { setSelectedId(null); setCreating(false); setPlanType("shared_tala"); }} data-testid="private-plan-tab-tala">תל״א משותפת</Button>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">{supportedPlanType === "shared_tahi" ? "תח״י" : "תל״א משותפת"} · {schoolYear} · {PERIODS.find((item) => item.value === period)?.label}</h3>
          {canCreate && professionCanLead && !activePlan && !creating && <Button type="button" size="sm" onClick={() => startDraft(supportedPlanType)}>
            <Plus className="ml-1 h-4 w-4" />יצירת טיוטה
          </Button>}
        </div>
        {!professionCanLead && isOwner && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          יצירה ושליחה אפשריות רק לגננת או למחנכת כיתה מוסמכת. בעלות על התיק לבדה אינה מספיקה.
        </p>}
        {currentPlans.filter((plan) => plan.plan_type === supportedPlanType && plan.setting_type === selectedSetting.setting_type).map((plan) => (
          <div key={plan.id} className="flex flex-col gap-3 rounded-xl border bg-white p-3" data-testid={`card-private-plan-${plan.id}`}>
            <div className="min-w-0">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                <strong>{plan.status === "approved" ? "אושרה" : plan.status === "submitted" ? "ממתינה לבדיקה" : plan.status === "returned" ? "הוחזרה לתיקון" : plan.status === "locked" ? "נעולה" : "טיוטה"} · גרסה {plan.version}</strong>
                {(plan.status === "approved" || plan.status === "returned") && plan.reviewed_at && <span
                  className="text-xs text-slate-600"
                  data-testid={`text-plan-review-date-${plan.id}`}
                >
                  · תאריך בדיקה: <time dateTime={plan.reviewed_at} dir="ltr">{formatAppDate(plan.reviewed_at)}</time>
                </span>}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                תורמים: {plan.contributors.map((item) => item.profile?.full_name || "איש/אשת צוות").join(" · ") || "טרם נשמרו תרומות"}
              </p>
              {(plan.status === "approved" || plan.status === "returned"
                || (plan.status === "locked" && plan.reviewStatus)) && plan.reviewer && <p
                className="mt-1 text-xs text-slate-600"
                data-testid={`text-plan-reviewer-${plan.id}`}
              >
                נבדקה על ידי: {plan.reviewer.full_name || "איש/אשת צוות"} · {plan.reviewer.profession || "מקצוע לא צוין"}
              </p>}
              {(plan.status === "returned" || (plan.status === "locked" && plan.reviewStatus === "returned"))
                && plan.review_note && <p
                className="mt-1 text-xs text-amber-800"
                data-testid={`text-plan-review-note-${plan.id}`}
              >
                הערת בדיקה: {plan.review_note}
              </p>}
              <ReviewHistory planId={plan.id} history={plan.reviewHistory} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => { setSelectedId(plan.id); setCreating(false); setConflictDraft(null); setPlanType(plan.plan_type); }}>
                <FileText className="ml-1 h-4 w-4" />פתיחה
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void download(plan)}>
                <Download className="ml-1 h-4 w-4" />הורדת Word
              </Button>
            </div>
            {isOwner && <InstantShareCodeManager scopeType="private_shared_plan" resourceId={plan.id} childId={childId} allowPlanPermissions />}
          </div>
        ))}
      </div>

      {(creating || selectedPlan) && planType && <section className="space-y-4 rounded-xl border bg-white p-4">
        <div>
          <h3 className="font-bold">{selectedSchema?.title}</h3>
          <p className="mt-1 text-xs text-slate-500">שנה {schoolYear} · {settingLabel} · גרסה {selectedPlan?.version ?? "חדשה"}</p>
        </div>
        {selectedPlan?.status === "submitted" && <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">התוכנית ממתינה לבדיקה מקצועית. אי אפשר לערוך אותה עד שתחזור לתיקון.</p>}
        {selectedPlan?.status === "approved" && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">התוכנית אושרה ונשמרה כגרסה סופית.</p>}
        {selectedPlan?.status === "locked" && <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-800">התוכנית ננעלה על ידי בעל/ת התיק והיא לקריאה וייצוא בלבד.</p>}
        {conflict && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="alert">
          התוכנית השתנתה בינתיים. הגרסה החדשה לא נדרסה, והטיוטה שלך נשמרה זמנית להשוואה.
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>טענו מחדש</Button>
        </div>}
        {conflictDraft && <details className="rounded-lg border bg-amber-50/50 p-3">
          <summary className="cursor-pointer text-sm font-semibold">הצגת הטיוטה שלא נשמרה להשוואה ולמיזוג ידני</summary>
          <div className="mt-3">
            <DocumentEditor planType={planType} value={conflictDraft} teamMembers={teamMembers} disabled onChange={() => undefined} />
          </div>
          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setConflictDraft(null)}>הסתרת הטיוטה</Button>
        </details>}
        <DocumentEditor planType={planType} value={content} teamMembers={teamMembers}
          disabled={!creating && (!selectedPlan?.canEdit || selectedPlan.status === "submitted" || selectedPlan.status === "approved" || selectedPlan.status === "locked")}
          onChange={setContent} />
        <div className="flex flex-wrap gap-2">
          {(creating || selectedPlan?.canEdit) && <Button type="button" variant="outline" onClick={() => void persist("draft")} disabled={busy || conflict}>
            {busy ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}שמירת טיוטה
          </Button>}
          {(creating || selectedPlan?.canEdit) && professionCanLead && <Button type="button" onClick={() => void persist("submitted")} disabled={busy || conflict}>
            <Send className="ml-2 h-4 w-4" />שליחה לבדיקה
          </Button>}
          {selectedPlan && selectedPlan.status === "submitted" && (selectedPlan.canReview || (isOwner && professionCanLead)) && <div className="w-full space-y-2 border-t pt-3">
            <Label htmlFor="private-plan-review-note">הערת תיקון (חובה רק בהחזרה)</Label>
            <Textarea id="private-plan-review-note" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} rows={2} placeholder="כתבו מה נדרש לתקן" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void review("approve")} disabled={busy}><Check className="ml-1 h-4 w-4" />אישור מקצועי</Button>
              <Button type="button" variant="outline" onClick={() => void review("return")} disabled={busy || !reviewNote.trim()}><Undo2 className="ml-1 h-4 w-4" />החזרה לתיקון</Button>
            </div>
          </div>}
          {isOwner && selectedPlan && <div className="flex flex-wrap gap-2 border-t pt-3">
            <Button type="button" variant="outline" onClick={() => void lockPlan(selectedPlan)} disabled={busy || selectedPlan.status === "locked"}>
              <LockKeyhole className="ml-1 h-4 w-4" />נעילת מסמך
            </Button>
            <Button type="button" variant="destructive" onClick={() => void deletePlan(selectedPlan)} disabled={busy}>
              <Trash2 className="ml-1 h-4 w-4" />מחיקת מסמך
            </Button>
          </div>}
          <Button type="button" variant="ghost" onClick={() => { setSelectedId(null); setCreating(false); }}>סגירה</Button>
        </div>
      </section>}

      {isOwner && <details className="rounded-xl border bg-white p-4">
        <summary className="cursor-pointer font-semibold">אפשרות קיימת: ניהול הזמנות אימייל לכל התוכניות הפרטיות</summary>
        <section className="mt-3 space-y-3">
        <h3 className="flex items-center gap-2 font-bold"><Shield className="h-4 w-4" />שיתוף רחב לכל התוכניות הפרטיות</h3>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="private-plan-share-email">דוא״ל של משתמש/ת StepUp</Label>
            <Input id="private-plan-share-email" type="email" value={shareEmail} onChange={(event) => setShareEmail(event.target.value)} placeholder="name@example.com" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="private-plan-share-permission">הרשאה</Label>
            <Select value={sharePermission} onValueChange={(value) => {
              const next = value as "viewer" | "contributor";
              setSharePermission(next);
              if (next === "viewer") setShareCanReview(false);
            }}>
              <SelectTrigger id="private-plan-share-permission" className="min-h-11 flex-row-reverse text-right"><SelectValue /></SelectTrigger>
              <SelectContent dir="rtl">
                <SelectItem value="viewer">צפייה וייצוא</SelectItem>
                <SelectItem value="contributor">תרומה ועריכה</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="button" onClick={() => void createShare()} disabled={busy || !shareEmail.trim()}><UserRound className="ml-1 h-4 w-4" />הזמנת משתתף/ת</Button>
        </div>
        {sharePermission === "contributor" && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={shareCanReview} onChange={(event) => setShareCanReview(event.target.checked)} />
          הרשאת בדיקה ואישור מפורשת
        </label>}
        <p className="text-xs text-slate-500">השיתוף נשאר נפרד מתיק הילד. אפשר להשתמש בקודים המיידיים שבכרטיס של כל תוכנית כדי להגביל גישה לפריט אחד.</p>
        <div className="space-y-2">
          {accessRows.length === 0 && <p className="text-sm text-slate-500">אין שיתופים רשומים.</p>}
          {accessRows.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
            <span className="min-w-0 flex-1">
              {row.collaborator?.full_name || "משתמש/ת"}
              {row.plan ? ` · ${row.plan.plan_type === "shared_tahi" ? "תח״י" : "תל״א"} ${row.plan.school_year} · ${PERIODS.find((item) => item.value === row.plan?.period)?.label ?? ""}` : " · כל התוכניות הפרטיות"}
              {row.grant_source === "instant_code" ? " · קוד מיידי" : " · הזמנה"}
              {" · "}{row.permission === "viewer" ? "צפייה בלבד" : "תרומה ועריכה"}
              {row.can_review ? " · רשאי/ת לבדוק" : ""}
              {" · "}{row.status === "pending" ? "ממתין לאישור" : row.status === "accepted" ? "פעיל" : row.status === "declined" ? "ההזמנה נדחתה" : "הוסר"}
              {row.accepted_at ? ` · הצטרף/ה ${formatAppDate(row.accepted_at)}` : ""}
            </span>
            {["pending", "accepted"].includes(row.status) && <Button type="button" variant="ghost" size="sm" onClick={() => void revoke(row.id)} disabled={busy}>הסרת גישה</Button>}
          </div>)}
        </div>
        </section>
      </details>}
    </>}

    {selectedPlan && (
      !selectedSetting
      || selectedPlan.setting_type !== selectedSetting.setting_type
      || selectedPlan.plan_type !== supportedPlanType
    ) && <section className="space-y-4 rounded-xl border bg-white p-4">
      <div>
        <h3 className="font-bold">{organizationPlanSchemas[PLAN_SCHEMA[selectedPlan.plan_type]].title} · לקריאה בלבד</h3>
        <p className="mt-1 text-xs text-slate-500">
          שנת לימודים {selectedPlan.school_year} · {getEducationalSetting(selectedPlan.setting_type)?.label ?? "מסגרת קודמת"} · גרסה {selectedPlan.version}
        </p>
      </div>
      <DocumentEditor planType={selectedPlan.plan_type} value={selectedPlan.content} teamMembers={teamMembers} disabled onChange={() => undefined} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void download(selectedPlan)}><Download className="ml-1 h-4 w-4" />הורדת Word</Button>
        {isOwner && <Button type="button" variant="outline" onClick={() => void lockPlan(selectedPlan)} disabled={selectedPlan.status === "locked"}>
          <LockKeyhole className="ml-1 h-4 w-4" />נעילת מסמך
        </Button>}
        {isOwner && <Button type="button" variant="destructive" onClick={() => void deletePlan(selectedPlan)}>
          <Trash2 className="ml-1 h-4 w-4" />מחיקת מסמך
        </Button>}
        <Button type="button" variant="ghost" onClick={() => setSelectedId(null)}>סגירה</Button>
      </div>
    </section>}

    {error && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
      <span>{error}</span><Button type="button" variant="outline" size="sm" onClick={() => void load()}>ניסיון חוזר</Button>
    </div>}
    {loading && <p className="flex items-center gap-2 text-sm text-slate-500" role="status"><Loader2 className="h-4 w-4 animate-spin" />טוען מסגרות ותוכניות…</p>}
  </section>;
}
