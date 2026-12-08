import React, { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { OrganizationCapabilityBoundary } from "@workspace/stepup-catalog/capability-boundary";
import { capabilityAvailable, type CapabilityPolicy } from "@workspace/stepup-catalog/organization-capabilities";
import { Link as WouterLink, Route, Router as WouterRouter, Switch, useLocation, useParams } from 'wouter';
import type { LinkProps as WouterLinkProps } from 'wouter';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bell,
  Building2,
  BriefcaseMedical,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  ClipboardList,
  Copy,
  FileText,
  Filter,
  Link2,
  LayoutDashboard,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Search,
  Share2,
  ShieldCheck,
  Stethoscope,
  Target,
  Trash2,
  TrendingUp,
  UserRoundCheck,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import '@/index.css';

function organizationIdFromLocation(location: string) {
  const match = location.match(/^\/org\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function innerWorkspacePath(location: string) {
  const match = location.match(/^\/org\/[^/]+(\/.*)?$/);
  if (!match) return location || "/";
  return match[1] || "/";
}

function withOrganization(location: string, path: string) {
  const organizationId = organizationIdFromLocation(location);
  if (!organizationId) return path;
  return path === "/"
    ? `/org/${encodeURIComponent(organizationId)}`
    : `/org/${encodeURIComponent(organizationId)}${path}`;
}

type OrgLinkProps = Omit<Extract<WouterLinkProps, { asChild?: false }>, "href" | "to"> & { href: string };

function OrgLink({ href, ...props }: OrgLinkProps) {
  const [location] = useLocation();
  const nextHref = withOrganization(location, href);
  return <WouterLink {...props} href={nextHref} />;
}
import {
  createSchoolClinicChild,
  createSchoolClinicClass,
  createSchoolClinicGoal,
  createSchoolClinicNote,
  createSchoolClinicSession,
  deleteSchoolClinicChild,
  getSchoolClinicWorkspace,
  removeSchoolClinicMember,
  reviewOrganizationJoinRequest,
  requestOrganizationJoin,
  SchoolClinicApiError,
  setSchoolClinicOrganizationId,
  syncSchoolClinicActiveGoals,
  updateSchoolClinicChild,
  updateSchoolClinicClass,
  type OrganizationClassRecord,
} from '@/lib/schoolClinicApi';
import { migrateLegacyChildAssignments } from '@/lib/childAssignments';
import { supabase } from '@/integrations/supabase/client';
import { EcologicalPanelMount } from '@/components/EcologicalPanelMount';
import { ClinicalRecord, type ClinicIep, type ClinicObservation, type ClinicProfile } from '@/components/ClinicalRecord';
import { OrganizationPlanDocumentsPanel } from '@/components/OrganizationPlanDocumentsPanel';
import { ChildEducationalSettingPanel, OrganizationEducationalSettingsPanel } from '@/components/EducationalSettingsPanels';
import { OrganizationClassesPanel } from '@/components/OrganizationClassesPanel';
import type { ChildActiveTrack, EducationalSettingType } from "@workspace/stepup-catalog/educational-settings";
import { getChildActiveTrackLabel, getDefaultChildActiveTrack, getEducationalPlanFamily, getEducationalSetting, isChildActiveTrack, isPrimaryPlanSchemaAvailable } from "@workspace/stepup-catalog/educational-settings";

type ChildStatus = 'פעיל' | 'ממתין לשיבוץ' | 'בתהליך קליטה';
type TeamStatus = 'פעיל' | 'מוזמן' | 'לא פעיל';
type Role = 'מנהל/ת מערכת' | 'מנהל/ת ארגון' | 'רכז/ת' | 'מטפל/ת' | 'מורה' | 'הורה' | 'צפייה בלבד';
type OrgKind = 'בית ספר' | 'ארגון';
type AssignmentRole = 'מובילה' | 'מטפלת נוספת' | 'יועצת' | 'צפייה בלבד';
type AssignmentChoice = 'מטפל/ת' | 'יועצת' | 'צפייה בלבד';
type ChildAssignment = { id: string; therapistId: string; role: AssignmentRole; status: 'פעילה' | 'לא פעילה'; startDate: string; endDate?: string };
type Child = { id: string; name: string; age: number; classId?: string | null; className: string; status: ChildStatus; activeTrack: ChildActiveTrack; activeTrackManuallySet: boolean; assignments: ChildAssignment[]; therapistId?: string; educationalSettingType?: EducationalSettingType | null; updated: string; goals: number; progress: number };
type TeamMember = { id: string; name: string; role: Role; focus: string; status: TeamStatus; email: string; initials: string };
type Session = {
  id: string;
  childId: string;
  therapistId: string;
  date: string;
  type: string;
  note: string;
  formData?: Record<string, unknown>;
};
type SessionGoalStatus = "not_started" | "in_progress" | "achieved";
type Goal = {
  id: string;
  childId: string;
  title: string;
  progress: number;
  category: string;
  ownerTherapistId?: string;
  shared?: boolean;
  sourceTrack?: "tachi" | "ecological_tala" | "therapist_standalone";
  sourceKey?: string;
  sourcePlanId?: string;
  sourceGoalId?: string;
  sourceObjectiveId?: string;
  sourceMetadata?: Record<string, unknown>;
  isActive?: boolean;
};

type Note = { id: string; childId: string; authorId: string; authorName?: string; body: string; createdAt: string };
type Task = { id: string; title: string; meta: string; priority: 'גבוהה' | 'רגילה'; done: boolean };
type ActivityItem = { id: string; text: string; time: string; tone: 'teal' | 'coral' | 'sand' };
type Organization = { id: string; name: string; type: OrgKind; connectionCode: string; createdAt?: string };
type JoinRequest = { id: string; orgId?: string; name: string; email: string; profession: string; requestedRole: Role; status: 'ממתין לאישור' | 'אושר' | 'נדחה'; createdAt: string };
type AuditEntry = { id: string; action?: string; entity_type?: string; entity_id?: string; created_at?: string };
type Store = { capabilities?: CapabilityPolicy; educationalSettings: { enabledSettingTypes: EducationalSettingType[]; currentSchoolYear: string; setupRequired: boolean }; classes: OrganizationClassRecord[]; classesSetupRequired: boolean; children: Child[]; team: TeamMember[]; sessions: Session[]; goals: Goal[]; notes: Note[]; ieps: ClinicIep[]; observations: ClinicObservation[]; clinicalProfiles: ClinicProfile[]; audit: AuditEntry[]; currentUserId: string; currentUserName: string; currentUserProfession: string; currentUserRole: 'admin' | 'manager' | 'member'; tasks: Task[]; activities: ActivityItem[]; org: OrgKind; organization: Organization; organizations: Organization[]; activeOrganizationId: string; joinRequests: JoinRequest[] };

const navItems: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/', label: 'סקירה כללית', icon: LayoutDashboard },
  { href: '/children', label: 'ילדים', icon: Users },
  { href: '/team', label: 'צוות', icon: BriefcaseMedical },
  { href: '/organization', label: 'ארגון', icon: Link2 },
  { href: '/reports', label: 'דוחות והתקדמות', icon: BarChart3 },
];

function inviteUrl(code: string) {
  return `https://STEPUPAPP.CO/stepup-school-clinic/join/${encodeURIComponent(code)}`;
}

function todayIso() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function iepPeriodLabel(period: string) {
  if (period === "beginning" || period === "תחילת שנה") return "תחילת שנה";
  if (period === "mid" || period === "אמצע שנה") return "אמצע שנה";
  if (period === "end" || period === "סוף שנה") return "סוף שנה";
  return period;
}

function currentSchoolTerm(date = new Date()) {
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const startYear = month >= 9 ? year : year - 1;
  const period = month >= 9 && month <= 11 ? "תחילת שנה" : month === 12 || month <= 3 ? "אמצע שנה" : "סוף שנה";
  return { schoolYear: `${startYear}-${startYear + 1}`, period };
}

function normalizeIep(iep: any): ClinicIep {
  const goals = Array.isArray(iep?.content?.goals)
    ? iep.content.goals.map((goal: any) => typeof goal?.description === "string" ? goal.description.trim() : "").filter(Boolean)
    : [];
  return {
    id: String(iep?.id ?? ""),
    childId: String(iep?.childId || iep?.child_id || ""),
    schoolYear: String(iep?.schoolYear || iep?.school_year || ""),
    period: String(iep?.period || ""),
    isActive: iep?.isActive === true || iep?.is_active === true,
    summary: typeof iep?.content?.summary === "string" ? iep.content.summary : "",
    goals,
    createdAt: String(iep?.createdAt || iep?.created_at || ""),
  };
}

function sessionProfession(value?: string) {
  const normalized = (value || "").trim().toLocaleLowerCase("he-IL");
  if (!normalized) return "";
  if (normalized === "גננת" || normalized === "kindergarten_teacher") return "גננת";
  if (normalized.includes("קלינ") || normalized.includes("שפה ותקשורת")) return "קלינאות תקשורת";
  if (normalized.includes("ריפוי בעיסוק") || normalized.includes("מרפא")) return "ריפוי בעיסוק";
  if (normalized.includes("פיזיותרפ")) return "פיזיותרפיה";
  if (
    normalized === "class_teacher"
    || normalized.includes("מחנכת כיתה")
    || normalized.includes("מורה לחינוך מיוחד")
  ) return "חינוך מיוחד";
  if (normalized.includes("חינוך מיוחד") || normalized.includes("הוראה מותאמת")) return "חינוך מיוחד";
  if (normalized.includes("ניתוח התנהגות") || normalized.includes("aba")) return "ניתוח התנהגות";
  if (normalized.includes("טיפול רגשי") || normalized.includes("מטפל רגשי") || normalized.includes("מטפלת רגשית")) return "טיפול רגשי";
  return "";
}

function describeAudit(entry: AuditEntry, children: Child[]): ActivityItem {
  const action = String(entry.action || "").toLowerCase();
  const labels: Record<string, string> = {
    school_clinic_children: "רשומת ילד/ה",
    school_clinic_child_assignments: "שיבוץ",
    school_clinic_goals: "מטרה",
    school_clinic_sessions: "מפגש",
    school_clinic_notes: "הערה",
    school_clinic_ieps: "תל״א",
    school_clinic_observations: "תצפית",
    school_clinic_reports: "דוח",
    school_clinic_parent_conversations: "שיחת הורים",
    school_clinic_child_profiles: "פרופיל מקצועי",
  };
  const label = labels[String(entry.entity_type || "")] || "רשומה";
  const verb = action === "insert" ? "נוספה" : action === "delete" ? "הוסרה" : "עודכנה";
  const childName = children.find((child) => child.id === entry.entity_id)?.name;
  return {
    id: String(entry.id),
    text: childName ? `${verb} ${label} עבור ${childName}` : `${verb} ${label}`,
    time: entry.created_at ? new Date(entry.created_at).toLocaleString("he-IL") : "",
    tone: action === "delete" ? "coral" : action === "insert" ? "teal" : "sand",
  };
}

function managementSummary(children: Child[]) {
  if (!children.length) return "אין עדיין ילדים בתצוגה, ולכן אין סיכום התקדמות.";
  const average = Math.round(children.reduce((sum, child) => sum + child.progress, 0) / children.length);
  const waiting = children.filter((child) => child.status === "ממתין לשיבוץ");
  const withoutGoals = children.filter((child) => child.goals === 0);
  const lowProgress = children.filter((child) => child.goals > 0 && child.progress < 40);
  const parts = [`בתצוגה ${children.length} ילדים, וההתקדמות הממוצעת היא ${average}%.`];
  if (waiting.length) parts.push(`ממתינים לשיבוץ: ${waiting.map((child) => child.name).join(", ")}.`);
  if (withoutGoals.length) parts.push(`עדיין בלי מטרות: ${withoutGoals.map((child) => child.name).join(", ")}.`);
  if (lowProgress.length) parts.push(`התקדמות מתחת ל-40%: ${lowProgress.map((child) => `${child.name} (${child.progress}%)`).join(", ")}.`);
  if (!waiting.length && !withoutGoals.length && !lowProgress.length) {
    parts.push("כל הילדים בתצוגה משובצים ויש להם מטרות.");
  }
  return parts.join(" ");
}

function initials(name: string) {
  return name.split(' ').slice(0, 2).map((word) => word[0]).join('');
}
function therapistName(team: TeamMember[], id?: string) {
  return team.find((member) => member.id === id)?.name ?? 'טרם שובץ';
}
function childAssignments(child: Child): ChildAssignment[] {
  return migrateLegacyChildAssignments(child).assignments;
}

function activeChildAssignments(child: Child) {
  return childAssignments(child).filter((assignment) => assignment.status === 'פעילה');
}
function assignedMembers(team: TeamMember[], child: Child) {
  return activeChildAssignments(child)
    .map((assignment) => ({ assignment, member: team.find((item) => item.id === assignment.therapistId) }))
    .filter((item): item is { assignment: ChildAssignment; member: TeamMember } => Boolean(item.member));
}
function assignmentChoice(role: AssignmentRole): AssignmentChoice {
  if (role === 'יועצת' || role === 'צפייה בלבד') return role;
  return 'מטפל/ת';
}
function storedAssignmentRole(choice: AssignmentChoice): AssignmentRole {
  if (choice === 'יועצת' || choice === 'צפייה בלבד') return choice;
  return 'מטפלת נוספת';
}
function assignmentCanDocument(role: AssignmentRole) {
  return role === 'מובילה' || role === 'מטפלת נוספת';
}
function assignmentRoleLabel(role: AssignmentRole, member?: TeamMember) {
  if (role === 'יועצת' || role === 'צפייה בלבד') return role;
  return member?.focus || 'מטפל/ת';
}
function statusClass(status: string) {
  if (status === 'פעיל') return 'chip-teal';
  if (status === 'מוזמן' || status === 'בתהליך קליטה') return 'chip-coral';
  if (status === 'ממתין לשיבוץ') return 'chip-sand';
  return 'chip-slate';
}

function IconButton({ label, onClick, children, testId }: { label: string; onClick?: () => void; children: ReactNode; testId: string }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="btn btn-ghost btn-sm" data-testid={testId}>{children}</button>;
}

function Modal({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-head">
        <div><h2 className="modal-title">{title}</h2>{subtitle && <p className="page-subtitle">{subtitle}</p>}</div>
        <button type="button" onClick={onClose} className="modal-close" aria-label="סגירה" data-testid="button-close-modal"><X size={18} /></button>
      </div>
      {children}
    </div>
  </div>;
}

function Sidebar({ store, activeOrganizationId, onOrganizationChange }: { store: Store; activeOrganizationId: string; onOrganizationChange: (id: string) => void }) {
  const [location] = useLocation();
  const innerLocation = innerWorkspacePath(location);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const displayName = store.currentUserName || "מנהל/ת הארגון";
  const displayRole = store.currentUserRole === "admin" ? "מנהל/ת מערכת" : "מנהל/ת ארגון";
  const handleLogout = async () => {
    if (supabase) await supabase.auth.signOut();
    window.location.href = '/stepup/auth';
  };
  return <aside className="sidebar">
    <div style={{ padding: '27px 23px 24px', borderBottom: '1px solid hsl(var(--sidebar-border))' }}>
      <OrgLink href="/" style={{ display: 'flex', alignItems: 'center', gap: 11, color: 'inherit', textDecoration: 'none' }} data-testid="link-logo">
        <span style={{ width: 36, height: 36, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'hsl(var(--sidebar-primary))', color: 'hsl(var(--sidebar-primary-foreground))' }}><Stethoscope size={20} /></span>
        <span><strong style={{ display: 'block', fontSize: '1.15rem', letterSpacing: '-.03em' }}>StepUp</strong><small style={{ opacity: .62, fontSize: '.73rem' }}>מרחב ארגוני</small></span>
      </OrgLink>
    </div>
    <div style={{ padding: '22px 14px' }}>
      <label style={{ display:'block', fontSize:'.68rem', opacity:.55, fontWeight:700, margin:'0 10px 7px' }}>ארגון פעיל</label>
      <div style={{ position:'relative', margin:'0 4px 22px' }}>
        <select value={activeOrganizationId} onChange={(event) => onOrganizationChange(event.target.value)} className="select" style={{ color:'inherit', background:'hsl(var(--sidebar-accent))', borderColor:'hsl(var(--sidebar-border))', appearance:'none', paddingLeft:30 }} data-testid="select-organization">
          {store.organizations.map((organization) => (
            <option key={organization.id} value={organization.id}>{organization.type} — {organization.name}</option>
          ))}
        </select>
        <ChevronDown size={15} style={{ position:'absolute', left:10, top:14, pointerEvents:'none', opacity:.7 }} />
      </div>
      <nav aria-label="ניווט ראשי" className="sidebar-nav">
        {navItems.map(({ href, label, icon: Icon }) => <OrgLink href={href} key={href} className={`nav-link ${innerLocation === href || (href !== '/' && innerLocation.startsWith(href)) ? 'active' : ''}`} data-testid={`link-nav-${label}`}>
          <Icon size={18} /><span>{label}</span>{href === '/children' && <span className="nav-count">{store.children.length}</span>}
        </OrgLink>)}
      </nav>
    </div>
    <div style={{ position:'absolute', bottom:0, right:0, left:0, padding:'15px 18px', borderTop:'1px solid hsl(var(--sidebar-border))' }}>
      <div style={{ display:'flex', alignItems:'center', gap:10, position:'relative' }}>
        <div className="avatar" style={{ background:'hsl(var(--sidebar-primary)/.18)', color:'hsl(var(--sidebar-primary))' }}>{initials(displayName)}</div>
        <div style={{ minWidth:0 }}><strong style={{ display:'block', fontSize:'.85rem' }}>{displayName}</strong><small style={{ opacity:.58 }}>{displayRole}</small></div>
        <button
          type="button"
          onClick={() => setAccountMenuOpen((open) => !open)}
          className="btn btn-ghost btn-sm"
          style={{ marginRight:'auto', color:'inherit', padding:6, minWidth:32 }}
          aria-label="אפשרויות חשבון"
          aria-expanded={accountMenuOpen}
          data-testid="button-account-menu"
        >
          <MoreHorizontal size={17} />
        </button>
        {accountMenuOpen && (
          <div
            role="menu"
            style={{ position:'absolute', bottom:'calc(100% + 9px)', left:0, right:0, padding:6, borderRadius:12, background:'hsl(var(--sidebar-accent))', border:'1px solid hsl(var(--sidebar-border))', boxShadow:'0 12px 30px rgb(0 0 0 / .2)', zIndex:20 }}
          >
            <button
              type="button"
              role="menuitem"
              className="btn btn-ghost btn-sm"
              style={{ width:'100%', justifyContent:'flex-start', color:'inherit' }}
              onClick={() => window.location.reload()}
              data-testid="button-refresh-organization"
            >
              רענון נתוני הארגון
            </button>
            <button
              type="button"
              role="menuitem"
              className="btn btn-ghost btn-sm"
              style={{ width:'100%', justifyContent:'flex-start', color:'inherit' }}
              onClick={() => { window.location.href = '/stepup/'; }}
              data-testid="button-return-to-stepup"
            >
              חזרה ל־StepUp
            </button>
            <button
              type="button"
              role="menuitem"
              className="btn btn-ghost btn-sm"
              style={{ width:'100%', justifyContent:'flex-start', color:'hsl(0 65% 58%)' }}
              onClick={() => void handleLogout()}
              data-testid="button-logout"
            >
              התנתקות
            </button>
          </div>
        )}
      </div>
    </div>
  </aside>;
}

function MobileHeader({ organizations, activeOrganizationId, onOrganizationChange }: { organizations: Organization[]; activeOrganizationId: string; onOrganizationChange: (id: string) => void }) {
  const [location] = useLocation();
  const innerLocation = innerWorkspacePath(location);
  return <><div className="mobile-top"><div style={{ display:'flex', alignItems:'center', gap:9 }}><span style={{ width:32, height:32, display:'grid', placeItems:'center', borderRadius:10, background:'hsl(var(--sidebar-primary))', color:'hsl(var(--sidebar-primary-foreground))' }}><Stethoscope size={18} /></span><strong>StepUp</strong></div><select value={activeOrganizationId} onChange={(event) => onOrganizationChange(event.target.value)} style={{ color:'inherit', background:'transparent', border:0, fontWeight:700 }} data-testid="select-organization-mobile">{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></div><nav className="mobile-nav">{navItems.map(({ href, label }) => <OrgLink key={href} href={href} className={innerLocation === href ? 'active' : ''} data-testid={`link-mobile-nav-${label}`}>{label}</OrgLink>)}</nav></>;
}

function Shell({ store, children, onOrganizationChange }: { store: Store; children: ReactNode; onOrganizationChange: (organizationId: string) => void }) {
  return <div className="app-shell" dir="rtl"><Sidebar store={store} activeOrganizationId={store.activeOrganizationId} onOrganizationChange={onOrganizationChange} /><div className="main-area"><MobileHeader organizations={store.organizations} activeOrganizationId={store.activeOrganizationId} onOrganizationChange={onOrganizationChange} /><div className="content-wrap">{children}</div></div></div>;
}

function StatCard({ label, value, note, icon: Icon, accent }: { label: string; value: string | number; note: string; icon: LucideIcon; accent?: string }) {
  return <div className="card stat-card animate-in" style={{ borderTop: `3px solid ${accent ?? 'hsl(var(--primary))'}` }} data-testid={`stat-${label}`}><Icon size={20} style={{ color:accent ?? 'hsl(var(--primary))', marginBottom:10 }} /><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>;
}

function Overview({ store, openAddChild }: { store: Store; openAddChild: () => void }) {
  const canCreateOrganizationChild = store.currentUserRole === "manager";
  const active = store.children.filter((child) => child.status === 'פעיל').length;
  const pendingRequests = store.joinRequests.filter((request) => request.status === 'ממתין לאישור');
  const activeAssignments = store.children.reduce((total, child) => total + activeChildAssignments(child).length, 0);
  const activeTeam = store.team.filter((member) => member.status === 'פעיל').length;
  const averageProgress = store.children.length
    ? Math.round(store.children.reduce((total, child) => total + child.progress, 0) / store.children.length)
    : 0;
  const today = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  return <main>
    <div className="page-header animate-in">
      <div><div className="eyebrow">{today}</div><h1 className="page-title">בוקר טוב, {store.currentUserName || 'מנהל/ת הארגון'}</h1><p className="page-subtitle">הנה תמונת המצב של {store.organization.name}.</p></div>
      {canCreateOrganizationChild ? (
        <button type="button" className="btn btn-primary" onClick={openAddChild} data-testid="button-add-child-overview"><Plus size={18} />ילד/ה חדש/ה</button>
      ) : (
        <span className="page-subtitle">הוספת ילד/ה מתבצעת רק על ידי מנהל/ת הארגון.</span>
      )}
    </div>
    <div className="stats-grid r-grid-4">
      <StatCard label="ילדים פעילים" value={active} note={`מתוך ${store.children.length} ילדים בארגון`} icon={Users} />
      <StatCard label="חברי צוות" value={store.team.length} note={`${activeTeam} פעילים כרגע`} icon={BriefcaseMedical} accent="hsl(var(--accent))" />
      <StatCard label="בקשות הצטרפות" value={pendingRequests.length} note={pendingRequests.length ? "ממתינות לאישור" : "אין בקשות ממתינות"} icon={UserRoundCheck} accent="hsl(42 73% 56%)" />
      <StatCard label="שיבוצי ילדים" value={activeAssignments} note={`התקדמות ממוצעת ${averageProgress}%`} icon={ClipboardList} accent="hsl(205 51% 55%)" />
    </div>
    <div className="r-split">
      <section className="card animate-in delay-1" style={{ padding:22 }}>
        <div className="section-head"><div><h2 className="section-title">בקשות הצטרפות</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>בקשות אמיתיות שממתינות לאישור שלך</p></div><OrgLink href="/team" className="section-link" data-testid="link-review-join-requests-overview">לכל הבקשות <ArrowLeft size={14} style={{ verticalAlign:'middle' }} /></OrgLink></div>
        {pendingRequests.length ? <div style={{ display:'grid', gap:4 }}>{pendingRequests.slice(0, 4).map((request) => <div key={request.id} style={{ display:'flex', alignItems:'center', gap:12, padding:'13px 0', borderBottom:'1px solid hsl(var(--border))' }} data-testid={`overview-join-request-${request.id}`}>
          <div className="avatar">{initials(request.name)}</div>
          <div style={{ flex:1, minWidth:0 }}><div style={{ fontWeight:700 }}>{request.name}</div><small style={{ color:'hsl(var(--muted-foreground))' }}>{request.profession} · {request.createdAt}</small></div>
          <span className="chip chip-coral">ממתינה</span>
        </div>)}</div> : <p className="page-subtitle" style={{ lineHeight:1.7 }}>אין כרגע בקשות הצטרפות ממתינות.</p>}
      </section>
      <section className="card animate-in delay-2" style={{ padding:22 }}>
        <div className="section-head"><h2 className="section-title">פעילות אחרונה</h2><span aria-label="התראות" style={{ color:'hsl(var(--muted-foreground))' }}><Bell size={17} /></span></div>
        {store.activities.length ? <div style={{ display:'grid', gap:17 }}>{store.activities.map((activity) => <div key={activity.id} style={{ display:'flex', gap:11 }} data-testid={`activity-${activity.id}`}><span className="activity-dot" style={{ background: activity.tone === 'coral' ? 'hsl(var(--accent))' : activity.tone === 'sand' ? 'hsl(42 73% 60%)' : 'hsl(var(--primary))' }} /><div><div style={{ fontSize:'.88rem', lineHeight:1.45, fontWeight:600 }}>{activity.text}</div><small style={{ color:'hsl(var(--muted-foreground))' }}>{activity.time}</small></div></div>)}</div> : <p className="page-subtitle" style={{ lineHeight:1.7 }}>אין עדיין פעילות ארגונית להצגה.</p>}
        <div style={{ marginTop:22, paddingTop:16, borderTop:'1px solid hsl(var(--border))', display:'flex', alignItems:'center', justifyContent:'space-between' }}><span style={{ fontSize:'.82rem', color:'hsl(var(--muted-foreground))' }}>סטטוס הצוות</span><span className="chip chip-teal"><span style={{ width:6, height:6, borderRadius:'50%', background:'currentColor' }} /> {activeTeam} פעילים</span></div>
      </section>
    </div>
    <section className="card animate-in delay-3" style={{ padding:22, marginTop:18 }}>
      <div className="section-head"><div><h2 className="section-title">מבט מהיר על התקדמות</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>ממוצע התקדמות לפי ילד/ה</p></div><OrgLink href="/reports" className="section-link" data-testid="link-view-reports">לכל הדוחות <ArrowLeft size={14} style={{ verticalAlign:'middle' }} /></OrgLink></div>
      <div className="r-progress-grid">{store.children.map((child) => <OrgLink href={`/children/${child.id}`} key={child.id} style={{ textDecoration:'none', color:'inherit', padding:'11px 10px', borderRadius:12 }} className="hover-elevate" data-testid={`card-progress-${child.id}`}><div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:11 }}><div className="avatar" style={{ width:31, height:31, fontSize:'.73rem' }}>{initials(child.name)}</div><strong style={{ fontSize:'.84rem' }}>{child.name}</strong></div><div className="progress-track"><div className="progress-fill" style={{ width:`${child.progress}%` }} /></div><div style={{ display:'flex', justifyContent:'space-between', marginTop:6, fontSize:'.75rem', color:'hsl(var(--muted-foreground))' }}><span>{child.goals} מטרות</span><strong style={{ color:'hsl(var(--primary))' }}>{child.progress}%</strong></div></OrgLink>)}</div>
    </section>
  </main>;
}

function normalizeClassLabel(value: string) {
  return value.trim().replace(/\s+/gu, " ").toLocaleLowerCase("he");
}

function ChildForm({ team, initial, enabledSettingTypes, classes, classesSetupRequired, onSave, onClose }: { team: TeamMember[]; initial?: Child; enabledSettingTypes: EducationalSettingType[]; classes: OrganizationClassRecord[]; classesSetupRequired: boolean; onSave: (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => void; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [age, setAge] = useState(String(initial?.age ?? 8));
  const [className, setClassName] = useState(initial?.className ?? '');
  const matchingInitialClass = initial?.classId
    ? classes.find((item) => item.id === initial.classId)
    : classes.find((item) => item.isActive && normalizeClassLabel(item.name) === normalizeClassLabel(initial?.className ?? ""));
  const [classId, setClassId] = useState(matchingInitialClass?.id ?? (initial?.className ? "__legacy__" : ""));
  const [status, setStatus] = useState<ChildStatus>(initial?.status ?? 'פעיל');
  const [settingType, setSettingType] = useState<EducationalSettingType | null>(
    initial?.educationalSettingType ?? (!initial && enabledSettingTypes.length === 1 ? enabledSettingTypes[0] : null),
  );
  const [activeTrack, setActiveTrack] = useState<ChildActiveTrack>(
    initial?.activeTrack ?? getDefaultChildActiveTrack(settingType),
  );
  const [activeTrackManuallySet, setActiveTrackManuallySet] = useState(initial?.activeTrackManuallySet ?? false);
  const initialAssignments = initial ? activeChildAssignments(initial) : [];
  const [selectedIds, setSelectedIds] = useState<string[]>(initialAssignments.map((assignment) => assignment.therapistId));
  const [roleByTherapist, setRoleByTherapist] = useState<Record<string, AssignmentChoice>>(() => Object.fromEntries(initialAssignments.map((assignment) => [assignment.therapistId, assignmentChoice(assignment.role)])));
  const toggleTherapist = (id: string) => setSelectedIds((current) => {
    if (current.includes(id)) return current.filter((item) => item !== id);
    setRoleByTherapist((roles) => ({ ...roles, [id]: roles[id] ?? 'מטפל/ת' }));
    return [...current, id];
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const selectedClass = classes.find((item) => item.id === classId);
    const selectedClassName = classesSetupRequired
      ? className.trim()
      : selectedClass?.name ?? (classId === "__legacy__" ? className.trim() : "");
    const assignments = selectedIds.map((therapistId) => {
      const old = initialAssignments.find((assignment) => assignment.therapistId === therapistId);
      return { id:old?.id ?? `as-${Date.now()}-${therapistId}`, therapistId, role:storedAssignmentRole(roleByTherapist[therapistId] ?? 'מטפל/ת'), status:'פעילה' as const, startDate:old?.startDate ?? 'היום', endDate:old?.endDate };
    });
    onSave({
      name:name.trim(),
      age:Number(age),
      classId: classesSetupRequired || classId === "__legacy__" ? undefined : classId || null,
      className: selectedClassName,
      status,
      activeTrack,
      activeTrackManuallySet,
      ...(!initial ? { educationalSettingType: settingType } : {}),
      assignments,
    });
  };
  return <form onSubmit={submit}><div className="form-grid">
    <p role="note" dir="rtl" data-testid="child-data-privacy-notice" style={{ gridColumn:'1 / -1', margin:0, padding:10, borderRadius:10, background:'hsl(var(--primary) / .06)', color:'hsl(var(--foreground))', fontSize:'.86rem', lineHeight:1.65 }}>לשמירה על פרטיות התלמיד בהתאם לחוק הגנת הפרטיות, מומלץ להזין ראשי תיבות או קוד מזהה בלבד (ללא שם מלא או מספר תעודת זהות).</p>
    <div><label className="field-label" htmlFor="child-name">שם מלא</label><input id="child-name" className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="למשל: דניאל ישראלי" required data-testid="input-child-name" /></div>
    <div><label className="field-label" htmlFor="child-age">גיל</label><input id="child-age" className="input" type="number" min="3" max="18" value={age} onChange={(event) => setAge(event.target.value)} data-testid="input-child-age" /></div>
    <div>
      <label className="field-label" htmlFor="child-class">כיתה / קבוצה</label>
      {classesSetupRequired ? (
        <>
          <input id="child-class" className="input" value={className} onChange={(event) => setClassName(event.target.value)} maxLength={100} placeholder="שם כיתה ישן (לא חובה)" data-testid="input-child-class" />
          <small className="field-hint">הכיתה המנוהלת תופעל לאחר התקנת עדכון הנתונים; הערך הישן יישמר.</small>
        </>
      ) : (
        <>
          <select
            id="child-class"
            className="select"
            value={classId}
            onChange={(event) => {
              const value = event.target.value;
              setClassId(value);
              const selected = classes.find((item) => item.id === value);
              if (selected) setClassName(selected.name);
              else if (!value) setClassName("");
            }}
            data-testid="select-child-class"
          >
            <option value="">ללא שיוך לכיתה או לקבוצה</option>
            {classId === "__legacy__" ? <option value="__legacy__">ערך קודם: {className}</option> : null}
            {classes.map((item) => (
              <option key={item.id} value={item.id} disabled={!item.isActive && item.id !== initial?.classId}>
                {item.name}{item.schoolYear ? ` · ${item.schoolYear}` : ""}{item.isActive ? "" : " · מאורכבת"}
              </option>
            ))}
          </select>
          {classes.length === 0 ? <small className="field-hint">אפשר להוסיף כיתה או קבוצה דרך אזור הניהול שמופיע למעלה.</small> : null}
        </>
      )}
    </div>
    <div><label className="field-label" htmlFor="child-status">סטטוס</label><select id="child-status" className="select" value={status} onChange={(event) => setStatus(event.target.value as ChildStatus)} data-testid="select-child-status"><option>פעיל</option><option>בתהליך קליטה</option><option>ממתין לשיבוץ</option></select></div>
    {!initial && <div style={{ gridColumn:'1 / -1' }}>
      <label className="field-label" htmlFor="child-setting-type">מסגרת חינוכית לשנה הנוכחית</label>
      <select id="child-setting-type" className="select" value={settingType ?? ''} onChange={(event) => {
        const next = event.target.value as EducationalSettingType | '';
        const selected = next || null;
        setSettingType(selected);
        if (!activeTrackManuallySet) setActiveTrack(getDefaultChildActiveTrack(selected));
      }} data-testid="select-child-educational-setting">
        <option value="">בחירת מסגרת בהמשך</option>
        {enabledSettingTypes.map((value) => <option key={value} value={value}>{getEducationalSetting(value)?.label ?? value}</option>)}
      </select>
      <small className="field-hint">המסגרת קובעת את ברירת המחדל למסלול, ואפשר לשנות אותו ידנית.</small>
    </div>}
    <fieldset style={{ gridColumn:'1 / -1', border:'1px solid hsl(var(--border))', borderRadius:12, padding:14 }}>
      <legend className="field-label" style={{ padding:'0 6px' }}>המסלול הפעיל לילד/ה</legend>
      <div style={{ display:'grid', gap:9 }}>
        <label className="assignment-option" data-testid="option-track-ecological">
          <input type="radio" name="child-active-track" value="ecological_tala" checked={activeTrack === 'ecological_tala'} onChange={() => { setActiveTrack('ecological_tala'); setActiveTrackManuallySet(true); }} />
          <span><strong>תל״א משותפת</strong><small>למסגרות חינוך מיוחד ומסגרות טיפוליות. ניתן לשנות בכל עת; תוכניות קודמות יישמרו בארכיון.</small></span>
        </label>
        <label className="assignment-option" data-testid="option-track-tachi">
          <input type="radio" name="child-active-track" value="tachi" checked={activeTrack === 'tachi'} onChange={() => { setActiveTrack('tachi'); setActiveTrackManuallySet(true); }} />
          <span><strong>תח״י</strong><small>לתלמיד/ה במסגרת חינוך רגיל עם תמיכה אישית או מוסדית. תוכניות קודמות יישמרו בארכיון.</small></span>
        </label>
      </div>
    </fieldset>
    <div style={{ gridColumn:'1 / -1' }}><span className="field-label">צוות מטפל</span><div className="assignment-picker">{team.filter((member) => member.status === 'פעיל').map((member) => <label className="assignment-option" key={member.id}><input type="checkbox" checked={selectedIds.includes(member.id)} onChange={() => toggleTherapist(member.id)} data-testid={`checkbox-child-therapist-${member.id}`} /><span><strong>{member.name}</strong><small>{member.focus}</small></span></label>)}</div></div>
    {selectedIds.length > 0 && <div style={{ gridColumn:'1 / -1' }}><span className="field-label">תפקיד לכל מטפל/ת</span><div style={{ display:'grid', gap:8 }}>{selectedIds.map((id) => { const member = team.find((item) => item.id === id); if (!member) return null; return <label key={id} className="r-role-row"><span><strong>{member.name}</strong><small className="field-hint">{member.focus}</small></span><select className="select" aria-label={`תפקיד של ${member.name}`} value={roleByTherapist[id] ?? 'מטפל/ת'} onChange={(event) => setRoleByTherapist((roles) => ({ ...roles, [id]: event.target.value as AssignmentChoice }))} data-testid={`select-child-therapist-role-${id}`}><option value="מטפל/ת">מטפל/ת</option><option value="יועצת">יועצת</option><option value="צפייה בלבד">צפייה בלבד</option></select></label>; })}</div><small className="field-hint">אפשר לשייך כמה מטפלים לאותו ילד. לכל אחד תפקיד משלו, לפי המקצוע שלו.</small></div>}
  </div><div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-save-child"><Check size={17} />{initial ? 'שמירת שינויים' : 'הוספת ילד/ה'}</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-child">ביטול</button></div></form>;
}

function GoalForm({ team, onSave, onClose }: { team: TeamMember[]; onSave: (goal: Omit<Goal, 'id' | 'childId'>) => void; onClose: () => void }) {
  const [title, setTitle] = useState(''); const [category, setCategory] = useState('מוטוריקה עדינה'); const [progress, setProgress] = useState('0'); const [ownerTherapistId, setOwnerTherapistId] = useState(team[0]?.id ?? ''); const [shared, setShared] = useState(false);
  const submit = (event: FormEvent) => { event.preventDefault(); if (!title.trim() || !ownerTherapistId) return; onSave({ title:title.trim(), category, progress:Number(progress), ownerTherapistId, shared }); };
  return <form onSubmit={submit}><div className="form-grid"><div style={{ gridColumn:'1 / -1' }}><label className="field-label" htmlFor="goal-title">שם המטרה</label><input id="goal-title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="למשל: השתתפות במעגל בוקר" required data-testid="input-goal-title" /></div><div><label className="field-label" htmlFor="goal-category">תחום</label><select id="goal-category" className="select" value={category} onChange={(event) => setCategory(event.target.value)} data-testid="select-goal-category"><option>מוטוריקה עדינה</option><option>שפה</option><option>ויסות</option><option>תקשורת חברתית</option><option>עצמאות</option></select></div><div><label className="field-label" htmlFor="goal-progress">התקדמות התחלתית</label><input id="goal-progress" className="input" type="number" min="0" max="100" value={progress} onChange={(event) => setProgress(event.target.value)} data-testid="input-goal-progress" /></div><div style={{ gridColumn:'1 / -1' }}><label className="field-label" htmlFor="goal-owner">אחראי/ת על המטרה</label><select id="goal-owner" className="select" value={ownerTherapistId} onChange={(event) => setOwnerTherapistId(event.target.value)} data-testid="select-goal-owner">{team.filter((member) => member.status === 'פעיל').map((member) => <option value={member.id} key={member.id}>{member.name} · {member.focus}</option>)}</select></div><label className="checkbox-row" style={{ gridColumn:'1 / -1' }}><input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} data-testid="checkbox-goal-shared" /><span><strong>מטרה משותפת לצוות</strong><small>כל המטפלות המשויכות יוכלו לראות ולעדכן אותה.</small></span></label></div><div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-save-goal"><Check size={16} />שמירת מטרה</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-goal">ביטול</button></div></form>;
}

function SessionForm({
  childId,
  currentUserId,
  profession,
  activeGoals,
  initialGoalId,
  onSave,
  onClose,
}: {
  childId: string;
  currentUserId: string;
  profession: string;
  activeGoals: Goal[];
  initialGoalId?: string | null;
  onSave: (session: Omit<Session, 'id' | 'childId'>) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayIso());
  const goals = activeGoals.filter((goal) => goal.isActive !== false).map((goal) => ({
    id: goal.id,
    description: goal.title,
    profession: typeof goal.sourceMetadata?.profession === "string" ? goal.sourceMetadata.profession : goal.category,
    environment: typeof goal.sourceMetadata?.environment === "string" ? goal.sourceMetadata.environment : "",
    successIndicator: [
      goal.sourceMetadata?.successIndicator,
      goal.sourceMetadata?.measureMethod,
      goal.sourceMetadata?.timeframe,
    ].filter((value): value is string => typeof value === "string" && Boolean(value)).join(" · "),
    parentGoal: typeof goal.sourceMetadata?.parentGoal === "string" ? goal.sourceMetadata.parentGoal : undefined,
    sourceLabel: goal.sourceTrack === "tachi" ? "תח״י" : goal.sourceTrack === "ecological_tala" ? "תל״א משותפת" : goal.sourceTrack === "therapist_standalone" ? "תוכנית תחומית" : "מטרה פעילה",
    sourceTrack: goal.sourceTrack,
  }));
  const [selectedGoalIds, setSelectedGoalIds] = useState<string[]>(() =>
    initialGoalId && goals.some((goal) => goal.id === initialGoalId) ? [initialGoalId] : [],
  );
  const [goalStatuses, setGoalStatuses] = useState<Record<string, SessionGoalStatus>>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!note.trim() || !currentUserId || !profession || !date) return;
    const formData = selectedGoalIds.length ? {
      worked_goals: selectedGoalIds.map((id) => {
        const goal = goals.find((item) => item.id === id)!;
        return {
          id,
          description: goal.description,
          status: goalStatuses[id] ?? "in_progress",
          ...(goal.parentGoal ? { parent_goal: goal.parentGoal } : {}),
          ...(goal.sourceTrack ? { source_track: goal.sourceTrack } : {}),
        };
      }),
    } : undefined;
    onSave({ type: profession, therapistId: currentUserId, note: note.trim(), date, formData });
  };
  return <form onSubmit={submit}>
    <div className="form-grid">
      <div><span className="field-label">סוג מפגש</span><div className="input" style={{ background: 'hsl(var(--muted))' }} data-testid="text-session-profession">{profession}</div><small className="field-hint">המפגש נשמר לפי המקצוע שבפרופיל.</small></div>
      <div><label className="field-label" htmlFor="session-date">מתי התקיים</label><input id="session-date" className="input" type="date" value={date} onChange={(event) => setDate(event.target.value)} required data-testid="input-session-date" /></div>
      <div style={{ gridColumn: '1 / -1' }}><span className="field-label">מטפל/ת מתעד/ת</span><div className="input" style={{ background: 'hsl(var(--muted))' }}>המשתמש/ת המחובר/ת</div><small className="field-hint">השרת מקשר את המפגש אוטומטית למטפל/ת שיצר/ה אותו.</small></div>
      <fieldset style={{ gridColumn: '1 / -1', display: 'grid', gap: 8, border: '1px solid hsl(var(--border))', borderRadius: 12, padding: 12 }} data-testid="fieldset-session-active-goals">
        <legend className="field-label" style={{ padding: '0 6px' }}>מטרות פעילות שתורגלו</legend>
        {!goals.length && <p className="field-hint">אין עדיין מטרות במאגר הפעיל. אפשר לסנכרן מטרות מאושרות מתוך תיק הילד.</p>}
        {goals.map((goal) => <div key={goal.id} className="assignment-option" style={{ display: 'grid', gap: 6 }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              checked={selectedGoalIds.includes(goal.id)}
              onChange={(event) => setSelectedGoalIds((current) => event.target.checked
                ? [...current, goal.id]
                : current.filter((item) => item !== goal.id))}
              data-testid={`checkbox-session-goal-${goal.id}`}
            />
            <span><strong>{goal.description}</strong><small style={{ display: 'block' }}>מקור: {goal.sourceLabel}</small>{goal.profession && <small style={{ display: 'block' }}>תחום אחראי: {goal.profession}</small>}{goal.environment && <small style={{ display: 'block' }}>סביבה: {goal.environment}</small>}{goal.parentGoal && <small style={{ display: 'block' }}>מטרה שנתית: {goal.parentGoal}</small>}{goal.successIndicator && <small style={{ display: 'block' }}>מדד הצלחה ולוח זמנים: {goal.successIndicator}</small>}</span>
          </label>
          {selectedGoalIds.includes(goal.id) && <select
            className="select"
            value={goalStatuses[goal.id] ?? "in_progress"}
            aria-label={`סטטוס תרגול: ${goal.description}`}
            onChange={(event) => setGoalStatuses((current) => ({ ...current, [goal.id]: event.target.value as SessionGoalStatus }))}
            data-testid={`select-session-goal-status-${goal.id}`}
          >
            <option value="not_started">טרם החל</option>
            <option value="in_progress">בתהליך</option>
            <option value="achieved">הושג</option>
          </select>}
        </div>)}
      </fieldset>
      <div style={{ gridColumn: '1 / -1' }}><label className="field-label" htmlFor="session-note">סיכום קצר</label><textarea id="session-note" className="input" rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="מה תרגלתם ומה חשוב שהצוות יידע?" required data-testid="textarea-session-note" /></div>
    </div>
    <div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-save-session"><Check size={16} />שמירת מפגש</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-session">ביטול</button></div>
  </form>;
}

function NoteForm({ onSave, onClose }: { onSave: (value: { body: string }) => void; onClose: () => void }) {
  const [body, setBody] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    onSave({ body: body.trim() });
  };
  return <form onSubmit={submit}><div><label className="field-label" htmlFor="child-note-body">הערה לצוות</label><textarea id="child-note-body" className="input" rows={5} value={body} onChange={(event) => setBody(event.target.value)} placeholder="מה חשוב שהצוות ידע?" required data-testid="textarea-child-note" /></div><div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-save-note"><Check size={16} />שמירת הערה</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-note">ביטול</button></div></form>;
}
function ChildrenPage({ store, openAddChild, saveChild, createClass, updateClass }: { store: Store; openAddChild: () => void; saveChild: (id: string, value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => Promise<void>; createClass: (value: { name: string; kind?: "class" | "group"; schoolYear?: string | null }) => Promise<void>; updateClass: (classId: string, value: { name?: string; kind?: "class" | "group"; schoolYear?: string | null; isActive?: boolean }) => Promise<void> }) {
  const canCreateOrganizationChild = store.currentUserRole === "manager";
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'הכול' | ChildStatus>('הכול');
  const [trackFilter, setTrackFilter] = useState<'הכול' | ChildActiveTrack>('הכול');
  const [classFilter, setClassFilter] = useState("הכול");
  const [editing, setEditing] = useState<Child | undefined>();
  const filtered = useMemo(() => store.children.filter((child) =>
    (filter === 'הכול' || child.status === filter)
    && (trackFilter === 'הכול' || child.activeTrack === trackFilter)
    && (classFilter === "הכול" || (
      child.classId === classFilter
      || (!child.classId && normalizeClassLabel(child.className) === normalizeClassLabel(
        store.classes.find((item) => item.id === classFilter)?.name ?? "",
      ))
    ))
    && `${child.name} ${child.className}`.toLocaleLowerCase("he").includes(query.trim().toLocaleLowerCase("he")),
  ), [store.children, store.classes, query, filter, trackFilter, classFilter]);
  const saveEdit = async (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => { if (!editing) return; await saveChild(editing.id, value); setEditing(undefined); };
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">הארגון שלך · {store.children.length} רשומות</div><h1 className="page-title">ילדים</h1><p className="page-subtitle">כל הילדים, השיבוצים והסטטוסים במקום אחד.</p></div>{canCreateOrganizationChild ? <button type="button" className="btn btn-primary" onClick={openAddChild} data-testid="button-add-child"><Plus size={18} />הוספת ילד/ה</button> : <span className="page-subtitle">הוספה מתבצעת רק על ידי מנהל/ת הארגון.</span>}</div>
    {canCreateOrganizationChild ? <OrganizationClassesPanel classes={store.classes} setupRequired={store.classesSetupRequired} onCreate={createClass} onUpdate={updateClass} /> : null}
    <div className="card animate-in delay-1" style={{ padding:15, marginBottom:18, display:'flex', gap:11, flexWrap:'wrap', alignItems:'center' }}>
      <div style={{ position:'relative', flex:'1 1 280px' }}><Search size={17} style={{ position:'absolute', right:12, top:12, color:'hsl(var(--muted-foreground))' }} /><input type="search" className="input" style={{ paddingRight:39 }} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="חיפוש לפי שם או כיתה..." aria-label="חיפוש ילדים" data-testid="input-search-children" /></div>
      <label className="field-label" htmlFor="filter-children-class" style={{ margin:0 }}>כיתה / קבוצה</label>
      <select id="filter-children-class" className="select" style={{ width:"auto", minWidth:150 }} value={classFilter} onChange={(event) => setClassFilter(event.target.value)} data-testid="select-child-class-filter">
        <option value="הכול">כל הכיתות והקבוצות</option>
        {store.classes.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isActive ? "" : " · מאורכבת"}</option>)}
      </select>
      <div style={{ display:'flex', gap:6, alignItems:'center', flexWrap:'wrap' }}><Filter size={16} style={{ color:'hsl(var(--muted-foreground))' }} />{(['הכול','פעיל','בתהליך קליטה','ממתין לשיבוץ'] as const).map((item) => <button type="button" key={item} onClick={() => setFilter(item)} className={`btn btn-sm ${filter === item ? 'btn-primary':'btn-ghost'}`} data-testid={`button-filter-${item}`}>{item}</button>)}</div>
      <div style={{ display:'flex', gap:6, alignItems:'center' }}><span className="field-label" style={{ margin:0 }}>מסלול</span>{([{ value:'הכול', label:'הכול' },{ value:'ecological_tala', label:'תל״א משותפת' },{ value:'tachi', label:'תח״י' }] as const).map((item) => <button type="button" key={item.value} onClick={() => setTrackFilter(item.value)} className={`btn btn-sm ${trackFilter === item.value ? 'btn-primary':'btn-ghost'}`} data-testid={`button-track-filter-${item.value}`}>{item.label}</button>)}</div>
    </div>
    <section className="card animate-in delay-2"><div className="table-wrap"><table className="data-table"><thead><tr><th>ילד/ה</th><th>מסלול פעיל</th><th>סטטוס</th><th>צוות מטפל</th><th>כיתה / קבוצה</th><th>מטרות</th><th>עודכן לאחרונה</th><th aria-label="פעולות" /></tr></thead><tbody>{filtered.map((child) => <tr key={child.id} data-testid={`row-child-${child.id}`}><td><OrgLink href={`/children/${child.id}`} style={{ display:'flex', alignItems:'center', gap:10, color:'inherit', textDecoration:'none' }} data-testid={`link-child-${child.id}`}><div className="avatar">{initials(child.name)}</div><div><strong>{child.name}</strong><small style={{ display:'block', color:'hsl(var(--muted-foreground))' }}>{child.age} שנים</small></div></OrgLink></td><td><span className={`chip ${child.activeTrack === 'tachi' ? 'chip-sand' : 'chip-teal'}`}>{getChildActiveTrackLabel(child.activeTrack)}</span></td><td><span className={`chip ${statusClass(child.status)}`}>{child.status}</span></td><td>{assignedMembers(store.team, child).length ? <div className="team-stack">{assignedMembers(store.team, child).map(({ assignment, member }) => <span className="team-stack-item" key={assignment.id} title={`${member.name} · ${assignmentRoleLabel(assignment.role, member)}`}><span className="avatar" style={{ width:27, height:27, fontSize:'.7rem' }}>{initials(member.name)}</span><small>{assignmentRoleLabel(assignment.role, member)}</small></span>)}</div> : <span style={{ color:'hsl(var(--muted-foreground))' }}>טרם שובץ</span>}</td><td>{child.className || "ללא שיוך"}</td><td><span style={{ fontWeight:700 }}>{child.goals}</span>{child.progress > 0 && <small style={{ color:'hsl(var(--primary))', marginRight:6 }}>{child.progress}%</small>}</td><td style={{ color:'hsl(var(--muted-foreground))' }}>{child.updated}</td><td>{canCreateOrganizationChild ? <IconButton label="עריכת ילד/ה" onClick={() => setEditing(child)} testId={`button-edit-child-${child.id}`}><Pencil size={16} /></IconButton> : null}</td></tr>)}</tbody></table>{filtered.length === 0 && <div style={{ padding:'60px 20px', textAlign:'center' }}><Users size={30} style={{ color:'hsl(var(--muted-foreground))', marginBottom:10 }} /><h3 style={{ margin:'0 0 5px' }}>לא מצאנו ילדים תואמים</h3><p className="page-subtitle">נסי לשנות את החיפוש או להסיר את הסינון.</p></div>}</div></section>
    {editing && <Modal title="עריכת פרטי ילד/ה" subtitle={editing.name} onClose={() => setEditing(undefined)}><ChildForm team={store.team} enabledSettingTypes={store.educationalSettings.enabledSettingTypes} classes={store.classes} classesSetupRequired={store.classesSetupRequired} initial={editing} onSave={saveEdit} onClose={() => setEditing(undefined)} /></Modal>}
  </main>;
}

function ChildDetail({ store, saveChild, deleteChild, addGoal, addSession, addNote, onRefresh }: { store: Store; saveChild: (id: string, value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => Promise<void>; deleteChild: (id: string) => Promise<void>; addGoal: (childId: string, value: Omit<Goal, 'id' | 'childId'>) => Promise<void>; addSession: (childId: string, value: Omit<Session, 'id' | 'childId'>) => Promise<void>; addNote: (childId: string, value: { body: string }) => Promise<void>; onRefresh: () => Promise<void> }) {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const child = store.children.find((item) => item.id === id);
  const [editOpen, setEditOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [quickGoalId, setQuickGoalId] = useState<string | null>(null);
  const [activePoolSyncing, setActivePoolSyncing] = useState(false);
  const [activePoolSyncMessage, setActivePoolSyncMessage] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  if (!child) return <div className="card" style={{ padding:40, textAlign:'center' }}><h2>הרשומה לא נמצאה</h2><OrgLink href="/children" className="btn btn-primary" data-testid="link-back-children">חזרה לילדים</OrgLink></div>;
  const childSessions = store.sessions.filter((session) => session.childId === child.id);
  const childGoals = store.goals.filter((goal) => goal.childId === child.id);
  const childNotes = store.notes.filter((note) => note.childId === child.id);
  const childTeam = assignedMembers(store.team, child);
  const planTeamMembers = store.team
    .filter((member) => childTeam.some(({ member: assigned }) => assigned.id === member.id)
      || member.role === "מנהל/ת ארגון"
      || (member.role === "מנהל/ת מערכת" && member.id === store.currentUserId))
    .map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role === "מנהל/ת ארגון" || member.role === "מנהל/ת מערכת"
        ? member.role
        : member.focus || "איש צוות",
    }));
  const assignmentHistory = childAssignments(child).filter((assignment) => assignment.status !== 'פעילה');
  const profession = sessionProfession(store.currentUserProfession);
  const ownAssignment = activeChildAssignments(child).find((assignment) => assignment.therapistId === store.currentUserId);
  const canDocument = Boolean(ownAssignment && assignmentCanDocument(ownAssignment.role));
  const canRecordSession = Boolean(profession) && canDocument;
  const canAddObservation = store.currentUserRole === "manager" || canDocument;
  const canChangeRecord = store.currentUserRole === "manager" || canDocument;
  const canManageChild = store.currentUserRole === "manager";
  const canDeleteChild = store.currentUserRole === "manager";
  const canAddCalendarEvent = canDocument || store.currentUserRole === "manager" || store.currentUserRole === "admin";
  const save = async (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => { await saveChild(child.id, value); setEditOpen(false); };
  const saveGoal = async (value: Omit<Goal, 'id' | 'childId'>) => { await addGoal(child.id, value); setGoalOpen(false); };
  const saveSession = async (value: Omit<Session, 'id' | 'childId'>) => { await addSession(child.id, value); setSessionOpen(false); setQuickGoalId(null); };
  const saveNote = async (value: { body: string }) => { await addNote(child.id, value); setNoteOpen(false); };
  const syncApprovedGoals = async () => {
    if (activePoolSyncing) return;
    setActivePoolSyncing(true);
    setActivePoolSyncMessage("");
    try {
      const result = await syncSchoolClinicActiveGoals(child.id);
      await onRefresh();
      setActivePoolSyncMessage(`סונכרנו ${result.syncedCount} יעדים מאושרים`);
    } catch (error) {
      setActivePoolSyncMessage(error instanceof Error ? error.message : "לא ניתן היה לסנכרן את המטרות כרגע");
    } finally {
      setActivePoolSyncing(false);
    }
  };
  const openQuickSession = (goalId?: string) => {
    setQuickGoalId(goalId ?? null);
    setSessionOpen(true);
  };
  const openCalendarForChild = () => {
    if (!canAddCalendarEvent) return;
    const params = new URLSearchParams({
      calendarAction: "add",
      calendarMode: "meeting",
      childId: child.id,
      childType: "organization",
      organizationId: store.activeOrganizationId,
      calendarDate: todayIso(),
    });
    window.location.assign(`/calendar?${params.toString()}`);
  };
  const remove = async () => {
    if (!window.confirm(`להסיר את ${child.name} מהארגון?`)) return;
    try {
      await deleteChild(child.id);
      setLocation('/children');
    } catch {
      // The workspace error banner explains why the child stayed.
    }
  };
  const openTeacherProfile = () => openEcologicalProfile();
  const ecologicalAvailable = capabilityAvailable(store.capabilities, store.activeOrganizationId, 'ecological_iep')
    && child.activeTrack === "ecological_tala"
    && getEducationalPlanFamily(child.educationalSettingType) === "tala_shared"
    && isPrimaryPlanSchemaAvailable(child.educationalSettingType);
  return <main>
    <div className="child-topbar"><OrgLink href="/children" className="section-link" style={{ display:'inline-flex', alignItems:'center', gap:5 }} data-testid="link-back-to-children"><ChevronRightIcon />חזרה לרשימת הילדים</OrgLink>{ecologicalAvailable && <button type="button" className="btn btn-primary eco-entry-btn" onClick={() => document.getElementById('ecological-iep')?.scrollIntoView({ behavior:'smooth', block:'start' })} data-testid="button-open-ecological-iep"><ClipboardList size={18} />מעבר לתל״א האקולוגי</button>}{ecologicalAvailable && store.currentUserProfession === 'גננת' && <button type="button" className="btn btn-secondary eco-entry-btn" onClick={openTeacherProfile} data-testid="button-open-teacher-profile"><UserRoundCheck size={18} />הפרופיל שלי · גננת</button>}</div>
     <div className="page-header animate-in"><div style={{ display:'flex', gap:14, alignItems:'center' }}><div className="avatar avatar-lg">{initials(child.name)}</div><div><div className="eyebrow">רשומת ילד/ה · עדכון {child.updated}</div><h1 className="page-title" style={{ marginTop:4 }}>{child.name}</h1><p className="page-subtitle">{child.age} שנים · כיתה {child.className || "ללא שיוך"} <span style={{ margin:'0 8px', opacity:.4 }}>•</span><span className={`chip ${statusClass(child.status)}`}>{child.status}</span></p><span className={`chip ${child.activeTrack === "tachi" ? "chip-sand" : "chip-teal"}`} data-testid="child-active-track">מסלול: {getChildActiveTrackLabel(child.activeTrack)}</span></div></div><div style={{ display:'flex', gap:7 }}>{canManageChild && <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)} data-testid="button-edit-child-detail"><Pencil size={16} />עריכת רשומה</button>}{canDeleteChild && <IconButton label="הסרת ילד/ה" onClick={() => { void remove(); }} testId="button-delete-child"><Trash2 size={16} /></IconButton>}</div></div>
    <div className="r-split" data-testid="layout-child-detail">
      <div style={{ display:'grid', gap:18 }}>
        <section className="card animate-in delay-1" style={{ padding:22 }}>
          <div className="section-head">
            <div><h2 className="section-title">מטרות פעילות לתרגול</h2><p className="page-subtitle" style={{ fontSize:'.82rem', marginTop:3 }}>{childGoals.length} מטרות פעילות</p></div>
            <div style={{ display:"flex", gap:7, flexWrap:"wrap", justifyContent:"flex-end" }}>
              {(canDocument || store.currentUserRole === "manager") && <button type="button" className="btn btn-secondary btn-sm" onClick={() => void syncApprovedGoals()} disabled={activePoolSyncing} data-testid="button-sync-approved-goals">{activePoolSyncing ? "מסנכרן…" : "סנכרון מטרות מאושרות"}</button>}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setGoalOpen(true)} disabled={!canChangeRecord || !childTeam.length} data-testid="button-add-goal"><Plus size={15} />מטרה חדשה</button>
            </div>
          </div>
          {activePoolSyncMessage && <p role="status" className="page-subtitle" style={{ margin:"0 0 12px", fontSize:".82rem" }}>{activePoolSyncMessage}</p>}
          {childGoals.length ? <div style={{ display:'grid', gap:17 }}>{childGoals.map((goal) => {
            const sourceLabel = goal.sourceTrack === "tachi" ? "תח״י" : goal.sourceTrack === "ecological_tala" ? "תל״א משותפת" : goal.sourceTrack === "therapist_standalone" ? "תוכנית תחומית" : null;
            return <div key={goal.id} data-testid={`goal-${goal.id}`}>
              <div style={{ display:'flex', justifyContent:'space-between', gap:10, marginBottom:7 }}>
                <div style={{ minWidth:0 }}><strong>{goal.title}</strong><span className="chip chip-slate" style={{ marginRight:8 }}>{goal.category}</span>{goal.shared && <span className="chip chip-teal" style={{ marginRight:6 }}>משותפת</span>}{sourceLabel && <span className="chip chip-sand" style={{ marginRight:6 }} data-testid={`goal-source-${goal.id}`}>{sourceLabel}</span>}
                  <small style={{ display:'block', color:'hsl(var(--muted-foreground))', marginTop:5 }}>{goal.ownerTherapistId ? `אחראי/ת: ${therapistName(store.team, goal.ownerTherapistId)}` : 'באחריות הצוות'}</small>
                  {typeof goal.sourceMetadata?.successIndicator === "string" && goal.sourceMetadata.successIndicator && <small style={{ display:"block", color:"hsl(var(--muted-foreground))", marginTop:4 }}>מדד הצלחה: {goal.sourceMetadata.successIndicator}</small>}
                  {typeof goal.sourceMetadata?.timeframe === "string" && goal.sourceMetadata.timeframe && <small style={{ display:"block", color:"hsl(var(--muted-foreground))", marginTop:4 }}>לוח זמנים: {goal.sourceMetadata.timeframe}</small>}
                  {typeof goal.sourceMetadata?.environment === "string" && goal.sourceMetadata.environment && <small style={{ display:"block", color:"hsl(var(--muted-foreground))", marginTop:4 }}>סביבת יישום: {goal.sourceMetadata.environment}</small>}
                </div>
                <strong style={{ color:'hsl(var(--primary))', flexShrink:0 }}>{goal.progress}%</strong>
              </div>
              <div className="progress-track"><div className="progress-fill" style={{ width:`${goal.progress}%` }} /></div>
              {canRecordSession && <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop:9 }} onClick={() => openQuickSession(goal.id)} data-testid={`button-practice-goal-${goal.id}`}><Plus size={14} />תעדו תרגול</button>}
            </div>;
          })}</div> : canChangeRecord ? <EmptyState title="עדיין אין מטרות פעילות" text="השלימו ואשרו תוכנית, ואז סנכרנו את יעדיה לתיק הילד." action="סנכרון מטרות" onAction={() => void syncApprovedGoals()} /> : <p className="page-subtitle" style={{ lineHeight:1.7, marginTop:12 }}>עדיין אין מטרות פעילות בתוכנית.</p>}
        </section>
        <section className="card animate-in delay-2" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">מפגשים אחרונים</h2><p className="page-subtitle" style={{ fontSize:'.82rem', marginTop:3 }}>תיעוד אחרון של הצוות</p></div><div style={{ display:"flex", gap:7, flexWrap:"wrap", justifyContent:"flex-end" }}>{canAddCalendarEvent ? <button type="button" className="btn btn-secondary btn-sm" onClick={openCalendarForChild} data-testid="button-add-child-to-calendar"><CalendarDays size={15} />הוספה ליומן</button> : <span className="page-subtitle" role="status" data-testid="calendar-write-permission-notice">אין הרשאת עדכון ליומן עבור ילד/ה זה</span>}{canRecordSession && <button type="button" className="btn btn-primary btn-sm" onClick={() => openQuickSession()} data-testid="button-add-session"><Plus size={15} />תיעוד מפגש</button>}</div></div>{childSessions.length ? <div style={{ display:'grid', gap:0 }}>{childSessions.map((session) => <div key={session.id} style={{ display:'flex', gap:12, padding:'14px 0', borderBottom:'1px solid hsl(var(--border))' }} data-testid={`session-${session.id}`}><div style={{ width:36, height:36, borderRadius:11, display:'grid', placeItems:'center', background:'hsl(var(--primary)/.1)', color:'hsl(var(--primary))' }}><Activity size={18} /></div><div style={{ flex:1 }}><div style={{ display:'flex', justifyContent:'space-between', gap:10 }}><strong>{session.type}</strong><small style={{ color:'hsl(var(--muted-foreground))' }}>{session.date}</small></div><p style={{ margin:'4px 0 0', color:'hsl(var(--muted-foreground))', fontSize:'.86rem' }}>{session.note}</p><small style={{ color:'hsl(var(--primary))' }}>{therapistName(store.team, session.therapistId)}</small></div></div>)}</div> : canRecordSession ? <EmptyState title="אין עדיין מפגשים" text="תיעוד המפגש הראשון יופיע כאן." action="תיעוד מפגש" onAction={() => openQuickSession()} /> : <p className="page-subtitle" style={{ lineHeight:1.7, marginTop:12 }}>תיעוד מפגש נשמר על ידי מטפל/ת שמשויך/ת לילד/ה בתפקיד מטפל/ת, לפי המקצוע שבפרופיל. יועצת וצפייה בלבד יכולים לפתוח את התיק. התל״א, הדוחות ושיחות ההורים מופיעים בתיק הקליני למטה.</p>}</section>
        <section className="card animate-in delay-3" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">הערות לצוות</h2><p className="page-subtitle" style={{ fontSize:'.82rem', marginTop:3 }}>{childNotes.length} הערות ברשומה</p></div>{canChangeRecord && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNoteOpen(true)} data-testid="button-add-note"><Plus size={15} />הערה חדשה</button>}</div>{childNotes.length ? <div style={{ display:'grid', gap:12 }}>{childNotes.map((note) => <div key={note.id} style={{ padding:'12px 0', borderBottom:'1px solid hsl(var(--border))' }} data-testid={`note-${note.id}`}><p style={{ margin:'0 0 5px', lineHeight:1.65 }}>{note.body}</p><small style={{ color:'hsl(var(--muted-foreground))' }}>{note.authorName ? `${note.authorName} · ` : ""}נשמרה ב־{new Date(note.createdAt).toLocaleString('he-IL')}</small></div>)}</div> : <p className="page-subtitle" style={{ lineHeight:1.7, marginTop:12 }}>אין עדיין הערות. אפשר להוסיף הקשר שחשוב לכל הצוות.</p>}</section>
      </div>
      <aside style={{ display:'grid', gap:18, alignContent:'start' }}>
         <section className="card animate-in delay-1" style={{ padding:21 }}><div className="section-head"><div><h2 className="section-title">צוות מטפל</h2><p className="page-subtitle" style={{ fontSize:'.8rem', marginTop:3 }}>{childTeam.length} אנשי צוות משויכים</p></div>{canManageChild && <IconButton label="עריכת שיבוץ" onClick={() => setEditOpen(true)} testId="button-edit-assignment"><Pencil size={15} /></IconButton>}</div>{childTeam.length ? <div className="child-team-list">{childTeam.map(({ assignment, member }) => <div className="child-team-row" key={assignment.id}><div className="avatar">{member.initials}</div><div style={{ flex:1 }}><strong>{member.name}</strong><small>התחלה: {assignment.startDate}</small></div><span className={`chip ${assignmentCanDocument(assignment.role) ? 'chip-teal' : 'chip-slate'}`}>{assignmentRoleLabel(assignment.role, member)}</span></div>)}</div> : <p className="page-subtitle" style={{ lineHeight:1.6, marginTop:12 }}>עדיין לא שובץ צוות מטפל.</p>}<div style={{ marginTop:17, paddingTop:15, borderTop:'1px solid hsl(var(--border))', display:'flex', justifyContent:'space-between', fontSize:'.84rem' }}><span style={{ color:'hsl(var(--muted-foreground))' }}>קבוצה</span><strong>{child.className || "ללא שיוך"}</strong></div></section>
        {assignmentHistory.length > 0 && <section className="card animate-in delay-2" style={{ padding:21 }}><h2 className="section-title">היסטוריית שיבוצים</h2>{assignmentHistory.map((assignment) => <div key={assignment.id} style={{ display:'flex', justifyContent:'space-between', gap:8, marginTop:11, fontSize:'.78rem', color:'hsl(var(--muted-foreground))' }}><span>{therapistName(store.team, assignment.therapistId)} · {assignmentRoleLabel(assignment.role, store.team.find((member) => member.id === assignment.therapistId))}</span><span>{assignment.startDate} — {assignment.endDate ?? 'ללא סיום'}</span></div>)}</section>}
        <section className="card animate-in delay-2" style={{ padding:21, background:'hsl(var(--sidebar))', color:'hsl(var(--sidebar-foreground))', border:0 }}><div style={{ display:'flex', alignItems:'center', gap:9, marginBottom:16 }}><Target size={19} style={{ color:'hsl(var(--sidebar-primary))' }} /><strong>תמונת התקדמות</strong></div><div style={{ fontFamily:'Heebo', fontSize:'2.2rem', fontWeight:800 }}>{child.progress}%</div><p style={{ margin:'0 0 14px', opacity:.65, fontSize:'.83rem' }}>התקדמות ממוצעת במטרות</p><div className="progress-track" style={{ background:'hsl(var(--sidebar-accent))' }}><div className="progress-fill" style={{ width:`${child.progress}%`, background:'hsl(var(--sidebar-primary))' }} /></div></section>
      </aside>
    </div>
    <ChildEducationalSettingPanel
      childId={child.id}
      childName={child.name}
      schoolYear={store.educationalSettings.currentSchoolYear}
      settingType={child.educationalSettingType ?? null}
      enabledSettingTypes={store.educationalSettings.enabledSettingTypes}
      isManager={store.currentUserRole === "manager"}
      setupRequired={store.educationalSettings.setupRequired}
      onSaved={onRefresh}
    />
    <OrganizationPlanDocumentsPanel
      childId={child.id}
      childName={child.name}
      organizationId={store.activeOrganizationId ?? ""}
      profession={profession}
      activeTrack={child.activeTrack}
      currentUserId={store.currentUserId}
      isManager={store.currentUserRole === "manager" || store.currentUserRole === "admin"}
      canCreate={canChangeRecord || store.currentUserRole === "manager" || store.currentUserRole === "admin"}
      ecologicalAvailable={ecologicalAvailable}
      teamMembers={planTeamMembers}
      clinicalProfiles={store.clinicalProfiles.filter((profile) => profile.childId === child.id)}
      observations={store.observations.filter((item) => item.childId === child.id)}
      sessions={childSessions}
      notes={childNotes}
      initialEducationalSettingType={child.educationalSettingType ?? null}
      onOpenEcological={() => document.getElementById("ecological-iep")?.scrollIntoView({ behavior: "smooth", block: "start" })}
    />
    <ClinicalRecord key={child.id} childId={child.id} childName={child.name} canRecord={canRecordSession} canAddObservation={canAddObservation} currentUserId={store.currentUserId} ieps={store.ieps.filter((iep) => iep.childId === child.id)} observations={store.observations.filter((item) => item.childId === child.id)} profiles={store.clinicalProfiles.filter((profile) => profile.childId === child.id)} onWorkspaceRefresh={onRefresh} />
    {store.activeOrganizationId && ecologicalAvailable && <OrganizationCapabilityBoundary organizationId={store.activeOrganizationId} policy={store.capabilities} capability="ecological_iep">
      <section id="ecological-iep" className="eco-entry-section" aria-labelledby="ecological-iep-title" data-testid="section-ecological-iep"><div className="eco-entry-head"><ClipboardList size={20} /><div><h2 id="ecological-iep-title" className="section-title">תל״א אקולוגי</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>תרומות הצוות, תצפיות סביבתיות ובניית התוכנית המשותפת</p></div></div><EcologicalPanelMount organizationId={store.activeOrganizationId} childId={child.id} /></section>
    </OrganizationCapabilityBoundary>}
    {editOpen && canManageChild && <Modal title="עריכת רשומה ושיבוץ" subtitle={`עדכון הפרטים של ${child.name}`} onClose={() => setEditOpen(false)}><ChildForm team={store.team} enabledSettingTypes={store.educationalSettings.enabledSettingTypes} classes={store.classes} classesSetupRequired={store.classesSetupRequired} initial={child} onSave={save} onClose={() => setEditOpen(false)} /></Modal>}
     {goalOpen && <Modal title="מטרה חדשה" subtitle={`הוספת יעד לתוכנית של ${child.name}`} onClose={() => setGoalOpen(false)}><GoalForm team={childTeam.map(({ member }) => member)} onSave={saveGoal} onClose={() => setGoalOpen(false)} /></Modal>}
      {sessionOpen && canRecordSession && <Modal title="תיעוד מפגש" subtitle={`שמירת סיכום חדש עבור ${child.name}`} onClose={() => { setSessionOpen(false); setQuickGoalId(null); }}><SessionForm childId={child.id} currentUserId={store.currentUserId} profession={profession} activeGoals={childGoals} initialGoalId={quickGoalId} onSave={saveSession} onClose={() => { setSessionOpen(false); setQuickGoalId(null); }} /></Modal>}
      {noteOpen && <Modal title="הערה חדשה" subtitle={`הוספת הקשר לרשומה של ${child.name}`} onClose={() => setNoteOpen(false)}><NoteForm onSave={saveNote} onClose={() => setNoteOpen(false)} /></Modal>}
  </main>;
}

