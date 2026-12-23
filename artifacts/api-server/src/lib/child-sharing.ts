import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import { publicAppOrigin } from "./public-app-url";
import { buildEmailBrandHeader, buildEmailDocument } from "./email-brand";
import { appendCompactPwaReminderEmailText } from "./pwa-install-guide-email";
import { shouldIncludePwaReminderForUser } from "./pwa-install-reminder";

export const CHILD_SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let adminClient: any;
function admin() {
  if (adminClient) return adminClient;
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("service-role credentials missing");
  adminClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}

export function normalizeShareEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidShareEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

const SHAREABLE_REPORT_TYPES = new Set(["iep", "iep_archive", "progress", "summary"]);

export function isReportShareableType(value: unknown): boolean {
  return typeof value === "string" && SHAREABLE_REPORT_TYPES.has(value);
}

export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function buildChildShareEmail(token: string, includePwaReminder = false) {
  const link = `${publicAppOrigin()}/child-share?token=${encodeURIComponent(token)}`;
  return {
    subject: "הזמנה מאובטחת לצפייה בתל״א ב-StepUp",
    text: appendCompactPwaReminderEmailText(
      `מטפל/ת ב-StepUp הזמין/ה אותך לצפות בתל״א של מטופל/ת.\n\nלצפייה בהזמנה ולאישורה יש להתחבר לחשבון StepUp:\n${link}\n\nהגישה היא לצפייה בלבד בתל״א, ללא גישה לתיק המטופל או אפשרות עריכה.`,
      includePwaReminder,
    ),
    html: buildEmailDocument(`
       ${buildEmailBrandHeader()}
      <h2>הזמנה מאובטחת לצפייה בתל״א ב-StepUp</h2>
      <p>מטפל/ת ב-StepUp הזמין/ה אותך לצפות בתל״א של מטופל/ת.</p>
      <p><a href="${link}">כניסה מאובטחת לצפייה בהזמנה</a></p>
      <p style="color:#64748b">הגישה היא לצפייה בלבד בתל״א, ללא גישה לתיק המטופל או אפשרות עריכה.</p>
    `, { includePwaReminder }),
  };
}

export function buildReportShareEmail(token: string, includePwaReminder = false) {
  const link = `${publicAppOrigin()}/report-share?token=${encodeURIComponent(token)}`;
  return {
    subject: "הזמנה מאובטחת לצפייה במסמך ב-StepUp",
    text: appendCompactPwaReminderEmailText(
      `מטפל/ת ב-StepUp הזמין/ה אותך לצפייה במסמך.\n\nלצפייה בהזמנה יש להתחבר לחשבון StepUp:\n${link}\n\nמטעמי פרטיות, פרטי מטופל/ת ותוכן המסמך אינם מופיעים בהודעה זו. אם ההודעה אינה מופיעה בתיבת הדואר הנכנס, יש לבדוק גם בתיקיית הספאם/דואר זבל.`,
      includePwaReminder,
    ),
    html: buildEmailDocument(`
       ${buildEmailBrandHeader()}
      <h2>הזמנה מאובטחת ב-StepUp</h2>
      <p>מטפל/ת ב-StepUp הזמין/ה אותך לצפייה במסמך.</p>
      <p><a href="${link}">כניסה מאובטחת לצפייה בהזמנה</a></p>
      <p style="color:#64748b">מטעמי פרטיות, פרטי מטופל/ת ותוכן המסמך אינם מופיעים בהודעה זו. אם ההודעה אינה מופיעה בתיבת הדואר הנכנס, יש לבדוק גם בתיקיית הספאם/דואר זבל.</p>
    `, { includePwaReminder }),
  };
}

async function sendInvitation(
  row: any,
  token: string,
  recipientUserId?: string | null,
): Promise<void> {
  if (isEmailDeliveryDisabled()) {
    console.warn("[child-share] email delivery is disabled for this test run");
    return;
  }
  if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required");
  const includePwaReminder = await shouldIncludePwaReminderForUser(recipientUserId);
  const response = await sendEmailViaProvider({
    method: "POST",
    headers: { "Idempotency-Key": `child-share/${row.id}/${row.token_hash}` },
    body: {
      from: process.env.MAIL_FROM,
      to: [row.recipient_email],
      ...buildChildShareEmail(token, includePwaReminder),
    },
  });
  if (!response.ok) throw new Error(`provider status ${response.status}`);
}

