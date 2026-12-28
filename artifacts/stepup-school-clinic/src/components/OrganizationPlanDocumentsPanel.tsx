import React, { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { BookOpenCheck, Check, ChevronDown, ClipboardList, Download, Eye, FileText, LoaderCircle, Plus, Send, Target, Trash2 } from "lucide-react";
import { GOAL_WORDING_ADVISORY, shouldShowFutureTenseGoalAdvisory } from "@workspace/stepup-catalog/goal-wording";
import {
  isNestedSection,
  isRepeatSection,
  organizationPlanSchemas,
  validatePlanDocumentContent,
  type OrganizationPlanDocumentType,
  type PlanDocumentContent,
  type PlanFieldSchema,
  type PlanNestedRow,
  type PlanSectionSchema,
} from "@workspace/stepup-catalog/plan-documents";
import {
  getEducationalPlanFamily,
  getEducationalSetting,
  isPrimaryPlanSchemaAvailable,
  type ChildActiveTrack,
  type EducationalSettingType,
} from "@workspace/stepup-catalog/educational-settings";
import type { EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { ECO_QUESTIONNAIRES, KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  listOrganizationPlanDocuments,
  saveOrganizationPlanDocument,
  downloadOrganizationPlanDocx,
  getSchoolClinicChildTrackArchive,
  approveOrganizationTachiPlan,
  type OrganizationPlanDocumentRecord,
  type OrganizationTeamContribution,
} from "@/lib/schoolClinicApi";
import { createClinicEcoTransport } from "@/components/EcologicalPanelMount";
import { PlanDocumentPreview } from "./PlanDocumentPreview";

type EditableDocumentType = Exclude<OrganizationPlanDocumentType, "shared_ecological_tala">;
type Period = "beginning" | "mid" | "end";
type OverarchingGoalOption = { id: string; label: string; status: string };
type ChildSettingRecord = { childId: string; schoolYear: string; settingType: EducationalSettingType; updatedAt: string };
type PlanTeamMember = { id: string; name: string; role: string };
type PlanEvidenceSource = { id: string; label: string; text: string; date?: string };
type TachiPracticeSummary = {
  annualGoal: string;
  objective: string;
  count: number;
  lastDate: string;
  lastStatus: string;
  lastNote: string;
};

const TACHI_FUNCTIONAL_DOMAINS = [
  "לימודי",
  "שפתי / תקשורתי",
  "רגשי / התנהגותי",
  "חברתי",
  "מוטורי / חושי",
  "כישורי חיים והתארגנות",
] as const;

function emptyTachiObjective(fields: readonly PlanFieldSchema[] = []): PlanNestedRow {
  return {
    id: crypto.randomUUID(),
    values: Object.fromEntries(fields.map((field) => [field.id, field.type === "multi_select" ? [] : ""])),
  };
}

function withTachiFormDefaults(content: PlanDocumentContent, type: EditableDocumentType): PlanDocumentContent {
  if (type !== "tachi_inclusion_plan") return content;
  const schema = organizationPlanSchemas.tachi_inclusion_plan;
  const profileSchema = schema.sections.find((section) => section.section_id === "functional_profile");
  const goalsSchema = schema.sections.find((section) => section.section_id === "tachi_goals");
  const objectiveSchema = schema.sections.find((section) => section.nested_under === "tachi_goals");
  const repeatSections = { ...(content.repeatSections ?? {}) };
  const existingProfiles = repeatSections.functional_profile ?? [];
  const existingDomains = new Set(existingProfiles.map((row) => row.values.functional_domain));
  repeatSections.functional_profile = [
    ...existingProfiles,
    ...TACHI_FUNCTIONAL_DOMAINS
      .filter((domain) => !existingDomains.has(domain))
      .map((domain) => ({ id: crypto.randomUUID(), values: { functional_domain: domain } })),
  ];
  const goals = repeatSections[goalsSchema?.section_id ?? "tachi_goals"] ?? [];
  repeatSections[goalsSchema?.section_id ?? "tachi_goals"] = goals.map((goal) => {
    const existingObjectives = goal.objectives ?? [];
    const count = objectiveSchema?.repeat_count ?? 3;
    return {
      ...goal,
      objectives: [
        ...existingObjectives.slice(0, count),
        ...Array.from({ length: Math.max(0, count - existingObjectives.length) }, () =>
          emptyTachiObjective(objectiveSchema?.fields ?? [])),
      ],
    };
  });
  if (!profileSchema) return content;
  return { ...content, repeatSections };
}

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "beginning", label: "תחילת שנה" },
  { value: "mid", label: "אמצע שנה" },
  { value: "end", label: "סוף שנה" },
];
const ROLE_DISCIPLINES = [
  { key: "kindergarten_teacher", label: "גננת" },
  { key: "special_education", label: "חינוך מיוחד" },
  { key: "speech_language_therapy", label: "קלינאות תקשורת" },
  { key: "occupational_therapy", label: "ריפוי בעיסוק" },
  { key: "physiotherapy", label: "פיזיותרפיה" },
  { key: "behavior_analysis", label: "ניתוח התנהגות" },
  { key: "emotional_therapy", label: "טיפול רגשי" },
] as const;

function planDemoLabel(content: unknown): string | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const value = content as Record<string, unknown>;
  const values = value.values && typeof value.values === "object" && !Array.isArray(value.values)
    ? value.values as Record<string, unknown>
    : {};
  const label = value.demoLabel ?? value.demo_label ?? values.demoLabel ?? values.demo_label;
  if (typeof label === "string" && label.trim()) return label.trim();
  return value.fictionalDemo === true || values.fictionalDemo === true ? "כל השמות והפרטים במסמך בדיוניים" : null;
}

function formatUpdatedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" }).format(date);
}

