import React, { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Route, Router as WouterRouter, Switch, useLocation, useParams } from 'wouter';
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
  Menu,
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
  UserPlus,
  UserRoundCheck,
  UserRoundX,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import '@/index.css';
import {
  createSchoolClinicChild,
  createSchoolClinicGoal,
  createSchoolClinicNote,
  createSchoolClinicSession,
  getSchoolClinicWorkspace,
  reviewOrganizationJoinRequest,
  requestOrganizationJoin,
  SchoolClinicApiError,
  setSchoolClinicOrganizationId,
  updateSchoolClinicChild,
} from '@/lib/schoolClinicApi';
import { migrateLegacyChildAssignments } from '@/lib/childAssignments';
import { supabase } from '@/integrations/supabase/client';

type ChildStatus = 'פעיל' | 'ממתין לשיבוץ' | 'בתהליך קליטה';
type TeamStatus = 'פעיל' | 'מוזמן' | 'לא פעיל';
type Role = 'מנהל/ת ארגון' | 'רכז/ת' | 'מטפל/ת' | 'מורה' | 'הורה' | 'צפייה בלבד';
type OrgKind = 'בית ספר' | 'ארגון';
type AssignmentRole = 'מובילה' | 'מטפלת נוספת' | 'יועצת' | 'צפייה בלבד';
type ChildAssignment = { id: string; therapistId: string; role: AssignmentRole; status: 'פעילה' | 'לא פעילה'; startDate: string; endDate?: string };
type Child = { id: string; name: string; age: number; className: string; status: ChildStatus; assignments: ChildAssignment[]; therapistId?: string; updated: string; goals: number; progress: number };
type TeamMember = { id: string; name: string; role: Role; focus: string; status: TeamStatus; email: string; initials: string };
type Session = { id: string; childId: string; therapistId: string; date: string; type: string; note: string };
type Goal = { id: string; childId: string; title: string; progress: number; category: string; ownerTherapistId?: string; shared?: boolean };

type Note = { id: string; childId: string; authorId: string; body: string; createdAt: string };
type Task = { id: string; title: string; meta: string; priority: 'גבוהה' | 'רגילה'; done: boolean };
type ActivityItem = { id: string; text: string; time: string; tone: 'teal' | 'coral' | 'sand' };
type Organization = { id: string; name: string; type: OrgKind; connectionCode: string; createdAt?: string };
type JoinRequest = { id: string; orgId?: string; name: string; email: string; profession: string; requestedRole: Role; status: 'ממתין לאישור' | 'אושר' | 'נדחה'; createdAt: string };
type Store = { children: Child[]; team: TeamMember[]; sessions: Session[]; goals: Goal[]; notes: Note[]; audit: unknown[]; currentUserId: string; currentUserName: string; currentUserRole: string; tasks: Task[]; activities: ActivityItem[]; org: OrgKind; organization: Organization; organizations: Organization[]; activeOrganizationId: string; joinRequests: JoinRequest[] };

const seed: Store = {
  children: [
    { id: 'ch-1', name: 'נועה לוי', age: 8, className: 'ג׳2', status: 'פעיל', assignments: [{ id:'as-1', therapistId:'tm-1', role:'מובילה', status:'פעילה', startDate:'01.09.2024' }, { id:'as-2', therapistId:'tm-2', role:'מטפלת נוספת', status:'פעילה', startDate:'10.09.2024' }], updated: 'היום, 09:40', goals: 4, progress: 72 },
    { id: 'ch-2', name: 'איתי כהן', age: 10, className: 'ה׳1', status: 'פעיל', assignments: [{ id:'as-3', therapistId:'tm-2', role:'מובילה', status:'פעילה', startDate:'01.09.2024' }, { id:'as-4', therapistId:'tm-3', role:'יועצת', status:'פעילה', startDate:'12.09.2024' }], updated: 'אתמול, 14:20', goals: 3, progress: 58 },
    { id: 'ch-3', name: 'מאיה אברהם', age: 7, className: 'ב׳3', status: 'בתהליך קליטה', assignments: [{ id:'as-5', therapistId:'tm-3', role:'מובילה', status:'פעילה', startDate:'12.06.2024' }], updated: '12.06.24', goals: 2, progress: 31 },
    { id: 'ch-4', name: 'רועי פרץ', age: 11, className: 'ו׳1', status: 'פעיל', assignments: [{ id:'as-6', therapistId:'tm-2', role:'מובילה', status:'פעילה', startDate:'01.09.2024' }, { id:'as-7', therapistId:'tm-1', role:'מטפלת נוספת', status:'פעילה', startDate:'15.09.2024' }], updated: '11.06.24', goals: 5, progress: 81 },
    { id: 'ch-5', name: 'אלה מזרחי', age: 9, className: 'ד׳2', status: 'ממתין לשיבוץ', assignments: [], updated: '10.06.24', goals: 0, progress: 0 },
  ],
  team: [
    { id: 'tm-1', name: 'יעל שחר', role: 'מטפל/ת', focus: 'ריפוי בעיסוק', status: 'פעיל', email: 'yael@stepup.org', initials: 'יש' },
    { id: 'tm-2', name: 'ד״ר עומר גפן', role: 'מטפל/ת', focus: 'קלינאות תקשורת', status: 'פעיל', email: 'omer@stepup.org', initials: 'עג' },
    { id: 'tm-3', name: 'שירה בן דוד', role: 'רכז/ת', focus: 'רכזת טיפול', status: 'פעיל', email: 'shira@stepup.org', initials: 'שב' },
    { id: 'tm-4', name: 'מיכל רז', role: 'מורה', focus: 'מחנכת ג׳2', status: 'מוזמן', email: 'michal@school.org', initials: 'מר' },
  ],
  sessions: [
    { id: 'se-1', childId: 'ch-1', therapistId: 'tm-1', date: 'היום, 09:30', type: 'ריפוי בעיסוק', note: 'תרגול אחיזת עיפרון ותכנון תנועה' },
    { id: 'se-2', childId: 'ch-2', therapistId: 'tm-2', date: 'אתמול, 13:00', type: 'קלינאות תקשורת', note: 'הרחבת אוצר מילים במשחק מובנה' },
    { id: 'se-3', childId: 'ch-4', therapistId: 'tm-2', date: '11.06.24', type: 'קלינאות תקשורת', note: 'תרגול הבנת הוראות דו-שלביות' },
    { id: 'se-4', childId: 'ch-1', therapistId: 'tm-1', date: '09.06.24', type: 'ריפוי בעיסוק', note: 'ויסות חושי ומעברים בין משימות' },
  ],
  goals: [
    { id: 'go-1', childId: 'ch-1', title: 'עצמאות בכתיבה בכיתה', progress: 72, category: 'מוטוריקה עדינה', ownerTherapistId:'tm-1' },
    { id: 'go-2', childId: 'ch-1', title: 'מעבר עצמאי בין פעילויות', progress: 68, category: 'ויסות', shared:true },
    { id: 'go-3', childId: 'ch-2', title: 'הבעת רצון במשפט מלא', progress: 58, category: 'שפה', ownerTherapistId:'tm-2' },
    { id: 'go-4', childId: 'ch-2', title: 'הבנת הוראות מורכבות', progress: 61, category: 'שפה', shared:true },
    { id: 'go-5', childId: 'ch-4', title: 'שיח הדדי עם חברים', progress: 81, category: 'תקשורת חברתית', ownerTherapistId:'tm-2' },
  ],
  notes: [],
  audit: [],
  currentUserId: '',
  currentUserName: '',
  currentUserRole: 'member',
  tasks: [
    { id: 'ta-1', title: 'לאשר תל״א עבור נועה לוי', meta: 'ממתין לאישור · היום', priority: 'גבוהה', done: false },
    { id: 'ta-2', title: 'לשבץ מטפל/ת לאלה מזרחי', meta: 'קליטה חדשה · עד מחר', priority: 'גבוהה', done: false },
    { id: 'ta-3', title: 'לעבור על סיכום חודשי של כיתה ה׳1', meta: 'דוח ארגון · השבוע', priority: 'רגילה', done: false },
    { id: 'ta-4', title: 'לעדכן מטרת טיפול עבור רועי פרץ', meta: 'הוקצה ליעל · 11.06', priority: 'רגילה', done: true },
  ],
  activities: [
    { id: 'ac-1', text: 'יעל שחר הוסיפה סיכום מפגש לנועה לוי', time: 'לפני 18 דקות', tone: 'teal' },
    { id: 'ac-2', text: 'ילד/ה חדש/ה נוספה למאגר — אלה מזרחי', time: 'לפני שעה', tone: 'coral' },
    { id: 'ac-3', text: 'ד״ר עומר גפן עדכן התקדמות מטרה', time: 'אתמול, 16:42', tone: 'sand' },
    { id: 'ac-4', text: 'מיכל רז הוזמנה לצוות הארגון', time: 'אתמול, 11:10', tone: 'teal' },
  ],
  org: 'בית ספר',
  organization: {
    id: 'org-8F4K2M',
    name: 'שביל האור',
    type: 'בית ספר',
    connectionCode: 'STEP-8F4K2M',
    createdAt: '19.06.2024',
  },
  activeOrganizationId: 'org-8F4K2M',
  organizations: [{
    id: 'org-8F4K2M',
    name: 'שביל האור',
    type: 'בית ספר',
    connectionCode: 'STEP-8F4K2M',
    createdAt: '19.06.2024',
  }],
  joinRequests: [
    { id: 'jr-1', name: 'אורית לוי', email: 'orit.levi@example.com', profession: 'קלינאות תקשורת', requestedRole: 'מטפל/ת', status: 'ממתין לאישור', createdAt: 'היום, 08:45' },
  ],
};
const navItems: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/', label: 'סקירה כללית', icon: LayoutDashboard },
  { href: '/children', label: 'ילדים', icon: Users },
  { href: '/team', label: 'צוות', icon: BriefcaseMedical },
  { href: '/organization', label: 'ארגון', icon: Link2 },
  { href: '/reports', label: 'דוחות והתקדמות', icon: BarChart3 },
];