async function sendReportInvitation(
  row: any,
  token: string,
  recipientUserId?: string | null,
): Promise<void> {
  if (isEmailDeliveryDisabled()) {
    console.warn("[report-share] email delivery is disabled for this test run");
    return;
  }
  if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required");
  const includePwaReminder = await shouldIncludePwaReminderForUser(recipientUserId);
  const response = await sendEmailViaProvider({
    method: "POST",
    headers: { "Idempotency-Key": `report-share/${row.id}/${row.token_hash}` },
    body: {
      from: process.env.MAIL_FROM,
      to: [row.recipient_email],
      ...buildReportShareEmail(token, includePwaReminder),
    },
  });
  if (!response.ok) throw new Error(`provider status ${response.status}`);
}

export async function findTherapistByEmail(email: string) {
  const { data, error } = await admin()
    .from("profiles")
    .select("id, full_name, profession, email")
    .ilike("email", email)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function findRecipientUserIdSafely(email: string): Promise<string | null> {
  try {
    const recipient = await findTherapistByEmail(email);
    return typeof recipient?.id === "string" ? recipient.id : null;
  } catch {
    return null;
  }
}

export async function createChildShareInvitation(input: {
  childId: string;
  ownerId: string;
  recipientEmail: string;
}) {
  // Keep the old API entry point as a compatibility alias, but never create a
  // child collaborator. New patient-file shares are always the active IEP
  // report share, which has no table-level access at all.
  const { data: report, error } = await admin()
    .from("ai_reports")
    .select("id")
    .eq("child_id", input.childId)
    .eq("therapist_id", input.ownerId)
    .eq("type", "iep")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!report) return { queued: true };
  return createReportShareInvitation({
    reportId: report.id,
    ownerId: input.ownerId,
    recipientEmail: input.recipientEmail,
  });
}

export async function resendChildShareInvitation(id: string, ownerId: string) {
  const token = newShareToken();
  const tokenHash = hashShareToken(token);
  const { data: updated, error } = await admin()
    .rpc("resend_child_share_invitation", {
      p_invitation_id: id,
      p_owner_id: ownerId,
      p_token_hash: tokenHash,
      p_expires_at: new Date(Date.now() + CHILD_SHARE_TTL_MS).toISOString(),
    })
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!updated) return;
  const recipient = await findTherapistByEmail(updated.recipient_email);
  if (!recipient) return;
  await sendInvitation(updated, token, recipient.id);
  await admin().from("child_share_invitations")
    .update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id);
}

export async function createReportShareInvitation(input: {
  reportId: string; ownerId: string; recipientEmail: string;
}) {
  const recipient = await findTherapistByEmail(input.recipientEmail);
  // Intentionally indistinguishable to callers: this also avoids sending to
  // unregistered addresses and avoids creating a second pending share.
  if (!recipient || recipient.id === input.ownerId) return { queued: true };
  const token = newShareToken();
  const { data: row, error } = await admin().rpc("create_report_share_invitation", {
    p_invitation_id: randomUUID(), p_report_id: input.reportId, p_owner_id: input.ownerId,
    p_recipient_email: input.recipientEmail, p_token_hash: hashShareToken(token),
    p_expires_at: new Date(Date.now() + CHILD_SHARE_TTL_MS).toISOString(),
  }).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return { queued: true };
  await sendReportInvitation(row, token, recipient.id);
  await admin().from("report_share_invitations").update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", row.id);
  return { queued: true };
}

export async function resendReportShareInvitation(id: string, ownerId: string) {
  const token = newShareToken();
  const { data: row, error } = await admin().rpc("resend_report_share_invitation", {
    p_invitation_id: id, p_owner_id: ownerId, p_token_hash: hashShareToken(token),
    p_expires_at: new Date(Date.now() + CHILD_SHARE_TTL_MS).toISOString(),
  }).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) throw new Error("unavailable");
  await sendReportInvitation(
    row,
    token,
    await findRecipientUserIdSafely(row.recipient_email),
  );
  await admin().from("report_share_invitations").update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
}

export async function transitionLegacyChildShareInvitation(input: {
  childShareId: string;
  reportId: string;
  ownerId: string;
}) {
  const token = newShareToken();
  const tokenHash = hashShareToken(token);
  const { data: row, error } = await admin().rpc("transition_legacy_child_share", {
    p_child_share_id: input.childShareId,
    p_report_id: input.reportId,
    p_report_share_id: randomUUID(),
    p_owner_id: input.ownerId,
    p_token_hash: tokenHash,
    p_expires_at: new Date(Date.now() + CHILD_SHARE_TTL_MS).toISOString(),
  }).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return null;

  // An existing active report share can be linked during the transition. In
  // that case the generated token is not valid for that existing row and must
  // not be emailed.
  const invitationSent = row.token_hash === tokenHash;
  if (invitationSent) {
    await sendReportInvitation(
      row,
      token,
      await findRecipientUserIdSafely(row.recipient_email),
    );
    await admin().from("report_share_invitations")
      .update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", row.id);
  }
  return { row, invitationSent };
}

export function sharingAdmin() {
  return admin();
}