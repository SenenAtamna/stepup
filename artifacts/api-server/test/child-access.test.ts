import { describe, expect, it } from "vitest";
import {
  canCreateChild,
  childLimitForProfile,
  CHILD_LIMIT_ERROR,
  CHILD_SUBSCRIPTION_ERROR,
  TRIAL_CHILD_LIMIT,
} from "../src/lib/child-access";

describe("server child entitlement", () => {
  it("limits a new trial to one patient", () => {
    const profile = {
      subscription_status: "trial",
      subscription_expires_at: "2099-01-01T00:00:00.000Z",
    };
    expect(childLimitForProfile(profile)).toBe(TRIAL_CHILD_LIMIT);
    expect(canCreateChild(profile, 0)).toEqual({ allowed: true, limit: 1 });
    expect(canCreateChild(profile, 1)).toMatchObject({
      allowed: false,
      reason: CHILD_LIMIT_ERROR,
      limit: 1,
    });
  });

  it("uses the existing paid limits after admin activation", () => {
    expect(childLimitForProfile({ subscription_status: "active" })).toBe(1000);
    expect(childLimitForProfile({ subscription_status: "small" })).toBe(10);
    expect(childLimitForProfile({ subscription_status: "pro" })).toBe(25);
  });

  it("blocks an expired trial instead of treating it as a free plan", () => {
    expect(
      canCreateChild(
        {
          subscription_status: "trial",
          subscription_expires_at: "2020-01-01T00:00:00.000Z",
        },
        0,
      ),
    ).toMatchObject({ allowed: false, reason: CHILD_SUBSCRIPTION_ERROR });
  });

  it("does not cap admins or payment-exempt users", () => {
    expect(
      canCreateChild({ subscription_status: "trial", is_admin: true }, 999),
    ).toEqual({ allowed: true, limit: 1000 });
    expect(
      canCreateChild({ subscription_status: "trial", payment_exempt: true }, 999),
    ).toEqual({ allowed: true, limit: 1000 });
  });
});