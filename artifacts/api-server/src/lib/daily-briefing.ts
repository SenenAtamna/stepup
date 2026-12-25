import { createHash, createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildEmailBrandHeader, buildEmailDocument } from "./email-brand";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import { appendCompactPwaReminderEmailText } from "./pwa-install-guide-email";
import {
  getPwaReminderEligibleUserIds,
  getVerifiedAuthUserEmailsById,
} from "./pwa-install-reminder";
import { logger } from "./logger";
import { documentDeliveryAppOrigin } from "./public-app-url";

export const DAILY_BRIEFING_TIME_ZONE = "Asia/Jerusalem";
export const DEFAULT_DAILY_BRIEFING_HOUR = 7;
const MAX_SEND_ATTEMPTS = 3;
const SENDING_STALE_AFTER_MS = 10 * 60_000;

type TherapistProfile = {
  id: string;
  created_at?: string | null;
  email: string | null;
  profession: string | null;
  subscription_status: string | null;
  organization_role: string | null;
  is_admin: boolean | null;
};

type ScheduleSlot = { day?: unknown; occurrence_id?: unknown };
type ChildSchedule = { id: string; schedule: unknown };
type Occurrence = {
  child_id: string;
  schedule_slot_id: string;
  attendance_status: string;
};

export type DailyBriefingSnapshot = {
  profileComplete: boolean;
  todayMeetings: number;
  pendingDocumentation: number;
  serviceUpdatesThisWeek: number;
  homePracticePendingParents: number;
};

export type DailyBriefingDelivery = {
  id: string;
  user_id: string;
  local_date: string;
  status: "queued" | "sending" | "sent" | "failed";
  attempt_count: number;
  snapshot?: DailyBriefingSnapshot | null;
};

export function getDailyBriefingSendHour(): number {
  const configuredHour = process.env.DAILY_BRIEFING_SEND_HOUR;
  const hour = configuredHour === undefined
    ? DEFAULT_DAILY_BRIEFING_HOUR
    : Number(configuredHour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("DAILY_BRIEFING_SEND_HOUR must be an integer from 0 to 23");
  }
  return hour;
}

export function isSaturdayInIsrael(now: Date = new Date()): boolean {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: DAILY_BRIEFING_TIME_ZONE,
    weekday: "short",
  }).format(now) === "Sat";
}

function israelDateParts(now: Date): {
  date: string;
  weekday: string;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DAILY_BRIEFING_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    weekday: new Intl.DateTimeFormat("he-IL", {
      timeZone: DAILY_BRIEFING_TIME_ZONE,
      weekday: "long",
    }).format(now).replace(/^יום\s+/, ""),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

export function isDailyBriefingDue(
  now: Date,
  configuredHour?: string,
): boolean {
  if (isSaturdayInIsrael(now)) return false;
  const hour = configuredHour === undefined
    ? getDailyBriefingSendHour()
    : Number(configuredHour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("DAILY_BRIEFING_SEND_HOUR must be an integer from 0 to 23");
  }
  const local = israelDateParts(now);
  const minutesAfterMidnight = local.hour * 60 + local.minute;
  const earliestConfiguredMinute = Math.max(hour * 60, 6 * 60 + 30);
  return minutesAfterMidnight >= earliestConfiguredMinute &&
    minutesAfterMidnight < 10 * 60;
}

export function getDailyBriefingLocalDate(now: Date): string {
  return israelDateParts(now).date;
}

export function isProfileCreatedOnLocalDate(
  createdAt: string | null | undefined,
  localDate: string,
): boolean {
  if (typeof createdAt !== "string") return false;
  const timestamp = Date.parse(createdAt);
  if (!Number.isFinite(timestamp)) return false;
  return getDailyBriefingLocalDate(new Date(timestamp)) === localDate;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function isDailyBriefingSnapshot(value: unknown): value is DailyBriefingSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<DailyBriefingSnapshot>;
  return typeof snapshot.profileComplete === "boolean" &&
    Number.isInteger(snapshot.todayMeetings) && Number(snapshot.todayMeetings) >= 0 &&
    Number.isInteger(snapshot.pendingDocumentation) && Number(snapshot.pendingDocumentation) >= 0 &&
    Number.isInteger(snapshot.serviceUpdatesThisWeek) && Number(snapshot.serviceUpdatesThisWeek) >= 0 &&
    Number.isInteger(snapshot.homePracticePendingParents) &&
    Number(snapshot.homePracticePendingParents) >= 0;
}

function isMissingHomePracticeSchema(error: unknown): boolean {
  const code = error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code ?? "")
    : "";
  return ["42P01", "PGRST204", "PGRST205"].includes(code);
}

