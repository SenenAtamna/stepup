import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import {
  buildOrganizationDocumentDeliveryEmail,
  deriveOrganizationDeliveryToken,
  DOCUMENT_DELIVERY_TOKEN_TTL_MS,
  hashDeliveryToken,
} from "./document-delivery-security";
import { claimOrganizationDocumentWork } from "./organization-document-work";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import { logger } from "./logger";
import { shouldIncludePwaReminderForUser } from "./pwa-install-reminder";

const MAX_ATTEMPTS = 3;
let admin: any;

function db() {
  if (admin) return admin;
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("service-role credentials missing");
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/https?:\/\/\S+/g, "[url]").slice(0, 240);
}

export function organizationDocumentDeliverySummary(row: any) {
  if (!row) return null;
  const field = (databaseName: string, apiName: string) =>
    Object.prototype.hasOwnProperty.call(row, databaseName) ? row[databaseName] : row[apiName];
  return {
    id: row.id,
    reportId: field("report_id", "reportId"),
    status: row.status,
    sentAt: field("sent_at", "sentAt"),
    expiresAt: field("token_expires_at", "expiresAt"),
    attemptCount: field("attempts", "attemptCount"),
  };
}

export async function enqueueOrganizationDocumentDelivery(input: {
  organizationId: string;
  reportId: string;
  childId: string;
  therapistId: string;
  storagePath: string;
  fileName: string;
}) {
  const user = await db().auth.admin.getUserById(input.therapistId);
  const email = user.data?.user?.email;
  if (!email) throw new Error("recipient email unavailable");

  const id = randomUUID();
  const tokenVersion = 1;
  const token = deriveOrganizationDeliveryToken(id, tokenVersion);
  const inserted = await db().from("school_clinic_document_deliveries").insert({
    id,
    organization_id: input.organizationId,
    report_id: input.reportId,
    child_id: input.childId,
    therapist_id: input.therapistId,
    recipient_email: email,
    storage_path: input.storagePath,
    file_name: input.fileName,
    token_version: tokenVersion,
    token_hash: hashDeliveryToken(token),
    token_expires_at: new Date(Date.now() + DOCUMENT_DELIVERY_TOKEN_TTL_MS).toISOString(),
  }).select("*").maybeSingle();

  if (inserted.error) {
    if (!/duplicate|unique/i.test(inserted.error.message)) throw new Error(inserted.error.message);
    const existing = await db().from("school_clinic_document_deliveries").select("*")
      .eq("organization_id", input.organizationId)
      .eq("report_id", input.reportId)
      .eq("therapist_id", input.therapistId)
      .maybeSingle();
    if (existing.error || !existing.data) throw new Error(existing.error?.message || "delivery unavailable");
    return organizationDocumentDeliverySummary(existing.data);
  }

  if (inserted.data) void processOrganizationDocumentDelivery(inserted.data.id, token);
  return organizationDocumentDeliverySummary(inserted.data);
}

