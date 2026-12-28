import { useState, type ReactNode } from "react";
import type { EcoApprovedGoalOption, EcoField } from "../ecological-types";
import { MAX_LONG, MAX_SHORT } from "./util";
import { adaptEcologicalTextForAge } from "../ecological-output-guidance";
import {
  GOAL_WORDING_ADVISORY,
  shouldShowFutureTenseGoalAdvisory,
} from "../goal-wording";

type Value = string | string[] | undefined;

export function QuestionField({ field, value, note, onChange, onNoteChange, testPrefix, childAge, settingType,
  dynamicOptions = [], goalProgressStatuses = {}, onGoalProgressChange }: {
  field: EcoField;
  value: Value;
  note: string;
  onChange: (value: string | string[]) => void;
  onNoteChange: (note: string) => void;
  testPrefix: string;
  childAge?: number | null;
  settingType?: string;
  dynamicOptions?: EcoApprovedGoalOption[];
  goalProgressStatuses?: Record<string, string>;
  onGoalProgressChange?: (goalId: string, status: string) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(Boolean(note));
  const [goalTextWasEdited, setGoalTextWasEdited] = useState(false);
  const id = `${testPrefix}-${field.id}`;
  const isOverarchingGoalField = [
    "annual_goal",
    "long_term_goal",
    "overarching_goal",
    "shared_participation_goal",
  ].includes(field.id);
  const options = field.options || [];
  const exclusive = new Set(field.exclusive_options || []);
  const selected = Array.isArray(value) ? value : value ? [value] : [];
  const handleTextChange = (nextValue: string) => {
    if (isOverarchingGoalField) setGoalTextWasEdited(true);
    onChange(nextValue);
  };
  const teacherRoleGuidance: Record<string, string> = {
    "גננת חינוך מיוחד": "התמקדי בהשתתפות הילד/ה בשגרות הגן ובתמיכות שנצפו בפועל, בלי להסיק מסקנות טיפוליות.",
    "גננת שילוב בגן רגיל": "התמקדי בהשתתפות הילד/ה בפעילויות הגן הרגיל ובתיאום שנעשה עם צוות הגן.",
    "גננת בגן רגיל": "תארי השתתפות בשגרה ובפעילויות הגן; אפשר לציין זיקה לתוכנית הגן בלי להוסיף יעד שלא אושר.",
    "מחנכת/מחנך בכיתה רגילה": "תארו השתתפות בשגרה ובתוכנית הכיתה, ואת ההתאמות שניתנו בפועל.",
    "מחנכת/מחנך בחינוך מיוחד": "תארו השתתפות, תפקוד והתאמות במסגרת הכיתה, לצד הזיקה לתוכנית הכיתתית.",
    "מורת/מורה שילוב": "תארו את התמיכה ואת אופן השתתפות התלמיד/ה בפעילות הכיתתית הרגילה.",
    "גננת שילוב": "תארי את התמיכה ואת אופן השתתפות הילד/ה בפעילות הגן הרגילה.",
  };

  const toggleMulti = (option: string) => {
    if (selected.includes(option)) return onChange(selected.filter((o) => o !== option));
    if (exclusive.has(option)) return onChange([option]);
    onChange([...selected.filter((o) => !exclusive.has(o)), option]);
  };

  let control: ReactNode;
  if (field.dynamic_options) {
    const selectedGoalIds = selected;
    const progressConfig = field.goal_progress_status as { label?: string; options?: readonly string[] } | undefined;
    const progressOptions = progressConfig?.options ?? [];
    control = dynamicOptions.length ? <div style={{ display: "grid", gap: 9 }} data-testid={`dynamic-goals-${id}`}>
      <div className="eco-row" role="group" aria-labelledby={`${id}-label`}>
        {dynamicOptions.map((option) => <button key={option.value} type="button" role="checkbox"
          aria-checked={selectedGoalIds.includes(option.value)} className="eco-chip"
          onClick={() => {
            toggleMulti(option.value);
            if (selectedGoalIds.includes(option.value)) onGoalProgressChange?.(option.value, "");
          }} data-testid={`option-${id}-${option.value}`}>
          {adaptEcologicalTextForAge(option.label, childAge, settingType)}
        </button>)}
      </div>
      {progressOptions.length > 0 && selectedGoalIds.map((goalId) => {
        const option = dynamicOptions.find((entry) => entry.value === goalId);
        if (!option || !onGoalProgressChange) return null;
        return <label key={goalId} className="eco-label" style={{ display: "grid", gap: 5 }}>
          {progressConfig?.label || "הערכת התקדמות"} · {option.label}
          <select className="eco-select" value={goalProgressStatuses[goalId] || ""}
            onChange={(event) => onGoalProgressChange(goalId, event.target.value)}
            data-testid={`goal-progress-${id}-${goalId}`}>
            <option value="">בחירה (רשות)</option>
            {progressOptions.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>;
      })}
    </div> : <p className="eco-muted" data-testid={`status-dynamic-${id}`}>
      אין כרגע יעדים מאושרים זמינים לבחירה. אפשר להמשיך ולשמור את התרומה; ניתן לפרט בהערה או לבחור יעד לאחר אישור תוכנית.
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
      value={typeof value === "string" ? value : ""} onChange={(e) => handleTextChange(e.target.value)} data-testid={`input-${id}`} />;
  } else {
    const type = field.type === "date" ? "date" : field.type === "time" ? "time" : "text";
    control = <input id={id} type={type} className="eco-input" maxLength={MAX_SHORT} placeholder={adaptEcologicalTextForAge(field.placeholder || "", childAge, settingType)}
      value={typeof value === "string" ? value : ""} onChange={(e) => handleTextChange(e.target.value)} data-testid={`input-${id}`} />;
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
    {isOverarchingGoalField && goalTextWasEdited && typeof value === "string"
      && shouldShowFutureTenseGoalAdvisory(value)
      && <p className="eco-muted" role="status" aria-live="polite" data-testid="goal-wording-advisory">{GOAL_WORDING_ADVISORY}</p>}
    {field.id === "teacher_role_subtype" && typeof value === "string" && teacherRoleGuidance[value]
      && <p className="eco-muted" role="note" data-testid="teacher-role-guidance">{teacherRoleGuidance[value]}</p>}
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
