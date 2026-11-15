import React, { useEffect, useMemo, useState } from "react";
import {
  matchingApprovedOverarchingGoal,
  recommendSmartGoals,
  type SmartGoalCandidate,
  type SmartGoalContext,
  type SmartGoalRecommendation,
  type SmartOverarchingGoal,
} from "./smart-goal-recommender";

export type GoalSelectionDetails = {
  candidate: SmartGoalCandidate;
  profession: string;
  environmentId: string;
  environmentLabel: string;
  overarchingGoalId: string;
  objectives: string[];
  successIndicator: string;
  strategies: string[];
  accommodations: string[];
  timeline: string;
};

export type GoalSelectionOption = SmartOverarchingGoal;

type Props = {
  candidates: readonly SmartGoalCandidate[];
  context: SmartGoalContext;
  supportFocusesByProfession?: Readonly<Record<string, readonly string[]>>;
  environments: readonly GoalSelectionOption[];
  overarchingGoals?: readonly GoalSelectionOption[];
  professions?: readonly GoalSelectionOption[];
  sharedPlan?: boolean;
  triggerLabel?: string;
  disabled?: boolean;
  onOpen?: () => void;
  onSelect: (selection: GoalSelectionDetails) => void;
};

const DEFAULT_TIMELINE = "עד הערכת אמצע שנה (ינואר 2027)";

const overlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 1000,
  display: "grid",
  placeItems: "center",
  padding: 16,
  background: "rgba(15, 23, 42, 0.58)",
};

const dialogStyle: React.CSSProperties = {
  width: "min(760px, 100%)",
  maxHeight: "min(90vh, 900px)",
  overflow: "auto",
  borderRadius: 18,
  border: "1px solid #dbe5f1",
  background: "#fff",
  padding: 20,
  color: "#14213d",
  boxShadow: "0 24px 80px rgba(15, 23, 42, 0.25)",
};

function initialOverarchingGoal(
  candidate: SmartGoalCandidate,
  goals: readonly GoalSelectionOption[],
): string {
  const directId = (candidate.overarchingGoalIds ?? []).find((id) =>
    goals.some((goal) => goal.id === id && isActiveOverarchingGoal(goal)),
  );
  if (directId) return directId;
  const expectedLabel = candidate.overarchingGoalLabel?.trim().toLocaleLowerCase("he-IL");
  if (expectedLabel) {
    const exactLabel = goals.filter((goal) =>
      isActiveOverarchingGoal(goal)
      && goal.label.split(" · ").at(-1)?.trim().toLocaleLowerCase("he-IL") === expectedLabel,
    );
    if (exactLabel.length === 1) return exactLabel[0].id;
  }
  return matchingApprovedOverarchingGoal(candidate.domain, goals)?.id ?? "";
}

function isActiveOverarchingGoal(goal: GoalSelectionOption): boolean {
  const status = (goal.status ?? "").trim().replace(/[\s־–-]+/gu, "").toLocaleLowerCase("he-IL");
  return !["לאפעילה", "מבוטלת", "ארכיון", "inactive", "archived"].includes(status);
}

function parseNumbers(template: string): string[] {
  return template.match(/\d+(?:[.,]\d+)?/gu) ?? [];
}

function updateNumericValue(template: string, index: number, value: string): string {
  let currentIndex = 0;
  return template.replace(/\d+(?:[.,]\d+)?/gu, (number) => {
    const replacement = currentIndex === index ? value : number;
    currentIndex += 1;
    return replacement;
  });
}

