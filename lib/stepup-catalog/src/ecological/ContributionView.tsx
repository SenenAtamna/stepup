import type { EcoApprovedGoalOption, EcoContribution, EcoEnvironment, EcoQuestionnaire } from "../ecological-types";
import { answerText, formatTime, questionnaireFor } from "./util";
import { ecologicalProfessionLabel } from "../ecological-plan-layout";
import { adaptEcologicalTextForAge, adaptEcologicalTextTree } from "../ecological-output-guidance";

/** Read-only, complete rendering of one contributor's current version. */
export function ContributionView({ contribution, environments, domains, fallbackQuestionnaire, childAge, settingType, goalOptions = [] }: {
  contribution: EcoContribution;
  environments: EcoEnvironment[];
  domains: Array<{ id: string; label: string }>;
  fallbackQuestionnaire?: EcoQuestionnaire | null;
  childAge?: number | null;
  settingType?: string;
  goalOptions?: EcoApprovedGoalOption[];
}) {
  const q = questionnaireFor(contribution, fallbackQuestionnaire);
  const displayQuestionnaire = q ? adaptEcologicalTextTree(q, childAge, settingType) : q;
  const c = adaptEcologicalTextTree(contribution.content, childAge, settingType);
  const envLabel = (id: string) => adaptEcologicalTextForAge(environments.find((e) => e.id === id)?.label || id, childAge, settingType);
  const domainLabel = (id: string) => adaptEcologicalTextForAge(domains.find((d) => d.id === id)?.label || id, childAge, settingType);
  const val = (v: string | string[] | undefined) => answerText(v) || <span className="eco-empty">לא נענה</span>;
  const note = (n?: string) => n?.trim() ? <div className="eco-muted" style={{ marginTop: 2 }}>הערה: {n}</div> : null;
  const goalLabels = new Map(goalOptions.map((option) => [option.value, option.label]));
  const dynamicAnswer = (fieldId: string) => {
    const ids = c.answers?.[fieldId];
    const values = Array.isArray(ids) ? ids : ids ? [ids] : [];
    if (!values.length) return <span className="eco-empty">לא נבחר יעד מאושר</span>;
    return <div style={{ display: "grid", gap: 4 }}>
      {values.map((id) => <div key={id}>
        {goalLabels.get(id) || id}
        {c.goalProgressStatuses?.[id] && <span className="eco-muted"> · {c.goalProgressStatuses[id]}</span>}
      </div>)}
    </div>;
  };

  const knownIds = new Set(displayQuestionnaire?.sections.flatMap((s) => s.fields.map((f) => f.id)) || []);
  const extraNotes = Object.entries(c.notes || {}).filter(([k, n]) => displayQuestionnaire && !knownIds.has(k) && !displayQuestionnaire.sections.some((s) => s.section_id === k) && n?.trim());
  const extraAnswers = Object.entries(c.answers || {}).filter(([k]) => !knownIds.has(k));
  const envIds = Array.from(new Set([...environments.map((e) => e.id), ...Object.keys(c.environmentAnswers || {})]));

  return <div style={{ display: "grid", gap: 10 }} data-testid={`view-contribution-${contribution.id}`}>
    <p className="eco-muted" style={{ margin: 0 }}>
      {contribution.author_name} · {ecologicalProfessionLabel(contribution.profession)} · גרסה {contribution.version} · {formatTime(contribution.created_at)}
    </p>
    {displayQuestionnaire ? displayQuestionnaire.sections.map((section) => <div key={section.section_id}>
      <p className="eco-label">{section.section_title}</p>
      {section.repeat_for_environments
        ? envIds.map((envId) => <div key={envId} style={{ marginBottom: 8 }}>
          <span className="eco-badge">{envLabel(envId)}</span>
          <dl className="eco-kv" style={{ marginTop: 6 }}>
            {section.fields.map((f) => <div key={f.id} style={{ display: "contents" }}>
              <dt>{f.label}</dt><dd>{val(c.environmentAnswers?.[envId]?.[f.id])}{note(c.environmentNotes?.[envId]?.[f.id])}</dd>
            </div>)}
          </dl>
        </div>)
        : <dl className="eco-kv">
          {section.fields.map((f) => <div key={f.id} style={{ display: "contents" }}>
              <dt>{f.label}</dt><dd>{f.dynamic_options ? dynamicAnswer(f.id) : val(c.answers?.[f.id])}{note(c.notes?.[f.id])}</dd>
          </div>)}
        </dl>}
      {c.notes?.[section.section_id]?.trim() && <p className="eco-muted" style={{ margin: "4px 0 0" }}>הערת פרק: {c.notes[section.section_id]}</p>}
    </div>) : <p className="eco-alert eco-alert-warn">לא נמצא שאלון מאושר למקצוע זה. יש לפנות למנהלת הארגון.</p>}
    {extraAnswers.length > 0 && <dl className="eco-kv">{extraAnswers.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{val(v)}{note(c.notes?.[k])}</dd></div>)}</dl>}
    {!q && envIds.filter((id) => c.environmentAnswers?.[id]).map((envId) => <div key={envId}>
      <span className="eco-badge">{envLabel(envId)}</span>
      <dl className="eco-kv">{Object.entries(c.environmentAnswers[envId]).map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{val(v)}{note(c.environmentNotes?.[envId]?.[k])}</dd></div>)}</dl>
    </div>)}
    {extraNotes.length > 0 && <dl className="eco-kv">{extraNotes.map(([k, n]) => <div key={k} style={{ display: "contents" }}><dt>הערה ({k})</dt><dd>{n}</dd></div>)}</dl>}
    <div>
      <p className="eco-label">תחומים וראיות</p>
      {Object.keys(c.domainEvidence || {}).length === 0 ? <p className="eco-empty" style={{ margin: 0 }}>לא נבחרו תחומים</p>
        : <dl className="eco-kv">{Object.entries(c.domainEvidence).map(([d, ev]) => <div key={d} style={{ display: "contents" }}>
          <dt>{domainLabel(d)}</dt><dd>{ev?.trim() || <span className="eco-empty" style={{ color: "var(--eco-warn)" }}>נבחר ללא ראיה</span>}</dd>
        </div>)}</dl>}
    </div>
  </div>;
}
