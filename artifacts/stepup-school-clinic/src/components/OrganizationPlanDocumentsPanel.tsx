import React, { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { BookOpenCheck, Check, ChevronDown, ClipboardList, Download, Eye, FileText, LoaderCircle, Plus, Send, Target, Trash2 } from "lucide-react";
import {
  isRepeatSection,
  organizationPlanSchemas,
  type OrganizationPlanDocumentType,
  type PlanDocumentContent,
  type PlanFieldSchema,
  type PlanSectionSchema,
} from "@workspace/stepup-catalog/plan-documents";
import {
  getEducationalPlanFamily,
  getEducationalSetting,
  isPrimaryPlanSchemaAvailable,
  type EducationalSettingType,
} from "@workspace/stepup-catalog/educational-settings";
import {
  listOrganizationPlanDocuments,
  saveOrganizationPlanDocument,
  downloadOrganizationTachiDocx,
  type OrganizationPlanDocumentRecord,
} from "@/lib/schoolClinicApi";
import { PlanDocumentPreview } from "./PlanDocumentPreview";

type EditableDocumentType = Exclude<OrganizationPlanDocumentType, "shared_ecological_tala">;
type Period = "beginning" | "mid" | "end";
type OverarchingGoalOption = { id: string; label: string; status: string };
type ChildSettingRecord = { childId: string; schoolYear: string; settingType: EducationalSettingType; updatedAt: string };

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "beginning", label: "תחילת שנה" },
  { value: "mid", label: "אמצע שנה" },
  { value: "end", label: "סוף שנה" },
];

