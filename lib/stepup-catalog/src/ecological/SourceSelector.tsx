import { useState } from "react";
import type { EcoContribution, EcoEnvironment } from "../ecological-types";
import { ContributionView } from "./ContributionView";
import { formatTime } from "./util";

export function SourceSelector({ contributions, selected, onChange, environments, domains }: {
  contributions: EcoContribution[];
  selected: string[];
  onChange: (ids: string[]) => void;
  environments: EcoEnvironment[];
  domains: Array<{ id: string; label: string }>;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (contributions.length === 0) {
    return <div className="eco-alert eco-alert-warn" data-testid="empty-contributions">עדיין לא נשמרו תצפיות לתקופה זו. אנשי הצוות המורשים יכולים להזין תצפית בלשונית "התצפית שלי".</div>;
  }
  return <div style={{ display: "grid", gap: 10 }} data-testid="eco-source-selector">
    <p className="eco-muted" style={{ margin: 0 }}>{selected.length} מתוך {contributions.length} תצפיות נבחרו. אף תצפית אינה נבחרת מראש.</p>
    {selected.length > 0 && <button type="button" className="eco-btn eco-btn-sm" onClick={() => onChange([])}>ניקוי בחירת המקורות</button>}
    {contributions.map((c) => {
      const isOn = selected.includes(c.id);
      return <div key={c.id} className="eco-source" data-selected={isOn} data-testid={`source-${c.id}`}>
        <div className="eco-row" style={{ justifyContent: "space-between" }}>
          <label className="eco-row" style={{ cursor: "pointer", fontWeight: 700 }}>
            <input type="checkbox" checked={isOn} onChange={() => onChange(isOn ? selected.filter((id) => id !== c.id) : [...selected, c.id])} data-testid={`checkbox-source-${c.id}`} />
            {c.author_name}<span className="eco-badge">{c.profession}</span>
          </label>
          <span className="eco-muted">גרסה {c.version} · {formatTime(c.created_at)}</span>
        </div>
        <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm" style={{ justifySelf: "start" }} onClick={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))} aria-expanded={Boolean(open[c.id])} data-testid={`button-expand-source-${c.id}`}>
          {open[c.id] ? "הסתרת התשובות" : "הצגת כל התשובות וההערות"}
        </button>
        {open[c.id] && <ContributionView contribution={c} environments={environments} domains={domains} />}
      </div>;
    })}
  </div>;
}
