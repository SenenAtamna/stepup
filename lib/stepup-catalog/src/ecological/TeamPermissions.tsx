import { useState } from "react";
import type { EcoWorkspace } from "../ecological-types";
import { errorMessage } from "./util";

export function TeamPermissions({ team, onToggle }: {
  team: EcoWorkspace["team"];
  onToggle: (userId: string, enabled: boolean) => Promise<void>;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return <div className="eco-card" style={{ display: "grid", gap: 10 }} data-testid="eco-team-permissions">
    <div>
      <h3 className="eco-h3">הרשאת גננת לתצפית</h3>
      <p className="eco-muted" style={{ margin: 0 }}>הרשאה מפורשת לחבר/ת צוות פעיל/ה למלא את שאלון הגננת. ההרשאה נפרדת מתפקיד הניהול.</p>
    </div>
    {error && <div className="eco-alert eco-alert-err" role="alert" data-testid="error-team">{error}</div>}
    {team.length === 0 ? <p className="eco-empty">אין חברי צוות פעילים.</p> : team.map((m) => <div key={m.id} className="eco-row" style={{ justifyContent: "space-between", borderBottom: "1px dashed var(--eco-b)", paddingBottom: 8 }} data-testid={`team-member-${m.id}`}>
      <span><strong>{m.name}</strong> <span className="eco-muted">· {m.profession || "ללא מקצוע"}</span></span>
      <button type="button" role="switch" aria-checked={m.teacher} className="eco-chip" disabled={pending !== null} data-testid={`toggle-teacher-${m.id}`}
        onClick={async () => { setPending(m.id); setError(null); try { await onToggle(m.id, !m.teacher); } catch (e) { setError(errorMessage(e, "עדכון ההרשאה נכשל")); } finally { setPending(null); } }}>
        {pending === m.id ? "מעדכן..." : m.teacher ? "גננת · פעיל" : "הענקת הרשאת גננת"}
      </button>
    </div>)}
  </div>;
}