async function countHomePracticePendingParents(
  admin: SupabaseClient,
  therapistId: string,
  now: Date,
): Promise<number> {
  const { data: assignments, error: assignmentError } = await admin
    .from("home_practice_assignments")
    .select("id")
    .eq("therapist_id", therapistId)
    .is("revoked_at", null)
    .gt("expires_at", now.toISOString());
  if (assignmentError) {
    if (isMissingHomePracticeSchema(assignmentError)) return 0;
    throw assignmentError;
  }
  const ids = (assignments ?? []).map((row) => row.id);
  if (!ids.length) return 0;
  const { data: exercises, error: exercisesError } = await admin
    .from("home_practice_exercises")
    .select("assignment_id")
    .in("assignment_id", ids)
    .eq("is_completed", false);
  if (exercisesError) {
    if (isMissingHomePracticeSchema(exercisesError)) return 0;
    throw exercisesError;
  }
  return new Set((exercises ?? []).map((row) => row.assignment_id)).size;
}

function hebrewCount(count: number, singular: string, plural: string): string {
  const safe = safeCount(count);
  return `${safe} ${safe === 1 ? singular : plural}`;
}

export function buildDailyBriefingEmail(input: {
  snapshot: DailyBriefingSnapshot;
  unsubscribeUrl: string;
  appUrl?: string;
  localDate: string;
  includePwaReminder?: boolean;
  isPreview?: boolean;
}) {
  const appUrl = input.appUrl ?? `${documentDeliveryAppOrigin()}/`;
  const profileText = input.snapshot.profileComplete
    ? "הפרופיל המקצועי הושלם."
    : "הפרופיל המקצועי עדיין לא הושלם. אפשר להשלים אותו לאחר כניסה מאובטחת.";
  const meetingText = hebrewCount(input.snapshot.todayMeetings, "מפגש", "מפגשים");
  const pendingText = hebrewCount(
    input.snapshot.pendingDocumentation,
    "תיעוד פתוח",
    "תיעודים פתוחים",
  );
  const serviceUpdatesText = input.snapshot.serviceUpdatesThisWeek > 0
    ? `יש ${input.snapshot.serviceUpdatesThisWeek} עדכוני שירות כלליים מהשבוע באזור ההודעות.`
    : "אין עדכוני שירות כלליים חדשים מהשבוע.";
  const homePracticeText = input.snapshot.homePracticePendingParents > 0
    ? `יש ${input.snapshot.homePracticePendingParents} משפחות עם קישור תרגול פעיל שטרם סומן בו תרגול.`
    : "אין קישורי תרגול פעילים שממתינים לעדכון הורים.";
  const subject = "תקציר הבוקר שלך ב-StepUp";
  const text = appendCompactPwaReminderEmailText([
    "שלום,",
    "",
    `תקציר אישי ליום ${input.localDate}:`,
    `פרופיל: ${profileText}`,
    `היומן להיום: ${meetingText}.`,
    `תיעודים שממתינים להשלמה: ${pendingText}.`,
    homePracticeText,
    "",
    serviceUpdatesText,
    "מידע שימושי: פרטים אישיים וקליניים זמינים רק לאחר כניסה מאובטחת ל-StepUp.",
    `כניסה ל-StepUp: ${appUrl}`,
    "",
    "<!-- STEPUP_EMAIL_FOOTER -->",
    input.isPreview
      ? "הודעת בדיקה בלבד; לא נשלח תקציר אישי ולא השתנו העדפות."
      : `לביטול התקציר היומי: ${input.unsubscribeUrl}`,
    "",
    "צוות StepUp",
  ].join("\n"), input.includePwaReminder === true);
  const html = buildEmailDocument(`
    ${buildEmailBrandHeader()}
    <h1 style="margin:0 0 10px;color:#0f2744;font-size:24px;">תקציר הבוקר שלך</h1>
    <p style="margin:0 0 20px;color:#64748b;">${escapeHtml(input.localDate)} · מידע אישי עבורך</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 20px;">
      <tr><td style="padding:14px;border:1px solid #dbe7ed;background:#f8fbfc;">
        <strong>סטטוס הפרופיל</strong><br>${profileText}
      </td></tr>
      <tr><td style="padding:14px;border:1px solid #dbe7ed;border-top:0;background:#ffffff;">
        <strong>היומן להיום</strong><br>${escapeHtml(meetingText)}
      </td></tr>
      <tr><td style="padding:14px;border:1px solid #dbe7ed;border-top:0;background:#f8fbfc;">
        <strong>תיעודים שממתינים להשלמה</strong><br>${escapeHtml(pendingText)}
      </td></tr>
      <tr><td style="padding:14px;border:1px solid #dbe7ed;border-top:0;background:#ffffff;">
        <strong>תרגול בבית</strong><br>${escapeHtml(homePracticeText)}
      </td></tr>
    </table>
    <p style="margin:0 0 20px;color:#475569;font-size:14px;"><strong>עדכוני שירות כלליים</strong><br>${escapeHtml(serviceUpdatesText)}</p>
    <p style="margin:0 0 20px;color:#475569;font-size:14px;">מידע שימושי: פרטים אישיים וקליניים זמינים רק לאחר כניסה מאובטחת ל-StepUp.</p>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px auto;">
      <tr><td align="center" bgcolor="#0f766e" style="padding:13px 26px;background:#0f766e;border-radius:8px;">
        <a href="${escapeHtml(appUrl)}" style="display:block;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;">כניסה מאובטחת ל-StepUp</a>
      </td></tr>
    </table>
    <!-- STEPUP_EMAIL_FOOTER -->
    ${input.isPreview
      ? `<p style="margin:24px 0 0;font-size:13px;color:#64748b;">הודעת בדיקה בלבד; לא נשלח תקציר אישי ולא השתנו העדפות.</p>`
      : `<p style="margin:24px 0 0;font-size:13px;color:#64748b;">
          לא רוצים לקבל את התקציר היומי?
          <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#0f766e;text-decoration:underline;">לחצו כאן לביטול</a>.
          אפשר לנהל את ההעדפה גם בהגדרות הפרופיל. הודעות שירות אחרות והעדפות WhatsApp/SMS לא ישתנו.
        </p>`}
  `, { includePwaReminder: input.includePwaReminder });
  return { subject, text, html };
}

