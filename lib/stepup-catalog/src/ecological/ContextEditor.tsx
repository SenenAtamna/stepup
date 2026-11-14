import type { EcoContext } from "../ecological-types";
import { CONTEXT_FIELDS, MAX_LONG, MAX_SHORT } from "./util";
import { adaptEcologicalTextForAge } from "../ecological-output-guidance";

export function ContextEditor({ value, onChange, childAge, settingType }: {
  value: EcoContext;
  onChange: (v: EcoContext) => void;
  childAge?: number | null;
  settingType?: string;
}) {
  return <div className="eco-grid2" data-testid="eco-context-editor">
    {CONTEXT_FIELDS.map((f) => <div key={f.key} style={f.long ? { gridColumn: "1 / -1" } : undefined}>
      <label className="eco-label" htmlFor={`ctx-${f.key}`}>{f.label}</label>
      {f.long
        ? <textarea id={`ctx-${f.key}`} className="eco-textarea" maxLength={MAX_LONG} value={adaptEcologicalTextForAge(value[f.key] || "", childAge, settingType)} onChange={(e) => onChange({ ...value, [f.key]: e.target.value })} data-testid={`input-context-${f.key}`} />
        : <input id={`ctx-${f.key}`} type={f.key === "meetingDate" || f.key === "evaluationDate" ? "date" : "text"} className="eco-input" maxLength={MAX_SHORT} value={adaptEcologicalTextForAge(value[f.key] || "", childAge, settingType)} onChange={(e) => onChange({ ...value, [f.key]: e.target.value })} data-testid={`input-context-${f.key}`} />}
      {f.hint && <p className="eco-muted" style={{ margin: "3px 0 0" }}>{f.hint}</p>}
    </div>)}
  </div>;
}
