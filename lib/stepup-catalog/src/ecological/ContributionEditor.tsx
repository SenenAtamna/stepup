import { useMemo, useRef, useState } from "react";
import { useEcoEditor, useEcoTransition } from "./UnsavedChanges";
import type { EcoContribution, EcoContributionContent, EcoEnvironment, EcoQuestionnaire } from "../ecological-types";
import { emptyEcoContribution } from "../ecological-types";
import { QuestionField } from "./QuestionField";
import { errorMessage, formatTime, hasAnswer, MAX_LONG } from "./util";
import { adaptEcologicalTextForAge } from "../ecological-output-guidance";

// Optional blank answers/notes mean the same thing as absent fields. Domain
// selections, even without evidence text yet, remain meaningful changes.
function comparable(content: EcoContributionContent) {
  const normalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.length ? [...value].sort() : undefined;
    if (value && typeof value === "object") {
      const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, normalize(item)] as const).filter(([, item]) => item !== undefined);
      return entries.length ? Object.fromEntries(entries) : undefined;
    }
    return value === "" || value == null ? undefined : value;
  };
  return JSON.stringify({ ...normalize(content) as object, domainEvidence: content.domainEvidence });
}

export function ContributionEditor({ questionnaire, environments, domains, own, onSave, childAge, settingType }: {
  questionnaire: EcoQuestionnaire;
  environments: EcoEnvironment[];
  domains: Array<{ id: string; label: string }>;
  own: EcoContribution | undefined;
  onSave: (content: EcoContributionContent, expectedVersion: number) => Promise<void>;
  childAge?: number | null;
  settingType?: string;
}) {
  // Initialized once per mount; background refetches never overwrite in-progress edits.
  const [content, setContent] = useState<EcoContributionContent>(() => ({ ...emptyEcoContribution(), ...(own?.content || {}) }));
  const baseline = useRef(JSON.stringify(content));
  const isDirty = (value: EcoContributionContent) => comparable(value) !== comparable(JSON.parse(baseline.current));
  const dirty = isDirty(content);
  const currentContent = useRef(content);
  currentContent.current = content;
  const savingRef = useRef(false);
  const transition = useEcoTransition();
  const [baseVersion, setBaseVersion] = useState(own?.version ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [envTab, setEnvTab] = useState<Record<string, string>>({});

  const patch = (fn: (c: EcoContributionContent) => EcoContributionContent) => { setContent(fn); setSavedAt(null); };

  const missingRequired = useMemo(() => {
    let count = 0;
    for (const section of questionnaire.sections) for (const field of section.fields) {
      if (!field.required || field.dynamic_options) continue;
      if (section.repeat_for_environments) {
        for (const env of environments) if (!hasAnswer(content.environmentAnswers[env.id]?.[field.id])) count++;
      } else if (!hasAnswer(content.answers[field.id])) count++;
    }
    return count;
  }, [content, questionnaire, environments]);

  const save = async () => {
    if (savingRef.current) throw new Error("שמירה כבר מתבצעת. יש להמתין ולנסות שוב.");
    savingRef.current = true;
    const snapshot = JSON.stringify(content);
    setSaving(true); setError(null);
    try {
      await onSave(content, baseVersion);
      setBaseVersion((version) => version + 1);
      baseline.current = snapshot; setSavedAt(new Date().toISOString());
    } catch (e) {
      setError(errorMessage(e, "שמירת התצפית נכשלה"));
      throw e;
    } finally { savingRef.current = false; setSaving(false); }
  };
  useEcoEditor("contribution", {
    dirty: () => isDirty(currentContent.current),
    save,
    discard: () => { setContent(JSON.parse(baseline.current)); currentContent.current = JSON.parse(baseline.current); },
  }, JSON.stringify(content) + saving);

  return <div className="eco-card eco-fade" style={{ display: "grid", gap: 14 }} data-testid="eco-contribution-editor">
    <div className="eco-head">
      <div>
        <h3 className="eco-h3">{adaptEcologicalTextForAge(questionnaire.title, childAge, settingType)}</h3>
        <p className="eco-sub">
          {questionnaire.profession} · שאלון גרסה {questionnaire.version}
          {own ? ` · התצפית שלך, גרסה ${own.version}, נשמרה ${formatTime(own.created_at)}` : " · טרם נשמרה תצפית"}
        </p>
      </div>
      <div className="eco-row">
        {missingRequired > 0 && <span className="eco-badge eco-badge-warn" data-testid="status-missing-required">{missingRequired} שדות חובה חסרים</span>}
        {dirty && <span className="eco-badge eco-badge-warn">שינויים שלא נשמרו</span>}
      </div>
    </div>
    <p className="eco-muted" style={{ margin: 0 }}>התצפית שלך נשמרת בנפרד ואינה ניתנת לעריכה על ידי אנשי צוות אחרים. רק מנהל/ת הארגון בוחר/ת אילו תצפיות ייכנסו לתוכנית המשותפת.</p>
    {(own?.version ?? 0) > baseVersion && <div role="alert" className="eco-alert eco-alert-warn">
      התרומה עודכנה בחלון אחר. השמירה תיחסם כדי למנוע דריסה.
      <button type="button" className="eco-btn" onClick={() => {
        transition(() => {
          const next = { ...emptyEcoContribution(), ...own?.content };
          baseline.current = JSON.stringify(next); setContent(next); setBaseVersion(own?.version ?? 0);
        }, undefined, ["contribution"]);
      }}>טעינת הגרסה העדכנית</button>
    </div>}

    {questionnaire.sections.map((section) => {
      const sectionNoteKey = section.section_id;
      const activeEnv = envTab[section.section_id] || environments[0]?.id || "";
      return <details key={section.section_id} className="eco-section" open data-testid={`section-${section.section_id}`}>
         <summary><span>{adaptEcologicalTextForAge(section.section_title, childAge, settingType)}</span>{section.repeat_for_environments && <span className="eco-badge">חוזר לכל סביבה</span>}</summary>
        <div className="eco-section-body">
          {section.repeat_for_environments ? (environments.length === 0
            ? <p className="eco-alert eco-alert-warn">לא הוגדרו סביבות בגן. מנהל/ת הארגון יכול/ה להגדיר סביבות בלשונית ההגדרות.</p>
            : <>
              <div className="eco-tabs" role="tablist">
                {environments.map((env) => {
                  const filled = section.fields.filter((f) => hasAnswer(content.environmentAnswers[env.id]?.[f.id])).length;
                  return <button key={env.id} type="button" role="tab" aria-selected={activeEnv === env.id} className="eco-tab"
                    onClick={() => setEnvTab((t) => ({ ...t, [section.section_id]: env.id }))} data-testid={`tab-env-${section.section_id}-${env.id}`}>
                     {adaptEcologicalTextForAge(env.label, childAge, settingType)} <span className="eco-muted">({filled}/{section.fields.length})</span>
                  </button>;
                })}
              </div>
              {section.fields.map((field) => <QuestionField key={`${activeEnv}-${field.id}`} field={field} testPrefix={`env-${activeEnv}`}
                childAge={childAge} settingType={settingType}
                value={content.environmentAnswers[activeEnv]?.[field.id]}
                note={content.environmentNotes[activeEnv]?.[field.id] || ""}
                onChange={(v) => patch((c) => ({ ...c, environmentAnswers: { ...c.environmentAnswers, [activeEnv]: { ...(c.environmentAnswers[activeEnv] || {}), [field.id]: v } } }))}
                onNoteChange={(n) => patch((c) => ({ ...c, environmentNotes: { ...c.environmentNotes, [activeEnv]: { ...(c.environmentNotes[activeEnv] || {}), [field.id]: n } } }))} />)}
            </>)
            : section.fields.map((field) => <QuestionField key={field.id} field={field} testPrefix="q"
              childAge={childAge} settingType={settingType}
              value={content.answers[field.id]} note={content.notes[field.id] || ""}
              onChange={(v) => patch((c) => ({ ...c, answers: { ...c.answers, [field.id]: v } }))}
              onNoteChange={(n) => patch((c) => ({ ...c, notes: { ...c.notes, [field.id]: n } }))} />)}
          <div>
            <label className="eco-label" htmlFor={`note-${section.section_id}`}>הערה כללית לפרק</label>
            <textarea id={`note-${section.section_id}`} className="eco-textarea" style={{ minHeight: 56 }} maxLength={MAX_LONG}
              value={content.notes[sectionNoteKey] || ""} onChange={(e) => patch((c) => ({ ...c, notes: { ...c.notes, [sectionNoteKey]: e.target.value } }))}
              data-testid={`input-section-note-${section.section_id}`} />
          </div>
        </div>
      </details>;
    })}

    {domains.length > 0 && <details className="eco-section" open data-testid="section-domain-evidence">
      <summary><span>תחומים וראיות מהתצפית</span><span className="eco-badge">{Object.keys(content.domainEvidence).length} נבחרו</span></summary>
      <div className="eco-section-body">
        <p className="eco-muted" style={{ margin: 0 }}>בחרו רק תחומים שבהם נצפתה התנהגות בפועל, ותארו את מה שנצפה. הבחירה אינה נגזרת אוטומטית מהתשובות.</p>
        <div className="eco-row">
          {domains.map((d) => {
            const on = d.id in content.domainEvidence;
            return <button key={d.id} type="button" role="checkbox" aria-checked={on} className="eco-chip" data-testid={`toggle-domain-${d.id}`}
              onClick={() => patch((c) => {
                const next = { ...c.domainEvidence };
                if (on) delete next[d.id]; else next[d.id] = "";
                return { ...c, domainEvidence: next };
              })}>{adaptEcologicalTextForAge(d.label, childAge, settingType)}</button>;
          })}
        </div>
        {domains.filter((d) => d.id in content.domainEvidence).map((d) => <div key={d.id}>
           <label className="eco-label" htmlFor={`evidence-${d.id}`}>ראיה שנצפתה: {adaptEcologicalTextForAge(d.label, childAge, settingType)}<span className="eco-req">*</span></label>
          <textarea id={`evidence-${d.id}`} className="eco-textarea" maxLength={MAX_LONG} value={content.domainEvidence[d.id]}
            onChange={(e) => patch((c) => ({ ...c, domainEvidence: { ...c.domainEvidence, [d.id]: e.target.value } }))} data-testid={`input-evidence-${d.id}`} />
          {!content.domainEvidence[d.id]?.trim() && <p className="eco-muted" style={{ color: "var(--eco-warn)", margin: "4px 0 0" }}>תחום ללא ראיה לא ישמש בסיס להמלצות.</p>}
        </div>)}
      </div>
    </details>}

    {error && <div className="eco-alert eco-alert-err" role="alert" data-testid="error-contribution">{error}</div>}
    {savedAt && !dirty && <div className="eco-alert eco-alert-ok" role="status" data-testid="status-contribution-saved">התצפית נשמרה כגרסה חדשה.</div>}
    <div className="eco-row" style={{ justifyContent: "flex-end" }}>
      <button type="button" className="eco-btn eco-btn-primary" disabled={saving || !dirty} onClick={() => void save().catch(() => {})} data-testid="button-save-contribution">
        {saving ? "שומר..." : "שמירת התצפית שלי"}
      </button>
    </div>
  </div>;
}