function defaultSchoolYear() {
  const current = new Date();
  const start = current.getMonth() >= 8 ? current.getFullYear() : current.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

function roleValue(profession: string) {
  const value = profession.trim().toLocaleLowerCase("he-IL");
  if (value.includes("גננת")) return "גננת / מחנכת חנ״מ";
  if (value.includes("קלינ") || value.includes("שפה ותקשורת")) return "קלינאי/ת תקשורת";
  if (value.includes("ריפוי בעיסוק") || value.includes("מרפא")) return "מרפא/ה בעיסוק";
  if (value.includes("פיזיותרפ")) return "פיזיותרפיסט/ית";
  if (value.includes("אמנות") || value.includes("אומנות") || value.includes("arts")) return "מטפל/ת באמצעות אומנויות";
  if (value.includes("פסיכולוג")) return "פסיכולוג/ית";
  if (value.includes("חינוך מיוחד") || value.includes("הוראה מותאמת")) return "גננת / מחנכת חנ״מ";
  return "אחר — פירוט בהערה";
}

function emptyContent(type: EditableDocumentType, profession: string): PlanDocumentContent {
  if (type !== "individual_discipline_tala") return { values: {} };
  const label = roleValue(profession);
  return {
    values: { discipline_role: label },
    ...(label === "אחר — פירוט בהערה" && profession.trim()
      ? { fieldNotes: { discipline_role: profession.trim() } }
      : {}),
  };
}

function extractOverarchingGoals(document?: OrganizationPlanDocumentRecord): OverarchingGoalOption[] {
  if (!document || document.documentType !== "child_overarching_goals" || document.status !== "submitted") return [];
  const rows = document.content.repeatSections?.overarching_goals ?? [];
  return rows.flatMap((row) => {
    const title = row.values.overarching_goal;
    if (typeof title !== "string" || !title.trim()) return [];
    const domain = typeof row.values.goal_domain === "string" ? row.values.goal_domain : "";
    const status = typeof row.values.goal_status === "string" ? row.values.goal_status : "פעילה";
    return [{ id: row.id, label: `${domain ? `${domain} · ` : ""}${title.trim()}`, status }];
  });
}

function periodLabel(period: string) {
  return PERIODS.find((item) => item.value === period)?.label ?? period;
}

function replaceValue(
  content: PlanDocumentContent,
  fieldId: string,
  value: string | number | string[],
): PlanDocumentContent {
  return { ...content, values: { ...content.values, [fieldId]: value } };
}

function replaceFieldNote(
  content: PlanDocumentContent,
  fieldId: string,
  value: string,
): PlanDocumentContent {
  const fieldNotes = { ...(content.fieldNotes ?? {}) };
  if (value.trim()) fieldNotes[fieldId] = value;
  else delete fieldNotes[fieldId];
  return { ...content, fieldNotes };
}

function updateRepeatRow(
  content: PlanDocumentContent,
  sectionId: string,
  rowId: string,
  update: (row: NonNullable<PlanDocumentContent["repeatSections"]>[string][number]) =>
    NonNullable<PlanDocumentContent["repeatSections"]>[string][number],
): PlanDocumentContent {
  const rows = [...(content.repeatSections?.[sectionId] ?? [])];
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
  note,
  disabled,
  onValue,
  onNote,
}: {
  field: PlanFieldSchema;
  value: string | number | string[] | undefined;
  note?: string;
  disabled: boolean;
  onValue: (value: string | number | string[]) => void;
  onNote: (value: string) => void;
}) {
  const normalized = value ?? (field.type === "multi_select" ? [] : "");
  let control: ReactNode;
  if (field.type === "single_select") {
    control = <select className="select" value={String(normalized)} disabled={disabled} required={field.required} onChange={(event) => onValue(event.target.value)} aria-label={field.label}>
      <option value="">בחירה</option>
      {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
    </select>;
  } else if (field.type === "multi_select") {
    const selected = Array.isArray(normalized) ? normalized : [];
    control = <fieldset disabled={disabled} style={{ border: 0, margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 7 }}>
      <legend className="sr-only">{field.label}</legend>
      {(field.options ?? []).map((option) => <label key={option} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "8px 10px", border: "1px solid hsl(var(--border))", borderRadius: 10, cursor: disabled ? "default" : "pointer", background: selected.includes(option) ? "hsl(var(--primary) / .06)" : "transparent" }}>
        <input type="checkbox" checked={selected.includes(option)} onChange={(event) => onValue(event.target.checked ? [...selected, option] : selected.filter((item) => item !== option))} />
        <span>{option}</span>
      </label>)}
    </fieldset>;
  } else if (field.type === "long_text") {
    control = <textarea className="input" rows={3} value={String(normalized)} disabled={disabled} required={field.required} placeholder={field.placeholder} onChange={(event) => onValue(event.target.value)} aria-label={field.label} />;
  } else {
    control = <input className="input" type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      value={String(normalized)} disabled={disabled} required={field.required}
      min={field.type === "number" ? 0 : undefined} max={field.type === "number" ? 168 : undefined}
      step={field.type === "number" ? 0.25 : undefined} placeholder={field.placeholder}
      onChange={(event) => onValue(field.type === "number" && event.target.value !== "" ? Number(event.target.value) : event.target.value)}
      aria-label={field.label} />;
  }

  return <div style={{ display: "grid", gap: 7 }}>
    <label style={{ fontWeight: 650, fontSize: ".92rem" }}>{field.label}{field.required && <span aria-hidden="true"> *</span>}</label>
    {control}
    <details>
      <summary style={{ color: "hsl(var(--muted-foreground))", fontSize: ".8rem", cursor: "pointer" }}>{note?.trim() ? "עריכת הערה" : "הוספת הערה (רשות)"}</summary>
      <textarea className="input" rows={2} value={note ?? ""} disabled={disabled} onChange={(event) => onNote(event.target.value)} aria-label={`הערה: ${field.label}`} style={{ marginTop: 7 }} />
    </details>
  </div>;
}