function ChevronRightIcon() { return <ChevronLeft size={15} />; }

function ConnectionDetails({ organization }: { organization: Organization }) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const link = inviteUrl(organization.connectionCode);
  const copy = async (value: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(type);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };
  return <section className="card connection-card animate-in" data-testid="card-organization-connection">
    <div className="connection-card-copy">
      <div className="eyebrow">החיבור של {organization.name}</div>
      <h2 className="section-title" style={{ fontSize:'1.35rem', marginTop:5 }}>מזמינים את הצוות להצטרף לבד</h2>
      <p className="page-subtitle" style={{ lineHeight:1.7, marginTop:7 }}>שלחו את הקישור או את הקוד למטפלים. הם יפתחו חשבון בעצמם, והצטרפותם תופיע אצלכם לאישור.</p>
    </div>
    <div className="connection-values">
      <div className="connection-value">
        <div><span className="field-label">קוד חיבור</span><strong className="connection-code" dir="ltr">{organization.connectionCode}</strong></div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(organization.connectionCode, 'code')} data-testid="button-copy-connection-code"><Copy size={15} />{copied === 'code' ? 'הועתק' : 'העתקה'}</button>
      </div>
      <div className="connection-value">
        <div style={{ minWidth:0, flex:1 }}><span className="field-label">קישור הצטרפות</span><div className="connection-link" dir="ltr">{link}</div></div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => copy(link, 'link')} data-testid="button-copy-join-link"><Link2 size={15} />{copied === 'link' ? 'הועתק' : 'העתקת קישור'}</button>
      </div>
    </div>
  </section>;
}

