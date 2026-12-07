import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { checkSubscriptionAccess } from "../lib/subscription";
import {
  createChildShareInvitation,
  createReportShareInvitation,
  hashShareToken,
  isReportShareableType,
  isValidShareEmail,
  normalizeShareEmail,
  resendChildShareInvitation,
  resendReportShareInvitation,
  sharingAdmin,
  transitionLegacyChildShareInvitation,
} from "../lib/child-sharing";

const router: IRouter = Router();
type ReportShareOwnerRow = {
  id: string;
  recipient_email: string | null;
  share_source: "email" | "instant_code";
  accepted_by: string | null;
  status: string;
  expires_at: string | null;
  sent_at: string | null;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
};
type ReportShareRecipientProfile = { id: string; full_name: string | null; profession: string | null };

function userClient(authHeader: string) {
  return createClient(
    process.env.VITE_SUPABASE_URL ?? "",
    process.env.VITE_SUPABASE_ANON_KEY ?? "",
    {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

async function authenticated(req: any) {
  const header = req.headers.authorization;
  if (!header) return null;
  const supabase = userClient(header);
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { supabase, user } : null;
}

async function ownedChild(supabase: any, userId: string, childId: string) {
  const { data } = await supabase.from("children")
    .select("id, therapist_id")
    .eq("id", childId)
    .eq("therapist_id", userId)
    .maybeSingle();
  return data || null;
}

async function invitationOwnedBy(id: string, ownerId: string) {
  const { data } = await sharingAdmin().from("child_share_invitations")
    .select("*").eq("id", id).eq("invited_by", ownerId).maybeSingle();
  return data || null;
}

router.get("/child-shares", async (req, res) => {
  const auth = await authenticated(req);
  const childId = typeof req.query.childId === "string" ? req.query.childId : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!childId) return res.status(400).json({ error: "childId required" });
  if (!(await ownedChild(auth.supabase, auth.user.id, childId))) {
    return res.status(403).json({ error: "רק בעל/ת התיק יכול/ה לנהל שיתוף" });
  }

  await sharingAdmin().from("child_share_invitations")
    .update({ status: "expired", updated_at: new Date().toISOString() })
    .eq("child_id", childId).eq("status", "pending")
    .lt("expires_at", new Date().toISOString());

  const [{ data: invites, error: inviteError }, { data: collaboratorRows, error: collaboratorError }] =
    await Promise.all([
      sharingAdmin().from("child_share_invitations")
        .select("id, recipient_email, status, expires_at, sent_at, created_at")
        .eq("child_id", childId).order("created_at", { ascending: false }),
      sharingAdmin().from("child_collaborators")
        .select("id, collaborator_id")
        .eq("child_id", childId),
    ]);
  if (inviteError || collaboratorError) {
    return res.status(500).json({ error: "לא ניתן לטעון את הצוות הטיפולי כרגע" });
  }
  const collaboratorIds = (collaboratorRows || []).map((row: any) => row.collaborator_id);
  const { data: profiles, error: profileError } = collaboratorIds.length
    ? await sharingAdmin().from("profiles")
        .select("id, full_name, profession").in("id", collaboratorIds)
    : { data: [], error: null };
  if (profileError) {
    return res.status(500).json({ error: "לא ניתן לטעון את הצוות הטיפולי כרגע" });
  }
  const profileById = new Map((profiles || []).map((profile: any) => [profile.id, profile]));
  const collaborators = (collaboratorRows || []).map((row: any) => ({
    ...row,
    profiles: profileById.get(row.collaborator_id) || null,
  }));
  return res.json({ invitations: invites || [], collaborators });
});

router.get("/child-shares/legacy", async (req, res) => {
  const auth = await authenticated(req);
  const childId = typeof req.query.childId === "string" ? req.query.childId : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!childId) return res.status(400).json({ error: "childId required" });
  if (!(await ownedChild(auth.supabase, auth.user.id, childId))) {
    return res.status(403).json({ error: "רק בעל/ת התיק יכול/ה לנהל שיתוף" });
  }
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);

  const [{ data: legacyShares, error: legacyError }, { data: reports, error: reportError }] =
    await Promise.all([
      sharingAdmin().from("child_share_invitations")
        .select("id, recipient_email, accepted_at, transitioned_at, transitioned_by, transitioned_to_report_id, transitioned_to_report_share_id")
        .eq("child_id", childId)
        .eq("invited_by", auth.user.id)
        .eq("status", "accepted")
        .order("accepted_at", { ascending: false }),
      sharingAdmin().from("ai_reports")
        .select("id, title, created_at")
        .eq("child_id", childId)
        .eq("therapist_id", auth.user.id)
        .eq("type", "iep")
        .order("created_at", { ascending: false }),
    ]);
  if (legacyError || reportError) {
    return res.status(500).json({ error: "לא ניתן לטעון שיתופים היסטוריים כרגע" });
  }

  const linkedIds = (legacyShares || [])
    .map((share: any) => share.transitioned_to_report_share_id)
    .filter(Boolean);
  const { data: linkedShares, error: linkedError } = linkedIds.length
    ? await sharingAdmin().from("report_share_invitations")
      .select("id, report_id, status, created_at, accepted_at, revoked_at")
      .in("id", linkedIds)
    : { data: [], error: null };
  if (linkedError) return res.status(500).json({ error: "לא ניתן לטעון שיתופים היסטוריים כרגע" });
  const linkedById = new Map((linkedShares || []).map((share: any) => [share.id, share]));

  return res.json({
    legacyShares: (legacyShares || []).map((share: any) => ({
      ...share,
      transitionedShare: share.transitioned_to_report_share_id
        ? linkedById.get(share.transitioned_to_report_share_id) || null
        : null,
    })),
    activeReports: reports || [],
  });
});

