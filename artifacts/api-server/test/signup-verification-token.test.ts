import { describe, expect, it } from "vitest";
import {
  issueSignupVerificationToken,
  verifySignupVerificationToken,
} from "../src/lib/signup-verification-token";

describe("signed signup verification tokens", () => {
  it("verifies the payload only before its expiry", () => {
    const issued = issueSignupVerificationToken("user-id", 1_000);

    expect(verifySignupVerificationToken(issued.token, 1_001)).toMatchObject({
      uid: "user-id",
      n: issued.nonce,
      exp: 1_000 + 24 * 60 * 60 * 1000,
    });
    expect(verifySignupVerificationToken(issued.token, issued.expiresAt)).toBeNull();
  });

  it("rejects altered payloads and invalid signatures", () => {
    const issued = issueSignupVerificationToken("user-id");
    const [payload, signature] = issued.token.split(".");
    const changedPayload = Buffer.from(
      JSON.stringify({ uid: "other-user", n: issued.nonce, exp: issued.expiresAt }),
    ).toString("base64url");

    expect(verifySignupVerificationToken(`${changedPayload}.${signature}`)).toBeNull();
    expect(verifySignupVerificationToken(`${payload}.invalid-signature`)).toBeNull();
    expect(verifySignupVerificationToken(`${issued.token}.extra`)).toBeNull();
  });
});
