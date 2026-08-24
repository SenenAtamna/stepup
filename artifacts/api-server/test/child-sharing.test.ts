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
    expect(message.subject).toContain("הזמנה");
    expect(message.text).toContain("/child-share?token=opaque-token");
    expect(message.text).toContain("פרטי המטופל אינם מופיעים");
    expect(message.text).not.toMatch(/שם הילד|אבחנה|טיפול של/);
    expect(message.html).not.toMatch(/שם הילד|אבחנה|טיפול של/);
  });

  it("builds a generic report-share email with only the secure link", () => {
    process.env.APP_PUBLIC_URL = "https://stepup.example.com";
    const message = buildReportShareEmail("opaque-token");
    expect(message.text).toContain("/report-share?token=opaque-token");
    expect(message.text).toMatch(/ספאם|דואר זבל/);
    expect(message.text).not.toMatch(/שם הילד|אבחנה|טיפול של|תל"א/);
    expect(message.html).not.toMatch(/שם הילד|אבחנה|טיפול של|תל"א/);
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
});