router.post("/child-shares/legacy/:id/transition", async (req, res) => {
  const auth = await authenticated(req);
  const reportId = typeof req.body?.reportId === "string" ? req.body.reportId : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!reportId) return res.status(400).json({ error: "reportId required" });
  const { data: legacy } = await sharingAdmin().from("child_share_invitations")
    .select("id, child_id, invited_by, status")
    .eq("id", req.params.id)
    .maybeSingle();
  if (!legacy || legacy.invited_by !== auth.user.id || legacy.status !== "accepted") {
    return res.status(404).json({ error: "השיתוף ההיסטורי לא נמצא" });
  }
  if (!(await ownedChild(auth.supabase, auth.user.id, legacy.child_id))) {
    return res.status(404).json({ error: "השיתוף ההיסטורי לא נמצא" });
  }
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  try {
    const result = await transitionLegacyChildShareInvitation({
      childShareId: legacy.id,
      reportId,
      ownerId: auth.user.id,
    });
    if (!result) return res.status(409).json({ error: "לא ניתן להעביר את השיתוף לתל״א שנבחרה" });
    return res.json({
      invitationId: result.row.id,
      reportId: result.row.report_id,
      invitationSent: result.invitationSent,
      message: result.invitationSent
        ? "הזמנה חדשה לצפייה בתל״א נשלחה"
        : "השיתוף כבר קיים ונקשר לשיתוף ההיסטורי",
    });
  } catch {
    return res.status(503).json({ error: "לא ניתן להעביר את השיתוף כרגע. נסו שוב מאוחר יותר." });
  }
});

router.post("/child-shares/invite", async (req, res) => {
  const auth = await authenticated(req);
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const childId = typeof req.body?.childId === "string" ? req.body.childId : "";
  const email = normalizeShareEmail(req.body?.email);
  if (!childId || !isValidShareEmail(email)) {
    return res.status(400).json({ error: "יש להזין כתובת אימייל תקינה" });
  }
  if (!(await ownedChild(auth.supabase, auth.user.id, childId))) {
    return res.status(403).json({ error: "רק בעל/ת התיק יכול/ה להזמין מטפלים" });
  }
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);

  try {
    await createChildShareInvitation({
      childId,
      ownerId: auth.user.id,
      recipientEmail: email,
    });
    return res.status(202).json({
      message: "אם הכתובת שייכת למטפל/ת StepUp, ההזמנה תישלח כעת",
    });
  } catch {
    return res.status(503).json({ error: "לא ניתן לשלוח את ההזמנה כרגע. נסו שוב מאוחר יותר." });
  }
});

router.post("/child-shares/:id/resend", async (req, res) => {
  const auth = await authenticated(req);
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const row = await invitationOwnedBy(req.params.id, auth.user.id);
  if (!row || !(await ownedChild(auth.supabase, auth.user.id, row.child_id))) {
    return res.status(404).json({ error: "ההזמנה לא נמצאה" });
  }
  try {
    await resendChildShareInvitation(row.id, auth.user.id);
    return res.json({ message: "ההזמנה נשלחה מחדש" });
  } catch {
    return res.status(503).json({ error: "לא ניתן לשלוח מחדש כרגע" });
  }
});

