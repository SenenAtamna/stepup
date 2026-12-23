import { createClient } from "@supabase/supabase-js";
import {
  buildDocumentDeliveryEmail,
  deriveDeliveryToken,
  DOCUMENT_DELIVERY_TOKEN_TTL_MS,
  hashDeliveryToken,
} from "./document-delivery-security";
import { logger } from "./logger";
import { randomUUID } from "node:crypto";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import { shouldIncludePwaReminderForUser } from "./pwa-install-reminder";

const MAX_ATTEMPTS = 3;
let admin: any;
function db() {
  if (admin) return admin;
  const url = process.env.VITE_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("service-role credentials missing");
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/https?:\/\/\S+/g, "[url]").slice(0, 240);
}
function summary(row: any) {
  return { id: row.id, reportId: row.report_id, status: row.status, sentAt: row.sent_at, expiresAt: row.token_expires_at, attemptCount: row.attempts };
}

export async function enqueueDocumentDelivery(input: { reportId: string; childId: string; therapistId: string; storagePath: string; fileName: string }) {
  const user = await db().auth.admin.getUserById(input.therapistId);
  const email = user.data?.user?.email;
  if (!email) throw new Error("recipient email unavailable");
  const id = randomUUID();
  const tokenVersion = 1;
  const token = deriveDeliveryToken(id, tokenVersion);
  const insert = await db().from("document_deliveries").insert({
    id,
    report_id: input.reportId, child_id: input.childId, therapist_id: input.therapistId,
    recipient_email: email, storage_path: input.storagePath, file_name: input.fileName,
    token_version: tokenVersion, token_hash: hashDeliveryToken(token), token_expires_at: new Date(Date.now() + DOCUMENT_DELIVERY_TOKEN_TTL_MS).toISOString(),
  }).select("*").maybeSingle();
  if (insert.error && !/duplicate|unique/i.test(insert.error.message)) throw new Error(insert.error.message);
  if (insert.data) void processDelivery(insert.data.id, token);
  return summary(insert.data || (await db().from("document_deliveries").select("*").eq("report_id", input.reportId).eq("therapist_id", input.therapistId).single()).data);
}

export async function processDelivery(id: string, suppliedToken?: string): Promise<void> {
  const client = db();
  const { data: leased } = await client.from("document_deliveries").update({
    status: "processing", updated_at: new Date().toISOString(),
  })
    .eq("id", id).eq("status", "pending").lt("attempts", MAX_ATTEMPTS)
    .lte("next_attempt_at", new Date().toISOString()).select("*").maybeSingle();
  if (!leased) return;
  const token = suppliedToken || deriveDeliveryToken(leased.id, leased.token_version);
  if (hashDeliveryToken(token) !== leased.token_hash) {
    await client.from("document_deliveries").update({
      status: "failed",
      last_error: "Delivery token could not be recovered",
      updated_at: new Date().toISOString(),
    }).eq("id", id).eq("status", "processing");
    return;
  }
  try {
    if (isEmailDeliveryDisabled()) {
      await client.from("document_deliveries").update({
        status: "failed",
        attempts: leased.attempts + 1,
        last_error: "Email delivery disabled for this test run",
        next_attempt_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", id).eq("status", "processing");
      return;
    }
    if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required");
    const includePwaReminder = await shouldIncludePwaReminderForUser(
      leased.therapist_id,
    );
    const mail = buildDocumentDeliveryEmail(token, { includePwaReminder });
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: {
        // If the provider accepted the message but the process crashed before
        // persisting "sent", the next worker attempt reuses this key and does
        // not create a duplicate email.
        "Idempotency-Key": `document-delivery/${leased.id}/${leased.token_hash}`,
      },
      body: { from: process.env.MAIL_FROM, to: [leased.recipient_email], ...mail },
    });
    if (!response.ok) throw new Error(`provider status ${response.status}`);
    const result: any = await response.json().catch(() => ({}));
    await client.from("document_deliveries").update({ status: "sent", attempts: leased.attempts + 1, sent_at: new Date().toISOString(), provider_message_id: typeof result.id === "string" ? result.id : null, last_error: null, updated_at: new Date().toISOString() }).eq("id", id);
  } catch (error) {
    const attempts = leased.attempts + 1;
    await client.from("document_deliveries").update({ status: attempts >= MAX_ATTEMPTS ? "failed" : "pending", attempts, last_error: safeError(error), next_attempt_at: new Date(Date.now() + attempts * 60000).toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
    logger.warn({ deliveryId: id }, "document delivery email failed");
  }
}

export async function retryDocumentDelivery(reportId: string, therapistId: string) {
  const { data: row, error } = await db().from("document_deliveries").select("*").eq("report_id", reportId).eq("therapist_id", therapistId).maybeSingle();
  if (error || !row) return null;
  if (!["failed", "expired", "revoked"].includes(row.status)) return summary(row);
  const tokenVersion = Number(row.token_version || 1) + 1;
  const token = deriveDeliveryToken(row.id, tokenVersion);
  const { data: refreshed, error: updateError } = await db().from("document_deliveries").update({ status: "pending", attempts: 0, token_version: tokenVersion, token_hash: hashDeliveryToken(token), token_expires_at: new Date(Date.now() + DOCUMENT_DELIVERY_TOKEN_TTL_MS).toISOString(), next_attempt_at: new Date().toISOString(), last_error: null, redeemed_at: null, updated_at: new Date().toISOString() }).eq("id", row.id).select("*").single();
  if (updateError) throw new Error(updateError.message);
  void processDelivery(row.id, token);
  return summary(refreshed);
}

export async function findDocumentDeliveryByTokenHash(tokenHash: string) {
  const { data, error } = await db()
    .from("document_deliveries")
    .select("*")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function consumeDocumentDelivery(id: string): Promise<boolean> {
  const { data, error } = await db()
    .from("document_deliveries")
    .update({
      redeemed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .is("redeemed_at", null)
    .select("id")
    .maybeSingle();
  if (error) {
    logger.warn({ deliveryId: id }, "document delivery redemption consume failed");
    return false;
  }
  return Boolean(data);
}

/** Recover email work after a process restart. Each lease is conditional. */
export async function resumeDocumentDeliveries(): Promise<void> {
  const staleLease = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  await db().from("document_deliveries")
    .update({ status: "pending", next_attempt_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("status", "processing").lt("updated_at", staleLease).lt("attempts", MAX_ATTEMPTS);
  await db().from("document_deliveries").update({ status: "expired", updated_at: new Date().toISOString() })
    .in("status", ["pending", "failed", "sent"]).lt("token_expires_at", new Date().toISOString());
  const { data } = await db().from("document_deliveries").select("id")
    .eq("status", "pending").lt("attempts", MAX_ATTEMPTS)
    .lte("next_attempt_at", new Date().toISOString()).limit(25);
  await Promise.all((data || []).map((row: any) => processDelivery(row.id)));
}