import { describe, expect, it } from "vitest";
import {
  DEFAULT_TRIAL_CHILD_LIMIT,
  DEFAULT_TRIAL_DAYS,
  isExpired,
  isExpiringSoon,
  isValidPhone,
  paymentMethodLabel,
  paymentStatusLabel,
  subscriptionStatusLabel,
} from "@/lib/admin-catalog";
import { APP_PROFESSION_LABELS } from "@/utils/profession-form-config";
import { Therapist } from "@/lib/models";

describe("admin catalog and professions", () => {
  it("keeps the self-signup trial policy fixed", () => {
    expect(DEFAULT_TRIAL_DAYS).toBe(14);
    expect(DEFAULT_TRIAL_CHILD_LIMIT).toBe(1);
  });
  it("exposes all six updated professions", () => {
    expect(APP_PROFESSION_LABELS).toEqual([
      "קלינאות תקשורת",
      "פיזיותרפיה",
      "ריפוי בעיסוק",
      "חינוך מיוחד",
      "ניתוח התנהגות",
      "טיפול רגשי",
    ]);
  });

  it("labels payment and subscription fields clearly", () => {
    expect(paymentMethodLabel("bit")).toBe("BIT");
    expect(paymentMethodLabel("bank_transfer")).toBe("העברה בנקאית");
    expect(paymentStatusLabel("paid")).toBe("שולם");
    expect(subscriptionStatusLabel("expired")).toContain("פג תוקף");
  });

  it("detects expired and soon-to-expire subscriptions", () => {
    expect(isExpired(undefined, "expired")).toBe(true);
    expect(isExpired("2000-01-01", "active")).toBe(true);
    const soon = new Date();
    soon.setDate(soon.getDate() + 5);
    expect(isExpiringSoon(soon.toISOString())).toBe(true);
  });

  it("accepts Israeli phone numbers and rejects short values", () => {
    expect(isValidPhone("050-1234567")).toBe(true);
    expect(isValidPhone("+972501234567")).toBe(true);
    expect(isValidPhone("123")).toBe(false);
    expect(isValidPhone("")).toBe(false);
  });
});

describe("Therapist.getLimit", () => {
  it("uses the admin trial child limit for trial users", () => {
    const therapist = new Therapist({
      id: "t1",
      name: "טסט",
      subscription_status: "trial",
    });
    expect(therapist.getLimit()).toBe(DEFAULT_TRIAL_CHILD_LIMIT);
    expect(therapist.getLimit(7)).toBe(7);
  });

  it("does not cap paid/active users to the trial limit", () => {
    const therapist = new Therapist({
      id: "t2",
      name: "טסט",
      subscription_status: "active",
    });
    expect(therapist.getLimit(3)).toBe(1000);
  });
});
