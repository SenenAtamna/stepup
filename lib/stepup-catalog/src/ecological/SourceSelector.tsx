import { useState } from "react";
import type { EcoApprovedGoalOption, EcoContribution, EcoEnvironment } from "../ecological-types";
import { ContributionView } from "./ContributionView";
import { formatTime } from "./util";
import { adaptEcologicalTextForAge } from "../ecological-output-guidance";
import { ecologicalProfessionLabel } from "../ecological-plan-layout";

export function SourceSelector({ contributions, selected, onChange, environments, domains, childAge, settingType, goalOptions = [] }: {
  contributions: EcoContribution[];
  selected: string[];
  onChange: (ids: string[]) => void;
  environments: EcoEnvironment[];
  domains: Array<{ id: string; label: string }>;
  childAge?: number | null;
  settingType?: string;
  goalOptions?: EcoApprovedGoalOption[];
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (contributions.length === 0) {
    return <div className="eco-alert eco-alert-warn" data-testid="empty-contributions">
      אין עדיין תצפיות שמורות לילד/ה בתקופה הזו. בקשו מאיש/ת צוות המשויך/ת לילד/ה או מהגננת שהוגדרה לו/לה למלא ולשמור תצפית בלשונית „התצפית שלי”, ואז חזרו לכאן.
    </div>;
  }
  return <div style={{ display: "grid", gap: 10 }} data-testid="eco-source-selector">
    <p className="eco-muted" style={{ margin: 0 }}>{selected.length} מתוך {contributions.length} תצפיות נבחרו. תצפיות אינן נבחרות מראש — יש לבחור במפורש מה ייכלל בתוכנית.</p>
    {selected.length > 0 && <button type="button" className="eco-btn eco-btn-sm" onClick={() => onChange([])}>ניקוי בחירת המקורות</button>}
    {contributions.map((c) => {
      const isOn = selected.includes(c.id);
      return <div key={c.id} className="eco-source" data-selected={isOn} data-testid={`source-${c.id}`}>
        <div className="eco-source-head">
          <label className="eco-source-check">
            <input type="checkbox" checked={isOn} onChange={() => onChange(isOn ? selected.filter((id) => id !== c.id) : [...selected, c.id])} data-testid={`checkbox-source-${c.id}`} />
            {c.author_name}<span className="eco-badge">{adaptEcologicalTextForAge(ecologicalProfessionLabel(c.profession), childAge, settingType)}</span>
          </label>
          <span className="eco-muted eco-source-meta">גרסה {c.version} · {formatTime(c.created_at)}</span>
        </div>
        <button type="button" className="eco-btn eco-btn-ghost eco-btn-sm" style={{ justifySelf: "start" }} onClick={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))} aria-expanded={Boolean(open[c.id])} data-testid={`button-expand-source-${c.id}`}>
          {open[c.id] ? "הסתרת התשובות" : "הצגת כל התשובות וההערות"}
        </button>
        {open[c.id] && <ContributionView contribution={c} environments={environments} domains={domains} childAge={childAge} settingType={settingType} goalOptions={goalOptions} />}
      </div>;
    })}
  </div>;
}
