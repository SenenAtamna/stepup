import { describe, expect, it } from "vitest";
import { DEFAULT_FREE_CHILD_LIMIT } from "@/lib/admin-catalog";
import { SQL_SETUP_SCRIPT } from "../utils/sql-templates";

describe("SQL setup entitlement definitions", () => {
  it("declares the expiry column before the child-creation RPC uses it", () => {
    const profileTable = SQL_SETUP_SCRIPT.indexOf("CREATE TABLE IF NOT EXISTS public.profiles");
    const expiryColumn = SQL_SETUP_SCRIPT.indexOf(
      "subscription_expires_at TIMESTAMP WITH TIME ZONE",
      profileTable,
    );
    const childCreationRpc = SQL_SETUP_SCRIPT.indexOf(
      "CREATE OR REPLACE FUNCTION public.create_child_for_current_user",
    );

    expect(profileTable).toBeGreaterThanOrEqual(0);
    expect(expiryColumn).toBeGreaterThan(profileTable);
    expect(childCreationRpc).toBeGreaterThan(expiryColumn);
    expect(SQL_SETUP_SCRIPT).toContain(
      "ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMP WITH TIME ZONE",
    );
  });

  it("keeps free accounts permanent while checking expiry for paid accounts", () => {
    expect(SQL_SETUP_SCRIPT).toContain(
      "lower(coalesce(p.subscription_status, '')) = 'free'",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "lower(coalesce(p.subscription_status, '')) = 'active'",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "p.subscription_expires_at IS NULL",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "p.subscription_expires_at > now()",
    );
    expect(SQL_SETUP_SCRIPT).not.toContain(
      "subscription_status IN ('active', 'trial', 'free')",
    );
    expect(SQL_SETUP_SCRIPT).toContain("('monthly_price_per_therapist', '49', NOW())");
    expect(SQL_SETUP_SCRIPT).toContain("('yearly_price_per_therapist', '490', NOW())");
    expect(SQL_SETUP_SCRIPT).toContain("subscription_status = 'free'");
  });

  it("uses the shared three-patient entitlement in the atomic child-creation RPC", () => {
    const childCreationRpc = SQL_SETUP_SCRIPT.indexOf(
      "CREATE OR REPLACE FUNCTION public.create_child_for_current_user",
    );
    const childCreationRpcSql = SQL_SETUP_SCRIPT.slice(childCreationRpc);

    expect(DEFAULT_FREE_CHILD_LIMIT).toBe(3);
    expect(childCreationRpcSql).toContain("SELECT count(*) INTO v_count");
    expect(childCreationRpcSql).toContain("IF v_count >= v_limit THEN");
    expect(childCreationRpcSql).toContain(`ELSE ${DEFAULT_FREE_CHILD_LIMIT}`);
    expect(childCreationRpcSql).toContain("RAISE EXCEPTION 'child_limit_reached'");
  });

  it("declares the manually managed multi-patient request queue", () => {
    expect(SQL_SETUP_SCRIPT).toContain(
      "CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_requests",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "CHECK (plan IN ('monthly', 'annual'))",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "CHECK (status IN ('pending', 'approved', 'rejected', 'resolved'))",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "one_pending_multi_patient_request_per_therapist",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "multi_patient_requests_insert_policy",
    );
  });

  it("keeps service-update phone consent separate and timestamped", () => {
    expect(SQL_SETUP_SCRIPT).toContain(
      "ADD COLUMN IF NOT EXISTS service_updates_consent BOOLEAN NOT NULL DEFAULT FALSE",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "ADD COLUMN IF NOT EXISTS service_updates_consent_at TIMESTAMP WITH TIME ZONE",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "ADD COLUMN IF NOT EXISTS service_updates_consent_withdrawn_at TIMESTAMP WITH TIME ZONE",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "profiles_service_updates_consent_timestamp_check",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "CREATE OR REPLACE FUNCTION public.record_service_updates_consent_events()",
    );
    expect(SQL_SETUP_SCRIPT).toContain("OLD.service_updates_consent IS DISTINCT FROM NEW.service_updates_consent");
    expect(SQL_SETUP_SCRIPT).toContain("NEW.service_updates_consent_withdrawn_at := clock_timestamp()");
    expect(SQL_SETUP_SCRIPT).not.toContain(
      "service_updates_consent BOOLEAN NOT NULL DEFAULT TRUE",
    );
  });

  it("keeps multi-patient decisions in an admin-only atomic history", () => {
    expect(SQL_SETUP_SCRIPT).toContain(
      "CREATE TABLE IF NOT EXISTS public.multi_patient_upgrade_request_decision_history",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "admin_update_multi_patient_upgrade_request",
    );
    expect(SQL_SETUP_SCRIPT).toContain("FOR UPDATE");
    expect(SQL_SETUP_SCRIPT).toContain(
      "multi_patient_upgrade_request_decision_history",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "GRANT EXECUTE ON FUNCTION public.admin_update_multi_patient_upgrade_request",
    );
  });

  it("stores one-off meeting links without coupling either record's lifetime", () => {
    expect(SQL_SETUP_SCRIPT).toContain("ADD COLUMN IF NOT EXISTS calendar_event_id uuid");
    expect(SQL_SETUP_SCRIPT).toContain("REFERENCES public.calendar_events(id) ON DELETE SET NULL");
    expect(SQL_SETUP_SCRIPT).toContain("sessions_calendar_event_unique");
    expect(SQL_SETUP_SCRIPT).toContain("school_clinic_sessions_calendar_event_unique");
    expect(SQL_SETUP_SCRIPT).toContain("guard_session_calendar_event_link");
    expect(SQL_SETUP_SCRIPT).toContain("guard_school_clinic_session_calendar_event_link");
  });

  it("declares the dedicated parent conversation columns and stable methods", () => {
    expect(SQL_SETUP_SCRIPT).toContain("parent_conversation_date DATE");
    expect(SQL_SETUP_SCRIPT).toContain("parent_conversation_method TEXT");
    expect(SQL_SETUP_SCRIPT).toContain("parent_conversation_notes TEXT");
    expect(SQL_SETUP_SCRIPT).toContain(
      "parent_conversation_method IN ('in_person', 'phone')",
    );
  });

  it("sets up calendar occurrence policies only after the owner helper and includes safe linking RPCs", () => {
    const ownerHelper = SQL_SETUP_SCRIPT.indexOf(
      "CREATE OR REPLACE FUNCTION public.is_child_owner",
    );
    const occurrencePolicy = SQL_SETUP_SCRIPT.indexOf(
      "CREATE POLICY calendar_treatment_occurrences_select",
    );

    expect(ownerHelper).toBeGreaterThanOrEqual(0);
    expect(occurrencePolicy).toBeGreaterThan(ownerHelper);
    expect(SQL_SETUP_SCRIPT).toContain("sessions_calendar_occurrence_unique");
    expect(SQL_SETUP_SCRIPT).toContain("calendar occurrence identity is immutable");
    expect(SQL_SETUP_SCRIPT).toContain("CREATE OR REPLACE FUNCTION public.set_calendar_treatment_attendance");
    expect(SQL_SETUP_SCRIPT).toContain("CREATE OR REPLACE FUNCTION public.link_calendar_treatment_session");
    expect(SQL_SETUP_SCRIPT).toContain("CREATE OR REPLACE FUNCTION public.unlink_calendar_treatment_session");
    expect(SQL_SETUP_SCRIPT).toContain("locked session cannot be unlinked");
    expect(SQL_SETUP_SCRIPT).toContain(
      "REVOKE ALL ON FUNCTION public.guard_calendar_treatment_occurrence() FROM PUBLIC, anon, authenticated, service_role",
    );
    expect(SQL_SETUP_SCRIPT).toContain(
      "REVOKE ALL ON FUNCTION public.set_calendar_treatment_attendance(UUID, TEXT) FROM PUBLIC, anon, service_role",
    );
  });

  it("guards organization calendar links using live membership and assignment state", () => {
    const guard = SQL_SETUP_SCRIPT.indexOf(
      "CREATE OR REPLACE FUNCTION public.guard_calendar_organization_event_access",
    );
    const guardSql = SQL_SETUP_SCRIPT.slice(guard);

    expect(guard).toBeGreaterThanOrEqual(0);
    expect(guardSql).toContain("BEFORE INSERT OR UPDATE ON public.calendar_events");
    expect(guardSql).toContain("public.school_clinic_children");
    expect(guardSql).toContain("membership.status = 'approved'");
    expect(guardSql).toContain("assignment.status = 'פעילה'");
    expect(guardSql).toContain("RAISE EXCEPTION 'organization calendar child is not assigned to this therapist'");
    expect(guardSql).toContain("IF v_child_id IS NULL THEN");
    expect(guardSql).toContain("RETURN NEW;");
  });
});