function planPeriodLabel(value: string) {
  return PERIODS.find((item) => item.value === value)?.label ?? value;
}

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
  if (type === "tachi_inclusion_plan") {
    return withTachiFormDefaults({ values: {} }, type);
  }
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
  teamMembers = [],
  onValue,
  onNote,
}: {
  field: PlanFieldSchema;
  value: string | number | string[] | undefined;
  note?: string;
  disabled: boolean;
  teamMembers?: PlanTeamMember[];
  onValue: (value: string | number | string[]) => void;
  onNote: (value: string) => void;
}) {
  const normalized = value ?? (field.type === "multi_select" ? [] : "");
  const isOverarchingGoalField = [
    "annual_goal",
    "long_term_goal",
    "overarching_goal",
    "shared_participation_goal",
  ].includes(field.id);
  const [goalTextWasEdited, setGoalTextWasEdited] = useState(false);
  const handleValue = (nextValue: string | number | string[]) => {
    if (isOverarchingGoalField) setGoalTextWasEdited(true);
    onValue(nextValue);
  };
  let control: ReactNode;
  if (field.type === "single_select") {
    control = <select className="select" value={String(normalized)} disabled={disabled} required={field.required} onChange={(event) => handleValue(event.target.value)} aria-label={field.label}>
      <option value="">בחירה</option>
      {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
    </select>;
  } else if (field.type === "team_member_select") {
    control = <select className="select" value={String(normalized)} disabled={disabled} required={field.required}
      onChange={(event) => handleValue(event.target.value)} aria-label={field.label}>
      <option value="">בחירת אחראי/ת</option>
      {teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.role}</option>)}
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
    control = <textarea className="input" rows={3} value={String(normalized)} disabled={disabled} required={field.required} placeholder={field.placeholder} onChange={(event) => handleValue(event.target.value)} aria-label={field.label} />;
  } else {
    control = <input className="input" type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      value={String(normalized)} disabled={disabled} required={field.required}
      min={field.type === "number" ? 0 : undefined} max={field.type === "number" ? 168 : undefined}
      step={field.type === "number" ? 0.25 : undefined} placeholder={field.placeholder}
      onChange={(event) => handleValue(field.type === "number" && event.target.value !== "" ? Number(event.target.value) : event.target.value)}
      aria-label={field.label} />;
  }

  return <div style={{ display: "grid", gap: 7 }}>
    <label style={{ fontWeight: 650, fontSize: ".92rem" }}>{field.label}{field.required && <span aria-hidden="true"> *</span>}</label>
    {control}
    {isOverarchingGoalField && goalTextWasEdited
      && shouldShowFutureTenseGoalAdvisory(String(normalized))
      && <p role="status" aria-live="polite" data-testid="goal-wording-advisory" style={{ margin: 0, color: "hsl(var(--muted-foreground))", fontSize: ".8rem", lineHeight: 1.5 }}>{GOAL_WORDING_ADVISORY}</p>}
    <details>
      <summary style={{ color: "hsl(var(--muted-foreground))", fontSize: ".8rem", cursor: "pointer" }}>{note?.trim() ? "עריכת הערה" : "הוספת הערה (רשות)"}</summary>
      <textarea className="input" rows={2} value={note ?? ""} disabled={disabled} onChange={(event) => onNote(event.target.value)} aria-label={`הערה: ${field.label}`} style={{ marginTop: 7 }} />
    </details>
  </div>;
}

function EvidenceImportPanel({
  content,
  sources,
  disabled,
  onChange,
}: {
  content: PlanDocumentContent;
  sources: PlanEvidenceSource[];
  disabled: boolean;
  onChange: (value: PlanDocumentContent) => void;
}) {
  const [domain, setDomain] = useState<string>(TACHI_FUNCTIONAL_DOMAINS[0]);
  const [target, setTarget] = useState<"strengths" | "support_focus" | "documented_evidence">("documented_evidence");

  const importSource = (source: PlanEvidenceSource) => {
    const row = content.repeatSections?.functional_profile?.find((item) => item.values.functional_domain === domain);
    if (!row) return;
    const existing = row.values[target];
    const provenance = `${source.label}${source.date ? ` · ${source.date}` : ""}: ${source.text}`;
    const lines = typeof existing === "string" ? existing.split("\n").filter(Boolean) : [];
    if (lines.includes(provenance)) return;
    onChange(updateRepeatRow(content, "functional_profile", row.id, (current) => ({
      ...current,
      values: { ...current.values, [target]: [...lines, provenance].join("\n") },
    })));
  };

  return <details className="plan-info" data-testid="tachi-evidence-import">
    <summary style={{ cursor: "pointer", fontWeight: 700 }}>שילוב מידע שכבר תועד בתיק</summary>
    <p className="page-subtitle" style={{ margin: "6px 0 10px", fontSize: ".82rem" }}>המידע מועתק כפי שתועד. בחרי את התחום ואת המקום לשילוב, ובדקי את הניסוח לפני שליחת התוכנית.</p>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginBottom: 10 }}>
      <label className="field-label">תחום תפקוד
        <select className="select" value={domain} disabled={disabled} onChange={(event) => setDomain(event.target.value)}>
          {TACHI_FUNCTIONAL_DOMAINS.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label className="field-label">לשילוב ב־
        <select className="select" value={target} disabled={disabled} onChange={(event) => setTarget(event.target.value as typeof target)}>
          <option value="strengths">מוקדי כוח</option>
          <option value="support_focus">מוקדים לחיזוק</option>
          <option value="documented_evidence">מידע מתועד</option>
        </select>
      </label>
    </div>
    {sources.length ? <div style={{ display: "grid", gap: 7 }}>
      {sources.map((source) => <div key={source.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, padding: 9, borderRadius: 9, background: "hsl(var(--background))" }}>
        <div style={{ minWidth: 0 }}>
          <strong style={{ fontSize: ".84rem" }}>{source.label}{source.date ? ` · ${source.date}` : ""}</strong>
          <p style={{ margin: "3px 0 0", fontSize: ".82rem", whiteSpace: "pre-wrap" }}>{source.text}</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => importSource(source)} aria-label={`הוספת ${source.label} לתחום ${domain}`}>הוספה</button>
      </div>)}
    </div> : <p className="page-subtitle" style={{ margin: 0 }}>לא נמצאו כרגע שאלונים, תיעודים או תצפיות זמינים לשילוב.</p>}
  </details>;
}