function OrganizationPage({ store, onRefresh }: { store: Store; onRefresh: () => Promise<void> }) {
  const pending = store.joinRequests.filter((request) => request.status === 'ממתין לאישור');
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">חיבור הצוות</div><h1 className="page-title">ארגון</h1><p className="page-subtitle">הצוות נרשם בעצמו באמצעות קוד או קישור, ואתם מאשרים את ההצטרפות.</p></div><OrgLink href="/team" className="btn btn-secondary" data-testid="link-organization-team"><Users size={17} />לניהול הצוות</OrgLink></div>
    <ConnectionDetails organization={store.organization} />
    <OrganizationEducationalSettingsPanel
      enabledSettingTypes={store.educationalSettings.enabledSettingTypes}
      isManager={store.currentUserRole === "manager"}
      setupRequired={store.educationalSettings.setupRequired}
      onSaved={onRefresh}
    />
    <div className="organization-help-grid">
      <section className="card" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">איך זה עובד?</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>תהליך הצטרפות מאובטח וברור</p></div><KeyRound size={21} style={{ color:'hsl(var(--primary))' }} /></div><ol className="steps-list"><li><span>1</span><div><strong>משתפים</strong><small>מעבירים את הקישור או הקוד לצוות.</small></div></li><li><span>2</span><div><strong>נרשמים</strong><small>המטפל/ת ממלא/ת את הפרטים ומבקש/ת להצטרף.</small></div></li><li><span>3</span><div><strong>מאשרים</strong><small>מנהל/ת הארגון מאשר/ת את הבקשה במסך הצוות.</small></div></li></ol></section>
      <section className="card" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">ממתינים לאישור</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>בקשות הצטרפות של הצוות</p></div><span className="chip chip-coral">{pending.length} חדשות</span></div>{pending.length ? <div style={{ display:'grid', gap:10 }}>{pending.slice(0,3).map((request) => <div key={request.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 0', borderBottom:'1px solid hsl(var(--border))' }}><div className="avatar">{initials(request.name)}</div><div><strong>{request.name}</strong><small style={{ display:'block', color:'hsl(var(--muted-foreground))' }}>{request.profession} · {request.createdAt}</small></div></div>)}<OrgLink href="/team" className="section-link" style={{ display:'inline-block', marginTop:12 }} data-testid="link-review-join-requests">לבדיקת הבקשות <ArrowLeft size={14} style={{ verticalAlign:'middle' }} /></OrgLink></div> : <p className="page-subtitle" style={{ lineHeight:1.7 }}>אין כרגע בקשות חדשות. שתפו את הקישור כדי לצרף את הצוות.</p>}</section>
    </div>
  </main>;
}

