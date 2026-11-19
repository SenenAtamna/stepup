import React, { useEffect } from "react";
import {
  isRepeatSection,
  organizationPlanSchemas,
  type OrganizationPlanDocumentType,
  type PlanDocumentContent,
  type PlanFieldSchema,
} from "@workspace/stepup-catalog/plan-documents";

function valueText(value: unknown): string {
  if (Array.isArray(value)) return value.map(valueText).filter(Boolean).join(" · ");
  if (typeof value === "number") return String(value);
  return typeof value === "string" ? value.trim() : "";
}

function FieldValue({
  field,
  values,
  notes,
}: {
  field: PlanFieldSchema;
  values: Record<string, unknown>;
  notes?: Record<string, unknown>;
}) {
  const value = valueText(values[field.id]);
  const note = valueText(notes?.[field.id]);
  return <div className="plan-preview-field">
    <strong>{field.label}</strong>
    <p>{value || <span className="plan-preview-missing">לא תועד</span>}</p>
    {note && <small>הערה: {note}</small>}
  </div>;
}

export function PlanDocumentPreview({
  type,
  content,
  childName,
  schoolYear,
  period,
  status,
  version,
  authorName,
  overarchingGoals,
  onClose,
}: {
  type: OrganizationPlanDocumentType;
  content: PlanDocumentContent;
  childName: string;
  schoolYear: string;
  period: string;
  status: "draft" | "submitted" | "approved" | "unsaved";
  version?: number;
  authorName?: string | null;
  overarchingGoals: Array<{ id: string; label: string; status: string }>;
  onClose: () => void;
}) {
  const schema = organizationPlanSchemas[type];
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const statusLabel = status === "approved" ? "אושר מוסדית" : status === "submitted" ? "הוגש לבדיקה" : status === "draft" ? "טיוטה" : "תצוגה לפני שמירה";
  return <div className="plan-preview-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="plan-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="plan-preview-title" dir="rtl">
      <div className="plan-preview-toolbar">
        <div>
          <h2 id="plan-preview-title">תצוגה מקדימה</h2>
          <p>{statusLabel}{version ? ` · גרסה ${version}` : ""}</p>
        </div>
        <div className="plan-preview-toolbar-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>הדפסה / שמירה כ־PDF</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="סגירת התצוגה">סגירה</button>
        </div>
      </div>
      <article className="plan-preview-paper">
        <header className="plan-preview-document-header">
          <img src="/favicon.svg" alt="StepUp" />
          <span>StepUp</span>
        </header>
        <h1>{schema.title}</h1>
        <p className="plan-preview-purpose">{schema.purpose}</p>
        <div className="plan-preview-metadata">
          <div><strong>ילד/ה</strong><span>{childName}</span></div>
          <div><strong>שנת לימודים</strong><span>{schoolYear}</span></div>
          <div><strong>תקופה</strong><span>{period}</span></div>
          <div><strong>סטטוס</strong><span>{statusLabel}</span></div>
          {authorName && <div><strong>נערך על ידי</strong><span>{authorName}</span></div>}
        </div>
        {schema.sections.map((section) => {
          if (!isRepeatSection(section)) {
            return <section className="plan-preview-section" key={section.section_id}>
              <h2>{section.section_title}</h2>
              <div className="plan-preview-fields">
                {section.fields.map((field) => <FieldValue key={field.id} field={field} values={content.values} notes={content.fieldNotes} />)}
              </div>
              {valueText(content.sectionNotes?.[section.section_id]) && <p className="plan-preview-note">
                הערת סעיף: {valueText(content.sectionNotes?.[section.section_id])}
              </p>}
            </section>;
          }
          const rows = content.repeatSections?.[section.section_id] ?? [];
          return <section className="plan-preview-section" key={section.section_id}>
            <h2>{section.section_title}</h2>
            {!rows.length && <p className="plan-preview-missing">עדיין לא נוספו פריטים בסעיף זה.</p>}
            {rows.map((row, index) => <div className="plan-preview-repeat" key={row.id}>
              <h3>יעד {index + 1}</h3>
              <div className="plan-preview-fields">
                {section.fields.map((field) => <FieldValue key={field.id} field={field} values={row.values} notes={row.fieldNotes} />)}
              </div>
              {row.linkedGoalIds?.length ? <p className="plan-preview-note">
                מטרות־על מקושרות: {row.linkedGoalIds.map((id) => overarchingGoals.find((goal) => goal.id === id)?.label).filter(Boolean).join(" · ") || "הקישורים נשמרו"}
              </p> : null}
            </div>)}
            {valueText(content.sectionNotes?.[section.section_id]) && <p className="plan-preview-note">
              הערת סעיף: {valueText(content.sectionNotes?.[section.section_id])}
            </p>}
          </section>;
        })}
        <footer className="plan-preview-footer">המסמך מבוסס על מידע שנשמר במערכת. אין בו חתימה דיגיטלית או קביעה אוטומטית של זכאות.</footer>
      </article>
    </section>
  </div>;
}