function createToken(length = 6) {
  return Math.random().toString(36).slice(2, 2 + length).toUpperCase();
}

function inviteUrl(code: string) {
  return `https://STEPUPAPP.CO/join/${encodeURIComponent(code)}`;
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
function primaryAssignment(child: Child) {
  return activeChildAssignments(child).find((assignment) => assignment.role === 'מובילה') ?? activeChildAssignments(child)[0];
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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const displayName = store.currentUserName || "מנהל/ת הארגון";
  const displayRole = store.currentUserRole === "admin" ? "מנהל/ת מערכת" : "מנהל/ת ארגון";
  const handleLogout = async () => {
    if (supabase) await supabase.auth.signOut();
    window.location.href = '/stepup/auth';
  };
  return <aside className="sidebar">
    <div style={{ padding: '27px 23px 24px', borderBottom: '1px solid hsl(var(--sidebar-border))' }}>
      <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 11, color: 'inherit', textDecoration: 'none' }} data-testid="link-logo">
        <span style={{ width: 36, height: 36, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'hsl(var(--sidebar-primary))', color: 'hsl(var(--sidebar-primary-foreground))' }}><Stethoscope size={20} /></span>
        <span><strong style={{ display: 'block', fontSize: '1.15rem', letterSpacing: '-.03em' }}>StepUp</strong><small style={{ opacity: .62, fontSize: '.73rem' }}>מרחב ארגוני</small></span>
      </Link>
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
        {navItems.map(({ href, label, icon: Icon }) => <Link href={href} key={href} className={`nav-link ${location === href || (href !== '/' && location.startsWith(href)) ? 'active' : ''}`} data-testid={`link-nav-${label}`}>
          <Icon size={18} /><span>{label}</span>{href === '/children' && <span className="nav-count">{store.children.length}</span>}
        </Link>)}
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
  return <><div className="mobile-top"><div style={{ display:'flex', alignItems:'center', gap:9 }}><span style={{ width:32, height:32, display:'grid', placeItems:'center', borderRadius:10, background:'hsl(var(--sidebar-primary))', color:'hsl(var(--sidebar-primary-foreground))' }}><Stethoscope size={18} /></span><strong>StepUp</strong></div><select value={activeOrganizationId} onChange={(event) => onOrganizationChange(event.target.value)} style={{ color:'inherit', background:'transparent', border:0, fontWeight:700 }} data-testid="select-organization-mobile">{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></div><nav className="mobile-nav">{navItems.map(({ href, label }) => <Link key={href} href={href} className={location === href ? 'active' : ''} data-testid={`link-mobile-nav-${label}`}>{label}</Link>)}</nav></>;
}

function Shell({ store, setStore, children }: { store: Store; setStore: React.Dispatch<React.SetStateAction<Store>>; children: ReactNode }) {
  const changeOrganization = (organizationId: string) => {
    setSchoolClinicOrganizationId(organizationId);
    window.dispatchEvent(new CustomEvent('stepup-organization-change', { detail: organizationId }));
  };
  return <div className="app-shell" dir="rtl"><Sidebar store={store} activeOrganizationId={store.activeOrganizationId} onOrganizationChange={changeOrganization} /><div className="main-area"><MobileHeader organizations={store.organizations} activeOrganizationId={store.activeOrganizationId} onOrganizationChange={changeOrganization} /><div className="content-wrap">{children}</div></div></div>;
}

function StatCard({ label, value, note, icon: Icon, accent }: { label: string; value: string | number; note: string; icon: LucideIcon; accent?: string }) {
  return <div className="card stat-card animate-in" style={{ borderTop: `3px solid ${accent ?? 'hsl(var(--primary))'}` }} data-testid={`stat-${label}`}><Icon size={20} style={{ color:accent ?? 'hsl(var(--primary))', marginBottom:10 }} /><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>;
}

function Overview({ store, setStore, openAddChild }: { store: Store; setStore: React.Dispatch<React.SetStateAction<Store>>; openAddChild: () => void }) {
  const canCreateOrganizationChild = store.currentUserRole === "manager";
  const active = store.children.filter((child) => child.status === 'פעיל').length;
  const sessions = store.sessions.length;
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
    <div className="stats-grid" style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:14, marginBottom:26 }}>
      <StatCard label="ילדים פעילים" value={active} note={`מתוך ${store.children.length} ילדים בארגון`} icon={Users} />
      <StatCard label="חברי צוות" value={store.team.length} note={`${activeTeam} פעילים כרגע`} icon={BriefcaseMedical} accent="hsl(var(--accent))" />
      <StatCard label="בקשות הצטרפות" value={pendingRequests.length} note={pendingRequests.length ? "ממתינות לאישור" : "אין בקשות ממתינות"} icon={UserRoundCheck} accent="hsl(42 73% 56%)" />
      <StatCard label="שיבוצי ילדים" value={activeAssignments} note={`התקדמות ממוצעת ${averageProgress}%`} icon={ClipboardList} accent="hsl(205 51% 55%)" />
    </div>
    <div style={{ display:'grid', gridTemplateColumns:'minmax(0, 1.45fr) minmax(280px, .8fr)', gap:18 }}>
      <section className="card animate-in delay-1" style={{ padding:22 }}>
        <div className="section-head"><div><h2 className="section-title">בקשות הצטרפות</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>בקשות אמיתיות שממתינות לאישור שלך</p></div><Link href="/team" className="section-link" data-testid="link-review-join-requests-overview">לכל הבקשות <ArrowLeft size={14} style={{ verticalAlign:'middle' }} /></Link></div>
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
      <div className="section-head"><div><h2 className="section-title">מבט מהיר על התקדמות</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>ממוצע התקדמות לפי ילד/ה</p></div><Link href="/reports" className="section-link" data-testid="link-view-reports">לכל הדוחות <ArrowLeft size={14} style={{ verticalAlign:'middle' }} /></Link></div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:12 }}>{store.children.map((child) => <Link href={`/children/${child.id}`} key={child.id} style={{ textDecoration:'none', color:'inherit', padding:'11px 10px', borderRadius:12 }} className="hover-elevate" data-testid={`card-progress-${child.id}`}><div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:11 }}><div className="avatar" style={{ width:31, height:31, fontSize:'.73rem' }}>{initials(child.name)}</div><strong style={{ fontSize:'.84rem' }}>{child.name}</strong></div><div className="progress-track"><div className="progress-fill" style={{ width:`${child.progress}%` }} /></div><div style={{ display:'flex', justifyContent:'space-between', marginTop:6, fontSize:'.75rem', color:'hsl(var(--muted-foreground))' }}><span>{child.goals} מטרות</span><strong style={{ color:'hsl(var(--primary))' }}>{child.progress}%</strong></div></Link>)}</div>
    </section>
  </main>;
}

