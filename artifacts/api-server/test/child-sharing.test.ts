import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildChildShareEmail,
  buildReportShareEmail,
  hashShareToken,
  isReportShareableType,
  isValidShareEmail,
  normalizeShareEmail,
} from "../src/lib/child-sharing";

describe("child sharing security helpers", () => {
  const originalPublicUrl = process.env.APP_PUBLIC_URL;

  afterEach(() => {
    if (originalPublicUrl === undefined) delete process.env.APP_PUBLIC_URL;
    else process.env.APP_PUBLIC_URL = originalPublicUrl;
  });

  it("normalizes and validates recipient emails", () => {
    expect(normalizeShareEmail("  Therapist@Example.COM ")).toBe("therapist@example.com");
    expect(isValidShareEmail("therapist@example.com")).toBe(true);
    expect(isValidShareEmail("not-an-email")).toBe(false);
  });

  it("hashes tokens deterministically without returning the raw token", () => {
    const hash = hashShareToken("one-time-secret");
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain("one-time-secret");
    expect(hashShareToken("one-time-secret")).toBe(hash);
    expect(hashShareToken("different-secret")).not.toBe(hash);
  });

  it("builds a generic PHI-free invitation message", () => {
    process.env.APP_PUBLIC_URL = "https://stepup.example.com";
    const message = buildChildShareEmail("opaque-token");
    expect(message.subject).toContain("צפייה");
    expect(message.text).toContain("/child-share?token=opaque-token");
    expect(message.text).toContain("ללא גישה לתיק המטופל");
    expect(message.text).not.toMatch(/שם הילד|אבחנה|טיפול של/);
    expect(message.html).not.toMatch(/שם הילד|אבחנה|טיפול של/);
    expect(message.html).toContain("https://stepup.example.com/favicon.png");
  });

  it("builds a generic report-share email with only the secure link", () => {
    process.env.APP_PUBLIC_URL = "https://stepup.example.com";
    const message = buildReportShareEmail("opaque-token");
    expect(message.text).toContain("/report-share?token=opaque-token");
    expect(message.text).toMatch(/ספאם|דואר זבל/);
    expect(message.text).not.toMatch(/שם הילד|אבחנה|טיפול של|תל"א/);
    expect(message.html).not.toMatch(/שם הילד|אבחנה|טיפול של|תל"א/);
    expect(message.html).toContain("https://stepup.example.com/favicon.png");
  });

  it("allows saved work types but never alert reports", () => {
    expect(isReportShareableType("iep")).toBe(true);
    expect(isReportShareableType("iep_archive")).toBe(true);
    expect(isReportShareableType("progress")).toBe(true);
    expect(isReportShareableType("summary")).toBe(true);
    expect(isReportShareableType("alert")).toBe(false);
    expect(isReportShareableType("future_type")).toBe(false);
  });

  it("keeps direct RPC creation and acceptance restricted to shareable report types", () => {
    const migration = readFileSync(
      new URL("../../../supabase/migrations/20260825120000_report_sharing.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toMatch(/create_report_share_invitation[\s\S]+?r\.type IN \('iep','iep_archive','progress','summary'\)/);
    expect(migration).toMatch(/accept_report_share[\s\S]+?type IN \('iep','iep_archive','progress','summary'\)/);
  });

  it("ships an owner-only RLS migration for every patient-file resource", () => {
    const migration = readFileSync(
      new URL("../../../supabase/migrations/20260829130000_readonly_iep_sharing.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.can_access_child");
    expect(migration).toContain("AND therapist_id = p_user_id");
    for (const table of ["children", "sessions", "ai_reports", "child_files", "yearly_goals", "ai_insights", "session_preparations"]) {
      expect(migration).toContain(`public.is_child_owner(child_id)`);
      expect(migration).toContain(`public.${table}`);
    }
    expect(migration).not.toMatch(/INSERT INTO public\.child_collaborators/);
  });

  it("keeps the recipient UI explicitly read-only", () => {
    const sharedWithMe = readFileSync(
      new URL("../../stepup/src/pages/SharedWithMe.tsx", import.meta.url),
      "utf8",
    );
    const reportShare = readFileSync(
      new URL("../../stepup/src/pages/ReportShare.tsx", import.meta.url),
      "utf8",
    );
    expect(sharedWithMe).toContain("readOnly");
    expect(sharedWithMe).toContain("צפייה בלבד");
    expect(reportShare).toContain("לא ניתן לערוך");
  });

  it("provides an owner-reviewed bridge for accepted legacy shares", () => {
    const migration = readFileSync(
      new URL("../../../supabase/migrations/20260829140000_legacy_share_report_transition.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("transition_legacy_child_share");
    expect(migration).toContain("v_legacy.status <> 'accepted'");
    expect(migration).toContain("type = 'iep'");
    expect(migration).toContain("transitioned_to_report_share_id");
    expect(migration).toMatch(/PERFORM id FROM public\.children[\s\S]+FOR UPDATE/);
    expect(migration).not.toMatch(/INSERT INTO public\.child_collaborators/);

    const reportShare = readFileSync(
      new URL("../../stepup/src/components/ReportShareDialog.tsx", import.meta.url),
      "utf8",
    );
    expect(reportShare).toContain("שיתופים היסטוריים");
    expect(reportShare).toContain("העברה לצפייה");
    expect(reportShare).toContain("ללא גישה לילד");
  });
});