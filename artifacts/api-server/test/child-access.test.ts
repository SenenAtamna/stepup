import { describe, expect, it } from "vitest";
import {
  canCreateChild,
  childLimitForProfile,
  CHILD_LIMIT_ERROR,
  CHILD_SUBSCRIPTION_ERROR,
  FREE_CHILD_LIMIT,
} from "../src/lib/child-access";

describe("server child entitlement", () => {
  it("limits a permanent free account to three patients", () => {
    const profile = {
      subscription_status: "free",
      subscription_expires_at: null,
    };
    expect(childLimitForProfile(profile)).toBe(FREE_CHILD_LIMIT);
    for (const currentChildCount of [0, 1, 2]) {
      expect(canCreateChild(profile, currentChildCount)).toEqual({
        allowed: true,
        limit: 3,
      });
    }
    expect(canCreateChild(profile, 3)).toMatchObject({
      allowed: false,
      reason: CHILD_LIMIT_ERROR,
      limit: 3,
    });
  });

  it("uses the existing paid limits after admin activation", () => {
    expect(childLimitForProfile({ subscription_status: "active" })).toBe(1000);
    expect(childLimitForProfile({ subscription_status: "small" })).toBe(10);
    expect(childLimitForProfile({ subscription_status: "pro" })).toBe(25);
  });

  it("blocks an expired paid account instead of treating it as a free plan", () => {
    expect(
      canCreateChild(
        {
          subscription_status: "active",
          subscription_expires_at: "2020-01-01T00:00:00.000Z",
        },
        0,
      ),
    ).toMatchObject({ allowed: false, reason: CHILD_SUBSCRIPTION_ERROR });
  });

  it("does not cap admins or payment-exempt users", () => {
    expect(
      canCreateChild({ subscription_status: "free", is_admin: true }, 999),
    ).toEqual({ allowed: true, limit: 1000 });
    expect(
      canCreateChild({ subscription_status: "free", payment_exempt: true }, 999),
    ).toEqual({ allowed: true, limit: 1000 });
  });
});