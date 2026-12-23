import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import {
  buildOrganizationEcologicalDocumentDeliveryEmail,
  deriveOrganizationEcologicalDeliveryToken,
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

export function organizationEcologicalDeliverySummary(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    planId: row.plan_id,
    status: row.status,
    sentAt: row.sent_at,
    expiresAt: row.token_expires_at,
    attemptCount: row.attempts,
  };
}

async function accountEmail(userId: string) {
  const { data, error } = await db().auth.admin.getUserById(userId);
  if (error || !data.user?.email) throw new Error("recipient email unavailable");
  return data.user.email;
}

export async function enqueueOrganizationEcologicalDelivery(input: {
  organizationId: string;
  childId: string;
  planId: string;
  therapistId: string;
}) {
  const email = await accountEmail(input.therapistId);
  const existingResult = await db().from("organization_ecological_document_deliveries")
    .select("*")
    .eq("plan_id", input.planId)
    .eq("therapist_id", input.therapistId)
    .maybeSingle();
  if (existingResult.error) throw new Error(existingResult.error.message);

  if (existingResult.data) {
    const existing = existingResult.data;
    const active = ["pending", "processing"].includes(existing.status)
      || (existing.status === "sent" && new Date(existing.token_expires_at).getTime() > Date.now());
    if (active) return organizationEcologicalDeliverySummary(existing);

    const tokenVersion = Number(existing.token_version || 1) + 1;
    const token = deriveOrganizationEcologicalDeliveryToken(existing.id, tokenVersion);
    const refreshed = await db().from("organization_ecological_document_deliveries")
      .update({
        recipient_email: email,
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
      .eq("id", existing.id)
      .select("*")
      .single();
    if (refreshed.error) throw new Error(refreshed.error.message);
    void processOrganizationEcologicalDelivery(existing.id, token);
    return organizationEcologicalDeliverySummary(refreshed.data);
  }

  const id = randomUUID();
  const tokenVersion = 1;
  const token = deriveOrganizationEcologicalDeliveryToken(id, tokenVersion);
  const inserted = await db().from("organization_ecological_document_deliveries").insert({
    id,
    ...input,
    recipient_email: email,
    token_version: tokenVersion,
    token_hash: hashDeliveryToken(token),
    token_expires_at: new Date(Date.now() + DOCUMENT_DELIVERY_TOKEN_TTL_MS).toISOString(),
  }).select("*").single();
  if (inserted.error) throw new Error(inserted.error.message);
  void processOrganizationEcologicalDelivery(id, token);
  return organizationEcologicalDeliverySummary(inserted.data);
}

export async function revokeOrganizationEcologicalDelivery(
  organizationId: string,
  planId: string,
  therapistId: string,
) {
  const { data, error } = await db().from("organization_ecological_document_deliveries")
    .update({ status: "revoked", next_attempt_at: null, updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("plan_id", planId)
    .eq("therapist_id", therapistId)
    .in("status", ["pending", "processing", "sent", "failed"])
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return organizationEcologicalDeliverySummary(data);
}

export async function findOrganizationEcologicalDeliveryByTokenHash(tokenHash: string) {
  const { data, error } = await db().from("organization_ecological_document_deliveries")
    .select("id, token_hash, organization_id, child_id, plan_id")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function processOrganizationEcologicalDelivery(id: string, suppliedToken?: string): Promise<void> {
  const client = db();
  const { data: delivery, error: lookupError } = await client
    .from("organization_ecological_document_deliveries")
    .select("organization_id")
    .eq("id", id)
    .maybeSingle();
  if (lookupError || !delivery?.organization_id) return;

  let release: (() => Promise<void>) | null;
  try {
    release = await claimOrganizationDocumentWork(client, delivery.organization_id);
  } catch {
    logger.warn({ deliveryId: id }, "ecological document delivery work could not be claimed");
    return;
  }
  if (!release) return;

  try {
    const now = new Date().toISOString();
    const { data: leased } = await client.from("organization_ecological_document_deliveries")
      .update({ status: "processing", updated_at: now })
      .eq("id", id)
      .eq("status", "pending")
      .lt("attempts", MAX_ATTEMPTS)
      .lte("next_attempt_at", now)
      .select("*")
      .maybeSingle();
    if (!leased) return;

    const token = suppliedToken || deriveOrganizationEcologicalDeliveryToken(leased.id, leased.token_version);
    if (hashDeliveryToken(token) !== leased.token_hash) {
      await client.from("organization_ecological_document_deliveries").update({
        status: "failed",
        last_error: "Delivery token could not be recovered",
        next_attempt_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", id).eq("status", "processing");
      return;
    }

    try {
      if (isEmailDeliveryDisabled()) throw new Error("Email delivery disabled for this test run");
      if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required");
      const includePwaReminder = await shouldIncludePwaReminderForUser(
        leased.therapist_id,
      );
      const mail = buildOrganizationEcologicalDocumentDeliveryEmail(token, {
        includePwaReminder,
      });
      const response = await sendEmailViaProvider({
        method: "POST",
        headers: { "Idempotency-Key": `organization-ecological-delivery/${leased.id}/${leased.token_hash}` },
        body: { from: process.env.MAIL_FROM, to: [leased.recipient_email], ...mail },
      });
      if (!response.ok) throw new Error(`provider status ${response.status}`);
      const result: any = await response.json().catch(() => ({}));
      await client.from("organization_ecological_document_deliveries").update({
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
      await client.from("organization_ecological_document_deliveries").update({
        status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
        attempts,
        last_error: safeError(error),
        next_attempt_at: attempts >= MAX_ATTEMPTS
          ? null
          : new Date(Date.now() + attempts * 60_000).toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", id).eq("status", "processing");
      logger.warn({ deliveryId: id }, "ecological document delivery email failed");
    }
  } finally {
    await release().catch(() =>
      logger.error({ deliveryId: id }, "ecological document delivery work claim could not be released"),
    );
  }
}

export async function resumeOrganizationEcologicalDeliveries(): Promise<void> {
  const client = db();
  const now = new Date().toISOString();
  const staleLease = new Date(Date.now() - 5 * 60_000).toISOString();
  await client.from("organization_ecological_document_deliveries")
    .update({ status: "pending", next_attempt_at: now, updated_at: now })
    .eq("status", "processing")
    .lt("updated_at", staleLease)
    .lt("attempts", MAX_ATTEMPTS);
  await client.from("organization_ecological_document_deliveries")
    .update({ status: "expired", updated_at: now })
    .in("status", ["pending", "failed", "sent"])
    .lt("token_expires_at", now);
  const { data } = await client.from("organization_ecological_document_deliveries")
    .select("id")
    .eq("status", "pending")
    .lt("attempts", MAX_ATTEMPTS)
    .lte("next_attempt_at", now)
    .limit(25);
  await Promise.all((data || []).map((row: any) => processOrganizationEcologicalDelivery(row.id)));
}
