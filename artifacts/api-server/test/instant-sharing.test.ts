import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  createInstantShareCode,
  createShareRateLimitFingerprint,
  hashInstantShareCode,
  isInstantShareCode,
} from "../src/lib/instant-sharing";

describe("instant share-code helpers", () => {
  it("generates a readable high-entropy code and hashes it without retaining the raw value", () => {
    const code = createInstantShareCode();
    expect(isInstantShareCode(code)).toBe(true);
    expect(code).toMatch(/^STP-[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/);
    const hash = hashInstantShareCode(code);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(code);
    expect(hashInstantShareCode(code.toLowerCase())).toBe(hash);
  });

  it("rejects malformed codes and produces keyed, non-reversible rate-limit fingerprints", () => {
    expect(isInstantShareCode("not-a-code")).toBe(false);
    expect(() => hashInstantShareCode("not-a-code")).toThrow("invalid_instant_share_code");
    const fingerprint = createShareRateLimitFingerprint("server-key", "ip", "192.0.2.1", "redeem");
    expect(fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(fingerprint).not.toContain("192.0.2.1");
    expect(fingerprint).toBe(
      createShareRateLimitFingerprint("server-key", "ip", "192.0.2.1", "redeem"),
    );
    expect(fingerprint).not.toBe(
      createShareRateLimitFingerprint("server-key", "ip", "192.0.2.1", "create"),
    );
  });

  it("keeps migration grants hash-only and scoped to one resource", () => {
    const migration = readFileSync(
      new URL("../../../supabase/migrations/20261207120000_instant_share_codes.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("CREATE TABLE public.instant_share_codes");
    expect(migration).toContain("code_hash TEXT NOT NULL UNIQUE");
    expect(migration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain("REVOKE ALL ON public.instant_share_codes FROM PUBLIC, anon, authenticated");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.redeem_instant_share_code(TEXT) TO authenticated");
    expect(migration).toContain("PERFORM id FROM public.children WHERE id = v_child FOR UPDATE");
    expect(migration).toContain("access.plan_id IS NULL OR access.plan_id = NEW.id");
    expect(migration).toContain("share_source = 'instant_code'");
    expect(migration).not.toContain("child_collaborators");
    expect(migration).not.toMatch(/code_hash\s*,\s*code\b/i);
  });
});