function GoalChoice({
  goal,
  section,
  onChoose,
}: {
  goal: SmartGoalRecommendation;
  section: "recommended" | "all";
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChoose}
      data-testid={`button-select-approved-goal-${section}-${goal.id}`}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 14,
        padding: 13,
        border: "1px solid #dbe5f1",
        borderRadius: 12,
        background: "#fff",
        color: "#14213d",
        textAlign: "right",
        cursor: "pointer",
      }}
    >
      <span>
        <strong style={{ display: "block", lineHeight: 1.6 }}>{goal.goal}</strong>
        <span style={{ display: "block", marginTop: 3, color: "#64748b", fontSize: 13 }}>
          {goal.domain} · {goal.profession}
        </span>
        {goal.reasons.length > 0 && (
          <span style={{ display: "block", marginTop: 5, color: "#2870d5", fontSize: 12 }}>
            {goal.reasons.join(" · ")}
          </span>
        )}
      </span>
      <span
        aria-label={`ציון התאמה ${goal.relevanceScore}`}
        data-testid={`text-goal-score-${section}-${goal.id}`}
        style={{
          flex: "0 0 auto",
          minWidth: 40,
          borderRadius: 999,
          padding: "4px 8px",
          background: "#edf4ff",
          color: "#245bb5",
          fontSize: 12,
          fontWeight: 700,
          textAlign: "center",
        }}
      >
        {goal.relevanceScore}
      </span>
    </button>
  );
}

