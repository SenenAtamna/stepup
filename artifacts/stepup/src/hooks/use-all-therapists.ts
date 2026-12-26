import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { invokeApi } from "@/lib/apiClient";
import {
  parseSignupAttribution,
  type SignupAttribution,
} from "@/lib/utm-attribution";

export interface TherapistRow {
  id: string;
  full_name: string;
  id_number: string;
  profession: string;
  institution: string;
  email?: string;
  phone?: string;
  subscription_status: string;
  payment_exempt: boolean;
  payment_exempt_reason?: string;
  payment_exempt_until?: string;
  subscription_expires_at?: string;
  payment_method?: string;
  payment_status?: string;
  payment_notes?: string;
  organization_id?: string;
  organization_name?: string;
  child_count: number;
  is_admin: boolean;
  created_at: string;
  signupAttribution?: SignupAttribution;
  email_verified?: boolean | null;
  has_whatsapp_consent?: boolean;
  pwaInstalledAt?: string | null;
  pwaPlatform?: "ios" | "android" | "desktop" | null;
  pwaLastStandaloneAt?: string | null;
}

export interface AdminPwaSummary {
  totalPwaInstalledUsers: number;
  verifiedTherapists: number;
  iosCount: number;
  androidCount: number;
  desktopCount: number;
  installationRatePercent: number;
  adminInstalledCount: number;
}

function isMissingPaymentExemptColumn(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; message?: unknown; details?: unknown };
  return candidate.code === "42703"
    && [candidate.message, candidate.details].some(
      (value) => typeof value === "string" && /payment_exempt/i.test(value),
    );
}

