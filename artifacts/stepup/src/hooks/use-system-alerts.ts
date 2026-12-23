import { useState, useEffect, useCallback } from "react";
import type { AdminSignupSummary } from "@workspace/api-client-react";
import { supabase } from "@/lib/supabase";
import { invokeApi } from "@/lib/apiClient";
import type { SignupAttribution } from "@/lib/utm-attribution";

export interface SystemAlert {
  id: string;
  type: string;
  message: string;
  target_id: string;
  target_name: string;
  created_at: string;
  is_read: boolean;
  alert_state?: "reviewed" | "dismissed" | null;
  verification_status?: "verified" | "awaiting_verification" | "unavailable";
  whatsapp_allowed?: boolean;
  whatsapp_phone_available?: boolean;
  has_whatsapp_consent?: boolean;
  signupAttribution?: SignupAttribution;
}

type NewUserRecord = {
  id: string;
  user_id: string | null;
  full_name: string | null;
  profession: string | null;
  status: string;
  created_at: string;
  alert_state?: "reviewed" | "dismissed" | null;
  verification_status: "verified" | "awaiting_verification" | "unavailable";
  whatsapp_allowed?: boolean;
  whatsapp_phone_available?: boolean;
  has_whatsapp_consent?: boolean;
  signupAttribution?: SignupAttribution;
};

const NEW_USER_ALERT_WINDOW_DAYS = 30;
const AI_FAILURE_ALERT_WINDOW_DAYS = 30;
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const SIGNUP_ALERT_STATE_EVENT = "stepup:signup-alert-state-changed";
const AI_TASK_LABELS: Record<string, string> = {
  adaptive_session_preparation: "הכנת מפגש מסתגלת",
  admin_email_draft: "טיוטת אימייל למנהל",
  annual_work_plan: "תוכנית עבודה שנתית",
  briefing: "תדריך",
  goal_recommendations: "המלצות מטרות",
  home_practice_suggestions: "הצעות לתרגול בבית",
  initial_iep: "תל״א ראשונית",
  intervention_alert: "התראת התערבות",
  organization_ecological_iep: "תל״א אקולוגית ארגונית",
  organization_iep_draft: "טיוטת תל״א ארגונית",
  organization_parent_conversation_draft: "טיוטת שיחת הורים ארגונית",
  organization_parent_update: "עדכון הורים ארגוני",
  organization_treatment_summary: "סיכום טיפול ארגוני",
  parent_snapshot: "עדכון להורים",
  private_ecological_iep: "תל״א אקולוגית פרטית",
  progress_check: "סיכום התקדמות",
  session_note_improvement: "ניסוח תיעוד מפגש",
  session_preparation: "הכנת מפגש",
};

type AiFailureAuditRow = {
  id: string;
  action?: string;
  target_id: string | null;
  details: unknown;
  created_at: string;
};