function PlanSection({
  section,
  nestedSection,
  content,
  overarchingGoals,
  teamMembers,
  evidenceSources,
  disabled,
  onChange,
}: {
  section: PlanSectionSchema;
  nestedSection?: PlanSectionSchema;
  content: PlanDocumentContent;
  overarchingGoals: OverarchingGoalOption[];
  teamMembers: PlanTeamMember[];
  evidenceSources: PlanEvidenceSource[];
  disabled: boolean;
  onChange: (value: PlanDocumentContent) => void;
}) {
  if (isNestedSection(section)) return null;
  if (!isRepeatSection(section)) {
    return <section id={`organization-plan-section-${section.section_id}`} data-testid={`plan-section-${section.section_id}`} tabIndex={-1}
      style={{ display: "grid", gap: 14, padding: 16, border: "1px solid hsl(var(--border))", borderRadius: 14, background: "hsl(var(--card))" }}>
      <h4 style={{ margin: 0, fontSize: "1rem" }}>{section.section_title}</h4>
      {section.fields.filter((field) => !field.legacy || Boolean(content.values[field.id])).map((field) => <PlanField key={field.id} field={field} value={content.values[field.id]} note={content.fieldNotes?.[field.id]} disabled={disabled} teamMembers={teamMembers}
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
      [section.section_id]: [...rows, {
        id: crypto.randomUUID(),
        values: {},
        ...(nestedSection ? {
          objectives: Array.from({ length: nestedSection.repeat_count ?? 3 }, () => emptyTachiObjective(nestedSection.fields)),
        } : {}),
      }],
    },
  });
  const removeRow = (rowId: string) => onChange({
    ...content,
    repeatSections: {
      ...(content.repeatSections ?? {}),
      [section.section_id]: rows.filter((row) => row.id !== rowId),
    },
  });

  return <section id={`organization-plan-section-${section.section_id}`} data-testid={`plan-section-${section.section_id}`} tabIndex={-1}
    style={{ display: "grid", gap: 12, padding: 16, border: "1px solid hsl(var(--border))", borderRadius: 14, background: "hsl(var(--card))" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
      <h4 style={{ margin: 0, fontSize: "1rem" }}>{section.section_title}</h4>
      {!disabled && !section.fixed_rows && <button type="button" className="btn btn-secondary btn-sm" onClick={addRow} disabled={rows.length >= 20}><Plus size={14} />{section.section_id === "functional_profile" ? "הוספת תחום" : section.section_id === "tachi_goals" ? "הוספת מטרה שנתית" : "הוספת מטרה"}</button>}
    </div>
    {section.section_id === "functional_profile" && evidenceSources.length > 0 && <EvidenceImportPanel content={content} sources={evidenceSources} disabled={disabled} onChange={onChange} />}
    {!rows.length && <p className="page-subtitle" style={{ margin: 0 }}>עדיין לא נוספו מטרות בסעיף הזה.</p>}
    {rows.map((row, index) => <div key={row.id} style={{ display: "grid", gap: 13, padding: 13, borderRadius: 12, background: "hsl(var(--muted) / .35)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <strong>{section.fixed_rows ? String(row.values.functional_domain || `תחום ${index + 1}`) : `מטרה ${index + 1}`}</strong>
        {!disabled && !section.fixed_rows && <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeRow(row.id)} aria-label={`מחיקת מטרה ${index + 1}`}><Trash2 size={15} />הסרה</button>}
      </div>
      {section.fields.filter((field) => !field.legacy || Boolean(row.values[field.id])).map((field) => <PlanField key={field.id} field={field} value={row.values[field.id]} note={row.fieldNotes?.[field.id]} disabled={disabled} teamMembers={teamMembers}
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
      {nestedSection && <div style={{ display: "grid", gap: 10, borderTop: "1px solid hsl(var(--border))", paddingTop: 12 }}>
        <h5 style={{ margin: 0, fontSize: ".94rem" }}>{nestedSection.section_title} · {nestedSection.repeat_count ?? 3}</h5>
        {Array.from({ length: nestedSection.repeat_count ?? 3 }, (_, objectiveIndex) => {
          const objective = row.objectives?.[objectiveIndex];
          if (!objective) return null;
          const updateObjective = (update: (current: PlanNestedRow) => PlanNestedRow) => onChange(updateRepeatRow(
            content,
            section.section_id,
            row.id,
            (current) => {
              const objectives = Array.from({ length: nestedSection.repeat_count ?? 3 }, (_, index) =>
                current.objectives?.[index] ?? emptyTachiObjective(nestedSection.fields));
              objectives[objectiveIndex] = update(objectives[objectiveIndex]);
              return { ...current, objectives };
            },
          ));
          return <section key={objective.id} style={{ display: "grid", gap: 10, padding: 12, borderRadius: 11, background: "hsl(var(--background))", border: "1px solid hsl(var(--border))" }}>
            <strong>יעד קצר {objectiveIndex + 1}</strong>
            {nestedSection.fields.map((field) => <PlanField key={field.id} field={field} value={objective.values[field.id]} note={objective.fieldNotes?.[field.id]} disabled={disabled} teamMembers={teamMembers}
              onValue={(value) => updateObjective((current) => ({ ...current, values: { ...current.values, [field.id]: value } }))}
              onNote={(value) => updateObjective((current) => {
                const fieldNotes = { ...(current.fieldNotes ?? {}) };
                if (value.trim()) fieldNotes[field.id] = value;
                else delete fieldNotes[field.id];
                return { ...current, fieldNotes };
              })} />)}
          </section>;
        })}
      </div>}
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

function buildPlanEvidenceSources({
  clinicalProfiles,
  observations,
  sessions,
  notes,
  teamContributions,
}: {
  clinicalProfiles: Array<{ profession: string; therapistName: string; updatedAt: string; content?: Record<string, unknown> }>;
  observations: Array<{ location: string; date: string; description: string; createdAt: string }>;
  sessions: Array<{ type: string; date: string; note: string; formData?: Record<string, unknown> }>;
  notes: Array<{ authorName?: string; createdAt: string; body: string }>;
  teamContributions: OrganizationTeamContribution[];
}): PlanEvidenceSource[] {
  const sources: PlanEvidenceSource[] = [];
  for (const profile of clinicalProfiles) {
    const content = profile.content;
    if (!content) continue;
    const answers = content.answers && typeof content.answers === "object" && !Array.isArray(content.answers)
      ? Object.values(content.answers as Record<string, unknown>).flatMap((items) => Array.isArray(items) ? items : [])
      : [];
    const notesFromProfile = content.notes && typeof content.notes === "object" && !Array.isArray(content.notes)
      ? Object.values(content.notes as Record<string, unknown>)
      : [];
    const text = [
      content.strengths,
      content.adaptations,
      content.background,
      ...answers,
      ...notesFromProfile,
    ].filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim()).join("\n");
    if (text) sources.push({
      id: `profile-${profile.profession}-${profile.updatedAt}`,
      label: `שאלון מקצועי · ${profile.profession || profile.therapistName}`,
      date: profile.updatedAt,
      text: text.slice(0, 2_000),
    });
  }
  for (const observation of observations) {
    if (observation.description.trim()) sources.push({
      id: `observation-${observation.createdAt}-${observation.location}`,
      label: `תצפית · ${observation.location || "מיקום לא צוין"}`,
      date: observation.date || observation.createdAt,
      text: observation.description.trim().slice(0, 2_000),
    });
  }
  for (const session of sessions) {
    if (session.note.trim()) sources.push({
      id: `session-${session.date}-${session.type}`,
      label: `תיעוד מפגש · ${session.type || "מפגש"}`,
      date: session.date,
      text: session.note.trim().slice(0, 2_000),
    });
  }
  for (const note of notes) {
    if (note.body.trim()) sources.push({
      id: `note-${note.createdAt}-${note.authorName ?? ""}`,
      label: `הערת צוות${note.authorName ? ` · ${note.authorName}` : ""}`,
      date: note.createdAt,
      text: note.body.trim().slice(0, 2_000),
    });
  }
  const questionnaires = Object.values(ECO_QUESTIONNAIRES);
  const defaultEnvironments = new Map(KINDERGARTEN_ENVIRONMENTS.map((environment) => [environment.id, environment.label]));
  const teamRoleLabels: Record<string, string> = {
    kindergarten_teacher: "גננת",
    "גננת": "גננת",
    "גננת חינוך מיוחד": "גננת חינוך מיוחד",
    "גננת שילוב בגן רגיל": "גננת שילוב",
    class_teacher: "מחנכת",
    "מחנכת": "מחנכת",
    "מחנכת/מחנך": "מחנכת",
    "חינוך מיוחד": "צוות חינוך מיוחד",
    occupational_therapist: "ריפוי בעיסוק",
    "ריפוי בעיסוק": "ריפוי בעיסוק",
    speech_language_pathologist: "קלינאות תקשורת",
    "קלינאות תקשורת": "קלינאות תקשורת",
    physical_therapist: "פיזיותרפיה",
    "פיזיותרפיה": "פיזיותרפיה",
    emotional_therapist: "טיפול רגשי",
    "טיפול רגשי": "טיפול רגשי",
    behavior_analyst: "ניתוח התנהגות",
    "ניתוח התנהגות": "ניתוח התנהגות",
  };
  const questionnaireRoleAliases: Record<string, string> = {
    "גננת חינוך מיוחד": "kindergarten_teacher",
    "גננת שילוב בגן רגיל": "kindergarten_teacher",
    "גננת בגן רגיל": "kindergarten_teacher",
    "מחנכת": "class_teacher",
    "מחנך": "class_teacher",
    "חינוך מיוחד": "class_teacher",
    "מורת שילוב": "class_teacher",
    "מורה שילוב": "class_teacher",
  };
  for (const contribution of teamContributions) {
    const professionKey = questionnaireRoleAliases[contribution.profession] || contribution.profession;
    const questionnaire = questionnaires.find((item) =>
      item.profession_key === professionKey || item.profession === contribution.profession);
    const content = contribution.content && typeof contribution.content === "object" ? contribution.content : {};
    const answers = content.answers && typeof content.answers === "object" && !Array.isArray(content.answers)
      ? content.answers as Record<string, unknown> : {};
    const notesByField = content.notes && typeof content.notes === "object" && !Array.isArray(content.notes)
      ? content.notes as Record<string, unknown> : {};
    const environmentAnswers = content.environmentAnswers && typeof content.environmentAnswers === "object"
      && !Array.isArray(content.environmentAnswers) ? content.environmentAnswers as Record<string, unknown> : {};
    const environmentNotes = content.environmentNotes && typeof content.environmentNotes === "object"
      && !Array.isArray(content.environmentNotes) ? content.environmentNotes as Record<string, unknown> : {};
    const goalProgressStatuses = content.goalProgressStatuses && typeof content.goalProgressStatuses === "object"
      && !Array.isArray(content.goalProgressStatuses) ? content.goalProgressStatuses as Record<string, unknown> : {};
    const fieldLabels = new Map((questionnaire?.sections ?? []).flatMap((section) =>
      section.fields.map((field) => [field.id, field.label] as const)));
    const lines: string[] = [];
    const displayGoal = (goalId: string) => contribution.goalLabels[goalId]
      || (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(goalId) ? "מטרה מוסכמת מהתוכנית" : goalId);
    const valueText = (value: unknown) => Array.isArray(value)
      ? value.map((item) => typeof item === "string" ? displayGoal(item) : "").filter(Boolean).join(", ")
      : typeof value === "string" ? displayGoal(value) : "";
    for (const [fieldId, value] of Object.entries(answers)) {
      const text = valueText(value);
      if (text) {
        const statuses = Array.isArray(value)
          ? value.flatMap((goalId) => {
              const status = typeof goalId === "string" ? goalProgressStatuses[goalId] : undefined;
              return typeof status === "string" && typeof goalId === "string" ? [`${displayGoal(goalId)}: ${status}`] : [];
            }).join("; ")
          : "";
        lines.push(`${fieldLabels.get(fieldId) || "פרט מתועד"}: ${text}${statuses ? ` (${statuses})` : ""}`);
      }
      const note = notesByField[fieldId];
      if (typeof note === "string" && note.trim()) lines.push(`הערה — ${fieldLabels.get(fieldId) || "פרט מתועד"}: ${note.trim()}`);
    }
    const repeatSection = questionnaire?.sections.find((section) => section.repeat_for_environments);
    for (const [environmentId, rawAnswers] of Object.entries(environmentAnswers)) {
      if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) continue;
      const environmentLabel = contribution.environmentLabels?.[environmentId]
        || defaultEnvironments.get(environmentId)
        || "סביבה מותאמת";
      for (const [fieldId, value] of Object.entries(rawAnswers as Record<string, unknown>)) {
        const text = valueText(value);
        if (text) lines.push(`${environmentLabel} · ${repeatSection?.fields.find((field) => field.id === fieldId)?.label || "פרט מתועד"}: ${text}`);
        const byEnvironment = environmentNotes[environmentId];
        const note = byEnvironment && typeof byEnvironment === "object" && !Array.isArray(byEnvironment)
          ? (byEnvironment as Record<string, unknown>)[fieldId] : undefined;
        if (typeof note === "string" && note.trim()) lines.push(`${environmentLabel} · הערה: ${note.trim()}`);
      }
    }
    const domainEvidence = content.domainEvidence && typeof content.domainEvidence === "object" && !Array.isArray(content.domainEvidence)
      ? content.domainEvidence as Record<string, unknown> : {};
    for (const evidence of Object.values(domainEvidence)) {
      if (typeof evidence === "string" && evidence.trim()) lines.push(`ראיה תפקודית שנצפתה: ${evidence.trim()}`);
    }
    if (lines.length) sources.push({
      id: `team-contribution-${contribution.id}`,
      label: `תרומת צוות · ${teamRoleLabels[contribution.profession] || "איש/אשת צוות"} · ${contribution.authorName}`,
      date: `${contribution.schoolYear} · ${planPeriodLabel(contribution.period)} · גרסה ${contribution.version}`,
      text: lines.join("\n").slice(0, 4_000),
    });
  }
  return sources.slice(0, 40);
}

function buildTachiPracticeSummary(
  content: PlanDocumentContent,
  sessions: Array<{ date: string; note: string; formData?: Record<string, unknown> }>,
): TachiPracticeSummary[] {
  const counts = new Map<string, TachiPracticeSummary>();
  const goals = content.repeatSections?.tachi_goals ?? [];
  goals.forEach((goal) => {
    const annualGoal = typeof goal.values.annual_goal === "string" ? goal.values.annual_goal.trim() : "";
    for (const objective of goal.objectives ?? []) {
      const description = typeof objective.values.objective === "string" ? objective.values.objective.trim() : "";
      if (!description) continue;
      counts.set(`${annualGoal}\u0000${description}`, {
        annualGoal,
        objective: description,
        count: 0,
        lastDate: "",
        lastStatus: "",
        lastNote: "",
      });
    }
  });

  for (const session of sessions) {
    const formData = session.formData && typeof session.formData === "object" ? session.formData : {};
    const workedGoals = Array.isArray(formData.worked_goals) ? formData.worked_goals : [];
    const countedGoals = new Set<string>();
    for (const value of workedGoals) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const workedGoal = value as Record<string, unknown>;
      const isTachiGoal = workedGoal.source_track === "tachi"
        || (typeof workedGoal.id === "string" && workedGoal.id.startsWith("tachi-"));
      if (typeof workedGoal.id !== "string" || !isTachiGoal) continue;
      const description = typeof workedGoal.description === "string" ? workedGoal.description.trim() : "";
      const parentGoal = typeof workedGoal.parent_goal === "string" ? workedGoal.parent_goal.trim() : "";
      const key = `${parentGoal}\u0000${description}`;
      if (countedGoals.has(key)) continue;
      countedGoals.add(key);
      const current = counts.get(key);
      if (!current) continue;
      current.count += 1;
      if (!current.lastDate || session.date > current.lastDate) {
        current.lastDate = session.date;
        current.lastStatus = typeof workedGoal.status === "string" ? workedGoal.status : "";
        current.lastNote = session.note.trim();
      }
    }
  }
  return [...counts.values()].filter((item) => item.count > 0);
}

function PlanEditor({
  type,
  childName,
  schoolYear,
  periodLabel: currentPeriodLabel,
  profession,
  document,
  overarchingGoals,
  teamMembers,
  evidenceSources,
  sessions,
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
  teamMembers: PlanTeamMember[];
  evidenceSources: PlanEvidenceSource[];
  sessions: Array<{ date: string; note: string; formData?: Record<string, unknown> }>;
  canCreate: boolean;
  onSave: (content: PlanDocumentContent, status: "draft" | "submitted", expectedVersion: number) => Promise<void>;
  onDownload: (documentId: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [content, setContent] = useState<PlanDocumentContent>(() =>
    withTachiFormDefaults(document?.content ?? emptyContent(type, profession), type));
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const schema = organizationPlanSchemas[type];
  const goalsSectionId = type === "individual_discipline_tala"
    ? "discipline_goals"
    : type === "tachi_inclusion_plan"
      ? "tachi_goals"
      : null;
  const editable = document ? document.canEdit : canCreate;
  const tachiPracticeSummary = type === "tachi_inclusion_plan"
    ? buildTachiPracticeSummary(content, sessions)
    : [];

  useEffect(() => {
    setContent(withTachiFormDefaults(document?.content ?? emptyContent(type, profession), type));
    setError(null);
  }, [document?.id, document?.version, type, profession]);

  const save = async (event: { preventDefault: () => void }, status: "draft" | "submitted") => {
    event.preventDefault();
    if (!editable || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (status === "submitted") {
        const validation = validatePlanDocumentContent(type, content, { requireComplete: true });
        if (!validation.ok) {
          setError(validation.error);
          return;
        }
      }
      await onSave(content, status, document?.version ?? 0);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "שמירת התוכנית נכשלה");
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (!document || (type !== "tachi_inclusion_plan" && type !== "individual_discipline_tala") || downloading) return;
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

  const scrollToGoals = () => {
    if (!goalsSectionId) return;
    const target = window.document.getElementById(`organization-plan-section-${goalsSectionId}`);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    target.focus({ preventScroll: true });
  };

  return <form onSubmit={(event) => void save(event, "draft")} style={{ display: "grid", gap: 13 }}>
    {type === "tachi_inclusion_plan" && <>
      <aside role="note" aria-label="הנחיית פרטיות לתלמידים" data-testid="tachi-student-data-privacy-notice" dir="rtl" className="plan-info">
        לשמירה על פרטיות התלמיד בהתאם לחוק הגנת הפרטיות, מומלץ להזין ראשי תיבות או קוד מזהה בלבד (ללא שם מלא או מספר תעודת זהות).
      </aside>
      <aside role="note" aria-label="שקיפות AI ואחריות מקצועית" data-testid="tachi-ai-transparency-disclaimer" dir="rtl" className="plan-info">
        התוכן המופק באמצעות כלי ה-AI של STEPUP נועד לשמש ככלי עזר מקצועי בלבד ואינו מחליף שיקול דעת פדגוגי או טיפולי של איש המקצוע. האחריות לבדיקת התוכן ואישורו הסופי חלה על המשתמש. הנתונים מעובדים לצורך הפקת המסמך בלבד ואינם משמשים לאימון מודלי בינה מלאכותית ציבוריים.
      </aside>
    </>}
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
      <div>
        <h3 className="section-title" style={{ margin: 0, fontSize: "1.08rem" }}>{schema.title}</h3>
        <p className="page-subtitle" style={{ margin: "5px 0 0", maxWidth: 760 }}>{schema.purpose}</p>
        <p className="page-subtitle" style={{ margin: "6px 0 0", fontSize: ".8rem" }}>עבור {childName} · גרסה {document?.version ?? 0}</p>
      </div>
      {document && <span className={`chip ${document.status === "submitted" || document.status === "approved" ? "chip-teal" : "chip-sand"}`}>{document.status === "approved"
        ? "אושר מוסדית"
        : document.status === "submitted"
          ? type === "child_overarching_goals" ? "מאושרות לצוות" : "הוגש לבדיקה"
          : "טיוטה"}</span>}
    </div>
    <details className="plan-guidance">
      <summary><ChevronDown size={15} />עקרונות המילוי</summary>
      <ul>{schema.instructions.map((instruction) => <li key={instruction}>{instruction}</li>)}</ul>
    </details>
    {type === "tachi_inclusion_plan" && <section className="plan-info" data-testid="tachi-practice-summary" style={{ display: "grid", gap: 8 }}>
      <strong>תיעוד תרגול שנצבר ליעדי התח״י</strong>
      <p className="page-subtitle" style={{ margin: 0, fontSize: ".82rem" }}>התיעוד מסייע לצוות בהערכת ביניים או הערכה מסכמת; הוא אינו קובע או ממלא הערכה באופן אוטומטי.</p>
      {tachiPracticeSummary.length ? tachiPracticeSummary.map((item) => <div key={`${item.annualGoal}-${item.objective}`} style={{ padding: 9, borderRadius: 9, background: "hsl(var(--background))" }}>
        <strong style={{ fontSize: ".84rem" }}>{item.objective}</strong>
        {item.annualGoal && <p className="page-subtitle" style={{ margin: "3px 0 0", fontSize: ".78rem" }}>מטרה שנתית: {item.annualGoal}</p>}
        <p className="page-subtitle" style={{ margin: "3px 0 0", fontSize: ".78rem" }}>תועדו {item.count} תרגולים{item.lastDate ? ` · האחרון ב־${item.lastDate}` : ""}{item.lastStatus ? ` · ${item.lastStatus === "achieved" ? "הושג" : item.lastStatus === "not_started" ? "טרם התחיל" : "בתהליך"}` : ""}</p>
        {item.lastNote && <p style={{ margin: "5px 0 0", fontSize: ".82rem", whiteSpace: "pre-wrap" }}>{item.lastNote}</p>}
      </div>) : <p className="page-subtitle" style={{ margin: 0 }}>עדיין אין תיעוד מפגשים המקושר ליעדים אלה.</p>}
    </section>}
    {schema.sections.filter((section) => !isNestedSection(section)).map((section) => <PlanSection
      key={section.section_id}
      section={section}
      nestedSection={schema.sections.find((nested) => nested.nested_under === section.section_id)}
      content={content}
      overarchingGoals={overarchingGoals}
      teamMembers={teamMembers}
      evidenceSources={evidenceSources}
      disabled={!editable}
      onChange={setContent}
    />)}
    {error && <p role="alert" style={{ color: "hsl(0 65% 48%)", margin: 0 }}>{error}</p>}
    <div className="plan-document-actions">
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewOpen(true)}>
        <Eye size={15} /> תצוגה מקדימה
      </button>
      {type === "tachi_inclusion_plan" && document && <button type="button" className="btn btn-secondary btn-sm" disabled={downloading} onClick={() => void download()}>
        <Download size={15} />{downloading ? "מכין Word..." : "הורדת Word"}
      </button>}
      {type === "individual_discipline_tala" && document && <button type="button" className="btn btn-secondary btn-sm" disabled={downloading} onClick={() => void download()}>
        <Download size={15} />{downloading ? "מכין Word..." : "הורדת Word"}
      </button>}
      {document && goalsSectionId && <button type="button" className="btn btn-secondary btn-sm" onClick={scrollToGoals}>
        <Target size={15} />חזרה למטרות ויעדים
      </button>}
      {editable && <>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>ביטול</button>
        <button type="submit" className="btn btn-secondary" disabled={busy}><Check size={15} />{busy ? "שומר..." : "שמירת טיוטה"}</button>
        {document?.status !== "submitted" && <button type="button" className="btn btn-primary" disabled={busy} onClick={(event) => void save(event, "submitted")}><Send size={15} />{busy ? "שומר..." : type === "child_overarching_goals" ? "אישור ושיתוף עם הצוות" : "שליחה לבדיקה"}</button>}
      </>}
    </div>
    {!editable && <p className="page-subtitle" style={{ margin: 0 }}>המסמך לקריאה בלבד. המחנכת או הגננת מובילה את הכתיבה; מנהל/ת הארגון מאשר/ת בנפרד.</p>}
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
      teamMembers={teamMembers}
      onClose={() => setPreviewOpen(false)}
    />}
  </form>;
}

export function OrganizationPlanDocumentsPanel({
  childId,
  childName,
  organizationId,
  profession,
  currentUserId,
  isManager,
  canCreate,
  ecologicalAvailable,
  activeTrack,
  teamMembers = [],
  clinicalProfiles = [],
  observations = [],
  sessions = [],
  notes = [],
  initialEducationalSettingType = null,
  onOpenEcological,
}: {
  childId: string;
  childName: string;
  organizationId?: string;
  profession: string;
  currentUserId: string;
  isManager: boolean;
  canCreate: boolean;
  ecologicalAvailable: boolean;
  activeTrack?: ChildActiveTrack;
  teamMembers?: PlanTeamMember[];
  clinicalProfiles?: Array<{ profession: string; therapistName: string; updatedAt: string; content?: Record<string, unknown> }>;
  observations?: Array<{ location: string; date: string; description: string; createdAt: string }>;
  sessions?: Array<{ type: string; date: string; note: string; formData?: Record<string, unknown> }>;
  notes?: Array<{ authorName?: string; createdAt: string; body: string }>;
  initialEducationalSettingType?: EducationalSettingType | null;
  onOpenEcological: () => void;
}) {
  const [documents, setDocuments] = useState<OrganizationPlanDocumentRecord[]>([]);
  const [teamContributions, setTeamContributions] = useState<OrganizationTeamContribution[]>([]);
  const [trackArchive, setTrackArchive] = useState<Awaited<ReturnType<typeof getSchoolClinicChildTrackArchive>> | null>(null);
  const [professionKey, setProfessionKey] = useState<string | null>(null);
  const [childSettings, setChildSettings] = useState<ChildSettingRecord[]>([]);
  const [year, setYear] = useState(defaultSchoolYear);
  const [period, setPeriod] = useState<Period>("beginning");
  const [type, setType] = useState<EditableDocumentType>("individual_discipline_tala");
  const [selectedId, setSelectedId] = useState("");
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sharedPlans, setSharedPlans] = useState<EcoPlan[]>([]);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [archivePreview, setArchivePreview] = useState<OrganizationPlanDocumentRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const evidenceSources = useMemo(() => buildPlanEvidenceSources({
    clinicalProfiles,
    observations,
    sessions,
    notes,
    teamContributions,
  }), [clinicalProfiles, observations, sessions, notes, teamContributions]);

  const load = async () => {
    setLoading(true);
    try {
      const [result, archive] = await Promise.all([
        listOrganizationPlanDocuments(childId),
        getSchoolClinicChildTrackArchive(childId).catch(() => null),
      ]);
      setDocuments(result.documents ?? []);
      setTeamContributions(result.teamContributions ?? []);
      setProfessionKey(result.professionKey ?? null);
      setChildSettings(result.childSettings ?? []);
      setTrackArchive(archive);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "לא ניתן לטעון את התוכניות");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [childId, initialEducationalSettingType]);

  const settingType = childSettings.find((setting) => setting.schoolYear === year)?.settingType
    ?? (year === defaultSchoolYear() ? initialEducationalSettingType : null);
  const settingDetails = getEducationalSetting(settingType);
  const planFamily = getEducationalPlanFamily(settingType);
  const effectiveTrack = activeTrack ?? (planFamily === "tachi" ? "tachi" : "ecological_tala");
  const sharedPlanAvailable = effectiveTrack === "ecological_tala"
    && ecologicalAvailable
    && Boolean(organizationId)
    && planFamily === "tala_shared"
    && isPrimaryPlanSchemaAvailable(settingType);

  useEffect(() => {
    if (!isManager || !sharedPlanAvailable) {
      setSharedPlans([]);
      setSharedLoading(false);
      return;
    }
    let current = true;
    setSharedLoading(true);
    setDownloadError(null);
    void createClinicEcoTransport(organizationId ?? "", childId).load(year, period)
      .then((workspace) => { if (current) setSharedPlans(workspace.plans ?? []); })
      .catch((failure: unknown) => {
        if (current) {
          setSharedPlans([]);
          setDownloadError(failure instanceof Error ? failure.message : "לא ניתן לטעון את התל״א המשותפת");
        }
      })
      .finally(() => { if (current) setSharedLoading(false); });
    return () => { current = false; };
  }, [childId, organizationId, isManager, sharedPlanAvailable, year, period]);

  const currentDocuments = useMemo(() => documents.filter((document) =>
    !document.archivedAt
      &&
    document.documentType === type
      && document.schoolYear === year
      && (type === "child_overarching_goals" || document.period === period)
      && (type !== "individual_discipline_tala" || isManager || !professionKey || document.disciplineKey === professionKey),
  ), [documents, type, year, period, professionKey, isManager]);

  useEffect(() => {
    if (creating) return;
    const selected = currentDocuments.find((document) => document.id === selectedId);
    if (selected) return;
    const ownDocument = currentDocuments.find((document) => document.authorId === currentUserId);
    setSelectedId((ownDocument ?? currentDocuments[0])?.id ?? "");
  }, [currentDocuments, selectedId, currentUserId, creating]);

  const selectedDocument = currentDocuments.find((document) => document.id === selectedId) ?? null;
  const approvedGoalsDocument = documents.find((document) =>
    document.documentType === "child_overarching_goals"
      && document.schoolYear === year
      && document.status === "submitted",
  );
  const overarchingGoals = extractOverarchingGoals(approvedGoalsDocument);
  const rolePlanDocuments = documents.filter((document) =>
    document.documentType === "individual_discipline_tala"
      && !document.archivedAt
      && document.schoolYear === year
      && document.period === period,
  );
  const roleGroups = [
    ...ROLE_DISCIPLINES.map((role) => ({
      ...role,
      documents: rolePlanDocuments.filter((document) => document.disciplineKey === role.key),
    })),
    ...[...new Set(rolePlanDocuments.map((document) => document.disciplineKey).filter((key): key is string =>
      Boolean(key) && !ROLE_DISCIPLINES.some((role) => role.key === key),
    ))].map((key) => ({
      key,
      label: key.replace(/^custom:/, "").replace(/_/g, " "),
      documents: rolePlanDocuments.filter((document) => document.disciplineKey === key),
    })),
  ];
  const currentUserHasProfession = Boolean(professionKey && profession.trim());
  const isTachiLead = /גננת|מחנכת|חינוך מיוחד|הוראה מותאמת|kindergarten_teacher|class_teacher/i.test(profession);
  const tachiAvailable = effectiveTrack === "tachi" && planFamily === "tachi" && Boolean(settingType);
  const canStart = type === "child_overarching_goals"
    ? canCreate && isManager
    : type === "individual_discipline_tala"
      ? canCreate && currentUserHasProfession
      : canCreate && isTachiLead && effectiveTrack === "tachi" && planFamily === "tachi" && Boolean(settingType);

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
    await downloadOrganizationPlanDocx(childId, documentId);
  };

  const downloadRolePlan = async (document: OrganizationPlanDocumentRecord) => {
    setDownloadBusy(document.id);
    setDownloadError(null);
    try {
      await downloadOrganizationPlanDocx(childId, document.id);
    } catch (failure) {
      setDownloadError(failure instanceof Error ? failure.message : "הורדת מסמך ה־Word נכשלה");
    } finally {
      setDownloadBusy(null);
    }
  };

  const downloadSharedPlan = async (plan: EcoPlan) => {
    setDownloadBusy(plan.id);
    setDownloadError(null);
    try {
      await createClinicEcoTransport(organizationId ?? "", childId).download(plan.id, plan.school_year, plan.period);
    } catch (failure) {
      setDownloadError(failure instanceof Error ? failure.message : "הורדת התל״א המשותפת נכשלה");
    } finally {
      setDownloadBusy(null);
    }
  };

  const approveSelectedTachiPlan = async () => {
    if (!isManager || type !== "tachi_inclusion_plan" || !selectedDocument || selectedDocument.status !== "submitted" || approvalBusy) return;
    setApprovalBusy(true);
    setApprovalError(null);
    try {
      await approveOrganizationTachiPlan(childId, selectedDocument.id);
      await load();
    } catch (failure) {
      setApprovalError(failure instanceof Error ? failure.message : "אישור התח״י נכשל");
    } finally {
      setApprovalBusy(false);
    }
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
      {effectiveTrack === "ecological_tala" && planFamily === "tala_shared" && isPrimaryPlanSchemaAvailable(settingType) && <button type="button" aria-pressed={false} onClick={onOpenEcological} disabled={!ecologicalAvailable} data-testid="tab-ecological-plan">
        <ClipboardList size={17} /><span>תל״א משותפת</span><small>{ecologicalAvailable ? "התוכנית הראשית של המסגרת" : "לא זמינה בארגון"}</small>
      </button>}
      {tachiAvailable && <button type="button" aria-pressed={type === "tachi_inclusion_plan"} onClick={() => changeType("tachi_inclusion_plan")} data-testid="tab-tachi-plan">
        <BookOpenCheck size={17} /><span>תח״י</span><small>מסגרת חינוך רגילה</small>
      </button>}
    </div>
    {isManager && <section className="plan-info" data-testid="manager-plan-downloads" aria-labelledby="manager-plan-downloads-title">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 id="manager-plan-downloads-title" className="section-title" style={{ margin: 0, fontSize: "1rem" }}>הורדת תוכניות הצוות</h3>
          <p className="page-subtitle" style={{ margin: "5px 0 0", fontSize: ".82rem" }}>תוכניות אישיות לכל אחד משבעת התפקידים והתל״א המשותפת לשנה ולתקופה שנבחרו.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenEcological} disabled={!ecologicalAvailable} data-testid="button-open-shared-plan-downloads">
          <ClipboardList size={15} />פתיחת התל״א המשותפת
        </button>
      </div>
      <p className="page-subtitle" style={{ margin: "8px 0 0", fontSize: ".78rem" }}>מסמכים שסומנו כדוגמה בדיונית אינם מסמכי ילד/ה אמיתיים.</p>
      {downloadError && <p role="alert" style={{ margin: "10px 0 0", color: "hsl(0 65% 48%)" }} data-testid="manager-plan-download-error">{downloadError}</p>}
      <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
        {roleGroups.map((group) => <section key={group.key} style={{ border: "1px solid hsl(var(--border))", borderRadius: 12, padding: 12 }} data-testid={`manager-role-plan-group-${group.key}`}>
          <h4 style={{ margin: "0 0 8px", fontSize: ".94rem" }}>{group.label}</h4>
          {group.documents.length ? <div style={{ display: "grid", gap: 8 }}>
            {group.documents.map((document) => {
              const fictionalDemo = planDemoLabel(document.content);
              return <div key={document.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }} data-testid={`manager-role-plan-${document.id}`}>
                <div>
                  <strong>{document.authorName || group.label}</strong>
                  <div className="page-subtitle" style={{ fontSize: ".78rem", marginTop: 2 }}>
                    מקור: {group.label} · {document.schoolYear} · {planPeriodLabel(document.period)} · גרסה {document.version} · עודכן {formatUpdatedAt(document.updatedAt)}
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                    <span className={`chip ${document.status === "submitted" ? "chip-teal" : "chip-sand"}`}>{document.status === "submitted" ? "הוגש לבדיקה" : "טיוטה"}</span>
                    {fictionalDemo && <span className="chip chip-slate" data-testid={`manager-role-plan-demo-${document.id}`}>דוגמה בדיונית · {fictionalDemo}</span>}
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void downloadRolePlan(document)} disabled={downloadBusy === document.id} data-testid={`button-download-manager-role-plan-${document.id}`}>
                  <Download size={15} />{downloadBusy === document.id ? "מכין Word…" : "הורדת Word"}
                </button>
              </div>;
            })}
          </div> : <p className="page-subtitle" style={{ margin: 0, fontSize: ".8rem" }}>טרם נשמרה תוכנית לתפקיד זה בתקופה שנבחרה.</p>}
        </section>)}
      </div>
      <section style={{ border: "1px solid hsl(var(--border))", borderRadius: 12, padding: 12, marginTop: 12 }} data-testid="manager-shared-plan-downloads">
        <h4 style={{ margin: "0 0 8px", fontSize: ".94rem" }}>תל״א משותפת</h4>
        {!sharedPlanAvailable
          ? <p className="page-subtitle" style={{ margin: 0, fontSize: ".8rem" }}>התל״א המשותפת אינה זמינה לשנת הלימודים או למסגרת שנבחרה.</p>
          : sharedLoading
            ? <p className="page-subtitle" role="status" style={{ margin: 0, fontSize: ".8rem" }}>טוען גרסאות שמורות…</p>
            : sharedPlans.length
              ? <div style={{ display: "grid", gap: 9 }}>{sharedPlans.map((plan) => {
                const fictionalDemo = planDemoLabel(plan.content);
                const sources = plan.content.sources.map((source) => `${source.author_name} · ${source.profession}`);
                return <div key={plan.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }} data-testid={`manager-shared-plan-${plan.id}`}>
                  <div>
                    <strong>{plan.author_name} · גרסה {plan.version}</strong>
                    <div className="page-subtitle" style={{ fontSize: ".78rem", marginTop: 2 }}>
                      {plan.school_year} · {planPeriodLabel(plan.period)} · מקורות: {sources.length ? sources.join(" · ") : "לא צוינו מקורות"}
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                      <span className={`chip ${plan.status === "final" ? "chip-teal" : "chip-sand"}`}>{plan.status === "final" ? "סופית ומאושרת" : "טיוטה · לא מאושרת"}</span>
                      {fictionalDemo && <span className="chip chip-slate" data-testid={`manager-shared-plan-demo-${plan.id}`}>דוגמה בדיונית · {fictionalDemo}</span>}
                    </div>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void downloadSharedPlan(plan)} disabled={downloadBusy === plan.id} data-testid={`button-download-manager-shared-plan-${plan.id}`}>
                    <Download size={15} />{downloadBusy === plan.id ? "מכין Word…" : "הורדת Word"}
                  </button>
                </div>;
              })}</div>
              : <p className="page-subtitle" style={{ margin: 0, fontSize: ".8rem" }}>אין עדיין גרסה שמורה לשנה ולתקופה שנבחרו.</p>}
      </section>
    </section>}

    {!settingType && <div className="plan-info" role="status">לא הוגדרה מסגרת לילד/ה לשנה הזו. מנהל/ת הארגון צריך/ה לשייך מסגרת לפני יצירת תוכנית ראשית.</div>}
    {effectiveTrack === "tachi" && !tachiAvailable && <div className="plan-info" role="status">המסלול הוגדר כתח״י, אך המסגרת או שאלון התח״י אינם זמינים עדיין. התל״אות האישיות של אנשי הצוות נשארות זמינות.</div>}
    {effectiveTrack === "ecological_tala" && planFamily === "tachi" && <div className="plan-info" role="status">המסגרת מתאימה לתח״י, אך המסלול הפעיל של הילד/ה הוא תל״א משותפת. ניתן לשנות את המסלול בפרטי הילד/ה.</div>}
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
        {!creating && selectedDocument && <PlanEditor key={`${selectedDocument.id}:${selectedDocument.version}`} type={type} childName={childName} profession={profession} document={selectedDocument} overarchingGoals={overarchingGoals} teamMembers={teamMembers} evidenceSources={evidenceSources} sessions={sessions} canCreate={canStart}
          schoolYear={year} periodLabel={periodLabel(period)} onSave={save} onDownload={download} onCancel={() => setSelectedId("")} />}
        {!creating && selectedDocument?.documentType === "tachi_inclusion_plan" && selectedDocument.status === "submitted" && isManager && <div className="plan-document-actions">
          <p className="page-subtitle" style={{ margin: 0 }}>המחנכת או הגננת הגישה את התח״י. האישור המוסדי יישמר בנפרד מהכתיבה המקצועית.</p>
          <button type="button" className="btn btn-primary" disabled={approvalBusy} onClick={() => void approveSelectedTachiPlan()} data-testid="button-approve-tachi">
            <Check size={15} />{approvalBusy ? "מאשר..." : "אישור מוסדי"}
          </button>
        </div>}
        {approvalError && <p role="alert" className="plan-error" data-testid="tachi-approval-error">{approvalError}</p>}
        {!creating && selectedDocument?.documentType === "tachi_inclusion_plan" && selectedDocument.status === "approved" && <p className="plan-info" role="status" data-testid="tachi-institutional-approval">
          התח״י אושרה מוסדית{selectedDocument.institutionalApprovedAt ? ` בתאריך ${formatUpdatedAt(selectedDocument.institutionalApprovedAt)}` : ""}.
        </p>}
        {creating && <PlanEditor key={`new:${type}:${year}:${period}`} type={type} childName={childName} profession={profession} document={null} overarchingGoals={overarchingGoals} teamMembers={teamMembers} evidenceSources={evidenceSources} sessions={sessions} canCreate={canStart}
          schoolYear={year} periodLabel={periodLabel(period)} onSave={save} onDownload={download} onCancel={() => setCreating(false)} />}
        {canStart && !creating && (!selectedDocument || (type === "individual_discipline_tala" && !currentDocuments.some((document) => document.authorId === currentUserId))) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setCreating(true); setSelectedId(""); }} data-testid="button-new-plan-document"><Plus size={15} />{type === "individual_discipline_tala" ? "יצירת תל״א אישית שלי" : type === "child_overarching_goals" ? "הגדרת מטרות־על" : "יצירת תח״י"}</button>}
        {type === "individual_discipline_tala" && isManager && currentDocuments.length > 0 && currentDocuments.every((document) => document.authorId !== currentUserId) && <p className="page-subtitle" style={{ fontSize: ".8rem", margin: 0 }}>המסמכים של אנשי המקצוע נשארים נפרדים; המנהלת יכולה לעיין בהם אך לא לערוך בשם המחבר/ת.</p>}
      </>}
    {((trackArchive?.documents.length ?? 0) > 0 || (trackArchive?.ecologicalPlans.length ?? 0) > 0) && <section className="plan-info" data-testid="child-track-archive">
      <h3 className="section-title" style={{ margin: "0 0 6px" }}>ארכיון מסלולים קודמים · לקריאה בלבד</h3>
      <p className="page-subtitle" style={{ margin: "0 0 12px", fontSize: ".82rem" }}>המסמכים נשמרו בעת שינוי המסלול. הם אינם ניתנים לעריכה, ותיעודי המפגשים נשארו בתיק.</p>
      <div style={{ display: "grid", gap: 9 }}>
        {(trackArchive?.documents ?? []).map((document) => <div key={document.id} className="card" style={{ padding: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }} data-testid={`archived-plan-${document.id}`}>
          <div>
            <strong>{document.documentType === "tachi_inclusion_plan" ? "תח״י" : document.documentType === "individual_discipline_tala" ? "תל״א אישית" : "מטרות־על"}</strong>
            <div className="page-subtitle" style={{ fontSize: ".78rem", marginTop: 3 }}>{document.schoolYear} · {planPeriodLabel(document.period)} · גרסה {document.version} · נשמר בארכיון {formatUpdatedAt(document.archivedAt)}</div>
            <span className="chip chip-slate">{document.status === "approved" ? "אושר מוסדית" : document.status === "submitted" ? "הוגש לבדיקה" : "טיוטה"}</span>
          </div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
            {document.documentType !== "child_overarching_goals" && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setArchivePreview(document)} data-testid={`button-preview-archive-${document.id}`}><Eye size={14} />צפייה</button>}
            {(isManager || document.authorId === currentUserId) && document.documentType !== "child_overarching_goals" && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void downloadRolePlan(document)} disabled={downloadBusy === document.id} data-testid={`button-download-archive-${document.id}`}><Download size={14} />הורדת Word</button>}
          </div>
        </div>)}
        {(trackArchive?.ecologicalPlans ?? []).map((plan) => {
          const content = plan.content as Record<string, unknown>;
          const goals = Array.isArray(content.goals) ? content.goals as Array<Record<string, unknown>> : [];
          const descriptions = goals.flatMap((goal) => typeof goal.description === "string" && goal.description.trim() ? [goal.description.trim()] : []);
          return <details key={plan.id} className="card" style={{ padding: 12 }} data-testid={`archived-ecological-plan-${plan.id}`}>
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>תל״א משותפת · {plan.schoolYear} · {planPeriodLabel(plan.period)} · גרסה {plan.version} · לקריאה בלבד</summary>
            <p className="page-subtitle" style={{ fontSize: ".78rem" }}>נשמרה בארכיון {formatUpdatedAt(plan.archivedAt)} · {plan.status === "final" ? "אושרה" : "טיוטה"}</p>
            {descriptions.length > 0 && <ul>{descriptions.map((description, index) => <li key={`${plan.id}-${index}`}>{description}</li>)}</ul>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void downloadSharedPlan({
              id: plan.id,
              school_year: plan.schoolYear,
              period: plan.period,
              status: plan.status,
              version: plan.version,
              author_name: plan.authorName,
              created_at: plan.archivedAt,
              content: content as EcoPlan["content"],
            } as EcoPlan)} disabled={downloadBusy === plan.id}>
              <Download size={14} />{downloadBusy === plan.id ? "מכין Word..." : "הורדת Word"}
            </button>
          </details>;
        })}
      </div>
    </section>}
    {archivePreview && <PlanDocumentPreview
      type={archivePreview.documentType as OrganizationPlanDocumentType}
      content={archivePreview.content}
      childName={childName}
      schoolYear={archivePreview.schoolYear}
      period={periodLabel(archivePreview.period)}
      status={archivePreview.status}
      version={archivePreview.version}
      authorName={archivePreview.authorName}
      overarchingGoals={[]}
      onClose={() => setArchivePreview(null)}
    />}
  </section>;
}
