import React, { useEffect, useState, type FormEvent } from "react";
import { Check, Download, FileText, Plus } from "lucide-react";
import {
  createSchoolClinicParentConversation,
  generateSchoolClinicReport,
  getSchoolClinicReportDocx,
  listSchoolClinicParentConversations,
  listSchoolClinicReports,
  saveSchoolClinicObservations,
} from "@/lib/schoolClinicApi";

export type ClinicIep = {
  id: string;
  childId: string;
  schoolYear: string;
  period: string;
  isActive: boolean;
  summary: string;
  goals: string[];
  createdAt: string;
};
export type ClinicObservation = {
  id: string;
  childId: string;
  authorId: string;
  authorName?: string;
  location: string;
  date: string;
  time: string;
  description: string;
  createdAt: string;
};
export type ClinicProfile = {
  id: string;
  childId: string;
  therapistName: string;
  profession: string;
  isComplete: boolean;
  updatedAt: string;
  content?: Record<string, unknown>;
};

type Report = {
  id: string;
  title?: string;
  type?: string;
  therapistName?: string;
  createdAt?: string;
  documentReady?: boolean;
};
type Conversation = {
  id: string;
  conversationDate?: string | null;
  method?: string | null;
  notes?: string | null;
  authorName?: string | null;
  createdAt?: string;
};

function periodLabel(period: string) {
  if (period === "beginning" || period === "תחילת שנה") return "תחילת שנה";
  if (period === "mid" || period === "אמצע שנה") return "אמצע שנה";
  if (period === "end" || period === "סוף שנה") return "סוף שנה";
  return period || "מועד לא צוין";
}

function methodLabel(method?: string | null) {
  if (method === "in_person") return "פגישה";
  if (method === "phone") return "טלפון";
  return "אופן לא צוין";
}

function reportTypeLabel(type?: string) {
  if (type === "progress" || type === "parent_snapshot") return "עדכון להורים";
  return "סיכום טיפול";
}

