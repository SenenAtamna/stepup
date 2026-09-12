import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addCalendarMonths,
  requiresPaymentConfirmation,
} from "../src/routes/admin-subscription";
import {
  isAllowedMultiPatientUpgradePlan,
  isAllowedMultiPatientUpgradeRequestStatus,
} from "../src/lib/admin-catalog";

describe("addCalendarMonths", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("clamps an end-of-month active expiry to the target month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2023-12-01T00:00:00.000Z"));

    expect(addCalendarMonths("2024-01-31", 1).slice(0, 10)).toBe("2024-02-29");
    expect(addCalendarMonths("2024-03-31", 1).slice(0, 10)).toBe("2024-04-30");
  });

  it("starts an expired extension from today rather than the old expiry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-27T09:30:00.000Z"));

    expect(addCalendarMonths("2020-01-31", 1).slice(0, 10)).toBe("2026-09-27");
  });

  it("preserves the calendar date when extending a timestamp", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-26T09:30:00.000Z"));

    expect(addCalendarMonths("2026-08-27T18:45:00.000Z", 3).slice(0, 10)).toBe(
      "2026-11-27",
    );
  });
});

describe("subscription extension payment confirmation", () => {
  it("requires an admin to confirm payment before extending", () => {
    expect(requiresPaymentConfirmation(1, false, "unpaid")).toBe(true);
    expect(requiresPaymentConfirmation(1, false, "pending")).toBe(true);
    expect(requiresPaymentConfirmation(1, false, "paid")).toBe(false);
  });

  it("allows an explicitly exempt account to be extended without payment", () => {
    expect(requiresPaymentConfirmation(12, true, "unpaid")).toBe(false);
    expect(requiresPaymentConfirmation(null, false, "unpaid")).toBe(false);
  });
});

describe("multi-patient upgrade request catalog", () => {
  it("accepts only the two manually managed plan choices", () => {
    expect(isAllowedMultiPatientUpgradePlan("monthly")).toBe(true);
    expect(isAllowedMultiPatientUpgradePlan("annual")).toBe(true);
    expect(isAllowedMultiPatientUpgradePlan("checkout")).toBe(false);
  });

  it("accepts the complete admin request lifecycle", () => {
    expect(isAllowedMultiPatientUpgradeRequestStatus("pending")).toBe(true);
    expect(isAllowedMultiPatientUpgradeRequestStatus("approved")).toBe(true);
    expect(isAllowedMultiPatientUpgradeRequestStatus("rejected")).toBe(true);
    expect(isAllowedMultiPatientUpgradeRequestStatus("resolved")).toBe(true);
    expect(isAllowedMultiPatientUpgradeRequestStatus("paid")).toBe(false);
  });
});