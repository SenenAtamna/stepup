import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261023110000_trace_service_updates_consent_withdrawals.sql",
    import.meta.url,
  ),
  "utf8",
);

describe("service-update consent event migration", () => {
  it("keeps grant and withdrawal timestamps independently", () => {
    expect(migration).toContain(
      "ADD COLUMN IF NOT EXISTS service_updates_consent_withdrawn_at TIMESTAMPTZ",
    );
    expect(migration).toContain(
      "service_updates_consent_at := OLD.service_updates_consent_at",
    );
    expect(migration).toContain(
      "service_updates_consent_withdrawn_at := OLD.service_updates_consent_withdrawn_at",
    );
  });

  it("uses database time only when the preference changes and protects event timestamps", () => {
    expect(migration).toContain("clock_timestamp()");
    expect(migration).toContain(
      "OLD.service_updates_consent IS DISTINCT FROM NEW.service_updates_consent",
    );
    expect(migration).toContain(
      "NEW.service_updates_consent_at := OLD.service_updates_consent_at",
    );
    expect(migration).toContain(
      "NEW.service_updates_consent_withdrawn_at := OLD.service_updates_consent_withdrawn_at",
    );
    expect(migration).toContain(
      "BEFORE INSERT OR UPDATE OF service_updates_consent",
    );
  });
});