export function ClinicalRecord({
  childId,
  childName,
  canRecord,
  canAddObservation,
  currentUserId,
  ieps,
  observations,
  profiles,
  onWorkspaceRefresh,
}: {
  childId: string;
  childName: string;
  canRecord: boolean;
  canAddObservation: boolean;
  currentUserId: string;
  ieps: ClinicIep[];
  observations: ClinicObservation[];
  profiles: ClinicProfile[];
  onWorkspaceRefresh: () => Promise<void>;
}) {
  const [reports, setReports] = useState<Report[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [observationError, setObservationError] = useState<string | null>(null);
  const [generating, setGenerating] = useState<"summary" | "parent_snapshot" | null>(null);
  const [savingConversation, setSavingConversation] = useState(false);
  const [savingObservation, setSavingObservation] = useState(false);
  const [conversationDate, setConversationDate] = useState("");
  const [conversationMethod, setConversationMethod] = useState<"" | "in_person" | "phone">("");
  const [conversationNotes, setConversationNotes] = useState("");
  const [observationLocation, setObservationLocation] = useState("");
  const [observationDate, setObservationDate] = useState("");
  const [observationTime, setObservationTime] = useState("");
  const [observationDescription, setObservationDescription] = useState("");

  const loadReports = async () => {
    try {
      const body = await listSchoolClinicReports(childId);
      setReports(Array.isArray(body?.reports) ? body.reports : []);
      setReportsError(null);
    } catch (error) {
      setReportsError(error instanceof Error ? error.message : "לא ניתן לטעון את הדוחות");
    }
  };

  const loadConversations = async () => {
    try {
      const body = await listSchoolClinicParentConversations(childId);
      setConversations(Array.isArray(body?.conversations) ? body.conversations : []);
      setConversationError(null);
    } catch (error) {
      setConversationError(error instanceof Error ? error.message : "לא ניתן לטעון את שיחות ההורים");
    }
  };

  useEffect(() => {
    void loadReports();
    void loadConversations();
  }, [childId]);

  const generate = async (type: "summary" | "parent_snapshot") => {
    if (!canRecord || generating) return;
    setGenerating(type);
    setReportsError(null);
    try {
      const body = await generateSchoolClinicReport(childId, type);
      await loadReports();
      if (body?.deliveryWarning) setReportsError(String(body.deliveryWarning));
    } catch (error) {
      setReportsError(error instanceof Error ? error.message : "לא ניתן ליצור את הדוח");
    } finally {
      setGenerating(null);
    }
  };

  const download = async (reportId: string) => {
    setReportsError(null);
    try {
      const body = await getSchoolClinicReportDocx(childId, reportId);
      if (typeof body?.signedUrl !== "string") throw new Error("המסמך אינו זמין");
      window.open(body.signedUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setReportsError(error instanceof Error ? error.message : "לא ניתן להוריד את הדוח");
    }
  };

  const saveConversation = async (event: FormEvent) => {
    event.preventDefault();
    if (!canRecord || savingConversation) return;
    setSavingConversation(true);
    setConversationError(null);
    try {
      await createSchoolClinicParentConversation(childId, {
        conversationDate: conversationDate || null,
        method: conversationMethod || null,
        notes: conversationNotes.trim() || null,
      });
      setConversationDate("");
      setConversationMethod("");
      setConversationNotes("");
      await loadConversations();
    } catch (error) {
      setConversationError(error instanceof Error ? error.message : "לא ניתן לשמור את שיחת ההורים");
    } finally {
      setSavingConversation(false);
    }
  };

  const saveObservation = async (event: FormEvent) => {
    event.preventDefault();
    if (!canAddObservation || savingObservation || !observationDescription.trim()) return;
    setSavingObservation(true);
    setObservationError(null);
    const own = observations
      .filter((item) => item.authorId === currentUserId)
      .map((item) => ({
        location: item.location,
        date: item.date,
        time: item.time,
        description: item.description,
      }));
    try {
      await saveSchoolClinicObservations(childId, [
        ...own,
        {
          location: observationLocation.trim(),
          date: observationDate.trim(),
          time: observationTime.trim(),
          description: observationDescription.trim(),
        },
      ]);
      setObservationLocation("");
      setObservationDate("");
      setObservationTime("");
      setObservationDescription("");
      await onWorkspaceRefresh();
    } catch (error) {
      setObservationError(error instanceof Error ? error.message : "לא ניתן לשמור את התצפית");
    } finally {
      setSavingObservation(false);
    }
  };

  return <section className="card" style={{ padding: 22, marginTop: 18 }} data-testid="clinical-record">
    <div className="section-head">
      <div>
        <h2 className="section-title">התיק הקליני</h2>
        <p className="page-subtitle" style={{ fontSize: ".84rem", marginTop: 3 }}>תוכניות קודמות, תצפיות, פרופילים, דוחות ושיחות הורים של {childName}</p>
      </div>
      <FileText size={20} style={{ color: "hsl(var(--primary))" }} />
    </div>
    <div style={{ display: "grid", gap: 18 }}>
      <div>
        <h3 className="section-title" style={{ fontSize: "1rem" }}>תל״א קודמות</h3>
        {ieps.length ? ieps.map((iep) => <div key={iep.id} style={{ padding: "12px 0", borderBottom: "1px solid hsl(var(--border))" }} data-testid={`clinical-iep-${iep.id}`}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <strong>{iep.schoolYear} · {periodLabel(iep.period)}</strong>
            {iep.isActive && <span className="chip chip-teal">פעילה</span>}
          </div>
          {iep.summary && <p style={{ margin: "6px 0 0", lineHeight: 1.6 }}>{iep.summary}</p>}
          {iep.goals.length > 0 && <ul style={{ margin: "8px 0 0", paddingRight: 18 }}>{iep.goals.map((goal) => <li key={goal}>{goal}</li>)}</ul>}
        </div>) : <p className="page-subtitle">אין עדיין תל״א בתיק.</p>}
      </div>
      <div>
        <h3 className="section-title" style={{ fontSize: "1rem" }}>פרופילים מקצועיים</h3>
        {profiles.length ? profiles.map((profile) => <div key={profile.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 0", borderBottom: "1px solid hsl(var(--border))" }} data-testid={`clinical-profile-${profile.id}`}>
          <div><strong>{profile.therapistName}</strong><small style={{ display: "block", color: "hsl(var(--muted-foreground))" }}>{profile.profession}</small></div>
          <span className={`chip ${profile.isComplete ? "chip-teal" : "chip-sand"}`}>{profile.isComplete ? "מוכן לתל״א" : "טיוטה"}</span>
        </div>) : <p className="page-subtitle">אין עדיין פרופיל מקצועי.</p>}
      </div>
      <div>
        <h3 className="section-title" style={{ fontSize: "1rem" }}>תצפיות</h3>
        {observations.length ? observations.map((item) => <div key={item.id} style={{ padding: "10px 0", borderBottom: "1px solid hsl(var(--border))" }} data-testid={`clinical-observation-${item.id}`}>
          <p style={{ margin: 0, lineHeight: 1.6 }}>{item.description}</p>
          <small style={{ color: "hsl(var(--muted-foreground))" }}>{[item.date, item.time, item.location, item.authorName].filter(Boolean).join(" · ")}</small>
        </div>) : <p className="page-subtitle">אין עדיין תצפיות.</p>}
        {canAddObservation && <form onSubmit={saveObservation} style={{ display: "grid", gap: 8, marginTop: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
            <input className="input" value={observationLocation} onChange={(event) => setObservationLocation(event.target.value)} placeholder="מיקום" aria-label="מיקום התצפית" data-testid="input-observation-location" />
            <input className="input" type="date" value={observationDate} onChange={(event) => setObservationDate(event.target.value)} aria-label="תאריך התצפית" data-testid="input-observation-date" />
            <input className="input" value={observationTime} onChange={(event) => setObservationTime(event.target.value)} placeholder="שעה" aria-label="שעת התצפית" data-testid="input-observation-time" />
          </div>
          <textarea className="input" rows={3} value={observationDescription} onChange={(event) => setObservationDescription(event.target.value)} placeholder="מה נצפה?" required aria-label="תיאור התצפית" data-testid="textarea-observation" />
          {observationError && <p role="alert" style={{ color: "hsl(0 65% 48%)", margin: 0 }}>{observationError}</p>}
          <button type="submit" className="btn btn-secondary btn-sm" disabled={savingObservation || !observationDescription.trim()} data-testid="button-save-observation"><Plus size={15} />{savingObservation ? "שומר..." : "שמירת תצפית"}</button>
        </form>}
      </div>
      <div>
        <div className="section-head">
          <h3 className="section-title" style={{ fontSize: "1rem" }}>דוחות</h3>
          {canRecord && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(generating)} onClick={() => void generate("summary")} data-testid="button-generate-summary">{generating === "summary" ? "יוצר..." : "סיכום טיפול"}</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(generating)} onClick={() => void generate("parent_snapshot")} data-testid="button-generate-parent-update">{generating === "parent_snapshot" ? "יוצר..." : "עדכון להורים"}</button>
          </div>}
        </div>
        {reportsError && <p role="alert" style={{ color: "hsl(0 65% 48%)" }}>{reportsError}</p>}
        {reports.length ? reports.map((report) => <div key={report.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: "1px solid hsl(var(--border))" }} data-testid={`clinical-report-${report.id}`}>
          <div><strong>{report.title || reportTypeLabel(report.type)}</strong><small style={{ display: "block", color: "hsl(var(--muted-foreground))" }}>{[reportTypeLabel(report.type), report.therapistName, report.createdAt ? new Date(report.createdAt).toLocaleDateString("he-IL") : ""].filter(Boolean).join(" · ")}</small></div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void download(report.id)} data-testid={`button-download-report-${report.id}`}><Download size={15} />הורדה</button>
        </div>) : <p className="page-subtitle">אין עדיין דוחות בתיק.</p>}
        {!canRecord && <p className="page-subtitle">יצירת דוח זמינה למטפל/ת עם שיוך פעיל.</p>}
      </div>
      <div>
        <h3 className="section-title" style={{ fontSize: "1rem" }}>שיחות הורים</h3>
        {conversationError && <p role="alert" style={{ color: "hsl(0 65% 48%)" }}>{conversationError}</p>}
        {conversations.length ? conversations.map((item) => <div key={item.id} style={{ padding: "10px 0", borderBottom: "1px solid hsl(var(--border))" }} data-testid={`clinical-conversation-${item.id}`}>
          <strong>{methodLabel(item.method)}</strong>
          {item.conversationDate && <small style={{ marginRight: 8, color: "hsl(var(--muted-foreground))" }}>{item.conversationDate}</small>}
          {item.notes && <p style={{ margin: "6px 0 0", lineHeight: 1.6 }}>{item.notes}</p>}
          {item.authorName && <small style={{ color: "hsl(var(--muted-foreground))" }}>{item.authorName}</small>}
        </div>) : <p className="page-subtitle">אין עדיין שיחות הורים.</p>}
        {canRecord && <form onSubmit={saveConversation} style={{ display: "grid", gap: 8, marginTop: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
            <input className="input" type="date" value={conversationDate} onChange={(event) => setConversationDate(event.target.value)} aria-label="תאריך שיחת הורים" data-testid="input-parent-conversation-date" />
            <select className="select" value={conversationMethod} onChange={(event) => setConversationMethod(event.target.value as "" | "in_person" | "phone")} aria-label="אופן השיחה" data-testid="select-parent-conversation-method">
              <option value="">אופן השיחה</option>
              <option value="in_person">פגישה</option>
              <option value="phone">טלפון</option>
            </select>
          </div>
          <textarea className="input" rows={3} value={conversationNotes} onChange={(event) => setConversationNotes(event.target.value)} placeholder="מה סוכם עם ההורים?" aria-label="תוכן שיחת ההורים" data-testid="textarea-parent-conversation" />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={savingConversation || (!conversationDate && !conversationMethod && !conversationNotes.trim())} data-testid="button-save-parent-conversation"><Check size={15} />{savingConversation ? "שומר..." : "שמירת שיחת הורים"}</button>
        </form>}
      </div>
    </div>
  </section>;
}
