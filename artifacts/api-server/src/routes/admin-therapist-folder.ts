import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

function clients(authHeader: string) {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !anonKey || !serviceRoleKey) throw new Error("missing supabase env");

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

function sumUsage(rows: any[]) {
  const byModel = new Map<string, any>();
  const byType = new Map<string, any>();
  const jobIds = new Set<string>();

  for (const row of rows) {
    if (row.task_type === "initial_iep" && row.job_id) jobIds.add(row.job_id);
    for (const [key, name] of [
      ["model", row.model || "unknown"],
      ["task_type", row.task_type || "unknown"],
    ] as const) {
      const map = key === "model" ? byModel : byType;
      const bucket = map.get(name) || {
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
      map.set(name, bucket);
    }
  }

  const normalize = (map: Map<string, any>) =>
    Object.fromEntries(
      [...map.entries()].map(([name, bucket]) => [
        name,
        { ...bucket, costUsd: Number(bucket.costUsd.toFixed(8)) },
      ]),
    );

  return {
    eventCount: rows.length,
    generationCount: jobIds.size,
    totalCostUsd: Number(
      rows.reduce((sum, row) => sum + (Number(row.estimated_cost_usd) || 0), 0).toFixed(8),
    ),
    totalInputTokens: rows.reduce((sum, row) => sum + (Number(row.input_tokens) || 0), 0),
    totalOutputTokens: rows.reduce((sum, row) => sum + (Number(row.output_tokens) || 0), 0),
    totalTokens: rows.reduce((sum, row) => sum + (Number(row.total_tokens) || 0), 0),
    unknownCostCount: rows.filter((row) => row.estimated_cost_usd === null).length,
    byModel: normalize(byModel),
    byType: normalize(byType),
  };
}

router.post("/admin/therapist-folder", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const therapistId = req.body?.therapistId;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (typeof therapistId !== "string" || !therapistId.trim()) {
      res.status(400).json({ error: "חסר מזהה מטפל/ת" });
      return;
    }

    const { caller, admin } = clients(authHeader);
    const {
      data: { user },
      error: authError,
    } = await caller.auth.getUser();
    if (authError || !user) {
      res.status(401).json({ error: "Invalid session" });
      return;
    }

    const { data: callerProfile, error: callerProfileError } = await admin
      .from("profiles")
      .select("is_admin")
      .eq("id", user.id)
      .maybeSingle();
    if (callerProfileError) throw callerProfileError;
    if (!callerProfile?.is_admin) {
      res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
      return;
    }

    const [
      profileResult,
      childrenResult,
      billingResult,
      usageResult,
    ] = await Promise.all([
      admin
        .from("profiles")
        .select(
          "id, full_name, id_number, birth_date, profession, license_number, institution, email, phone, organization_id, subscription_status, subscription_expires_at, payment_exempt, payment_exempt_reason, payment_exempt_until, payment_method, payment_status, payment_notes, is_admin, created_at, updated_at",
        )
        .eq("id", therapistId.trim())
        .maybeSingle(),
      admin
        .from("children")
        .select("id, name, gender, age, diagnosis, is_locked, created_at")
        .eq("therapist_id", therapistId.trim())
        .order("created_at", { ascending: false }),
      admin
        .from("billing_history")
        .select("*")
        .eq("therapist_id", therapistId.trim())
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("ai_usage_events")
        .select(
          "id, child_id, job_id, task_type, model, attempt, input_tokens, output_tokens, total_tokens, estimated_cost_usd, created_at",
        )
        .eq("therapist_id", therapistId.trim())
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    if (profileResult.error) throw profileResult.error;
    if (!profileResult.data) {
      res.status(404).json({ error: "המטפל/ת לא נמצא/ה" });
      return;
    }
    if (childrenResult.error) throw childrenResult.error;
    if (usageResult.error) throw usageResult.error;

    let organization: { id: string; name: string } | null = null;
    if (profileResult.data.organization_id) {
      const organizationResult = await admin
        .from("organizations")
        .select("id, name")
        .eq("id", profileResult.data.organization_id)
        .maybeSingle();
      if (organizationResult.error) throw organizationResult.error;
      organization = organizationResult.data;
    }

    const childIds = (childrenResult.data ?? []).map((child) => child.id);
    const usageChildNames = childIds.length
      ? await admin.from("children").select("id, name").in("id", childIds)
      : { data: [], error: null };
    if (usageChildNames.error) throw usageChildNames.error;
    const childNameById = new Map(
      (usageChildNames.data ?? []).map((child) => [child.id, child.name]),
    );
    const usageEvents = (usageResult.data ?? []).map((event) => ({
      ...event,
      child: event.child_id
        ? { name: childNameById.get(event.child_id) ?? null }
        : null,
    }));

    res.status(200).json({
      therapist: {
        ...profileResult.data,
        organization,
      },
      children: childrenResult.data ?? [],
      billingHistory: billingResult.error ? [] : billingResult.data ?? [],
      billingHistoryAvailable: !billingResult.error,
      aiUsage: {
        summary: sumUsage(usageEvents),
        events: usageEvents,
      },
    });
  } catch (error: any) {
    console.error("[admin-therapist-folder] failed:", error?.message || error);
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לטעון את תיק המטפל/ת" });
  }
});

export default router;