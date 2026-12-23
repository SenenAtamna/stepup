import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { logger } from "./logger";

const PROFILE_BATCH_SIZE = 200;
const AUTH_USER_PAGE_SIZE = 1_000;
const AUTH_USER_MAX_PAGES = 100;

type PwaReminderProfile = {
  id: string;
  email: string | null;
  is_admin: boolean | null;
  profession: string | null;
  pwa_installed_at: string | null;
  pwa_last_standalone_at: string | null;
};

type PwaReminderOptions = {
  admin?: SupabaseClient;
  verifiedUserIds?: ReadonlySet<string>;
};

let cachedAdminClient: SupabaseClient | undefined;

function adminClient(): SupabaseClient {
  if (cachedAdminClient) return cachedAdminClient;
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new Error("pwa_reminder_storage_unavailable");
  }
  cachedAdminClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdminClient;
}

function isActiveVerifiedUser(user: {
  id: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  banned_until?: string | null;
  deleted_at?: string | null;
}): boolean {
  if (!(user.email_confirmed_at || user.confirmed_at) || user.deleted_at) {
    return false;
  }
  if (user.banned_until) {
    const bannedUntil = Date.parse(user.banned_until);
    if (!Number.isFinite(bannedUntil) || bannedUntil > Date.now()) return false;
  }
  return true;
}

async function findVerifiedAuthUsers(
  admin: SupabaseClient,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const requestedIds = new Set(userIds.filter((id) => typeof id === "string" && id.length > 0));
  const verifiedEmailsById = new Map<string, string>();
  if (requestedIds.size === 0) return verifiedEmailsById;

  if (requestedIds.size === 1) {
    const userId = [...requestedIds][0];
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) throw error;
    if (
      data.user?.id === userId &&
      data.user.email &&
      isActiveVerifiedUser(data.user)
    ) {
      verifiedEmailsById.set(userId, data.user.email.trim().toLowerCase());
    }
    return verifiedEmailsById;
  }

  for (let page = 1; page <= AUTH_USER_MAX_PAGES; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: AUTH_USER_PAGE_SIZE,
    });
    if (error) throw error;
    const users = data.users ?? [];
    for (const user of users) {
      if (requestedIds.has(user.id) && user.email && isActiveVerifiedUser(user)) {
        verifiedEmailsById.set(user.id, user.email.trim().toLowerCase());
      }
    }
    if (
      users.length < AUTH_USER_PAGE_SIZE ||
      verifiedEmailsById.size === requestedIds.size
    ) {
      return verifiedEmailsById;
    }
  }
  return verifiedEmailsById;
}

function logLookupFailure(): void {
  logger.warn(
    { code: "pwa_reminder_eligibility_unavailable" },
    "PWA reminder eligibility lookup failed; reminder omitted",
  );
}

export async function getVerifiedAuthUserIds(
  userIds: readonly string[],
  adminOverride?: SupabaseClient,
): Promise<Set<string>> {
  const verifiedUsers = await getVerifiedAuthUserEmailsById(userIds, adminOverride);
  return new Set(verifiedUsers.keys());
}

export async function getVerifiedAuthUserEmailsById(
  userIds: readonly string[],
  adminOverride?: SupabaseClient,
): Promise<Map<string, string>> {
  try {
    if (!adminOverride && process.env.NODE_ENV === "test") return new Map();
    const ids = [...new Set(userIds.filter((id) => typeof id === "string" && id.length > 0))];
    if (ids.length === 0) return new Map();
    return await findVerifiedAuthUsers(adminOverride ?? adminClient(), ids);
  } catch {
    logLookupFailure();
    return new Map();
  }
}

export async function getPwaReminderEligibleUserIds(
  userIds: readonly string[],
  options: PwaReminderOptions = {},
): Promise<Set<string>> {
  try {
    if (!options.admin && process.env.NODE_ENV === "test") return new Set();
    const ids = [...new Set(userIds.filter((id) => typeof id === "string" && id.length > 0))];
    if (ids.length === 0) return new Set();
    const admin = options.admin ?? adminClient();
    const verifiedAuthEmails = options.verifiedUserIds
      ? null
      : await findVerifiedAuthUsers(admin, ids);
    const verifiedUserIds = options.verifiedUserIds ??
      new Set(verifiedAuthEmails?.keys() ?? []);
    if (verifiedUserIds.size === 0) return new Set();

    const eligible = new Set<string>();
    for (let offset = 0; offset < ids.length; offset += PROFILE_BATCH_SIZE) {
      const chunk = ids.slice(offset, offset + PROFILE_BATCH_SIZE);
      const { data, error } = await admin
        .from("profiles")
        .select("id, email, is_admin, profession, pwa_installed_at, pwa_last_standalone_at")
        .in("id", chunk);
      if (error) throw error;

      for (const profile of (data ?? []) as PwaReminderProfile[]) {
        if (
          verifiedUserIds.has(profile.id) &&
          (
            options.verifiedUserIds !== undefined ||
            verifiedAuthEmails?.get(profile.id) === profile.email?.trim().toLowerCase()
          ) &&
          profile.is_admin !== true &&
          Boolean(profile.profession?.trim()) &&
          profile.pwa_installed_at == null &&
          profile.pwa_last_standalone_at == null
        ) {
          eligible.add(profile.id);
        }
      }
    }
    return eligible;
  } catch {
    logLookupFailure();
    return new Set();
  }
}

export async function shouldIncludePwaReminderForUser(
  userId?: string | null,
  adminOverride?: SupabaseClient,
): Promise<boolean> {
  if (typeof userId !== "string" || !userId.trim()) return false;
  try {
    const eligibleIds = await getPwaReminderEligibleUserIds([userId], {
      admin: adminOverride,
    });
    return eligibleIds.has(userId);
  } catch {
    logLookupFailure();
    return false;
  }
}
