import { describe, expect, it } from "vitest";
import {
  buildDocumentDeliveryEmail,
  hashDeliveryToken,
  deriveDeliveryToken,
} from "../src/lib/document-delivery-security";
import { publicAppOrigin } from "../src/lib/public-app-url";

describe("document delivery security helpers", () => {
  it("creates an opaque 32-byte token and only deterministic hashes", () => {
    const token = deriveDeliveryToken("delivery-id", 1, "test-secret");
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(deriveDeliveryToken("delivery-id", 1, "test-secret")).toBe(token);
    expect(deriveDeliveryToken("delivery-id", 2, "test-secret")).not.toBe(token);
    expect(hashDeliveryToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashDeliveryToken(token)).toBe(hashDeliveryToken(token));
    expect(hashDeliveryToken(`${token}x`)).not.toBe(hashDeliveryToken(token));
  });

  it("uses generic Hebrew email copy without clinical details or attachment", () => {
    process.env.APP_PUBLIC_URL = "https://app.example.com";
    const message = buildDocumentDeliveryEmail("test-token");
    expect(message.subject).toBe("מסמך חדש מוכן להורדה");
    expect(message.text).toContain("מסמך חדש מוכן");
    expect(message.text).not.toMatch(/ילד|אבחון|טיפול|attachment/i);
    expect(message.html).toContain("document-download?token=test-token");
    expect(message.html).toContain("https://app.example.com/favicon.png");
  });

  it("preserves the configured deployment path in document links", () => {
    const previous = process.env.APP_PUBLIC_URL;
    process.env.APP_PUBLIC_URL = "https://app.example.com/stepup/";
    expect(publicAppOrigin()).toBe("https://app.example.com/stepup");
    if (previous === undefined) {
      delete process.env.APP_PUBLIC_URL;
    } else {
      process.env.APP_PUBLIC_URL = previous;
    }
  });
});