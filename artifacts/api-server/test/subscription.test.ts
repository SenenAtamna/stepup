import { describe, expect, it } from "vitest";
import {
  isSubscriptionBlocked,
  checkSubscriptionAccess,
} from "../src/lib/subscription";

describe("isSubscriptionBlocked", () => {
  it("blocks expired and cancelled regular users", () => {
    expect(isSubscriptionBlocked({ subscription_status: "expired" })).toBe(true);
    expect(isSubscriptionBlocked({ subscription_status: "cancelled" })).toBe(true);
    expect(isSubscriptionBlocked({ subscription_status: "canceled" })).toBe(true);
    expect(isSubscriptionBlocked({ subscription_status: "EXPIRED" })).toBe(true);
  });

  it("does not block active/trial/free users", () => {
    expect(isSubscriptionBlocked({ subscription_status: "active" })).toBe(false);
    expect(isSubscriptionBlocked({ subscription_status: "trial" })).toBe(false);
    expect(isSubscriptionBlocked({ subscription_status: "free" })).toBe(false);
    expect(isSubscriptionBlocked({ subscription_status: null })).toBe(false);
    expect(isSubscriptionBlocked({})).toBe(false);
  });

  it("never blocks a free account because of a stale expiry field", () => {
    expect(
      isSubscriptionBlocked({
        subscription_status: "free",
        subscription_expires_at: "2020-01-01",
      }),
    ).toBe(false);
  });

  it("blocks a regular user after the explicit expiration date", () => {
    expect(
      isSubscriptionBlocked({
        subscription_status: "trial",
        subscription_expires_at: "2020-01-01",
      }),
    ).toBe(true);
    expect(
      isSubscriptionBlocked({
        subscription_status: "active",
        subscription_expires_at: "2999-01-01",
      }),
    ).toBe(false);
  });

  it("never blocks payment-exempt users", () => {
    expect(
      isSubscriptionBlocked({ subscription_status: "expired", payment_exempt: true }),
    ).toBe(false);
    expect(
      isSubscriptionBlocked({ subscription_status: "cancelled", payment_exempt: true }),
    ).toBe(false);
  });

  it("never blocks admins", () => {
    expect(
      isSubscriptionBlocked({ subscription_status: "expired", is_admin: true }),
    ).toBe(false);
    expect(
      isSubscriptionBlocked({ subscription_status: "cancelled", is_admin: true }),
    ).toBe(false);
  });
});

/** Builds a stub Supabase client whose profiles query resolves as given. */
function stubClient(result: { data?: any; error?: any } | "throw") {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (result === "throw") throw new Error("network exploded");
            return { data: result.data ?? null, error: result.error ?? null };
          },
        }),
      }),
    }),
  };
}

describe("checkSubscriptionAccess (fail-closed gate)", () => {
  it("allows active, trial, admin, and payment-exempt profiles", async () => {
    for (const data of [
      { subscription_status: "active" },
      { subscription_status: "trial" },
      { subscription_status: "expired", is_admin: true },
      { subscription_status: "cancelled", payment_exempt: true },
    ]) {
      const res = await checkSubscriptionAccess(stubClient({ data }), "u1");
      expect(res.allowed).toBe(true);
    }
  });

  it("returns 403 for expired/cancelled profiles", async () => {
    for (const status of ["expired", "cancelled"]) {
      const res = await checkSubscriptionAccess(
        stubClient({ data: { subscription_status: status } }),
        "u1",
      );
      expect(res).toMatchObject({ allowed: false, status: 403 });
      if (!res.allowed) expect(res.payload.error).toBe("subscription_inactive");
    }
  });

  it("fails CLOSED with 503 on profile query error", async () => {
    const res = await checkSubscriptionAccess(
      stubClient({ error: { message: "permission denied" } }),
      "u1",
    );
    expect(res).toMatchObject({ allowed: false, status: 503 });
  });

  it("fails CLOSED with 503 when the profile row is missing", async () => {
    const res = await checkSubscriptionAccess(stubClient({ data: null }), "u1");
    expect(res).toMatchObject({ allowed: false, status: 503 });
  });

  it("fails CLOSED with 503 when the lookup throws", async () => {
    const res = await checkSubscriptionAccess(stubClient("throw"), "u1");
    expect(res).toMatchObject({ allowed: false, status: 503 });
  });
});