function ChildForm({ team, initial, onSave, onClose }: { team: TeamMember[]; initial?: Child; onSave: (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => void; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [age, setAge] = useState(String(initial?.age ?? 8));
  const [className, setClassName] = useState(initial?.className ?? '');
  const [status, setStatus] = useState<ChildStatus>(initial?.status ?? 'פעיל');
  const initialAssignments = initial ? activeChildAssignments(initial) : [];
  const [selectedIds, setSelectedIds] = useState<string[]>(initialAssignments.map((assignment) => assignment.therapistId));
  const [primaryId, setPrimaryId] = useState(initialAssignments.find((assignment) => assignment.role === 'מובילה')?.therapistId ?? initialAssignments[0]?.therapistId ?? '');
  const toggleTherapist = (id: string) => setSelectedIds((current) => {
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    if (id === primaryId && !next.includes(id)) setPrimaryId(next[0] ?? '');
    if (!primaryId && next.length) setPrimaryId(next[0]);
    return next;
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !className.trim()) return;
    const assignments = selectedIds.map((therapistId) => {
      const old = initialAssignments.find((assignment) => assignment.therapistId === therapistId);
      return { id:old?.id ?? `as-${Date.now()}-${therapistId}`, therapistId, role:(therapistId === primaryId ? 'מובילה' : 'מטפלת נוספת') as AssignmentRole, status:'פעילה' as const, startDate:old?.startDate ?? 'היום', endDate:old?.endDate };
    });
    onSave({ name:name.trim(), age:Number(age), className:className.trim(), status, assignments });
  };
  return <form onSubmit={submit}><div className="form-grid">
    <div><label className="field-label" htmlFor="child-name">שם מלא</label><input id="child-name" className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="למשל: דניאל ישראלי" required data-testid="input-child-name" /></div>
    <div><label className="field-label" htmlFor="child-age">גיל</label><input id="child-age" className="input" type="number" min="3" max="18" value={age} onChange={(event) => setAge(event.target.value)} data-testid="input-child-age" /></div>
    <div><label className="field-label" htmlFor="child-class">כיתה / קבוצה</label><input id="child-class" className="input" value={className} onChange={(event) => setClassName(event.target.value)} placeholder="למשל: ג׳2" required data-testid="input-child-class" /></div>
    <div><label className="field-label" htmlFor="child-status">סטטוס</label><select id="child-status" className="select" value={status} onChange={(event) => setStatus(event.target.value as ChildStatus)} data-testid="select-child-status"><option>פעיל</option><option>בתהליך קליטה</option><option>ממתין לשיבוץ</option></select></div>
    <div style={{ gridColumn:'1 / -1' }}><span className="field-label">צוות מטפל</span><div className="assignment-picker">{team.filter((member) => member.status === 'פעיל').map((member) => <label className="assignment-option" key={member.id}><input type="checkbox" checked={selectedIds.includes(member.id)} onChange={() => toggleTherapist(member.id)} data-testid={`checkbox-child-therapist-${member.id}`} /><span><strong>{member.name}</strong><small>{member.focus}</small></span></label>)}</div></div>
    {selectedIds.length > 0 && <div style={{ gridColumn:'1 / -1' }}><label className="field-label" htmlFor="child-primary-therapist">מטפלת מובילה</label><select id="child-primary-therapist" className="select" value={primaryId} onChange={(event) => setPrimaryId(event.target.value)} data-testid="select-child-primary-therapist">{selectedIds.map((id) => { const member = team.find((item) => item.id === id); return member ? <option value={member.id} key={member.id}>{member.name} · {member.focus}</option> : null; })}</select><small className="field-hint">אפשר לשייך כמה מטפלות, אבל רק אחת מוגדרת כמובילה.</small></div>}
  </div><div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-save-child"><Check size={17} />{initial ? 'שמירת שינויים' : 'הוספת ילד/ה'}</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-child">ביטול</button></div></form>;
}

function GoalForm({ team, onSave, onClose }: { team: TeamMember[]; onSave: (goal: Omit<Goal, 'id' | 'childId'>) => void; onClose: () => void }) {
  const [title, setTitle] = useState(''); const [category, setCategory] = useState('מוטוריקה עדינה'); const [progress, setProgress] = useState('0'); const [ownerTherapistId, setOwnerTherapistId] = useState(team[0]?.id ?? ''); const [shared, setShared] = useState(false);
  const submit = (event: FormEvent) => { event.preventDefault(); if (!title.trim() || !ownerTherapistId) return; onSave({ title:title.trim(), category, progress:Number(progress), ownerTherapistId, shared }); };
  return <form onSubmit={submit}><div className="form-grid"><div style={{ gridColumn:'1 / -1' }}><label className="field-label" htmlFor="goal-title">שם המטרה</label><input id="goal-title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="למשל: השתתפות במעגל בוקר" required data-testid="input-goal-title" /></div><div><label className="field-label" htmlFor="goal-category">תחום</label><select id="goal-category" className="select" value={category} onChange={(event) => setCategory(event.target.value)} data-testid="select-goal-category"><option>מוטוריקה עדינה</option><option>שפה</option><option>ויסות</option><option>תקשורת חברתית</option><option>עצמאות</option></select></div><div><label className="field-label" htmlFor="goal-progress">התקדמות התחלתית</label><input id="goal-progress" className="input" type="number" min="0" max="100" value={progress} onChange={(event) => setProgress(event.target.value)} data-testid="input-goal-progress" /></div><div style={{ gridColumn:'1 / -1' }}><label className="field-label" htmlFor="goal-owner">אחראי/ת על המטרה</label><select id="goal-owner" className="select" value={ownerTherapistId} onChange={(event) => setOwnerTherapistId(event.target.value)} data-testid="select-goal-owner">{team.filter((member) => member.status === 'פעיל').map((member) => <option value={member.id} key={member.id}>{member.name} · {member.focus}</option>)}</select></div><label className="checkbox-row" style={{ gridColumn:'1 / -1' }}><input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} data-testid="checkbox-goal-shared" /><span><strong>מטרה משותפת לצוות</strong><small>כל המטפלות המשויכות יוכלו לראות ולעדכן אותה.</small></span></label></div><div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-save-goal"><Check size={16} />שמירת מטרה</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-goal">ביטול</button></div></form>;
}

function SessionForm({ currentUserId, onSave, onClose }: { currentUserId: string; onSave: (session: Omit<Session, 'id' | 'childId'>) => void; onClose: () => void }) {
  const [type, setType] = useState('ריפוי בעיסוק'); const [note, setNote] = useState(''); const [date, setDate] = useState('היום');
  const submit = (event: FormEvent) => { event.preventDefault(); if (!note.trim() || !currentUserId) return; onSave({ type, therapistId:currentUserId, note:note.trim(), date }); };
  return <form onSubmit={submit}><div className="form-grid"><div><label className="field-label" htmlFor="session-type">סוג מפגש</label><select id="session-type" className="select" value={type} onChange={(event) => setType(event.target.value)} data-testid="select-session-type"><option>ריפוי בעיסוק</option><option>קלינאות תקשורת</option><option>פיזיותרפיה</option><option>פגישה עם הורה</option></select></div><div><label className="field-label" htmlFor="session-date">מתי התקיים</label><input id="session-date" className="input" value={date} onChange={(event) => setDate(event.target.value)} placeholder="היום, 10:30" required data-testid="input-session-date" /></div><div style={{ gridColumn:'1 / -1' }}><span className="field-label">מטפל/ת מתעד/ת</span><div className="input" style={{ background:'hsl(var(--muted))' }}>המשתמש/ת המחובר/ת</div><small className="field-hint">השרת מקשר את המפגש אוטומטית למטפל/ת שיצר/ה אותו.</small></div><div style={{ gridColumn:'1 / -1' }}><label className="field-label" htmlFor="session-note">סיכום קצר</label><textarea id="session-note" className="input" rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="מה תרגלתם ומה חשוב שהצוות יידע?" required data-testid="textarea-session-note" /></div></div><div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-save-session"><Check size={16} />שמירת מפגש</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-session">ביטול</button></div></form>;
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
function ChildrenPage({ store, setStore, openAddChild, saveChild }: { store: Store; setStore: React.Dispatch<React.SetStateAction<Store>>; openAddChild: () => void; saveChild: (id: string, value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => Promise<void> }) {
  const canCreateOrganizationChild = store.currentUserRole === "manager";
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'הכול' | ChildStatus>('הכול');
  const [editing, setEditing] = useState<Child | undefined>();
  const filtered = useMemo(() => store.children.filter((child) => (filter === 'הכול' || child.status === filter) && `${child.name} ${child.className}`.includes(query)), [store.children, query, filter]);
  const saveEdit = async (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => { if (!editing) return; await saveChild(editing.id, value); setEditing(undefined); };
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">הארגון שלך · 5 רשומות</div><h1 className="page-title">ילדים</h1><p className="page-subtitle">כל הילדים, השיבוצים והסטטוסים במקום אחד.</p></div>{canCreateOrganizationChild ? <button type="button" className="btn btn-primary" onClick={openAddChild} data-testid="button-add-child"><Plus size={18} />הוספת ילד/ה</button> : <span className="page-subtitle">הוספה מתבצעת רק על ידי מנהל/ת הארגון.</span>}</div>
    <div className="card animate-in delay-1" style={{ padding:15, marginBottom:18, display:'flex', gap:11, flexWrap:'wrap', alignItems:'center' }}><div style={{ position:'relative', flex:'1 1 280px' }}><Search size={17} style={{ position:'absolute', right:12, top:12, color:'hsl(var(--muted-foreground))' }} /><input type="search" className="input" style={{ paddingRight:39 }} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="חיפוש לפי שם או כיתה..." aria-label="חיפוש ילדים" data-testid="input-search-children" /></div><div style={{ display:'flex', gap:6, alignItems:'center' }}><Filter size={16} style={{ color:'hsl(var(--muted-foreground))' }} />{(['הכול','פעיל','בתהליך קליטה','ממתין לשיבוץ'] as const).map((item) => <button type="button" key={item} onClick={() => setFilter(item)} className={`btn btn-sm ${filter === item ? 'btn-primary':'btn-ghost'}`} data-testid={`button-filter-${item}`}>{item}</button>)}</div></div>
    <section className="card animate-in delay-2"><div className="table-wrap"><table className="data-table"><thead><tr><th>ילד/ה</th><th>סטטוס</th><th>צוות מטפל</th><th>כיתה / קבוצה</th><th>מטרות</th><th>עודכן לאחרונה</th><th aria-label="פעולות" /></tr></thead><tbody>{filtered.map((child) => <tr key={child.id} data-testid={`row-child-${child.id}`}><td><Link href={`/children/${child.id}`} style={{ display:'flex', alignItems:'center', gap:10, color:'inherit', textDecoration:'none' }} data-testid={`link-child-${child.id}`}><div className="avatar">{initials(child.name)}</div><div><strong>{child.name}</strong><small style={{ display:'block', color:'hsl(var(--muted-foreground))' }}>{child.age} שנים</small></div></Link></td><td><span className={`chip ${statusClass(child.status)}`}>{child.status}</span></td><td>{assignedMembers(store.team, child).length ? <div className="team-stack">{assignedMembers(store.team, child).map(({ assignment, member }) => <span className="team-stack-item" key={assignment.id} title={`${member.name} · ${assignment.role}`}><span className="avatar" style={{ width:27, height:27, fontSize:'.7rem' }}>{initials(member.name)}</span>{assignment.role === 'מובילה' && <small>מובילה</small>}</span>)}</div> : <span style={{ color:'hsl(var(--muted-foreground))' }}>טרם שובץ</span>}</td><td>{child.className}</td><td><span style={{ fontWeight:700 }}>{child.goals}</span>{child.progress > 0 && <small style={{ color:'hsl(var(--primary))', marginRight:6 }}>{child.progress}%</small>}</td><td style={{ color:'hsl(var(--muted-foreground))' }}>{child.updated}</td><td><IconButton label="עריכת ילד/ה" onClick={() => setEditing(child)} testId={`button-edit-child-${child.id}`}><Pencil size={16} /></IconButton></td></tr>)}</tbody></table>{filtered.length === 0 && <div style={{ padding:'60px 20px', textAlign:'center' }}><Users size={30} style={{ color:'hsl(var(--muted-foreground))', marginBottom:10 }} /><h3 style={{ margin:'0 0 5px' }}>לא מצאנו ילדים תואמים</h3><p className="page-subtitle">נסי לשנות את החיפוש או להסיר את הסינון.</p></div>}</div></section>
    {editing && <Modal title="עריכת פרטי ילד/ה" subtitle={editing.name} onClose={() => setEditing(undefined)}><ChildForm team={store.team} initial={editing} onSave={saveEdit} onClose={() => setEditing(undefined)} /></Modal>}
  </main>;
}

function ChildDetail({ store, setStore, saveChild, addGoal, addSession, addNote }: { store: Store; setStore: React.Dispatch<React.SetStateAction<Store>>; saveChild: (id: string, value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => Promise<void>; addGoal: (childId: string, value: Omit<Goal, 'id' | 'childId'>) => Promise<void>; addSession: (childId: string, value: Omit<Session, 'id' | 'childId'>) => Promise<void>; addNote: (childId: string, value: { body: string }) => Promise<void> }) {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const child = store.children.find((item) => item.id === id);
  const [editOpen, setEditOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  if (!child) return <div className="card" style={{ padding:40, textAlign:'center' }}><h2>הרשומה לא נמצאה</h2><Link href="/children" className="btn btn-primary" data-testid="link-back-children">חזרה לילדים</Link></div>;
  const childSessions = store.sessions.filter((session) => session.childId === child.id);
  const childGoals = store.goals.filter((goal) => goal.childId === child.id);
  const childNotes = store.notes.filter((note) => note.childId === child.id);
  const childTeam = assignedMembers(store.team, child);
  const assignmentHistory = childAssignments(child).filter((assignment) => assignment.status !== 'פעילה');
  const save = async (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => { await saveChild(child.id, value); setEditOpen(false); };
  const saveGoal = async (value: Omit<Goal, 'id' | 'childId'>) => { await addGoal(child.id, value); setGoalOpen(false); };
  const saveSession = async (value: Omit<Session, 'id' | 'childId'>) => { await addSession(child.id, value); setSessionOpen(false); };
  const saveNote = async (value: { body: string }) => { await addNote(child.id, value); setNoteOpen(false); };
  const remove = () => { if (window.confirm(`להסיר את ${child.name} מהארגון?`)) { setStore((current) => ({ ...current, children:current.children.filter((item) => item.id !== child.id) })); setLocation('/children'); } };
  return <main>
    <div style={{ marginBottom:22 }}><Link href="/children" className="section-link" style={{ display:'inline-flex', alignItems:'center', gap:5 }} data-testid="link-back-to-children"><ChevronRightIcon />חזרה לרשימת הילדים</Link></div>
    <div className="page-header animate-in"><div style={{ display:'flex', gap:14, alignItems:'center' }}><div className="avatar avatar-lg">{initials(child.name)}</div><div><div className="eyebrow">רשומת ילד/ה · עדכון {child.updated}</div><h1 className="page-title" style={{ marginTop:4 }}>{child.name}</h1><p className="page-subtitle">{child.age} שנים · כיתה {child.className} <span style={{ margin:'0 8px', opacity:.4 }}>•</span><span className={`chip ${statusClass(child.status)}`}>{child.status}</span></p></div></div><div style={{ display:'flex', gap:7 }}><button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)} data-testid="button-edit-child-detail"><Pencil size={16} />עריכת רשומה</button><IconButton label="הסרת ילד/ה" onClick={remove} testId="button-delete-child"><Trash2 size={16} /></IconButton></div></div>
    <div style={{ display:'grid', gridTemplateColumns:'minmax(0, 1.5fr) minmax(260px, .75fr)', gap:18 }}>
      <div style={{ display:'grid', gap:18 }}>
        <section className="card animate-in delay-1" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">מטרות טיפול</h2><p className="page-subtitle" style={{ fontSize:'.82rem', marginTop:3 }}>{childGoals.length} מטרות פעילות</p></div><button type="button" className="btn btn-secondary btn-sm" onClick={() => setGoalOpen(true)} disabled={!childTeam.length} data-testid="button-add-goal"><Plus size={15} />מטרה חדשה</button></div>{childGoals.length ? <div style={{ display:'grid', gap:17 }}>{childGoals.map((goal) => <div key={goal.id} data-testid={`goal-${goal.id}`}><div style={{ display:'flex', justifyContent:'space-between', gap:10, marginBottom:7 }}><div><strong>{goal.title}</strong><span className="chip chip-slate" style={{ marginRight:8 }}>{goal.category}</span>{goal.shared && <span className="chip chip-teal" style={{ marginRight:6 }}>משותפת</span>}<small style={{ display:'block', color:'hsl(var(--muted-foreground))', marginTop:5 }}>{goal.ownerTherapistId ? `אחראי/ת: ${therapistName(store.team, goal.ownerTherapistId)}` : 'באחריות הצוות'}</small></div><strong style={{ color:'hsl(var(--primary))' }}>{goal.progress}%</strong></div><div className="progress-track"><div className="progress-fill" style={{ width:`${goal.progress}%` }} /></div></div>)}</div> : <EmptyState title="עדיין אין מטרות" text="הוסיפו את המטרה הראשונה לתוכנית הטיפול." action="הוספת מטרה" onAction={() => setGoalOpen(true)} />}</section>
        <section className="card animate-in delay-2" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">מפגשים אחרונים</h2><p className="page-subtitle" style={{ fontSize:'.82rem', marginTop:3 }}>תיעוד אחרון של הצוות</p></div><button type="button" className="btn btn-primary btn-sm" onClick={() => setSessionOpen(true)} data-testid="button-add-session"><Plus size={15} />תיעוד מפגש</button></div>{childSessions.length ? <div style={{ display:'grid', gap:0 }}>{childSessions.map((session) => <div key={session.id} style={{ display:'flex', gap:12, padding:'14px 0', borderBottom:'1px solid hsl(var(--border))' }} data-testid={`session-${session.id}`}><div style={{ width:36, height:36, borderRadius:11, display:'grid', placeItems:'center', background:'hsl(var(--primary)/.1)', color:'hsl(var(--primary))' }}><Activity size={18} /></div><div style={{ flex:1 }}><div style={{ display:'flex', justifyContent:'space-between', gap:10 }}><strong>{session.type}</strong><small style={{ color:'hsl(var(--muted-foreground))' }}>{session.date}</small></div><p style={{ margin:'4px 0 0', color:'hsl(var(--muted-foreground))', fontSize:'.86rem' }}>{session.note}</p><small style={{ color:'hsl(var(--primary))' }}>{therapistName(store.team, session.therapistId)}</small></div></div>)}</div> : <EmptyState title="אין עדיין מפגשים" text="תיעוד המפגש הראשון יופיע כאן." action="תיעוד מפגש" onAction={() => setSessionOpen(true)} />}</section>
        <section className="card animate-in delay-3" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">הערות לצוות</h2><p className="page-subtitle" style={{ fontSize:'.82rem', marginTop:3 }}>{childNotes.length} הערות ברשומה</p></div><button type="button" className="btn btn-secondary btn-sm" onClick={() => setNoteOpen(true)} data-testid="button-add-note"><Plus size={15} />הערה חדשה</button></div>{childNotes.length ? <div style={{ display:'grid', gap:12 }}>{childNotes.map((note) => <div key={note.id} style={{ padding:'12px 0', borderBottom:'1px solid hsl(var(--border))' }} data-testid={`note-${note.id}`}><p style={{ margin:'0 0 5px', lineHeight:1.65 }}>{note.body}</p><small style={{ color:'hsl(var(--muted-foreground))' }}>נשמרה ב־{new Date(note.createdAt).toLocaleString('he-IL')}</small></div>)}</div> : <p className="page-subtitle" style={{ lineHeight:1.7, marginTop:12 }}>אין עדיין הערות. אפשר להוסיף הקשר שחשוב לכל הצוות.</p>}</section>
      </div>
      <aside style={{ display:'grid', gap:18, alignContent:'start' }}>
        <section className="card animate-in delay-1" style={{ padding:21 }}><div className="section-head"><div><h2 className="section-title">צוות מטפל</h2><p className="page-subtitle" style={{ fontSize:'.8rem', marginTop:3 }}>{childTeam.length} אנשי צוות משויכים</p></div><IconButton label="עריכת שיבוץ" onClick={() => setEditOpen(true)} testId="button-edit-assignment"><Pencil size={15} /></IconButton></div>{childTeam.length ? <div className="child-team-list">{childTeam.map(({ assignment, member }) => <div className="child-team-row" key={assignment.id}><div className="avatar">{member.initials}</div><div style={{ flex:1 }}><strong>{member.name}</strong><small>{member.focus} · התחלה: {assignment.startDate}</small></div><span className={`chip ${assignment.role === 'מובילה' ? 'chip-teal' : 'chip-slate'}`}>{assignment.role}</span></div>)}</div> : <p className="page-subtitle" style={{ lineHeight:1.6, marginTop:12 }}>עדיין לא שובץ צוות מטפל.</p>}<div style={{ marginTop:17, paddingTop:15, borderTop:'1px solid hsl(var(--border))', display:'flex', justifyContent:'space-between', fontSize:'.84rem' }}><span style={{ color:'hsl(var(--muted-foreground))' }}>קבוצה</span><strong>{child.className}</strong></div></section>
        {assignmentHistory.length > 0 && <section className="card animate-in delay-2" style={{ padding:21 }}><h2 className="section-title">היסטוריית שיבוצים</h2>{assignmentHistory.map((assignment) => <div key={assignment.id} style={{ display:'flex', justifyContent:'space-between', gap:8, marginTop:11, fontSize:'.78rem', color:'hsl(var(--muted-foreground))' }}><span>{therapistName(store.team, assignment.therapistId)} · {assignment.role}</span><span>{assignment.startDate} — {assignment.endDate ?? 'ללא סיום'}</span></div>)}</section>}
        <section className="card animate-in delay-2" style={{ padding:21, background:'hsl(var(--sidebar))', color:'hsl(var(--sidebar-foreground))', border:0 }}><div style={{ display:'flex', alignItems:'center', gap:9, marginBottom:16 }}><Target size={19} style={{ color:'hsl(var(--sidebar-primary))' }} /><strong>תמונת התקדמות</strong></div><div style={{ fontFamily:'Heebo', fontSize:'2.2rem', fontWeight:800 }}>{child.progress}%</div><p style={{ margin:'0 0 14px', opacity:.65, fontSize:'.83rem' }}>התקדמות ממוצעת במטרות</p><div className="progress-track" style={{ background:'hsl(var(--sidebar-accent))' }}><div className="progress-fill" style={{ width:`${child.progress}%`, background:'hsl(var(--sidebar-primary))' }} /></div></section>
      </aside>
    </div>
    {editOpen && <Modal title="עריכת רשומה ושיבוץ" subtitle={`עדכון הפרטים של ${child.name}`} onClose={() => setEditOpen(false)}><ChildForm team={store.team} initial={child} onSave={save} onClose={() => setEditOpen(false)} /></Modal>}
     {goalOpen && <Modal title="מטרה חדשה" subtitle={`הוספת יעד לתוכנית של ${child.name}`} onClose={() => setGoalOpen(false)}><GoalForm team={childTeam.map(({ member }) => member)} onSave={saveGoal} onClose={() => setGoalOpen(false)} /></Modal>}
     {sessionOpen && <Modal title="תיעוד מפגש" subtitle={`שמירת סיכום חדש עבור ${child.name}`} onClose={() => setSessionOpen(false)}><SessionForm currentUserId={store.currentUserId} onSave={saveSession} onClose={() => setSessionOpen(false)} /></Modal>}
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

function OrganizationPage({ store }: { store: Store }) {
  const pending = store.joinRequests.filter((request) => request.status === 'ממתין לאישור');
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">חיבור הצוות</div><h1 className="page-title">ארגון</h1><p className="page-subtitle">הצוות נרשם בעצמו באמצעות קוד או קישור, ואתם מאשרים את ההצטרפות.</p></div><Link href="/team" className="btn btn-secondary" data-testid="link-organization-team"><Users size={17} />לניהול הצוות</Link></div>
    <OrganizationJoinForm />
    <ConnectionDetails organization={store.organization} />
    <div className="organization-help-grid">
      <section className="card" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">איך זה עובד?</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>תהליך הצטרפות מאובטח וברור</p></div><KeyRound size={21} style={{ color:'hsl(var(--primary))' }} /></div><ol className="steps-list"><li><span>1</span><div><strong>משתפים</strong><small>מעבירים את הקישור או הקוד לצוות.</small></div></li><li><span>2</span><div><strong>נרשמים</strong><small>המטפל/ת ממלא/ת את הפרטים ומבקש/ת להצטרף.</small></div></li><li><span>3</span><div><strong>מאשרים</strong><small>מנהל/ת הארגון מאשר/ת את הבקשה במסך הצוות.</small></div></li></ol></section>
      <section className="card" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">ממתינים לאישור</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>בקשות הצטרפות של הצוות</p></div><span className="chip chip-coral">{pending.length} חדשות</span></div>{pending.length ? <div style={{ display:'grid', gap:10 }}>{pending.slice(0,3).map((request) => <div key={request.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 0', borderBottom:'1px solid hsl(var(--border))' }}><div className="avatar">{initials(request.name)}</div><div><strong>{request.name}</strong><small style={{ display:'block', color:'hsl(var(--muted-foreground))' }}>{request.profession} · {request.createdAt}</small></div></div>)}<Link href="/team" className="section-link" style={{ display:'inline-block', marginTop:12 }} data-testid="link-review-join-requests">לבדיקת הבקשות <ArrowLeft size={14} style={{ verticalAlign:'middle' }} /></Link></div> : <p className="page-subtitle" style={{ lineHeight:1.7 }}>אין כרגע בקשות חדשות. שתפו את הקישור כדי לצרף את הצוות.</p>}</section>
    </div>
  </main>;
}

function JoinPage({ store, setStore }: { store: Store; setStore: React.Dispatch<React.SetStateAction<Store>> }) {
  const { code = '' } = useParams<{ code: string }>();
  const organization = store.organizations.find((item) => item.connectionCode.toLowerCase() === decodeURIComponent(code).toLowerCase()) ?? (store.organization.connectionCode.toLowerCase() === decodeURIComponent(code).toLowerCase() ? store.organization : undefined);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [profession, setProfession] = useState('');
  const [role, setRole] = useState<Role>('מטפל/ת');
  const [submitted, setSubmitted] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!organization || !name.trim() || !email.trim() || !profession.trim()) return;
    setStore((current) => ({ ...current, joinRequests:[{ id:`jr-${Date.now()}`, orgId:organization.id, name:name.trim(), email:email.trim(), profession:profession.trim(), requestedRole:role, status:'ממתין לאישור', createdAt:'זה עתה' }, ...current.joinRequests] }));
    setSubmitted(true);
  };
  return <main className="join-page"><div className="join-intro"><div className="eyebrow">הצטרפות לצוות</div><h1 className="page-title">{organization ? `הצטרפות ל${organization.name}` : 'קישור הצטרפות לא תקין'}</h1><p className="page-subtitle">{organization ? 'יוצרים חשבון באופן עצמאי. לאחר האישור תוכלו להתחיל לעבוד בארגון.' : 'בדקו שהקישור או הקוד שקיבלתם נכונים.'}</p></div>{organization && !submitted && <form className="card join-form" onSubmit={submit}><h2 className="section-title">פרטים אישיים</h2><div className="form-grid" style={{ marginTop:17 }}><div><label className="field-label" htmlFor="join-name">שם מלא</label><input id="join-name" className="input" value={name} onChange={(event) => setName(event.target.value)} required data-testid="input-join-name" /></div><div><label className="field-label" htmlFor="join-email">אימייל</label><input id="join-email" className="input" type="email" dir="ltr" value={email} onChange={(event) => setEmail(event.target.value)} required data-testid="input-join-email" /></div><div><label className="field-label" htmlFor="join-profession">מקצוע / תחום</label><input id="join-profession" className="input" value={profession} onChange={(event) => setProfession(event.target.value)} placeholder="למשל: ריפוי בעיסוק" required data-testid="input-join-profession" /></div><div><label className="field-label" htmlFor="join-role">תפקיד בארגון</label><select id="join-role" className="select" value={role} onChange={(event) => setRole(event.target.value as Role)} data-testid="select-join-role"><option value="מטפל/ת">מטפל/ת</option><option value="רכז/ת">רכז/ת</option><option value="מורה">מורה</option></select></div></div><button type="submit" className="btn btn-primary" style={{ marginTop:22 }} data-testid="button-submit-join-request"><UserRoundCheck size={17} />שליחת בקשת הצטרפות</button></form>}{submitted && <section className="card join-success"><CheckCircle2 size={36} /><h2>הבקשה נשלחה</h2><p>מנהל/ת הארגון יקבל/תקבל את הבקשה ויאשר/תאשר אותה. לאחר האישור תוכלו להתחבר עם האימייל שלכם.</p><Link href="/organization" className="btn btn-secondary" data-testid="link-join-success-home">חזרה למסך החיבור</Link></section>}</main>;
}

function TeamPage({ store, setStore, approveJoinRequest, rejectJoinRequest }: { store: Store; setStore: React.Dispatch<React.SetStateAction<Store>>; approveJoinRequest: (requestId: string) => Promise<void>; rejectJoinRequest: (requestId: string) => Promise<void> }) {
  const [role, setRole] = useState('הכול');
  const members = role === 'הכול' ? store.team : store.team.filter((member) => member.role === role);
  const remove = (member: TeamMember) => { if (window.confirm(`להסיר את ${member.name} מהצוות?`)) setStore((current) => ({ ...current, team:current.team.filter((item) => item.id !== member.id) })); };
  const pendingRequests = store.joinRequests.filter((request) => request.status === 'ממתין לאישור' && (!request.orgId || request.orgId === store.organization.id));
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">אנשים והרשאות</div><h1 className="page-title">הצוות שלך</h1><p className="page-subtitle">מי עושה מה, ומי צריך להיות בלופ.</p></div><Link href="/organization" className="btn btn-primary" data-testid="button-share-join-link"><Share2 size={18} />שיתוף קישור הצטרפות</Link></div>
    {pendingRequests.length > 0 && <section className="card pending-requests animate-in delay-1"><div className="section-head"><div><h2 className="section-title">בקשות הצטרפות</h2><p className="page-subtitle" style={{ fontSize:'.84rem', marginTop:3 }}>מטפלים שנרשמו בעצמם וממתינים לאישור</p></div><span className="chip chip-coral">{pendingRequests.length} ממתינות</span></div><div className="pending-request-list">{pendingRequests.map((request) => <div className="pending-request" key={request.id} data-testid={`join-request-${request.id}`}><div className="avatar">{initials(request.name)}</div><div style={{ flex:1, minWidth:0 }}><strong>{request.name}</strong><small>{request.email} · {request.profession} · {request.createdAt}</small></div><button type="button" className="btn btn-primary btn-sm" onClick={() => void approveJoinRequest(request.id)} data-testid={`button-approve-${request.id}`}><Check size={15} />אישור</button><button type="button" className="btn btn-danger btn-sm" onClick={() => void rejectJoinRequest(request.id)} data-testid={`button-reject-${request.id}`}><X size={15} />דחייה</button></div>)}</div></section>}
    <div style={{ display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:14, marginBottom:20 }} className="animate-in delay-1"><div className="card" style={{ padding:18, display:'flex', alignItems:'center', gap:13 }}><div className="avatar" style={{ background:'hsl(var(--primary)/.1)' }}><Users size={18} /></div><div><div className="stat-label">חברי צוות</div><strong style={{ fontSize:'1.45rem' }}>{store.team.length}</strong></div></div><div className="card" style={{ padding:18, display:'flex', alignItems:'center', gap:13 }}><div className="avatar" style={{ background:'hsl(var(--accent)/.18)', color:'hsl(19 59% 43%)' }}><ShieldCheck size={18} /></div><div><div className="stat-label">פעילים עכשיו</div><strong style={{ fontSize:'1.45rem' }}>{store.team.filter((member) => member.status === 'פעיל').length}</strong></div></div><div className="card" style={{ padding:18, display:'flex', alignItems:'center', gap:13 }}><div className="avatar" style={{ background:'hsl(42 73% 73% / .3)', color:'hsl(37 42% 37%)' }}><ClipboardList size={18} /></div><div><div className="stat-label">שיבוצי ילדים</div><strong style={{ fontSize:'1.45rem' }}>{store.children.reduce((total, child) => total + childAssignments(child).length, 0)}</strong></div></div></div>
    <div className="card animate-in delay-2" style={{ padding:16, marginBottom:18, display:'flex', gap:6, overflowX:'auto' }}>{['הכול','מטפל/ת','רכז/ת','מורה','הורה','צפייה בלבד'].map((item) => <button type="button" className={`btn btn-sm ${role === item ? 'btn-primary':'btn-ghost'}`} onClick={() => setRole(item)} key={item} data-testid={`button-filter-role-${item}`}>{item}</button>)}</div>
    <section className="card animate-in delay-3"><div className="table-wrap"><table className="data-table"><thead><tr><th>חבר/ת צוות</th><th>תפקיד</th><th>תחום / כיתה</th><th>ילדים באחריות</th><th>סטטוס</th><th aria-label="פעולות" /></tr></thead><tbody>{members.map((member) => { const count = store.children.filter((child) => childAssignments(child).some((assignment) => assignment.therapistId === member.id && assignment.status === 'פעילה')).length; return <tr key={member.id} data-testid={`row-member-${member.id}`}><td><div style={{ display:'flex', alignItems:'center', gap:10 }}><div className="avatar">{member.initials}</div><div><strong>{member.name}</strong><small style={{ display:'block', color:'hsl(var(--muted-foreground))' }}>{member.email}</small></div></div></td><td><span className="chip chip-slate">{member.role}</span></td><td>{member.focus}</td><td><strong style={{ color:count ? 'hsl(var(--primary))':'hsl(var(--muted-foreground))' }}>{count}</strong> <span style={{ color:'hsl(var(--muted-foreground))' }}>ילדים</span></td><td><span className={`chip ${statusClass(member.status)}`}><span style={{ width:6, height:6, borderRadius:'50%', background:'currentColor' }} />{member.status}</span></td><td><IconButton label="הסרת חבר/ת צוות" onClick={() => remove(member)} testId={`button-remove-member-${member.id}`}><Trash2 size={16} /></IconButton></td></tr>; })}</tbody></table></div></section>
  </main>;
}

function InviteForm({ onSave, onClose }: { onSave: (member: Omit<TeamMember, 'id' | 'initials'>) => void; onClose: () => void }) {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [role, setRole] = useState<Role>('מטפל/ת'); const [focus, setFocus] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); if (!name.trim() || !email.trim()) return; onSave({ name:name.trim(), email:email.trim(), role, focus:focus.trim() || 'כללי', status:'מוזמן' }); };
  return <form onSubmit={submit}><div className="form-grid"><div><label className="field-label" htmlFor="member-name">שם מלא</label><input id="member-name" className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="למשל: נטע אביב" required data-testid="input-member-name" /></div><div><label className="field-label" htmlFor="member-email">כתובת אימייל</label><input id="member-email" className="input" type="email" dir="ltr" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required data-testid="input-member-email" /></div><div><label className="field-label" htmlFor="member-role">תפקיד במערכת</label><select id="member-role" className="select" value={role} onChange={(event) => setRole(event.target.value as Role)} data-testid="select-member-role">{['מנהל/ת ארגון','רכז/ת','מטפל/ת','מורה','הורה','צפייה בלבד'].map((item) => <option key={item}>{item}</option>)}</select></div><div><label className="field-label" htmlFor="member-focus">תחום / כיתה</label><input id="member-focus" className="input" value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="למשל: ריפוי בעיסוק" data-testid="input-member-focus" /></div></div><div className="form-actions"><button type="submit" className="btn btn-primary" data-testid="button-send-invite"><UserPlus size={16} />שליחת הזמנה</button><button type="button" className="btn btn-ghost" onClick={onClose} data-testid="button-cancel-invite">ביטול</button></div></form>;
}

function ReportsPage({ store }: { store: Store }) {
  const [period, setPeriod] = useState('החודש האחרון'); const [classFilter, setClassFilter] = useState('כל הכיתות');
  const avg = store.children.length ? Math.round(store.children.reduce((sum, child) => sum + child.progress, 0) / store.children.length) : 0;
  const classes = Array.from(new Set(store.children.map((child) => child.className)));
  const visible = classFilter === 'כל הכיתות' ? store.children : store.children.filter((child) => child.className === classFilter);
  return <main>
    <div className="page-header animate-in"><div><div className="eyebrow">תמונה ארגונית · מתעדכן בזמן אמת</div><h1 className="page-title">דוחות והתקדמות</h1><p className="page-subtitle">תמונה ברורה כדי לקבל החלטות טובות יותר.</p></div><button type="button" onClick={() => window.print()} className="btn btn-secondary" data-testid="button-print-report"><Printer size={17} />הדפסת סיכום</button></div>
    <div className="card animate-in delay-1" style={{ padding:15, display:'flex', gap:11, alignItems:'center', flexWrap:'wrap', marginBottom:18 }}><span style={{ color:'hsl(var(--muted-foreground))', fontSize:'.85rem', fontWeight:700 }}><Filter size={15} style={{ verticalAlign:'middle', marginLeft:5 }} />מסננים:</span><select className="select" style={{ width:'auto', minWidth:150 }} value={period} onChange={(event) => setPeriod(event.target.value)} data-testid="select-report-period"><option>החודש האחרון</option><option>שלושת החודשים האחרונים</option><option>שנת הלימודים</option></select><select className="select" style={{ width:'auto', minWidth:150 }} value={classFilter} onChange={(event) => setClassFilter(event.target.value)} data-testid="select-report-class"><option>כל הכיתות</option>{classes.map((item) => <option key={item}>{item}</option>)}</select><span style={{ marginRight:'auto', color:'hsl(var(--muted-foreground))', fontSize:'.8rem' }}>{period} · עודכן לפני רגע</span></div>
    <div style={{ display:'grid', gridTemplateColumns:'minmax(0, 1.4fr) minmax(270px, .75fr)', gap:18 }}>
      <section className="card animate-in delay-2" style={{ padding:22 }}><div className="section-head"><div><h2 className="section-title">התקדמות לפי ילד/ה</h2><p className="page-subtitle" style={{ fontSize:'.83rem', marginTop:3 }}>{visible.length} ילדים בתצוגה</p></div><BarChart3 size={20} style={{ color:'hsl(var(--primary))' }} /></div><div style={{ display:'grid', gap:18 }}>{visible.map((child) => <div key={child.id} data-testid={`report-child-${child.id}`}><div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:7 }}><Link href={`/children/${child.id}`} style={{ display:'flex', alignItems:'center', gap:8, color:'inherit', textDecoration:'none', fontWeight:700 }} data-testid={`link-report-child-${child.id}`}><span className="avatar" style={{ width:29, height:29, fontSize:'.7rem' }}>{initials(child.name)}</span>{child.name}</Link><span style={{ fontWeight:800, color:'hsl(var(--primary))' }}>{child.progress}%</span></div><div className="progress-track"><div className="progress-fill" style={{ width:`${child.progress}%` }} /></div><div style={{ display:'flex', justifyContent:'space-between', marginTop:5, color:'hsl(var(--muted-foreground))', fontSize:'.77rem' }}><span>{child.goals} מטרות פעילות</span><span>{child.status}</span></div></div>)}</div></section>
      <aside style={{ display:'grid', gap:18, alignContent:'start' }}><section className="card animate-in delay-2" style={{ padding:22 }}><div className="section-head"><h2 className="section-title">תמונת מצב</h2><TrendingUp size={19} style={{ color:'hsl(var(--accent))' }} /></div><div style={{ fontFamily:'Heebo', fontWeight:800, fontSize:'3.5rem', lineHeight:1, color:'hsl(var(--primary))' }}>{avg}%</div><p className="page-subtitle" style={{ margin:'8px 0 20px' }}>התקדמות ממוצעת בארגון</p><div style={{ display:'flex', justifyContent:'space-between', borderTop:'1px solid hsl(var(--border))', paddingTop:14, fontSize:'.84rem' }}><span style={{ color:'hsl(var(--muted-foreground))' }}>ילדים עם התקדמות</span><strong>{store.children.filter((child) => child.progress >= 50).length} מתוך {store.children.length}</strong></div></section><section className="card animate-in delay-3" style={{ padding:22 }}><h2 className="section-title" style={{ marginBottom:14 }}>חלוקת סטטוסים</h2>{(['פעיל','בתהליך קליטה','ממתין לשיבוץ'] as ChildStatus[]).map((status) => { const count = store.children.filter((child) => child.status === status).length; return <div key={status} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12, fontSize:'.84rem' }}><span className={`chip ${statusClass(status)}`}>{status}</span><strong>{count}</strong></div>; })}</section></aside>
    </div>
    <section className="card animate-in delay-3" style={{ marginTop:18, padding:22 }}><div className="section-head"><div><h2 className="section-title">הערות לדוח</h2><p className="page-subtitle" style={{ fontSize:'.83rem', marginTop:3 }}>סיכום ניהולי שנוצר מתוך נתוני הארגון</p></div><FileText size={20} style={{ color:'hsl(var(--primary))' }} /></div><p style={{ margin:0, lineHeight:1.8, color:'hsl(var(--muted-foreground))' }}>במהלך {period === 'החודש האחרון' ? 'החודש האחרון' : period}, רוב הילדים הפעילים נמצאים בתהליך התקדמות רציף. כדאי לתת עדיפות לשיבוץ עבור אלה מזרחי ולהשלים את אישור התל״א של נועה לוי.</p></section>
  </main>;
}