router.post("/child-shares/:id/cancel", async (req, res) => {
  const auth = await authenticated(req);
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const row = await invitationOwnedBy(req.params.id, auth.user.id);
  if (!row || !(await ownedChild(auth.supabase, auth.user.id, row.child_id))) {
    return res.status(404).json({ error: "ההזמנה לא נמצאה" });
  }
  const { data, error } = await sharingAdmin().rpc("cancel_child_share_invitation", {
    p_invitation_id: row.id,
    p_owner_id: auth.user.id,
  });
  if (error) return res.status(500).json({ error: "לא ניתן לבטל את ההזמנה כרגע" });
  if (data !== true) {
    return res.status(409).json({ error: "ההזמנה כבר אינה ממתינה ולא בוטלה" });
  }
  return res.json({ message: "ההזמנה בוטלה" });
});

router.post("/child-shares/revoke", async (req, res) => {
  const auth = await authenticated(req);
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const childId = typeof req.body?.childId === "string" ? req.body.childId : "";
  const collaboratorId = typeof req.body?.collaboratorId === "string" ? req.body.collaboratorId : "";
  if (!childId || !collaboratorId || !(await ownedChild(auth.supabase, auth.user.id, childId))) {
    return res.status(404).json({ error: "השיתוף לא נמצא" });
  }
  const { data, error } = await auth.supabase.rpc("revoke_child_share", {
    p_child_id: childId,
    p_collaborator_id: collaboratorId,
  });
  if (error || data !== true) return res.status(404).json({ error: "השיתוף לא נמצא" });
  return res.json({ message: "הגישה הוסרה" });
});

router.post("/child-shares/transfer", async (req, res) => {
  const auth = await authenticated(req);
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const childId = typeof req.body?.childId === "string" ? req.body.childId : "";
  const newOwnerId = typeof req.body?.newOwnerId === "string" ? req.body.newOwnerId : "";
  if (!childId || !newOwnerId || !(await ownedChild(auth.supabase, auth.user.id, childId))) {
    return res.status(404).json({ error: "לא ניתן להעביר את הבעלות" });
  }
  const { data, error } = await auth.supabase.rpc("transfer_child_ownership", {
    p_child_id: childId,
    p_new_owner_id: newOwnerId,
  });
  if (error || data !== true) {
    return res.status(400).json({ error: "ניתן להעביר בעלות רק למטפל/ת שותף/ה עם גישה פעילה" });
  }
  return res.json({ message: "הבעלות הועברה בהצלחה" });
});

router.get("/report-shares", async (req, res) => {
  const auth = await authenticated(req);
  const reportId = typeof req.query.reportId === "string" ? req.query.reportId : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!reportId) return res.status(400).json({ error: "reportId required" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data: report } = await auth.supabase.from("ai_reports").select("id, child_id, type").eq("id", reportId).eq("therapist_id", auth.user.id).maybeSingle();
  if (!report || !isReportShareableType(report.type)) return res.status(404).json({ error: "המסמך לא נמצא" });
  const { data, error } = await sharingAdmin().from("report_share_invitations")
    .select("id, recipient_email, share_source, accepted_by, status, expires_at, sent_at, accepted_at, revoked_at, created_at")
    .eq("report_id", reportId).eq("invited_by", auth.user.id).order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: "לא ניתן לטעון שיתופים כרגע" });
  const invitationRows = (data || []) as ReportShareOwnerRow[];
  const acceptedUserIds = [...new Set(invitationRows
    .map((share) => share.accepted_by)
    .filter((userId: unknown): userId is string => typeof userId === "string"))];
  const { data: profiles, error: profilesError } = acceptedUserIds.length
    ? await sharingAdmin().from("profiles").select("id, full_name, profession").in("id", acceptedUserIds)
    : { data: [], error: null };
  if (profilesError) return res.status(500).json({ error: "לא ניתן לטעון שיתופים כרגע" });
  const profileRows = (profiles || []) as ReportShareRecipientProfile[];
  const profileById = new Map(profileRows.map((profile) => [profile.id, profile]));
  return res.json({ invitations: invitationRows.map((share) => ({
    ...share,
    recipient: share.accepted_by ? profileById.get(share.accepted_by) || null : null,
  })) });
});

