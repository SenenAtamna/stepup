import React, { useEffect, useState } from "react";
import { Check, LoaderCircle, School, Settings2 } from "lucide-react";
import {
  EDUCATIONAL_SETTINGS,
  getEducationalPlanFamily,
  isPrimaryPlanSchemaAvailable,
  type EducationalSettingType,
} from "@workspace/stepup-catalog/educational-settings";
import { saveChildEducationalSetting, saveOrganizationEducationalSettings } from "@/lib/schoolClinicApi";

function familyLabel(settingType: EducationalSettingType) {
  const family = getEducationalPlanFamily(settingType);
  if (family === "tala_shared") return "תל״א משותפת";
  if (family === "tachi") return "תח״י";
  if (family === "tata_ecological") return "תוכנית טיפול אקולוגית";
  return "תל״א עם שילוב";
}

export function OrganizationEducationalSettingsPanel({
  enabledSettingTypes,
  isManager,
  setupRequired,
  onSaved,
}: {
  enabledSettingTypes: EducationalSettingType[];
  isManager: boolean;
  setupRequired: boolean;
  onSaved: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<EducationalSettingType[]>(enabledSettingTypes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => setSelected(enabledSettingTypes), [enabledSettingTypes]);

  const toggle = (settingType: EducationalSettingType) => {
    setSaved(false);
    setSelected((current) => current.includes(settingType)
      ? current.filter((item) => item !== settingType)
      : [...current, settingType]);
  };

  const save = async () => {
    if (!selected.length || saving) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      await saveOrganizationEducationalSettings(selected);
      await onSaved();
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "לא ניתן לשמור את המסגרות");
    } finally {
      setSaving(false);
    }
  };

  return <section className="card" style={{ padding: 22, marginTop: 18 }} data-testid="organization-educational-settings">
    <div className="section-head">
      <div>
        <h2 className="section-title">סוגי המסגרות בארגון</h2>
        <p className="page-subtitle" style={{ fontSize: ".84rem", marginTop: 4 }}>
          בחרו את המסגרות הקיימות. בהמשך תשייכו לכל ילד/ה מסגרת לשנת לימודים.
        </p>
      </div>
      <Settings2 size={20} style={{ color: "hsl(var(--primary))" }} />
    </div>
    {setupRequired ? <p className="plan-info" role="status">נדרשת הפעלת הגדרת המסגרות במסד הנתונים לפני שניתן לשמור.</p> : <>
      <div style={{ display: "grid", gap: 9, marginTop: 16 }}>
        {EDUCATIONAL_SETTINGS.map((setting) => {
          const checked = selected.includes(setting.id);
          const schemaReady = isPrimaryPlanSchemaAvailable(setting.id);
          return <label key={setting.id} style={{
            display: "flex", alignItems: "flex-start", gap: 11, padding: 12,
            border: "1px solid hsl(var(--border))", borderRadius: 12,
            background: checked ? "hsl(var(--primary) / .045)" : "transparent",
            cursor: isManager ? "pointer" : "default",
          }}>
            <input type="checkbox" checked={checked} disabled={!isManager || saving} onChange={() => toggle(setting.id)} />
            <span style={{ display: "grid", gap: 3 }}>
              <strong>{setting.label}</strong>
              <small className="field-hint">תוכנית ראשית: {familyLabel(setting.id)} · סביבת ברירת מחדל: {setting.default_environments_preset}</small>
              {!schemaReady && <small style={{ color: "hsl(28 78% 38%)" }}>מבנה השאלון הייעודי עדיין לא הוגדר ב־JSON; יצירת התוכנית הראשית תישאר חסומה עד להוספתו.</small>}
            </span>
          </label>;
        })}
      </div>
      {isManager && <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 15, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || !selected.length || selected.length === enabledSettingTypes.length && selected.every((item) => enabledSettingTypes.includes(item))}
          onClick={() => void save()} data-testid="button-save-educational-settings">
          {saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
          {saving ? "שומר..." : "שמירת מסגרות"}
        </button>
        {saved && <span role="status" className="page-subtitle">המסגרות נשמרו.</span>}
      </div>}
      {error && <p role="alert" className="plan-error" style={{ marginTop: 12 }}>{error}</p>}
      {!isManager && <p className="page-subtitle" style={{ marginTop: 12 }}>הגדרת מסגרות זמינה למנהל/ת הארגון בלבד.</p>}
    </>}
  </section>;
}

