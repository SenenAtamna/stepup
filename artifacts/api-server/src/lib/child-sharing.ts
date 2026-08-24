import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { publicAppOrigin } from "./public-app-url";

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

export function buildChildShareEmail(token: string) {
  const link = `${publicAppOrigin()}/child-share?token=${encodeURIComponent(token)}`;
  return {
    subject: "הזמנה לצוות טיפולי ב-StepUp",
    text: `מטפל/ת ב-StepUp הזמין/ה אותך להצטרף לצוות טיפולי משותף.\n\nלצפייה בהזמנה ולאישורה יש להתחבר לחשבון StepUp:\n${link}\n\nמטעמי פרטיות, פרטי המטופל אינם מופיעים בהודעה זו.`,
    html: `<div dir="rtl" lang="he" style="font-family:Arial,sans-serif;line-height:1.7;color:#172033">
      <h2>הזמנה לצוות טיפולי ב-StepUp</h2>
      <p>מטפל/ת ב-StepUp הזמין/ה אותך להצטרף לצוות טיפולי משותף.</p>
      <p><a href="${link}">כניסה מאובטחת לצפייה בהזמנה</a></p>
      <p style="color:#64748b">מטעמי פרטיות, פרטי המטופל אינם מופיעים בהודעה זו.</p>
    </div>`,
  };
}

export function buildReportShareEmail(token: string) {
  const link = `${publicAppOrigin()}/report-share?token=${encodeURIComponent(token)}`;
  return {
    subject: "הזמנה מאובטחת לצפייה במסמך ב-StepUp",
    text: `מטפל/ת ב-StepUp הזמין/ה אותך לצפייה במסמך.\n\nלצפייה בהזמנה יש להתחבר לחשבון StepUp:\n${link}\n\nמטעמי פרטיות, פרטי מטופל/ת ותוכן המסמך אינם מופיעים בהודעה זו. אם ההודעה אינה מופיעה בתיבת הדואר הנכנס, יש לבדוק גם בתיקיית הספאם/דואר זבל.`,
    html: `<div dir="rtl" lang="he" style="font-family:Arial,sans-serif;line-height:1.7;color:#172033">
      <h2>הזמנה מאובטחת ב-StepUp</h2>
      <p>מטפל/ת ב-StepUp הזמין/ה אותך לצפייה במסמך.</p>
      <p><a href="${link}">כניסה מאובטחת לצפייה בהזמנה</a></p>
      <p style="color:#64748b">מטעמי פרטיות, פרטי מטופל/ת ותוכן המסמך אינם מופיעים בהודעה זו. אם ההודעה אינה מופיעה בתיבת הדואר הנכנס, יש לבדוק גם בתיקיית הספאם/דואר זבל.</p>
    </div>`,
  };
}

async function sendInvitation(row: any, token: string): Promise<void> {
  if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required");
  const response = await new ReplitConnectors().proxy("resend", "/emails", {
    method: "POST",
    headers: { "Idempotency-Key": `child-share/${row.id}/${row.token_hash}` },
    body: {
      from: process.env.MAIL_FROM,
      to: [row.recipient_email],
      ...buildChildShareEmail(token),
    },
  });
  if (!response.ok) throw new Error(`provider status ${response.status}`);
}

async function sendReportInvitation(row: any, token: string): Promise<void> {
  if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required");
  const response = await new ReplitConnectors().proxy("resend", "/emails", {
    method: "POST",
    headers: { "Idempotency-Key": `report-share/${row.id}/${row.token_hash}` },
    body: { from: process.env.MAIL_FROM, to: [row.recipient_email], ...buildReportShareEmail(token) },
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

export async function createChildShareInvitation(input: {
  childId: string;
  ownerId: string;
  recipientEmail: string;
}) {
  const recipient = await findTherapistByEmail(input.recipientEmail);
  if (recipient?.id === input.ownerId) return { queued: true };

  if (recipient) {
    const { data: collaborator } = await admin()
      .from("child_collaborators")
      .select("id")
      .eq("child_id", input.childId)
      .eq("collaborator_id", recipient.id)
      .maybeSingle();
    if (collaborator) return { queued: true };
  }

  const token = newShareToken();
  const tokenHash = hashShareToken(token);
  const expiresAt = new Date(Date.now() + CHILD_SHARE_TTL_MS).toISOString();
  const { data: row, error } = await admin()
    .rpc("create_child_share_invitation", {
      p_invitation_id: randomUUID(),
      p_child_id: input.childId,
      p_owner_id: input.ownerId,
      p_recipient_email: input.recipientEmail,
      p_token_hash: tokenHash,
      p_expires_at: expiresAt,
    })
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return { queued: true };
  // Preserve the same pending-row and 202 response for unknown addresses, but
  // never send mail until the address belongs to a StepUp therapist.
  if (!recipient) return { queued: true };

  await sendInvitation(row, token);
  await admin()
    .from("child_share_invitations")
    .update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", row.id);
  return { queued: true };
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
  await sendInvitation(updated, token);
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
  await sendReportInvitation(row, token);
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
  await sendReportInvitation(row, token);
  await admin().from("report_share_invitations").update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
}

export function sharingAdmin() {
  return admin();
}