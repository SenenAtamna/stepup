import React, { useRef, useState } from "react";
import type { EcoInput, EcoPlan, EcoProgressEntry } from "../ecological-types";
import { errorMessage, formatTime } from "./util";
import { adaptEcologicalCandidateForAge, adaptEcologicalTextForAge } from "../ecological-output-guidance";

type ProgressInput = Extract<EcoInput, { action: "progress" }>;
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export function GoalProgress({ plan, entries, onSave }: {
  plan: EcoPlan; entries: EcoProgressEntry[]; onSave: (input: ProgressInput) => Promise<void>;
}) {
  const targets = plan.content.goals.flatMap((goal, goalIndex) => [
    { goalIndex, objectiveIndex: null as number | null, candidateId: goal.candidateId, prefix: `מטרה ${goalIndex + 1}` },
    ...(goal.objectives || []).map((objective, objectiveIndex) => ({
      goalIndex, objectiveIndex, candidateId: objective.candidateId, prefix: `מטרה ${goalIndex + 1}, יעד ${objectiveIndex + 1}`,
    })),
  ]);
  const label = (target: typeof targets[number]) => {
    const candidate = plan.content.candidates.find((item) => item.id === target.candidateId);
    const goal = candidate
      ? adaptEcologicalCandidateForAge(candidate, plan.content.child.age, plan.content.educationalSettingType).goal
      : target.candidateId;
    return `${target.prefix}: ${goal}`;
  };
  const [selected, setSelected] = useState("0");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const retry = useRef<{ fingerprint: string; id: string } | null>(null);
  const pending = useRef(false);
  return <section style={{ marginTop: 16 }} aria-label={`מעקב יעדים לגרסה ${plan.version}`}>
    <h4 className="eco-h3">מעקב יעדים · גרסה {plan.version}</h4>
    <p className="eco-muted">רישומים נפרדים מהתוכנית המאושרת. אין שינוי בתוכנית או הסקת החלטה קלינית אוטומטית. רישום שנשמר אינו ניתן לעריכה; ניתן להוסיף הבהרה ברישום נוסף.</p>
    <form style={{ display: "grid", gap: 10 }} onSubmit={async (event) => {
      event.preventDefault();
      if (pending.current) return;
      const target = targets[Number(selected)];
      if (!target) return;
      const fields = { planId: plan.id, goalIndex: target.goalIndex, objectiveIndex: target.objectiveIndex, observedOn: date, note: note.trim() };
      const fingerprint = JSON.stringify(fields);
      if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, id: crypto.randomUUID() };
      pending.current = true; setSaving(true); setError(null); setSaved(false);
      try {
        await onSave({ action: "progress", entryId: retry.current.id, ...fields });
        setNote(""); retry.current = null; setSaved(true);
      } catch (e) { setError(errorMessage(e, "שמירת המעקב נכשלה. הטקסט נשמר בטופס וניתן לנסות שוב.")); }
      finally { pending.current = false; setSaving(false); }
    }}>
      <label>מטרה או יעד
        <select className="eco-select" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={saving} required>
          {targets.map((target, index) => <option key={index} value={index}>{label(target)}</option>)}
        </select>
      </label>
      <label>תאריך התצפית
        <input className="eco-input" type="date" required value={date} max={today()} disabled={saving} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>תיאור המעקב
        <textarea className="eco-textarea" required maxLength={4000} rows={3} value={note} disabled={saving} onChange={(e) => { setNote(e.target.value); setSaved(false); }} />
      </label>
      <button className="eco-btn eco-btn-primary" type="submit" disabled={saving || !targets.length || !note.trim()}>{saving ? "שומר..." : "הוספת רישום מעקב"}</button>
      {error && <div className="eco-alert eco-alert-err" role="alert">{error}</div>}
      {saved && <p role="status">רישום המעקב נשמר.</p>}
    </form>
    {!entries.length && <p className="eco-muted">טרם נוספו רישומי מעקב לגרסה זו.</p>}
    <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
      {[...entries].sort((a, b) => b.observed_on.localeCompare(a.observed_on) || b.created_at.localeCompare(a.created_at)).map((entry) => {
        const target = targets.find((t) => t.goalIndex === entry.goal_index && t.objectiveIndex === entry.objective_index);
        return <article className="eco-source" key={entry.id}>
          <strong>{target ? label(target) : entry.candidate_id}</strong>
          <p className="eco-muted">{entry.observed_on} · {entry.author_name} · גרסה {entry.plan_version} · נרשם {formatTime(entry.created_at)}</p>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {adaptEcologicalTextForAge(entry.note, plan.content.child.age, plan.content.educationalSettingType)}
          </p>
        </article>;
      })}
    </div>
  </section>;
}
