import React, { useState, type FormEvent } from "react";
import { Archive, Check, Pencil, Plus, RotateCcw, X } from "lucide-react";
import type {
  OrganizationClassInput,
  OrganizationClassRecord,
  OrganizationClassUpdate,
} from "@/lib/schoolClinicApi";

type Props = {
  classes: OrganizationClassRecord[];
  setupRequired: boolean;
  onCreate: (value: OrganizationClassInput) => Promise<void>;
  onUpdate: (classId: string, value: OrganizationClassUpdate) => Promise<void>;
};

function ClassFields({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  testId,
}: {
  initial?: OrganizationClassRecord;
  submitLabel: string;
  onSubmit: (value: OrganizationClassInput) => Promise<void>;
  onCancel?: () => void;
  testId: string;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<"class" | "group">(initial?.kind ?? "class");
  const [schoolYear, setSchoolYear] = useState(initial?.schoolYear ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError("יש להזין שם כיתה או קבוצה.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        name: cleanName,
        kind,
        schoolYear: schoolYear.trim() || null,
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "לא ניתן לשמור את הכיתה או הקבוצה.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="class-editor" data-testid={testId}>
      <div className="form-grid">
        <div>
          <label className="field-label" htmlFor={`${testId}-name`}>שם הכיתה או הקבוצה</label>
          <input
            id={`${testId}-name`}
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
            data-testid={`${testId}-name`}
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`${testId}-kind`}>סוג</label>
          <select
            id={`${testId}-kind`}
            className="select"
            value={kind}
            onChange={(event) => setKind(event.target.value as "class" | "group")}
            data-testid={`${testId}-kind`}
          >
            <option value="class">כיתה</option>
            <option value="group">קבוצה</option>
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor={`${testId}-year`}>שנת לימודים (לא חובה)</label>
          <input
            id={`${testId}-year`}
            className="input"
            value={schoolYear}
            onChange={(event) => setSchoolYear(event.target.value)}
            maxLength={30}
            placeholder="למשל: 2026–2027"
            data-testid={`${testId}-year`}
          />
        </div>
      </div>
      {error ? <p role="alert" className="page-subtitle" style={{ color: "hsl(0 65% 48%)" }}>{error}</p> : null}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving} data-testid={`${testId}-save`}>
          <Check size={16} />{saving ? "שומר/ת..." : submitLabel}
        </button>
        {onCancel ? <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving} data-testid={`${testId}-cancel`}><X size={16} />ביטול</button> : null}
      </div>
    </form>
  );
}

export function OrganizationClassesPanel({ classes, setupRequired, onCreate, onUpdate }: Props) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const toggleClass = async (item: OrganizationClassRecord) => {
    setActionError("");
    try {
      await onUpdate(item.id, { isActive: !item.isActive });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "לא ניתן לעדכן את הכיתה או הקבוצה.");
    }
  };

  return (
    <section className="card animate-in delay-1" style={{ padding: 18, marginBottom: 18 }} data-testid="organization-classes-panel">
      <div className="section-head">
        <div>
          <h2 className="section-title">כיתות וקבוצות</h2>
          <p className="page-subtitle" style={{ fontSize: ".84rem", marginTop: 3 }}>
            ניהול שמות הכיתות והקבוצות ושיוך ילדים אליהן.
          </p>
        </div>
        {!setupRequired ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => { setAdding((value) => !value); setEditingId(null); }}
            data-testid="button-add-organization-class"
          >
            <Plus size={16} />הוספת כיתה או קבוצה
          </button>
        ) : null}
      </div>

      {setupRequired ? (
        <p role="status" className="page-subtitle" data-testid="organization-classes-setup-required">
          נדרשת התקנת עדכון הכיתות לפני שניתן לנהל כיתות וקבוצות. פרטי הכיתה הישנים נשארו ללא שינוי.
        </p>
      ) : null}
      {actionError ? <p role="alert" className="page-subtitle" style={{ color: "hsl(0 65% 48%)" }} data-testid="organization-class-action-error">{actionError}</p> : null}

      {adding && !setupRequired ? (
        <ClassFields
          submitLabel="שמירה"
          onSubmit={async (value) => { await onCreate(value); setAdding(false); }}
          onCancel={() => setAdding(false)}
          testId="form-create-organization-class"
        />
      ) : null}

      {!setupRequired && classes.length === 0 ? (
        <p className="page-subtitle" style={{ marginTop: 12 }}>עדיין לא הוגדרו כיתות או קבוצות בארגון.</p>
      ) : null}
      {!setupRequired && classes.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead><tr><th>שם</th><th>סוג</th><th>שנת לימודים</th><th>ילדים משויכים</th><th>מצב</th><th aria-label="פעולות" /></tr></thead>
            <tbody>
              {classes.map((item) => (
                <React.Fragment key={item.id}>
                  <tr data-testid={`row-organization-class-${item.id}`}>
                    <td><strong>{item.name}</strong></td>
                    <td>{item.kind === "group" ? "קבוצה" : "כיתה"}</td>
                    <td>{item.schoolYear || "לא צוין"}</td>
                    <td>{item.childCount}</td>
                    <td>{item.isActive ? "פעילה" : "מאורכבת"}</td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => { setEditingId(editingId === item.id ? null : item.id); setAdding(false); }}
                          aria-label={`עריכת ${item.name}`}
                          data-testid={`button-edit-organization-class-${item.id}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void toggleClass(item)}
                          aria-label={item.isActive ? `ארכוב ${item.name}` : `שחזור ${item.name}`}
                          data-testid={`button-toggle-organization-class-${item.id}`}
                        >
                          {item.isActive ? <Archive size={15} /> : <RotateCcw size={15} />}
                          {item.isActive ? "ארכוב" : "שחזור"}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {editingId === item.id ? (
                    <tr>
                      <td colSpan={6}>
                        <ClassFields
                          initial={item}
                          submitLabel="שמירת שינויים"
                          onSubmit={async (value) => {
                            await onUpdate(item.id, value);
                            setEditingId(null);
                          }}
                          onCancel={() => setEditingId(null)}
                          testId={`form-edit-organization-class-${item.id}`}
                        />
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