export function ChildEducationalSettingPanel({
  childId,
  childName,
  schoolYear,
  settingType,
  enabledSettingTypes,
  isManager,
  setupRequired,
  onSaved,
}: {
  childId: string;
  childName: string;
  schoolYear: string;
  settingType: EducationalSettingType | null;
  enabledSettingTypes: EducationalSettingType[];
  isManager: boolean;
  setupRequired: boolean;
  onSaved: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<EducationalSettingType | "">(settingType ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => setSelected(settingType ?? ""), [settingType, schoolYear]);

  const save = async () => {
    if (!selected || saving || !schoolYear) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      await saveChildEducationalSetting(childId, schoolYear, selected);
      await onSaved();
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "לא ניתן לשמור את מסגרת הילד/ה");
    } finally {
      setSaving(false);
    }
  };

  const current = settingType ? EDUCATIONAL_SETTINGS.find((item) => item.id === settingType) : null;
  return <section className="card" style={{ padding: 18, marginTop: 18 }} data-testid="child-educational-setting">
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
      <School size={19} style={{ color: "hsl(var(--primary))", flex: "none", marginTop: 2 }} />
      <div style={{ flex: 1 }}>
        <h2 className="section-title" style={{ fontSize: "1rem" }}>מסגרת לימודית · {schoolYear}</h2>
        {current ? <p className="page-subtitle" style={{ margin: "5px 0 0", fontSize: ".84rem" }}>{current.label} · התוכנית הראשית: {familyLabel(current.id)}</p>
          : <p className="page-subtitle" style={{ margin: "5px 0 0", fontSize: ".84rem" }}>יש להגדיר מסגרת כדי שהמערכת תציג את התוכנית הראשית המתאימה.</p>}
      </div>
    </div>
    {setupRequired ? <p className="plan-info" role="status" style={{ marginTop: 12 }}>נדרשת הפעלת הגדרת המסגרות במסד הנתונים.</p>
      : isManager ? enabledSettingTypes.length ? <div style={{ display: "flex", gap: 9, marginTop: 13, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ flex: "1 1 260px" }}>
          <span className="sr-only">מסגרת עבור {childName}</span>
          <select className="select" value={selected} disabled={saving} onChange={(event) => { setSelected(event.target.value as EducationalSettingType | ""); setSaved(false); }} data-testid="select-child-educational-setting">
            <option value="">בחירת מסגרת</option>
            {enabledSettingTypes.map((id) => {
              const item = EDUCATIONAL_SETTINGS.find((setting) => setting.id === id)!;
              return <option key={id} value={id}>{item.label}</option>;
            })}
          </select>
        </label>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!selected || selected === settingType || saving} onClick={() => void save()} data-testid="button-save-child-educational-setting">
          {saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
          {saving ? "שומר..." : "שמירת מסגרת"}
        </button>
        {saved && <span role="status" className="page-subtitle">המסגרת נשמרה.</span>}
      </div> : <p className="plan-info" role="status" style={{ marginTop: 12 }}>המנהל/ת צריך/ה לבחור תחילה את סוגי המסגרות של הארגון.</p>
        : <p className="page-subtitle" style={{ marginTop: 12 }}>רק מנהל/ת הארגון יכול/ה לשייך מסגרת.</p>}
    {error && <p role="alert" className="plan-error" style={{ marginTop: 10 }}>{error}</p>}
  </section>;
}
