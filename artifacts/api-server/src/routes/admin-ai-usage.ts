import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

function clients(authHeader?: string): {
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
      global: { headers: authHeader ? { Authorization: authHeader } : {} },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    admin: createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

async function requireAdmin(
  caller: SupabaseClient,
  admin: SupabaseClient,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const {
    data: { user },
  } = await caller.auth.getUser();
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };

  const { data: profile, error } = await admin
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (!profile?.is_admin) {
    return { ok: false, status: 403, error: "הפעולה מותרת למנהלים בלבד" };
  }
  return { ok: true };
}

router.post("/admin/ai-usage", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const { caller, admin } = clients(authHeader);
    const gate = await requireAdmin(caller, admin);
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }
    const therapistId =
      typeof req.body?.therapistId === "string" && req.body.therapistId.trim().length > 0
        ? req.body.therapistId.trim()
        : null;

    const aggregateRows: any[] = [];
    for (let offset = 0; ; offset += 1000) {
      let aggregateQuery = admin
        .from("ai_usage_events")
        .select(
          "therapist_id, job_id, task_type, model, input_tokens, output_tokens, total_tokens, estimated_cost_usd",
        )
        .order("created_at", { ascending: true })
        .range(offset, offset + 999);
      if (therapistId) aggregateQuery = aggregateQuery.eq("therapist_id", therapistId);
      const { data: page, error: allEventsError } = await aggregateQuery;
      if (allEventsError) throw allEventsError;
      aggregateRows.push(...(page ?? []));
      if (!page || page.length < 1000) break;
    }

    let recentQuery = admin
      .from("ai_usage_events")
      .select(
        "id, therapist_id, child_id, job_id, task_type, model, attempt, input_tokens, output_tokens, total_tokens, estimated_cost_usd, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (therapistId) recentQuery = recentQuery.eq("therapist_id", therapistId);
    const { data: recentEvents, error: recentEventsError } = await recentQuery;
    if (recentEventsError) throw recentEventsError;

    const rows = recentEvents ?? [];
    const therapistIds = [
      ...new Set(
        [...aggregateRows, ...rows].map((row: any) => row.therapist_id).filter(Boolean),
      ),
    ];
    const childIds = [...new Set(rows.map((row: any) => row.child_id).filter(Boolean))];

    const [profilesResult, childrenResult] = await Promise.all([
      therapistIds.length
        ? admin.from("profiles").select("id, full_name, email").in("id", therapistIds)
        : Promise.resolve({ data: [], error: null }),
      childIds.length
        ? admin.from("children").select("id, name").in("id", childIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (childrenResult.error) throw childrenResult.error;

    const profiles = new Map((profilesResult.data ?? []).map((profile: any) => [profile.id, profile]));
    const children = new Map((childrenResult.data ?? []).map((child: any) => [child.id, child]));
    const normalizedEvents = rows.map((row: any) => ({
      ...row,
      estimated_cost_usd:
        row.estimated_cost_usd === null || row.estimated_cost_usd === undefined
          ? null
          : Number(row.estimated_cost_usd),
      therapist: profiles.get(row.therapist_id) ?? null,
      child: children.get(row.child_id) ?? null,
    }));

    const totalCostUsd = aggregateRows.reduce(
      (sum: number, row: any) => sum + (Number(row.estimated_cost_usd) || 0),
      0,
    );
    const totalInputTokens = aggregateRows.reduce(
      (sum: number, row: any) => sum + (Number(row.input_tokens) || 0),
      0,
    );
    const totalOutputTokens = aggregateRows.reduce(
      (sum: number, row: any) => sum + (Number(row.output_tokens) || 0),
      0,
    );
    const iepJobIds = new Set(
      aggregateRows
        .filter((row: any) => row.task_type === "initial_iep" && row.job_id)
        .map((row: any) => row.job_id),
    );
    const unknownCostCount = aggregateRows.filter(
      (row: any) => row.estimated_cost_usd === null,
    ).length;
    const aggregateBy = (key: "model" | "task_type") => {
      const buckets = new Map<string, any>();
      for (const row of aggregateRows) {
        const bucketKey = row[key] || "unknown";
        const bucket = buckets.get(bucketKey) || {
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          costUsd: 0,
        };
        bucket.calls += 1;
        bucket.inputTokens += Number(row.input_tokens) || 0;
        bucket.outputTokens += Number(row.output_tokens) || 0;
        bucket.totalTokens += Number(row.total_tokens) || 0;
        bucket.costUsd += Number(row.estimated_cost_usd) || 0;
        buckets.set(bucketKey, bucket);
      }
      return Object.fromEntries(
        [...buckets.entries()].map(([name, bucket]) => [
          name,
          { ...bucket, costUsd: Number(bucket.costUsd.toFixed(8)) },
        ]),
      );
    };
    const therapistsById = new Map<string, any>();
    for (const row of aggregateRows) {
      const therapistId = row.therapist_id || "unknown";
      const bucket = therapistsById.get(therapistId) || {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        unknownCostCount: 0,
        jobIds: new Set<string>(),
      };
      bucket.calls += 1;
      bucket.inputTokens += Number(row.input_tokens) || 0;
      bucket.outputTokens += Number(row.output_tokens) || 0;
      bucket.totalTokens += Number(row.total_tokens) || 0;
      bucket.costUsd += Number(row.estimated_cost_usd) || 0;
      if (row.estimated_cost_usd === null) bucket.unknownCostCount += 1;
      if (row.task_type === "initial_iep" && row.job_id) {
        bucket.jobIds.add(row.job_id);
      }
      therapistsById.set(therapistId, bucket);
    }
    const byTherapist = [...therapistsById.entries()]
      .map(([therapistId, bucket]) => {
        const profile = therapistId === "unknown" ? null : profiles.get(therapistId);
        return {
          therapistId: therapistId === "unknown" ? null : therapistId,
          therapistName: profile?.full_name || null,
          therapistEmail: profile?.email || null,
          calls: bucket.calls,
          generationCount: bucket.jobIds.size,
          inputTokens: bucket.inputTokens,
          outputTokens: bucket.outputTokens,
          totalTokens: bucket.totalTokens,
          costUsd: Number(bucket.costUsd.toFixed(8)),
          unknownCostCount: bucket.unknownCostCount,
        };
      })
      .sort((a, b) => b.costUsd - a.costUsd);

    res.status(200).set("Cache-Control", "no-store").json({
      summary: {
        eventCount: aggregateRows.length,
        generationCount: iepJobIds.size,
        totalCostUsd: Number(totalCostUsd.toFixed(8)),
        totalInputTokens,
        totalOutputTokens,
        totalTokens: aggregateRows.reduce(
          (sum: number, row: any) => sum + (Number(row.total_tokens) || 0),
          0,
        ),
        unknownCostCount,
        byModel: aggregateBy("model"),
        byType: aggregateBy("task_type"),
        byTherapist,
      },
      events: normalizedEvents,
    });
  } catch (error: any) {
    console.error("[admin-ai-usage] failed:", error?.message || error);
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לטעון את נתוני השימוש ב-AI" });
  }
});

export default router;