export function buildAiGenerationFailureAlerts(
  rows: AiFailureAuditRow[],
  now = Date.now(),
): SystemAlert[] {
  const cutoff = now - AI_FAILURE_ALERT_WINDOW_DAYS * DAY_IN_MS;
  return rows.flatMap((row) => {
    const createdAt = Date.parse(row.created_at);
    const details =
      row.details && typeof row.details === "object"
        ? row.details as Record<string, unknown>
        : {};
    const category =
      details.category === "api" || details.category === "client" || details.category === "ai"
        ? details.category
        : row.action === "client_crash"
          ? "client"
          : row.action === "system_failure"
            ? "api"
            : "ai";
    const taskType =
      typeof details.task_type === "string" && /^[a-z][a-z0-9_-]{0,79}$/i.test(details.task_type)
        ? details.task_type.toLowerCase()
        : category === "ai" ? null : category === "client" ? "client_crash" : "api_failure";
    const errorCodeValue = details.error_code ?? details.errorCode;
    const errorCode =
      typeof errorCodeValue === "string" && /^[a-z0-9_-]{1,64}$/i.test(errorCodeValue)
        ? errorCodeValue
        : null;
    const model =
      typeof details.model === "string" && /^gpt-[a-z0-9.-]{1,64}$/i.test(details.model)
        ? details.model
        : category === "ai" && details.model === null ? null : category === "ai" ? null : "unknown";
    const routeValue = details.route;
    const route =
      typeof routeValue === "string" && /^\/api\/[a-z0-9/:{}_-]{1,160}$/i.test(routeValue)
        ? routeValue
        : category === "ai" ? "/api/generate-smart-content" : "/api/unknown";
    const statusCodeValue = details.status_code ?? details.statusCode;
    const statusCode =
      typeof statusCodeValue === "number" &&
      Number.isInteger(statusCodeValue) &&
      statusCodeValue >= 100 &&
      statusCodeValue <= 599
        ? statusCodeValue
        : null;
    const usedFallback = details.used_fallback === true || details.usedFallback === true;
    const softFallback =
      category === "ai" &&
      errorCode === "deterministic_fallback" &&
      statusCode === 200 &&
      usedFallback;
    const fallbackReasonValue = details.fallback_reason_category;
    const fallbackReasonLabel =
      fallbackReasonValue === "empty_bank" ? "בנק מטרות ריק" :
        fallbackReasonValue === "empty_model_array" ? "המודל החזיר מערך ריק" :
          fallbackReasonValue === "out_of_range_indices" ? "אינדקסים מחוץ לטווח" :
            fallbackReasonValue === "unparseable_items" ? "פריטים לא ניתנים לפענוח" :
              null;
    if (
      !errorCode ||
      (category === "ai" && !taskType) ||
      !Number.isFinite(createdAt) ||
      createdAt < cutoff ||
      createdAt > now
    ) {
      return [];
    }
    const taskLabel = category === "ai"
      ? AI_TASK_LABELS[taskType!] || taskType!
      : category === "client" ? "ממשק המשתמש" : "שירות API";
    const statusLabel = statusCode ? ` · HTTP ${statusCode}` : "";
    const suppressedCount = Number.isSafeInteger(details.suppressed_count)
      ? Math.max(0, Number(details.suppressed_count))
      : 0;
    const type = softFallback
      ? "ai_fallback"
      : category === "ai"
        ? "ai_generation_failure"
      : category === "client" ? "client_crash" : "system_failure";
    const message = softFallback
      ? `מעבר לגיבוי מובנה (Fallback) · ${taskLabel} · ${route} · ${model}${fallbackReasonLabel ? ` · ${fallbackReasonLabel}` : ""} · HTTP 200${suppressedCount ? ` · ${suppressedCount} מופעים נוספים` : ""}`
      : `${category === "ai" ? "כשל AI" : "כשל מערכת"} · ${taskLabel} · ${route}${category === "ai" ? ` · fallback ${usedFallback ? "כן" : "לא"} · ${model}` : ""} · ${errorCode}${statusLabel}${suppressedCount ? ` · ${suppressedCount} מופעים הושתקו` : ""}`;
    return [{
      id: `ai-failure-${row.id}`,
      type,
      message,
      target_id: "",
      target_name: `שירות AI — ${taskLabel}`,
      created_at: row.created_at,
      is_read: false,
    }];
  });
}

export function buildNewUserAlerts(
  requests: NewUserRecord[],
  now = Date.now(),
): SystemAlert[] {
  const cutoff = now - NEW_USER_ALERT_WINDOW_DAYS * DAY_IN_MS;

  return requests
    .filter((request) => {
      const createdAt = Date.parse(request.created_at);
      return (
        request.status === "approved" &&
        request.alert_state !== "dismissed" &&
        Boolean(request.user_id) &&
        Number.isFinite(createdAt) &&
        createdAt >= cutoff &&
        createdAt <= now
      );
    })
    .map((request) => ({
      id: `new-user-${request.id}`,
      type: "new_user",
      message: `נרשם משתמש חדש ל‑StepUp${request.profession ? ` · ${request.profession}` : ""}`,
      target_id: request.user_id!,
      target_name: request.full_name?.trim() || "משתמש/ת חדש/ה",
      created_at: request.created_at,
      is_read: request.alert_state === "reviewed",
      ...(request.alert_state ? { alert_state: request.alert_state } : {}),
      verification_status: request.verification_status,
      whatsapp_allowed: request.whatsapp_allowed === true,
      whatsapp_phone_available: request.whatsapp_phone_available === true,
      has_whatsapp_consent: request.has_whatsapp_consent === true,
      ...(request.signupAttribution
        ? { signupAttribution: request.signupAttribution }
        : {}),
    }));
}