export function generateUnsubscribeToken(userId: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be configured to generate unsubscribe links");
  }
  return createHmac("sha256", secret)
    .update(`stepup-daily-briefing-unsubscribe:${userId}`)
    .digest("base64url");
}

export function hashUnsubscribeToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function buildUnsubscribeUrl(token: string): string {
  const origin = documentDeliveryAppOrigin();
  return `${origin}/api/daily-briefing-unsubscribe?token=${encodeURIComponent(token)}`;
}

function dayBoundsInIsrael(localDate: string): { start: string; end: string } {
  const toUtc = (date: string, hour: number) => {
    const [year, month, day] = date.split("-").map(Number);
    const targetAsUtc = Date.UTC(year, month - 1, day, hour);
    let guess = targetAsUtc;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const formatted = new Intl.DateTimeFormat("en-CA", {
        timeZone: DAILY_BRIEFING_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(guess));
      const parts = Object.fromEntries(formatted.map(({ type, value }) => [type, value]));
      const representedAsUtc = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
        Number(parts.second),
      );
      guess += targetAsUtc - representedAsUtc;
    }
    return new Date(guess).toISOString();
  };
  const [year, month, day] = localDate.split("-").map(Number);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  return { start: toUtc(localDate, 0), end: toUtc(nextDate, 0) };
}

function recurringMeetingCount(scheduleRows: ChildSchedule[], weekday: string): number {
  return scheduleRows.reduce((total, child) => {
    if (!Array.isArray(child.schedule)) return total;
    return total + child.schedule.filter((slot: ScheduleSlot) =>
      slot && typeof slot === "object" && slot.day === weekday,
    ).length;
  }, 0);
}

