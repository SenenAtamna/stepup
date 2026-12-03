import { Router, type IRouter } from "express";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { getAdminAuthenticatedContext, requireAdmin } from "../middleware/auth";

type ChildOwnerRow = {
  therapist_id: string | null;
};

export type TherapistChildCount = {
  therapist_id: string;
  child_count: number;
};

/**
 * Count children by their current owner. Collaborators are intentionally not
 * involved: children.therapist_id is the single source of ownership, so a
 * shared child is counted exactly once.
 */
export function countChildrenByTherapist(
  rows: ChildOwnerRow[],
): TherapistChildCount[] {
  const counts = new Map<string, number>();

  for (const row of rows) {
    if (!row.therapist_id) continue;
    counts.set(row.therapist_id, (counts.get(row.therapist_id) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort(([firstId], [secondId]) => firstId.localeCompare(secondId))
    .map(([therapist_id, child_count]) => ({ therapist_id, child_count }));
}

const router: IRouter = Router();

/**
 * POST /api/admin/therapist-child-counts
 *
 * Returns aggregate counts only. The browser must never read another
 * therapist's clinical rows just to render an admin screen.
 */
router.post("/admin/therapist-child-counts", requireAdmin, async (req, res) => {
  try {
    const { admin } = getAdminAuthenticatedContext(req);

    const { data: childOwners, error: childrenError } = await admin
      .from("children")
      .select("therapist_id");

    if (childrenError) {
      if (isDbConnectionError(childrenError)) {
        return res
          .status(503)
          .json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      }
      console.error(
        "[admin-child-counts] failed to load child owners:",
        childrenError.message,
      );
      return res.status(500).json({ error: "לא ניתן לטעון את ספירת המטופלים" });
    }

    return res.status(200).json({
      counts: countChildrenByTherapist((childOwners ?? []) as ChildOwnerRow[]),
    });
  } catch (err: unknown) {
    console.error("[admin-child-counts] unexpected error:", err);
    if (isDbConnectionError(err)) {
      return res
        .status(503)
        .json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "לא ניתן לטעון את ספירת המטופלים" });
  }
});

export default router;