function JoinPage() {
  const { code = '' } = useParams<{ code: string }>();
  const joinCode = decodeURIComponent(code).trim().toUpperCase();
  const [sessionReady, setSessionReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loginHref = `/stepup/auth?returnTo=${encodeURIComponent(`/stepup-school-clinic/join/${encodeURIComponent(joinCode)}`)}`;
  useEffect(() => {
    let active = true;
    void (async () => {
      if (!supabase) {
        if (active) setSessionReady(true);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSignedIn(Boolean(data.session));
      setSessionReady(true);
    })();
    return () => { active = false; };
  }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!joinCode || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await requestOrganizationJoin(joinCode);
      setMessage("בקשת ההצטרפות נשלחה. לאחר אישור מנהל/ת הארגון אפשר להיכנס למרחב.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "לא ניתן לשלוח את בקשת ההצטרפות");
    } finally {
      setSubmitting(false);
    }
  };
  return <main className="join-page" dir="rtl"><div className="join-intro"><div className="eyebrow">הצטרפות לצוות</div><h1 className="page-title">הצטרפות למרחב ארגוני</h1><p className="page-subtitle">הקוד מהקישור נשלח למנהל/ת הארגון לאישור. אין צורך למלא פרטים נוספים.</p></div>{!sessionReady ? <section className="card join-success" role="status"><Activity size={28} /><h2>בודקים את החיבור</h2></section> : !signedIn ? <section className="card join-form"><h2 className="section-title">קוד ההצטרפות</h2><p className="connection-code" dir="ltr" data-testid="text-join-code">{joinCode || "—"}</p><p className="page-subtitle" style={{ marginTop:12 }}>כדי לשלוח את הבקשה צריך להיכנס לחשבון StepUp. אחרי הכניסה תחזרו לקישור הזה.</p><a href={loginHref} className="btn btn-primary" style={{ marginTop:18 }} data-testid="link-join-login">כניסה ושליחת הבקשה</a></section> : message ? <section className="card join-success"><CheckCircle2 size={36} /><h2>הבקשה נשלחה</h2><p>{message}</p><a href="/stepup-school-clinic/" className="btn btn-secondary" data-testid="link-join-success-home">למרחב הארגון</a></section> : <form className="card join-form" onSubmit={submit}><h2 className="section-title">אישור הצטרפות</h2><p className="page-subtitle" style={{ marginTop:8 }}>הבקשה תישלח עם הפרטים שכבר שמורים בחשבון.</p><p className="connection-code" dir="ltr" data-testid="text-join-code">{joinCode}</p>{error ? <p role="alert" style={{ color:'hsl(0 65% 48%)', marginTop:12 }}>{error}</p> : null}<button type="submit" className="btn btn-primary" style={{ marginTop:22 }} disabled={submitting || !joinCode} data-testid="button-submit-join-request"><UserRoundCheck size={17} />{submitting ? "שולח..." : "שליחת בקשת הצטרפות"}</button></form>}</main>;
}

export function openEcologicalProfile() {
  window.dispatchEvent(new Event('stepup:eco-open-mine'));
  const target = document.getElementById('eco-my-profile') || document.getElementById('ecological-iep');
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function TeamPage({ store, approveJoinRequest, rejectJoinRequest, removeMember }: { store: Store; approveJoinRequest: (requestId: string) => Promise<void>; rejectJoinRequest: (requestId: string) => Promise<void>; removeMember: (memberId: string) => Promise<void> }) {
  const [role, setRole] = useState('הכול');
  const members = role === 'הכול' ? store.team : store.team.filter((member) => member.role === role);
  const remove = async (member: TeamMember) => {
    if (!window.confirm(`להסיר את ${member.name} מהצוות?`)) return;
    try {
      await removeMember(member.id);
    } catch {
      // The workspace error banner explains why the member stayed.
    }
  };
  const pendingRequests = store.joinRequests.filter((request) => request.status === 'ממתין לאישור' && (!request.orgId || request.orgId === store.organization.id));
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">אנשים והרשאות</div><h1 className="page-title">הצוות שלך</h1><p className="page-subtitle">מי עושה מה, ומי צריך להיות בלופ.</p></div><OrgLink href="/organization" className="btn btn-primary" data-testid="button-share-join-link"><Share2 size={18} />שיתוף קישור הצטרפות</OrgLink></div>
    {pendingRequests.length > 0 && <section className="card pending-requests animate-in delay-1"><div className="section-head"><div><h2 className="section-title">בקשות הצטרפות</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>מטפלים שנרשמו בעצמם וממתינים לאישור</p></div><span className="chip chip-coral">{pendingRequests.length} ממתינות</span></div><div className="pending-request-list">{pendingRequests.map((request) => <div className="pending-request" key={request.id} data-testid={`join-request-${request.id}`}><div className="avatar">{initials(request.name)}</div><div style={{ flex:1, minWidth:0 }}><strong>{request.name}</strong><small>{request.email} · {request.profession} · {request.createdAt}</small></div><button type="button" className="btn btn-primary btn-sm" onClick={() => void approveJoinRequest(request.id)} data-testid={`button-approve-${request.id}`}><Check size={15} />אישור</button><button type="button" className="btn btn-danger btn-sm" onClick={() => void rejectJoinRequest(request.id)} data-testid={`button-reject-${request.id}`}><X size={15} />דחייה</button></div>)}</div></section>}
    <div className="r-grid-3 animate-in delay-1"><div className="card" style={{ padding:18, display:'flex', alignItems:'center', gap:13 }}><div className="avatar" style={{ background:'hsl(var(--primary)/.1)' }}><Users size={18} /></div><div><div className="stat-label">חברי צוות</div><strong style={{ fontSize:'1.45rem' }}>{store.team.length}</strong></div></div><div className="card" style={{ padding:18, display:'flex', alignItems:'center', gap:13 }}><div className="avatar" style={{ background:'hsl(var(--accent)/.18)', color:'hsl(19 59% 43%)' }}><ShieldCheck size={18} /></div><div><div className="stat-label">פעילים עכשיו</div><strong style={{ fontSize:'1.45rem' }}>{store.team.filter((member) => member.status === 'פעיל').length}</strong></div></div><div className="card" style={{ padding:18, display:'flex', alignItems:'center', gap:13 }}><div className="avatar" style={{ background:'hsl(42 73% 73% / .3)', color:'hsl(37 42% 37%)' }}><ClipboardList size={18} /></div><div><div className="stat-label">שיבוצי ילדים</div><strong style={{ fontSize:'1.45rem' }}>{store.children.reduce((total, child) => total + childAssignments(child).length, 0)}</strong></div></div></div>
    <div className="card animate-in delay-2" style={{ padding:16, marginBottom:18, display:'flex', gap:6, overflowX:'auto' }}>{['הכול','מטפל/ת','רכז/ת','מורה','הורה','צפייה בלבד'].map((item) => <button type="button" className={`btn btn-sm ${role === item ? 'btn-primary':'btn-ghost'}`} onClick={() => setRole(item)} key={item} data-testid={`button-filter-role-${item}`}>{item}</button>)}</div>
    <section className="card teacher-help animate-in delay-2" data-testid="section-teacher-help"><h2 className="section-title">המקצוע ותפקיד הארגון</h2><p>המקצוע של כל חבר/ת צוות נלקח מהפרופיל האישי ואינו משתנה בין ארגונים. תפקיד מנהל/ת הארגון והרשאות הגישה נקבעים בנפרד, ושיוך לילדים נעשה בנפרד.</p><p>גננת מצטרפת עם החשבון האישי שלה דרך קישור ההצטרפות. לאחר אישור החברות משייכים אותה לילד/ה דרך עריכת הילד/ה; היא ממלאת את השאלון שלה בכרטיס הילד/ה תחת "הפרופיל שלי · גננת" בתוכנית האקולוגית. התשובות נשמרות בנפרד ואינן פרופיל של מטפל/ת אחר/ת.</p></section>
    <section className="card animate-in delay-3"><div className="table-wrap"><table className="data-table"><thead><tr><th>חבר/ת צוות</th><th>תפקיד</th><th>מקצוע</th><th>ילדים באחריות</th><th>סטטוס</th><th aria-label="פעולות" /></tr></thead><tbody>{members.map((member) => { const count = store.children.filter((child) => childAssignments(child).some((assignment) => assignment.therapistId === member.id && assignment.status === 'פעילה')).length; return <tr key={member.id} data-testid={`row-member-${member.id}`}><td><div style={{ display:'flex', alignItems:'center', gap:10 }}><div className="avatar">{member.initials}</div><div><strong>{member.name}</strong><small style={{ display:'block', color:'hsl(var(--muted-foreground))' }}>{member.email}</small></div></div></td><td><span className="chip chip-slate">{member.role}</span></td><td><span data-testid={`text-member-profession-${member.id}`}>{member.focus}</span></td><td><strong style={{ color:count ? 'hsl(var(--primary))':'hsl(var(--muted-foreground))' }}>{count}</strong> <span style={{ color:'hsl(var(--muted-foreground))' }}>ילדים</span></td><td><span className={`chip ${statusClass(member.status)}`}><span style={{ width:6, height:6, borderRadius:'50%', background:'currentColor' }} />{member.status}</span></td><td>{store.currentUserRole === "manager" && member.role !== "מנהל/ת ארגון" && member.id !== store.currentUserId ? <IconButton label="הסרת חבר/ת צוות" onClick={() => { void remove(member); }} testId={`button-remove-member-${member.id}`}><Trash2 size={16} /></IconButton> : null}</td></tr>; })}</tbody></table></div></section>
  </main>;
}

function ReportsPage({ store }: { store: Store }) {
  const [classFilter, setClassFilter] = useState('כל הכיתות');
  const classes = Array.from(new Set(store.children.map((child) => child.className)));
  const visible = classFilter === 'כל הכיתות' ? store.children : store.children.filter((child) => child.className === classFilter);
  const avg = visible.length ? Math.round(visible.reduce((sum, child) => sum + child.progress, 0) / visible.length) : 0;
  const term = currentSchoolTerm();
  const monthPrefix = todayIso().slice(0, 7);
  const unassigned = visible.filter((child) => child.status === "ממתין לשיבוץ" || activeChildAssignments(child).length === 0);
  const withoutSession = visible.filter((child) => !store.sessions.some((session) => session.childId === child.id && String(session.date).startsWith(monthPrefix)));
  const withoutPlan = visible.filter((child) => !store.ieps.some((iep) => iep.childId === child.id && iep.schoolYear === term.schoolYear && iepPeriodLabel(iep.period) === term.period));
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">תמונה ארגונית · מתעדכן בזמן אמת</div><h1 className="page-title">דוחות והתקדמות</h1><p className="page-subtitle">תמונה ברורה כדי לקבל החלטות טובות יותר.</p></div><button type="button" onClick={() => window.print()} className="btn btn-secondary" data-testid="button-print-report"><Printer size={17} />הדפסת סיכום</button></div>
    <div className="card animate-in delay-1" style={{ padding:15, display:'flex', gap:11, alignItems:'center', flexWrap:'wrap', marginBottom:18 }}><span style={{ color:'hsl(var(--muted-foreground))', fontSize:'.85rem', fontWeight:700 }}><Filter size={15} style={{ verticalAlign:'middle', marginLeft:5 }} />מסננים:</span><select className="select" style={{ width:'auto', minWidth:150 }} value={classFilter} onChange={(event) => setClassFilter(event.target.value)} data-testid="select-report-class"><option>כל הכיתות</option>{classes.map((item) => <option key={item}>{item}</option>)}</select><span style={{ marginRight:'auto', color:'hsl(var(--muted-foreground))', fontSize:'.8rem' }}>המצב הנוכחי בארגון · {term.schoolYear} · {term.period}</span></div>
    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))', gap:14, marginBottom:18 }} data-testid="report-attention">
      {[{ title: "ממתינים לשיבוץ", items: unassigned, testId: "report-unassigned" }, { title: "בלי מפגש החודש", items: withoutSession, testId: "report-without-session" }, { title: `בלי תל״א ל${term.period}`, items: withoutPlan, testId: "report-without-plan" }].map((group) => <section key={group.testId} className="card" style={{ padding:16 }} data-testid={group.testId}><h2 className="section-title" style={{ fontSize:'1rem' }}>{group.title}</h2><p className="page-subtitle" style={{ fontSize:'.8rem', margin:'4px 0 10px' }}>{group.items.length} ילדים</p>{group.items.length ? group.items.map((child) => <OrgLink key={child.id} href={`/children/${child.id}`} style={{ display:'block', padding:'6px 0', color:'inherit', fontWeight:700 }} data-testid={`${group.testId}-${child.id}`}>{child.name}</OrgLink>) : <p className="page-subtitle">אין ילדים ברשימה הזו.</p>}</section>)}
    </div>
    <div className="r-split">
      <section className="card animate-in delay-2" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">התקדמות לפי ילד/ה</h2><p className="page-subtitle" style={{ fontSize:'.83rem', marginTop:3 }}>{visible.length} ילדים בתצוגה</p></div><BarChart3 size={20} style={{ color:'hsl(var(--primary))' }} /></div><div style={{ display:'grid', gap:18 }}>{visible.map((child) => <div key={child.id} data-testid={`report-child-${child.id}`}><div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:7 }}><OrgLink href={`/children/${child.id}`} style={{ display:'flex', alignItems:'center', gap:8, color:'inherit', textDecoration:'none', fontWeight:700 }} data-testid={`link-report-child-${child.id}`}><span className="avatar" style={{ width:29, height:29, fontSize:'.7rem' }}>{initials(child.name)}</span>{child.name}</OrgLink><span style={{ fontWeight:800, color:'hsl(var(--primary))' }}>{child.progress}%</span></div><div className="progress-track"><div className="progress-fill" style={{ width:`${child.progress}%` }} /></div><div style={{ display:'flex', justifyContent:'space-between', marginTop:5, color:'hsl(var(--muted-foreground))', fontSize:'.77rem' }}><span>{child.goals} מטרות פעילות</span><span>{child.status}</span></div></div>)}</div></section>
      <aside style={{ display:'grid', gap:18, alignContent:'start' }}><section className="card animate-in delay-2" style={{ padding:22 }}><div className="section-head"><h2 className="section-title">תמונת מצב</h2><TrendingUp size={19} style={{ color:'hsl(var(--accent))' }} /></div><div style={{ fontFamily:'Heebo', fontWeight:800, fontSize:'3.5rem', lineHeight:1, color:'hsl(var(--primary))' }}>{avg}%</div><p className="page-subtitle" style={{ margin:'8px 0 20px' }}>התקדמות ממוצעת בתצוגה</p><div style={{ display:'flex', justifyContent:'space-between', borderTop:'1px solid hsl(var(--border))', paddingTop:14, fontSize:'.84rem' }}><span style={{ color:'hsl(var(--muted-foreground))' }}>ילדים עם התקדמות</span><strong>{visible.filter((child) => child.progress >= 50).length} מתוך {visible.length}</strong></div></section><section className="card animate-in delay-3" style={{ padding:22 }}><h2 className="section-title" style={{ marginBottom:14 }}>חלוקת סטטוסים</h2>{(['פעיל','בתהליך קליטה','ממתין לשיבוץ'] as ChildStatus[]).map((status) => { const count = visible.filter((child) => child.status === status).length; return <div key={status} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12, fontSize:'.84rem' }}><span className={`chip ${statusClass(status)}`}>{status}</span><strong>{count}</strong></div>; })}</section></aside>
    </div>
    <section className="card animate-in delay-3" style={{ marginTop:18, padding:22 }}><div className="section-head"><div><h2 className="section-title">הערות לדוח</h2><p className="page-subtitle" style={{ fontSize:'.83rem', marginTop:3 }}>סיכום ניהולי שנוצר מתוך נתוני הארגון</p></div><FileText size={20} style={{ color:'hsl(var(--primary))' }} /></div><p style={{ margin:0, lineHeight:1.8, color:'hsl(var(--muted-foreground))' }}>{managementSummary(visible)}</p></section>
  </main>;
}