function EmptyState({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return <div style={{ textAlign:'center', padding:'25px 10px' }}><CircleHelp size={28} style={{ color:'hsl(var(--primary))', marginBottom:8 }} /><h3 style={{ margin:'0 0 5px', fontSize:'1rem' }}>{title}</h3><p className="page-subtitle" style={{ fontSize:'.85rem', marginBottom:14 }}>{text}</p><button type="button" className="btn btn-secondary btn-sm" onClick={onAction} data-testid="button-empty-state-action"><Plus size={14} />{action}</button></div>;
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

function NotFound() { return <div dir="rtl" className="card" style={{ margin:40, padding:50, textAlign:'center' }}><h1>העמוד לא נמצא</h1><p className="page-subtitle">נראה שהקישור הזה כבר לא פעיל.</p><Link href="/" className="btn btn-primary" data-testid="link-not-found-home">חזרה לסקירה</Link></div>; }

function serverStore(value: any): Store {
  const organization = value.organization;
  if (!organization?.id) throw new Error("לא נמצא ארגון פעיל למשתמש");
  const normalizedOrganizations: Organization[] = (Array.isArray(value.organizations) && value.organizations.length
    ? value.organizations
    : [organization]
  ).map((item: any) => ({
    id: item.id,
    name: item.name ?? "הארגון שלך",
    type: item.type === "school" || item.type === "בית ספר" ? "בית ספר" : "ארגון",
    connectionCode: item.connection_code ?? item.join_code ?? "",
    createdAt: item.created_at,
  }));
  const normalizedOrganization = normalizedOrganizations.find((item) => item.id === organization.id) || normalizedOrganizations[0];
  return {
    children: Array.isArray(value.children) ? value.children.map(migrateLegacyChildAssignments) : [],
    team: value.team ?? [],
    sessions: value.sessions ?? [],
    goals: value.goals ?? [],
    notes: value.notes ?? [],
    audit: value.audit ?? [],
    currentUserId: value.currentUserId ?? "",
    currentUserName: value.currentUserName ?? "",
    currentUserRole: value.currentUserRole ?? "member",
    tasks: [],
    activities: [],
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
  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | undefined>();
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [addOpen, setAddOpen] = useState(false);
  const refresh = async (organizationId?: string) => {
    setLoading(true);
    try {
      setStore(serverStore(await getSchoolClinicWorkspace(organizationId)));
      setError(null);
      setErrorStatus(undefined);
      setErrorCode(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "שגיאה בטעינת נתוני הארגון");
      setErrorStatus(err instanceof SchoolClinicApiError ? err.status : undefined);
      setErrorCode(err instanceof SchoolClinicApiError ? err.code : undefined);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void refresh();
    if (!supabase) return;
    const { data: authState } = supabase.auth.onAuthStateChange(() => {
      setStore(null);
      void refresh();
    });
    return () => authState.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const handleOrganizationChange = (event: Event) => {
      const organizationId = (event as CustomEvent<string>).detail;
      void refresh(organizationId);
    };
    window.addEventListener('stepup-organization-change', handleOrganizationChange);
    return () => window.removeEventListener('stepup-organization-change', handleOrganizationChange);
  }, []);

  const mutate = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "השינוי לא נשמר");
      throw err;
    }
  };
  const addChild = async (value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) => {
    await mutate(() => createSchoolClinicChild(value));
    setAddOpen(false);
  };
  const saveChild = (id: string, value: Omit<Child, 'id' | 'updated' | 'goals' | 'progress'>) =>
    mutate(() => updateSchoolClinicChild(id, value));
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

  if (loading && !store) {
    return <div className="join-page" dir="rtl"><section className="card join-success" role="status"><Activity size={28} /><h2>טוענים את מרחב הארגון</h2><p>הנתונים מגיעים מהשרת המאובטח.</p></section></div>;
  }
  if (!store) {
    return <WorkspaceEntryPage error={error} status={errorStatus} code={errorCode} onRetry={() => void refresh()} />;
  }
  const canCreateOrganizationChild = store.currentUserRole === "manager";
  return <Shell store={store} setStore={setStore}><>{error && <div role="alert" style={{ marginBottom:18, padding:'12px 16px', borderRadius:12, background:'hsl(var(--accent)/.14)', color:'hsl(19 59% 35%)', fontWeight:700 }}>{error}</div>}</><Switch>
    <Route path="/"><Overview store={store} setStore={setStore} openAddChild={() => setAddOpen(true)} /></Route>
    <Route path="/children"><ChildrenPage store={store} setStore={setStore} openAddChild={() => setAddOpen(true)} saveChild={saveChild} /></Route>
    <Route path="/children/:id"><ChildDetail store={store} setStore={setStore} saveChild={saveChild} addGoal={addGoal} addSession={addSession} addNote={addNote} /></Route>
     <Route path="/team"><TeamPage store={store} setStore={setStore} approveJoinRequest={approveJoinRequest} rejectJoinRequest={rejectJoinRequest} /></Route>
    <Route path="/organization"><OrganizationPage store={store} /></Route>
    <Route path="/join/:code"><JoinPage store={store} setStore={setStore} /></Route>
    <Route path="/reports"><ReportsPage store={store} /></Route>
    <Route><NotFound /></Route>
  </Switch>{addOpen && canCreateOrganizationChild && <Modal title="הוספת ילד/ה לארגון" subtitle="הפרטים יישמרו במסד הנתונים של הארגון" onClose={() => setAddOpen(false)}><ChildForm team={store.team} onSave={addChild} onClose={() => setAddOpen(false)} /></Modal>}</Shell>;
}

function App() {
  return <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><AppContent /></WouterRouter>;
}

export default App;
