import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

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

function makeClients(authHeader: string): {
  caller: SupabaseClient;
  admin: SupabaseClient;
} {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error("missing supabase env");
  }

  return {
    caller: createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    admin: createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

const router: IRouter = Router();

/**
 * POST /api/admin/therapist-child-counts
 *
 * Returns aggregate counts only. The browser must never read another
 * therapist's clinical rows just to render an admin screen.
 */
router.post("/admin/therapist-child-counts", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const { caller, admin } = makeClients(authHeader);
    const {
      data: { user: callerUser },
      error: callerError,
    } = await caller.auth.getUser();

    if (callerError || !callerUser) {
      return res.status(401).json({ error: "Invalid session" });
    }

    const { data: callerProfile, error: profileError } = await admin
      .from("profiles")
      .select("is_admin")
      .eq("id", callerUser.id)
      .maybeSingle();

    if (profileError) {
      if (isDbConnectionError(profileError)) {
        return res
          .status(503)
          .json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      }
      return res.status(500).json({ error: "לא ניתן לאמת הרשאות מנהל" });
    }

    if (!callerProfile?.is_admin) {
      return res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
    }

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
  } catch (err: any) {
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