export function useSystemAlerts({
  refreshIntervalMs = 0,
}: {
  refreshIntervalMs?: number;
} = {}) {
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [signupSummary, setSignupSummary] = useState<AdminSignupSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const alertsList: SystemAlert[] = [];

      const { data: signupAlertData, error: signupAlertError } = await invokeApi(
        "admin/signup-alerts",
        {},
        { method: "GET" },
      );
      if (signupAlertError) throw signupAlertError;
      const summary = signupAlertData?.summary;
      if (
        summary &&
        Number.isFinite(summary.total) &&
        Number.isFinite(summary.last30Days) &&
        Number.isFinite(summary.last24Hours)
      ) {
        setSignupSummary({
          total: summary.total,
          last30Days: summary.last30Days,
          last24Hours: summary.last24Hours,
        });
      } else {
        setSignupSummary(null);
      }
      alertsList.push(
        ...buildNewUserAlerts((signupAlertData?.requests || []) as NewUserRecord[]),
      );

      const { data: aiFailureRows, error: aiFailureError } = await supabase
        .from("audit_log")
        .select("id, action, target_id, details, created_at")
        .in("action", ["ai_generation_failure", "system_failure", "client_crash"])
        .order("created_at", { ascending: false })
        .limit(50);
      if (aiFailureError) throw aiFailureError;
      alertsList.push(
        ...buildAiGenerationFailureAlerts((aiFailureRows || []) as AiFailureAuditRow[]),
      );

      const { data: expiring, error: expiringError } = await supabase
        .from("profiles")
        .select("id, full_name, subscription_expires_at")
        .not("subscription_expires_at", "is", null)
        .lte("subscription_expires_at", new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
      if (expiringError) throw expiringError;

      expiring?.forEach((p: any) => {
        alertsList.push({
          id: `exp-${p.id}`,
          type: "expiring",
          message: `מנוי של ${p.full_name} עומד לפוג ב-${p.subscription_expires_at}`,
          target_id: p.id,
          target_name: p.full_name,
          created_at: p.subscription_expires_at,
          is_read: false,
        });
      });

      const { data: orgs, error: organizationsError } = await supabase
        .from("organizations")
        .select("id, name, max_therapists");
      if (organizationsError) throw organizationsError;

      if (orgs) {
        const { data: counts, error: countsError } = await supabase
          .from("profiles")
          .select("organization_id")
          .not("organization_id", "is", null);
        if (countsError) throw countsError;

        const countMap: Record<string, number> = {};
        counts?.forEach((c) => {
          countMap[c.organization_id] = (countMap[c.organization_id] || 0) + 1;
        });

        orgs.forEach((o: any) => {
          if (countMap[o.id] >= (o.max_therapists || 1)) {
            alertsList.push({
              id: `quota-org-${o.id}`,
              type: "org_quota",
              message: `הארגון ${o.name} הגיע למכסת המטפלים (${countMap[o.id]}/${o.max_therapists})`,
              target_id: o.id,
              target_name: o.name,
              created_at: new Date().toISOString(),
              is_read: false,
            });
          }
        });
      }

      const { data: inactive, error: inactiveError } = await supabase
        .from("profiles")
        .select("id, full_name, updated_at")
        .lt("updated_at", new Date(Date.now() - 30 * 86400000).toISOString());
      if (inactiveError) throw inactiveError;

      inactive?.forEach((p: any) => {
        alertsList.push({
          id: `inactive-${p.id}`,
          type: "inactive",
          message: `מטפל ${p.full_name} לא פעיל מעל 30 יום`,
          target_id: p.id,
          target_name: p.full_name,
          created_at: p.updated_at,
          is_read: false,
        });
      });

      setAlerts(alertsList.sort((a, b) => b.created_at.localeCompare(a.created_at)));
    } catch {
      setError("לא ניתן לטעון את התראות המערכת כרגע. נסו שוב.");
    } finally {
      setLoading(false);
    }
  }, []);

  const updateSignupAlert = useCallback(
    async (id: string, action: "review" | "dismiss") => {
      const { error: updateError } = await invokeApi(
        "admin/signup-alerts",
        { id, action },
        { method: "POST" },
      );
      if (updateError) throw updateError;

      window.dispatchEvent(
        new CustomEvent(SIGNUP_ALERT_STATE_EVENT, { detail: { id, action } }),
      );
    },
    [],
  );

  useEffect(() => {
    const applySignupAlertState = (event: Event) => {
      const detail = (event as CustomEvent<{
        id?: unknown;
        action?: unknown;
      }>).detail;
      if (
        typeof detail?.id !== "string" ||
        (detail.action !== "review" && detail.action !== "dismiss")
      ) {
        return;
      }
      const alertId = `new-user-${detail.id}`;
      setAlerts((currentAlerts) =>
        detail.action === "dismiss"
          ? currentAlerts.filter((alert) => alert.id !== alertId)
          : currentAlerts.map((alert) =>
              alert.id === alertId
                ? { ...alert, is_read: true, alert_state: "reviewed" }
                : alert,
            ),
      );
    };

    window.addEventListener(SIGNUP_ALERT_STATE_EVENT, applySignupAlertState);
    return () => window.removeEventListener(SIGNUP_ALERT_STATE_EVENT, applySignupAlertState);
  }, []);

  useEffect(() => {
    void fetchAlerts();
    if (refreshIntervalMs <= 0) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void fetchAlerts();
    };
    const interval = window.setInterval(refreshIfVisible, refreshIntervalMs);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [fetchAlerts, refreshIntervalMs]);

  return {
    alerts,
    signupSummary,
    loading,
    error,
    refetch: fetchAlerts,
    updateSignupAlert,
  };
}