router.post("/report-shares/invite", async (req, res) => {
  const auth = await authenticated(req); const reportId = typeof req.body?.reportId === "string" ? req.body.reportId : "";
  const email = normalizeShareEmail(req.body?.email);
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!reportId || !isValidShareEmail(email)) return res.status(400).json({ error: "יש להזין כתובת אימייל תקינה" });
  const { data: report } = await auth.supabase.from("ai_reports").select("id, child_id, type").eq("id", reportId).eq("therapist_id", auth.user.id).maybeSingle();
  if (!report || !isReportShareableType(report.type)) return res.status(404).json({ error: "המסמך לא נמצא" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  try { await createReportShareInvitation({ reportId, ownerId: auth.user.id, recipientEmail: email }); return res.status(202).json({ message: "אם הכתובת שייכת למטפל/ת StepUp, ההזמנה תישלח כעת" }); }
  catch { return res.status(503).json({ error: "לא ניתן לשלוח את ההזמנה כרגע. נסו שוב מאוחר יותר." }); }
});

async function reportInvitationOwnedBy(id: string, ownerId: string) {
  const { data } = await sharingAdmin().from("report_share_invitations").select("id, report_id, child_id, status").eq("id", id).eq("invited_by", ownerId).maybeSingle();
  return data || null;
}
async function authoredAccessibleReport(supabase: any, userId: string, reportId: string) {
  const { data } = await supabase.from("ai_reports").select("id, type").eq("id", reportId).eq("therapist_id", userId).maybeSingle();
  return data && isReportShareableType(data.type) ? data : null;
}
async function inviterStillAccessesChild(childId: string, inviterId: string) {
  // A report share is anchored to the child owner, never to a legacy
  // whole-file collaborator. This also invalidates a share if ownership
  // changes after the invitation was created.
  const { data: child } = await sharingAdmin().from("children")
    .select("therapist_id").eq("id", childId).maybeSingle();
  return child?.therapist_id === inviterId;
}
router.post("/report-shares/:id/resend", async (req, res) => {
  const auth = await authenticated(req); if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const row = await reportInvitationOwnedBy(req.params.id, auth.user.id);
  if (!row || !(await authoredAccessibleReport(auth.supabase, auth.user.id, row.report_id))) return res.status(404).json({ error: "ההזמנה לא נמצאה" });
  try { await resendReportShareInvitation(row.id, auth.user.id); return res.json({ message: "ההזמנה נשלחה מחדש" }); } catch { return res.status(409).json({ error: "ההזמנה אינה זמינה" }); }
});
router.post("/report-shares/:id/cancel", async (req, res) => {
  const auth = await authenticated(req); if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const row = await reportInvitationOwnedBy(req.params.id, auth.user.id);
  if (!row) return res.status(404).json({ error: "ההזמנה לא נמצאה" });
  const { data, error } = await sharingAdmin().rpc("cancel_report_share_invitation", { p_invitation_id: row.id, p_owner_id: auth.user.id });
  if (error) return res.status(500).json({ error: "לא ניתן לבטל את ההזמנה כרגע" });
  return data === true ? res.json({ message: "ההזמנה בוטלה" }) : res.status(409).json({ error: "ההזמנה כבר אינה ממתינה" });
});
router.post("/report-shares/:id/revoke", async (req, res) => {
  const auth = await authenticated(req); if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const row = await reportInvitationOwnedBy(req.params.id, auth.user.id);
  if (!row) return res.status(404).json({ error: "השיתוף לא נמצא" });
  const { data, error } = await sharingAdmin().rpc("revoke_report_share_invitation", { p_invitation_id: row.id, p_owner_id: auth.user.id });
  return !error && data === true ? res.json({ message: "הגישה הוסרה" }) : res.status(409).json({ error: "השיתוף אינו פעיל" });
});

router.get("/report-share/preview", async (req, res) => {
  const auth = await authenticated(req); const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!token || token.length > 512) return res.status(400).json({ error: "token required" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data: row } = await sharingAdmin().from("report_share_invitations").select("share_source, status, expires_at, recipient_email, report_id, child_id, invited_by").eq("token_hash", hashShareToken(token)).maybeSingle();
  if (!row || row.share_source !== "email" || !auth.user.email || normalizeShareEmail(auth.user.email) !== normalizeShareEmail(row.recipient_email) || !["pending", "accepted"].includes(row.status) || (row.status === "pending" && (!row.expires_at || new Date(row.expires_at).getTime() <= Date.now()))) return res.status(404).json({ error: "ההזמנה אינה זמינה" });
  const [{ data: report }, { data: child }, { data: inviter }, inviterHasAccess] = await Promise.all([
    sharingAdmin().from("ai_reports").select("id, title, type, therapist_id").eq("id", row.report_id).eq("child_id", row.child_id).maybeSingle(),
    sharingAdmin().from("children").select("id, name").eq("id", row.child_id).maybeSingle(),
    sharingAdmin().from("profiles").select("full_name, profession").eq("id", row.invited_by).maybeSingle(),
    inviterStillAccessesChild(row.child_id, row.invited_by),
  ]);
  if (!child || report?.therapist_id !== row.invited_by || !isReportShareableType(report?.type) || !inviterHasAccess) return res.status(404).json({ error: "ההזמנה אינה זמינה" });
  return res.json({
    status: row.status,
    expiresAt: row.expires_at,
    report: { id: report.id, title: report.title, type: report.type },
    child,
    inviter: inviter || null,
  });
});
router.post("/report-share/accept", async (req, res) => {
  const auth = await authenticated(req); const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!token || token.length > 512) return res.status(400).json({ error: "token required" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data, error } = await auth.supabase.rpc("accept_report_share", { p_token_hash: hashShareToken(token) });
  const result = Array.isArray(data) ? data[0] : data;
  if (error || !result?.share_id || !result?.shared_report_id) return res.status(404).json({ error: "ההזמנה אינה זמינה או שפג תוקפה" });
  return res.json({ shareId: result.share_id, reportId: result.shared_report_id, alreadyAccepted: Boolean(result.already_accepted) });
});
router.post("/report-share/decline", async (req, res) => {
  const auth = await authenticated(req); const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!token || token.length > 512) return res.status(400).json({ error: "token required" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data, error } = await auth.supabase.rpc("decline_report_share", { p_token_hash: hashShareToken(token) });
  return !error && data === true ? res.json({ message: "ההזמנה נדחתה" }) : res.status(404).json({ error: "ההזמנה אינה זמינה" });
});
router.get("/report-shares/received", async (req, res) => {
  const auth = await authenticated(req); if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data: shares, error } = await sharingAdmin().from("report_share_invitations").select("id, report_id, child_id, invited_by, recipient_email, share_source, status, created_at, accepted_at, revoked_at").eq("accepted_by", auth.user.id).in("status", ["accepted", "revoked"]);
  if (error) return res.status(500).json({ error: "לא ניתן לטעון מסמכים משותפים" });
  const rows = await Promise.all((shares || []).filter((share: any) =>
    share.share_source === "instant_code"
      || (share.share_source === "email" && auth.user.email
        && normalizeShareEmail(auth.user.email) === normalizeShareEmail(share.recipient_email)),
  ).map(async (share: any) => {
    const [{ data: report }, { data: child }, { data: inviter }] = await Promise.all([
      sharingAdmin().from("ai_reports").select("id, title, type, created_at, therapist_id").eq("id", share.report_id).eq("child_id", share.child_id).maybeSingle(),
      sharingAdmin().from("children").select("id, name").eq("id", share.child_id).maybeSingle(),
      sharingAdmin().from("profiles").select("full_name, profession").eq("id", share.invited_by).maybeSingle(),
    ]);
    const valid = report?.therapist_id === share.invited_by &&
      isReportShareableType(report?.type) &&
      await inviterStillAccessesChild(share.child_id, share.invited_by);
    return report && child && valid ? {
       share: { id: share.id, recipient_email: share.recipient_email, share_source: share.share_source, status: share.status, created_at: share.created_at, accepted_at: share.accepted_at, revoked_at: share.revoked_at },
      report: { id: report.id, title: report.title, type: report.type, created_at: report.created_at },
      child, inviter: inviter || null,
    } : null;
  }));
  return res.json({ shares: rows.filter(Boolean) });
});
router.get("/report-shares/received/:id", async (req, res) => {
  const auth = await authenticated(req); if (!auth) return res.status(401).json({ error: "Unauthorized" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data: share } = await sharingAdmin().from("report_share_invitations").select("id, report_id, child_id, invited_by, recipient_email, share_source, accepted_by, status, created_at, accepted_at, revoked_at").eq("id", req.params.id).maybeSingle();
  const recipientMatches = share?.share_source === "instant_code"
    || (share?.share_source === "email" && Boolean(auth.user.email)
      && normalizeShareEmail(auth.user.email) === normalizeShareEmail(share.recipient_email));
  if (!share || !["accepted", "revoked"].includes(share.status) || share.accepted_by !== auth.user.id || !recipientMatches) return res.status(404).json({ error: "המסמך לא נמצא" });
  const [reportResult, childResult, inviterResult] = await Promise.all([
    sharingAdmin().from("ai_reports").select(share.status === "revoked" ? "id, title, type, created_at, therapist_id" : "*").eq("id", share.report_id).eq("child_id", share.child_id).maybeSingle(),
    sharingAdmin().from("children").select("id, name").eq("id", share.child_id).maybeSingle(),
    sharingAdmin().from("profiles").select("full_name, profession").eq("id", share.invited_by).maybeSingle(),
  ]);
  let report = reportResult.data;
  const child = childResult.data;
  const inviter = inviterResult.data;
  if (!report || !child || report.therapist_id !== share.invited_by ||
      !isReportShareableType(report.type) ||
      !(await inviterStillAccessesChild(share.child_id, share.invited_by))) return res.status(404).json({ error: "המסמך לא נמצא" });
  if (share.status === "accepted") {
    const { data: latestShare } = await sharingAdmin().from("report_share_invitations")
      .select("status").eq("id", share.id).maybeSingle();
    if (latestShare?.status === "revoked") {
      report = { id: report.id, title: report.title, type: report.type, created_at: report.created_at, therapist_id: report.therapist_id };
      share.status = "revoked";
    }
  }
  return res.json({ share: { id: share.id, recipient_email: share.recipient_email, share_source: share.share_source, status: share.status, created_at: share.created_at, accepted_at: share.accepted_at, revoked_at: share.revoked_at }, report, child, inviter: inviter || null });
});

router.get("/child-share/preview", async (req, res) => {
  const auth = await authenticated(req);
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!token || token.length > 512) return res.status(400).json({ error: "token required" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data: row } = await sharingAdmin().from("child_share_invitations")
    .select("*").eq("token_hash", hashShareToken(token)).maybeSingle();
  if (!row || !auth.user.email ||
      normalizeShareEmail(auth.user.email) !== normalizeShareEmail(row.recipient_email) ||
      !["pending", "accepted"].includes(row.status) ||
      (row.status === "pending" && new Date(row.expires_at).getTime() <= Date.now())) {
    return res.status(404).json({ error: "ההזמנה אינה זמינה" });
  }
  const [{ data: child }, { data: owner }, { data: report }] = await Promise.all([
    sharingAdmin().from("children").select("id, name, therapist_id").eq("id", row.child_id).maybeSingle(),
    sharingAdmin().from("profiles").select("full_name, profession").eq("id", row.invited_by).maybeSingle(),
    sharingAdmin().from("ai_reports").select("id, title, type, therapist_id")
      .eq("child_id", row.child_id).eq("therapist_id", row.invited_by).eq("type", "iep").maybeSingle(),
  ]);
  if (!child || child.therapist_id !== row.invited_by || !report) return res.status(404).json({ error: "ההזמנה אינה זמינה" });
  return res.json({
    status: row.status,
    expiresAt: row.expires_at,
    child: { id: child.id, name: child.name },
    report: { id: report.id, title: report.title, type: report.type },
    inviter: owner || null,
  });
});

router.post("/child-share/accept", async (req, res) => {
  const auth = await authenticated(req);
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!token || token.length > 512) return res.status(400).json({ error: "token required" });
  const subscription = await checkSubscriptionAccess(auth.supabase, auth.user.id);
  if (!subscription.allowed) return res.status(subscription.status).json(subscription.payload);
  const { data, error } = await auth.supabase.rpc("accept_child_share", {
    p_token_hash: hashShareToken(token),
  });
  const result = Array.isArray(data) ? data[0] : data;
  const childId = result?.accepted_child_id || result?.child_id;
  if (error || !childId) {
    return res.status(404).json({ error: "ההזמנה אינה זמינה או שפג תוקפה" });
  }
  // Legacy invitations remain accepted for compatibility, but the migration
  // intentionally does not create a child collaborator. New invitations use
  // the report-share endpoints above and arrive through /report-share.
  return res.json({ childId, alreadyAccepted: Boolean(result.already_accepted) });
});

router.post("/child-share/decline", async (req, res) => {
  const auth = await authenticated(req);
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!auth) return res.status(401).json({ error: "Unauthorized" });
  if (!token || token.length > 512) return res.status(400).json({ error: "token required" });
  const { data, error } = await auth.supabase.rpc("decline_child_share", {
    p_token_hash: hashShareToken(token),
  });
  if (error || data !== true) {
    return res.status(404).json({ error: "ההזמנה אינה זמינה" });
  }
  return res.json({ message: "ההזמנה נדחתה" });
});

export default router;