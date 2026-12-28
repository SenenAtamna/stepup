import React, { useState } from "react";
import type { EcoPlan } from "../ecological-types";
import { PlanComparison, PlanPreview } from "./PlanPreview";
import { errorMessage, formatTime } from "./util";
import type { EcoInput, EcoProgressEntry } from "../ecological-types";
import type { EcoDelivery } from "../ecological-types";
import { GoalProgress } from "./GoalProgress";

export function PlanHistory({ plans, domains, canReopen, onReopen, onDownload, onSendDelivery, onRevokeDelivery, progress = [], onProgress }: {
  progress?: EcoProgressEntry[];
  onProgress?: (input: Extract<EcoInput, { action: "progress" }>) => Promise<void>;
  plans: EcoPlan[];
  domains: Array<{ id: string; label: string }>;
  canReopen: boolean;
  onReopen: (plan: EcoPlan) => void;
  onDownload?: (plan: EcoPlan) => Promise<void>;
  onSendDelivery?: (plan: EcoPlan) => Promise<EcoDelivery>;
  onRevokeDelivery?: (plan: EcoPlan) => Promise<EcoDelivery>;
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [deliveryBusy, setDeliveryBusy] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<Record<string, EcoDelivery>>({});
  const [error, setError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");
  const sorted = [...plans].sort((a, b) => b.version - a.version);
  const before = sorted.find((p) => p.id === beforeId);
  const after = sorted.find((p) => p.id === afterId);
  const compatible = (a: EcoPlan, b: EcoPlan) => a.id !== b.id && a.school_year === b.school_year && a.period === b.period;
  const first = sorted.find((p) => sorted.some((other) => compatible(p, other)));
  const second = first && sorted.find((p) => compatible(first, p));
  const pair = first && second ? [first, second] : undefined;
  const deliver = async (plan: EcoPlan) => {
    if (!onSendDelivery) return;
    setDeliveryBusy(plan.id); setError(null);
    try {
      const delivery = await onSendDelivery(plan);
      setDeliveries((current) => ({ ...current, [plan.id]: delivery }));
    } catch (e) {
      setError(errorMessage(e, "שליחת הקישור נכשלה"));
    } finally { setDeliveryBusy(null); }
  };
  const revoke = async (plan: EcoPlan) => {
    if (!onRevokeDelivery) return;
    if (!window.confirm("לבטל את הקישור המאובטח למסמך?")) return;
    setDeliveryBusy(plan.id); setError(null);
    try {
      const delivery = await onRevokeDelivery(plan);
      setDeliveries((current) => ({ ...current, [plan.id]: delivery }));
    } catch (e) {
      setError(errorMessage(e, "ביטול הקישור נכשל"));
    } finally { setDeliveryBusy(null); }
  };
  const deliveryLabel = (status: EcoDelivery["status"]) => {
    if (status === "sent") return "הקישור נשלח";
    if (status === "pending" || status === "processing") return "השליחה בתהליך";
    if (status === "failed") return "השליחה נכשלה";
    if (status === "expired") return "תוקף הקישור פג";
    if (status === "revoked") return "הקישור בוטל";
    if (status === "redeemed") return "הקישור נוצל";
    return "";
  };

  if (!plans.length) return <div className="eco-card" data-testid="empty-plans"><p className="eco-h3">עדיין אין גרסאות תוכנית</p><p className="eco-muted" style={{ margin: 0 }}>גרסאות שיישמרו (טיוטה או סופית) יופיעו כאן עם אפשרות הורדה.</p></div>;

  return <div className="eco-card" style={{ display: "grid", gap: 10 }} data-testid="eco-plan-history">
    <h3 className="eco-h3">היסטוריית גרסאות</h3>
    <button type="button" className="eco-btn eco-btn-sm" disabled={!pair} aria-expanded={comparing}
      onClick={() => {
        if (!comparing && pair) { setBeforeId(pair[1].id); setAfterId(pair[0].id); }
        setComparing(!comparing);
      }}>{comparing ? "סגירת ההשוואה" : "השוואת גרסאות"}</button>
    {!pair && <p className="eco-muted">להשוואה נדרשות שתי גרסאות שמורות מאותה שנה ותקופה.</p>}
    {comparing && <div style={{ display: "grid", gap: 12 }}>
      <div className="eco-row">
        <label>גרסת בסיס<select className="eco-input" data-testid="select-comparison-before" value={beforeId} onChange={(e) => {
          setBeforeId(e.target.value);
          const selected = sorted.find((p) => p.id === e.target.value);
          if (selected && (!after || !compatible(selected, after))) setAfterId("");
        }}><option value="">בחירת גרסה</option>{sorted.map((p) => <option key={p.id} value={p.id}>גרסה {p.version} · {p.school_year} · {formatTime(p.created_at)}</option>)}</select></label>
        <label>גרסה להשוואה<select className="eco-input" data-testid="select-comparison-after" value={afterId} onChange={(e) => setAfterId(e.target.value)}>
          <option value="">בחירת גרסה</option>{sorted.filter((p) => before && compatible(before, p)).map((p) => <option key={p.id} value={p.id}>גרסה {p.version} · {formatTime(p.created_at)}</option>)}
        </select></label>
      </div>
      {before && after && compatible(before, after) ? <PlanComparison key={`${before.id}:${after.id}`} before={before} after={after} /> : <p>יש לבחור שתי גרסאות מאותה שנה ותקופה.</p>}
    </div>}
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
          {canReopen && <button type="button" className="eco-btn eco-btn-sm" onClick={() => onReopen(p)} data-testid={`button-reopen-plan-${p.id}`}>חזרה למטרות ויעדים</button>}
          {canReopen && p.status === "final" && onSendDelivery && onRevokeDelivery && <>
            <button type="button" className="eco-btn eco-btn-sm" disabled={deliveryBusy === p.id}
              onClick={() => void deliver(p)} data-testid={`button-send-eco-link-${p.id}`}>
              {deliveryBusy === p.id ? "שולח..." : deliveries[p.id] && ["failed", "expired", "revoked", "redeemed"].includes(deliveries[p.id].status) ? "שליחת קישור מחדש" : "שליחת קישור מאובטח"}
            </button>
            {deliveries[p.id] && ["sent", "pending", "processing"].includes(deliveries[p.id].status) &&
              <button type="button" className="eco-btn eco-btn-sm" disabled={deliveryBusy === p.id}
                onClick={() => void revoke(p)} data-testid={`button-revoke-eco-link-${p.id}`}>ביטול קישור</button>}
          </>}
          {onDownload && <button type="button" className="eco-btn eco-btn-sm" disabled={downloading === p.id} data-testid={`button-download-plan-${p.id}`}
            onClick={async () => { setDownloading(p.id); setError(null); try { await onDownload(p); } catch (e) { setError(errorMessage(e, "הורדת המסמך נכשלה")); } finally { setDownloading(null); } }}>
             {downloading === p.id ? "מוריד..." : "הורדת מסמך"}
          </button>}
        </div>
      </div>
      {deliveries[p.id] && <p className="eco-muted" role="status" data-testid={`status-eco-delivery-${p.id}`}>{deliveryLabel(deliveries[p.id].status)}</p>}
        {viewing === p.id && <>
        <PlanPreview content={p.content} domains={domains} />
          {p.status === "final" && onProgress && <GoalProgress plan={p} entries={progress.filter((e) => e.plan_id === p.id)} onSave={onProgress} />}
      </>}
    </div>)}
  </div>;
}
