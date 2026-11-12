import { useState } from "react";
import type { EcoEnvironment } from "../ecological-types";
import { errorMessage, MAX_SHORT } from "./util";

export function EnvironmentConfig({ environments, configVersion, onSave }: {
  environments: EcoEnvironment[];
  configVersion: number;
  onSave: (envs: EcoEnvironment[], expectedVersion: number) => Promise<void>;
}) {
  const [rows, setRows] = useState<EcoEnvironment[]>(() => environments.map((e) => ({ ...e })));
  const [dirty, setDirty] = useState(false);
  const [baseVersion, setBaseVersion] = useState(configVersion);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const originalIds = new Set(environments.map((e) => e.id));
  const invalid = rows.some((r) => !r.label.trim());
  const set = (next: EcoEnvironment[]) => { setRows(next); setDirty(true); setSaved(false); };

  return <div className="eco-card" style={{ display: "grid", gap: 10 }} data-testid="eco-environment-config">
    <div className="eco-head">
      <div><h3 className="eco-h3">סביבות הגן</h3><p className="eco-muted" style={{ margin: 0 }}>אפשר לשנות שמות תצוגה. המזהים נשמרים, כך שתצפיות קיימות נשארות מקושרות.</p></div>
      <span className="eco-badge">גרסת הגדרות {configVersion}</span>
    </div>
    {rows.map((r, i) => <div key={r.id} className="eco-row" style={{ flexWrap: "nowrap" }}>
      <input className="eco-input" maxLength={MAX_SHORT} aria-label={`שם סביבה ${r.id}`} value={r.label} onChange={(e) => set(rows.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} data-testid={`input-env-${r.id}`} />
      <span className="eco-muted" style={{ fontFamily: "monospace", fontSize: ".72rem", whiteSpace: "nowrap" }}>{r.id}</span>
      {!originalIds.has(r.id) && <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm eco-btn-danger" onClick={() => set(rows.filter((_, j) => j !== i))} data-testid={`button-remove-env-${r.id}`}>הסרה</button>}
    </div>)}
    <button type="button" className="eco-btn eco-btn-sm" style={{ justifySelf: "start" }} disabled={rows.length >= 30}
      onClick={() => set([...rows, { id: `env_${Date.now().toString(36)}`, label: "" }])} data-testid="button-add-env">הוספת סביבה</button>
    {error && <div className="eco-alert eco-alert-err" role="alert" data-testid="error-config">{error}</div>}
    {configVersion > baseVersion && <div role="alert" className="eco-alert eco-alert-warn">ההגדרות השתנו בחלון אחר.
      <button type="button" className="eco-btn" onClick={() => {
        if (dirty && !window.confirm("לטעון הגדרות עדכניות ולוותר על השינויים המקומיים?")) return;
        setRows(environments.map((env) => ({ ...env }))); setBaseVersion(configVersion); setDirty(false); setError(null);
      }}>טעינת הגדרות עדכניות</button>
    </div>}
    {saved && !dirty && <div className="eco-alert eco-alert-ok" role="status">ההגדרות נשמרו.</div>}
    <div className="eco-row" style={{ justifyContent: "flex-end" }}>
      <button type="button" className="eco-btn eco-btn-primary" disabled={!dirty || invalid || saving} data-testid="button-save-config"
        onClick={async () => { setSaving(true); setError(null); try { await onSave(rows.map((r) => ({ id: r.id, label: r.label.trim() })), baseVersion); setBaseVersion((v) => v + 1); setDirty(false); setSaved(true); } catch (e) { setError(errorMessage(e, "שמירת ההגדרות נכשלה")); } finally { setSaving(false); } }}>
        {saving ? "שומר..." : "שמירת הגדרות"}
      </button>
    </div>
  </div>;
}
