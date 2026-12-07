import { Router, type IRouter, type Request, type Response } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  CreateInstantShareCodeBody,
  CreateInstantShareCodeResponse,
  ListInstantShareCodesQueryParams,
  ListInstantShareCodesResponse,
  PreviewInstantShareCodeBody,
  PreviewInstantShareCodeResponse,
  RedeemInstantShareCodeBody,
  RedeemInstantShareCodeResponse,
  RevokeInstantShareCodeParams,
  RevokeInstantShareCodeResponse,
} from "@workspace/api-zod";
import { checkSubscriptionAccess } from "../lib/subscription";
import {
  createInstantShareCode,
  createShareRateLimitFingerprint,
  hashInstantShareCode,
  type InstantShareRateLimitAction,
} from "../lib/instant-sharing";

const router: IRouter = Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const genericUnavailable = { error: "קוד השיתוף אינו זמין או שפג תוקפו." };

type AuthContext = {
  user: { id: string; email?: string };
  caller: SupabaseClient;
  admin: SupabaseClient;
};

type DataRecord = Record<string, unknown>;

async function authenticate(req: Request): Promise<AuthContext | null> {
  const authorization = req.headers.authorization;
  const url = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!authorization?.startsWith("Bearer ") || !url || !anonKey || !serviceKey) return null;
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await caller.auth.getUser();
  if (error || !data.user) return null;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { user: data.user, caller, admin };
}

function record(value: unknown): DataRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as DataRecord;
}

function records(value: unknown): DataRecord[] {
  if (!Array.isArray(value)) return [];
  return value.map(record).filter((item): item is DataRecord => item !== null);
}

function firstRecord(value: unknown): DataRecord | null {
  if (Array.isArray(value)) return record(value[0]);
  return record(value);
}

function stringField(row: DataRecord | null, key: string): string | null {
  const value = row?.[key];
  return typeof value === "string" ? value : null;
}

function pathValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

async function consumeRateLimit(
  auth: AuthContext,
  req: Request,
  action: InstantShareRateLimitAction,
): Promise<"limited" | "unavailable" | null> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return "unavailable";
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const { data, error } = await auth.admin.rpc("consume_instant_share_rate_limit", {
    p_user_fingerprint: createShareRateLimitFingerprint(key, "user", auth.user.id, action),
    p_ip_fingerprint: createShareRateLimitFingerprint(key, "ip", ip, action),
    p_action: action,
  });
  if (error) {
    req.log?.error(
      { code: error.code ?? "unknown", action },
      "instant_share_rate_limit_unavailable",
    );
    return "unavailable";
  }
  return data === true ? null : "limited";
}

function returnRateLimitFailure(
  res: Response,
  result: "limited" | "unavailable" | null,
): boolean {
  if (!result) return false;
  if (result === "limited") {
    res.status(429).json({ error: "בוצעו יותר מדי ניסיונות. אפשר לנסות שוב מאוחר יותר." });
  } else {
    res.status(503).json({ error: "שירות השיתוף אינו זמין כרגע." });
  }
  return true;
}

async function subscriptionFailure(auth: AuthContext, res: Response) {
  const subscription = await checkSubscriptionAccess(auth.caller, auth.user.id);
  if (subscription.allowed) return false;
  res.status(subscription.status).json(subscription.payload);
  return true;
}

function rpcErrorCode(error: { code?: string } | null): string {
  const code = error?.code;
  return typeof code === "string" && /^[A-Z0-9_-]{1,20}$/.test(code) ? code : "unknown";
}

router.post("/instant-share-codes", async (req, res): Promise<void> => {
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  if (await subscriptionFailure(auth, res)) return;
  const limited = await consumeRateLimit(auth, req, "create");
  if (returnRateLimitFailure(res, limited)) return;
  const parsed = CreateInstantShareCodeBody.safeParse(req.body);
  if (!parsed.success || !uuidPattern.test(parsed.data?.resourceId ?? "")
      || !uuidPattern.test(parsed.data?.childId ?? "")) {
    res.status(400).json({ error: "פרטי השיתוף אינם תקינים." });
    return;
  }

  const code = createInstantShareCode();
  const { data, error } = await auth.caller.rpc("create_instant_share_code", {
    p_code_hash: hashInstantShareCode(code),
    p_scope_type: parsed.data.scopeType,
    p_resource_id: parsed.data.resourceId,
    p_child_id: parsed.data.childId,
    p_role: parsed.data.role,
    p_can_review: parsed.data.canReview,
  });
  const created = firstRecord(data);
  const codeId = stringField(created, "code_id");
  const expiresAt = stringField(created, "expires_at");
  if (error || !codeId || !expiresAt) {
    req.log?.warn(
      { code: rpcErrorCode(error), scopeType: parsed.data.scopeType },
      "instant_share_code_create_rejected",
    );
    res.status(error?.code === "42501" ? 403 : 404).json({ error: "לא ניתן ליצור קוד שיתוף למשאב הזה." });
    return;
  }

  const response = CreateInstantShareCodeResponse.parse({ codeId, code, expiresAt });
  req.log?.info({ scopeType: parsed.data.scopeType }, "instant_share_code_created");
  res.status(201).json(response);
});