function PlanSection({
  section,
  content,
  overarchingGoals,
  disabled,
  onChange,
}: {
  section: PlanSectionSchema;
  content: PlanDocumentContent;
  overarchingGoals: OverarchingGoalOption[];
  disabled: boolean;
  onChange: (value: PlanDocumentContent) => void;
}) {
  if (!isRepeatSection(section)) {
    return <section style={{ display: "grid", gap: 14, padding: 16, border: "1px solid hsl(var(--border))", borderRadius: 14, background: "hsl(var(--card))" }}>
      <h4 style={{ margin: 0, fontSize: "1rem" }}>{section.section_title}</h4>
      {section.fields.map((field) => <PlanField key={field.id} field={field} value={content.values[field.id]} note={content.fieldNotes?.[field.id]} disabled={disabled}
        onValue={(value) => onChange(replaceValue(content, field.id, value))}
        onNote={(value) => onChange(replaceFieldNote(content, field.id, value))} />)}
      <details>
        <summary style={{ color: "hsl(var(--muted-foreground))", fontSize: ".82rem", cursor: "pointer" }}>{content.sectionNotes?.[section.section_id]?.trim() ? "עריכת הערת הסעיף" : "הערה לסעיף (רשות)"}</summary>
        <textarea className="input" rows={2} value={content.sectionNotes?.[section.section_id] ?? ""} disabled={disabled}
          onChange={(event) => onChange({ ...content, sectionNotes: { ...(content.sectionNotes ?? {}), [section.section_id]: event.target.value } })}
          aria-label={`הערה: ${section.section_title}`} style={{ marginTop: 7 }} />
      </details>
    </section>;
  }

  const rows = content.repeatSections?.[section.section_id] ?? [];
  const addRow = () => onChange({
    ...content,
    repeatSections: {
      ...(content.repeatSections ?? {}),
      [section.section_id]: [...rows, { id: crypto.randomUUID(), values: {} }],
    },
  });
  const removeRow = (rowId: string) => onChange({
    ...content,
    repeatSections: {
      ...(content.repeatSections ?? {}),
      [section.section_id]: rows.filter((row) => row.id !== rowId),
    },
  });

  return <section style={{ display: "grid", gap: 12, padding: 16, border: "1px solid hsl(var(--border))", borderRadius: 14, background: "hsl(var(--card))" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
      <h4 style={{ margin: 0, fontSize: "1rem" }}>{section.section_title}</h4>
      {!disabled && <button type="button" className="btn btn-secondary btn-sm" onClick={addRow} disabled={rows.length >= 20}><Plus size={14} />הוספת מטרה</button>}
    </div>
    {!rows.length && <p className="page-subtitle" style={{ margin: 0 }}>עדיין לא נוספו מטרות בסעיף הזה.</p>}
    {rows.map((row, index) => <div key={row.id} style={{ display: "grid", gap: 13, padding: 13, borderRadius: 12, background: "hsl(var(--muted) / .35)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <strong>מטרה {index + 1}</strong>
        {!disabled && <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeRow(row.id)} aria-label={`מחיקת מטרה ${index + 1}`}><Trash2 size={15} />הסרה</button>}
      </div>
      {section.fields.map((field) => <PlanField key={field.id} field={field} value={row.values[field.id]} note={row.fieldNotes?.[field.id]} disabled={disabled}
        onValue={(value) => onChange(
          updateRepeatRow(content, section.section_id, row.id, (current) => ({
            ...current,
            values: { ...current.values, [field.id]: value },
          })),
        )}
        onNote={(value) => onChange(updateRepeatRow(content, section.section_id, row.id, (current) => {
          const fieldNotes = { ...(current.fieldNotes ?? {}) };
          if (value.trim()) fieldNotes[field.id] = value;
          else delete fieldNotes[field.id];
          return { ...current, fieldNotes };
        }))} />)}
      {section.align_to_overarching_goals && <div style={{ display: "grid", gap: 7, borderTop: "1px solid hsl(var(--border))", paddingTop: 12 }}>
        <strong style={{ fontSize: ".86rem" }}>קישור למטרות־על מאושרות</strong>
        {overarchingGoals.length ? <div style={{ display: "grid", gap: 6 }}>
          {overarchingGoals.map((goal) => {
            const linked = row.linkedGoalIds ?? [];
            const checked = linked.includes(goal.id);
            return <label key={goal.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: ".85rem", opacity: goal.status === "פעילה" ? 1 : .74 }}>
              <input type="checkbox" checked={checked} disabled={disabled} data-testid={`checkbox-overarching-goal-${goal.id}`} onChange={(event) => onChange(updateRepeatRow(content, section.section_id, row.id, (current) => ({
                ...current,
                linkedGoalIds: event.target.checked
                  ? [...new Set([...(current.linkedGoalIds ?? []), goal.id])]
                  : (current.linkedGoalIds ?? []).filter((id) => id !== goal.id),
              })))} />
              <span>{goal.label}{goal.status !== "פעילה" && <small style={{ display: "block", color: "hsl(var(--muted-foreground))" }}>מטרה {goal.status}</small>}</span>
            </label>;
          })}
        </div> : <p className="page-subtitle" style={{ margin: 0, fontSize: ".82rem" }}>אין מטרות־על מאושרות לשנה הזו. מנהל/ת הארגון יכול/ה להגדיר ולאשר אותן בלשונית מטרות־על.</p>}
      </div>}
    </div>)}
    <details>
      <summary style={{ color: "hsl(var(--muted-foreground))", fontSize: ".82rem", cursor: "pointer" }}>{content.sectionNotes?.[section.section_id]?.trim() ? "עריכת הערת הסעיף" : "הערה לסעיף (רשות)"}</summary>
      <textarea className="input" rows={2} value={content.sectionNotes?.[section.section_id] ?? ""} disabled={disabled}
        onChange={(event) => onChange({ ...content, sectionNotes: { ...(content.sectionNotes ?? {}), [section.section_id]: event.target.value } })}
        aria-label={`הערה: ${section.section_title}`} style={{ marginTop: 7 }} />
    </details>
  </section>;
}

function PlanEditor({
  type,
  childName,
  schoolYear,
  periodLabel: currentPeriodLabel,
  profession,
  document,
  overarchingGoals,
  canCreate,
  onSave,
  onDownload,
  onCancel,
}: {
  type: EditableDocumentType;
  childName: string;
  schoolYear: string;
  periodLabel: string;
  profession: string;
  document: OrganizationPlanDocumentRecord | null;
  overarchingGoals: OverarchingGoalOption[];
  canCreate: boolean;
  onSave: (content: PlanDocumentContent, status: "draft" | "submitted", expectedVersion: number) => Promise<void>;
  onDownload: (documentId: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [content, setContent] = useState<PlanDocumentContent>(() => document?.content ?? emptyContent(type, profession));
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const schema = organizationPlanSchemas[type];
  const editable = document ? document.canEdit : canCreate;

  useEffect(() => {
    setContent(document?.content ?? emptyContent(type, profession));
    setError(null);
  }, [document?.id, document?.version, type, profession]);

  const save = async (event: { preventDefault: () => void }, status: "draft" | "submitted") => {
    event.preventDefault();
    if (!editable || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(content, status, document?.version ?? 0);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "שמירת התוכנית נכשלה");
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (!document || type !== "tachi_inclusion_plan" || downloading) return;
    setDownloading(true);
    setError(null);
    try {
      await onDownload(document.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "הורדת מסמך התח״י נכשלה");
    } finally {
      setDownloading(false);
    }
  };

  return <form onSubmit={(event) => void save(event, "draft")} style={{ display: "grid", gap: 13 }}>
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
      <div>
        <h3 className="section-title" style={{ margin: 0, fontSize: "1.08rem" }}>{schema.title}</h3>
        <p className="page-subtitle" style={{ margin: "5px 0 0", maxWidth: 760 }}>{schema.purpose}</p>
        <p className="page-subtitle" style={{ margin: "6px 0 0", fontSize: ".8rem" }}>עבור {childName} · גרסה {document?.version ?? 0}</p>
      </div>
      {document && <span className={`chip ${document.status === "submitted" ? "chip-teal" : "chip-sand"}`}>{document.status === "submitted"
        ? type === "child_overarching_goals" ? "מאושרות לצוות" : "הוגש לבדיקה"
        : "טיוטה"}</span>}
    </div>
    <details className="plan-guidance">
      <summary><ChevronDown size={15} />עקרונות המילוי</summary>
      <ul>{schema.instructions.map((instruction) => <li key={instruction}>{instruction}</li>)}</ul>
    </details>
    {schema.sections.map((section) => <PlanSection key={section.section_id} section={section} content={content} overarchingGoals={overarchingGoals} disabled={!editable} onChange={setContent} />)}
    {error && <p role="alert" style={{ color: "hsl(0 65% 48%)", margin: 0 }}>{error}</p>}
    <div className="plan-document-actions">
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewOpen(true)}>
        <Eye size={15} /> תצוגה מקדימה
      </button>
      {type === "tachi_inclusion_plan" && document && <button type="button" className="btn btn-secondary btn-sm" disabled={downloading} onClick={() => void download()}>
        <Download size={15} />{downloading ? "מכין Word..." : "הורדת Word"}
      </button>}
      {editable && <>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>ביטול</button>
        <button type="submit" className="btn btn-secondary" disabled={busy}><Check size={15} />{busy ? "שומר..." : "שמירת טיוטה"}</button>
        {document?.status !== "submitted" && <button type="button" className="btn btn-primary" disabled={busy} onClick={(event) => void save(event, "submitted")}><Send size={15} />{busy ? "שומר..." : type === "child_overarching_goals" ? "אישור ושיתוף עם הצוות" : "שליחה לבדיקה"}</button>}
      </>}
    </div>
    {!editable && <p className="page-subtitle" style={{ margin: 0 }}>המסמך לקריאה בלבד. עריכה זמינה למחבר/ת בטיוטה או למנהל/ת הארגון בתח״י.</p>}
    {previewOpen && <PlanDocumentPreview
      type={type}
      content={content}
      childName={childName}
      schoolYear={schoolYear}
      period={currentPeriodLabel}
      status={document?.status ?? "unsaved"}
      version={document?.version}
      authorName={document?.authorName ?? profession}
      overarchingGoals={overarchingGoals}
      onClose={() => setPreviewOpen(false)}
    />}
  </form>;
}

export function OrganizationPlanDocumentsPanel({
  childId,
  childName,
  profession,
  currentUserId,
  isManager,
  canCreate,
  ecologicalAvailable,
  initialEducationalSettingType = null,
  onOpenEcological,
}: {
  childId: string;
  childName: string;
  profession: string;
  currentUserId: string;
  isManager: boolean;
  canCreate: boolean;
  ecologicalAvailable: boolean;
  initialEducationalSettingType?: EducationalSettingType | null;
  onOpenEcological: () => void;
}) {
  const [documents, setDocuments] = useState<OrganizationPlanDocumentRecord[]>([]);
  const [professionKey, setProfessionKey] = useState<string | null>(null);
  const [childSettings, setChildSettings] = useState<ChildSettingRecord[]>([]);
  const [year, setYear] = useState(defaultSchoolYear);
  const [period, setPeriod] = useState<Period>("beginning");
  const [type, setType] = useState<EditableDocumentType>("individual_discipline_tala");
  const [selectedId, setSelectedId] = useState("");
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const result = await listOrganizationPlanDocuments(childId);
      setDocuments(result.documents ?? []);
      setProfessionKey(result.professionKey ?? null);
      setChildSettings(result.childSettings ?? []);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "לא ניתן לטעון את התוכניות");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [childId, initialEducationalSettingType]);

  const currentDocuments = useMemo(() => documents.filter((document) =>
    document.documentType === type
      && document.schoolYear === year
      && (type === "child_overarching_goals" || document.period === period)
      && (type !== "individual_discipline_tala" || !professionKey || document.disciplineKey === professionKey),
  ), [documents, type, year, period, professionKey]);

  useEffect(() => {
    if (creating) return;
    const selected = currentDocuments.find((document) => document.id === selectedId);
    if (selected) return;
    const ownDocument = currentDocuments.find((document) => document.authorId === currentUserId);
    setSelectedId((ownDocument ?? currentDocuments[0])?.id ?? "");
  }, [currentDocuments, selectedId, currentUserId, creating]);

  const selectedDocument = currentDocuments.find((document) => document.id === selectedId) ?? null;
  const settingType = childSettings.find((setting) => setting.schoolYear === year)?.settingType
    ?? (year === defaultSchoolYear() ? initialEducationalSettingType : null);
  const settingDetails = getEducationalSetting(settingType);
  const planFamily = getEducationalPlanFamily(settingType);
  const approvedGoalsDocument = documents.find((document) =>
    document.documentType === "child_overarching_goals"
      && document.schoolYear === year
      && document.status === "submitted",
  );
  const overarchingGoals = extractOverarchingGoals(approvedGoalsDocument);
  const currentUserHasProfession = Boolean(professionKey && profession.trim());
  const isTachiLead = isManager || /גננת|מחנכת|חינוך מיוחד|הוראה מותאמת|kindergarten_teacher/i.test(profession);
  const canStart = type === "child_overarching_goals"
    ? canCreate && isManager
    : type === "individual_discipline_tala"
      ? canCreate && currentUserHasProfession
      : canCreate && isTachiLead && planFamily === "tachi" && Boolean(settingType);

  const save = async (content: PlanDocumentContent, status: "draft" | "submitted", expectedVersion: number) => {
    const result = await saveOrganizationPlanDocument(childId, {
      documentType: type,
      schoolYear: year,
      period: type === "child_overarching_goals" ? "beginning" : period,
      expectedVersion,
      status,
      content,
    });
    setCreating(false);
    setSelectedId(result.document.id);
    await load();
  };

  const download = async (documentId: string) => {
    await downloadOrganizationTachiDocx(childId, documentId);
  };

  const changeType = (next: EditableDocumentType) => {
    setType(next);
    setCreating(false);
    setSelectedId("");
  };

  return <section className="card organization-plans-card" style={{ padding: 20, marginTop: 18 }} data-testid="organization-plan-documents">
    <div className="section-head">
      <div>
        <h2 className="section-title">תוכניות חינוכיות</h2>
        <p className="page-subtitle" style={{ fontSize: ".84rem", marginTop: 4 }}>כל סוג תוכנית נשמר בנפרד, לפי הילד/ה, התקופה והמקצוע.</p>
      </div>
      <BookOpenCheck size={21} style={{ color: "hsl(var(--primary))" }} />
    </div>
    <div className="organization-plan-type-tabs" role="group" aria-label="סוג התוכנית">
      <button type="button" aria-pressed={type === "individual_discipline_tala"} onClick={() => changeType("individual_discipline_tala")} data-testid="tab-individual-plan">
        <FileText size={17} /><span>תל״א אישית</span><small>מסמך נפרד לכל מקצוע</small>
      </button>
      <button type="button" aria-pressed={type === "child_overarching_goals"} onClick={() => changeType("child_overarching_goals")} data-testid="tab-overarching-goals">
        <Target size={17} /><span>מטרות־על</span><small>{isManager ? "ניסוח ואישור מנהלת" : "כיוונים שאושרו לילד/ה"}</small>
      </button>
      {planFamily === "tala_shared" && isPrimaryPlanSchemaAvailable(settingType) && <button type="button" aria-pressed={false} onClick={onOpenEcological} disabled={!ecologicalAvailable} data-testid="tab-ecological-plan">
        <ClipboardList size={17} /><span>תל״א משותפת</span><small>{ecologicalAvailable ? "התוכנית הראשית של המסגרת" : "לא זמינה בארגון"}</small>
      </button>}
      {planFamily === "tachi" && <button type="button" aria-pressed={type === "tachi_inclusion_plan"} onClick={() => changeType("tachi_inclusion_plan")} data-testid="tab-tachi-plan">
        <BookOpenCheck size={17} /><span>תח״י</span><small>מסגרת חינוך רגילה</small>
      </button>}
    </div>

    {!settingType && <div className="plan-info" role="status">לא הוגדרה מסגרת לילד/ה לשנה הזו. מנהל/ת הארגון צריך/ה לשייך מסגרת לפני יצירת תוכנית ראשית.</div>}
    {settingType && settingDetails && !isPrimaryPlanSchemaAvailable(settingType) && <div className="plan-info" role="status">
      המסגרת הוגדרה: {settingDetails.label}. התוכנית הראשית ({settingDetails.default_document_type}) דורשת שאלון או preset סביבתי ייעודי ב־JSON שעדיין לא הוגדר. אפשר להמשיך בתל״א האישית של כל מטפל/ת ובמטרות־העל.
    </div>}
    {type === "individual_discipline_tala" && !currentUserHasProfession && <div className="plan-info" role="status">כדי ליצור תל״א אישית, מנהל/ת הארגון צריך/ה להגדיר לך מקצוע או תפקיד גננת בארגון.</div>}
    {type === "tachi_inclusion_plan" && !isTachiLead && <div className="plan-info" role="status">תח״י נכתבת בהובלת מנהל/ת הארגון או מחנכת/גננת שהוגדרה בארגון.</div>}
    {loading ? <p className="page-subtitle" style={{ display: "flex", gap: 8, alignItems: "center" }}><LoaderCircle size={16} className="spin" />טוען תוכניות…</p>
      : error ? <div role="alert" className="plan-error">{error}<button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>ניסיון חוזר</button></div>
      : <>
        <div className="organization-plan-period">
          <label>שנת לימודים<input className="input" value={year} onChange={(event) => { setYear(event.target.value); setCreating(false); }} maxLength={30} /></label>
          {type !== "child_overarching_goals" && <label>תקופה<select className="select" value={period} onChange={(event) => { setPeriod(event.target.value as Period); setCreating(false); }}>
              {PERIODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select></label>}
        </div>
        {currentDocuments.length > 1 && <label className="organization-plan-doc-select">{type === "child_overarching_goals" ? `מטרות־על לשנת ${year}` : `מסמך לשנת ${year} · ${periodLabel(period)}`}
          <select className="select" value={selectedDocument?.id ?? ""} onChange={(event) => { setSelectedId(event.target.value); setCreating(false); }}>
            {currentDocuments.map((document) => <option key={document.id} value={document.id}>
              {document.authorName || (document.authorId === currentUserId ? "אני" : "איש/ת צוות")} · גרסה {document.version} · {document.status === "submitted" ? "נשלח לבדיקה" : "טיוטה"}
            </option>)}
          </select>
        </label>}
        {!selectedDocument && !creating && currentDocuments.length === 0 && <div className="plan-info">{type === "child_overarching_goals"
          ? isManager ? "עדיין לא הוגדרו מטרות־על לשנה הזו. אפשר לנסח אותן כאן ולאשר אותן לצוות." : "עדיין לא אושרו מטרות־על לשנה הזו."
          : "אין עדיין מסמך לסוג ולתקופה שבחרת."}</div>}
        {!creating && selectedDocument && <PlanEditor key={`${selectedDocument.id}:${selectedDocument.version}`} type={type} childName={childName} profession={profession} document={selectedDocument} overarchingGoals={overarchingGoals} canCreate={canStart}
          schoolYear={year} periodLabel={periodLabel(period)} onSave={save} onDownload={download} onCancel={() => setSelectedId("")} />}
        {creating && <PlanEditor key={`new:${type}:${year}:${period}`} type={type} childName={childName} profession={profession} document={null} overarchingGoals={overarchingGoals} canCreate={canStart}
          schoolYear={year} periodLabel={periodLabel(period)} onSave={save} onDownload={download} onCancel={() => setCreating(false)} />}
        {canStart && !creating && (!selectedDocument || (type === "individual_discipline_tala" && !currentDocuments.some((document) => document.authorId === currentUserId))) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setCreating(true); setSelectedId(""); }} data-testid="button-new-plan-document"><Plus size={15} />{type === "individual_discipline_tala" ? "יצירת תל״א אישית שלי" : type === "child_overarching_goals" ? "הגדרת מטרות־על" : "יצירת תח״י"}</button>}
        {type === "individual_discipline_tala" && isManager && currentDocuments.length > 0 && currentDocuments.every((document) => document.authorId !== currentUserId) && <p className="page-subtitle" style={{ fontSize: ".8rem", margin: 0 }}>המסמכים של אנשי המקצוע נשארים נפרדים; המנהלת יכולה לעיין בהם אך לא לערוך בשם המחבר/ת.</p>}
      </>}
  </section>;
}
