import { describe, expect, it } from "vitest";
import {
  getAuthCallbackHashParams,
  hasAuthCallbackHash,
  sanitizeAuthCallbackUrl,
} from "../lib/auth-callback";

describe("auth callback URL sanitization", () => {
  it("removes Supabase tokens from the hash while preserving safe context", () => {
    const input =
      "https://stepupapp.co/auth?type=recovery&returnTo=%2Fdashboard#access_token=secret-access-token&refresh_token=secret-refresh-token&expires_in=3600";

    const output = sanitizeAuthCallbackUrl(input);

    expect(output).toBe(
      "https://stepupapp.co/auth?type=recovery&returnTo=%2Fdashboard",
    );
    expect(output).not.toContain("access_token");
    expect(output).not.toContain("refresh_token");
  });

  it("removes one-time PKCE codes and callback errors from the query", () => {
    const input =
      "https://stepupapp.co/auth?type=invite&code=one-time-code&error=access_denied&returnTo=%2Fdashboard";

    expect(sanitizeAuthCallbackUrl(input)).toBe(
      "https://stepupapp.co/auth?type=invite&returnTo=%2Fdashboard",
    );
  });

  it("removes the one-time recovery token from the fragment while preserving recovery context", () => {
    const input =
      "https://stepupapp.co/auth?type=recovery#token_hash=one-time-test-hash";

    expect(sanitizeAuthCallbackUrl(input)).toBe(
      "https://stepupapp.co/auth?type=recovery",
    );
  });

  it("removes query-form token hashes and verification types while preserving callback context", () => {
    expect(
      sanitizeAuthCallbackUrl(
        "https://stepupapp.co/auth?type=signup&otp_type=magiclink&token_hash=one-time-query-hash&returnTo=%2Fdashboard",
      ),
    ).toBe("https://stepupapp.co/auth?type=signup&returnTo=%2Fdashboard");
    expect(
      sanitizeAuthCallbackUrl("https://stepupapp.co/auth?type=recovery&token_hash=one-time-query-hash"),
    ).toBe("https://stepupapp.co/auth?type=recovery");
  });

  it("removes signed signup tokens from either URL location", () => {
    expect(
      sanitizeAuthCallbackUrl(
        "https://stepupapp.co/auth?type=signup&verify_token=query-token&returnTo=%2Fdashboard",
      ),
    ).toBe("https://stepupapp.co/auth?type=signup&returnTo=%2Fdashboard");
    expect(
      sanitizeAuthCallbackUrl("https://stepupapp.co/auth?type=signup#verify_token=fragment-token"),
    ).toBe("https://stepupapp.co/auth?type=signup");
  });

  it("recognizes auth callback hash parameters without exposing their values", () => {
    const params = getAuthCallbackHashParams(
      "#access_token=secret&refresh_token=secret&expires_at=123",
    );

    expect(hasAuthCallbackHash(params.toString())).toBe(true);
    expect(params.get("access_token")).toBe("secret");
  });

  it("leaves ordinary marketing hash links unchanged", () => {
    const input = "https://stepupapp.co/#features";

    expect(sanitizeAuthCallbackUrl(input)).toBe(input);
    expect(hasAuthCallbackHash("#features")).toBe(false);
  });
});