function EmptyState({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return <div style={{ textAlign:'center', padding:'25px 10px' }}><CircleHelp size={28} style={{ color:'hsl(var(--primary))', marginBottom:8 }} /><h3 style={{ margin:'0 0 5px', fontSize:'1rem' }}>{title}</h3><p className="page-subtitle" style={{ fontSize:'.85rem', marginBottom:14 }}>{text}</p><button type="button" className="btn btn-secondary btn-sm" onClick={onAction} data-testid="button-empty-state-action"><Plus size={14} />{action}</button></div>;
}

type OrganizationChoice = { id: string; name: string; type?: string | null };

function OrganizationSelectionPage({
  organizations,
  onSelect,
}: {
  organizations: OrganizationChoice[];
  onSelect: (organizationId: string) => void;
}) {
  return <div className="join-page" dir="rtl">
    <section className="card join-success" role="status">
      <Building2 size={32} style={{ color:'hsl(var(--primary))' }} />
      <h1>בחירת ארגון</h1>
      <p>בחרו ארגון כדי לפתוח את המרחב שלו. הכתובת קובעת איזה ארגון פתוח.</p>
      {organizations.length ? (
        <div style={{ display:'grid', gap:10, marginTop:18, textAlign:'right' }}>
          {organizations.map((organization) => (
            <button
              key={organization.id}
              type="button"
              className="btn btn-secondary"
              style={{ justifyContent:'space-between', width:'100%' }}
              onClick={() => onSelect(organization.id)}
              data-testid={`button-select-organization-${organization.id}`}
            >
              <span>{organization.type === "school" || organization.type === "בית ספר" ? "בית ספר" : "ארגון"} — {organization.name}</span>
              <ArrowLeft size={16} />
            </button>
          ))}
        </div>
      ) : (
        <p className="page-subtitle" style={{ marginTop:18 }}>אין כרגע ארגונים זמינים לניהול.</p>
      )}
    </section>
  </div>;
}

function WorkspaceEntryPage({ error, status, code, onRetry }: { error: string | null; status?: number; code?: string; onRetry: () => void }) {
  const loginHref = `/auth?returnTo=${encodeURIComponent('/stepup-school-clinic/')}`;
  const isUnauthenticated = status === 401 || code === "not_authenticated" || error === "יש להתחבר כדי לפתוח את מרחב הארגון";
  const hasNoOrganizations = code === "no_organizations";

  if (isUnauthenticated) {
    return <div className="join-page" dir="rtl"><section className="card join-success" role="status">
      <ShieldCheck size={32} style={{ color:'hsl(var(--primary))' }} />
      <h1>כניסה למרחב הארגון</h1>
      <p>כדי לפתוח את מרחב בית הספר או הארגון, יש להתחבר לחשבון StepUp.</p>
      <a href={loginHref} className="btn btn-primary" data-testid="button-open-login">כניסה ל-StepUp</a>
    </section></div>;
  }

  if (hasNoOrganizations) {
    return <div className="join-page" dir="rtl"><section className="card join-success" role="status">
      <Building2 size={32} style={{ color:'hsl(var(--primary))' }} />
      <h1>אין עדיין ארגון זמין</h1>
      <p>החשבון עדיין לא מחובר לארגון. הזינו קוד חיבור שקיבלתם ממנהל/ת הארגון כדי לשלוח בקשת הצטרפות.</p>
      <OrganizationJoinForm onSubmitted={onRetry} />
      <div style={{ display:'flex', gap:10, justifyContent:'center', flexWrap:'wrap' }}>
        <a href="/admin/organizations" className="btn btn-primary" data-testid="button-open-organization-management">ניהול ארגונים</a>
        <button type="button" className="btn btn-ghost" onClick={onRetry} data-testid="button-retry-workspace">ניסיון נוסף</button>
      </div>
    </section></div>;
  }

  return <div className="join-page" dir="rtl"><section className="card join-success" role="alert">
    <X size={32} style={{ color:'hsl(var(--accent))' }} />
    <h1>לא ניתן לפתוח את מרחב הארגון</h1>
    <p>{error || "שגיאה בטעינת נתוני הארגון"}</p>
    <button type="button" className="btn btn-primary" onClick={onRetry} data-testid="button-retry-workspace">ניסיון נוסף</button>
  </section></div>;
}

function OrganizationJoinForm({ onSubmitted }: { onSubmitted?: () => void }) {
  const [joinCode, setJoinCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!joinCode.trim() || submitting) return;
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      await requestOrganizationJoin(joinCode);
      setJoinCode("");
      setMessage("בקשת ההצטרפות נשלחה. לאחר אישור מנהל/ת הארגון תוכלו להיכנס לכאן שוב.");
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "לא ניתן לשלוח את בקשת ההצטרפות");
    } finally {
      setSubmitting(false);
    }
  };

  return <form onSubmit={submit} className="card" style={{ marginTop:18, padding:18, textAlign:'right' }} data-testid="form-organization-join">
    <h2 className="section-title" style={{ fontSize:'1.05rem' }}>הצטרפות לארגון</h2>
    <p className="page-subtitle" style={{ fontSize:'.85rem', margin:'5px 0 12px' }}>קוד החיבור מתקבל ממנהל/ת בית הספר או הקליניקה.</p>
    <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
      <input
        value={joinCode}
        onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
        className="input"
        placeholder="לדוגמה: A1B2C3D4"
        maxLength={16}
        required
        disabled={submitting}
        aria-label="קוד חיבור לארגון"
        data-testid="input-organization-join-code"
      />
      <button type="submit" className="btn btn-primary" disabled={submitting || !joinCode.trim()} data-testid="button-submit-organization-join">
        {submitting ? "שולח..." : "שליחת בקשת הצטרפות"}
      </button>
    </div>
    {message ? <p role="status" style={{ color:'hsl(145 55% 35%)', marginTop:10, fontSize:'.85rem' }}>{message}</p> : null}
    {error ? <p role="alert" style={{ color:'hsl(0 65% 48%)', marginTop:10, fontSize:'.85rem' }}>{error}</p> : null}
  </form>;
}

