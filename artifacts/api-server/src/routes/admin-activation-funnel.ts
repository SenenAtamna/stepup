import { Router, type IRouter } from "express";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { getAdminAuthenticatedContext, requireAdmin } from "../middleware/auth";

const router: IRouter = Router();
const PAGE_SIZE = 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

type ProfileRow = {
  id: string;
  created_at: string | null;
  is_admin?: boolean | null;
};

type ActivityRow = {
  therapist_id: string | null;
  created_at: string | null;
};

type ChildActivityRow = ActivityRow & {
  id: string;
};

type SessionActivityRow = {
  child_id: string | null;
  created_at: string | null;
};

export type ActivationFunnelCounts = {
  registeredUsers: number;
  addedChildUsers: number;
  documentedTreatmentUsers: number;
  eligibleForSevenDayReturnUsers: number;
  returnedAfterSevenDaysUsers: number;
};

function validTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

/**
 * Returns aggregate counts only. User IDs are used transiently for joins and
 * are never included in the returned value.
 */
export function calculateActivationFunnelCounts(
  profiles: readonly ProfileRow[],
  children: readonly ChildActivityRow[],
  sessions: readonly SessionActivityRow[],
  calendarEvents: readonly ActivityRow[],
  now = new Date(),
): ActivationFunnelCounts {
  const users = new Map(
    profiles
      .filter((profile) => profile.id && profile.is_admin !== true)
      .map((profile) => [profile.id, profile]),
  );
  const childUsers = new Set(
    children
      .map((row) => row.therapist_id)
      .filter((userId): userId is string => Boolean(userId && users.has(userId))),
  );
  const therapistByChildId = new Map(
    children.map((child) => [child.id, child.therapist_id]),
  );
  const sessionActivities = sessions.flatMap((session) => {
    const therapistId = session.child_id
      ? therapistByChildId.get(session.child_id)
      : null;
    return therapistId
      ? [{ therapist_id: therapistId, created_at: session.created_at }]
      : [];
  });
  const sessionUsers = new Set(
    sessionActivities
      .map((row) => row.therapist_id)
      .filter((userId): userId is string => Boolean(userId && childUsers.has(userId))),
  );
  const cutoff = now.getTime() - SEVEN_DAYS_MS;
  const eligibleUserTimes = new Map(
    [...users.entries()].flatMap(([userId, profile]) => {
      const registeredAt = validTime(profile.created_at);
      return registeredAt !== null && registeredAt <= cutoff
        ? [[userId, registeredAt] as const]
        : [];
    }),
  );
  const activityRows = [...children, ...sessionActivities, ...calendarEvents];
  const activityTimesByUser = new Map<string, number[]>();
  for (const row of activityRows) {
    const userId = row.therapist_id;
    if (!userId || !sessionUsers.has(userId)) continue;
    const activityAt = validTime(row.created_at);
    if (activityAt === null || activityAt > now.getTime()) continue;
    const times = activityTimesByUser.get(userId) ?? [];
    times.push(activityAt);
    activityTimesByUser.set(userId, times);
  }
  const returnedUsers = new Set<string>();
  for (const [userId, registeredAt] of eligibleUserTimes) {
    const times = activityTimesByUser.get(userId) ?? [];
    const activeDuringFirstWeek = times.some(
      (time) => time >= registeredAt && time < registeredAt + SEVEN_DAYS_MS,
    );
    const activeAfterFirstWeek = times.some(
      (time) => time >= registeredAt + SEVEN_DAYS_MS,
    );
    if (activeDuringFirstWeek && activeAfterFirstWeek) returnedUsers.add(userId);
  }

  return {
    registeredUsers: users.size,
    addedChildUsers: childUsers.size,
    documentedTreatmentUsers: sessionUsers.size,
    eligibleForSevenDayReturnUsers: eligibleUserTimes.size,
    returnedAfterSevenDaysUsers: returnedUsers.size,
  };
}

async function readAllRows<T>(
  loadPage: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: unknown;
  }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await loadPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

router.get("/admin/activation-funnel", requireAdmin, async (req, res) => {
  try {
    const { admin } = getAdminAuthenticatedContext(req);
    const [profiles, children, sessions, calendarEvents] = await Promise.all([
      readAllRows<ProfileRow>((from, to) =>
        admin.from("profiles").select("id, created_at, is_admin").range(from, to),
      ),
      readAllRows<ChildActivityRow>((from, to) =>
        admin.from("children").select("id, therapist_id, created_at").range(from, to),
      ),
      readAllRows<SessionActivityRow>((from, to) =>
        admin.from("sessions").select("child_id, created_at").range(from, to),
      ),
      readAllRows<ActivityRow>((from, to) =>
        admin.from("calendar_events").select("therapist_id, created_at").range(from, to),
      ),
    ]);

    res
      .status(200)
      .set("Cache-Control", "no-store")
      .json({
        counts: calculateActivationFunnelCounts(
          profiles,
          children,
          sessions,
          calendarEvents,
        ),
        sevenDayReturnDefinition:
          "חזרה לאחר שבעה ימים נספרת למשתמש/ת שתיעד/ה לפחות טיפול אחד, הייתה לו/ה פעילות בשבעת הימים הראשונים לאחר ההרשמה, ונרשמה פעילות נוספת בתיק, בתיעוד או ביומן לאחר שחלפו שבעה ימים. הספירה כוללת רק משתמשים שנרשמו לפני שבעה ימים לפחות.",
      });
  } catch (error) {
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    const errorCode =
      error && typeof error === "object" && "code" in error &&
      typeof error.code === "string"
        ? error.code
        : "activation_funnel_load_failed";
    req.log?.error({ errorCode }, "Admin activation funnel could not be loaded");
    res.status(500).json({ error: "לא ניתן לטעון את משפך ההפעלה כרגע" });
  }
});

export default router;
