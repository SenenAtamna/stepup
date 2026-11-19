import React, { useState } from "react";
import type { EcoPlan } from "../ecological-types";
import { comparePlans } from "./plan-comparison";
import { formatTime, periodLabel } from "./util";
import { adaptEcologicalTextForAge } from "../ecological-output-guidance";

const labels = { added: "נוסף", removed: "הוסר", changed: "שונה", unchanged: "ללא שינוי" };

export function PlanComparison({ before, after }: { before: EcoPlan; after: EcoPlan }) {
  const [changesOnly, setChangesOnly] = useState(false);
  if (before.id === after.id || before.school_year !== after.school_year || before.period !== after.period) {
    return <p role="alert">יש לבחור שתי גרסאות שונות מאותה שנה ותקופה.</p>;
  }
  const rows = comparePlans(before.content, after.content).map((row) => ({
    ...row,
    before: row.before === undefined
      ? undefined
      : adaptEcologicalTextForAge(row.before, before.content.child.age, before.content.educationalSettingType),
    after: row.after === undefined
      ? undefined
      : adaptEcologicalTextForAge(row.after, after.content.child.age, after.content.educationalSettingType),
  }));
  const changed = rows.filter((r) => r.status !== "unchanged");
  const heading = (plan: EcoPlan, label: string) => <><strong>{label} · גרסה {plan.version}</strong>
    <div>{plan.status === "final" ? "סופית" : "טיוטה"} · {plan.author_name} · {formatTime(plan.created_at)}</div></>;
  return <section data-testid="eco-plan-comparison" aria-label="השוואת גרסאות" dir="rtl">
    <h4 className="eco-h3">השוואת גרסאות · {before.school_year} · {periodLabel(before.period)}</h4>
    <p className="eco-muted">השוואה לקריאה בלבד של התוכן השמור. הגרסאות ההיסטוריות אינן משתנות.</p>
    <p role="status">{changed.length ? `${changed.length} פריטים השתנו` : "לא נמצאו שינויים במטרות, ביעדים, בהקשר, בסביבות או במקורות שנבחרו."}</p>
    <label className="eco-row"><input type="checkbox" checked={changesOnly} onChange={(e) => setChangesOnly(e.target.checked)} />הצגת שינויים בלבד</label>
    <div data-testid="eco-comparison-scroll-region" style={{ overflowX: "auto", marginTop: 12 }} tabIndex={0} role="region"
      aria-label="טבלת השוואה, ניתנת לגלילה אופקית" aria-description="יש להשתמש בחיצי ימין ושמאל כדי לגלול בטבלה"
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const distance = Math.max(120, event.currentTarget.clientWidth * 0.65);
        event.currentTarget.scrollBy({ left: event.key === "ArrowLeft" ? -distance : distance });
      }}>
      <table className="eco-table" style={{ minWidth: 640, width: "100%", tableLayout: "fixed" }}>
        <caption className="eco-muted">נוסף — מופיע בגרסה החדשה; הוסר — מופיע בגרסה הקודמת; שונה — מוצגים שני הנוסחים</caption>
        <thead><tr><th style={{ width: "20%" }}>פריט</th><th>{heading(before, "לפני")}</th><th>{heading(after, "אחרי")}</th></tr></thead>
        <tbody>{(changesOnly ? changed : rows).map((row) => <tr key={row.key} data-change={row.status}>
          <th scope="row">{row.label}<div className="eco-badge">{labels[row.status]}</div></th>
          <td style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", verticalAlign: "top", background: row.status === "removed" || row.status === "changed" ? "var(--eco-soft)" : undefined }}>
            {row.status === "removed" && <strong>− הוסר{"\n"}</strong>}{row.before || <span className="eco-empty">ריק / לא נבחר</span>}
          </td>
          <td style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", verticalAlign: "top", background: row.status === "added" || row.status === "changed" ? "var(--eco-soft)" : undefined }}>
            {row.status === "added" && <strong>+ נוסף{"\n"}</strong>}{row.after || <span className="eco-empty">ריק / לא נבחר</span>}
          </td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