export async function processOrganizationDocumentDelivery(id: string, suppliedToken?: string): Promise<void> {
  const client = db();
  const { data: delivery, error: deliveryLookupError } = await client
    .from("school_clinic_document_deliveries")
    .select("organization_id")
    .eq("id", id)
    .maybeSingle();
  if (deliveryLookupError) {
    logger.warn({ deliveryId: id }, "organization document delivery could not be loaded");
    return;
  }
  if (!delivery?.organization_id) return;

  let releaseDocumentWork: (() => Promise<void>) | null;
  try {
    releaseDocumentWork = await claimOrganizationDocumentWork(client, delivery.organization_id);
  } catch {
    logger.warn({ deliveryId: id }, "organization document delivery work could not be claimed");
    return;
  }
  if (!releaseDocumentWork) return;

  try {
    const now = new Date().toISOString();
    const { data: leased } = await client.from("school_clinic_document_deliveries").update({
      status: "processing",
      updated_at: now,
    })
      .eq("id", id)
      .eq("status", "pending")
      .lt("attempts", MAX_ATTEMPTS)
      .lte("next_attempt_at", now)
      .select("*")
      .maybeSingle();
    if (!leased) return;

    const token = suppliedToken || deriveOrganizationDeliveryToken(leased.id, leased.token_version);
    if (hashDeliveryToken(token) !== leased.token_hash) {
      await client.from("school_clinic_document_deliveries").update({
        status: "failed",
        last_error: "Delivery token could not be recovered",
        next_attempt_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", id).eq("status", "processing");
      return;
    }

    try {
      if (isEmailDeliveryDisabled()) {
        await client.from("school_clinic_document_deliveries").update({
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
      const mail = buildOrganizationDocumentDeliveryEmail(token, {
        includePwaReminder,
      });
      const response = await sendEmailViaProvider({
        method: "POST",
        headers: { "Idempotency-Key": `school-clinic-document-delivery/${leased.id}/${leased.token_hash}` },
        body: { from: process.env.MAIL_FROM, to: [leased.recipient_email], ...mail },
      });
      if (!response.ok) throw new Error(`provider status ${response.status}`);
      const result: any = await response.json().catch(() => ({}));
      await client.from("school_clinic_document_deliveries").update({
        status: "sent",
        attempts: leased.attempts + 1,
        sent_at: new Date().toISOString(),
        provider_message_id: typeof result.id === "string" ? result.id : null,
        last_error: null,
        next_attempt_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", id).eq("status", "processing");
    } catch (error) {
      const attempts = leased.attempts + 1;
      await client.from("school_clinic_document_deliveries").update({
        status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
        attempts,
        last_error: safeError(error),
        next_attempt_at: attempts >= MAX_ATTEMPTS
          ? null
          : new Date(Date.now() + attempts * 60_000).toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", id).eq("status", "processing");
      logger.warn({ deliveryId: id }, "organization document delivery email failed");
    }
  } finally {
    await releaseDocumentWork().catch(() =>
      logger.error({ deliveryId: id }, "organization document delivery work claim could not be released"),
    );
  }
}

export async function retryOrganizationDocumentDelivery(
  organizationId: string,
  reportId: string,
  therapistId: string,
) {
  const { data: row, error } = await db().from("school_clinic_document_deliveries").select("*")
    .eq("organization_id", organizationId)
    .eq("report_id", reportId)
    .eq("therapist_id", therapistId)
    .maybeSingle();
  if (error || !row) return null;
  if (!["failed", "expired", "revoked"].includes(row.status)) {
    return organizationDocumentDeliverySummary(row);
  }

  const tokenVersion = Number(row.token_version || 1) + 1;
  const token = deriveOrganizationDeliveryToken(row.id, tokenVersion);
  const { data: refreshed, error: updateError } = await db()
    .from("school_clinic_document_deliveries")
    .update({
      status: "pending",
      attempts: 0,
      token_version: tokenVersion,
      token_hash: hashDeliveryToken(token),
      token_expires_at: new Date(Date.now() + DOCUMENT_DELIVERY_TOKEN_TTL_MS).toISOString(),
      next_attempt_at: new Date().toISOString(),
      last_error: null,
      redeemed_at: null,
      sent_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .select("*")
    .single();
  if (updateError) throw new Error(updateError.message);
  void processOrganizationDocumentDelivery(row.id, token);
  return organizationDocumentDeliverySummary(refreshed);
}

export async function findOrganizationDocumentDeliveryByTokenHash(tokenHash: string) {
  const { data, error } = await db().from("school_clinic_document_deliveries")
    .select("id, token_hash, storage_path")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function resumeOrganizationDocumentDeliveries(): Promise<void> {
  const client = db();
  const now = new Date().toISOString();
  const staleLease = new Date(Date.now() - 5 * 60_000).toISOString();
  await client.from("school_clinic_document_deliveries")
    .update({ status: "pending", next_attempt_at: now, updated_at: now })
    .eq("status", "processing")
    .lt("updated_at", staleLease)
    .lt("attempts", MAX_ATTEMPTS);
  await client.from("school_clinic_document_deliveries")
    .update({ status: "expired", updated_at: now })
    .in("status", ["pending", "failed", "sent"])
    .lt("token_expires_at", now);
  const { data } = await client.from("school_clinic_document_deliveries").select("id")
    .eq("status", "pending")
    .lt("attempts", MAX_ATTEMPTS)
    .lte("next_attempt_at", now)
    .limit(25);
  await Promise.all((data || []).map((row: any) => processOrganizationDocumentDelivery(row.id)));
}