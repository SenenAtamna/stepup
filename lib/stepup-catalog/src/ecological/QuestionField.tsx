import { useState, type ReactNode } from "react";
import type { EcoField } from "../ecological-types";
import { MAX_LONG, MAX_SHORT } from "./util";
import { adaptEcologicalTextForAge } from "../ecological-output-guidance";

type Value = string | string[] | undefined;

export function QuestionField({ field, value, note, onChange, onNoteChange, testPrefix, childAge, settingType }: {
  field: EcoField;
  value: Value;
  note: string;
  onChange: (value: string | string[]) => void;
  onNoteChange: (note: string) => void;
  testPrefix: string;
  childAge?: number | null;
  settingType?: string;
}) {
  const [noteOpen, setNoteOpen] = useState(Boolean(note));
  const id = `${testPrefix}-${field.id}`;
  const options = field.options || [];
  const exclusive = new Set(field.exclusive_options || []);
  const selected = Array.isArray(value) ? value : value ? [value] : [];

  const toggleMulti = (option: string) => {
    if (selected.includes(option)) return onChange(selected.filter((o) => o !== option));
    if (exclusive.has(option)) return onChange([option]);
    onChange([...selected.filter((o) => !exclusive.has(o)), option]);
  };

  let control: ReactNode;
  if (field.dynamic_options) {
    control = <p className="eco-alert eco-alert-warn" data-testid={`status-dynamic-${id}`}>
      לשדה זה אין עדיין אפשרויות מאושרות במערכת. אפשר לתעד בהערה למטה.
    </p>;
  } else if (field.type === "single_select" && options.length) {
    control = <div className="eco-row" role="radiogroup" aria-labelledby={`${id}-label`}>
      {options.map((option) => <button key={option} type="button" role="radio" aria-checked={value === option}
        className={`eco-chip${exclusive.has(option) ? " eco-chip-excl" : ""}`}
        onClick={() => onChange(value === option ? "" : option)} data-testid={`option-${id}-${option}`}>{adaptEcologicalTextForAge(option, childAge, settingType)}</button>)}
    </div>;
  } else if (field.type === "multi_select" && options.length) {
    control = <div className="eco-row" role="group" aria-labelledby={`${id}-label`}>
      {options.map((option) => <button key={option} type="button" role="checkbox" aria-checked={selected.includes(option)}
        className={`eco-chip${exclusive.has(option) ? " eco-chip-excl" : ""}`}
        title={exclusive.has(option) ? "אפשרות בלעדית: בחירתה מנקה את שאר הבחירות" : undefined}
        onClick={() => toggleMulti(option)} data-testid={`option-${id}-${option}`}>{adaptEcologicalTextForAge(option, childAge, settingType)}</button>)}
    </div>;
  } else if (field.type === "long_text") {
    control = <textarea id={id} className="eco-textarea" maxLength={MAX_LONG} placeholder={adaptEcologicalTextForAge(field.placeholder || "", childAge, settingType)}
      value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} data-testid={`input-${id}`} />;
  } else {
    const type = field.type === "date" ? "date" : field.type === "time" ? "time" : "text";
    control = <input id={id} type={type} className="eco-input" maxLength={MAX_SHORT} placeholder={adaptEcologicalTextForAge(field.placeholder || "", childAge, settingType)}
      value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} data-testid={`input-${id}`} />;
  }

  const answered = selected.some((s) => s.trim());
  return <div className="eco-field" data-testid={`field-${id}`}>
    <div className="eco-row" style={{ justifyContent: "space-between" }}>
      <label id={`${id}-label`} htmlFor={id} className="eco-label" style={{ margin: 0 }}>
        {adaptEcologicalTextForAge(field.label, childAge, settingType)}{field.required && <span className="eco-req" aria-label="שדה חובה">*</span>}
      </label>
      <span className={`eco-badge${answered ? " eco-badge-ok" : ""}`}>{answered ? "נענה" : "טרם נענה"}</span>
    </div>
    {control}
    {exclusive.size > 0 && field.type === "multi_select" && <p className="eco-muted" style={{ margin: 0 }}>אפשרויות במסגרת מקווקוות הן בלעדיות.</p>}
    <div className="eco-optional-note">
      <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm" style={{ justifySelf: "start" }}
        aria-expanded={noteOpen} aria-controls={`note-${id}`} onClick={() => setNoteOpen((open) => !open)}
        data-testid={`button-note-${id}`}>
        {noteOpen ? "הסתרת הערה" : "+ הוספת הערה / פירוט"}
      </button>
      <textarea id={`note-${id}`} className={`eco-textarea${noteOpen ? "" : " eco-optional-note-collapsed"}`}
        style={{ minHeight: 56 }} maxLength={MAX_LONG} placeholder="הערה לשדה זה"
        aria-hidden={!noteOpen} tabIndex={noteOpen ? 0 : -1} disabled={!noteOpen}
        value={note} onChange={(e) => onNoteChange(e.target.value)} data-testid={`input-note-${id}`} />
    </div>
  </div>;
}