export function calculateTodayMeetingCount(
  scheduleRows: ChildSchedule[],
  occurrences: Occurrence[],
  calendarEventCount: number,
  weekday: string,
): number {
  const occurrenceBySlot = new Map<string, Occurrence>();
  for (const occurrence of occurrences) {
    occurrenceBySlot.set(`${occurrence.child_id}:${occurrence.schedule_slot_id}`, occurrence);
  }

  let recurringCount = 0;
  for (const child of scheduleRows) {
    if (!Array.isArray(child.schedule)) continue;
    for (const rawSlot of child.schedule as ScheduleSlot[]) {
      if (!rawSlot || typeof rawSlot !== "object" || rawSlot.day !== weekday) continue;
      const slotId = typeof rawSlot.occurrence_id === "string" ? rawSlot.occurrence_id : "";
      const override = slotId ? occurrenceBySlot.get(`${child.id}:${slotId}`) : undefined;
      if (!override || override.attendance_status !== "cancelled") recurringCount += 1;
      if (override) occurrenceBySlot.delete(`${child.id}:${slotId}`);
    }
  }
  const additionalOccurrences = [...occurrenceBySlot.values()]
    .filter((occurrence) => occurrence.attendance_status !== "cancelled").length;
  return safeCount(recurringCount + additionalOccurrences + calendarEventCount);
}

export async function buildTherapistBriefingSnapshot(
  admin: SupabaseClient,
  therapistId: string,
  now: Date,
): Promise<DailyBriefingSnapshot> {
  const { date, weekday } = israelDateParts(now);
  const bounds = dayBoundsInIsrael(date);
  const [profileResult, ownedChildrenResult, collaboratorsResult] = await Promise.all([
    admin.from("profiles")
      .select("profession")
      .eq("id", therapistId)
      .maybeSingle(),
    admin.from("children")
      .select("id, schedule")
      .eq("therapist_id", therapistId),
    admin.from("child_collaborators")
      .select("child_id")
      .eq("collaborator_id", therapistId),
  ]);
  const initialError = [profileResult, ownedChildrenResult, collaboratorsResult]
    .find((result) => result.error)?.error;
  if (initialError) throw initialError;

  const ownedChildren = (ownedChildrenResult.data ?? []) as ChildSchedule[];
  const sharedChildIds = [...new Set(
    ((collaboratorsResult.data ?? []) as Array<{ child_id: string }>)
      .map((row) => row.child_id)
      .filter((id) => !ownedChildren.some((child) => child.id === id)),
  )];
  const sharedChildrenResult = sharedChildIds.length
    ? await admin.from("children")
      .select("id, schedule")
      .in("id", sharedChildIds)
    : { data: [] as ChildSchedule[], error: null };
  if (sharedChildrenResult.error) throw sharedChildrenResult.error;
  const scheduleRows = [
    ...ownedChildren,
    ...((sharedChildrenResult.data ?? []) as ChildSchedule[]),
  ];
  const accessibleChildIds = [...new Set(scheduleRows.map((child) => child.id))];

  const [occurrencesResult, eventsResult, pendingResult, updatesResult, homePracticePendingParents] = await Promise.all([
    admin.from("calendar_treatment_occurrences")
      .select("child_id, schedule_slot_id, attendance_status")
      .eq("therapist_id", therapistId)
      .eq("occurrence_date", date),
    admin.from("calendar_events")
      .select("id", { count: "exact", head: true })
      .eq("therapist_id", therapistId)
      .gte("date", bounds.start)
      .lt("date", bounds.end),
    accessibleChildIds.length
      ? admin.from("sessions")
        .select("id", { count: "exact", head: true })
        .in("child_id", accessibleChildIds)
        .eq("is_locked", false)
      : Promise.resolve({ count: 0, error: null }),
    admin.from("system_messages")
      .select("id", { count: "exact", head: true })
      .eq("target_type", "all")
      .gte("created_at", new Date(now.getTime() - 7 * 24 * 60 * 60_000).toISOString()),
    countHomePracticePendingParents(admin, therapistId, now),
  ]);
  const error = [occurrencesResult, eventsResult, pendingResult, updatesResult]
    .find((result) => result.error)?.error;
  if (error) throw error;

  const todayMeetings = calculateTodayMeetingCount(
    scheduleRows,
    (occurrencesResult.data ?? []) as Occurrence[],
    eventsResult.count ?? 0,
    weekday,
  );
  return {
    profileComplete: Boolean(profileResult.data?.profession?.trim()),
    todayMeetings,
    pendingDocumentation: pendingResult.count ?? 0,
    serviceUpdatesThisWeek: updatesResult.count ?? 0,
    homePracticePendingParents,
  };
}