export function UnifiedGoalSelectionModal({
  candidates,
  context,
  supportFocusesByProfession = {},
  environments,
  overarchingGoals = [],
  professions = [],
  sharedPlan = false,
  triggerLabel = "בחירת מטרה מאושרת",
  disabled = false,
  onOpen,
  onSelect,
}: Props) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<SmartGoalRecommendation | null>(null);
  const [search, setSearch] = useState("");
  const [profession, setProfession] = useState(context.profession || "");
  const [environmentId, setEnvironmentId] = useState("");
  const [overarchingGoalId, setOverarchingGoalId] = useState("");
  const [objectives, setObjectives] = useState<string[]>([]);
  const [indicatorTemplate, setIndicatorTemplate] = useState("");
  const [indicatorNumbers, setIndicatorNumbers] = useState<string[]>([]);
  const [strategies, setStrategies] = useState<string[]>([]);
  const [accommodations, setAccommodations] = useState<string[]>([]);
  const [timeline, setTimeline] = useState(DEFAULT_TIMELINE);

  useEffect(() => {
    if (open && sharedPlan && !profession && professions[0]) setProfession(professions[0].id);
  }, [open, sharedPlan, profession, professions]);

  const ranked = useMemo(
    () => recommendSmartGoals(candidates, {
      ...context,
      profession: sharedPlan ? profession : context.profession,
      supportFocuses: sharedPlan
        ? supportFocusesByProfession[profession] ?? context.supportFocuses
        : context.supportFocuses,
    }),
    [candidates, context, profession, sharedPlan, supportFocusesByProfession],
  );
  const activeOverarchingGoals = useMemo(
    () => overarchingGoals.filter(isActiveOverarchingGoal),
    [overarchingGoals],
  );
  const shown = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("he-IL");
    if (!query) return ranked;
    return ranked.filter((goal) =>
      `${goal.goal} ${goal.domain} ${goal.profession}`.toLocaleLowerCase("he-IL").includes(query),
    );
  }, [ranked, search]);
  const featured = shown.slice(0, 5);
  const selectedIndicators = selected?.indicators ?? [];
  const hasApprovedObjectives = Boolean(selected?.objectives?.some((objective) => objective.trim()));
  const numericValues = parseNumbers(indicatorTemplate);
  const editedIndicator = indicatorNumbers.reduce(
    (text, value, index) => updateNumericValue(text, index, value),
    indicatorTemplate,
  );

  const reset = () => {
    setSelected(null);
    setSearch("");
    setEnvironmentId("");
    setOverarchingGoalId("");
    setObjectives([]);
    setIndicatorTemplate("");
    setIndicatorNumbers([]);
    setStrategies([]);
    setAccommodations([]);
    setTimeline(DEFAULT_TIMELINE);
  };

  const chooseGoal = (goal: SmartGoalRecommendation) => {
    setSelected(goal);
    setProfession(goal.profession);
    setEnvironmentId(goal.environments?.find((id) => environments.some((item) => item.id === id)) || "");
    setOverarchingGoalId(initialOverarchingGoal(goal, activeOverarchingGoals));
    setObjectives([]);
    const indicator = goal.indicators?.[0] ?? "";
    setIndicatorTemplate(indicator);
    setIndicatorNumbers(parseNumbers(indicator));
    setStrategies([...(goal.strategies ?? [])]);
    setAccommodations([...(goal.accommodations ?? [])]);
    setTimeline(goal.timeline || DEFAULT_TIMELINE);
  };

  const save = () => {
    if (!selected || !environmentId || !hasApprovedObjectives || !objectives.length
      || !selected.indicators?.length || !editedIndicator.trim()
      || (activeOverarchingGoals.length > 0 && !overarchingGoalId)) return;
    onSelect({
      candidate: selected,
      profession,
      environmentId,
      environmentLabel: environments.find((environment) => environment.id === environmentId)?.label ?? environmentId,
      overarchingGoalId,
      objectives,
      successIndicator: editedIndicator,
      strategies,
      accommodations,
      timeline: timeline.trim() || DEFAULT_TIMELINE,
    });
    setOpen(false);
    reset();
  };

  const toggleValue = (
    values: string[],
    value: string,
    setter: (next: string[]) => void,
    limit = Number.POSITIVE_INFINITY,
  ) => {
    setter(values.includes(value)
      ? values.filter((item) => item !== value)
      : [...values, value].slice(0, limit));
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => { onOpen?.(); setOpen(true); }}
        data-testid="button-open-unified-goal-selection"
        style={{
          border: "1px solid #c7d9f4",
          borderRadius: 10,
          background: "#f2f7ff",
          color: "#245bb5",
          padding: "9px 13px",
          fontWeight: 700,
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.6 : 1,
        }}
      >
        {triggerLabel}
      </button>
      {open && (
        <div
          role="presentation"
          style={overlayStyle}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setOpen(false);
              reset();
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="unified-goal-selection-title"
            dir="rtl"
            style={dialogStyle}
            data-testid="unified-goal-selection-dialog"
          >
            <header style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "start" }}>
              <div>
                <h2 id="unified-goal-selection-title" style={{ margin: 0, fontSize: 21 }}>
                  {selected ? "התאמת פרטי המטרה" : "בחירת מטרה מאושרת"}
                </h2>
                <p style={{ margin: "6px 0 0", color: "#64748b", fontSize: 13, lineHeight: 1.6 }}>
                  הבחירה והניסוחים נלקחים מהמאגר המאושר בלבד. פרטים שלא קיימים במקור אינם מומצאים.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setOpen(false); reset(); }}
                aria-label="סגירה"
                data-testid="button-close-unified-goal-selection"
                style={{ border: 0, background: "transparent", color: "#64748b", fontSize: 22, cursor: "pointer" }}
              >
                ×
              </button>
            </header>

            {!selected ? (
              <div style={{ display: "grid", gap: 14, marginTop: 16 }}>
                {sharedPlan && professions.length > 0 && (
                  <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>
                    מקצוע אחראי
                    <select
                      value={profession}
                      onChange={(event) => setProfession(event.target.value)}
                      data-testid="select-goal-profession"
                      style={{ minHeight: 42, border: "1px solid #cbd5e1", borderRadius: 9, padding: 8 }}
                    >
                      {professions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                  </label>
                )}
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>
                  חיפוש במטרות המאושרות
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="חיפוש לפי מטרה או תחום"
                    data-testid="input-unified-goal-search"
                    style={{ minHeight: 42, border: "1px solid #cbd5e1", borderRadius: 9, padding: "8px 11px" }}
                  />
                </label>
                <section style={{ display: "grid", gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 15 }}>מטרות מומלצות במיוחד עבור הילד/ה</h3>
                  {featured.length
                    ? featured.map((goal) => <GoalChoice key={goal.id} goal={goal} section="recommended" onChoose={() => chooseGoal(goal)} />)
                    : <p role="status" style={{ margin: 0, color: "#64748b" }}>לא נמצאו מטרות מאושרות מתאימות לפי הגיל, המקצוע והמסגרת.</p>}
                </section>
                <details style={{ borderTop: "1px solid #e2e8f0", paddingTop: 10 }}>
                  <summary style={{ cursor: "pointer", fontWeight: 700 }}>כל המטרות המאושרות לתחום</summary>
                  <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                    {shown.map((goal) => <GoalChoice key={`all-${goal.id}`} goal={goal} section="all" onChoose={() => chooseGoal(goal)} />)}
                  </div>
                </details>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 13, marginTop: 16 }}>
                <div style={{ borderRadius: 11, background: "#f2f7ff", padding: 12 }}>
                  <strong>{selected.goal}</strong>
                  <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>{selected.domain} · {profession}</p>
                </div>
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>
                  סביבת הגן העיקרית
                  <select
                    value={environmentId}
                    onChange={(event) => setEnvironmentId(event.target.value)}
                    data-testid="select-goal-environment"
                    style={{ minHeight: 42, border: "1px solid #cbd5e1", borderRadius: 9, padding: 8 }}
                  >
                    <option value="">בחירת סביבה</option>
                    {environments.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
                {activeOverarchingGoals.length > 0 && (
                  <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>
                    מטרת־על מקושרת
                    <select
                      value={overarchingGoalId}
                      onChange={(event) => setOverarchingGoalId(event.target.value)}
                      data-testid="select-goal-overarching"
                      style={{ minHeight: 42, border: "1px solid #cbd5e1", borderRadius: 9, padding: 8 }}
                    >
                      <option value="">בחירת מטרת־על</option>
                      {activeOverarchingGoals.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                  </label>
                )}
                <fieldset style={{ margin: 0, border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                  <legend style={{ padding: "0 5px", fontSize: 13, fontWeight: 700 }}>יעדים לטווח קצר — עד שניים</legend>
                  {selected.objectives?.length ? selected.objectives.map((objective, index) => (
                    <label key={objective} style={{ display: "flex", gap: 8, margin: "7px 0", fontSize: 13, lineHeight: 1.5 }}>
                      <input
                        type="checkbox"
                        checked={objectives.includes(objective)}
                        onChange={() => toggleValue(objectives, objective, setObjectives, 2)}
                        data-testid={`checkbox-unified-objective-${selected.id}-${index}`}
                      />
                      <span>
                        {objective}
                        {selected.indicators?.[index] && (
                          <span style={{ display: "block", marginTop: 3, color: "#64748b", fontSize: 12 }}>
                            מדד הצלחה: {selected.indicators[index]}
                          </span>
                        )}
                      </span>
                    </label>
                  )) : <p role="status" style={{ margin: 0, color: "#9a5b00", fontSize: 13 }}>
                    אין למטרה יעד קצר מאושר במאגר, ולכן לא ניתן להוסיף אותה עד לעדכון המאגר.
                  </p>}
                  {hasApprovedObjectives && objectives.length === 0 && (
                    <p role="status" style={{ margin: "6px 0 0", color: "#64748b", fontSize: 13 }}>
                      יש לבחור לפחות יעד קצר מאושר אחד.
                    </p>
                  )}
                </fieldset>
                <div style={{ display: "grid", gap: 7 }}>
                  <label htmlFor="unified-goal-indicator" style={{ fontSize: 13, fontWeight: 700 }}>מדד הצלחה מאושר</label>
                  {selectedIndicators.length > 1 && (
                    <select
                      value={indicatorTemplate}
                      onChange={(event) => {
                        const value = event.target.value;
                        setIndicatorTemplate(value);
                        setIndicatorNumbers(parseNumbers(value));
                      }}
                      data-testid="select-unified-goal-indicator"
                      style={{ minHeight: 40, border: "1px solid #cbd5e1", borderRadius: 9, padding: 8 }}
                    >
                      {selectedIndicators.map((indicator) => <option key={indicator} value={indicator}>{indicator}</option>)}
                    </select>
                  )}
                  {numericValues.length > 0 ? (
                    <div style={{ display: "grid", gap: 7 }}>
                      <p id="unified-goal-indicator" style={{ margin: 0, lineHeight: 1.6 }}>{editedIndicator}</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {numericValues.map((value, index) => (
                          <label key={`${index}-${value}`} style={{ display: "grid", gap: 3, fontSize: 12 }}>
                            ערך מספרי {index + 1}
                            <input
                              type="number"
                              value={indicatorNumbers[index] ?? value}
                              onChange={(event) => setIndicatorNumbers((current) => current.map((number, numberIndex) =>
                                numberIndex === index ? event.target.value : number,
                              ))}
                              data-testid={`input-goal-indicator-number-${index}`}
                              style={{ width: 100, minHeight: 36, border: "1px solid #cbd5e1", borderRadius: 8, padding: 6 }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : indicatorTemplate ? (
                    <p id="unified-goal-indicator" style={{ margin: 0, lineHeight: 1.6 }}>{indicatorTemplate}</p>
                  ) : (
                    <p role="status" style={{ margin: 0, color: "#9a5b00", fontSize: 13 }}>
                      אין למטרה מדד הצלחה מאושר במאגר, ולכן לא ניתן להוסיף אותה עד לעדכון המאגר.
                    </p>
                  )}
                </div>
                {[
                  { title: "אסטרטגיות מאושרות", values: selected.strategies ?? [], chosen: strategies, setter: setStrategies, id: "strategy" },
                  { title: "התאמות מאושרות", values: selected.accommodations ?? [], chosen: accommodations, setter: setAccommodations, id: "accommodation" },
                ].map((group) => (
                  <fieldset key={group.id} style={{ margin: 0, border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                    <legend style={{ padding: "0 5px", fontSize: 13, fontWeight: 700 }}>{group.title}</legend>
                    {group.values.length ? group.values.map((value) => (
                      <label key={value} style={{ display: "flex", gap: 8, margin: "7px 0", fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={group.chosen.includes(value)}
                          onChange={() => toggleValue(group.chosen, value, group.setter)}
                          data-testid={`checkbox-unified-${group.id}-${selected.id}`}
                        />
                        {value}
                      </label>
                    )) : <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>לא נמצאו פרטים מאושרים בקובץ המקור.</p>}
                  </fieldset>
                ))}
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 700 }}>
                  לוח זמנים
                  <input
                    value={timeline}
                    onChange={(event) => setTimeline(event.target.value)}
                    data-testid="input-unified-goal-timeline"
                    style={{ minHeight: 40, border: "1px solid #cbd5e1", borderRadius: 9, padding: 8 }}
                  />
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
                  <button type="button" onClick={() => setSelected(null)} data-testid="button-back-unified-goal-selection"
                    style={{ border: "1px solid #cbd5e1", borderRadius: 9, background: "#fff", padding: "9px 13px", cursor: "pointer" }}>
                    חזרה לבחירה
                  </button>
                  <button
                    type="button"
                    onClick={save}
                    disabled={!environmentId || !hasApprovedObjectives || !objectives.length
                      || !selectedIndicators.length || !editedIndicator.trim()
                      || (activeOverarchingGoals.length > 0 && !overarchingGoalId)}
                    data-testid="button-confirm-unified-goal-selection"
                    style={{
                      border: 0,
                      borderRadius: 9,
                      background: "#245bb5",
                      color: "#fff",
                      padding: "9px 15px",
                      fontWeight: 700,
                      cursor: "pointer",
                      opacity: !environmentId || !hasApprovedObjectives || !objectives.length
                        || !selectedIndicators.length || !editedIndicator.trim()
                        || (activeOverarchingGoals.length > 0 && !overarchingGoalId) ? 0.55 : 1,
                    }}
                  >
                    הוספת המטרה
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
