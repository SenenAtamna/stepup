import { useCallback, useEffect, useRef, useState } from "react";
import { approvedEcologicalGoalOptions, type EcoInput, type EcoPlan, type EcoTransport, type EcoWorkspace } from "../ecological-types";
import { EcoStyles } from "./EcoStyles";
import { ContributionEditor } from "./ContributionEditor";
import { PlanBuilder } from "./PlanBuilder";
import { PlanHistory } from "./PlanHistory";
import { TeamPermissions, isTeacherProfession } from "./TeamPermissions";
import { EnvironmentConfig } from "./EnvironmentConfig";
import { defaultTerm, errorMessage, PERIODS, periodLabel, yearOptions } from "./util";
import { UnsavedChanges, useEcoTransition, type EcoGuard } from "./UnsavedChanges";
export type { EcoGuard } from "./UnsavedChanges";

export type EcologicalPanelProps = { organizationId: string; childId: string; transport: EcoTransport; logoSrc?: string; userId?: string; guardBridge?: (guard: EcoGuard) => import("react").ReactNode };

export function EcologicalPanel(props: EcologicalPanelProps) {
  return <UnsavedChanges key={`${props.userId}:${props.organizationId}:${props.childId}`} bridge={props.guardBridge}>
    <EcologicalContent {...props} />
  </UnsavedChanges>;
}
function EcologicalContent({ organizationId, childId, transport, logoSrc }: EcologicalPanelProps) {
  const [term, setTerm] = useState(defaultTerm);
  const transition = useEcoTransition();
  return <section className="eco" dir="rtl" data-testid="eco-panel">
    <EcoStyles />
    <div className="eco-card eco-head">
      <div className="eco-brand">
        {logoSrc && <img src={logoSrc} alt="StepUp" data-testid="img-eco-logo" />}
        <div>
          <h2 className="eco-title">תוכנית אקולוגית משותפת</h2>
          <p className="eco-sub">תצפיות נפרדות של אנשי המקצוע והגננת, ותוכנית אחת לילד/ה שמרכיב/ה מנהל/ת הארגון.</p>
        </div>
      </div>
      <div className="eco-row">
        <select className="eco-select" style={{ width: "auto" }} aria-label="שנת לימודים" value={term.schoolYear} onChange={(e) => { const schoolYear = e.target.value; transition(() => setTerm((t) => ({ ...t, schoolYear }))); }} data-testid="select-eco-year">
          {yearOptions(defaultTerm().schoolYear).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className="eco-select" style={{ width: "auto" }} aria-label="תקופה" value={term.period} onChange={(e) => { const period = e.target.value; transition(() => setTerm((t) => ({ ...t, period }))); }} data-testid="select-eco-period">
          {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>
    </div>
    <EcoWorkspaceView key={`${organizationId}:${childId}:${term.schoolYear}:${term.period}`} organizationId={organizationId} transport={transport} schoolYear={term.schoolYear} period={term.period} />
  </section>;
}

type Tab = "mine" | "plan" | "history" | "settings";

function EcoWorkspaceView({ organizationId, transport, schoolYear, period }: { organizationId: string; transport: EcoTransport; schoolYear: string; period: string }) {
  const transition = useEcoTransition();
  const transportRef = useRef(transport);
  transportRef.current = transport;
  const alive = useRef(true);
  const generation = useRef(0);
  const [ws, setWs] = useState<EcoWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [reopen, setReopen] = useState<{ plan: EcoPlan | null; nonce: number }>({ plan: null, nonce: 0 });
  const scrollToMineAfterLoad = useRef(false);
  const [mineScrollRequest, setMineScrollRequest] = useState(0);

  const load = useCallback(async (background: boolean) => {
    const gen = ++generation.current;
    if (!background) { setLoading(true); setLoadError(null); }
    try {
      const data = await transportRef.current.load(schoolYear, period);
      if (!alive.current || gen !== generation.current) return;
      setWs(data); setRefreshError(null); setLoadError(null);
    } catch (e) {
      if (!alive.current || gen !== generation.current) return;
      const msg = errorMessage(e, "לא ניתן לטעון את התוכנית האקולוגית");
      if ([401, 403].includes((e as { status?: number })?.status || 0)) { setWs(null); setLoadError(msg); return; }
      if (background) setRefreshError(msg); else setLoadError(msg);
    } finally {
      // A visible focus refresh can supersede the initial load. Its result is
      // now authoritative too, so it must release the initial loading state.
      if (alive.current && gen === generation.current) setLoading(false);
    }
  }, [schoolYear, period]);

  useEffect(() => { alive.current = true; void load(false); return () => { alive.current = false; }; }, [load]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void load(true); };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [load]);

  useEffect(() => {
    const open = () => {
      scrollToMineAfterLoad.current = true;
      setMineScrollRequest((request) => request + 1);
      setTab("mine");
    };
    window.addEventListener("stepup:eco-open-mine", open);
    return () => window.removeEventListener("stepup:eco-open-mine", open);
  }, []);

  useEffect(() => {
    if (!scrollToMineAfterLoad.current || loading || !ws || tab !== "mine") return;
    if (!ws.canContribute || !ws.questionnaire) {
      scrollToMineAfterLoad.current = false;
      return;
    }

    const timeout = window.setTimeout(() => {
      const target = document.getElementById("eco-my-profile");
      if (target && !target.hidden) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        scrollToMineAfterLoad.current = false;
      }
    }, 80);
    return () => window.clearTimeout(timeout);
  }, [loading, mineScrollRequest, tab, ws]);

  const mutate = useCallback(async (input: EcoInput) => {
    const res = await transportRef.current.mutate(schoolYear, period, input);
    if (!alive.current) throw new Error("ההקשר השתנה לפני סיום הפעולה");
    return res;
  }, [schoolYear, period]);

  const refetch = useCallback(async () => {
    await load(true);
  }, [load]);

  if (loading) return <div className="eco-card" style={{ display: "grid", gap: 10 }} data-testid="eco-loading" aria-busy="true">
    <div className="eco-skel" style={{ width: "40%" }} /><div className="eco-skel" /><div className="eco-skel" style={{ width: "75%" }} />
  </div>;
  if (loadError || !ws) return <div className="eco-card" data-testid="eco-load-error">
    <div className="eco-alert eco-alert-err" role="alert"><span>{loadError || "לא ניתן לטעון את התוכנית האקולוגית"}</span>
      <button type="button" className="eco-btn eco-btn-sm" onClick={() => void load(false)} data-testid="button-eco-retry">ניסיון חוזר</button></div>
  </div>;

  const canEdit = ws.canContribute && Boolean(ws.questionnaire);
  const teacher = isTeacherProfession(ws.profession);
  // Own answers are per author AND per current profession: never reuse another role's questionnaire.
  const own = ws.contributions.find((c) => c.author_id === ws.currentUserId && (c.profession === ws.profession || (teacher && isTeacherProfession(c.profession))));
  const tabs: Array<{ id: Tab; label: string }> = [
    ...(canEdit ? [{ id: "mine" as const, label: teacher ? "הפרופיל שלי · גננת" : "התצפית שלי" }] : []),
    ...(ws.manager ? [{ id: "plan" as const, label: "בניית תוכנית" }] : []),
    ...(ws.manager || ws.plans.length ? [{ id: "history" as const, label: `גרסאות (${ws.plans.length})` }] : []),
    ...(ws.manager ? [{ id: "settings" as const, label: "צוות והגדרות" }] : []),
  ];
  const active = tab && tabs.some((t) => t.id === tab) ? tab : tabs[0]?.id;
  const latestVersion = ws.plans.reduce((m, p) => Math.max(m, p.version), 0);
  const approvedGoals = approvedEcologicalGoalOptions(ws.plans);
  const goalHistoryOptions = approvedEcologicalGoalOptions(ws.plans, true);

  if (!tabs.length) return <div className="eco-card" data-testid="eco-no-access">
    <p className="eco-h3">אין לך פעולות זמינות בתוכנית האקולוגית</p>
    <p className="eco-muted" style={{ margin: 0 }}>
      {ws.canContribute && !ws.questionnaire ? "לא נמצא שאלון מאושר עבור המקצוע שבפרופיל שלך." : "תצפית נשמרת על ידי אנשי מקצוע משויכים או גננת שהוגדרה בעמוד הצוות ומשויכת לילד/ה. התוכנית המשותפת מורכבת על ידי מנהל/ת הארגון."}
    </p>
  </div>;

  return <>
    <div className="eco-row eco-workspace-toolbar" style={{ justifyContent: "space-between" }}>
      <div className="eco-tabs" role="tablist" style={{ flex: 1 }}>
        {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={active === t.id} className="eco-tab" onClick={() => setTab(t.id)} data-testid={`tab-eco-${t.id}`}>{t.label}</button>)}
      </div>
      <span className="eco-muted eco-term" data-testid="text-eco-term">{ws.child.name} · {schoolYear} · {periodLabel(period)}</span>
    </div>
    {refreshError && <div className="eco-alert eco-alert-err" role="alert" data-testid="error-eco-refresh"><span>רענון הנתונים נכשל: {refreshError}. הטפסים הפתוחים לא אופסו.</span>
      <button type="button" className="eco-btn eco-btn-sm" onClick={() => void refetch()}>ניסיון חוזר</button></div>}

    <div hidden={active !== "mine"} id="eco-my-profile" data-testid="eco-my-profile">
      {teacher && canEdit && <div className="eco-alert eco-alert-ok" role="note" data-testid="text-teacher-directions">כאן ממלאים את שאלון הגננת שלך עבור הילד/ה. התשובות נשמרות בנפרד תחת שמך ואינן משנות פרופיל של מטפל/ת אחר/ת. מנהל/ת הארגון ישלב/תשלב אותן בתוכנית המשותפת.</div>}
        {canEdit && ws.questionnaire && <ContributionEditor key={`${ws.currentUserId}:${ws.profession}`} questionnaire={ws.questionnaire} environments={ws.environments} domains={ws.domains} own={own}
          approvedGoals={approvedGoals}
         childAge={ws.child.age} settingType={ws.educationalSettingType}
        onSave={async (content, expectedVersion) => { await mutate({ action: "contribution", expectedVersion, content }); await refetch(); }} />}
    </div>
    {ws.manager && <div hidden={active !== "plan"}>
        <PlanBuilder key={`${ws.currentUserId}:${reopen.nonce}`} reopen={reopen.plan} latestVersion={latestVersion} contributions={ws.contributions} goalProposals={ws.goalProposals}
           goalHistoryOptions={goalHistoryOptions}
          environments={ws.environments} domains={ws.domains} overarchingGoals={ws.overarchingGoals} childAge={ws.child.age} settingType={ws.educationalSettingType} mutate={mutate} onSaved={refetch} />
    </div>}
    {active === "history" && <PlanHistory plans={ws.plans} domains={ws.domains} canReopen={ws.manager}
      progress={ws.progress} onProgress={async (input) => { await mutate(input); await refetch(); }}
       onSendDelivery={(plan) => transportRef.current.sendDelivery(plan.id, schoolYear, period)}
       onRevokeDelivery={(plan) => transportRef.current.revokeDelivery(plan.id, schoolYear, period)}
      onReopen={(plan) => transition(() => { setReopen((r) => ({ plan, nonce: r.nonce + 1 })); setTab("plan"); }, undefined, ["plan"])}
      onDownload={(plan) => transportRef.current.download(plan.id, schoolYear, period)} />}
    {ws.manager && <div hidden={active !== "settings"} style={{ display: active === "settings" ? "grid" : undefined, gap: 16 }}>
      <TeamPermissions team={ws.team} organizationId={organizationId || ws.organizationId} />
      <EnvironmentConfig environments={ws.environments} configVersion={ws.configVersion}
        onSave={async (environments, expectedVersion) => { await mutate({ action: "configuration", expectedVersion, environments }); await refetch(); }} />
    </div>}
  </>;
}

export default EcologicalPanel;