function validEmail(email: unknown): email is string {
  return typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function ensurePreferenceToken(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin
    .from("daily_briefing_preferences")
    .select("enabled")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (data && data.enabled === false) return null;

  const token = generateUnsubscribeToken(userId);
  const { error: upsertError } = await admin
    .from("daily_briefing_preferences")
    .upsert({
      user_id: userId,
      enabled: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id", ignoreDuplicates: true });
  if (upsertError) throw upsertError;
  const { error: tokenError } = await admin
    .from("daily_briefing_unsubscribe_tokens")
    .insert({ token_hash: hashUnsubscribeToken(token), user_id: userId });
  if (tokenError && tokenError.code !== "23505") throw tokenError;
  return token;
}

async function getOrCreateDelivery(
  admin: SupabaseClient,
  userId: string,
  localDate: string,
): Promise<DailyBriefingDelivery | null> {
  const { data: existing, error: readError } = await admin
    .from("daily_briefing_deliveries")
    .select("id, user_id, local_date, status, attempt_count, snapshot")
    .eq("user_id", userId)
    .eq("local_date", localDate)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) return existing as DailyBriefingDelivery;

  const { data, error } = await admin
    .from("daily_briefing_deliveries")
    .insert({ user_id: userId, local_date: localDate, status: "queued" })
    .select("id, user_id, local_date, status, attempt_count, snapshot")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") {
      const { data: raced, error: racedError } = await admin
        .from("daily_briefing_deliveries")
        .select("id, user_id, local_date, status, attempt_count, snapshot")
        .eq("user_id", userId)
        .eq("local_date", localDate)
        .maybeSingle();
      if (racedError) throw racedError;
      return (raced as DailyBriefingDelivery | null) ?? null;
    }
    throw error;
  }
  return (data as DailyBriefingDelivery | null) ?? null;
}

async function updateDelivery(
  admin: SupabaseClient,
  deliveryId: string,
  values: Record<string, unknown>,
) {
  const { error } = await admin
    .from("daily_briefing_deliveries")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", deliveryId);
  if (error) throw error;
}

