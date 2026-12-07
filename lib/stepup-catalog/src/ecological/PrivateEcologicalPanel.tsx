import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { EcoInput, EcoPlan, EcoTransport, EcoWorkspace } from "../ecological-types";
import { approvedEcologicalGoalOptions } from "../ecological-types";
import { EcoStyles } from "./EcoStyles";
import { ContributionEditor } from "./ContributionEditor";
import { PlanBuilder } from "./PlanBuilder";
import { PlanHistory } from "./PlanHistory";
import { UnsavedChanges, useEcoTransition, type EcoGuard } from "./UnsavedChanges";
import { defaultTerm, errorMessage, PERIODS, periodLabel, yearOptions } from "./util";

type PrivateTransport = Pick<EcoTransport, "load" | "mutate">;
export type PrivateEcologicalPanelProps = {
  childId: string;
  transport: PrivateTransport;
  userId?: string;
  ownerTools?: ReactNode;
  guardBridge?: (guard: EcoGuard) => ReactNode;
};

export function PrivateEcologicalPanel(props: PrivateEcologicalPanelProps) {
  return <UnsavedChanges key={`${props.userId ?? ""}:${props.childId}`} bridge={props.guardBridge}>
    <PrivateEcologicalContent {...props} />
  </UnsavedChanges>;
}

