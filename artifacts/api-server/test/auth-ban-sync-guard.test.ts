import { describe, expect, it } from "vitest";
import {
  isAuthBanSyncExplicitlyApproved,
  shouldSkipDevelopmentStartupSideEffects,
} from "../src/lib/auth-ban-sync-guard";

const liveUrl = "https://mdyoupycutjoxxcvyvnd.supabase.co";
const testUrl = "https://ysvotyqqtyxjlmsoxutd.supabase.co";

describe("auth-ban sync startup guard", () => {
  it("never allows development or test environments to sync, even against Live", () => {
    expect(
      isAuthBanSyncExplicitlyApproved({
        nodeEnv: "development",
        supabaseUrl: liveUrl,
        productionApproval: "1",
      }),
    ).toBe(false);
    expect(
      isAuthBanSyncExplicitlyApproved({
        nodeEnv: "test",
        supabaseUrl: liveUrl,
        productionApproval: "1",
      }),
    ).toBe(false);
  });

  it("requires explicit production approval and the exact approved Live project", () => {
    expect(
      isAuthBanSyncExplicitlyApproved({
        nodeEnv: "production",
        supabaseUrl: liveUrl,
      }),
    ).toBe(false);
    expect(
      isAuthBanSyncExplicitlyApproved({
        nodeEnv: "production",
        supabaseUrl: testUrl,
        productionApproval: "1",
      }),
    ).toBe(false);
    expect(
      isAuthBanSyncExplicitlyApproved({
        nodeEnv: "production",
        supabaseUrl: "https://other-project.supabase.co",
        productionApproval: "1",
      }),
    ).toBe(false);
    expect(
      isAuthBanSyncExplicitlyApproved({
        nodeEnv: "production",
        supabaseUrl: liveUrl,
        productionApproval: "1",
      }),
    ).toBe(true);
  });

  it("lets the disable flag override production approval", () => {
    expect(
      isAuthBanSyncExplicitlyApproved({
        nodeEnv: "production",
        supabaseUrl: liveUrl,
        productionApproval: "1",
        disabled: "1",
      }),
    ).toBe(false);
  });

  it("can disable development startup maintenance", () => {
    expect(shouldSkipDevelopmentStartupSideEffects("development", "1")).toBe(true);
    expect(shouldSkipDevelopmentStartupSideEffects("test", "1")).toBe(true);
    expect(shouldSkipDevelopmentStartupSideEffects("production", "1")).toBe(false);
    expect(shouldSkipDevelopmentStartupSideEffects("development", undefined)).toBe(false);
  });
});
