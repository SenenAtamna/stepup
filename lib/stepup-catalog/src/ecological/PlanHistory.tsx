import { useState } from "react";
import type { EcoPlan } from "../ecological-types";
import { PlanPreview } from "./PlanPreview";
import { errorMessage, formatTime } from "./util";
import type { EcoInput, EcoProgressEntry } from "../ecological-types";
import { GoalProgress } from "./GoalProgress";

export function PlanHistory({ plans, domains, canReopen, onReopen, onDownload, progress = [], onProgress }: {
  progress?: EcoProgressEntry[];
  onProgress: (input: Extract<EcoInput, { action: "progress" }>) => Promise<void>;
  plans: EcoPlan[];
  domains: Array<{ id: string; label: string }>;
  canReopen: boolean;
  onReopen: (plan: EcoPlan) => void;
  onDownload: (plan: EcoPlan) => Promise<void>;
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sorted = [...plans].sort((a, b) => b.version - a.version);

  if (!plans.length) return <div className="eco-card" data-testid="empty-plans"><p className="eco-h3">עדיין אין גרסאות תוכנית</p><p className="eco-muted" style={{ margin: 0 }}>גרסאות שיישמרו (טיוטה או סופית) יופיעו כאן עם אפשרות הורדה.</p></div>;

  return <div className="eco-card" style={{ display: "grid", gap: 10 }} data-testid="eco-plan-history">
    <h3 className="eco-h3">היסטוריית גרסאות</h3>
    {error && <div className="eco-alert eco-alert-err" role="alert">{error}</div>}
    {sorted.map((p) => <div key={p.id} className="eco-source" data-testid={`plan-${p.id}`}>
      <div className="eco-row" style={{ justifyContent: "space-between" }}>
        <div className="eco-row">
          <strong>גרסה {p.version}</strong>
          <span className={`eco-badge ${p.status === "final" ? "eco-badge-ok" : "eco-badge-warn"}`}>{p.status === "final" ? "סופית" : "טיוטה"}</span>
          <span className="eco-muted">{p.author_name} · {formatTime(p.created_at)} · {p.content.goals.length} מטרות · {p.content.sources.length} תצפיות</span>
        </div>
        <div className="eco-row">
          <button type="button" className="eco-btn eco-btn-sm" onClick={() => setViewing(viewing === p.id ? null : p.id)} data-testid={`button-view-plan-${p.id}`}>{viewing === p.id ? "סגירה" : "צפייה"}</button>
          {canReopen && <button type="button" className="eco-btn eco-btn-sm" onClick={() => onReopen(p)} data-testid={`button-reopen-plan-${p.id}`}>פתיחה לעריכה</button>}
          <button type="button" className="eco-btn eco-btn-sm" disabled={downloading === p.id} data-testid={`button-download-plan-${p.id}`}
            onClick={async () => { setDownloading(p.id); setError(null); try { await onDownload(p); } catch (e) { setError(errorMessage(e, "הורדת המסמך נכשלה")); } finally { setDownloading(null); } }}>
            {downloading === p.id ? "מוריד..." : "הורדת Word"}
          </button>
        </div>
      </div>
      {viewing === p.id && <>
        <PlanPreview content={p.content} domains={domains} />
        {p.status === "final" && <GoalProgress plan={p} entries={progress.filter((e) => e.plan_id === p.id)} onSave={onProgress} />}
      </>}
    </div>)}
  </div>;
}