function PrivateEcologicalContent({
  childId,
  transport,
  ownerTools,
}: PrivateEcologicalPanelProps) {
  const [term, setTerm] = useState(defaultTerm);
  const transition = useEcoTransition();

  return <section className="eco" dir="rtl" data-testid="private-eco-panel">
    <EcoStyles />
    <div className="eco-card eco-head">
      <div className="eco-brand">
        <div>
          <h2 className="eco-title">תל״א אקולוגית פרטית</h2>
          <p className="eco-sub">כל איש צוות שומר תצפית מקצועית נפרדת; בעל/ת התיק בוחר/ת את המקורות ושומר/ת את התוכנית.</p>
        </div>
      </div>
      <div className="eco-row">
        <select className="eco-select" style={{ width: "auto" }} aria-label="שנת לימודים" value={term.schoolYear}
          onChange={(event) => {
            const schoolYear = event.target.value;
            transition(() => setTerm((current) => ({ ...current, schoolYear })));
          }} data-testid="select-private-eco-year">
          {yearOptions(defaultTerm().schoolYear).map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
        <select className="eco-select" style={{ width: "auto" }} aria-label="תקופה" value={term.period}
          onChange={(event) => {
            const period = event.target.value;
            transition(() => setTerm((current) => ({ ...current, period })));
          }} data-testid="select-private-eco-period">
          {PERIODS.map((period) => <option key={period.id} value={period.id}>{period.label}</option>)}
        </select>
      </div>
    </div>
    <PrivateWorkspaceView
      key={`${childId}:${term.schoolYear}:${term.period}`}
      childId={childId}
      transport={transport}
      schoolYear={term.schoolYear}
      period={term.period}
      ownerTools={ownerTools}
    />
  </section>;
}

type Tab = "mine" | "plan" | "history";

function PrivateWorkspaceView({
  childId,
  transport,
  schoolYear,
  period,
  ownerTools,
}: {
  childId: string;
  transport: PrivateTransport;
  schoolYear: string;
  period: string;
  ownerTools?: ReactNode;
}) {
  const transportRef = useRef(transport);
  transportRef.current = transport;
  const alive = useRef(true);
  const generation = useRef(0);
  const [workspace, setWorkspace] = useState<EcoWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [reopen, setReopen] = useState<{ plan: EcoPlan | null; nonce: number }>({ plan: null, nonce: 0 });
  const transition = useEcoTransition();

  const load = useCallback(async (background: boolean) => {
    const request = ++generation.current;
    if (!background) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const next = await transportRef.current.load(schoolYear, period);
      if (!alive.current || request !== generation.current) return;
      setWorkspace(next);
      setRefreshError(null);
      setLoadError(null);
    } catch (error) {
      if (!alive.current || request !== generation.current) return;
      const message = errorMessage(error, "לא ניתן לטעון את התל״א האקולוגית הפרטית");
      if ([401, 403, 404].includes((error as { status?: number })?.status ?? 0)) {
        setWorkspace(null);
        setLoadError(message);
      } else if (background) {
        setRefreshError(message);
      } else {
        setLoadError(message);
      }
    } finally {
      if (alive.current && request === generation.current) setLoading(false);
    }
  }, [period, schoolYear]);

  useEffect(() => {
    alive.current = true;
    void load(false);
    return () => {
      alive.current = false;
    };
  }, [load]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  const mutate = useCallback(async (input: EcoInput) => {
    const result = await transportRef.current.mutate(schoolYear, period, input);
    if (!alive.current) throw new Error("ההקשר השתנה לפני סיום הפעולה");
    return result;
  }, [period, schoolYear]);
  const refetch = useCallback(async () => load(true), [load]);

  if (loading) return <div className="eco-card" data-testid="private-eco-loading" aria-busy="true">
    <div className="eco-skel" style={{ width: "40%" }} /><div className="eco-skel" /><div className="eco-skel" style={{ width: "75%" }} />
  </div>;
  if (loadError || !workspace) return <div className="eco-card" data-testid="private-eco-load-error">
    <div className="eco-alert eco-alert-err" role="alert">
      <span>{loadError || "לא ניתן לטעון את התל״א האקולוגית הפרטית"}</span>
      <button type="button" className="eco-btn eco-btn-sm" onClick={() => void load(false)} data-testid="button-private-eco-retry">ניסיון חוזר</button>
    </div>
  </div>;

  const canEdit = workspace.canContribute && Boolean(workspace.questionnaire);
  const ownContribution = workspace.contributions.find((entry) =>
    entry.author_id === workspace.currentUserId && entry.profession === workspace.profession,
  );
  const tabs: Array<{ id: Tab; label: string }> = [
    ...(canEdit ? [{ id: "mine" as const, label: "התצפית שלי" }] : []),
    ...(workspace.manager ? [{ id: "plan" as const, label: "הרכבת התוכנית" }] : []),
    ...(workspace.manager || workspace.plans.length > 0
      ? [{ id: "history" as const, label: `גרסאות (${workspace.plans.length})` }]
      : []),
  ];
  const active = tab && tabs.some((item) => item.id === tab) ? tab : tabs[0]?.id;
  const latestVersion = workspace.plans.reduce((max, plan) => Math.max(max, plan.version), 0);
  const approvedGoals = approvedEcologicalGoalOptions(workspace.plans);
  const goalHistoryOptions = approvedEcologicalGoalOptions(workspace.plans, true);

  if (!tabs.length) return <div className="eco-card" data-testid="private-eco-no-access">
    <p className="eco-h3">אין עדיין תוכנית זמינה לצפייה</p>
    <p className="eco-muted" style={{ margin: 0 }}>בעל/ת התיק יוכל/תוכל לשתף גרסה סופית או להעניק הרשאת תצפית מקצועית.</p>
  </div>;

  return <>
    {refreshError && <div className="eco-alert eco-alert-err" role="alert" data-testid="private-eco-refresh-error">
      רענון הנתונים נכשל: {refreshError}. הטופס הפתוח נשאר ללא שינוי.
      <button type="button" className="eco-btn eco-btn-sm" onClick={() => void refetch()}>ניסיון חוזר</button>
    </div>}
    {workspace.manager && ownerTools}
    <div className="eco-row eco-workspace-toolbar" style={{ justifyContent: "space-between" }}>
      <div className="eco-tabs" role="tablist" style={{ flex: 1 }}>
        {tabs.map((item) => <button key={item.id} type="button" role="tab" aria-selected={active === item.id}
          className="eco-tab" onClick={() => setTab(item.id)} data-testid={`tab-private-eco-${item.id}`}>
          {item.label}
        </button>)}
      </div>
      <span className="eco-muted eco-term" data-testid="text-private-eco-term">
        {workspace.child.name} · {schoolYear} · {periodLabel(period)}
      </span>
    </div>
    {active === "mine" && canEdit && workspace.questionnaire && <div id="private-eco-my-observation">
      <ContributionEditor
        key={`${workspace.currentUserId}:${workspace.profession}`}
        privateScope
        questionnaire={workspace.questionnaire}
        environments={workspace.environments}
        domains={workspace.domains}
        own={ownContribution}
        childAge={workspace.child.age}
        approvedGoals={approvedGoals}
        onSave={async (content, expectedVersion) => {
          await mutate({ action: "contribution", expectedVersion, content });
          await refetch();
        }}
      />
    </div>}
    {workspace.manager && <div hidden={active !== "plan"}>
      <PlanBuilder
        key={`${workspace.currentUserId}:${reopen.nonce}`}
        privateScope
        reopen={reopen.plan}
        latestVersion={latestVersion}
        contributions={workspace.contributions}
        environments={workspace.environments}
        domains={workspace.domains}
        overarchingGoals={workspace.overarchingGoals}
        goalHistoryOptions={goalHistoryOptions}
        childAge={workspace.child.age}
        mutate={mutate}
        onSaved={refetch}
      />
    </div>}
    {active === "history" && <PlanHistory
      plans={workspace.plans}
      domains={workspace.domains}
      canReopen={workspace.manager}
      onReopen={(plan) => transition(() => {
        setReopen((current) => ({ plan, nonce: current.nonce + 1 }));
        setTab("plan");
      }, undefined, ["plan"])}
    />}
  </>;
}

export default PrivateEcologicalPanel;
