import { Router, type IRouter } from "express";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import {
  calculateAiUsageCapStatus,
  getAiUsageCapDefaults,
  getAiUsageWindowBounds,
  isMissingAiUsageCapOverrideSchema,
  isValidAiUsageTokenCap,
  saveAiUsageCapOverride,
} from "../lib/ai-usage-caps";
import { getAdminAuthenticatedContext, requireAdmin } from "../middleware/auth";

const router: IRouter = Router();

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

router.post("/admin/ai-usage/cap", requireAdmin, async (req, res): Promise<void> => {
  const { admin, user } = getAdminAuthenticatedContext(req);
  const therapistId =
    typeof req.body?.therapistId === "string" ? req.body.therapistId.trim() : "";
  const dailyTokenCap = req.body?.dailyTokenCap;
  const monthlyTokenCap = req.body?.monthlyTokenCap;
  if (
    !UUID_PATTERN.test(therapistId) ||
    !Object.prototype.hasOwnProperty.call(req.body || {}, "dailyTokenCap") ||
    !Object.prototype.hasOwnProperty.call(req.body || {}, "monthlyTokenCap") ||
    !isValidAiUsageTokenCap(dailyTokenCap) ||
    !isValidAiUsageTokenCap(monthlyTokenCap)
  ) {
    res.status(400).json({ error: "פרטי המכסה האישית אינם תקינים", code: "invalid_ai_usage_cap" });
    return;
  }

  try {
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id")
      .eq("id", therapistId)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) {
      res.status(404).json({ error: "המשתמש/ת לא נמצא/ה", code: "ai_usage_user_not_found" });
      return;
    }
    await saveAiUsageCapOverride({
      admin,
      therapistId,
      updatedBy: user.id,
      dailyTokenCap,
      monthlyTokenCap,
    });
    res.status(200).set("Cache-Control", "no-store").json({ success: true });
  } catch (error: any) {
    if (isMissingAiUsageCapOverrideSchema(error)) {
      res.status(503).json({
        error: "הגדרות המכסה האישית טרם הופעלו. המכסות הכלליות ימשיכו לחול.",
        code: "ai_usage_cap_schema_unavailable",
      });
      return;
    }
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    req.log?.error(
      { errorCode: typeof error?.code === "string" ? error.code : "ai_usage_cap_update_failed" },
      "Admin AI usage cap update failed",
    );
    res.status(500).json({ error: "לא ניתן לעדכן כרגע את המכסה האישית", code: "ai_usage_cap_update_failed" });
  }
});