function NotFound() { return <div dir="rtl" className="card" style={{ margin:40, padding:50, textAlign:'center' }}><h1>העמוד לא נמצא</h1><p className="page-subtitle">נראה שהקישור הזה כבר לא פעיל.</p><OrgLink href="/" className="btn btn-primary" data-testid="link-not-found-home">חזרה לסקירה</OrgLink></div>; }

function serverStore(value: any): Store & { capabilities?: CapabilityPolicy } {
  const organization = value.organization;
  if (!organization?.id) throw new Error("לא נמצא ארגון פעיל למשתמש");
  const normalizeOrganization = (item: any): Organization => ({
    id: item.id,
    name: item.name ?? "הארגון שלך",
    type: item.type === "school" || item.type === "בית ספר" ? "בית ספר" : "ארגון",
    connectionCode: item.connection_code ?? item.join_code ?? "",
    createdAt: item.created_at,
  });
  const normalizedOrganizations: Organization[] = (Array.isArray(value.organizations) && value.organizations.length
    ? value.organizations
    : [organization]
  ).map(normalizeOrganization);
  const normalizedActiveOrganization = normalizeOrganization(organization);
  const activeOrganizationIndex = normalizedOrganizations.findIndex((item) => item.id === organization.id);
  if (activeOrganizationIndex >= 0) {
    normalizedOrganizations[activeOrganizationIndex] = {
      ...normalizedOrganizations[activeOrganizationIndex],
      ...normalizedActiveOrganization,
      connectionCode:
        normalizedActiveOrganization.connectionCode ||
        normalizedOrganizations[activeOrganizationIndex].connectionCode,
    };
  } else {
    normalizedOrganizations.unshift(normalizedActiveOrganization);
  }
  const normalizedOrganization = normalizedOrganizations.find((item) => item.id === organization.id) || normalizedOrganizations[0];
  return {
    capabilities: value.capabilities,
    classes: Array.isArray(value.classes) ? value.classes.map((item: any): OrganizationClassRecord => ({
      id: String(item.id),
      name: String(item.name ?? ""),
      normalizedName: String(item.normalizedName ?? item.normalized_name ?? ""),
      kind: item.kind === "group" ? "group" : "class",
      schoolYear: typeof item.schoolYear === "string" ? item.schoolYear : null,
      isActive: item.isActive === true || item.is_active === true,
      childCount: Number.isFinite(Number(item.childCount)) ? Number(item.childCount) : 0,
      createdAt: String(item.createdAt ?? item.created_at ?? ""),
      updatedAt: String(item.updatedAt ?? item.updated_at ?? ""),
    })) : [],
    classesSetupRequired: value.classesSetupRequired === true,
    educationalSettings: {
      enabledSettingTypes: Array.isArray(value.educationalSettings?.enabledSettingTypes)
        ? value.educationalSettings.enabledSettingTypes
        : [],
      currentSchoolYear: typeof value.educationalSettings?.currentSchoolYear === "string"
        ? value.educationalSettings.currentSchoolYear
        : currentSchoolTerm().schoolYear,
      setupRequired: value.educationalSettings?.setupRequired === true,
    },
    children: Array.isArray(value.children) ? value.children.map((item: any) => {
      const child = migrateLegacyChildAssignments(item);
      return {
        ...child,
        activeTrack: isChildActiveTrack(child.activeTrack)
          ? child.activeTrack
          : getDefaultChildActiveTrack(child.educationalSettingType),
        activeTrackManuallySet: child.activeTrackManuallySet === true,
      };
    }) : [],
    team: value.team ?? [],
    sessions: value.sessions ?? [],
    goals: Array.isArray(value.goals) ? value.goals.map((item: any): Goal => ({
      id: String(item.id),
      childId: String(item.childId || item.child_id || ""),
      title: String(item.title || ""),
      progress: Number(item.progress || 0),
      category: String(item.category || ""),
      ownerTherapistId: item.ownerTherapistId || item.owner_therapist_id || undefined,
      shared: item.shared === true,
      sourceTrack: ["tachi", "ecological_tala", "therapist_standalone"].includes(item.sourceTrack || item.source_track)
        ? item.sourceTrack || item.source_track
        : undefined,
      sourceKey: item.sourceKey || item.source_key || undefined,
      sourcePlanId: item.sourcePlanId || item.source_plan_id || undefined,
      sourceGoalId: item.sourceGoalId || item.source_goal_id || undefined,
      sourceObjectiveId: item.sourceObjectiveId || item.source_objective_id || undefined,
      sourceMetadata: item.sourceMetadata && typeof item.sourceMetadata === "object"
        ? item.sourceMetadata
        : item.source_metadata && typeof item.source_metadata === "object" ? item.source_metadata : {},
      isActive: item.isActive !== false && item.is_active !== false,
    })) : [],
    notes: value.notes ?? [],
    ieps: Array.isArray(value.ieps) ? value.ieps.map(normalizeIep) : [],
    observations: Array.isArray(value.observations) ? value.observations.map((item: any): ClinicObservation => ({
      id: String(item.id),
      childId: String(item.childId || item.child_id || ""),
      authorId: String(item.authorId || item.author_id || ""),
      authorName: item.authorName || item.author_name || undefined,
      location: String(item.location || ""),
      date: String(item.date || ""),
      time: String(item.time || ""),
      description: String(item.description || ""),
      createdAt: String(item.createdAt || item.created_at || ""),
    })) : [],
    clinicalProfiles: Array.isArray(value.clinicalProfiles) ? value.clinicalProfiles.map((item: any): ClinicProfile => ({
      id: String(item.id),
      childId: String(item.childId || item.child_id || ""),
      therapistName: String(item.therapistName || item.therapist_name || "חבר/ת צוות"),
      profession: String(item.profession || ""),
      isComplete: Boolean(item.isComplete),
      updatedAt: String(item.updatedAt || item.updated_at || ""),
      content: item.content && typeof item.content === "object" && !Array.isArray(item.content) ? item.content : undefined,
    })) : [],
    audit: value.audit ?? [],
    currentUserId: value.currentUserId ?? "",
    currentUserName: value.currentUserName ?? "",
    currentUserProfession: typeof value.currentUserProfession === "string" ? value.currentUserProfession : "",
    currentUserRole: value.currentUserRole ?? "member",
    tasks: [],
    activities: (Array.isArray(value.audit) ? value.audit : []).slice(0, 8).map((entry: AuditEntry) =>
      describeAudit(entry, Array.isArray(value.children) ? value.children.map(migrateLegacyChildAssignments) : []),
    ),
    org: normalizedOrganization.type,
    organization: normalizedOrganization,
    organizations: normalizedOrganizations,
    activeOrganizationId: normalizedOrganization.id,
    joinRequests: Array.isArray(value.joinRequests)
      ? value.joinRequests.map((request: any) => ({
          id: request.id,
          orgId: request.orgId,
          name: request.name ?? request.email ?? "משתמש/ת",
          email: request.email ?? "",
          profession: request.profession ?? "לא צוין",
          requestedRole: request.requestedRole ?? "מטפל/ת",
          status: request.status ?? "ממתין לאישור",
          createdAt: request.createdAt
            ? new Date(request.createdAt).toLocaleString("he-IL")
            : "לא ידוע",
        }))
      : [],
  };
}
function AppContent() {
  const [location, navigate] = useLocation();
  const organizationId = organizationIdFromLocation(location);
  const organizationIdRef = useRef(organizationId);
  const requestGeneration = useRef(0);
  organizationIdRef.current = organizationId;
  const [store, setStore] = useState<ReturnType<typeof serverStore> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>();
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [organizationChoices, setOrganizationChoices] = useState<OrganizationChoice[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const refresh = async (requestedOrganizationId?: string) => {
    const generation = ++requestGeneration.current;
    const selectedOrganizationId = requestedOrganizationId ?? organizationIdRef.current;
    setLoading(true);
    setSchoolClinicOrganizationId(selectedOrganizationId || undefined);
    try {
      const body = await getSchoolClinicWorkspace(selectedOrganizationId || undefined);
      if (generation !== requestGeneration.current || selectedOrganizationId !== organizationIdRef.current) return;
      if (!selectedOrganizationId) {
        setStore(null);
        setOrganizationChoices(Array.isArray(body?.organizations) ? body.organizations : []);
        setError("יש לבחור ארגון כדי לפתוח את מרחב הארגון");
        setErrorStatus(409);
        setErrorCode("organization_selection_required");
        return;
      }
      setStore(serverStore(body));
      setError(null);
      setErrorStatus(undefined);
      setErrorCode(undefined);
      setOrganizationChoices([]);
    } catch (err) {
      if (generation !== requestGeneration.current || selectedOrganizationId !== organizationIdRef.current) return;
      setStore(null);
      setError(err instanceof Error ? err.message : "שגיאה בטעינת נתוני הארגון");
      setErrorStatus(err instanceof SchoolClinicApiError ? err.status : undefined);
      setErrorCode(err instanceof SchoolClinicApiError ? err.code : undefined);
      setOrganizationChoices(
        err instanceof SchoolClinicApiError && err.code === "organization_selection_required" && Array.isArray(err.details?.organizations)
          ? err.details.organizations
          : [],
      );
    } finally {
      if (generation === requestGeneration.current && selectedOrganizationId === organizationIdRef.current) setLoading(false);
    }
  };
  useEffect(() => {
    const queryOrganizationId = new URLSearchParams(window.location.search).get("organization_id")?.trim() || "";
    if (!organizationId && queryOrganizationId) {
      navigate(`/org/${encodeURIComponent(queryOrganizationId)}`, { replace: true });
      return;
    }
    setStore(null);
    setAddOpen(false);
    void refresh(organizationId);
    if (!supabase) return;
    const { data: authState } = supabase.auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION") return;
      if (event === "SIGNED_OUT") {
        setSchoolClinicOrganizationId(undefined);
      }
      setStore(null);
      void refresh(organizationIdRef.current);
    });
    return () => { ++requestGeneration.current; authState.subscription.unsubscribe(); };
  }, [organizationId, navigate]);

  const openOrganization = (nextOrganizationId: string) => {
    if (!nextOrganizationId || nextOrganizationId === organizationId) return;
    setStore(null);
    setLoading(true);
    setSchoolClinicOrganizationId(undefined);
    navigate(`/org/${encodeURIComponent(nextOrganizationId)}`);
  };

  const mutate = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await refresh(organizationIdRef.current);
    } catch (err) {
      setError(err instanceof Error ? err.message : "השינוי לא נשמר");
      throw err;
    }
  };
  const addChild = async (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => {
    await mutate(() => createSchoolClinicChild({
      ...value,
      educationalSettingSchoolYear: value.educationalSettingType
        ? store?.educationalSettings.currentSchoolYear
        : undefined,
    }));
    setAddOpen(false);
  };
  const saveChild = (id: string, value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) =>
    mutate(() => updateSchoolClinicChild(id, value));
  const createClass = (value: { name: string; kind?: "class" | "group"; schoolYear?: string | null }) =>
    mutate(() => createSchoolClinicClass(value));
  const updateClass = (classId: string, value: { name?: string; kind?: "class" | "group"; schoolYear?: string | null; isActive?: boolean }) =>
    mutate(() => updateSchoolClinicClass(classId, value));
  const addGoal = (childId: string, value: Omit<Goal, 'id' | 'childId'>) =>
    mutate(() => createSchoolClinicGoal(childId, value));
  const addSession = (childId: string, value: Omit<Session, 'id' | 'childId'>) =>
    mutate(() => createSchoolClinicSession(childId, value));
  const addNote = (childId: string, value: { body: string }) =>
    mutate(() => createSchoolClinicNote(childId, value));
  const approveJoinRequest = (requestId: string) =>
    mutate(() => reviewOrganizationJoinRequest(requestId, "approve"));
  const rejectJoinRequest = (requestId: string) =>
    mutate(() => reviewOrganizationJoinRequest(requestId, "reject"));
  const deleteChild = (id: string) => mutate(() => deleteSchoolClinicChild(id));
  const removeMember = (memberId: string) => mutate(() => removeSchoolClinicMember(memberId));

  if (location.startsWith("/join/")) {
    return <JoinPage />;
  }
  const workspaceMatchesPath = Boolean(organizationId) && store?.activeOrganizationId === organizationId;
  if (!workspaceMatchesPath || !store) {
    if (loading) {
      return <div className="join-page" dir="rtl"><section className="card join-success" role="status"><Activity size={28} /><h2>טוענים את מרחב הארגון</h2><p>הנתונים מגיעים מהשרת המאובטח.</p></section></div>;
    }
    if (!organizationId || errorCode === "organization_selection_required") {
      return <OrganizationSelectionPage organizations={organizationChoices} onSelect={openOrganization} />;
    }
    return <WorkspaceEntryPage error={error} status={errorStatus} code={errorCode} onRetry={() => void refresh(organizationId)} />;
  }
  const canCreateOrganizationChild = store.currentUserRole === "manager";
  return <OrganizationCapabilityBoundary organizationId={organizationId} policy={store.capabilities}><Shell store={store} onOrganizationChange={openOrganization}><>{error && <div role="alert" style={{ marginBottom:18, padding:'12px 16px', borderRadius:12, background:'hsl(var(--accent)/.14)', color:'hsl(19 59% 35%)', fontWeight:700 }}>{error}</div>}</><Switch>
    <Route path="/org/:organizationId/children/:id"><ChildDetail store={store} saveChild={saveChild} deleteChild={deleteChild} addGoal={addGoal} addSession={addSession} addNote={addNote} onRefresh={() => refresh(organizationId)} /></Route>
    <Route path="/org/:organizationId/children"><ChildrenPage store={store} openAddChild={() => setAddOpen(true)} saveChild={saveChild} createClass={createClass} updateClass={updateClass} /></Route>
    <Route path="/org/:organizationId/team"><TeamPage store={store} approveJoinRequest={approveJoinRequest} rejectJoinRequest={rejectJoinRequest} removeMember={removeMember} /></Route>
    <Route path="/org/:organizationId/organization"><OrganizationPage store={store} onRefresh={() => refresh(organizationId)} /></Route>
    <Route path="/org/:organizationId/reports"><ReportsPage store={store} /></Route>
    <Route path="/org/:organizationId"><Overview store={store} openAddChild={() => setAddOpen(true)} /></Route>
    <Route><NotFound /></Route>
  </Switch>{addOpen && canCreateOrganizationChild && <Modal title="הוספת ילד/ה לארגון" subtitle="הפרטים יישמרו במסד הנתונים של הארגון" onClose={() => setAddOpen(false)}><ChildForm team={store.team} enabledSettingTypes={store.educationalSettings.enabledSettingTypes} classes={store.classes} classesSetupRequired={store.classesSetupRequired} onSave={addChild} onClose={() => setAddOpen(false)} /></Modal>}</Shell></OrganizationCapabilityBoundary>;
}

function App() {
  return <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><AppContent /></WouterRouter>;
}

export default App;
