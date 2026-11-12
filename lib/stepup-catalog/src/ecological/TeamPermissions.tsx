import type { EcoWorkspace } from "../ecological-types";

export function isTeacherProfession(profession: string | null | undefined) {
  const p = (profession || "").trim();
  return p === "גננת" || p === "kindergarten_teacher";
}

/** Read-only summary. Teacher designation is an organization profession configured on the team page. */
export function TeamPermissions({ team, organizationId }: { team: EcoWorkspace["team"]; organizationId: string }) {
  const teamHref = `/stepup-school-clinic/org/${encodeURIComponent(organizationId)}/team`;
  const teachers = team.filter((m) => m.teacher || isTeacherProfession(m.profession));
  return <div className="eco-card" style={{ display: "grid", gap: 10 }} data-testid="eco-team-permissions">
    <div>
      <h3 className="eco-h3">גננות בצוות</h3>
      <p className="eco-muted" style={{ margin: 0 }}>גננת היא מקצוע ארגוני שמוגדר בעמוד הצוות של הארגון, לא הרשאה נפרדת. גננת משויכת לילד/ה ממלאת את השאלון שלה תחת "הפרופיל שלי · גננת".</p>
    </div>
    {teachers.length === 0
      ? <p className="eco-empty" data-testid="text-no-teachers">עדיין לא משויכת גננת לילד/ה הזה/ו.</p>
      : teachers.map((m) => <div key={m.id} className="eco-row" style={{ justifyContent: "space-between", borderBottom: "1px dashed var(--eco-b)", paddingBottom: 8 }} data-testid={`team-member-${m.id}`}>
        <strong>{m.name}</strong><span className="eco-badge">גננת</span>
      </div>)}
    <a className="eco-btn eco-btn-primary" style={{ justifySelf: "start", textDecoration: "none" }} href={teamHref} data-testid="link-org-team-config">הגדרת מקצוע ארגוני בעמוד הצוות</a>
  </div>;
}