router.post("/admin/ai-usage", requireAdmin, async (req, res): Promise<void> => {
  try {
    const { admin } = getAdminAuthenticatedContext(req);
    const therapistId =
      typeof req.body?.therapistId === "string" && req.body.therapistId.trim().length > 0
        ? req.body.therapistId.trim()
        : null;

    const aggregateRows: any[] = [];
    for (let offset = 0; ; offset += 1000) {
      let aggregateQuery = admin
        .from("ai_usage_events")
        .select(
          "therapist_id, job_id, task_type, model, input_tokens, output_tokens, total_tokens, estimated_cost_usd, created_at",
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
        [
          ...aggregateRows,
          ...rows,
          ...(therapistId ? [{ therapist_id: therapistId }] : []),
        ].map((row: any) => row.therapist_id).filter(Boolean),
      ),
    ];
    const childIds = [...new Set(rows.map((row: any) => row.child_id).filter(Boolean))];

    const [profilesResult, childrenResult] = await Promise.all([
      therapistIds.length
        ? admin.from("profiles").select("id, full_name, email, is_admin").in("id", therapistIds)
        : Promise.resolve({ data: [], error: null }),
      childIds.length
        ? admin.from("children").select("id, name").in("id", childIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (childrenResult.error) throw childrenResult.error;

    const profiles = new Map((profilesResult.data ?? []).map((profile: any) => [profile.id, profile]));
    const children = new Map((childrenResult.data ?? []).map((child: any) => [child.id, child]));
    const defaults = getAiUsageCapDefaults();
    const now = new Date();
    const windows = getAiUsageWindowBounds(now, defaults.timeZone);
    let capOverrideStorageAvailable = true;
    const overridesByTherapist = new Map<string, {
      dailyTokenCap: number | null;
      monthlyTokenCap: number | null;
    }>();
    const overridesQuery = admin
      .from("ai_usage_cap_overrides")
      .select("therapist_id, daily_token_cap, monthly_token_cap");
    const { data: overrideRows, error: overrideError } = therapistIds.length > 0
      ? await overridesQuery.in("therapist_id", therapistIds)
      : await overridesQuery.limit(1);
    if (overrideError) {
      if (isMissingAiUsageCapOverrideSchema(overrideError)) {
        capOverrideStorageAvailable = false;
      } else {
        throw overrideError;
      }
    } else {
      for (const row of overrideRows ?? []) {
        overridesByTherapist.set(row.therapist_id, {
          dailyTokenCap: row.daily_token_cap == null ? null : Number(row.daily_token_cap),
          monthlyTokenCap:
            row.monthly_token_cap == null ? null : Number(row.monthly_token_cap),
        });
      }
    }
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
    if (therapistId) {
      therapistsById.set(therapistId, {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        unknownCostCount: 0,
        jobIds: new Set<string>(),
      });
    }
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
    const usageByTherapist = new Map<string, { daily: number; monthly: number }>();
    for (const row of aggregateRows) {
      const id = row.therapist_id;
      if (!id || !row.created_at) continue;
      const createdAt = new Date(row.created_at).getTime();
      if (!Number.isFinite(createdAt) || createdAt < windows.monthStart.getTime() || createdAt >= now.getTime()) {
        continue;
      }
      const usage = usageByTherapist.get(id) ?? { daily: 0, monthly: 0 };
      const totalTokens = Number(row.total_tokens) || 0;
      usage.monthly += totalTokens;
      if (createdAt >= windows.dayStart.getTime()) usage.daily += totalTokens;
      usageByTherapist.set(id, usage);
    }
    const byTherapist = [...therapistsById.entries()]
      .map(([therapistId, bucket]) => {
        const profile = therapistId === "unknown" ? null : profiles.get(therapistId);
        const usage = therapistId === "unknown"
          ? { daily: 0, monthly: 0 }
          : usageByTherapist.get(therapistId) ?? { daily: 0, monthly: 0 };
        const capStatus = therapistId === "unknown"
          ? null
          : calculateAiUsageCapStatus({
              isAdmin: profile?.is_admin === true,
              usedDailyTokens: usage.daily,
              usedMonthlyTokens: usage.monthly,
              defaults,
              override: overridesByTherapist.get(therapistId) ?? null,
              now,
            });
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
          capStatus,
        };
      })
      .sort((a, b) => {
        const aRank = a.capStatus?.daily.exceeded || a.capStatus?.monthly.exceeded
          ? 2
          : a.capStatus?.daily.nearLimit || a.capStatus?.monthly.nearLimit
            ? 1
            : 0;
        const bRank = b.capStatus?.daily.exceeded || b.capStatus?.monthly.exceeded
          ? 2
          : b.capStatus?.daily.nearLimit || b.capStatus?.monthly.nearLimit
            ? 1
            : 0;
        return bRank - aRank || b.costUsd - a.costUsd;
      });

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
        capDefaults: {
          dailyTokenCap: defaults.dailyTokenCap,
          monthlyTokenCap: defaults.monthlyTokenCap,
          timeZone: defaults.timeZone,
        },
        capOverrideStorageAvailable,
      },
      events: normalizedEvents,
    });
  } catch (error: any) {
    req.log?.error(
      { errorCode: typeof error?.code === "string" ? error.code : "admin_ai_usage_failed" },
      "Admin AI usage summary failed",
    );
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לטעון את נתוני השימוש ב-AI" });
  }
});

export default router;
