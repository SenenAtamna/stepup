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

type PlanActivityRow = {
  child_id: string | null;
  therapist_id: string | null;
  created_at: string | null;
  scope?: string | null;
};

type IepActivityRow = {
  child_id: string | null;
  therapist_id: string | null;
  created_at: string | null;
  type: string | null;
};

export type ActivationFunnelCounts = {
  registeredUsers: number;
  addedChildUsers: number;
  documentedTreatmentUsers: number;
  createdFirstPlanUsers: number;
  eligibleForSevenDayReturnUsers: number;
  returnedAfterSevenDaysUsers: number;
  medianMinutesToFirstChild: number | null;
  medianMinutesToFirstPlan: number | null;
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
  plans: readonly PlanActivityRow[] = [],
  iepReports: readonly IepActivityRow[] = [],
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
  const firstChildAtByUser = new Map<string, number>();
  for (const child of children) {
    const userId = child.therapist_id;
    const createdAt = validTime(child.created_at);
    const registeredAt = validTime(users.get(userId || "")?.created_at);
    if (
      !userId ||
      !users.has(userId) ||
      createdAt === null ||
      registeredAt === null ||
      createdAt < registeredAt ||
      createdAt > now.getTime()
    ) continue;
    const current = firstChildAtByUser.get(userId);
    if (current === undefined || createdAt < current) firstChildAtByUser.set(userId, createdAt);
  }
  const firstPlanAtByUser = new Map<string, number>();
  const childPlanRecords = [
    ...plans.filter((plan) => plan.scope === "private"),
    ...iepReports.filter((report) => report.type === "iep"),
  ];
  for (const plan of childPlanRecords) {
    const ownerId = plan.child_id ? therapistByChildId.get(plan.child_id) : null;
    const createdAt = validTime(plan.created_at);
    const registeredAt = validTime(users.get(ownerId || "")?.created_at);
    if (
      !ownerId ||
      plan.therapist_id !== ownerId ||
      !users.has(ownerId) ||
      createdAt === null ||
      registeredAt === null ||
      createdAt < registeredAt ||
      createdAt > now.getTime()
    ) continue;
    const current = firstPlanAtByUser.get(ownerId);
    if (current === undefined || createdAt < current) firstPlanAtByUser.set(ownerId, createdAt);
  }
  const medianMinutes = (timestamps: readonly number[]): number | null => {
    if (timestamps.length === 0) return null;
    const ordered = [...timestamps].sort((left, right) => left - right);
    const middle = Math.floor(ordered.length / 2);
    const median = ordered.length % 2 === 1
      ? ordered[middle]
      : (ordered[middle - 1] + ordered[middle]) / 2;
    return Math.floor(median / 60_000);
  };
  const elapsedTo = (milestones: ReadonlyMap<string, number>) =>
    [...milestones.entries()].flatMap(([userId, milestoneAt]) => {
      const registeredAt = validTime(users.get(userId)?.created_at);
      if (registeredAt === null || milestoneAt < registeredAt) return [];
      return [milestoneAt - registeredAt];
    });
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
    createdFirstPlanUsers: firstPlanAtByUser.size,
    eligibleForSevenDayReturnUsers: eligibleUserTimes.size,
    returnedAfterSevenDaysUsers: returnedUsers.size,
    medianMinutesToFirstChild: medianMinutes(elapsedTo(firstChildAtByUser)),
    medianMinutesToFirstPlan: medianMinutes(elapsedTo(firstPlanAtByUser)),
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
    const [profiles, children, sessions, calendarEvents, plans, iepReports] = await Promise.all([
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
      readAllRows<PlanActivityRow>((from, to) =>
        admin.from("annual_work_plans")
          .select("child_id, therapist_id, created_at, scope")
          .eq("scope", "private")
          .range(from, to),
      ),
      readAllRows<IepActivityRow>((from, to) =>
        admin.from("ai_reports")
          .select("child_id, therapist_id, created_at, type")
          .eq("type", "iep")
          .range(from, to),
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
          undefined,
          plans,
          iepReports,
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
