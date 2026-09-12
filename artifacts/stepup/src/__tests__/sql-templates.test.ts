import { describe, expect, it } from "vitest";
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
});