router.get("/instant-share-codes", async (req, res): Promise<void> => {
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  const parsed = ListInstantShareCodesQueryParams.safeParse({
    scopeType: req.query.scopeType,
    resourceId: req.query.resourceId,
  });
  if (!parsed.success) {
    res.status(400).json({ error: "יש לבחור משאב תקין." });
    return;
  }
  const { data, error } = await auth.caller.rpc("list_owner_instant_share_codes", {
    p_scope_type: parsed.data.scopeType,
    p_resource_id: parsed.data.resourceId,
  });
  if (error) {
    req.log?.error({ code: rpcErrorCode(error), scopeType: parsed.data.scopeType }, "instant_share_code_list_failed");
    res.status(error.code === "42501" ? 404 : 503).json({
      error: error.code === "42501" ? "המשאב אינו זמין." : "לא ניתן לטעון את קודי השיתוף כרגע.",
    });
    return;
  }
  const codeRows = records(data);
  const redeemedIds = [...new Set(codeRows
    .map((row) => stringField(row, "redeemed_by"))
    .filter((id): id is string => id !== null))];
  const profileResult = redeemedIds.length
    ? await auth.admin.from("profiles").select("id, full_name, profession").in("id", redeemedIds)
    : { data: [], error: null };
  if (profileResult.error) {
    req.log?.error({ code: profileResult.error.code ?? "unknown" }, "instant_share_code_profiles_failed");
    res.status(503).json({ error: "לא ניתן לטעון את קודי השיתוף כרגע." });
    return;
  }
  const profiles = new Map(records(profileResult.data).map((profile) => [
    stringField(profile, "id"),
    {
      fullName: stringField(profile, "full_name"),
      profession: stringField(profile, "profession"),
    },
  ]));
  const grantIds = [...new Set(codeRows
    .map((row) => stringField(row, "granted_access_id"))
    .filter((id): id is string => id !== null))];
  const grantTable = parsed.data.scopeType === "report_view"
    ? "report_share_invitations"
    : parsed.data.scopeType === "private_ecological_tala"
      ? "private_ecological_access"
      : "private_child_plan_access";
  const grantsResult = grantIds.length
    ? await auth.admin.from(grantTable).select("id, status").in("id", grantIds)
    : { data: [], error: null };
  if (grantsResult.error) {
    req.log?.error({ code: grantsResult.error.code ?? "unknown" }, "instant_share_code_grants_failed");
    res.status(503).json({ error: "לא ניתן לטעון את קודי השיתוף כרגע." });
    return;
  }
  const grantStatuses = new Map(records(grantsResult.data).map((grant) => [
    stringField(grant, "id"),
    stringField(grant, "status"),
  ]));
  const response = ListInstantShareCodesResponse.parse({
    codes: codeRows.map((row) => {
      const redeemerId = stringField(row, "redeemed_by");
      const grantId = stringField(row, "granted_access_id");
      return {
        id: row.id,
        scopeType: row.scope_type,
        resourceId: row.resource_id,
        childId: row.child_id,
        role: row.role,
        canReview: row.can_review,
        expiresAt: row.expires_at,
        redeemedAt: row.redeemed_at,
        redeemedBy: redeemerId ? profiles.get(redeemerId) ?? null : null,
        revokedAt: row.revoked_at,
        grantedAccessId: grantId,
        grantedAccessStatus: grantId ? grantStatuses.get(grantId) ?? null : null,
        createdAt: row.created_at,
      };
    }),
  });
  res.json(response);
});

