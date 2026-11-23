import React, { useEffect } from "react";
import {
  isRepeatSection,
  isNestedSection,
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
  teamMembers = [],
}: {
  field: PlanFieldSchema;
  values: Record<string, unknown>;
  notes?: Record<string, unknown>;
  teamMembers?: Array<{ id: string; name: string }>;
}) {
  const rawValue = values[field.id];
  const value = field.type === "team_member_select" && typeof rawValue === "string"
    ? teamMembers.find((member) => member.id === rawValue)?.name ?? (rawValue ? "אחראי/ת מהצוות" : "")
    : valueText(rawValue);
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
  teamMembers = [],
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
  teamMembers?: Array<{ id: string; name: string }>;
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
          <img src="/favicon.png?v=stepup-heart-v2" alt="StepUp" />
          <span>StepUp</span>
        </header>
        {type === "tachi_inclusion_plan" && <aside role="note" data-testid="tachi-preview-privacy-notice" dir="rtl" className="plan-preview-note">
          מומלץ להשתמש בראשי תיבות או בקוד מזהה בלבד, ללא שם מלא או מספר תעודת זהות.
        </aside>}
        <h1>{schema.title}</h1>
        <p className="plan-preview-purpose">{schema.purpose}</p>
        <div className="plan-preview-metadata">
          <div><strong>ילד/ה</strong><span>{childName}</span></div>
          <div><strong>שנת לימודים</strong><span>{schoolYear}</span></div>
          <div><strong>תקופה</strong><span>{period}</span></div>
          <div><strong>סטטוס</strong><span>{statusLabel}</span></div>
          {authorName && <div><strong>נערך על ידי</strong><span>{authorName}</span></div>}
        </div>
        {schema.sections.filter((section) => !isNestedSection(section)).map((section) => {
          if (!isRepeatSection(section)) {
            return <section className="plan-preview-section" key={section.section_id}>
              <h2>{section.section_title}</h2>
              <div className="plan-preview-fields">
                {section.fields.filter((field) => !field.legacy || Boolean(content.values[field.id])).map((field) => <FieldValue key={field.id} field={field} values={content.values} notes={content.fieldNotes} teamMembers={teamMembers} />)}
              </div>
              {valueText(content.sectionNotes?.[section.section_id]) && <p className="plan-preview-note">
                הערת סעיף: {valueText(content.sectionNotes?.[section.section_id])}
              </p>}
            </section>;
          }
          const rows = content.repeatSections?.[section.section_id] ?? [];
          const nestedSection = schema.sections.find((nested) => nested.nested_under === section.section_id);
          return <section className="plan-preview-section" key={section.section_id}>
            <h2>{section.section_title}</h2>
            {!rows.length && <p className="plan-preview-missing">עדיין לא נוספו פריטים בסעיף זה.</p>}
            {rows.map((row, index) => <div className="plan-preview-repeat" key={row.id}>
              <h3>{section.section_id === "functional_profile"
                ? String(row.values.functional_domain || `תחום ${index + 1}`)
                : `מטרה ${index + 1}`}</h3>
              <div className="plan-preview-fields">
                {section.fields.filter((field) => !field.legacy || Boolean(row.values[field.id])).map((field) => <FieldValue key={field.id} field={field} values={row.values} notes={row.fieldNotes} teamMembers={teamMembers} />)}
              </div>
              {nestedSection && row.objectives?.length ? <section className="plan-preview-nested-objectives">
                <h4>{nestedSection.section_title}</h4>
                {row.objectives.map((objective, objectiveIndex) => <div className="plan-preview-repeat" key={objective.id}>
                  <h5>יעד קצר {objectiveIndex + 1}</h5>
                  <div className="plan-preview-fields">
                    {nestedSection.fields.map((field) => <FieldValue key={field.id} field={field} values={objective.values} notes={objective.fieldNotes} teamMembers={teamMembers} />)}
                  </div>
                </div>)}
              </section> : null}
              {row.linkedGoalIds?.length ? <p className="plan-preview-note">
                מטרות־על מקושרות: {row.linkedGoalIds.map((id) => overarchingGoals.find((goal) => goal.id === id)?.label).filter(Boolean).join(" · ") || "הקישורים נשמרו"}
              </p> : null}
            </div>)}
            {valueText(content.sectionNotes?.[section.section_id]) && <p className="plan-preview-note">
              הערת סעיף: {valueText(content.sectionNotes?.[section.section_id])}
            </p>}
          </section>;
        })}
        <footer className="plan-preview-footer">
          {type === "tachi_inclusion_plan" && <p role="note" data-testid="tachi-preview-ai-disclaimer" dir="rtl">התוכן המופק באמצעות כלי ה-AI של STEPUP נועד לשמש ככלי עזר מקצועי בלבד ואינו מחליף שיקול דעת פדגוגי או טיפולי של איש המקצוע. האחריות לבדיקת התוכן ואישורו הסופי חלה על המשתמש. הנתונים מעובדים לצורך הפקת המסמך בלבד ואינם משמשים לאימון מודלי בינה מלאכותית ציבוריים.</p>}
          <p>המסמך מבוסס על מידע שנשמר במערכת. אין בו חתימה דיגיטלית או קביעה אוטומטית של זכאות.</p>
        </footer>
      </article>
    </section>
  </div>;
}