async function processDelivery(
  admin: SupabaseClient,
  profile: TherapistProfile,
  delivery: DailyBriefingDelivery,
  now: Date,
  includePwaReminder: boolean,
): Promise<void> {
  if (delivery.status === "sent" || delivery.status === "failed") return;
  const pref = await admin
    .from("daily_briefing_preferences")
    .select("enabled")
    .eq("user_id", profile.id)
    .maybeSingle();
  if (pref.error) throw pref.error;
  if (pref.data?.enabled === false) {
    await updateDelivery(admin, delivery.id, { status: "failed", last_error: "recipient_unsubscribed" });
    return;
  }
  if (!validEmail(profile.email)) {
    await updateDelivery(admin, delivery.id, { status: "failed", last_error: "invalid_recipient_email" });
    return;
  }
  if (isEmailDeliveryDisabled()) {
    await updateDelivery(admin, delivery.id, { status: "failed", last_error: "email_delivery_disabled" });
    return;
  }
  if (!process.env.MAIL_FROM) {
    await updateDelivery(admin, delivery.id, { status: "failed", last_error: "missing_mail_from" });
    logger.error({ deliveryId: delivery.id }, "[daily-briefing] MAIL_FROM is not configured");
    return;
  }
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    await updateDelivery(admin, delivery.id, {
      status: "failed",
      last_error: "missing_unsubscribe_signing_secret",
    });
    logger.error({ deliveryId: delivery.id }, "[daily-briefing] unsubscribe signing secret is not configured");
    return;
  }

  const claimed = await admin
    .from("daily_briefing_deliveries")
    .update({
      status: "sending",
      attempt_count: delivery.attempt_count + 1,
      updated_at: now.toISOString(),
      last_error: null,
    })
    .eq("id", delivery.id)
    .eq("status", delivery.status)
    .select("id")
    .maybeSingle();
  if (claimed.error) throw claimed.error;
  if (!claimed.data) return;

  const token = await ensurePreferenceToken(admin, profile.id);
  if (!token) {
    await updateDelivery(admin, delivery.id, { status: "failed", last_error: "recipient_unsubscribed" });
    return;
  }

  try {
    const snapshot = isDailyBriefingSnapshot(delivery.snapshot)
      ? delivery.snapshot
      : await buildTherapistBriefingSnapshot(admin, profile.id, now);
    const latestPreference = await admin
      .from("daily_briefing_preferences")
      .select("enabled")
      .eq("user_id", profile.id)
      .maybeSingle();
    if (latestPreference.error) throw latestPreference.error;
    if (latestPreference.data?.enabled === false) {
      await updateDelivery(admin, delivery.id, { status: "failed", last_error: "recipient_unsubscribed" });
      return;
    }
    if (!isDailyBriefingSnapshot(delivery.snapshot)) {
      await updateDelivery(admin, delivery.id, { snapshot });
      delivery.snapshot = snapshot;
    }
    const mail = buildDailyBriefingEmail({
      snapshot,
      unsubscribeUrl: buildUnsubscribeUrl(token),
      localDate: delivery.local_date,
      includePwaReminder,
    });
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: { "Idempotency-Key": `daily-briefing/${profile.id}/${delivery.local_date}` },
      body: {
        from: process.env.MAIL_FROM,
        to: [profile.email],
        ...mail,
      },
    });
    if (!response.ok) throw new Error(`email provider status ${response.status}`);
    await updateDelivery(admin, delivery.id, {
      status: "sent",
      sent_at: new Date().toISOString(),
      last_error: null,
    });
    logger.info({ deliveryId: delivery.id, localDate: delivery.local_date }, "[daily-briefing] sent");
  } catch (error) {
    const attemptCount = delivery.attempt_count + 1;
    const failed = attemptCount >= MAX_SEND_ATTEMPTS;
    const delayMinutes = attemptCount === 1 ? 5 : 30;
    await updateDelivery(admin, delivery.id, {
      status: failed ? "failed" : "queued",
      next_attempt_at: new Date(now.getTime() + delayMinutes * 60_000).toISOString(),
      last_error: "provider_or_snapshot_failure",
    });
    logger.error(
      { err: error, deliveryId: delivery.id, attemptCount, retryScheduled: !failed },
      "[daily-briefing] delivery failed",
    );
  }
}

export async function runDailyTherapistBriefings(
  admin: SupabaseClient,
  now = new Date(),
): Promise<
  | { considered: number; processed: number }
  | { considered: 0; processed: 0; skipped: true; reason: "saturday_disabled" }