router.post("/instant-share-codes/preview", async (req, res): Promise<void> => {
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  if (await subscriptionFailure(auth, res)) return;
  const limited = await consumeRateLimit(auth, req, "preview");
  if (returnRateLimitFailure(res, limited)) return;
  const parsed = PreviewInstantShareCodeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "יש להזין קוד שיתוף תקין." });
    return;
  }
  const codeHash = hashInstantShareCode(parsed.data.code);
  const { data, error } = await auth.caller.rpc("preview_instant_share_code", { p_code_hash: codeHash });
  const preview = firstRecord(data);
  if (error || !preview) {
    req.log?.warn({ code: rpcErrorCode(error), action: "preview" }, "instant_share_code_unavailable");
    res.status(404).json(genericUnavailable);
    return;
  }
  const scopeType = stringField(preview, "scope_type");
  const resourceId = stringField(preview, "resource_id");
  const childId = stringField(preview, "child_id");
  const createdBy = stringField(preview, "created_by");
  if (!scopeType || !resourceId || !childId || !createdBy) {
    res.status(404).json(genericUnavailable);
    return;
  }
  const [{ data: child, error: childError }, { data: inviter, error: inviterError }] = await Promise.all([
    auth.admin.from("children").select("id, name").eq("id", childId).maybeSingle(),
    auth.admin.from("profiles").select("full_name").eq("id", createdBy).maybeSingle(),
  ]);
  if (childError || inviterError || !child) {
    res.status(404).json(genericUnavailable);
    return;
  }

  let resourceLabel: string | null = null;
  if (scopeType === "report_view") {
    const { data: report } = await auth.admin.from("ai_reports")
      .select("id, title, type, therapist_id")
      .eq("id", resourceId).eq("child_id", childId).eq("therapist_id", createdBy).maybeSingle();
    if (report && ["iep", "iep_archive", "progress", "summary"].includes(report.type)) {
      resourceLabel = report.title;
    }
  } else if (scopeType === "private_shared_plan") {
    const { data: plan } = await auth.admin.from("private_shared_plans")
      .select("id, plan_type, school_year, period, status")
      .eq("id", resourceId).eq("child_id", childId).neq("status", "archived").maybeSingle();
    if (plan) {
      const planLabel = plan.plan_type === "shared_tahi" ? "תח״י משותפת" : "תל״א משותפת";
      const periodLabel = plan.period === "beginning" ? "תחילת שנה" : plan.period === "mid" ? "אמצע שנה" : "סוף שנה";
      resourceLabel = `${planLabel} · ${plan.school_year} · ${periodLabel}`;
    }
  } else if (scopeType === "private_ecological_tala" && resourceId === childId) {
    const { data: privateChild } = await auth.admin.from("children")
      .select("id")
      .eq("id", childId)
      .eq("therapist_id", createdBy)
      .is("organization_id", null)
      .maybeSingle();
    if (privateChild) resourceLabel = "תל״א אקולוגית פרטית";
  }
  if (!resourceLabel) {
    res.status(404).json(genericUnavailable);
    return;
  }
  const response = PreviewInstantShareCodeResponse.parse({
    scopeType,
    resourceId,
    childId,
    childName: child.name,
    resourceLabel,
    role: preview.role,
    canReview: preview.can_review,
    expiresAt: preview.expires_at,
    inviterName: inviter?.full_name ?? null,
  });
  res.json(response);
});

router.post("/instant-share-codes/redeem", async (req, res): Promise<void> => {
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  if (await subscriptionFailure(auth, res)) return;
  const limited = await consumeRateLimit(auth, req, "redeem");
  if (returnRateLimitFailure(res, limited)) return;
  const parsed = RedeemInstantShareCodeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "יש להזין קוד שיתוף תקין." });
    return;
  }
  const { data, error } = await auth.caller.rpc("redeem_instant_share_code", {
    p_code_hash: hashInstantShareCode(parsed.data.code),
  });
  const redemption = firstRecord(data);
  if (error || !redemption) {
    req.log?.warn({ code: rpcErrorCode(error), action: "redeem" }, "instant_share_code_unavailable");
    res.status(404).json(genericUnavailable);
    return;
  }
  const response = RedeemInstantShareCodeResponse.parse({
    scopeType: redemption.scope_type,
    resourceId: redemption.resource_id,
    childId: redemption.child_id,
    accessId: redemption.access_id,
    role: redemption.role,
    canReview: redemption.can_review,
    redeemedAt: redemption.redeemed_at,
  });
  req.log?.info({ scopeType: response.scopeType }, "instant_share_code_redeemed");
  res.json(response);
});

router.delete("/instant-share-codes/revoke/:codeId", async (req, res): Promise<void> => {
  const auth = await authenticate(req);
  if (!auth) {
    res.status(401).json({ error: "יש להתחבר מחדש." });
    return;
  }
  const parsed = RevokeInstantShareCodeParams.safeParse({ codeId: pathValue(req.params.codeId) });
  if (!parsed.success) {
    res.status(400).json({ error: "מזהה קוד השיתוף אינו תקין." });
    return;
  }
  const { data, error } = await auth.caller.rpc("revoke_instant_share_code", { p_code_id: parsed.data.codeId });
  if (error || data !== true) {
    req.log?.warn({ code: rpcErrorCode(error) }, "instant_share_code_revoke_rejected");
    res.status(error ? 404 : 409).json({ error: "לא ניתן לבטל את קוד השיתוף. ייתכן שכבר מומש." });
    return;
  }
  res.json(RevokeInstantShareCodeResponse.parse({ revoked: true }));
});

export default router;