export function useAllTherapists() {
  const [therapists, setTherapists] = useState<TherapistRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attributionError, setAttributionError] = useState<string | null>(null);
  const [pwaSummary, setPwaSummary] = useState<AdminPwaSummary | null>(null);
  const [pwaTelemetryAvailable, setPwaTelemetryAvailable] = useState(false);

  const fetchTherapists = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAttributionError(null);
    setPwaSummary(null);
    setPwaTelemetryAvailable(false);
    // Counts are authoritative only after the complete profile/org/count
    // refresh succeeds; do not keep stale values visible during a refresh.
    setTherapists([]);
    try {
      // Fetch profiles - the organizations join may fail silently if RLS blocks it,
      // so we fetch orgs separately
      const profilesResult = await supabase
        .from("profiles")
        .select(
          `
          id, full_name, id_number, email, phone, profession, institution,
          subscription_status, payment_exempt, payment_exempt_reason,
          payment_exempt_until, subscription_expires_at, payment_method,
          payment_status, payment_notes, organization_id, is_admin, updated_at, created_at
        `,
        )
        .order("updated_at", { ascending: false });
      let profiles: any[] | null = profilesResult.data;
      let profilesError = profilesResult.error;

      if (profilesError) {
        const paymentExemptColumnMissing = isMissingPaymentExemptColumn(profilesError);
        const fallback = await supabase
          .from("profiles")
          .select(
            paymentExemptColumnMissing
              ? `
                id, full_name, id_number, profession, institution,
                subscription_status, subscription_expires_at,
                organization_id, is_admin, updated_at
              `
              : `
                id, full_name, id_number, profession, institution,
                subscription_status, payment_exempt, payment_exempt_reason,
                payment_exempt_until, subscription_expires_at, organization_id, is_admin, updated_at
              `,
          )
          .order("updated_at", { ascending: false });
        if (fallback.error) throw fallback.error;
        const fallbackProfiles = (fallback.data || []) as unknown as Record<string, unknown>[];
        profiles = paymentExemptColumnMissing
          ? fallbackProfiles.map((profile) => ({ ...profile, payment_exempt: false }))
          : fallback.data;
        profilesError = null;
      }

      // Fetch organizations separately for safe mapping
      const { data: orgsData, error: organizationsError } = await supabase
        .from("organizations")
        .select("id, name");
      if (organizationsError) throw organizationsError;

      const orgMap: Record<string, string> = {};
      orgsData?.forEach((org) => {
        orgMap[org.id] = org.name;
      });

      // Clinical rows stay behind RLS. The server returns aggregate counts
      // after verifying that the caller is an admin.
      const { data: childCountResponse, error: childCountsError } =
        await invokeApi("admin/therapist-child-counts", {});
      if (childCountsError) throw childCountsError;
      if (!Array.isArray(childCountResponse?.counts)) {
        throw new Error("Invalid therapist child count response");
      }

      const countMap: Record<string, number> = {};
      childCountResponse.counts.forEach((entry: any) => {
        if (
          typeof entry?.therapist_id !== "string" ||
          !Number.isInteger(entry?.child_count) ||
          entry.child_count < 0
        ) {
          throw new Error("Invalid therapist child count entry");
        }
        countMap[entry.therapist_id] = entry.child_count;
      });

      const attributionByUserId = new Map<string, SignupAttribution>();
      const verificationByUserId = new Map<
        string,
        { emailVerified: boolean; hasWhatsappConsent: boolean }
      >();
      const pwaByUserId = new Map<
        string,
        {
          pwaInstalledAt: string | null;
          pwaPlatform: "ios" | "android" | "desktop" | null;
          pwaLastStandaloneAt: string | null;
        }
      >();
      let nextPwaSummary: AdminPwaSummary | null = null;
      let nextPwaTelemetryAvailable = false;
      let nextAttributionError: string | null = null;
      try {
        const attributionResult = await invokeApi(
          "admin/user-attributions",
          {},
          { method: "GET" },
        );
        if (attributionResult.error) {
          nextAttributionError = "לא ניתן לקרוא את מקורות ההגעה.";
        } else {
          const attributionPayload: unknown = attributionResult.data;
          if (
            !attributionPayload ||
            typeof attributionPayload !== "object" ||
            !Array.isArray(
              (attributionPayload as Record<string, unknown>).attributions,
            )
          ) {
            nextAttributionError = "לא ניתן לקרוא את מקורות ההגעה.";
          } else {
            for (const entry of (
              attributionPayload as { attributions: unknown[] }
            ).attributions) {
              if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
                continue;
              }
              const record = entry as Record<string, unknown>;
              if (typeof record.user_id !== "string") continue;
              const signupAttribution = parseSignupAttribution(
                record.signupAttribution,
              );
              if (signupAttribution) {
                attributionByUserId.set(record.user_id, signupAttribution);
              }
            }
          }
        }
      } catch {
        nextAttributionError = "מקורות הגעה לא זמינים כרגע.";
      }

      try {
        const verificationResult = await invokeApi(
          "admin/users/verification-status",
          {},
          { method: "GET" },
        );
        const statuses = verificationResult.data?.statuses;
        if (!verificationResult.error && Array.isArray(statuses)) {
          for (const entry of statuses) {
            if (
              typeof entry?.user_id !== "string" ||
              typeof entry?.email_verified !== "boolean"
            ) {
              continue;
            }
            verificationByUserId.set(entry.user_id, {
              emailVerified: entry.email_verified,
              hasWhatsappConsent: entry.has_whatsapp_consent === true,
            });
          }
        }
      } catch {
        // Keep the rest of the admin user list available if Auth status lookup fails.
      }

      try {
        const pwaResult = await invokeApi(
          "admin/pwa-installations",
          {},
          { method: "GET" },
        );
        const pwaPayload = pwaResult.data;
        const summary = pwaPayload?.summary;
        if (
          !pwaResult.error &&
          Array.isArray(pwaPayload?.installations) &&
          summary &&
          Number.isInteger(summary.totalPwaInstalledUsers) &&
          Number.isInteger(summary.verifiedTherapists) &&
          Number.isInteger(summary.iosCount) &&
          Number.isInteger(summary.androidCount) &&
          Number.isInteger(summary.desktopCount) &&
          Number.isInteger(summary.installationRatePercent) &&
          Number.isInteger(summary.adminInstalledCount)
        ) {
          for (const entry of pwaPayload.installations) {
            if (
              typeof entry?.user_id !== "string" ||
              !(entry.pwaInstalledAt === null || typeof entry.pwaInstalledAt === "string") ||
              !(entry.pwaLastStandaloneAt === null || typeof entry.pwaLastStandaloneAt === "string") ||
              !(entry.pwaPlatform === null || ["ios", "android", "desktop"].includes(entry.pwaPlatform))
            ) continue;
            pwaByUserId.set(entry.user_id, {
              pwaInstalledAt: entry.pwaInstalledAt,
              pwaPlatform: entry.pwaPlatform,
              pwaLastStandaloneAt: entry.pwaLastStandaloneAt,
            });
          }
          nextPwaSummary = summary as AdminPwaSummary;
          nextPwaTelemetryAvailable = true;
        }
      } catch {
        // Keep account management available if PWA telemetry is not deployed yet.
      }

      const rows: TherapistRow[] = (profiles || []).map((p: any) => ({
        id: p.id,
        full_name: p.full_name || "",
        id_number: p.id_number || "",
        profession: p.profession || "",
        institution: p.institution || "",
        email: p.email || "",
        phone: p.phone || "",
        subscription_status: p.subscription_status || "free",
        payment_exempt: p.payment_exempt || false,
        payment_exempt_reason: p.payment_exempt_reason,
        payment_exempt_until: p.payment_exempt_until,
        subscription_expires_at: p.subscription_expires_at,
        payment_method: p.payment_method,
        payment_status: p.payment_status,
        payment_notes: p.payment_notes,
        organization_id: p.organization_id,
        organization_name: p.organization_id
          ? orgMap[p.organization_id]
          : undefined,
        child_count: countMap[p.id] || 0,
        is_admin: p.is_admin || false,
        created_at: p.created_at || p.updated_at,
        signupAttribution: attributionByUserId.get(p.id),
        email_verified: verificationByUserId.get(p.id)?.emailVerified ?? null,
        has_whatsapp_consent:
          verificationByUserId.get(p.id)?.hasWhatsappConsent ?? false,
        pwaInstalledAt: pwaByUserId.get(p.id)?.pwaInstalledAt,
        pwaPlatform: pwaByUserId.get(p.id)?.pwaPlatform,
        pwaLastStandaloneAt: pwaByUserId.get(p.id)?.pwaLastStandaloneAt,
      }));

      setTherapists(rows);
      setAttributionError(nextAttributionError);
      setPwaSummary(nextPwaSummary);
      setPwaTelemetryAvailable(nextPwaTelemetryAvailable);
    } catch {
      // Do not leave old or synthetic zero counts on screen when the
      // authoritative count source is unavailable.
      setTherapists([]);
      setError("לא ניתן לטעון את נתוני המשתמשים כרגע. נסו שוב.");
      setAttributionError(null);
      setPwaSummary(null);
      setPwaTelemetryAvailable(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTherapists();

    const refresh = () => {
      void fetchTherapists();
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const channel = supabase
      .channel("admin-therapist-data")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "children" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "organizations" },
        refresh,
      )
      .subscribe();

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void supabase.removeChannel(channel);
    };
  }, [fetchTherapists]);

  return {
    therapists,
    loading,
    error,
    attributionError,
    pwaSummary,
    pwaTelemetryAvailable,
    refetch: fetchTherapists,
  };
}