> {
  if (isSaturdayInIsrael(now)) {
    return { considered: 0, processed: 0, skipped: true, reason: "saturday_disabled" };
  }
  if (!isDailyBriefingDue(now)) return { considered: 0, processed: 0 };
  const localDate = getDailyBriefingLocalDate(now);
  const eligible: TherapistProfile[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data: profiles, error } = await admin
      .from("profiles")
      .select("id, email, profession, subscription_status, organization_role, is_admin, created_at")
      .eq("is_admin", false)
      .in("subscription_status", ["free", "active", "small", "pro", "clinic"])
      .range(offset, offset + 499);
    if (error) throw error;
    const page = (profiles ?? []) as TherapistProfile[];
    eligible.push(...page.filter((profile) =>
    profile.is_admin !== true &&
    profile.organization_role !== "manager" &&
      validEmail(profile.email),
    ));
    if (page.length < 500) break;
  }

  const candidateIds = eligible.map((profile) => profile.id);
  const verifiedAuthEmails = await getVerifiedAuthUserEmailsById(candidateIds, admin);
  const verifiedUserIds = new Set(verifiedAuthEmails.keys());
  const verifiedEligible = eligible.filter((profile) =>
    verifiedAuthEmails.get(profile.id) === profile.email?.trim().toLowerCase(),
  );
  const pwaReminderEligibleIds = await getPwaReminderEligibleUserIds(candidateIds, {
    admin,
    verifiedUserIds,
  });

  let disabledUserIds = new Set<string>();
  for (let offset = 0; offset < verifiedEligible.length; offset += 500) {
    const ids = verifiedEligible.slice(offset, offset + 500).map((profile) => profile.id);
    const { data: preferences, error: preferenceError } = await admin
      .from("daily_briefing_preferences")
      .select("user_id")
      .in("user_id", ids)
      .eq("enabled", false);
    if (preferenceError) throw preferenceError;
    disabledUserIds = new Set([
      ...disabledUserIds,
      ...(preferences ?? []).map((row: { user_id: string }) => row.user_id),
    ]);
  }
  let processed = 0;
  for (const profile of verifiedEligible) {
    if (
      disabledUserIds.has(profile.id) ||
      isProfileCreatedOnLocalDate(profile.created_at, localDate)
    ) continue;
    try {
      const delivery = await getOrCreateDelivery(admin, profile.id, localDate);
      if (!delivery) continue;
      if (delivery.status === "sending") {
        const { data: current, error: currentError } = await admin
          .from("daily_briefing_deliveries")
          .select("updated_at")
          .eq("id", delivery.id)
          .maybeSingle();
        if (currentError) throw currentError;
        const staleAt = Date.parse(current?.updated_at ?? "");
        if (!Number.isFinite(staleAt) || now.getTime() - staleAt < SENDING_STALE_AFTER_MS) continue;
        await updateDelivery(admin, delivery.id, { status: "queued" });
        delivery.status = "queued";
      }
      if (delivery.status === "queued" && delivery.attempt_count > 0) {
        const { data: retry, error: retryError } = await admin
          .from("daily_briefing_deliveries")
          .select("next_attempt_at")
          .eq("id", delivery.id)
          .maybeSingle();
        if (retryError) throw retryError;
        const dueAt = Date.parse(retry?.next_attempt_at ?? "");
        if (Number.isFinite(dueAt) && dueAt > now.getTime()) continue;
      }
      await processDelivery(
        admin,
        profile,
        delivery,
        now,
        pwaReminderEligibleIds.has(profile.id),
      );
      processed += 1;
    } catch (error) {
      logger.error({ err: error, userId: profile.id, localDate }, "[daily-briefing] recipient processing failed");
    }
  }
  return { considered: verifiedEligible.length, processed };
}

export function createDailyBriefingUnsubscribePage(input: {
  token?: string;
  completed?: boolean;
}) {
  const title = input.completed ? "התקציר היומי בוטל" : "ביטול התקציר היומי";
  const content = input.completed
    ? `<h1 style="color:#0f2744;">התקציר היומי בוטל</h1><p>לא נשלח אליך עוד את התקציר היומי. הודעות שירות אחרות והעדפות WhatsApp/SMS לא השתנו.</p>`
    : `<h1 style="color:#0f2744;">ביטול התקציר היומי</h1><p>אישור הביטול יפסיק את התקצירים היומיים בלבד. הודעות שירות אחרות והעדפות WhatsApp/SMS לא ישתנו.</p>
      <form method="post" action="${escapeHtml(`${documentDeliveryAppOrigin()}/api/daily-briefing-unsubscribe`)}" dir="rtl">
        <input type="hidden" name="token" value="${escapeHtml(input.token ?? "")}">
        <button type="submit" style="border:0;border-radius:8px;background:#0f766e;color:#fff;font-size:16px;font-weight:bold;padding:13px 24px;cursor:pointer;">אישור ביטול התקציר</button>
      </form>`;
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="margin:0;padding:24px;background:#eef4f7;font-family:Arial,'Noto Sans Hebrew',sans-serif;color:#172033;"><main style="max-width:560px;margin:0 auto;padding:28px;background:#fff;text-align:right;">${buildEmailBrandHeader()}${content}</main></body></html>`;
}
